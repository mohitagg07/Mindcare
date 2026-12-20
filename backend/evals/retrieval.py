"""Run from backend via python -m evals.retrieval. Synthetic queries only."""
import json
from collections import Counter
from pathlib import Path

from services import rag_service as rag

CASES = Path(__file__).with_name("queries.tsv")


def evaluate(search):
    totals = Counter()
    misses = []
    for row in CASES.read_text(encoding="utf-8").splitlines():
        language, expected, query = row.split("\t")
        hits = [item["id"] for item in search(query)]
        if expected == "-":
            totals["unanswerable"] += 1
            totals["abstained"] += int(not hits)
            if hits:
                misses.append((query, expected, hits))
        else:
            totals["answerable"] += 1
            totals[language] += 1
            if expected in hits[:2]:
                totals["hit2"] += 1
                totals["reciprocal_rank"] += 1 / (hits.index(expected) + 1)
            if hits[:1] == [expected]:
                totals["top1"] += 1
                totals[language + "_hit"] += 1
            else:
                misses.append((query, expected, hits))
    return {
        "answerable": totals["answerable"],
        "top1": totals["top1"] / totals["answerable"],
        "hit_at_2": totals["hit2"] / totals["answerable"],
        "mrr_at_2": totals["reciprocal_rank"] / totals["answerable"],
        "unanswerable": totals["unanswerable"],
        "abstention": totals["abstained"] / totals["unanswerable"],
        "top1_by_language": {lang: totals[lang + "_hit"] / totals[lang] for lang in ("en", "hi", "hinglish")},
        "misses": misses,
    }


if __name__ == "__main__":
    rag.initialize_rag()
    hybrid = evaluate(rag.query_rag)
    # Rebuild the same index without vector data for a reproducible comparison.
    from unittest.mock import patch
    with patch.object(rag, "load_vectors", return_value={}):
        lexical = evaluate(rag.Index().search)
    print(json.dumps({"index": rag.rag_status(), "metrics": hybrid, "lexical": lexical},
                     indent=2, ensure_ascii=False))
