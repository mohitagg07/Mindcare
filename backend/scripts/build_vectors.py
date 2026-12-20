"""Offline build only. Run from backend with numpy and safetensors installed."""
import hashlib
import json
import re
import sys
from pathlib import Path

import numpy as np
from safetensors.numpy import load_file

MODEL = "minishlab/potion-base-8M"
REV = "bf8b056651a2c21b8d2565580b8569da283cab23"
FILES = {
    "model.safetensors": "f65d0f325faadc1e121c319e2faa41170d3fa07d8c89abd48ca5358d9a223de2",
    "tokenizer.json": "e67e803f624fb4d67dea1c730d06e1067e1b14d830e2c2202569e3ef0f70bb50",
}


def build(root: Path):
    for name, digest in FILES.items():
        if hashlib.sha256((root / name).read_bytes()).hexdigest() != digest:
            raise ValueError(f"Expected {MODEL}@{REV} {name}")
    vocab = json.loads((root / "tokenizer.json").read_text())["model"]["vocab"]
    words = sorted(w for w in vocab if re.fullmatch("[a-z]{3,}", w))
    indices = {w: i for i, w in enumerate(words)}
    vectors = load_file(root / "model.safetensors")["embeddings"][[vocab[w] for w in words]]
    vectors /= np.maximum(np.linalg.norm(vectors, axis=1, keepdims=True), 1e-10)
    docs = Path(__file__).resolve().parents[1] / "documents"
    corpus = json.loads((docs / "passages.json").read_text())
    # No test queries or user data. Preserve the nearest English words for paraphrases.
    seeds = {w for doc in corpus.values() for p in doc["passages"] for w in p["terms"].split()}
    selected = set()
    for word in sorted(seeds.intersection(indices)):
        similarities = vectors @ vectors[indices[word]]
        selected.update(np.argsort(-similarities, kind="stable")[:10])
    with (docs / "potion.int8").open("wb") as out:
        for i in sorted(selected):
            v = vectors[i]
            out.write(words[i].encode("ascii") + b" " + np.rint(v * (127 / np.max(np.abs(v)))).astype("i1").tobytes())
    print(f"{len(selected)} word vectors, 256 dimensions")


if __name__ == "__main__":
    build(Path(sys.argv[1]))
