"""Byte-level BPE tokenizer trained from scratch (no external tokenizer libs)."""
import json, re
from collections import Counter

SPECIALS = ["<pad>", "<bos>", "<eos>", "<system>", "<user>", "<assistant>", "<tool_call>", "<tool_result>"]
# ids 0..7 specials, 8..263 raw bytes, then merged tokens
BYTE_OFFSET = len(SPECIALS)
_WORD_RE = re.compile(r"\S+|\s+")
_SPECIAL_RE = re.compile("(" + "|".join(re.escape(s) for s in SPECIALS) + ")")


class BPETokenizer:
    def __init__(self, merges=None):
        self.merges = [tuple(m) for m in (merges or [])]  # list of (a,b) id pairs, rank order
        self.rank = {p: i for i, p in enumerate(self.merges)}
        self._cache = {}

    @property
    def vocab_size(self):
        return BYTE_OFFSET + 256 + len(self.merges)

    def special_id(self, name):
        return SPECIALS.index(name)

    # ---------- training ----------
    @classmethod
    def train(cls, text, vocab_size=1024):
        n_merges = vocab_size - BYTE_OFFSET - 256
        assert n_merges > 0
        words = Counter(_WORD_RE.findall(text))
        # each word -> list of byte ids
        seqs = {w: [BYTE_OFFSET + b for b in w.encode("utf-8")] for w in words}
        merges = []
        for step in range(n_merges):
            counts = Counter()
            for w, ids in seqs.items():
                if len(ids) < 2:
                    continue
                c = words[w]
                for pair in zip(ids, ids[1:]):
                    counts[pair] += c
            if not counts:
                break
            best, best_count = counts.most_common(1)[0]
            if best_count < 2:
                break
            new_id = BYTE_OFFSET + 256 + len(merges)
            merges.append(best)
            a, b = best
            for w, ids in seqs.items():
                if len(ids) < 2:
                    continue
                out, i = [], 0
                while i < len(ids):
                    if i < len(ids) - 1 and ids[i] == a and ids[i + 1] == b:
                        out.append(new_id); i += 2
                    else:
                        out.append(ids[i]); i += 1
                seqs[w] = out
        return cls(merges)

    # ---------- encode / decode ----------
    def _encode_word(self, word):
        cached = self._cache.get(word)
        if cached is not None:
            return cached
        ids = [BYTE_OFFSET + b for b in word.encode("utf-8")]
        while len(ids) >= 2:
            best_rank, best_pair = None, None
            for pair in zip(ids, ids[1:]):
                r = self.rank.get(pair)
                if r is not None and (best_rank is None or r < best_rank):
                    best_rank, best_pair = r, pair
            if best_pair is None:
                break
            new_id = BYTE_OFFSET + 256 + best_rank
            a, b = best_pair
            out, i = [], 0
            while i < len(ids):
                if i < len(ids) - 1 and ids[i] == a and ids[i + 1] == b:
                    out.append(new_id); i += 2
                else:
                    out.append(ids[i]); i += 1
            ids = out
        self._cache[word] = ids
        return ids

    def encode(self, text, add_bos=False, add_eos=False):
        ids = []
        if add_bos:
            ids.append(self.special_id("<bos>"))
        for part in _SPECIAL_RE.split(text):
            if not part:
                continue
            if part in SPECIALS:
                ids.append(SPECIALS.index(part))
            else:
                for word in _WORD_RE.findall(part):
                    ids.extend(self._encode_word(word))
        if add_eos:
            ids.append(self.special_id("<eos>"))
        return ids

    def _token_bytes(self, tid):
        # expand merged token back to bytes (memoised via recursion on merges)
        if tid < BYTE_OFFSET:
            return SPECIALS[tid].encode()
        if tid < BYTE_OFFSET + 256:
            return bytes([tid - BYTE_OFFSET])
        a, b = self.merges[tid - BYTE_OFFSET - 256]
        return self._token_bytes(a) + self._token_bytes(b)

    def decode(self, ids, skip_specials=True):
        out = bytearray()
        for tid in ids:
            tid = int(tid)
            if tid < BYTE_OFFSET:
                if not skip_specials:
                    out += SPECIALS[tid].encode()
                continue
            out += self._token_bytes(tid)
        return out.decode("utf-8", errors="replace")

    # ---------- io ----------
    def save(self, path):
        with open(path, "w") as f:
            json.dump({"specials": SPECIALS, "merges": [list(m) for m in self.merges]}, f)

    @classmethod
    def load(cls, path):
        with open(path) as f:
            d = json.load(f)
        assert d["specials"] == SPECIALS
        return cls(d["merges"])
