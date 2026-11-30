"""[2026-11-30] 나의 기록 분석 — 한국어 텍스트 규칙(외부 API·LLM·형태소 분석기 없이 동작).

- 감정 관련 '표현' 세기: dictionary/expressions_ko.json 의 정규식 사전으로 출현 구간을 찾는다.
  같은 범주 안에서 겹치는 구간은 한 번만 센다(사전 앞쪽 항목이 먼저 차지). 문맥(부정문·인용)은 해석하지 않는다.
- 어절 수: 띄어쓰기로 나눈 덩어리 중 글자·숫자가 있는 것.
- 자주 사용한 단어: dictionary/keywords_ko.json 규칙(조사 떼기, '…하다' 꼴 앞부분, 끝맺음·불용어 제외)으로
  명사에 가까운 단어를 고른다. 이메일·주소·전화번호·숫자·영문은 미리 지우고, 이름으로 보이는 말(○○씨·○○님)은 뺀다.
"""
from __future__ import annotations

import json
import re
import unicodedata
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

_DICT_DIR = Path(__file__).parent / "dictionary"
_LETTERS = "0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ"
# 어절 첫머리: 바로 앞이 글자·숫자가 아니어야 한다(문장 시작·공백·문장부호 뒤).
_WORD_START = f"(?<![{_LETTERS}])"
_HAS_LETTER = re.compile(f"[{_LETTERS}]")


def normalize(text: str | None) -> str:
    """같은 글자를 같은 코드로(맥에서 온 풀어쓴 한글 등). 내용은 바꾸지 않는다."""
    return unicodedata.normalize("NFC", text or "")


# ---------------------------------------------------------------- 감정 관련 표현

@dataclass(frozen=True)
class ExpressionEntry:
    term: str
    regex: re.Pattern


@dataclass(frozen=True)
class ExpressionCategory:
    id: str
    label: str
    entries: tuple[ExpressionEntry, ...]


@dataclass(frozen=True)
class ExpressionDictionary:
    version: str
    categories: tuple[ExpressionCategory, ...]

    @property
    def ids(self) -> list[str]:
        return [c.id for c in self.categories]


def compile_pattern(entry: dict) -> re.Pattern:
    body = entry["pattern"].replace(" ", r"\s*")
    pattern = f"(?:{body})"
    for after in entry.get("not_followed_by", []):
        pattern += f"(?!{re.escape(after)})"
    if not entry.get("inside"):
        pattern = _WORD_START + pattern
    return re.compile(pattern)


@lru_cache(maxsize=1)
def load_expressions() -> ExpressionDictionary:
    raw = json.loads((_DICT_DIR / "expressions_ko.json").read_text(encoding="utf-8"))
    categories = tuple(
        ExpressionCategory(
            id=c["id"],
            label=c["label"],
            entries=tuple(ExpressionEntry(term=e["term"], regex=compile_pattern(e)) for e in c["entries"]),
        )
        for c in raw["categories"]
    )
    return ExpressionDictionary(version=raw["version"], categories=categories)


@lru_cache(maxsize=1)
def raw_expression_dictionary() -> dict:
    return json.loads((_DICT_DIR / "expressions_ko.json").read_text(encoding="utf-8"))


@dataclass(frozen=True)
class ExpressionHit:
    start: int
    end: int
    term: str


def find_expressions(text: str, dictionary: ExpressionDictionary | None = None) -> dict[str, list[ExpressionHit]]:
    """범주별 출현 구간(시작 순). 같은 범주 안에서 겹치는 구간은 먼저 잡힌 항목 하나만 남긴다."""
    dictionary = dictionary or load_expressions()
    text = normalize(text)
    out: dict[str, list[ExpressionHit]] = {}
    for category in dictionary.categories:
        claimed: list[ExpressionHit] = []
        for entry in category.entries:
            for m in entry.regex.finditer(text):
                start, end = m.span()
                if start == end or any(start < h.end and h.start < end for h in claimed):
                    continue
                claimed.append(ExpressionHit(start, end, entry.term))
        out[category.id] = sorted(claimed, key=lambda h: h.start)
    return out


def count_words(text: str) -> int:
    """어절 수: 띄어쓰기(공백·줄바꿈)로 나눈 덩어리 중 글자나 숫자가 하나라도 있는 것."""
    return sum(1 for chunk in normalize(text).split() if _HAS_LETTER.search(chunk))


def count_characters(text: str) -> int:
    """글자 수: 저장된 일기 내용 그대로의 길이(공백·줄바꿈 포함). 행성 크기 계산(len(content))과 같은 기준."""
    return len(normalize(text))


# ---------------------------------------------------------------- 자주 사용한 단어

@dataclass(frozen=True)
class KeywordRules:
    version: str
    min_count: int
    limit: int
    min_length: int
    max_length: int
    josa: tuple[str, ...]
    plural: str
    light_verb: re.Pattern
    hard_endings: tuple[str, ...]
    soft_endings: frozenset[str]
    name_suffixes: frozenset[str]
    titles: frozenset[str]
    stopwords: frozenset[str]


@lru_cache(maxsize=1)
def load_keyword_rules() -> KeywordRules:
    raw = json.loads((_DICT_DIR / "keywords_ko.json").read_text(encoding="utf-8"))
    light = "|".join(sorted(map(re.escape, raw["light_verbs"]), key=len, reverse=True))
    return KeywordRules(
        version=raw["version"],
        min_count=int(raw["min_count"]),
        limit=int(raw["limit"]),
        min_length=int(raw["min_length"]),
        max_length=int(raw["max_length"]),
        josa=tuple(sorted(raw["josa"], key=len, reverse=True)),
        plural=raw["plural"],
        # 앞부분 2글자 이상 + 하/했/되… (공부했다→공부, 운동하고→운동). 가장 짧은 앞부분을 쓴다.
        light_verb=re.compile(f"^([가-힣]{{2,}}?)(?:{light})"),
        hard_endings=tuple(raw["hard_endings"]),
        soft_endings=frozenset(raw["soft_endings"]),
        name_suffixes=frozenset(raw["name_suffixes"]),
        titles=frozenset(raw["titles"]),
        stopwords=frozenset(raw["stopwords"]),
    )


_EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
_URL = re.compile(r"(?:https?://|www\.)\S+", re.IGNORECASE)
_PHONE = re.compile(r"(?<!\d)(?:\+?82[-.\s]?)?0?\d{1,2}[-.\s]?\d{3,4}[-.\s]?\d{4}(?!\d)")
_HANGUL_RUN = re.compile(r"[가-힣]+")
_SSANG_SIOT_FINAL = 20  # 한글 받침 'ㅆ' 의 번호(갔/했/었 → 지난 일을 나타내는 끝맺음)


def scrub_personal(text: str) -> str:
    """단어 집계 전에 이메일·웹 주소·전화번호를 지운다(결과에 절대 나오지 않게)."""
    text = _EMAIL.sub(" ", text)
    text = _URL.sub(" ", text)
    return _PHONE.sub(" ", text)


_WORD_CHAR = re.compile(f"[{_LETTERS}]")


def _blank(text: str, spans: list[tuple[int, int]]) -> str:
    """감정 표현 구간을 지운다. 표현 뒤에 붙은 어미까지(어절 끝까지) 지워 '행복하다'의 '하다'가 단어로 남지 않게 한다."""
    if not spans:
        return text
    chars = list(text)
    for start, end in spans:
        while end < len(chars) and _WORD_CHAR.match(chars[end]):
            end += 1
        for i in range(start, end):
            chars[i] = " "
    return "".join(chars)


def _final_consonant(syllable: str) -> int:
    code = ord(syllable) - 0xAC00
    return code % 28 if 0 <= code < 11172 else -1


@dataclass
class _Token:
    text: str
    light: str | None = None   # '…하다' 꼴 앞부분
    josa: str | None = None    # 조사를 뗀 앞부분
    name_base: str | None = None  # ○○씨·○○님 의 ○○ (호칭 목록에 없는 말)
    title_word: str | None = None  # 선생님·부모님 처럼 호칭 목록에 있는 말(그대로 쓴다)


def _parse(token: str, rules: KeywordRules) -> _Token:
    parsed = _Token(token)
    stripped = token
    for josa in rules.josa:
        if token.endswith(josa) and len(token) - len(josa) >= 2:
            stripped = token[: -len(josa)]
            parsed.josa = stripped
            break
    # 이름 꼴: (조사를 뗀 뒤) ○○씨 / ○○님
    for base_source in (stripped, token):
        if len(base_source) >= 3 and base_source[-1] in rules.name_suffixes:
            base = base_source[:-1]
            if base in rules.titles:
                parsed.title_word = base_source
            else:
                parsed.name_base = base
            return parsed
    m = rules.light_verb.match(token)
    if m:
        parsed.light = m.group(1)
    return parsed


@dataclass
class KeywordDoc:
    """일기 한 편에서 고른 단어와 횟수(순서 유지)."""
    counts: dict[str, int] = field(default_factory=dict)


@dataclass
class _ParsedDoc:
    tokens: list[_Token]


def _prepare(text: str, expression_spans: list[tuple[int, int]], rules: KeywordRules) -> _ParsedDoc:
    cleaned = scrub_personal(_blank(normalize(text), expression_spans))
    return _ParsedDoc([_parse(t, rules) for t in _HANGUL_RUN.findall(cleaned)])


def extract_keywords(
    texts: list[str],
    expression_spans: list[list[tuple[int, int]]],
    *,
    exclude: set[str] | None = None,
    rules: KeywordRules | None = None,
) -> list[KeywordDoc]:
    """여러 일기(같은 분석 기간)에서 단어를 고른다. 조사와 함께 쓰인 적이 있는지는 기간 전체를 보고 판단한다."""
    rules = rules or load_keyword_rules()
    exclude = {normalize(w).strip() for w in (exclude or set()) if w and w.strip()}
    docs = [_prepare(t, s, rules) for t, s in zip(texts, expression_spans)]

    # 1차: 조사·'…하다'와 함께 쓰인 앞부분(명사 근거)과 이름으로 보이는 말을 모은다.
    evidence: set[str] = set()
    names: set[str] = set()
    for doc in docs:
        prev: str | None = None
        for tok in doc.tokens:
            if tok.text in rules.name_suffixes and prev:
                names.add(prev)  # '민수 씨'
            if tok.name_base:
                names.add(tok.name_base)
            for stem in (tok.josa, tok.light):
                if stem:
                    evidence.add(stem)
                    if stem.endswith(rules.plural) and len(stem) >= 3:
                        evidence.add(stem[:-1])
            prev = tok.josa or tok.text

    def resolve(tok: _Token) -> str | None:
        if tok.name_base or tok.text in rules.name_suffixes:
            return None
        if tok.title_word:
            return tok.title_word
        if tok.light:
            stem = tok.light
        elif tok.josa:
            # '고양이'처럼 끝 글자가 조사와 같은 낱말: 다른 곳에서 '고양이가'로 쓰였다면 통째로 낱말로 본다.
            stem = tok.text if tok.text in evidence else tok.josa
        else:
            stem = tok.text
        if stem.endswith(rules.plural) and len(stem) >= 3:
            stem = stem[:-1]  # 친구들 → 친구
        return stem if _acceptable(stem, evidence, rules) else None

    out: list[KeywordDoc] = []
    for doc in docs:
        counts: dict[str, int] = {}
        for tok in doc.tokens:
            stem = resolve(tok)
            if stem is None or stem in names or stem in exclude:
                continue
            counts[stem] = counts.get(stem, 0) + 1
        out.append(KeywordDoc(counts))
    return out


def _acceptable(stem: str, evidence: set[str], rules: KeywordRules) -> bool:
    if not (rules.min_length <= len(stem) <= rules.max_length) or stem in rules.stopwords:
        return False
    if _final_consonant(stem[-1]) == _SSANG_SIOT_FINAL:
        return False  # 갔/했/었/있 … 끝맺음
    if any(stem.endswith(e) for e in rules.hard_endings):
        return False
    # 끝 글자가 끝맺음·조사처럼 보이는 낱말(바다·먹고·내가)은 기간 안에서 조사와 함께 쓰인 적이 있을 때만 단어로 본다.
    soft = stem[-1] in rules.soft_endings or (len(stem) == 2 and stem[-1] in rules.josa)
    return not soft or stem in evidence
