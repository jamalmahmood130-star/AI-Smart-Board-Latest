from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from .auth import DB, Instructor, rate_limit
from .gemini import structured_response
from .lectures import Subject, owned_lecture

router = APIRouter(prefix="/lectures/{lecture_id}", tags=["teaching assistant"])
SuggestionKind = Literal["formula", "next_step", "diagram", "common_mistake"]


class AssistantRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    prompt: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=2400)]
    kind: SuggestionKind


class Suggestion(BaseModel):
    text: str = Field(min_length=1, max_length=1200)
    uncertain: bool
    diagram_nodes: list[Annotated[str, StringConstraints(min_length=1, max_length=55)]] = Field(max_length=6)


def assistant_access(lecture_id: UUID, db: DB, user: Instructor) -> Subject:
    lecture = owned_lecture(db, user, lecture_id)
    rate_limit(db, [(f"assistant:{user.id}", 20)])
    return lecture.subject


AssistantSubject = Annotated[Subject, Depends(assistant_access)]


@router.post("/assistant", response_model=Suggestion)
async def suggest(form: AssistantRequest, request: Request, subject: AssistantSubject):
    return await structured_response(
        request,
        f"Subject: {subject}\nRequested suggestion type: {form.kind}\nTeacher's topic or question:\n{form.prompt}",
        "Help a school or college teacher in Pakistan. Answer the selected classroom task concisely. "
        "Use standard notation, age-appropriate steps and SI units where applicable. "
        "Give a formula with variable definitions, one next solution step, one common mistake with a correction, "
        "or one diagram description, as requested. For a diagram also provide 2 to 6 short node labels "
        "in a meaningful sequence for a simple editable flow diagram. For other tasks return an empty list of nodes. "
        "Set uncertain when details are ambiguous or unavailable. Do not claim you edited the board.",
        Suggestion,
    )
