"""[2026-11-30] 나의 기록 분석: 기간·표현 집계·단어·주제·동시 출현·API 권한 테스트(실제 DB·네트워크 없음)."""
import json
from datetime import date, datetime, timezone

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.dependencies import get_current_user_id
from app.main import app
from app.record_analytics import periods
from app.record_analytics.engine import analyze
from app.record_analytics.text import (
    compile_pattern,
    count_characters,
    count_words,
    extract_keywords,
    find_expressions,
    raw_expression_dictionary,
)
from app.routers import record_analytics as router_mod

NOW = datetime(2026, 11, 30, 3, 0, tzinfo=timezone.utc)  # 2026-11-30 12:00 KST


def row(i, created_at, content, topic=None):
    return {"id": f"d{i}", "created_at": created_at, "content": content, "topic": topic}


def counts(text):
    return {k: len(v) for k, v in find_expressions(text).items() if v}


def expr(result, category):
    return next(e for e in result["expressions"] if e["category"] == category)


# ------------------------------------------------------------------ 표현 사전

def test_dictionary_examples_match_and_non_examples_do_not():
    for category in raw_expression_dictionary()["categories"]:
        for entry in category["entries"]:
            rx = compile_pattern(entry)
            for text in entry.get("examples", []):
                assert rx.search(text), (category["id"], entry["term"], text)
            for text in entry.get("non_examples", []):
                assert not rx.search(text), (category["id"], entry["term"], text)


def test_same_expression_counted_every_time():
    assert counts("불안했다. 정말 불안했다. 불안!") == {"anxiety": 3}


def test_several_categories_in_one_diary():
    assert counts("행복했지만 조금 걱정됐고 짜증도 났다.") == {"joy": 1, "anxiety": 1, "anger": 1}


def test_conjugations_and_spacing_variants():
    assert counts("우울해. 우울했던 날. 우울하다고 썼다.")["depression"] == 3
    assert counts("걱정돼 / 걱정 돼 / 걱정이 됐다")["anxiety"] == 3
    assert counts("화가 났다. 화났다. 화 났다.")["anger"] == 3
    assert counts("눈물이 났다. 눈물나.")["sadness"] == 2


def test_punctuation_around_expression():
    assert counts("(설렌다!) \"기대돼…\" 두근두근?")["excitement"] == 3


def test_negation_and_quotes_are_still_counted_as_expressions():
    # 문맥을 해석하지 않고 '우울 관련 표현 출현'으로만 센다(보고서에 이 기준을 밝힌다).
    text = "오늘은 우울했다. 오늘은 우울하지 않았다. 친구가 우울하다고 말했다. 우울하다는 노래 가사가 기억났다."
    assert counts(text) == {"depression": 4}


def test_overlapping_spans_in_one_category_count_once():
    assert counts("우울적이었다")["depression"] == 1  # '우울'과 '울적'이 겹침 → 1회


def test_word_boundary_prevents_false_hits():
    assert counts("영화나 볼까. 대화가 나왔다. 정신나간 소리. 와이파이가 불안정했다.") == {}


def test_empty_text():
    assert counts("") == {}
    assert count_words("") == 0
    assert count_characters("") == 0


def test_word_and_character_rules():
    assert count_words("오늘은  맑음.\n\n산책 ! 했다") == 4  # '!' 만 있는 덩어리는 어절이 아니다
    assert count_characters("가 나\n다") == 5  # 공백·줄바꿈 포함


# ------------------------------------------------------------------ 기간

def test_utc_bounds_cover_whole_kst_days():
    lo, hi = periods.utc_bounds(date(2026, 10, 1), date(2026, 10, 31))
    assert lo == "2026-09-30T15:00:00Z"
    assert hi == "2026-10-31T15:00:00Z"  # 종료일 다음 날 00:00 KST 미만


def test_kst_date_boundary():
    assert periods.kst_date("2026-09-30T14:59:59+00:00") == date(2026, 9, 30)
    assert periods.kst_date("2026-09-30T15:00:00Z") == date(2026, 10, 1)
    assert periods.kst_date("2026-12-31T15:30:00.123456+00:00") == date(2027, 1, 1)


def test_engine_keeps_only_rows_inside_period_including_both_ends():
    rows = [
        row(1, "2026-09-30T14:59:59+00:00", "전날 밤"),       # 9/30 KST → 제외
        row(2, "2026-09-30T15:00:00+00:00", "첫날 자정"),     # 10/1 00:00 KST → 포함
        row(3, "2026-10-31T14:59:59+00:00", "마지막 날 밤"),  # 10/31 23:59:59 KST → 포함
        row(4, "2026-10-31T15:00:00+00:00", "다음 달"),       # 11/1 KST → 제외
    ]
    r = analyze(rows, date(2026, 10, 1), date(2026, 10, 31), now=NOW)
    assert r["summary"]["total_diaries"] == 2
    assert r["period"] == {"start": "2026-10-01", "end": "2026-10-31", "timezone": "Asia/Seoul", "days": 31}


def test_same_start_and_end_day():
    rows = [row(1, "2026-11-01T01:00:00+00:00", "하루")]
    r = analyze(rows, date(2026, 11, 1), date(2026, 11, 1), now=NOW)
    assert r["summary"]["period_days"] == 1
    assert r["summary"]["active_ratio"] == 100.0


def test_empty_period_has_no_division_errors():
    r = analyze([], date(2026, 10, 1), date(2026, 10, 31), now=NOW)
    s = r["summary"]
    assert (s["total_diaries"], s["active_days"], s["average_characters"], s["active_ratio"]) == (0, 0, 0.0, 0.0)
    assert all(e["count"] == 0 and e["diary_ratio"] == 0.0 and e["per_1000_words"] == 0.0 for e in r["expressions"])
    assert r["frequent_words"] == [] and r["cooccurrences"] == []
    assert r["topics"]["unassigned"] == {"count": 0, "ratio": 0.0}


def test_single_diary_period():
    r = analyze([row(1, "2026-10-05T03:00:00+00:00", "행복한 하루였다")], date(2026, 10, 1), date(2026, 10, 7), now=NOW)
    assert r["summary"]["total_diaries"] == 1
    assert expr(r, "joy")["diary_ratio"] == 100.0


def test_summary_with_several_diaries_on_same_day():
    rows = [
        row(1, "2026-10-03T00:00:00+00:00", "가나다"),          # 10/3
        row(2, "2026-10-03T10:00:00+00:00", "가나 다라"),       # 10/3 (같은 날)
        row(3, "2026-10-10T00:00:00+00:00", "가"),              # 10/10
    ]
    r = analyze(rows, date(2026, 10, 1), date(2026, 10, 31), now=NOW)
    s = r["summary"]
    assert s["total_diaries"] == 3
    assert s["active_days"] == 2
    assert s["active_ratio"] == round(2 / 31 * 100, 2)
    assert s["total_characters"] == 3 + 5 + 1
    assert s["average_characters"] == 3.0
    assert s["total_words"] == 1 + 2 + 1


def test_expression_metrics_are_kept_separate():
    rows = [
        row(1, "2026-10-01T03:00:00+00:00", "불안했다 불안했다 걱정됐다 그리고 산책"),  # 불안 3회, 5어절
        row(2, "2026-10-02T03:00:00+00:00", "평범한 하루 끝"),                          # 0회, 3어절
        row(3, "2026-10-03T03:00:00+00:00", "초조했다"),                                # 1회, 1어절
    ]
    a = expr(analyze(rows, date(2026, 10, 1), date(2026, 10, 3), now=NOW), "anxiety")
    assert a["count"] == 4
    assert a["diary_count"] == 2
    assert a["diary_ratio"] == round(2 / 3 * 100, 2)
    assert a["per_1000_words"] == round(4 / 9 * 1000, 2)  # 전체 9어절
    assert a["terms"][0] == {"term": "불안", "count": 2}
    assert [d["id"] for d in a["diaries"]] == ["d1", "d3"]


# ------------------------------------------------------------------ 그래프 집계 단위

def test_units_by_period_length():
    assert periods.default_unit(7) == "day"
    assert periods.default_unit(31) == "day"
    assert periods.default_unit(92) == "week"
    assert periods.default_unit(181) == "month"
    assert periods.available_units(92) == ["day", "week", "month"]
    assert periods.available_units(93) == ["week", "month"]


def test_week_buckets_are_clipped_to_period():
    bs = periods.buckets(date(2026, 10, 1), date(2026, 10, 14), "week")  # 10/1 은 목요일
    assert [(b.start.isoformat(), b.end.isoformat()) for b in bs] == [
        ("2026-10-01", "2026-10-04"), ("2026-10-05", "2026-10-11"), ("2026-10-12", "2026-10-14")]


def test_month_buckets_cross_year_end():
    bs = periods.buckets(date(2026, 11, 20), date(2027, 1, 10), "month")
    assert [(b.start.isoformat(), b.end.isoformat()) for b in bs] == [
        ("2026-11-20", "2026-11-30"), ("2026-12-01", "2026-12-31"), ("2027-01-01", "2027-01-10")]


def test_time_series_counts_land_in_right_bucket():
    rows = [
        row(1, "2026-12-31T14:00:00+00:00", "행복했다"),   # 12/31 23:00 KST
        row(2, "2026-12-31T15:30:00+00:00", "행복 행복"),  # 1/1 00:30 KST
    ]
    r = analyze(rows, date(2026, 12, 30), date(2027, 1, 2), now=NOW)
    day = {b["start"]: b["counts"]["joy"] for b in r["time_series"]["units"]["day"]}
    assert day == {"2026-12-30": 0, "2026-12-31": 1, "2027-01-01": 2, "2027-01-02": 0}
    month = r["time_series"]["units"]["month"]
    assert [(b["start"], b["counts"]["joy"], b["diaries"]) for b in month] == [("2026-12-30", 1, 1), ("2027-01-01", 2, 1)]


# ------------------------------------------------------------------ 단어

def test_frequent_words_strip_particles_and_skip_predicates():
    texts = ["친구들이랑 학교에서 시험 공부를 했다.", "시험이 끝나고 친구와 여행을 갔다.", "여행 계획을 세웠다. 공부했다."]
    docs = extract_keywords(texts, [[] for _ in texts])
    merged = {}
    for d in docs:
        for w, n in d.counts.items():
            merged[w] = merged.get(w, 0) + n
    assert merged["친구"] == 2 and merged["시험"] == 2 and merged["여행"] == 2 and merged["공부"] == 2
    assert not any(w.endswith(("했다", "갔다", "세웠다")) for w in merged)


def test_personal_information_is_never_a_keyword():
    texts = ["민수씨랑 민수씨 이야기. 010-1234-5678 로 연락. me@example.com 주소 https://x.example/a 지은 씨도 왔다. 지은 지은"]
    words = extract_keywords(texts, [[]])[0].counts
    assert "민수" not in words and "민수씨" not in words and "지은" not in words
    assert not any(ch.isdigit() for w in words for ch in w)


def test_keywords_min_count_ties_and_exclude_list():
    rows = [
        row(1, "2026-10-01T03:00:00+00:00", "학교 학교 친구 친구 여행"),
        row(2, "2026-10-02T03:00:00+00:00", "학교 친구 가족"),
    ]
    r = analyze(rows, date(2026, 10, 1), date(2026, 10, 2), now=NOW)
    # 같은 횟수(3회)면 등장한 일기 수 → 가나다순. 1회 단어(여행·가족)는 2회 미만이라 빠진다.
    assert [(w["word"], w["count"]) for w in r["frequent_words"]] == [("친구", 3), ("학교", 3)]
    r2 = analyze(rows, date(2026, 10, 1), date(2026, 10, 2), exclude_words=["친구"], now=NOW)
    assert [w["word"] for w in r2["frequent_words"]] == ["학교"]
    assert r2["basis"]["excluded_word_count"] == 1


def test_endings_left_after_emotion_words_are_not_keywords():
    rows = [row(i, f"2026-10-0{i}T03:00:00+00:00", "다행이고 행복하다. 기뻐하다. 시험 시험") for i in (1, 2)]
    words = [w["word"] for w in analyze(rows, date(2026, 10, 1), date(2026, 10, 2), now=NOW)["frequent_words"]]
    assert words == ["시험"]  # "행복하다"·"기뻐하다" 의 "하다" 가 남지 않는다


def test_emotion_expressions_are_not_listed_as_keywords():
    rows = [row(i, f"2026-10-0{i}T03:00:00+00:00", "시험 걱정 걱정 행복") for i in (1, 2)]
    words = [w["word"] for w in analyze(rows, date(2026, 10, 1), date(2026, 10, 2), now=NOW)["frequent_words"]]
    assert words == ["시험"]


# ------------------------------------------------------------------ 주제·동시 출현

def test_topics_with_unassigned_records():
    rows = [
        row(1, "2026-10-01T03:00:00+00:00", "a", "travel"),
        row(2, "2026-10-02T03:00:00+00:00", "b", "travel"),
        row(3, "2026-10-03T03:00:00+00:00", "c", None),
        row(4, "2026-10-04T03:00:00+00:00", "d", "unknown-value"),
    ]
    t = analyze(rows, date(2026, 10, 1), date(2026, 10, 4), now=NOW)["topics"]
    assert {i["topic"]: i["count"] for i in t["items"]}["travel"] == 2
    assert t["unassigned"] == {"count": 2, "ratio": 50.0}


def test_cooccurrence_counts_each_diary_once():
    rows = [
        row(1, "2026-10-01T03:00:00+00:00", "시험 시험 불안 불안 불안"),  # 여러 번 나와도 1건
        row(2, "2026-10-02T03:00:00+00:00", "시험 걱정"),
        row(3, "2026-10-03T03:00:00+00:00", "시험 행복"),
    ]
    r = analyze(rows, date(2026, 10, 1), date(2026, 10, 3), now=NOW)
    pair = next(c for c in r["cooccurrences"] if c["word"] == "시험" and c["category"] == "anxiety")
    assert pair["diary_count"] == 2 and pair["diary_ids"] == ["d1", "d2"]
    assert r["cooccurrences"][0] == pair  # 많은 순


# ------------------------------------------------------------------ API

class _Result:
    def __init__(self, data):
        self.data = data


class _FakeQuery:
    """diaries 표 흉내: eq·gte·lt·order·range 를 실제로 적용한다."""

    def __init__(self, store, log):
        self.store, self.log = store, log
        self.filters, self.orders, self.window, self.columns = [], [], None, None

    def select(self, columns):
        self.columns = [c.strip() for c in columns.split(",")]
        return self

    def eq(self, col, val):
        self.filters.append(lambda r: str(r[col]) == str(val)); return self

    def gte(self, col, val):
        self.filters.append(lambda r: _ts(r[col]) >= _ts(val)); return self

    def lt(self, col, val):
        self.filters.append(lambda r: _ts(r[col]) < _ts(val)); return self

    def order(self, col, desc=False):
        self.orders.append(col); return self

    def range(self, a, b):
        self.window = (a, b); return self

    def execute(self):
        rows = [r for r in self.store if all(f(r) for f in self.filters)]
        rows.sort(key=lambda r: tuple(str(r[c]) for c in self.orders))
        if self.window:
            rows = rows[self.window[0]: self.window[1] + 1]
        self.log.append(len(rows))
        return _Result([{c: r.get(c) for c in self.columns} for r in rows])


def _ts(value):
    return datetime.fromisoformat(str(value).replace("Z", "+00:00"))


@pytest.fixture
def api(monkeypatch):
    store = [
        {"id": "a1", "user_id": "me", "created_at": "2026-10-01T03:00:00+00:00", "content": "비밀 문장: 시험이 걱정됐다", "topic": "study_achievement"},
        {"id": "a2", "user_id": "me", "created_at": "2026-10-02T03:00:00+00:00", "content": "시험 끝 행복", "topic": None},
        {"id": "b1", "user_id": "other", "created_at": "2026-10-01T05:00:00+00:00", "content": "남의 일기 우울 우울", "topic": "travel"},
    ]
    log = []

    class _Supa:
        def table(self, name):
            assert name == "diaries"
            return _FakeQuery(store, log)

    monkeypatch.setattr(router_mod, "supabase", _Supa())
    monkeypatch.setattr(router_mod.periods, "today_kst", lambda now=None: date(2026, 11, 30))
    monkeypatch.setattr(router_mod.settings, "topic_ai_fallback", True)
    calls = []
    monkeypatch.setattr(router_mod.ai_client, "diary_topics", lambda uid, ids, allowed: calls.append((uid, ids)) or {"a2": "travel"})
    app.dependency_overrides[get_current_user_id] = lambda: "me"
    yield TestClient(app), store, log, calls
    app.dependency_overrides.pop(get_current_user_id, None)


def test_api_returns_only_own_diaries_without_text(api):
    client, _, _, calls = api
    res = client.post("/analytics/records", json={"start_date": "2026-10-01", "end_date": "2026-10-31"})
    assert res.status_code == 200
    body = res.json()
    assert body["summary"]["total_diaries"] == 2
    assert expr(body, "depression")["count"] == 0  # 다른 사용자 일기는 세지 않는다
    dumped = json.dumps(body, ensure_ascii=False)
    assert "비밀 문장" not in dumped and "남의 일기" not in dumped  # 원문은 돌려주지 않는다
    assert calls == [("me", ["a2"])]  # 주제가 빈 본인 일기만 예전 저장소에서 보충
    assert {i["topic"]: i["count"] for i in body["topics"]["items"]}["travel"] == 1


def test_api_pages_through_many_rows(api, monkeypatch):
    client, store, log, _ = api
    monkeypatch.setattr(router_mod, "PAGE_SIZE", 2)
    store.extend({"id": f"x{i}", "user_id": "me", "created_at": f"2026-10-1{i}T03:00:00+00:00", "content": "가", "topic": None} for i in range(5))
    res = client.post("/analytics/records", json={"start_date": "2026-10-01", "end_date": "2026-10-31"})
    assert res.json()["summary"]["total_diaries"] == 7
    assert log == [2, 2, 2, 1]


@pytest.mark.parametrize("params, message", [
    ({"start_date": "2026-10-31", "end_date": "2026-10-01"}, "시작일이 종료일보다"),
    ({"start_date": "2026-11-01", "end_date": "2026-12-01"}, "미래 날짜"),
    ({"start_date": "2023-01-01", "end_date": "2026-11-30"}, "최대 2년"),
])
def test_api_rejects_invalid_periods(api, params, message):
    res = api[0].post("/analytics/records", json=params)
    assert res.status_code == 400 and message in res.json()["detail"]


def test_api_rejects_malformed_dates(api):
    assert api[0].post("/analytics/records", json={"start_date": "2026-13-01", "end_date": "2026-10-01"}).status_code == 422


def test_api_exclude_list_limits(api):
    client = api[0]
    ok = client.post("/analytics/records", json={"start_date": "2026-10-01", "end_date": "2026-10-31", "exclude": ["시험", "끝"]})
    assert ok.status_code == 200 and ok.json()["basis"]["excluded_word_count"] == 2
    too_long = client.post("/analytics/records", json={"start_date": "2026-10-01", "end_date": "2026-10-31", "exclude": ["가" * 21]})
    assert too_long.status_code == 400


def test_api_accepts_comma_separated_exclude_and_keeps_words_out_of_url(api):
    client = api[0]
    res = client.post("/analytics/records", json={"start_date": "2026-10-01", "end_date": "2026-10-31", "exclude": ["시험,끝"]})
    assert res.status_code == 200 and res.json()["basis"]["excluded_word_count"] == 2
    assert "?" not in str(res.request.url)  # 숨길 단어는 주소에 실리지 않는다


def test_api_requires_login():
    client = TestClient(app)
    assert client.post("/analytics/records", json={"start_date": "2026-10-01", "end_date": "2026-10-31"}).status_code in (401, 422)
    res = client.post("/analytics/records", json={"start_date": "2026-10-01", "end_date": "2026-10-31"},
                      headers={"Authorization": "Token abc"})
    assert res.status_code == 401


def test_validate_period_allows_today_and_single_day():
    router_mod.validate_period(date(2026, 11, 30), date(2026, 11, 30), date(2026, 11, 30))
    with pytest.raises(HTTPException):
        router_mod.validate_period(date(2026, 11, 30), date(2026, 12, 1), date(2026, 11, 30))
