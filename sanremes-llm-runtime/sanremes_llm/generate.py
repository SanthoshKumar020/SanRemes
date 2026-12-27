"""Sampling: temperature / top-k / top-p / repetition penalty, KV-cache decode."""
import numpy as np
from .data import SYSTEM


def sample_next(logits, rng, temperature=0.8, top_k=40, top_p=0.95,
                repetition_penalty=1.1, seen=None):
    logits = logits.astype(np.float64).copy()
    if seen and repetition_penalty != 1.0:
        for t in set(seen):
            logits[t] = logits[t] / repetition_penalty if logits[t] > 0 else logits[t] * repetition_penalty
    if temperature <= 0:
        return int(np.argmax(logits))
    logits /= temperature
    if top_k:
        kth = np.partition(logits, -top_k)[-top_k]
        logits[logits < kth] = -1e18
    probs = np.exp(logits - logits.max()); probs /= probs.sum()
    if top_p < 1.0:
        order = np.argsort(-probs)
        cum = np.cumsum(probs[order])
        keep = cum - probs[order] < top_p
        mask = np.zeros_like(probs, bool); mask[order[keep]] = True
        probs = np.where(mask, probs, 0.0); probs /= probs.sum()
    return int(rng.choice(len(probs), p=probs))


def generate_ids(model, prompt_ids, max_new=80, rng=None, stop_ids=(), **sampling):
    rng = rng or np.random.default_rng()
    ids = list(prompt_ids)
    logits, cache = model.forward_step(np.array([ids], np.int64))
    out = []
    for pos in range(max_new):
        nxt = sample_next(logits[0, -1], rng, seen=ids, **sampling)
        if nxt in stop_ids:
            break
        out.append(nxt); ids.append(nxt)
        logits, cache = model.forward_step(
            np.array([[nxt]], np.int64), kv_cache=cache, pos_offset=len(ids) - 1)
    return out


def chat_reply(model, tokenizer, user, system=SYSTEM, max_new=90, seed=None, **sampling):
    prompt = f"<bos><system>{system}<user>{user}<assistant>"
    prompt_ids = tokenizer.encode(prompt)
    stop = {tokenizer.special_id("<eos>"), tokenizer.special_id("<user>"),
            tokenizer.special_id("<pad>")}
    out = generate_ids(model, prompt_ids, max_new=max_new,
                       rng=np.random.default_rng(seed), stop_ids=stop, **sampling)
    # keep <tool_call> visible to the host; strip structural specials only
    text = tokenizer.decode(out, skip_specials=False)
    for tag in ("<pad>", "<bos>", "<eos>", "<system>", "<user>", "<assistant>"):
        text = text.replace(tag, "")
    return text.strip()
