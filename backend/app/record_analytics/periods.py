"""[2026-11-30] 나의 기록 분석 — 날짜 기준(Asia/Seoul)과 그래프 집계 단위.

- 일기의 날짜 = diaries.created_at(작성 시각)을 한국 시간으로 바꾼 날짜. (일기에 따로 고르는 '기록 날짜' 필드는 없다.)
- 기간 [시작일, 종료일] 은 양 끝을 포함한다: 시작일 00:00(KST) 이상, 종료일 다음 날 00:00(KST) 미만.
- 한국은 1988년 이후 서머타임이 없어 +09:00 고정 시간대를 쓴다(서버에 시간대 데이터가 없어도 같은 결과).
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone

KST = timezone(timedelta(hours=9), "Asia/Seoul")
TIMEZONE_NAME = "Asia/Seoul"
MAX_PERIOD_DAYS = 731  # 최대 2년(윤년 포함)
DAY_UNIT_MAX_DAYS = 92  # 일별 그래프는 약 3개월까지만(점이 너무 많아지지 않게)


def today_kst(now: datetime | None = None) -> date:
    return (now or datetime.now(timezone.utc)).astimezone(KST).date()


def utc_bounds(start: date, end: date) -> tuple[str, str]:
    """[start 00:00 KST, end+1 00:00 KST) 를 UTC ISO 문자열로(DB 조회용)."""
    lo = datetime.combine(start, time.min, KST).astimezone(timezone.utc)
    hi = datetime.combine(end + timedelta(days=1), time.min, KST).astimezone(timezone.utc)
    fmt = "%Y-%m-%dT%H:%M:%SZ"
    return lo.strftime(fmt), hi.strftime(fmt)


def kst_date(created_at: str) -> date:
    """DB 시각 문자열(예: 2026-10-01T15:00:00+00:00, …Z) → 한국 날짜."""
    value = created_at.strip().replace("Z", "+00:00")
    moment = datetime.fromisoformat(value)
    if moment.tzinfo is None:  # 시간대가 없으면 DB 기본(UTC)으로 본다
        moment = moment.replace(tzinfo=timezone.utc)
    return moment.astimezone(KST).date()


def period_days(start: date, end: date) -> int:
    return (end - start).days + 1


def default_unit(days: int) -> str:
    if days <= 31:
        return "day"
    if days <= 180:
        return "week"
    return "month"


def available_units(days: int) -> list[str]:
    units = ["week", "month"]
    if days <= DAY_UNIT_MAX_DAYS:
        units.insert(0, "day")
    return units


@dataclass(frozen=True)
class Bucket:
    start: date
    end: date

    @property
    def key(self) -> str:
        return self.start.isoformat()


def buckets(start: date, end: date, unit: str) -> list[Bucket]:
    """기간을 일·주(월요일 시작)·월 단위로 나눈다. 첫·마지막 구간은 기간에 맞춰 잘린다."""
    out: list[Bucket] = []
    cursor = start
    while cursor <= end:
        if unit == "day":
            last = cursor
        elif unit == "week":
            last = cursor + timedelta(days=6 - cursor.weekday())
        elif unit == "month":
            next_month = date(cursor.year + (cursor.month == 12), cursor.month % 12 + 1, 1)
            last = next_month - timedelta(days=1)
        else:
            raise ValueError(f"unknown unit {unit}")
        last = min(last, end)
        out.append(Bucket(cursor, last))
        cursor = last + timedelta(days=1)
    return out


def bucket_index(buckets_: list[Bucket], day: date) -> int | None:
    lo, hi = 0, len(buckets_) - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        b = buckets_[mid]
        if day < b.start:
            hi = mid - 1
        elif day > b.end:
            lo = mid + 1
        else:
            return mid
    return None
