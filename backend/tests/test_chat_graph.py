"""Exercise the real graph and LangChain tools without sending a message to Groq."""
import asyncio
from types import SimpleNamespace as Obj

import pytest
from pydantic import ValidationError

from services import groq_service as agent, wellness_tools


def test_memory_selection_requires_consent_and_relevance():
    notes = [{"content": "I like jazz"}, {"content": "I struggle with sleep"}]
    for enabled in (False, None, 1, "true"):
        profile = {"saved_memories": notes, "memory_enabled": enabled}
        assert "saved_memories" not in agent._relevant_profile("sleep", profile)
    profile = {"saved_memories": notes, "memory_enabled": True}
    assert agent._relevant_profile("neend nahi aa rahi", profile)["saved_memories"] == ["I struggle with sleep"]
    assert "saved_memories" not in agent._relevant_profile("hello", profile)
    assert len(profile["saved_memories"]) == 2


def test_memory_selection_is_bounded():
    profile = {"memory_enabled": True, "saved_memories": [f"exam {i}" for i in range(20)]}
    for query in ("exam stress", "what do you remember about me?"):
        assert agent._relevant_profile(query, profile)["saved_memories"] == ["exam 0", "exam 1", "exam 2"]


@pytest.mark.parametrize("name,args", [
    ("save_memory", {"content": "private"}),
    ("search_wellness_knowledge", {"query": "   "}),
    ("search_wellness_knowledge", {"query": "x" * 181}),
    ("search_wellness_knowledge", {"query": "stress", "user_id": "other"}),
    ("suggest_grounding_exercise", {"exercise": "made_up"}),
])
def test_tool_arguments_are_enforced(name, args):
    with pytest.raises((ValueError, ValidationError)):
        asyncio.run(agent._run_tool(name, args))


@pytest.mark.parametrize("question, count, hits, retry", [
    ("exam stress", 1, 2, True),
    ("exam stress", 5, 3, False),
    ("sleep medication dose", 1, 0, False),
    ("unrelated", 1, 1, False),
])
def test_graph_evidence_branch_and_budget(monkeypatch, question, count, hits, retry):
    queries = []

    def search(query):
        queries.append(query)
        if query == "exam stress":
            return [{"id": "sample", "topic": "Example", "summary": "Test summary"}]
        return []

    async def create(**options):
        if options["tool_choice"] == "auto":
            fn = Obj(name="search_wellness_knowledge", arguments='{"query":"unrelated"}')
            message = Obj(content=None, tool_calls=[Obj(id=str(i), function=fn) for i in range(count)])
        else:
            message = Obj(content="Example [S1]")
        return Obj(choices=[Obj(message=message)])

    async def run():
        return [event async for event in agent._events(agent.Turn(message=question, stream=False))]

    monkeypatch.setattr(wellness_tools, "query_rag", search)
    monkeypatch.setattr(agent, "get_client", lambda: Obj(chat=Obj(completions=Obj(create=create))))
    events = asyncio.run(run())
    assert len(queries) == hits
    steps = [event["step"] for event in events if event["type"] == "status"]
    assert steps[:2] == ["context", "route"] and steps[-1] == "compose"
    assert ("retry_library" in steps) == retry
    assert bool(events[-1].get("citations")) == retry
    assert ("[S1]" in events[-1]["response"]) == retry
