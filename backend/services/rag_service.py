"""Local hybrid search over page-specific, explicitly selected wellness summaries."""
from __future__ import annotations

import hashlib
import json
import logging
import math
import re
import struct
import unicodedata
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

logger = logging.getLogger("mindcare.rag")
DOCS = Path(__file__).resolve().parents[1] / "documents"
VECTOR_SHA = "be684e81f701e26398e8fb17649d5fda08ee6a1d502fe1a114449bc93b0994bf"
STOP = set("""what who when where how why for from have had the and that can with about into
are some you your any get feel feeling want need help like please give tell show tips
ways before after too much more very just been should would could does this there was
mujhe mera meri hai hain aur ko ho se ka ki ke hoon karu hoti hota nahi""".split())
# A small, explicit Hindi/Hinglish vocabulary. Keep Devanagari combining marks intact.
ALIASES = {
    "stress": "stressed stressful तनाव tanaav tanav परेशानी",
    "anxiety": "घबराहट ghabrahat ghabraahat बेचैनी bechaini चिंता chinta dar डर",
    "sleep": "neend nind नींद सो सोना सोने sona नींदें sleepless",
    "breathing": "saans sans सांस साँस श्वास pranayam",
    "muscles": "मांसपेशियों मांसपेशी muscles खिंचाव",
    "thoughts": "soch sochna सोच विचार ख्याल khayal विचारों",
    "lonely": "akela akeli akelapan अकेला अकेलापन अकेली",
    "time": "samay समय waqt",
    "relax": "aaram आराम shanti शांत सुकून",
    "relaxation": "relaxing",
    "study": "padhai padai पढ़ाई पढाई padhna पढ़ने पढ़ना studies",
    "friends": "dost दोस्त दोस्तों",
    "routine": "दिनचर्या dincharya",
    "motivation": "motivated प्रेरणा",
    "hobbies": "hobby",
    "accomplishment": "accomplished",
}
NORMAL = {v: k for k, variants in ALIASES.items() for v in variants.split()}
# The library has no evidence for diagnosis, dosing, or these unrelated senses.
UNSUPPORTED = re.compile(
    r"\b(?:dos(?:e|age)s?|medicat\w*|pills?|mg|prescri\w*|diagnos\w*|cure\w*|"
    r"antidepressants?|overdose|supplements?|blood pressure|chest pain|"
    r"stress test(?:ing)?|stress fracture|sleep mode|sleep function|time zone|"
    r"deep learning|machine learning|box breathing|square breathing|heart attack|sleep apnea|"
    r"python|javascript|cpu|laptop|dawai|dava|dawa|goli|medicine|tablets?)\b|दवा|दवाई|इलाज|गोली|खुराक"
)
# Ambiguous terms alone (e.g. "what time is it?") cannot establish the topic.
AMBIGUOUS = set("""time night day group together schedule plan practice control company examples
deep release testing slow tasks moment rest daily support friends pressure mind muscle
management learning achievement notice weekly exercises partner strategies colors objects
senses shapes play social present quiz""".split())
CONTEXT = set("""exam exams interview interviews test work school class studying study manage
managing routine plan daily skill skills relaxation calm anxious anxiety stress
overwhelmed relax friend revision finish completing organize prioritise prioritize""".split())


def tokens(text):
    return {NORMAL.get(w, w) for w in re.findall(r"[a-z]+|[\u0900-\u0963]+", text)
            if (len(w) >= 3 or w in NORMAL) and w not in STOP}


def unit(values):
    scale = math.sqrt(sum(x * x for x in values)) or 1
    return tuple(x / scale for x in values)


def load_vectors():
    data = (DOCS / "potion.int8").read_bytes()
    if hashlib.sha256(data).hexdigest() != VECTOR_SHA:
        raise ValueError("Invalid vector file")
    vectors = {}
    offset = 0
    while offset < len(data):
        end = data.index(b" ", offset)
        word = data[offset:end].decode("ascii")
        vectors[word] = unit(struct.unpack_from("256b", data, end + 1))
        offset = end + 257
    return vectors


def embed(words, vectors):
    rows = [vectors[w] for w in sorted(words) if w in vectors]
    return unit([sum(axis) for axis in zip(*rows)])


@dataclass(frozen=True)
class Passage:
    citation: dict
    words: set[str]
    embedding: tuple[float, ...]


class Index:
    def __init__(self):
        try:
            self.vectors = load_vectors()
        except (ValueError, OSError):
            self.vectors = {}
            logger.warning("Embedding data unavailable. Using lexical retrieval.")
        self.pages = []
        corpus = json.loads((DOCS / "passages.json").read_text(encoding="utf-8"))
        for key, source in corpus.items():
            path = DOCS / source["file"]
            if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != source["sha256"]:
                logger.warning("Skipping missing or changed reference: %s", key)
                continue
            for p in source["passages"]:
                fields = {k: p[k] for k in ("id", "page", "topic", "summary")}
                fields.update(source=key, title=source["title"], version=source["sha256"][:12])
                words = tokens(p["terms"])
                self.pages.append(Passage(fields, words, embed(words, self.vectors)))
        n = len(self.pages)
        counts = Counter(w for page in self.pages for w in page.words)
        self.idf = {w: math.log(1 + (n - count + .5) / (count + .5)) for w, count in counts.items()}
        self.avg_len = sum(len(page.words) for page in self.pages) / max(1, n)

    def search(self, query):
        text = unicodedata.normalize("NFC", query[:180].lower())
        if UNSUPPORTED.search(text):
            return []
        words = tokens(text)
        if not words or (words <= AMBIGUOUS and len(words) == 1):
            return []
        vector = embed(words, self.vectors)
        ranked = []
        for page in self.pages:
            common = page.words & words
            # Group and social terms alone are ambiguous for a study-specific page.
            if page.citation["source"] == "study" and not (words & {"study", "studying", "quiz", "quizzes",
                    "revision", "recall", "testing", "classmates", "focus", "concentration", "flashcards",
                    "memorise", "exam", "exams", "studied", "concentrating"}):
                continue
            cosine = sum(a * b for a, b in zip(vector, page.embedding))
            # BM25 for binary keyword fields, with cosine similarity on the same scale.
            length = .25 + .75 * len(page.words) / self.avg_len
            bm25 = sum(self.idf[w] for w in sorted(common)) * 2.2 / (1 + 1.2 * length)
            if not common:
                # A single embedded word should not rescue a mostly unrelated query.
                known = words.intersection(self.vectors)
                if cosine < .44 or len(known) * 2 <= len(words) or known <= {"test", "tests"}:
                    continue
            elif len(common) == 1 and common <= AMBIGUOUS and not (words - common) & CONTEXT:
                continue
            score = .55 * bm25 / (bm25 + 2) + .45 * max(0, cosine)
            if score >= .19:
                ranked.append((score, page.citation))
        ranked.sort(key=lambda pair: -pair[0])
        return [dict(c) for score, c in ranked[:2] if score >= .78 * ranked[0][0]]


_index: Index | None = None


def initialize_rag():
    global _index
    _index = None
    _index = Index()
    logger.info("RAG ready: %s summaries, %s word vectors", len(_index.pages), len(_index.vectors))


def is_rag_available():
    return bool(_index and _index.pages)


def rag_status():
    if not is_rag_available():
        return {"mode": "unavailable", "passages": 0}
    return {"mode": "hybrid" if _index.vectors else "lexical", "passages": len(_index.pages)}


def query_rag(question: str) -> list[dict]:
    index = _index
    return index.search(question) if index else []
