"""[2026-11-30] 나의 기록 분석 — 통계 계산(순수 함수, DB·네트워크 없음).

입력: 한 사용자의 일기 행 목록 [{id, content, created_at, topic}] 과 분석 기간.
출력: 웹 화면과 PDF 가 함께 쓰는 하나의 결과(JSON). PDF 는 이 결과를 다시 계산하지 않고 그대로 그린다.

원칙: 실제 기록에서 셀 수 있는 숫자만 낸다. 감정·성격·심리 상태를 추정하거나 원인을 해석하지 않는다.
"""
from __future__ import annotations

from datetime import date, datetime, timezone

from app.record_analytics import periods
from app.record_analytics.text import (
    count_characters,
    count_words,
    extract_keywords,
    find_expressions,
    load_expressions,
    load_keyword_rules,
    raw_expression_dictionary,
)

# 일기 주제(backend/app/schemas/diary.py Topic 과 같은 값·순서). 없거나 모르는 값은 '주제 정보 없음'.
TOPIC_ORDER = ("travel", "relationship", "study_achievement", "rest_daily", "challenge_activity", "other")
COOCCURRENCE_LIMIT = 10


def pct(part: int | float, whole: int | float) -> float:
    return round(part / whole * 100, 2) if whole else 0.0


def analyze(
    rows: list[dict],
    start: date,
    end: date,
    *,
    exclude_words: list[str] | None = None,
    now: datetime | None = None,
) -> dict:
    dictionary = load_expressions()
    rules = load_keyword_rules()
    days = periods.period_days(start, end)
    categories = dictionary.categories

    diaries = []
    for row in rows:
        day = periods.kst_date(str(row["created_at"]))
        if not (start <= day <= end):
            continue  # 조회 조건과 같은 기준으로 한 번 더 거른다
        diaries.append({
            "id": str(row["id"]),
            "date": day,
            "created_at": str(row["created_at"]),
            "content": str(row.get("content") or ""),
            "topic": row.get("topic") if row.get("topic") in TOPIC_ORDER else None,
        })
    diaries.sort(key=lambda d: (d["created_at"], d["id"]))
    total = len(diaries)

    for d in diaries:
        d["hits"] = find_expressions(d["content"], dictionary)
        d["words"] = count_words(d["content"])
        d["chars"] = count_characters(d["content"])

    total_words = sum(d["words"] for d in diaries)
    total_chars = sum(d["chars"] for d in diaries)
    active_days = len({d["date"] for d in diaries})

    summary = {
        "total_diaries": total,
        "active_days": active_days,
        "period_days": days,
        "active_ratio": pct(active_days, days),
        "total_characters": total_chars,
        "average_characters": round(total_chars / total, 2) if total else 0.0,
        "total_words": total_words,
    }

    # ---------------------------------------------------------------- 감정 관련 표현
    expressions = []
    for category in categories:
        per_diary = [(d, len(d["hits"][category.id])) for d in diaries]
        count = sum(n for _, n in per_diary)
        with_hits = [(d, n) for d, n in per_diary if n]
        term_counts: dict[str, int] = {}
        for d, _ in with_hits:
            for hit in d["hits"][category.id]:
                term_counts[hit.term] = term_counts.get(hit.term, 0) + 1
        order = {e.term: i for i, e in enumerate(category.entries)}
        expressions.append({
            "category": category.id,
            "label": category.label,
            "count": count,
            "diary_count": len(with_hits),
            "diary_ratio": pct(len(with_hits), total),
            "per_1000_words": round(count / total_words * 1000, 2) if total_words else 0.0,
            "terms": [{"term": t, "count": c} for t, c in sorted(term_counts.items(), key=lambda kv: (-kv[1], order[kv[0]]))],
            "diaries": [{"id": d["id"], "date": d["date"].isoformat(), "count": n} for d, n in with_hits],
        })

    # ---------------------------------------------------------------- 기간별 변화
    series = {}
    for unit in periods.available_units(days):
        bs = periods.buckets(start, end, unit)
        rows_out = [{
            "start": b.start.isoformat(), "end": b.end.isoformat(), "diaries": 0, "words": 0,
            "counts": {c.id: 0 for c in categories},
        } for b in bs]
        for d in diaries:
            i = periods.bucket_index(bs, d["date"])
            if i is None:
                continue
            rows_out[i]["diaries"] += 1
            rows_out[i]["words"] += d["words"]
            for c in categories:
                rows_out[i]["counts"][c.id] += len(d["hits"][c.id])
        series[unit] = rows_out

    # ---------------------------------------------------------------- 자주 사용한 단어
    keyword_docs = extract_keywords(
        [d["content"] for d in diaries],
        [[(h.start, h.end) for hits in d["hits"].values() for h in hits] for d in diaries],
        exclude=set(exclude_words or []),
        rules=rules,
    )
    word_count: dict[str, int] = {}
    word_diaries: dict[str, list[int]] = {}
    for i, doc in enumerate(keyword_docs):
        for word, n in doc.counts.items():
            word_count[word] = word_count.get(word, 0) + n
            word_diaries.setdefault(word, []).append(i)
    ranked = sorted(
        (w for w, n in word_count.items() if n >= rules.min_count),
        key=lambda w: (-word_count[w], -len(word_diaries[w]), w),
    )[: rules.limit]
    frequent_words = [{"word": w, "count": word_count[w], "diary_count": len(word_diaries[w])} for w in ranked]

    # ---------------------------------------------------------------- 주제
    topic_counts = {t: 0 for t in TOPIC_ORDER}
    unassigned = 0
    for d in diaries:
        if d["topic"]:
            topic_counts[d["topic"]] += 1
        else:
            unassigned += 1
    topics = {
        "items": [{"topic": t, "count": n, "ratio": pct(n, total)} for t, n in topic_counts.items()],
        "unassigned": {"count": unassigned, "ratio": pct(unassigned, total)},
    }

    # ---------------------------------------------------------------- 함께 등장한 표현(단어 × 감정 범주, 같은 일기 기준)
    cooccurrences = []
    for rank, word in enumerate(ranked):
        word_set = set(word_diaries[word])
        for c_index, c in enumerate(categories):
            both = [diaries[i] for i in sorted(word_set) if diaries[i]["hits"][c.id]]
            if both:
                cooccurrences.append({
                    "word": word, "category": c.id, "label": c.label, "diary_count": len(both),
                    "diary_ids": [d["id"] for d in both], "_rank": rank, "_c": c_index,
                })
    cooccurrences.sort(key=lambda x: (-x["diary_count"], x["_rank"], x["_c"]))
    for item in cooccurrences:
        item.pop("_rank"), item.pop("_c")

    raw = raw_expression_dictionary()
    return {
        "period": {"start": start.isoformat(), "end": end.isoformat(), "timezone": periods.TIMEZONE_NAME, "days": days},
        "generated_at": (now or datetime.now(timezone.utc)).astimezone(periods.KST).isoformat(timespec="seconds"),
        "summary": summary,
        "expressions": expressions,
        "time_series": {
            "default_unit": periods.default_unit(days),
            "units": series,
        },
        "frequent_words": frequent_words,
        "topics": topics,
        "cooccurrences": cooccurrences[:COOCCURRENCE_LIMIT],
        "basis": {
            "timezone": periods.TIMEZONE_NAME,
            "date_field": "created_at",
            "character_rule": "with_spaces",
            "dictionary_version": dictionary.version,
            "keyword_rules_version": rules.version,
            "keyword_min_count": rules.min_count,
            "keyword_limit": rules.limit,
            "excluded_word_count": len({w.strip() for w in (exclude_words or []) if w.strip()}),
            "dictionary": [
                {"category": c["id"], "label": c["label"], "terms": [e["term"] for e in c["entries"]]}
                for c in raw["categories"]
            ],
        },
    }
