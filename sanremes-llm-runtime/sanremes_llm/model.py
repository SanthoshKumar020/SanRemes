"""Decoder-only transformer from scratch in NumPy.

RoPE + RMSNorm (pre-norm) + SwiGLU + grouped-query attention (GQA) +
tied embeddings. No biases in QKV/FFN projections. Manual forward/backward
(no autograd framework). KV-cache inference (cache stores KV heads only).

v1 checkpoints (no n_kv_head in config) load unchanged: n_kv_head defaults
to n_head, i.e. plain multi-head attention.
"""
import json, math
import numpy as np

PRESETS = {
    # v1 default: trainable on a small CPU in minutes
    "tiny":   dict(d_model=128, n_layer=4, n_head=4, n_kv_head=4, d_ff=352, max_seq=256),
    # v2: GQA, ~2.6M params at vocab 1536, context 512, CPU-trainable
    "v2":     dict(d_model=192, n_layer=6, n_head=6, n_kv_head=2, d_ff=512, max_seq=512),
    # documented scale-ups (need a GPU + far more data to train well)
    "small":  dict(d_model=512, n_layer=8, n_head=8, n_kv_head=2, d_ff=1408, max_seq=1024),
    "medium": dict(d_model=1024, n_layer=16, n_head=16, n_kv_head=4, d_ff=2816, max_seq=2048),
}


def _rmsnorm_fwd(x, g, eps=1e-5):
    rstd = 1.0 / np.sqrt(np.mean(x * x, axis=-1, keepdims=True) + eps)
    u = x * rstd
    return u * g, (x, u, rstd, g)


def _rmsnorm_bwd(dy, cache):
    x, u, rstd, g = cache
    dg = np.sum(dy * u, axis=tuple(range(dy.ndim - 1)))
    du = dy * g
    s = np.sum(du * x, axis=-1, keepdims=True)
    dx = rstd * du - (rstd ** 3) * x * s / x.shape[-1]
    return dx, dg


def _rope_tables(T, dh, base=10000.0, offset=0):
    pos = np.arange(offset, offset + T, dtype=np.float64)[:, None]
    freqs = 1.0 / (base ** (np.arange(0, dh, 2, dtype=np.float64) / dh))[None, :]
    ang = pos * freqs
    return np.cos(ang).astype(np.float32), np.sin(ang).astype(np.float32)  # (T, dh/2)


def _rope_apply(x, cos, sin, inverse=False):
    # x: (B,H,T,dh)
    x0, x1 = x[..., 0::2], x[..., 1::2]
    c, s = cos[None, None], sin[None, None]
    if inverse:
        s = -s
    out = np.empty_like(x)
    out[..., 0::2] = x0 * c - x1 * s
    out[..., 1::2] = x0 * s + x1 * c
    return out


def _softmax(x, axis=-1):
    x = x - np.max(x, axis=axis, keepdims=True)
    e = np.exp(x)
    return e / np.sum(e, axis=axis, keepdims=True)


class Transformer:
    def __init__(self, vocab_size, preset="tiny", seed=1337, **overrides):
        cfg = dict(PRESETS[preset]); cfg.update(overrides)
        cfg.setdefault("n_kv_head", cfg["n_head"])
        self.cfg = cfg; self.vocab_size = vocab_size
        D, L, H, F = cfg["d_model"], cfg["n_layer"], cfg["n_head"], cfg["d_ff"]
        Hkv = cfg["n_kv_head"]
        assert D % H == 0 and H % Hkv == 0
        self.D, self.L, self.H, self.Hkv, self.dh = D, L, H, Hkv, D // H
        self.group = H // Hkv
        rng = np.random.default_rng(seed)
        def w(fan_in, shape):
            return (rng.standard_normal(shape) * math.sqrt(2.0 / fan_in)).astype(np.float32)
        kv_dim = Hkv * self.dh
        p = {"tok_emb": (rng.standard_normal((vocab_size, D)) * 0.02).astype(np.float32),
             "ln_f": np.ones(D, np.float32)}
        for i in range(L):
            p[f"l{i}.ln1"] = np.ones(D, np.float32)
            p[f"l{i}.wq"] = w(D, (D, D))
            p[f"l{i}.wk"] = w(D, (kv_dim, D)); p[f"l{i}.wv"] = w(D, (kv_dim, D))
            p[f"l{i}.wo"] = w(D, (D, D))
            p[f"l{i}.ln2"] = np.ones(D, np.float32)
            p[f"l{i}.wg"] = w(D, (F, D)); p[f"l{i}.wu"] = w(D, (F, D)); p[f"l{i}.wd"] = w(F, (D, F))
        self.params = p

    def num_params(self):
        return int(sum(v.size for v in self.params.values()))

    def _expand_kv(self, x):
        # (B,Hkv,T,dh) -> (B,H,T,dh); identity when Hkv == H
        if self.group == 1:
            return x
        return np.repeat(x, self.group, axis=1)

    def _collapse_kv_grad(self, dx):
        # (B,H,T,dh) -> (B,Hkv,T,dh): sum grads over each query-head group
        if self.group == 1:
            return dx
        B, H, T, dh = dx.shape
        return dx.reshape(B, self.Hkv, self.group, T, dh).sum(axis=2)

    # ---------- forward (training, full sequence) ----------
    def forward(self, idx):
        """idx (B,T) int -> logits (B,T,V), cache"""
        B, T = idx.shape; D, H, Hkv, dh = self.D, self.H, self.Hkv, self.dh
        p = self.params
        cos, sin = _rope_tables(T, dh)
        x = p["tok_emb"][idx]
        caches = []
        mask = np.triu(np.ones((T, T), bool), k=1)
        for i in range(self.L):
            # attention block
            h, c_ln1 = _rmsnorm_fwd(x, p[f"l{i}.ln1"])
            q = (h @ p[f"l{i}.wq"].T).reshape(B, T, H, dh).transpose(0, 2, 1, 3)
            k = (h @ p[f"l{i}.wk"].T).reshape(B, T, Hkv, dh).transpose(0, 2, 1, 3)
            v = (h @ p[f"l{i}.wv"].T).reshape(B, T, Hkv, dh).transpose(0, 2, 1, 3)
            q = _rope_apply(q, cos, sin); k = _rope_apply(k, cos, sin)
            k_e, v_e = self._expand_kv(k), self._expand_kv(v)
            att = (q @ k_e.transpose(0, 1, 3, 2)) / math.sqrt(dh)
            att = np.where(mask, -1e9, att)
            probs = _softmax(att)
            y = (probs @ v_e).transpose(0, 2, 1, 3).reshape(B, T, D)
            x = x + y @ p[f"l{i}.wo"].T
            # mlp block
            h2, c_ln2 = _rmsnorm_fwd(x, p[f"l{i}.ln2"])
            a = h2 @ p[f"l{i}.wg"].T; b = h2 @ p[f"l{i}.wu"].T
            sig = 1.0 / (1.0 + np.exp(-a))
            hid = (a * sig) * b
            x = x + hid @ p[f"l{i}.wd"].T
            caches.append(dict(c_ln1=c_ln1, h=h, q=q, k=k_e, v=v_e, probs=probs, y=y,
                               c_ln2=c_ln2, h2=h2, a=a, b=b, sig=sig, hid=hid))
        xf, c_lnf = _rmsnorm_fwd(x, p["ln_f"])
        logits = xf @ p["tok_emb"].T  # weight tying
        return logits, (caches, xf, c_lnf, cos, sin, idx)

    def loss_and_grads(self, idx, targets, mask=None):
        """Cross-entropy on targets; mask (B,T) float, 0 = ignore position."""
        B, T = idx.shape; D, H, Hkv, dh = self.D, self.H, self.Hkv, self.dh
        p = self.params
        logits, (caches, xf, c_lnf, cos, sin, _) = self.forward(idx)
        probs = _softmax(logits)
        if mask is None:
            mask = np.ones((B, T), np.float32)
        n = max(float(mask.sum()), 1.0)
        picked = np.take_along_axis(probs, targets[..., None], axis=-1)[..., 0]
        loss = float(-np.sum(mask * np.log(np.maximum(picked, 1e-12))) / n)
        # dlogits
        dlogits = probs.copy()
        np.put_along_axis(dlogits, targets[..., None],
                          np.take_along_axis(dlogits, targets[..., None], axis=-1) - 1.0, axis=-1)
        dlogits *= (mask / n)[..., None]
        grads = {k: np.zeros_like(v) for k, v in p.items()}
        # tied head
        grads["tok_emb"] += dlogits.reshape(-1, logits.shape[-1]).T @ xf.reshape(-1, D)
        dxf = dlogits @ p["tok_emb"]
        dx, dg = _rmsnorm_bwd(dxf, c_lnf); grads["ln_f"] += dg
        for i in reversed(range(self.L)):
            c = caches[i]
            # mlp backward
            dhid = dx @ p[f"l{i}.wd"]
            grads[f"l{i}.wd"] += dx.reshape(-1, D).T @ c["hid"].reshape(-1, c["hid"].shape[-1])
            silu = c["a"] * c["sig"]
            db = dhid * silu
            da = dhid * c["b"] * c["sig"] * (1.0 + c["a"] * (1.0 - c["sig"]))
            grads[f"l{i}.wg"] += da.reshape(-1, da.shape[-1]).T @ c["h2"].reshape(-1, D)
            grads[f"l{i}.wu"] += db.reshape(-1, db.shape[-1]).T @ c["h2"].reshape(-1, D)
            dh2 = da @ p[f"l{i}.wg"] + db @ p[f"l{i}.wu"]
            dx_ln2, dg2 = _rmsnorm_bwd(dh2, c["c_ln2"]); grads[f"l{i}.ln2"] += dg2
            dx = dx + dx_ln2
            # attention backward
            dy = dx @ p[f"l{i}.wo"]
            grads[f"l{i}.wo"] += dx.reshape(-1, D).T @ c["y"].reshape(-1, D)
            datt_out = dy.reshape(B, T, H, dh).transpose(0, 2, 1, 3)  # (B,H,T,dh)
            dprobs = datt_out @ c["v"].transpose(0, 1, 3, 2)
            dv = c["probs"].transpose(0, 1, 3, 2) @ datt_out
            datt = c["probs"] * (dprobs - np.sum(dprobs * c["probs"], axis=-1, keepdims=True))
            datt /= math.sqrt(dh)
            dq = datt @ c["k"]
            dk = datt.transpose(0, 1, 3, 2) @ c["q"]
            dq = _rope_apply(dq, cos, sin, inverse=True)
            dk = self._collapse_kv_grad(_rope_apply(dk, cos, sin, inverse=True))
            dv = self._collapse_kv_grad(dv)
            dqf = dq.transpose(0, 2, 1, 3).reshape(B, T, D)
            dkf = dk.transpose(0, 2, 1, 3).reshape(B, T, Hkv * dh)
            dvf = dv.transpose(0, 2, 1, 3).reshape(B, T, Hkv * dh)
            grads[f"l{i}.wq"] += dqf.reshape(-1, D).T @ c["h"].reshape(-1, D)
            grads[f"l{i}.wk"] += dkf.reshape(-1, Hkv * dh).T @ c["h"].reshape(-1, D)
            grads[f"l{i}.wv"] += dvf.reshape(-1, Hkv * dh).T @ c["h"].reshape(-1, D)
            dh_in = dqf @ p[f"l{i}.wq"] + dkf @ p[f"l{i}.wk"] + dvf @ p[f"l{i}.wv"]
            dx_ln1, dg1 = _rmsnorm_bwd(dh_in, c["c_ln1"]); grads[f"l{i}.ln1"] += dg1
            dx = dx + dx_ln1
        np.add.at(grads["tok_emb"], idx, dx)
        return loss, grads

    # ---------- inference with KV cache (cache holds Hkv heads) ----------
    def forward_step(self, idx, kv_cache=None, pos_offset=0):
        """idx (B,T). Returns logits (B,T,V) and updated cache list of (k,v) per layer."""
        B, T = idx.shape; D, H, Hkv, dh = self.D, self.H, self.Hkv, self.dh
        p = self.params
        cos, sin = _rope_tables(T, dh, offset=pos_offset)
        x = p["tok_emb"][idx]
        new_cache = []
        for i in range(self.L):
            h, _ = _rmsnorm_fwd(x, p[f"l{i}.ln1"])
            q = (h @ p[f"l{i}.wq"].T).reshape(B, T, H, dh).transpose(0, 2, 1, 3)
            k = (h @ p[f"l{i}.wk"].T).reshape(B, T, Hkv, dh).transpose(0, 2, 1, 3)
            v = (h @ p[f"l{i}.wv"].T).reshape(B, T, Hkv, dh).transpose(0, 2, 1, 3)
            q = _rope_apply(q, cos, sin); k = _rope_apply(k, cos, sin)
            if kv_cache is not None:
                pk, pv = kv_cache[i]
                k = np.concatenate([pk, k], axis=2); v = np.concatenate([pv, v], axis=2)
            new_cache.append((k, v))
            k_e, v_e = self._expand_kv(k), self._expand_kv(v)
            att = (q @ k_e.transpose(0, 1, 3, 2)) / math.sqrt(dh)
            if T > 1:
                total = k.shape[2]
                mask = np.triu(np.ones((T, total), bool), k=total - T + 1)
                att = np.where(mask, -1e9, att)
            y = (_softmax(att) @ v_e).transpose(0, 2, 1, 3).reshape(B, T, D)
            x = x + y @ p[f"l{i}.wo"].T
            h2, _ = _rmsnorm_fwd(x, p[f"l{i}.ln2"])
            a = h2 @ p[f"l{i}.wg"].T; b = h2 @ p[f"l{i}.wu"].T
            hid = (a / (1.0 + np.exp(-a))) * b
            x = x + hid @ p[f"l{i}.wd"].T
        xf, _ = _rmsnorm_fwd(x, p["ln_f"])
        return xf @ p["tok_emb"].T, new_cache

    # ---------- io ----------
    def save(self, path):
        np.savez_compressed(path, **self.params)

    def load_params(self, path):
        d = np.load(path)
        for k in self.params:
            assert d[k].shape == self.params[k].shape, k
            self.params[k] = d[k].astype(np.float32)

    def config_dict(self):
        return {"vocab_size": self.vocab_size, **self.cfg}

    @classmethod
    def from_config(cls, cfg):
        cfg = dict(cfg); vocab = cfg.pop("vocab_size")
        return cls(vocab, **cfg)


def save_checkpoint(model, tokenizer, ckpt_dir, meta=None):
    import os
    os.makedirs(ckpt_dir, exist_ok=True)
    model.save(os.path.join(ckpt_dir, "model.npz"))
    tokenizer.save(os.path.join(ckpt_dir, "tokenizer.json"))
    with open(os.path.join(ckpt_dir, "config.json"), "w") as f:
        json.dump({"model": model.config_dict(), "meta": meta or {}}, f, indent=2)


def load_checkpoint(ckpt_dir):
    import os
    from .tokenizer import BPETokenizer
    with open(os.path.join(ckpt_dir, "config.json")) as f:
        cfg = json.load(f)
    model = Transformer.from_config(cfg["model"])
    model.load_params(os.path.join(ckpt_dir, "model.npz"))
    tok = BPETokenizer.load(os.path.join(ckpt_dir, "tokenizer.json"))
    return model, tok, cfg.get("meta", {})
