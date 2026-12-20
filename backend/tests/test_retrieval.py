import asyncio
import json
from types import SimpleNamespace as Obj

import pytest
from pypdf import PdfReader

from evals.retrieval import evaluate
from routers import chat
from services import groq_service as groq, rag_service as rag
from tests.test_chat_stream_endpoint import USER, SESSION_ID, _collect_response, _events


@pytest.fixture
def index(monkeypatch):
    instance = rag.Index()
    monkeypatch.setattr(rag, "_index", instance)
    return instance


def test_retrieval_quality(index):
    assert rag.rag_status() == {"mode": "hybrid", "passages": 13}
    metrics = evaluate(index.search)
    assert metrics["answerable"] >= 68 and metrics["unanswerable"] >= 28
    assert metrics["top1"] >= .90 and metrics["abstention"] >= .95, metrics
    assert min(metrics["top1_by_language"].values()) >= .80, metrics


def test_sources_are_real_and_versioned(index):
    docs = json.loads((rag.DOCS / "passages.json").read_text())
    readers = {key: PdfReader(rag.DOCS / doc["file"]) for key, doc in docs.items()}
    assert len({p.citation["id"] for p in index.pages}) == len(index.pages)
    for p in index.pages:
        c = p.citation
        assert c["version"] == docs[c["source"]]["sha256"][:12]
        assert 1 <= c["page"] <= len(readers[c["source"]].pages)
        assert c["summary"].strip() and c["topic"].strip()


@pytest.mark.parametrize("query", [
    "exam stress", "interview stress", "mujhe interview se pehle ghabrahat hoti hai",
    "परीक्षा से पहले बहुत घबराहट होती है",
])
def test_regression_for_unrelated_clinical_passages(index, query):
    hit = index.search(query)[0]
    assert (hit["source"], hit["page"]) == ("relaxation", 3)


@pytest.mark.parametrize("query", [
    "sleeping pills", "box breathing", "नींद की दवा", "wifi router", "", "the and of"
])
def test_no_evidence(index, query):
    assert not index.search(query)


def test_dense_paraphrase_and_fallback(index, monkeypatch):
    assert "clenching" not in index.idf
    assert index.search("clenching")[0]["id"] == "muscles"

    def missing():
        raise FileNotFoundError

    monkeypatch.setattr(rag, "load_vectors", missing)
    rag.initialize_rag()
    assert rag.rag_status()["mode"] == "lexical"
    assert not rag.query_rag("clenching")
    assert rag.query_rag("exam stress")[0]["id"] == "stress"


def test_stale_document_is_not_citable(index, tmp_path, monkeypatch):
    (tmp_path / "passages.json").write_bytes((rag.DOCS / "passages.json").read_bytes())
    (tmp_path / "anxiety_tips.pdf").write_bytes(b"unreviewed")
    monkeypatch.setattr(rag, "DOCS", tmp_path)
    rag.initialize_rag()
    assert not rag.is_rag_available()
    assert rag.query_rag("stress") == []


@pytest.mark.parametrize("stream", [True, False])
@pytest.mark.parametrize("query,marker,expected", [
    ("exam stress", "[S1]", True), ("exam stress", "[S9]", False),
    ("exam stress", "", False), ("bicycle tyre", "[S1]", False),
])
def test_tool_to_route_and_replay(index, monkeypatch, stream, query, marker, expected):
    saved = []

    async def select(table, *args, **kwargs):
        if table == "conversations":
            return [{"id": SESSION_ID}], None
        return [], None

    async def insert(table, token, rows):
        assert table == "messages"
        saved.extend(rows)
        return rows

    async def noop(*args, **kwargs):
        return None

    async def create(**kwargs):
        first = kwargs["tool_choice"] == "auto"
        function = Obj(name="search_wellness_knowledge", arguments=json.dumps({"query": query}))
        call = Obj(index=0, id="call", function=function)
        text = "Try a small step. " + marker
        if not first:
            result = kwargs["messages"][-1]
            assert result["role"] == "tool"
            assert ("[S1]" in result["content"]) == (query == "exam stress")
        if stream:
            async def chunks():
                if first:
                    yield Obj(choices=[Obj(delta=Obj(content=None, tool_calls=[call]))])
                else:
                    for char in text:
                        yield Obj(choices=[Obj(delta=Obj(content=char, tool_calls=[]))])
            return chunks()
        return Obj(choices=[Obj(message=Obj(content=None if first else text, tool_calls=[call] if first else []))])

    monkeypatch.setattr(groq, "get_client", lambda: Obj(chat=Obj(completions=Obj(create=create))))
    monkeypatch.setattr(chat, "_pending_phq9_safety_follow_up", noop)
    monkeypatch.setattr(chat, "select_rows", select)
    monkeypatch.setattr(chat, "insert_row", insert)
    monkeypatch.setattr(chat, "update_rows", noop)
    request = chat.ChatRequest(session_id=SESSION_ID, message="Tell me more")
    if stream:
        _, wire = asyncio.run(_collect_response(request))
        events = _events(wire)
        result = events[-1]["data"]
        assert "".join(e["text"] for e in events if e["type"] == "delta").strip() == result["response"]
    else:
        result = asyncio.run(chat.chat_endpoint(request, current_user=USER))
    assert result["rag_used"] is expected
    assert bool(result["citations"]) is expected
    assert ("[S" in result["response"]) is expected
    if expected:
        assert result["citations"][0]["page"] == 3
    metadata = saved[-1]["metadata"]
    assert metadata.get("citations", []) == result["citations"]
    retry = chat._replay_turn_payload({"conversation_id": SESSION_ID, "assistant_message": saved[-1]})
    assert retry["citations"] == result["citations"] and retry["rag_used"] is expected


def test_multiple_tool_searches_deduplicate_and_reject_stale_markers(index):
    refs = groq._Citations()
    for query in ("exam stress", "exam stress", "breathing"):
        call = {"id": query, "function": {"name": "search_wellness_knowledge",
                                         "arguments": json.dumps({"query": query})}}
        asyncio.run(groq._append_tool([], call, [], refs.sources))
    answer = refs.feed("Two ideas [S2] [S1] [S1] [S4]", final=True)
    data = refs.result(answer, [])
    assert [c["page"] for c in data["citations"]] == [4, 3]
    assert "[S4]" not in answer
    assert groq._Citations().feed("old [S1]", final=True) == "old "
