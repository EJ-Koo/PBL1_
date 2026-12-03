from datetime import date, datetime
from uuid import UUID
from typing import Literal

from pydantic import BaseModel, Field


class DailyQuestStatus(BaseModel):
    quest_id: Literal['daily_diary']
    day: date
    cycle: int = Field(ge=0)
    completed: bool
    progress: Literal[0, 1]
    target: Literal[1]
    reward: Literal[5, 10]
    awarded: Literal[0, 5, 10]
    coins: int = Field(ge=0)
    reset_allowed: bool
    after_reset: bool
    next_reset_at: datetime


class MeteorQuestHit(BaseModel):
    day: date
    meteor: Literal[1, 2, 3, 4, 5]
    cycle: int | None = Field(default=None, ge=0)


class MeteorQuestStatus(BaseModel):
    day: date
    cycle: int = Field(default=0, ge=0)
    cleared: list[Literal[1, 2, 3, 4, 5]]
    target: Literal[3, 5] = 3
    reward: Literal[3, 5] = 3
    awarded: Literal[0, 3, 5]


class StarSmashAction(BaseModel):
    start: bool = False
    day: date | None = None
    diary_id: UUID | None = None
    round_id: UUID | None = None


class StarSmashStatus(BaseModel):
    day: date
    elapsed_ms: int | None = Field(ge=0, le=20000)
    hits: int = Field(ge=0, le=1048575)
    destroyed_ids: list[UUID] = Field(default_factory=list)
    round_id: UUID | None = None
