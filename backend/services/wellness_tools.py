"""The model can only request validated, local reads."""
import asyncio
from typing import Literal

from langchain.tools import tool
from langchain_core.utils.function_calling import convert_to_openai_tool
from pydantic import BaseModel, ConfigDict, Field

from services.rag_service import query_rag


class _Arguments(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, strict=True)


class Topic(_Arguments):
    query: str = Field(min_length=1, max_length=180)


class Exercise(_Arguments):
    exercise: Literal["box_breathing", "five_senses", "muscle_relaxation"]


@tool(args_schema=Topic)
async def search_wellness_knowledge(query: str) -> list[dict]:
    """Search page-specific wellness summaries for coping, relaxation, study or stress. Use a short anonymous topic."""
    return await asyncio.to_thread(query_rag, query)


@tool(args_schema=Exercise)
async def suggest_grounding_exercise(exercise: str) -> str:
    """Return a short grounding or relaxation activity when a practical exercise is requested."""
    return _EXERCISES[exercise]


REGISTRY = {item.name: item for item in (search_wellness_knowledge, suggest_grounding_exercise)}
TOOLS = [convert_to_openai_tool(item) for item in REGISTRY.values()]

_EXERCISES = {
    "box_breathing": "Box breathing: breathe in gently for 4 counts, pause for 4, breathe out for 4, pause for 4. Repeat for 4 comfortable rounds; stop if dizzy or uncomfortable.",
    "five_senses": "Five-senses grounding: name 5 things you can see, 4 you can feel, 3 you can hear, 2 you can smell, and 1 you can taste. Take your time; skip any step that does not feel comfortable.",
    "muscle_relaxation": "Gentle muscle relaxation: tense one muscle group lightly for 3 seconds, then release for 6 seconds. Move from hands to shoulders and feet. Skip any area that hurts; keep breathing normally.",
}
