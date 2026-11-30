"""[2026-11-30] 나의 기록 분석 API.

POST /analytics/records  {"start_date": "YYYY-MM-DD", "end_date": "YYYY-MM-DD", "exclude": ["단어", …]}
  (숨길 단어는 사람 이름일 수 있어 주소(쿼리)가 아니라 본문으로 받는다 → 서버 접속 기록에 남지 않는다.)

- 사용자는 로그인 토큰으로만 정한다(클라이언트가 보낸 사용자 ID 를 받지 않는다). 본인 일기만 조회한다.
- 기간은 Asia/Seoul 날짜 기준, 양 끝 포함(시작일 00:00 이상 ~ 종료일 다음 날 00:00 미만). 미래 날짜·뒤바뀐 기간은 거절한다.
- 결과는 숫자 통계와 일기 ID·날짜만 돌려준다(일기 원문은 돌려주지 않는다). 웹 화면과 PDF 가 같은 결과를 쓴다.
- 외부 LLM·유료 API 를 부르지 않는다. 일기 원문·토큰을 로그에 남기지 않는다.
- 주제: /stars·별자리와 같은 기준(DB diaries.topic, 비어 있으면 예전 AI 서비스 저장소에서 읽기만). 없으면 '주제 정보 없음'.
"""
from __future__ import annotations

from datetime import date
from typing import get_args

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app import ai_client
from app.config import settings
from app.db import supabase
from app.dependencies import get_current_user_id
from app.record_analytics import periods
from app.record_analytics.engine import analyze
from app.routers.diaries import is_missing_column, mark_topic_column_missing, topic_column_ready
from app.schemas.diary import Topic

router = APIRouter(prefix="/analytics", tags=["analytics"])

_TOPICS = set(get_args(Topic))
PAGE_SIZE = 1000
MAX_EXCLUDE_WORDS = 50
MAX_EXCLUDE_LENGTH = 20


def load_period_diaries(user_id: str, start: date, end: date) -> list[dict]:
    """본인 일기 중 기간 안의 것만(서버에서 거른다). 원문은 통계 계산에만 쓰고 응답에 넣지 않는다."""
    lo, hi = periods.utc_bounds(start, end)
    with_topic = topic_column_ready()
    rows: list[dict] = []
    offset = 0
    while True:
        columns = "id, content, created_at, topic" if with_topic else "id, content, created_at"
        try:
            batch = (
                supabase.table("diaries")
                .select(columns)
                .eq("user_id", user_id)
                .gte("created_at", lo)
                .lt("created_at", hi)
                .order("created_at")
                .order("id")
                .range(offset, offset + PAGE_SIZE - 1)
                .execute()
                .data
            )
        except Exception as exc:
            if not with_topic or not is_missing_column(exc, "topic"):
                raise
            mark_topic_column_missing()  # 주제 열이 아직 없는 DB: 주제 없이 처음부터 다시 읽는다
            with_topic, rows, offset = False, [], 0
            continue
        rows.extend(batch or [])
        if len(batch or []) < PAGE_SIZE:
            return rows
        offset += PAGE_SIZE


def attach_topics(user_id: str, rows: list[dict]) -> None:
    for row in rows:
        row["topic"] = row.get("topic") if row.get("topic") in _TOPICS else None
    missing = [str(r["id"]) for r in rows if r["topic"] is None]
    if not missing or not settings.topic_ai_fallback:
        return
    legacy = ai_client.diary_topics(user_id, missing, _TOPICS)  # 실패하면 None → 주제 정보 없음 그대로
    if legacy:
        for row in rows:
            if row["topic"] is None:
                row["topic"] = legacy.get(str(row["id"]))


def _clean_exclude(words: list[str]) -> list[str]:
    out: list[str] = []
    for word in words:
        for part in word.split(","):
            part = part.strip()
            if part and part not in out:
                if len(part) > MAX_EXCLUDE_LENGTH:
                    raise HTTPException(status_code=400, detail=f"숨길 단어는 {MAX_EXCLUDE_LENGTH}자까지 입력할 수 있어요.")
                out.append(part)
    if len(out) > MAX_EXCLUDE_WORDS:
        raise HTTPException(status_code=400, detail=f"숨길 단어는 {MAX_EXCLUDE_WORDS}개까지 정할 수 있어요.")
    return out


def validate_period(start: date, end: date, today: date) -> None:
    if start > end:
        raise HTTPException(status_code=400, detail="시작일이 종료일보다 늦어요. 기간을 다시 선택해 주세요.")
    if end > today:
        raise HTTPException(status_code=400, detail="미래 날짜는 분석할 수 없어요.")
    if periods.period_days(start, end) > periods.MAX_PERIOD_DAYS:
        raise HTTPException(status_code=400, detail="분석 기간은 최대 2년까지 선택할 수 있어요.")


class RecordAnalyticsRequest(BaseModel):
    start_date: date = Field(description="시작일(YYYY-MM-DD, Asia/Seoul, 포함)")
    end_date: date = Field(description="종료일(YYYY-MM-DD, Asia/Seoul, 포함)")
    exclude: list[str] = Field(default_factory=list, max_length=200, description="자주 사용한 단어에서 숨길 단어(사용자가 정함)")


@router.post("/records")
def record_analytics(body: RecordAnalyticsRequest, user_id: str = Depends(get_current_user_id)):
    validate_period(body.start_date, body.end_date, periods.today_kst())
    words = _clean_exclude(body.exclude)
    rows = load_period_diaries(user_id, body.start_date, body.end_date)
    attach_topics(user_id, rows)
    return analyze(rows, body.start_date, body.end_date, exclude_words=words)
