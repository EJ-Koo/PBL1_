"""[NEW FILE 2026-12-07] 나만의 별자리(Level 4) 도안 라이브러리.

LLM 이 윤곽선을 직접 그리면 알아보기 어려운 모양이 자주 나왔다(예: 통기타 → 찌그러진 다각형).
그래서 모양은 사람이 미리 그리고 눈으로 확인한 도안만 쓰고, LLM 은 일기를 읽고 '어느 도안이 이 기록을 가장 잘
상징하는지'만 고른다(constellation_llm.py). 도안 → 행성 30개 좌표 변환·검증은 constellation_shape.py 가 한다.

도안 형식(100×100 캔버스, y 는 아래로 — SVG 와 같다)
    label    한국어 이름(화면·프롬프트에 쓰는 이름)
    aliases  같은 사물로 볼 단어(영어·한국어, 소문자). 예전에 만든 별자리의 콘셉트를 도안에 맞출 때 쓴다.
    strokes  [{"part", "role": "outline"|"detail", "closed", "d"}]
    keypoints 꼭 행성이 놓여야 하는 곳(끝·모서리)

새 도안을 넣으면 tests/test_personal_constellation.py 가 모든 도안이 30개 점·검증을 통과하는지 확인한다.
"""
from __future__ import annotations

import math


def _o(d: str, part: str = "", n: int = 0) -> dict:
    """닫힌 윤곽선. n = 이 획에 꼭 놓을 행성 수(0 이면 기본)."""
    return {"part": part, "role": "outline", "closed": True, "d": d, "min": n}


def _det(d: str, part: str = "", closed: bool = False, n: int = 0) -> dict:
    return {"part": part, "role": "detail", "closed": closed, "d": d, "min": n}


def _circle(cx: float, cy: float, r: float) -> str:
    """원(닫힌 경로). 3차 곡선 4개."""
    k = r * 0.5523
    return (
        f"M {cx} {cy - r} C {cx + k:.2f} {cy - r} {cx + r} {cy - k:.2f} {cx + r} {cy} "
        f"C {cx + r} {cy + k:.2f} {cx + k:.2f} {cy + r} {cx} {cy + r} "
        f"C {cx - k:.2f} {cy + r} {cx - r} {cy + k:.2f} {cx - r} {cy} "
        f"C {cx - r} {cy - k:.2f} {cx - k:.2f} {cy - r} {cx} {cy - r} Z"
    )


def _lobed(cx: float, cy: float, r: float, amp: float, lobes: int, steps: int = 60) -> str:
    pts = []
    for k in range(steps):
        t = 2 * math.pi * k / steps
        rr = r + amp * math.cos(lobes * t)
        pts.append((cx + rr * math.sin(t), cy - rr * math.cos(t)))
    return "M " + " L ".join(f"{x:.1f} {y:.1f}" for x, y in pts) + " Z"


def _kp(*pts: tuple[float, float]) -> list[dict]:
    return [{"name": f"p{i}", "x": x, "y": y} for i, (x, y) in enumerate(pts)]


CATALOG: dict[str, dict] = {
    # ------------------------------------------------------------------ 동물
    "whale": {
        "label": "고래",
        "aliases": ["whale", "고래", "dolphin", "돌고래"],
        "strokes": [
            _o("M 6 58 C 6 38 24 28 44 30 C 58 32 66 42 72 46 C 78 42 80 32 78 20 L 68 6 L 84 14 L 98 8 L 90 24 "
               "C 92 40 88 54 80 62 C 70 74 52 80 34 78 C 16 76 6 70 6 58 Z", "몸통"),
            _det("M 30 77.5 L 34 93 L 46 79", "지느러미"),
            _det("M 22 33 L 13 14", "물줄기"),
            _det("M 22 33 L 31 14", "물줄기"),
        ],
        "keypoints": _kp((68, 6), (84, 14), (98, 8), (34, 93), (6, 58)),
    },
    "fish": {
        "label": "물고기",
        "aliases": ["fish", "물고기", "goldfish", "금붕어", "붕어"],
        "strokes": [
            _o("M 8 50 C 24 26 54 24 72 46 L 94 28 L 88 50 L 94 72 L 72 54 C 54 76 24 74 8 50 Z", "몸통"),
            _det("M 30 36 C 35 45 35 55 30 64", "아가미"),
            _det("M 42 29 L 52 14 L 62 33", "등지느러미"),
        ],
        "keypoints": _kp((8, 50), (94, 28), (94, 72)),
    },
    "bird": {
        "label": "새",
        "aliases": ["bird", "새", "sparrow", "참새", "pigeon", "비둘기", "parrot", "앵무새", "병아리", "chick"],
        "strokes": [
            _o("M 6 36 L 20 28 C 24 14 44 12 48 28 C 64 30 78 42 84 58 L 96 72 L 80 70 C 70 80 48 82 36 72 "
               "C 26 64 22 50 20 40 Z", "몸통"),
            _det("M 42 44 C 54 44 66 52 70 64 C 58 66 46 60 42 44 Z", "날개", True),
            _det("M 48 77.5 L 48 92", "다리"),
            _det("M 60 76.5 L 60 92", "다리"),
        ],
        "keypoints": _kp((6, 36), (96, 72)),
    },
    "cat": {
        "label": "고양이",
        "aliases": ["cat", "고양이", "kitten", "냥이"],
        "strokes": [
            _o("M 30 94 C 20 80 20 62 30 52 C 25 44 25 34 30 26 L 28 6 L 41 19 C 47 17 53 17 59 19 L 72 6 "
               "L 70 26 C 75 34 75 44 70 52 C 80 62 80 80 70 94 Z", "몸"),
            _det("M 70 90 C 86 88 94 74 86 60", "꼬리"),
        ],
        "keypoints": _kp((28, 6), (72, 6)),
    },
    "dog": {
        "label": "강아지",
        "aliases": ["dog", "강아지", "puppy", "개", "댕댕이", "반려견"],
        "strokes": [
            _o("M 6 36 L 14 26 L 26 24 L 30 10 L 38 24 L 40 40 L 70 40 L 86 20 L 90 26 L 80 48 L 82 88 L 71 88 "
               "L 69 64 L 43 64 L 41 88 L 30 88 L 30 54 L 22 46 L 8 46 Z", "몸"),
        ],
        "keypoints": _kp((30, 10), (86, 20), (6, 36)),
    },
    "rabbit": {
        "label": "토끼",
        "aliases": ["rabbit", "토끼", "bunny"],
        "strokes": [
            _o("M 16 52 C 10 46 12 34 20 30 L 16 6 C 22 0 28 6 28 27 L 36 27 L 40 4 C 48 0 50 10 44 31 "
               "C 50 37 50 46 46 52 C 64 50 84 62 86 78 C 94 78 97 88 90 93 L 30 93 L 30 85 C 23 76 18 64 16 52 Z", "몸"),
        ],
        "keypoints": _kp((16, 6), (40, 4), (90, 93), (30, 93)),
    },
    "butterfly": {
        "label": "나비",
        "aliases": ["butterfly", "나비"],
        "strokes": [
            _det("M 50 30 L 50 78", "몸"),
            _det("M 50 40 C 42 22 14 12 8 28 C 4 42 18 50 30 50 C 18 56 16 78 28 84 C 40 88 46 74 50 62", "왼쪽 날개"),
            _det("M 50 40 C 58 22 86 12 92 28 C 96 42 82 50 70 50 C 82 56 84 78 72 84 C 60 88 54 74 50 62", "오른쪽 날개"),
            _det("M 50 30 L 40 12", "더듬이"),
            _det("M 50 30 L 60 12", "더듬이"),
        ],
        "keypoints": _kp((30, 50), (70, 50)),
    },
    "turtle": {
        "label": "거북이",
        "aliases": ["turtle", "거북이", "거북", "tortoise"],
        "strokes": [
            _o("M 14 62 C 16 36 36 22 52 22 C 70 22 82 36 84 56 C 86 46 100 44 100 56 C 100 64 92 68 82 66 "
               "L 80 82 L 68 82 L 66 68 L 36 68 L 34 82 L 22 82 L 20 68 L 4 70 Z", "몸"),
            _det("M 32 60 L 40 40 L 62 40 L 70 60", "등딱지 무늬"),
        ],
        "keypoints": _kp((4, 70), (100, 56)),
    },
    # ------------------------------------------------------------------ 식물·자연
    "tree": {
        "label": "나무",
        "aliases": ["tree", "나무"],
        "strokes": [
            _o("M 50 66 C 30 70 12 60 16 44 C 8 30 22 12 40 15 C 46 3 64 5 66 17 C 82 14 94 30 86 46 "
               "C 92 62 70 70 50 66 Z", "수관"),
            _det("M 43 66.5 L 41 96 L 59 96 L 57 66.5", "줄기"),
        ],
        "keypoints": _kp((55, 6)),
    },
    "flower": {
        "label": "꽃",
        "aliases": ["flower", "꽃", "tulip", "튤립", "rose", "장미", "sunflower", "해바라기", "bouquet", "꽃다발"],
        "strokes": [
            _o(_lobed(50, 32, 22, 13, 5), "꽃잎"),
            _det("M 50 54 L 50 97", "줄기"),
            _det("M 50 84 C 58 72 72 70 82 72 C 76 84 64 88 50 84 Z", "잎", True),
        ],
        "keypoints": [{"name": f"꽃잎{k + 1}", "x": 50 + 35 * math.sin(2 * math.pi * k / 5),
                       "y": 32 - 35 * math.cos(2 * math.pi * k / 5)} for k in range(5)],
    },
    "potted_plant": {
        "label": "화분",
        "aliases": ["potted plant", "화분", "plant", "식물", "sprout", "새싹", "houseplant", "다육이"],
        "strokes": [
            _o("M 24 60 L 76 60 L 68 94 L 32 94 Z", "화분"),
            _det("M 50 60 L 50 22", "줄기"),
            _det("M 50 48 C 32 48 20 38 14 22 C 34 22 48 34 50 48 Z", "잎", True),
            _det("M 50 38 C 68 38 80 28 86 10 C 66 12 52 24 50 38 Z", "잎", True),
        ],
        "keypoints": _kp((14, 22), (86, 10), (50, 22)),
    },
    "palm_tree": {
        "label": "야자수",
        "aliases": ["palm tree", "palm", "야자수", "야자나무"],
        "strokes": [
            _det("M 46 91 C 46 70 50 50 56 34", "줄기"),
            _det("M 56 34 C 44 24 28 26 14 40", "잎"),
            _det("M 56 34 C 50 18 36 10 20 12", "잎"),
            _det("M 56 34 C 60 18 72 10 88 14", "잎"),
            _det("M 56 34 C 70 26 86 30 94 46", "잎"),
            _det("M 56 34 C 66 40 72 52 72 64", "잎"),
            _det("M 18 96 C 34 88 60 88 78 96", "섬"),
        ],
        "keypoints": _kp((56, 34)),
    },
    "mushroom": {
        "label": "버섯",
        "aliases": ["mushroom", "버섯"],
        "strokes": [
            _o("M 6 52 C 6 22 28 8 50 8 C 72 8 94 22 94 52 C 80 58 68 58 62 56 L 66 92 L 34 92 L 38 56 "
               "C 32 58 20 58 6 52 Z", "버섯"),
            _det(_circle(34, 32, 7), "점", True, n=5),
            _det(_circle(66, 30, 7), "점", True, n=5),
        ],
        "keypoints": _kp((6, 52), (94, 52)),
    },
    # ------------------------------------------------------------------ 건물·장소
    "house": {
        "label": "집",
        "aliases": ["house", "집", "home", "cottage", "오두막"],
        "strokes": [
            _o("M 12 50 L 50 14 L 88 50 L 77 50 L 77 92 L 23 92 L 23 50 Z", "지붕과 벽"),
            _det("M 42 92 L 42 70 L 58 70 L 58 92", "문"),
            _det("M 30 58 L 38 58 L 38 66 L 30 66 Z", "창문", True),
        ],
        "keypoints": _kp((50, 14)),
    },
    "tent": {
        "label": "텐트",
        "aliases": ["tent", "텐트", "camping", "캠핑"],
        "strokes": [
            _o("M 50 14 L 94 86 L 6 86 Z", "텐트"),
            _det("M 50 40 L 36 86", "입구"),
            _det("M 50 40 L 64 86", "입구"),
            _det("M 50 14 L 50 40", "기둥"),
            _det("M 50 14 L 42 2", "폴대"),
            _det("M 50 14 L 58 2", "폴대"),
        ],
        "keypoints": _kp((50, 14), (50, 40)),
    },
    "lighthouse": {
        "label": "등대",
        "aliases": ["lighthouse", "등대"],
        "strokes": [
            _o("M 30 94 L 40 40 L 32 40 L 32 32 L 42 32 L 42 20 L 50 8 L 58 20 L 58 32 L 68 32 L 68 40 L 60 40 "
               "L 70 94 Z", "등대"),
            _det("M 36.7 58 L 63.3 58", "줄무늬"),
            _det("M 33.3 76 L 66.7 76", "줄무늬"),
            _det("M 42 26 L 12 16", "빛"),
            _det("M 58 26 L 88 16", "빛"),
        ],
        "keypoints": _kp((50, 8)),
    },
    "ferris_wheel": {
        "label": "관람차",
        "aliases": ["ferris wheel", "관람차", "대관람차", "amusement park", "놀이공원"],
        "strokes": [
            _o(_circle(50, 40, 34), "바퀴"),
            _det("M 50 40 L 50 6", "살"),
            _det("M 50 40 L 84 40", "살"),
            _det("M 50 40 L 16 40", "살"),
            _det("M 50 40 L 28 96", "다리"),
            _det("M 50 40 L 72 96", "다리"),
            _det("M 16 96 L 84 96", "바닥"),
        ],
        "keypoints": _kp((50, 40)),
    },
    # ------------------------------------------------------------------ 탈것·여행
    "sailboat": {
        "label": "돛단배",
        "aliases": ["sailboat", "돛단배", "boat", "배", "yacht", "요트", "ship"],
        "strokes": [
            _o("M 10 70 L 90 70 L 76 88 L 24 88 Z", "배"),
            _o("M 50 8 L 50 64 L 16 64 Z", "큰 돛"),
            _o("M 60 20 L 60 62 L 84 62 Z", "작은 돛"),
        ],
        "keypoints": _kp((50, 8)),
    },
    "balloon": {
        "label": "열기구",
        "aliases": ["hot air balloon", "열기구", "balloon"],
        "strokes": [
            _o("M 50 4 C 78 4 88 30 76 50 L 60 66 L 40 66 L 24 50 C 12 30 22 4 50 4 Z", "풍선"),
            _o("M 40 80 L 60 80 L 58 94 L 42 94 Z", "바구니"),
            _det("M 40 66 L 40 80", "줄"),
            _det("M 60 66 L 60 80", "줄"),
        ],
        "keypoints": _kp((50, 4)),
    },
    "bicycle": {
        "label": "자전거",
        "aliases": ["bicycle", "자전거", "bike", "cycling", "따릉이"],
        "strokes": [
            _o(_circle(22, 68, 18), "뒷바퀴"),
            _o(_circle(78, 68, 18), "앞바퀴"),
            _det("M 30.4 52.1 L 40 34 L 66 34 L 72 51", "프레임"),
            _det("M 40 34 L 50 62 L 66 34", "프레임"),
            _det("M 50 62 L 39.6 64.2", "프레임"),
            _det("M 66 34 L 64 22 L 76 20", "핸들"),
            _det("M 40 34 L 38 24", "안장 기둥"),
            _det("M 30 24 L 46 24", "안장"),
        ],
        "keypoints": _kp((50, 62), (40, 34), (66, 34)),
    },
    "car": {
        "label": "자동차",
        "aliases": ["car", "자동차", "차", "drive", "드라이브", "taxi", "택시"],
        "strokes": [
            _o("M 4 68 L 4 52 C 4 48 8 46 16 45 L 30 26 L 64 26 L 80 45 C 90 46 96 50 96 56 L 96 68 Z", "차체"),
            _det("M 14 68 C 14 88 40 88 40 68", "바퀴", n=5),
            _det("M 60 68 C 60 88 86 88 86 68", "바퀴", n=5),
            _det("M 16 45 L 48 45", "창문 아래"),
            _det("M 48 45 L 80 45", "창문 아래"),
            _det("M 48 26 L 48 45", "창문 기둥"),
        ],
        "keypoints": _kp((30, 26), (64, 26)),
    },
    "train": {
        "label": "기차",
        "aliases": ["train", "기차", "열차", "ktx", "subway", "지하철", "locomotive"],
        "strokes": [
            _o("M 6 70 L 6 22 L 40 22 L 40 42 L 66 42 L 66 22 L 78 22 L 78 42 L 86 42 L 96 70 Z", "기관차"),
            _det("M 10 70 C 10 92 40 92 40 70", "바퀴", n=5),
            _det("M 54 70 C 54 90 82 90 82 70", "바퀴", n=5),
            _det("M 14 32 L 30 32 L 30 50 L 14 50 Z", "창문", True),
        ],
        "keypoints": _kp((66, 22), (78, 22)),
    },
    "rocket": {
        "label": "로켓",
        "aliases": ["rocket", "로켓", "spaceship", "우주선"],
        "strokes": [
            _o("M 50 4 C 64 16 68 34 66 58 L 84 78 L 66 72 L 60 80 L 40 80 L 34 72 L 16 78 L 34 58 "
               "C 32 34 36 16 50 4 Z", "몸체"),
            _det(_circle(50, 38, 8), "창문", True, n=5),
            _det("M 42 80 L 50 98 L 58 80", "불꽃"),
        ],
        "keypoints": _kp((50, 4), (84, 78), (16, 78), (50, 98)),
    },
    "suitcase": {
        "label": "여행 가방",
        "aliases": ["suitcase", "여행 가방", "캐리어", "luggage", "여행가방", "carrier"],
        "strokes": [
            _o("M 12 30 L 88 30 L 88 90 L 12 90 Z", "가방"),
            _det("M 38 30 L 38 12 L 62 12 L 62 30", "손잡이"),
            _det("M 28 30 L 28 90", "띠"),
            _det("M 72 30 L 72 90", "띠"),
        ],
        "keypoints": _kp((38, 12), (62, 12)),
    },
    "backpack": {
        "label": "배낭",
        "aliases": ["backpack", "배낭", "가방", "책가방", "bag"],
        "strokes": [
            _o("M 24 34 C 24 10 76 10 76 34 L 82 40 L 82 90 L 18 90 L 18 40 Z", "가방"),
            _det("M 30 58 L 70 58 L 70 80 L 30 80 Z", "주머니", True),
            _det("M 18 44 L 82 44", "덮개"),
            _det("M 41 18 C 41 2 59 2 59 18", "손잡이"),
        ],
        "keypoints": _kp((18, 90), (82, 90)),
    },
    "anchor": {
        "label": "닻",
        "aliases": ["anchor", "닻", "harbor", "항구"],
        "strokes": [
            _det("M 50 20 L 50 90", "기둥"),
            _det(_circle(50, 12, 8), "고리", True, n=5),
            _det("M 30 36 L 50 36", "가로대"),
            _det("M 50 36 L 70 36", "가로대"),
            _det("M 12 60 C 14 80 32 92 50 90 C 68 92 86 80 88 60", "팔"),
            _det("M 2 70 L 12 60 L 24 68", "갈고리"),
            _det("M 98 70 L 88 60 L 76 68", "갈고리"),
        ],
        "keypoints": _kp((50, 90)),
    },
    "camera": {
        "label": "카메라",
        "aliases": ["camera", "카메라", "사진기", "photo", "사진"],
        "strokes": [
            _o("M 6 30 L 30 30 L 36 18 L 64 18 L 70 30 L 94 30 L 94 82 L 6 82 Z", "몸체"),
            _det(_circle(50, 56, 16), "렌즈", True, n=8),
            _det("M 76 30 L 76 21 L 88 21 L 88 30", "셔터"),
        ],
        "keypoints": _kp((36, 18), (64, 18)),
    },
    # ------------------------------------------------------------------ 음식
    "cup": {
        "label": "찻잔",
        "aliases": ["cup", "찻잔", "커피", "coffee", "mug", "머그", "tea", "차 한 잔", "커피잔", "cafe", "카페"],
        "strokes": [
            _o("M 20 36 L 74 36 L 68 90 L 26 90 Z", "잔"),
            _det("M 72 48 C 94 48 94 78 69 78", "손잡이"),
            _det("M 36 28 C 30 20 42 14 36 4", "김"),
            _det("M 56 28 C 50 20 62 14 56 4", "김"),
        ],
        "keypoints": [],
    },
    "kettle": {
        "label": "주전자",
        "aliases": ["kettle", "주전자", "teapot", "찻주전자"],
        "strokes": [
            _o("M 30 34 L 70 34 C 82 46 86 70 78 88 L 22 88 C 14 70 18 46 30 34 Z", "몸통"),
            _det("M 18.5 59 L 2 42 L 9 35 L 21.5 48", "주둥이"),
            _det("M 78 44 C 100 44 100 78 81.5 77", "손잡이"),
            _det("M 30 34 C 36 20 64 20 70 34", "뚜껑"),
            _det("M 50 23.5 L 50 12", "꼭지"),
        ],
        "keypoints": _kp((2, 42), (9, 35)),
    },
    "pot": {
        "label": "냄비",
        "aliases": ["pot", "냄비", "밥솥", "rice cooker", "찌개", "stew", "cooking", "요리", "솥"],
        "strokes": [
            _o("M 16 44 L 84 44 L 80 88 L 20 88 Z", "냄비"),
            _det("M 16.6 50 L 3 50 L 3 60 L 17.5 60", "손잡이"),
            _det("M 83.4 50 L 97 50 L 97 60 L 82.5 60", "손잡이"),
            _det("M 16 44 C 24 26 76 26 84 44", "뚜껑"),
            _det("M 50 30.5 L 50 18", "꼭지"),
        ],
        "keypoints": [],
    },
    "bowl": {
        "label": "국수 그릇",
        "aliases": ["bowl", "그릇", "ramen", "라면", "noodle", "국수", "우동", "쌀국수", "밥그릇", "rice bowl", "마라탕"],
        "strokes": [
            _o("M 6 46 L 94 46 C 92 70 76 86 62 88 L 62 95 L 38 95 L 38 88 C 24 86 8 70 6 46 Z", "그릇"),
            _det("M 56 46 L 82 6", "젓가락"),
            _det("M 68 46 L 96 12", "젓가락"),
            _det("M 24 36 C 18 28 30 20 24 10", "김"),
            _det("M 40 36 C 34 28 46 20 40 10", "김"),
        ],
        "keypoints": _kp((82, 6), (96, 12)),
    },
    "bread": {
        "label": "식빵",
        "aliases": ["bread", "빵", "식빵", "toast", "토스트", "bakery", "베이킹", "baking", "loaf", "baguette", "바게트"],
        "strokes": [
            _o("M 14 90 L 14 48 C 0 44 2 14 26 14 L 74 14 C 98 14 100 44 86 48 L 86 90 Z", "빵"),
            _det("M 14 48 C 34 56 66 56 86 48", "껍질"),
        ],
        "keypoints": _kp((14, 48), (86, 48)),
    },
    "cake": {
        "label": "케이크",
        "aliases": ["cake", "케이크", "birthday", "생일", "케익"],
        "strokes": [
            _o("M 30 38 L 70 38 L 70 58 L 88 58 L 88 90 L 12 90 L 12 58 L 30 58 Z", "케이크"),
            _det("M 30 58 L 70 58", "단"),
            _det("M 40 38 L 40 20", "초"),
            _det("M 50 38 L 50 14", "초"),
            _det("M 60 38 L 60 20", "초"),
            _det("M 12 70 C 22 80 30 80 37 70 C 44 80 56 80 63 70 C 70 80 78 80 88 70", "크림"),
        ],
        "keypoints": _kp((50, 14)),
    },
    "ice_cream": {
        "label": "아이스크림",
        "aliases": ["ice cream", "아이스크림", "gelato", "젤라또", "빙수"],
        "strokes": [
            _o("M 50 96 L 28 50 C 14 46 14 30 28 26 C 30 10 46 4 56 8 C 68 4 78 16 74 28 C 88 32 86 48 72 50 Z",
               "아이스크림"),
            _det("M 28 50 L 72 50", "콘"),
            _det("M 33.7 62 L 60.5 74", "콘 무늬"),
            _det("M 66.3 62 L 39.5 74", "콘 무늬"),
        ],
        "keypoints": _kp((50, 96)),
    },
    "burger": {
        "label": "햄버거",
        "aliases": ["burger", "햄버거", "hamburger", "버거", "sandwich", "샌드위치"],
        "strokes": [
            _o("M 10 42 C 12 12 88 12 90 42 Z", "윗빵"),
            _det("M 6 52 L 20 62 L 34 52 L 50 62 L 66 52 L 80 62 L 94 52", "상추"),
            _det("M 10 72 L 90 72", "패티"),
            _o("M 12 82 L 88 82 C 88 96 12 96 12 82 Z", "아랫빵"),
        ],
        "keypoints": [],
    },
    "wine_glass": {
        "label": "와인잔",
        "aliases": ["wine glass", "와인잔", "wine", "와인", "glass", "술잔", "cocktail", "칵테일", "맥주", "beer"],
        "strokes": [
            _o("M 26 6 L 74 6 C 74 38 64 52 50 54 C 36 52 26 38 26 6 Z", "잔"),
            _det("M 50 54 L 50 92", "다리"),
            _det("M 30 92 L 50 92", "받침"),
            _det("M 50 92 L 70 92", "받침"),
            _det("M 28 26 L 72 26", "와인"),
        ],
        "keypoints": [],
    },
    # ------------------------------------------------------------------ 취미·활동
    "guitar": {
        "label": "기타",
        "aliases": ["guitar", "기타", "통기타", "acoustic guitar", "ukulele", "우쿨렐레", "베이스", "일렉기타"],
        "strokes": [
            _o("M 50 44 C 64 44 70 50 68 58 C 67 62 61 64 61 68 C 61 71 66 72 70 76 C 80 86 72 98 50 98 "
               "C 28 98 20 86 30 76 C 34 72 39 71 39 68 C 39 64 33 62 32 58 C 30 50 36 44 50 44 Z", "몸통"),
            _det("M 50 44 L 50 16", "목"),
            _det("M 43 3 L 57 3 L 56 16 L 44 16 Z", "머리", True),
            _det(_circle(50, 58, 5.5), "울림구멍", True, n=4),
            _det("M 40 86 L 60 86", "브리지"),
        ],
        "keypoints": _kp((50, 44), (50, 98), (39, 68), (61, 68)),
    },
    "music_note": {
        "label": "음표",
        "aliases": ["music note", "음표", "music", "음악", "노래", "song", "note", "piano", "피아노", "singing"],
        "strokes": [
            _det("M 36 78 L 36 18", "기둥"),
            _det("M 86 68 L 86 8", "기둥"),
            _det("M 36 18 L 86 8", "꼬리"),
            _det("M 36 34 L 86 24", "꼬리"),
            _det("M 36 78 C 36 92 10 92 10 78 C 10 64 36 64 36 78 Z", "음표 머리", True, n=6),
            _det("M 86 68 C 86 82 60 82 60 68 C 60 54 86 54 86 68 Z", "음표 머리", True, n=6),
        ],
        "keypoints": [],
    },
    "microphone": {
        "label": "마이크",
        "aliases": ["microphone", "마이크", "mic", "karaoke", "노래방", "코인노래방"],
        "strokes": [
            _o("M 37 20 C 37 0 63 0 63 20 L 63 46 C 63 64 37 64 37 46 Z", "마이크"),
            _det("M 24 40 C 24 82 76 82 76 40", "거치대"),
            _det("M 50 71.5 L 50 94", "기둥"),
            _det("M 30 94 L 50 94", "받침"),
            _det("M 50 94 L 70 94", "받침"),
            _det("M 37 28 L 63 28", "망"),
        ],
        "keypoints": [],
    },
    "headphones": {
        "label": "헤드폰",
        "aliases": ["headphones", "헤드폰", "headset", "헤드셋", "earphones", "이어폰", "playlist", "플레이리스트"],
        "strokes": [
            _det("M 15 56 C 12 4 88 4 85 56", "밴드"),
            _o("M 6 56 L 24 56 L 24 90 L 6 90 Z", "왼쪽"),
            _o("M 76 56 L 94 56 L 94 90 L 76 90 Z", "오른쪽"),
        ],
        "keypoints": [],
    },
    "gamepad": {
        "label": "게임 패드",
        "aliases": ["gamepad", "게임 패드", "게임패드", "game controller", "controller", "게임기", "game", "게임", "console"],
        "strokes": [
            _o("M 24 28 L 76 28 C 90 28 96 50 94 70 C 92 86 80 84 72 70 L 66 60 L 34 60 L 28 70 "
               "C 20 84 8 86 6 70 C 4 50 10 28 24 28 Z", "패드"),
            _det("M 20 44 L 30 44", "십자"),
            _det("M 30 44 L 40 44", "십자"),
            _det("M 30 34 L 30 44", "십자"),
            _det("M 30 44 L 30 54", "십자"),
            _det("M 70 34 L 80 44 L 70 54 L 60 44 Z", "버튼", True),
        ],
        "keypoints": [],
    },
    "easel": {
        "label": "이젤",
        "aliases": ["easel", "이젤", "palette", "팔레트", "painting", "그림", "paint", "drawing", "드로잉", "미술", "canvas"],
        "strokes": [
            _o("M 18 12 L 82 12 L 82 62 L 18 62 Z", "캔버스"),
            _det("M 30 62 L 16 97", "다리"),
            _det("M 70 62 L 84 97", "다리"),
            _det("M 50 62 L 50 90", "다리"),
            _det("M 50 12 L 50 2", "꼭대기"),
            _det("M 26 52 L 40 30 L 50 44 L 60 34 L 74 52", "그림"),
        ],
        "keypoints": [],
    },
    "dumbbell": {
        "label": "아령",
        "aliases": ["dumbbell", "아령", "덤벨", "gym", "헬스", "weight", "운동", "workout", "barbell", "바벨"],
        "strokes": [
            _o("M 8 28 L 24 28 L 24 72 L 8 72 Z", "원판"),
            _o("M 92 28 L 76 28 L 76 72 L 92 72 Z", "원판"),
            _det("M 24 38 L 36 38 L 36 62 L 24 62", "원판"),
            _det("M 76 38 L 64 38 L 64 62 L 76 62", "원판"),
            _det("M 36 50 L 64 50", "봉"),
        ],
        "keypoints": [],
    },
    "sneaker": {
        "label": "운동화",
        "aliases": ["sneaker", "운동화", "running shoe", "러닝화", "shoe", "신발", "running", "러닝", "달리기", "조깅", "산책"],
        "strokes": [
            _o("M 6 82 L 6 30 L 26 30 L 31 47 C 44 52 54 54 64 56 C 82 58 94 64 94 76 L 94 82 Z", "신발"),
            _det("M 6 70 L 94 72", "밑창"),
            _det("M 16 44 C 30 62 48 64 64 56", "옆선"),
        ],
        "keypoints": _kp((6, 30), (26, 30), (94, 82), (6, 82)),
    },
    "tennis_racket": {
        "label": "라켓",
        "aliases": ["racket", "라켓", "tennis", "테니스", "badminton", "배드민턴", "탁구"],
        "strokes": [
            _o("M 50 4 C 84 4 84 58 50 58 C 16 58 16 4 50 4 Z", "머리"),
            _det("M 50 4 L 50 31", "줄"),
            _det("M 24.5 31 L 50 31", "줄"),
            _det("M 50 31 L 75.5 31", "줄"),
            _det("M 37 54.7 L 50 72", "목"),
            _det("M 63 54.7 L 50 72", "목"),
            _det("M 45 72 L 55 72 L 55 97 L 45 97 Z", "손잡이", True),
        ],
        "keypoints": [],
    },
    # ------------------------------------------------------------------ 공부·성취
    "book": {
        "label": "펼친 책",
        "aliases": ["book", "책", "open book", "reading", "독서", "novel", "소설", "도서관", "library"],
        "strokes": [
            _o("M 6 24 C 20 16 38 16 50 26 C 62 16 80 16 94 24 L 94 82 C 80 74 62 74 50 84 C 38 74 20 74 6 82 Z", "책"),
            _det("M 50 26 L 50 84", "책등"),
        ],
        "keypoints": _kp((50, 26), (50, 84)),
    },
    "pencil": {
        "label": "연필",
        "aliases": ["pencil", "연필", "pen", "펜", "writing", "글쓰기", "필기", "일기장"],
        "strokes": [
            _o("M 4 50 L 26 34 L 96 34 L 96 66 L 26 66 Z", "연필"),
            _det("M 26 34 L 26 66", "깎은 곳"),
            _det("M 80 34 L 80 66", "지우개"),
            _det("M 26 50 L 80 50", "몸통 선"),
        ],
        "keypoints": _kp((4, 50)),
    },
    "laptop": {
        "label": "노트북",
        "aliases": ["laptop", "노트북", "computer", "컴퓨터", "coding", "코딩", "programming", "개발", "과제"],
        "strokes": [
            _o("M 20 16 L 80 16 L 80 62 L 96 82 L 4 82 L 20 62 Z", "노트북"),
            _det("M 20 62 L 80 62", "경첩"),
            _det("M 29 25 L 71 25 L 71 53 L 29 53 Z", "화면", True),
        ],
        "keypoints": [],
    },
    "lightbulb": {
        "label": "전구",
        "aliases": ["lightbulb", "light bulb", "전구", "idea", "아이디어", "bulb"],
        "strokes": [
            _o("M 50 6 C 76 6 88 30 74 48 C 68 56 64 60 64 70 L 64 84 L 56 94 L 44 94 L 36 84 L 36 70 "
               "C 36 60 32 56 26 48 C 12 30 24 6 50 6 Z", "전구"),
            _det("M 36 70 L 64 70", "소켓"),
            _det("M 43 70 L 43 46 L 50 56 L 57 46 L 57 70", "필라멘트"),
        ],
        "keypoints": _kp((50, 6)),
    },
    "trophy": {
        "label": "트로피",
        "aliases": ["trophy", "트로피", "우승", "award", "상", "대회", "medal", "메달"],
        "strokes": [
            _o("M 28 8 L 72 8 L 70 34 C 68 48 60 54 54 56 L 54 74 L 68 74 L 72 92 L 28 92 L 32 74 L 46 74 "
               "L 46 56 C 40 54 32 48 30 34 Z", "컵"),
            _det("M 71.3 16 C 94 14 92 40 68.5 42", "손잡이"),
            _det("M 28.7 16 C 6 14 8 40 31.5 42", "손잡이"),
        ],
        "keypoints": _kp((28, 8), (72, 8)),
    },
    "graduation_cap": {
        "label": "학사모",
        "aliases": ["graduation cap", "학사모", "graduation", "졸업", "mortarboard", "입학"],
        "strokes": [
            _o("M 50 14 L 98 36 L 50 58 L 2 36 Z", "윗판"),
            _det("M 22 45.2 L 22 68 C 34 82 66 82 78 68 L 78 45.2", "모자"),
            _det("M 90 39.7 L 90 66 L 85 78", "술"),
        ],
        "keypoints": _kp((50, 14), (98, 36), (2, 36), (50, 58)),
    },
    "hourglass": {
        "label": "모래시계",
        "aliases": ["hourglass", "모래시계", "time", "시간", "clock", "시계"],
        "strokes": [
            _det("M 26 10 C 26 32 42 42 46 50 C 42 58 26 68 26 90", "유리"),
            _det("M 74 10 C 74 32 58 42 54 50 C 58 58 74 68 74 90", "유리"),
            _det("M 16 10 L 84 10", "윗판"),
            _det("M 16 90 L 84 90", "아랫판"),
            _det("M 30 74 L 50 60 L 70 74", "모래"),
        ],
        "keypoints": _kp((46, 50), (54, 50)),
    },
    # ------------------------------------------------------------------ 생활·기타
    "umbrella": {
        "label": "우산",
        "aliases": ["umbrella", "우산", "rain", "비 오는 날", "장마"],
        "strokes": [
            _o("M 6 52 C 8 24 30 8 50 8 C 70 8 92 24 94 52 C 86 44 78 44 72 52 C 64 44 58 44 50 52 "
               "C 42 44 36 44 28 52 C 22 44 14 44 6 52 Z", "우산"),
            _det("M 50 52 L 50 86 C 50 98 34 98 34 86", "손잡이"),
        ],
        "keypoints": _kp((6, 52), (94, 52), (28, 52), (50, 52), (72, 52), (50, 8)),
    },
    "gift": {
        "label": "선물 상자",
        "aliases": ["gift", "선물", "선물 상자", "present", "gift box"],
        "strokes": [
            _o("M 14 48 L 7 48 L 7 34 L 93 34 L 93 48 L 86 48 L 86 94 L 14 94 Z", "상자"),
            _det("M 14 48 L 50 48", "뚜껑"),
            _det("M 50 48 L 86 48", "뚜껑"),
            _det("M 50 34 L 50 48", "리본"),
            _det("M 50 48 L 50 94", "리본"),
            _det("M 50 34 L 28 8 L 20 26 Z", "리본 고리", True),
            _det("M 50 34 L 72 8 L 80 26 Z", "리본 고리", True),
        ],
        "keypoints": [],
    },
    "envelope": {
        "label": "편지",
        "aliases": ["envelope", "편지", "letter", "편지 봉투", "mail", "엽서", "postcard"],
        "strokes": [
            _o("M 6 22 L 94 22 L 94 80 L 6 80 Z", "봉투"),
            _det("M 6 22 L 50 56 L 94 22", "덮개"),
            _det("M 6 80 L 36 45.2", "접힌 선"),
            _det("M 94 80 L 64 45.2", "접힌 선"),
        ],
        "keypoints": _kp((50, 56)),
    },
    "key": {
        "label": "열쇠",
        "aliases": ["key", "열쇠", "키"],
        "strokes": [
            _o(_circle(22, 50, 17), "고리", n=8),
            _det("M 39 50 L 96 50", "대"),
            _det("M 72 50 L 72 66", "이"),
            _det("M 84 50 L 84 70", "이"),
            _det("M 96 50 L 96 64", "이"),
        ],
        "keypoints": [],
    },
    "bed": {
        "label": "침대",
        "aliases": ["bed", "침대", "sleep", "잠", "nap", "낮잠", "이불", "늦잠"],
        "strokes": [
            _o("M 4 28 L 14 28 L 14 58 L 96 58 L 96 90 L 86 90 L 86 76 L 14 76 L 14 90 L 4 90 Z", "침대"),
            _det("M 18 58 C 18 42 40 42 40 58", "베개"),
            _det("M 52 58 L 52 76", "이불"),
        ],
        "keypoints": [],
    },
    "robot": {
        "label": "로봇",
        "aliases": ["robot", "로봇", "ai", "인공지능"],
        "strokes": [
            _o("M 26 42 L 74 42 L 74 80 L 26 80 Z", "몸"),
            _o("M 32 10 L 68 10 L 68 34 L 32 34 Z", "머리"),
            _det("M 26 50 L 8 68", "왼팔"),
            _det("M 74 50 L 92 68", "오른팔"),
            _det("M 38 80 L 38 97", "왼다리"),
            _det("M 62 80 L 62 97", "오른다리"),
        ],
        "keypoints": [],
    },
}

CATALOG_KEYS = list(CATALOG.keys())


# 주제마다 이미 있는 고정형 별자리(Level 1~3)와 같은 사물은 그 주제에서 고르지 않는다.
TOPIC_EXCLUDED: dict[str, tuple[str, ...]] = {
    "relationship": ("flower",),
    "study_achievement": ("book",),
    "rest_daily": ("tree",),
}


def keys_for_topic(topic: str) -> list[str]:
    skip = TOPIC_EXCLUDED.get(topic, ())
    return [k for k in CATALOG_KEYS if k not in skip]


def match_alias(*texts: str) -> str | None:
    """콘셉트·이름(영어/한국어)에 들어 있는 단어로 같은 사물의 도안을 찾는다. 가장 긴 단어가 맞은 도안."""
    joined = " ".join(t for t in texts if t).lower()
    words = set(joined.replace("-", " ").split())
    best: tuple[int, str] | None = None
    for key, spec in CATALOG.items():
        for alias in [key.replace("_", " "), spec["label"], *spec["aliases"]]:
            a = alias.lower()
            # 영어는 낱말 단위(car 가 cart 에 맞지 않게), 한국어는 포함 여부. 한 글자 단어는 낱말 전체가 같을 때만.
            hit = a in words if (a.isascii() and " " not in a) or len(a) < 2 else a in joined
            if hit and (best is None or len(a) > best[0]):
                best = (len(a), key)
    return best[1] if best else None
