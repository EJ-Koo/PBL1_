import { installWebOrbit, touchPinchDistance, wheelZoomFactor } from '@/lib/universe-gestures';
// [NEW FILE 2026-09-29] front 브랜치 frontend/src/app/index.jsx의 FloatingStar/UniverseScene을
// mockup 구조(TypeScript, expo-router)에 맞게 분리·이식한 파일.
// [MODIFIED] 원본은 화면 전체를 <View onResponderMove>로 감싸서 드래그를 잡는 방식이었는데,
// 이게 웹 브라우저 마우스 드래그를 못 받는 문제가 있어서, react-three-fiber 자체 포인터
// 이벤트(DragPlane, 아래)로 교체함 — 모바일 터치/웹 마우스 둘 다 이 방식으로 통일해서 받음.
// 자세한 이유는 mockup/CHANGES_FRONTEND.md 참고.
// [MODIFIED 2026-11-06] AI 감정 행성 디자인(feature/ai-service-draft)에 test 브랜치의 조작 개선을 합침:
//  - 휠 줌: 앱 전체에서 리스너 1번만 등록, deltaMode 보정, 우주 화면 위에서만, 거리 비례(배율) 줌
//  - 회전 민감도: 메뉴 설정값(lib/settings.ts)을 드래그 회전에 곱함
//  - 화면 복귀: 상세·검색에 갔다 오면 보던 각도·거리 그대로(처음 맞춘 화면 위치는 화면별로 기억)
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { groupPreviewLayout } from '@/lib/group-preview-layout';
import { createPlanetFracture, FRACTURE_DRIFT_DECAY, FRACTURE_SWAY, MAX_FRACTURE_CHUNKS, mergePlanetFragments } from '@/lib/planet-fracture';
import { STAR_SMASH_LASER_TRAVEL_MS } from '@/lib/quest-api';
import { settledSmashBatches } from '@/lib/smash-rendering';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber/native';
import { AccessibilityInfo, AppState, Platform, View, useWindowDimensions, type GestureResponderEvent } from 'react-native';
import {
  AddEquation,
  BackSide,
  ClampToEdgeWrapping,
  Color,
  CustomBlending,
  DataTexture,
  DoubleSide,
  Euler,
  LinearFilter,
  MathUtils,
  Matrix4,
  OneFactor,
  RGBAFormat,
  SrcAlphaFactor,
  Vector2,
  Vector3,
  ZeroFactor,
  type Group,
  type Mesh,
  type MeshBasicMaterial,
  type Points,
  type PointsMaterial,
  ShaderMaterial,
  type Sprite,
  type SpriteMaterial,
} from 'three';

import {
  BAND_TEXELS,
  PATTERN_STYLE,
  PLANET_BASE_RADIUS,
  capRadiiByNeighbors,
  QUALITY_SETTINGS,
  choosePlanetQuality,
  harmonizeAccent,
  planetBandStrip,
  planetPalette,
  planetRadiusForText,
  seededRandoms,
  type PlanetQuality,
  type PlanetVisual,
} from '@/lib/planet-visual';
import { SPECIAL_EFFECT_SETTINGS, effectToDraw, type EffectTier, type SpecialType } from '@/lib/special-planet';
import {
  SURFACE_OVERLAY_MAX,
  SURFACE_STYLE_SETTINGS,
  SURFACE_TIERS,
  surfaceToDraw,
  type SurfaceStyle,
  type SurfaceTier,
} from '@/lib/surface-style';
import { CLOUD_SHAPE, SURFACE_BODY_SHAPE, buildSurfaceFragmentShader, buildSurfaceVertexShader } from '@/lib/surface-shader';
import { createDecorationRanking, decorationTiers, detailIds } from '@/lib/decoration-lod';
import { createFacetedGeometry } from '@/components/surface-extras';
import {
  CONSTELLATION_CONFIG,
  arriveDuration,
  drawableConnections,
  layoutConstellation,
  type ConstellationTemplate,
} from '@/lib/constellation';
import { controlsFor, frontView, idleOrbitYaw, limitDiaryZoom, rotateView, setView, zoomView, type OrbitInput, type UniverseControls } from '@/lib/universe-controls';
import { getRotateSensitivity, loadSettings } from '@/lib/settings';
import { newStarGlow, unreadStarGlow, type NewStarHighlight } from '@/lib/new-star-highlight';
import { starFocusIds } from '@/lib/star-focus';
import type { StarPopupAnchor } from '@/lib/star-popup-layout';
import type { DiaryEntry } from '@/store/diary-context';

import {
  ConstellationLines,
  ConstellationTrails,
  createRuntime,
  livePosition,
  pathPoint,
  trackProgress,
  type ConstellationRuntime,
  type RuntimeRef,
} from './constellation-visuals';
import { EFFECT_DETAIL, EFFECT_TIERS, LIGHT_DIR_GLSL, SpecialEffect, type SharedUniforms } from './planet-effects';
import { SettledSmashFragments, type SettledSmashPlanet } from './settled-smash-fragments';

// Keep the core, glow, and rays in one texture so the starfield needs one sample per pixel.
function createStarfieldTexture() {
  const size = 32;
  const center = size / 2;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = Math.abs((x + 0.5) / center - 1);
      const dy = Math.abs((y + 0.5) / center - 1);
      const distance = Math.hypot(dx, dy);
      const core = 1 - MathUtils.smoothstep(distance, 0.12, 0.47);
      const glow = (1 - MathUtils.smoothstep(distance, 0.12, 0.87)) ** 2;
      const rayWidth = 1 - MathUtils.smoothstep(Math.min(dx, dy), 0, 0.16);
      const rayLength = 1 - MathUtils.smoothstep(Math.max(dx, dy), 0.13, 0.98);
      const index = (y * size + x) * 4;
      data[index] = Math.round(core * 255);
      data[index + 1] = Math.round(glow * 255);
      data[index + 2] = Math.round(rayWidth * rayLength * 255);
      data[index + 3] = 255;
    }
  }
  const texture = new DataTexture(data, size, size, RGBAFormat);
  // DataTexture는 기본 필터가 NearestFilter라 확대하면 각지게 보인다. 부드럽게 보간되도록 바꾼다.
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

const STARFIELD_TEXTURE = createStarfieldTexture();

// A soft radial glow and a narrow luminous ring, shared by the single new-star marker.
function createNewStarHaloTexture() {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const distance = Math.hypot((x + 0.5) / size * 2 - 1, (y + 0.5) / size * 2 - 1);
      const glow = Math.exp(-Math.pow((distance - 0.48) / 0.22, 2)) * 0.5;
      const ring = Math.exp(-Math.pow((distance - 0.51) / 0.035, 2)) * 0.7;
      const index = (y * size + x) * 4;
      data[index] = data[index + 1] = data[index + 2] = 255;
      data[index + 3] = Math.round(Math.min(1, glow + ring) * Math.max(0, 1 - distance ** 4) * 255);
    }
  }
  const texture = new DataTexture(data, size, size, RGBAFormat);
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

const NEW_STAR_HALO_TEXTURE = createNewStarHaloTexture();

function useReducedMotion() {
  const [reducedMotion, setReducedMotion] = useState(true);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((value) => { if (alive) setReducedMotion(value); }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducedMotion);
    return () => { alive = false; subscription?.remove(); };
  }, []);
  return reducedMotion;
}

function NewStarHalo({ radius, startedAt, persistent = false, reducedMotion }: { radius: number; startedAt: number; persistent?: boolean; reducedMotion: boolean }) {
  const sprite = useRef<Sprite>(null);
  const material = useRef<SpriteMaterial>(null);
  useFrame(() => {
    const glow = persistent ? unreadStarGlow(Date.now() - startedAt, reducedMotion) : newStarGlow(Date.now() - startedAt, reducedMotion);
    sprite.current?.scale.setScalar(radius * 5.4 * glow.scale);
    if (material.current) material.current.opacity = glow.opacity;
  });
  return (
    <sprite ref={sprite} raycast={() => null} scale={radius * 5.4}>
      <spriteMaterial ref={material} map={NEW_STAR_HALO_TEXTURE} color="#FFE8A3"
        transparent opacity={0} depthWrite={false} toneMapped={false} />
    </sprite>
  );
}

// pointsMaterial의 size는 점 전체에 하나의 값만 적용돼서 크기를 점마다 다르게 못 준다.
// 그래서 점마다 다른 aSize 속성을 읽어 gl_PointSize를 정하는 셰이더로 대체한다.
const STARFIELD_VERTEX_SHADER = `
  attribute float aSize;
  attribute float aBright;
  attribute float aTint;
  varying float vBright;
  varying float vTint;
  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * (300.0 / -mvPosition.z);
    gl_Position = projectionMatrix * mvPosition;
    vBright = aBright;
    vTint = aTint;
  }
`;
// 별마다 밝기와 색온도(푸른 흰색 ~ 따뜻한 흰색)를 조금씩 다르게. 반짝임(시간에 따른 변화)은 넣지 않는다.
const STARFIELD_FRAGMENT_SHADER = `
  uniform sampler2D map;
  varying float vBright;
  varying float vTint;
  void main() {
    vec3 masks = texture2D(map, gl_PointCoord).rgb;
    float glint = smoothstep(0.88, 0.98, vBright);
    float core = masks.r * vBright;
    float glow = masks.g * mix(0.05, 0.24, glint);
    float rays = masks.b * glint * 0.72;
    float alpha = max(core, max(glow, rays));
    if (alpha < 0.03) discard;
    vec3 tint = mix(vec3(0.82, 0.88, 1.0), vec3(1.0, 0.94, 0.84), vTint);
    gl_FragColor = vec4(mix(tint, vec3(1.0), masks.r * 0.7), alpha);
  }
`;
const STARFIELD_UNIFORMS = { map: { value: STARFIELD_TEXTURE } };

/**
 * 별이 드물게 흩뿌려진 배경 하늘. 우주 그룹에 같이 속해서 드래그하면 별들과 함께 돈다.
 * 대부분은 작고 어두운 별, 소수만 조금 크고 밝은 별이라 깊이감만 더한다(개수는 품질 설정 stars).
 * 위치는 고정 난수라 화면을 다시 열어도 같은 하늘이다.
 */
function Starfield({ count, sizeScale = 1 }: { count: number; sizeScale?: number }) {
  const pointsRef = useRef<Points>(null);

  const { positions, sizes, brights, tints } = useMemo(() => {
    const rnd = seededRandoms('starfield', count * 6);
    const pos = new Float32Array(count * 3);
    const siz = new Float32Array(count);
    const bri = new Float32Array(count);
    const tin = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const [a, b, c, d, e, f] = rnd.slice(i * 6, i * 6 + 6);
      // 카메라를 완전히 감싸는 구 껍질 위에. 카메라가 멀리 물러나도(최대 약 26) 별이 행성 앞으로 오지 않게 30~90
      const radius = 30 + a * 60;
      const theta = b * Math.PI * 2;
      const phi = Math.acos(2 * c - 1);
      pos[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
      pos[i * 3 + 2] = radius * Math.cos(phi);
      // Compress only the upper end of the size range so the smaller stars stay legible.
      const sizeVariation = 1.8 * d ** 3;
      const largestStarVariation = Math.max(0, sizeVariation - 1.05);
      siz[i] = (0.88 + sizeVariation - largestStarVariation * 0.7) * (f > 0.65 ? 1.18 : 1) * sizeScale * 2;
      bri[i] = 0.46 + 0.54 * e ** 2;
      tin[i] = f;
    }
    return { positions: pos, sizes: siz, brights: bri, tints: tin };
  }, [count, sizeScale]);

  useFrame((_, delta) => {
    if (pointsRef.current) {
      pointsRef.current.rotation.y += delta * 0.004;
    }
  });

  return (
    <points ref={pointsRef}>
      <bufferGeometry key={count}>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-aSize" args={[sizes, 1]} />
        <bufferAttribute attach="attributes-aBright" args={[brights, 1]} />
        <bufferAttribute attach="attributes-aTint" args={[tints, 1]} />
      </bufferGeometry>
      <shaderMaterial
        uniforms={STARFIELD_UNIFORMS}
        vertexShader={STARFIELD_VERTEX_SHADER}
        fragmentShader={STARFIELD_FRAGMENT_SHADER}
        transparent
        depthWrite={false}
      />
    </points>
  );
}

// ---------------------------------------------------------------- 행성
// 표면 = 대표색 계열 색 줄(planetBandStrip)을 '흐르는 좌표'로 읽어 만든 가는 구름층·광물층.
//  - 흐르는 좌표: 위도(y)에 노이즈를 두 번 겹쳐 휘게 하고(도메인 워핑), 일부 행성에는 부드러운 소용돌이 하나를 넣는다.
//  - 조명: 한쪽에서 오는 빛. 빛 받는 면은 부드럽게 밝고, 반대쪽은 어둡지만 표면색이 조금 보이게(약한 반사광).
//  - 하이라이트·대기광은 아주 약하게, 가장자리 몇 픽셀에만. 발광은 거의 없다.
//  - 먼 행성은 조금 어둡게 그려 겹쳤을 때 앞뒤가 구별되게 한다(좌표는 그대로).
// 톤 매핑을 쓰지 않아 대표색의 색상이 바뀌지 않는다. 규칙: ai/reports/planet_visual_v02_ko.md
// 빛 방향(화면 기준): 오른쪽 위, 옆에서 비스듬히. 왼쪽 아래 가장자리에 어두운 면이 보여 둥근 형태가 드러난다.
// (LIGHT_DIR_GLSL은 특수 효과와 함께 쓰려고 planet-effects.tsx에 둔다)

/** 모든 행성이 함께 쓰는 값. 카메라 거리에 따라 '멀리 있는 행성' 기준을 매 프레임 갱신한다. */
const SCENE_UNIFORMS = {
  uDepthFade: { value: new Vector2(4, 10) },
  /** 어떤 행성이든 선택(마우스 올림·누름) 중이면 1로 서서히 바뀐다. 선택되지 않은 행성을 조금 어둡게 하는 데 쓴다. */
  uFocus: { value: 0 },
};

const PLANET_VERTEX_SHADER = `
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  varying vec3 vObj;
  void main() {
    vObj = normalize(position);
    vNormalV = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vViewPos = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

const PLANET_FRAGMENT_SHADER = `
  ${LIGHT_DIR_GLSL}
  uniform sampler2D uStrip;
  uniform vec3 uLight;
  uniform float uFlow;
  uniform float uSwirl;
  uniform vec3 uVortex;
  uniform float uCloud;
  uniform float uAtmo;
  uniform vec3 uAtmoColor;
  uniform float uEmissive;
  uniform float uExposure;
  uniform float uHighlight;
  uniform float uFocus;
  uniform vec2 uDepthFade;
  uniform vec3 uSeed;
  uniform float uDim;
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  varying vec3 vObj;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float vnoise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x),
                   mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x),
                   mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) {
    float s = 0.0;
    float a = 0.5;
    float norm = 0.0;
    for (int i = 0; i < OCTAVES; i++) {
      s += a * vnoise(p);
      norm += a;
      p = p * 2.03 + vec3(1.7, 9.2, 3.1);
      a *= 0.5;
    }
    return s / norm;
  }

  vec3 srgbToLinear(vec3 c) {
    return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
  }

  void main() {
    // 부드러운 소용돌이: 표면의 한 점(uVortex) 주변을 그 점을 축으로 조금 비튼다(가운데일수록 많이)
    vec3 p = vObj;
    float ang = uSwirl * pow(max(0.0, 1.0 - length(p - uVortex) / 0.45), 2.0);
    float ca = cos(ang);
    float sa = sin(ang);
    p = p * ca + cross(uVortex, p) * sa + uVortex * dot(uVortex, p) * (1.0 - ca);

    // 흐르는 층: 위도에 노이즈를 두 번 겹쳐 휘게 한다. 노이즈 계산 = OCTAVES × 2 + 1번
    // (많으면 Windows(ANGLE/D3D11) 셰이더 컴파일이 매우 오래 걸린다)
    float w1 = fbm(p * vec3(1.6, 4.5, 1.6) + uSeed);
    float w2 = fbm(p * vec3(3.2, 10.0, 3.2) + uSeed.zxy + w1 * 1.8);
    float u = p.y + uFlow * ((w1 - 0.5) * 0.9 + (w2 - 0.5) * 0.3);
    // 색 줄 텍스처는 sRGB 값이라 조명 계산 전에 선형으로 바꾼다.
    // 가는 층이 픽셀 계단처럼 보이지 않게, 한 픽셀이 덮는 좌표 폭(fwidth)만큼 세 번 읽어 평균한다.
    float t0 = clamp(u * 0.5 + 0.5, 0.0, 1.0);
    float dt = fwidth(t0) * 0.75;
    vec3 col = (srgbToLinear(texture2D(uStrip, vec2(t0 - dt, 0.5)).rgb)
              + 2.0 * srgbToLinear(texture2D(uStrip, vec2(t0, 0.5)).rgb)
              + srgbToLinear(texture2D(uStrip, vec2(t0 + dt, 0.5)).rgb)) * 0.25;
    // 흐릿한 구름: 대표색 계열의 밝은 색을 엷게
    col = mix(col, uLight, smoothstep(0.58, 0.85, w2) * uCloud * 0.3);
    // 아주 가는 결: 흐르는 방향을 따라
    float fine = vnoise(vec3(p.x * 2.5, u * 45.0, p.z * 2.5) + uSeed.yzx);
    col *= 0.96 + 0.08 * fine;
    // 선택한 행성: 색을 조금 더 선명하게(채도 +15%)
    float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = max(mix(vec3(luma), col, 1.0 + 0.15 * uHighlight), 0.0);

    vec3 n = normalize(vNormalV);
    vec3 v = normalize(-vViewPos);
    float ndl = dot(n, LIGHT_DIR);
    float mu = max(dot(n, v), 0.0);
    // 한 방향에서 오는 부드러운 빛. 경계(터미네이터)는 넓게 번진다
    float diff = smoothstep(-0.12, 0.95, ndl);
    // 어두운 면에도 표면색이 조금 보이도록 반대쪽에서 오는 약한 반사광(색은 표면색 그대로)
    float fill = 0.07 + 0.06 * smoothstep(0.2, -0.6, ndl);
    // 둥근 형태: 빛 받는 면도 가장자리로 갈수록 조금 어둡게
    float limb = 0.72 + 0.28 * mu;
    vec3 lit = col * (fill + diff * limb) * uExposure;
    // 은은한 하이라이트(넓고 약하게)
    vec3 h = normalize(LIGHT_DIR + v);
    lit += mix(col, vec3(1.0), 0.5) * pow(max(dot(n, h), 0.0), 24.0) * 0.12;
    // 가장자리 대기: 아주 얇게(가장자리 몇 픽셀), 빛 받는 쪽 위주. 색은 대표색과 어울리는 밝은 색.
    // 세기(uAtmo)는 행성마다 다르다.
    float fr = pow(1.0 - mu, 5.0);
    lit += uAtmoColor * fr * (0.05 + 0.6 * smoothstep(-0.25, 0.5, ndl)) * uAtmo * (1.0 + 1.5 * uHighlight);
    lit += col * uEmissive;
    // 먼 행성은 조금 어둡게(겹쳤을 때 앞뒤 구별)
    lit *= 1.0 - 0.45 * smoothstep(uDepthFade.x, uDepthFade.y, -vViewPos.z);
    // 선택한 행성은 조금 밝게, 다른 행성은 조금 어둡게(겹쳐 있어도 어느 행성인지 보이게)
    lit *= (1.0 + 0.18 * uHighlight) * (1.0 - 0.25 * uFocus * (1.0 - uHighlight));
    // [2026-11-12] 별자리 보기: 별자리에 들지 않은 행성은 어둡게(0이면 예전과 똑같다)
    lit *= 1.0 - uDim;
    gl_FragColor = vec4(lit, 1.0);
    #include <colorspace_fragment>
  }
`;

const RING_VERTEX_SHADER = `
  varying vec2 vLocal;
  varying vec3 vViewPos;
  varying vec3 vCenter;
  void main() {
    vLocal = position.xy;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vViewPos = mv.xyz;
    vCenter = (modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    gl_Position = projectionMatrix * mv;
  }
`;
const RING_FRAGMENT_SHADER = `
  ${LIGHT_DIR_GLSL}
  uniform vec3 uC1;
  uniform vec3 uC2;
  uniform vec3 uC3;
  uniform float uInner;
  uniform float uOuter;
  uniform float uRadius;
  uniform float uGap;
  uniform float uSeed;
  uniform float uHighlight;
  uniform float uFocus;
  uniform vec2 uDepthFade;
  uniform float uDim;
  varying vec2 vLocal;
  varying vec3 vViewPos;
  varying vec3 vCenter;
  float h1(float x) { return fract(sin(x * 127.1 + uSeed * 311.7) * 43758.5453); }
  float n1(float x) {
    float i = floor(x);
    float f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(h1(i), h1(i + 1.0), f);
  }
  void main() {
    float t = (length(vLocal) - uInner) / (uOuter - uInner);
    // 여러 겹의 가는 고리: 주기가 다른 노이즈 세 개로 밀도를 정하고, 한 군데에 빈 틈을 둔다
    float dens = 0.5 * n1(t * 14.0) + 0.3 * n1(t * 40.0 + 7.0) + 0.2 * n1(t * 85.0 + 3.0);
    dens = smoothstep(0.22, 0.72, dens);
    float gap = smoothstep(0.015, 0.04, abs(t - uGap));
    float edge = smoothstep(0.0, 0.08, t) * smoothstep(1.0, 0.85, t);
    // 색: 대표색 계열(밝은 색 ↔ 대표색) + 두 번째 보조 감정 색을 약하게
    vec3 col = mix(uC2, uC1, n1(t * 9.0 + 20.0));
    col = mix(col, uC3, 0.35 * smoothstep(0.5, 0.9, n1(t * 6.0 + 40.0)));
    // 행성 그림자: 고리의 점에서 빛 쪽으로 가는 선이 행성을 지나면 어둡게
    vec3 toC = vCenter - vViewPos;
    float along = dot(toC, LIGHT_DIR);
    float perp = length(toC - LIGHT_DIR * along);
    float shadow = along > 0.0 ? smoothstep(uRadius * 0.92, uRadius * 1.05, perp) : 1.0;
    col *= (0.2 + 0.8 * shadow) * 1.15;
    col *= 1.0 - 0.45 * smoothstep(uDepthFade.x, uDepthFade.y, -vViewPos.z);
    col *= (1.0 + 0.18 * uHighlight) * (1.0 - 0.25 * uFocus * (1.0 - uHighlight));
    col *= 1.0 - uDim;
    gl_FragColor = vec4(col, dens * gap * edge * 0.8);
    #include <colorspace_fragment>
  }
`;

const ATMOSPHERE_VERTEX_SHADER = `
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  void main() {
    vNormalV = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vViewPos = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;
const ATMOSPHERE_FRAGMENT_SHADER = `
  ${LIGHT_DIR_GLSL}
  uniform vec3 uColor;
  uniform float uStrength;
  uniform float uHighlight;
  uniform float uFocus;
  uniform vec2 uDepthFade;
  uniform float uDim;
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  void main() {
    // 뒷면만 그린다: 행성 가장자리 바로 바깥이 가장 밝고 막 바깥쪽 끝에서 0이 된다. 빛 받는 쪽 위주.
    // 막이 얇아(반지름 1.05배) 보이는 범위의 d는 0~0.3이라, 그 범위로 나눠 0~1로 맞춘다.
    vec3 n = normalize(vNormalV);
    float d = -dot(n, normalize(-vViewPos));
    float f = pow(clamp(d / 0.3, 0.0, 1.0), 2.0) * smoothstep(-0.3, 0.6, dot(n, LIGHT_DIR));
    f *= 1.0 - 0.45 * smoothstep(uDepthFade.x, uDepthFade.y, -vViewPos.z);
    // 선택한 행성만 대기막을 더 밝게(전체 Bloom 대신 이 행성에만)
    f *= (1.0 + 1.8 * uHighlight) * (1.0 - 0.4 * uFocus * (1.0 - uHighlight));
    f *= 1.0 - uDim;
    gl_FragColor = vec4(uColor * f * uStrength, 1.0);
    #include <colorspace_fragment>
  }
`;

function createBandTexture(visual: PlanetVisual, rand: number[]) {
  const texture = new DataTexture(planetBandStrip(visual, rand), BAND_TEXELS, 1, RGBAFormat);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.wrapS = ClampToEdgeWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

/** 일기 한 개 = 행성 하나. 색·결은 visual(감정), 크기는 radius(일기 분량), 위치는 position(일기 의미). */
function Planet({
  id,
  position,
  radius,
  visual,
  brightness = 1,
  quality,
  selected = false,
  unread = false,
  newStar,
  special = null,
  effectIntensity = SPECIAL_EFFECT_SETTINGS.intensity,
  effectSpeed = 1,
  effectTier,
  surface = null,
  surfaceTier,
  shared = SCENE_UNIFORMS,
  onPress,
  onPressStart,
  registerMesh,
  dim = 0,
  runtime,
  floating = false,
  spinClock,
  fractured = false,
  fractureRound,
  reducedMotion = true,
}: {
  id: string;
  position: [number, number, number];
  radius: number;
  visual: PlanetVisual;
  /** stars.brightness (0.5~1.5, 1이 기본). 발광 세기를 아주 약간 바꾼다. */
  brightness?: number;
  quality: PlanetQuality;
  /** 마우스를 올렸거나 누르고 있는 행성 */
  selected?: boolean;
  unread?: boolean;
  newStar?: NewStarHighlight;
  unreadIds?: readonly string[];
  /** 사용자가 적용한 특수 효과(상점에서 산 효과). null이면 일반 행성. 본체(색·무늬·크기)는 같고 바깥 효과만 더한다. */
  special?: SpecialType | null;
  effectIntensity?: number;
  effectSpeed?: number;
  /** 효과 단계를 고정한다(미리보기: 2 = 전부). 없으면 우주 화면의 거리별 단계(LOD)를 따른다. */
  effectTier?: EffectTier;
  /**
   * [2026-11-21] 사용자가 적용한 표면 스타일(상점). null 이면 기본 스타일 = 기존 셰이더 그대로.
   * 감정 본체가 만든 색(col)을 입력으로 재질(광택·빛결)만 바꾼다. 크기·위치·감정 색 줄은 그대로다.
   */
  surface?: SurfaceStyle | null;
  /** 표면 단계를 고정한다(미리보기: 2 = 전부). 없으면 우주 화면의 거리별 단계(SURFACE_TIERS)를 따른다. */
  surfaceTier?: SurfaceTier;
  /** 화면 공통 값(선택 중 어둡게, 먼 행성 어둡게). 미리보기는 자기 값을 따로 쓴다. */
  shared?: SharedUniforms;
  onPress?: () => void;
  onPressStart?: () => void;
  /** 웹 마우스 올림 판정(UniverseScene의 광선 검사)에 쓸 본체 메시를 알려 준다 */
  registerMesh?: (mesh: Mesh | null) => void;
  /** [2026-11-12] 어둡게 할 정도(0=그대로, 1=검정). 별자리 보기에서 별자리 밖 행성에 쓴다. 서서히 바뀐다. */
  dim?: number;
  /** [2026-11-12] 별자리 보기의 화면 위치. 여기에 이 행성 위치가 있으면 그 자리에 그리고, 없으면 원래 좌표(position). */
  runtime?: RuntimeRef;
  floating?: boolean;
  spinClock?: RefObject<{ seconds: number }>;
  fractured?: boolean;
  fractureRound?: string | null;
  reducedMotion?: boolean;
}) {
  const bodyRef = useRef<Group>(null);
  const bodyMat = useRef<ShaderMaterial>(null);
  const ringMat = useRef<ShaderMaterial>(null);
  const atmoMat = useRef<ShaderMaterial>(null);
  const spinRef = useRef<Group>(null);
  const q = QUALITY_SETTINGS[quality];
  const rand = useMemo(() => seededRandoms(id, 16), [id]);
  const [r0, r1, r2, r3, r4, r5, r6, r7, r8] = rand;
  const palette = useMemo(() => planetPalette(visual), [visual]);
  // 특수 효과 색: 대표색 계열 + 첫 보조 감정 색(대표색과 어울리게 조정). 고정 색(바다=파랑 등)은 쓰지 않는다.
  const effectPalette = useMemo(
    () => ({ ...palette, accent: harmonizeAccent(visual.accents[0]?.color ?? palette.light, palette.base) }),
    [palette, visual.accents]
  );

  // 색 줄(일기마다 고정): 층 배치·보조 감정 층 위치. 보조 감정 층 면적 = 서버가 정한 weight
  const bandTexture = useMemo(() => createBandTexture(visual, rand.slice(9)), [visual, rand]);
  useEffect(() => () => bandTexture.dispose(), [bandTexture]);

  // 대기광: 대표색과 어울리는 색(밝은 색 쪽), 세기는 행성마다 다르게.
  // 서버 glow(밝고 강한 감정일수록 큼, '없음'은 0)를 따르고, 같은 감정끼리도 똑같지 않게 일기별 고정 난수를 조금 더한다.
  const atmo = 0.3 + 0.5 * Math.min(Math.max(visual.glow, 0), 1) + 0.15 * rand[15];
  const atmoColor = useMemo(
    () => '#' + new Color(palette.light).lerp(new Color(palette.base), 0.35).getHexString(),
    [palette]
  );

  // [2026-11-21] 표면 스타일: 없으면 기존 셰이더 문자열 그대로(기존 행성과 완전히 같다)
  const fragmentShader = useMemo(
    () => buildSurfaceFragmentShader(PLANET_FRAGMENT_SHADER, surface, SURFACE_OVERLAY_MAX),
    [surface]
  );
  // [2026-11-25] 크리스탈: 정점 셰이더에 면 무게중심 좌표, 몸통은 깎은 다면체(크기 그대로). 다른 스타일은 기존 그대로.
  const vertexShader = useMemo(() => buildSurfaceVertexShader(PLANET_VERTEX_SHADER, surface), [surface]);
  const faceted = useMemo(
    () => (surface && SURFACE_BODY_SHAPE[surface] === 'faceted' ? createFacetedGeometry(radius) : null),
    [surface, radius]
  );
  useEffect(() => () => faceted?.dispose(), [faceted]);

  const bodyUniforms = useMemo(() => {
    const style = PATTERN_STYLE[visual.pattern];
    // 소용돌이 위치: 중위도(위도 ±12~35도)의 한 점. 절반 정도의 행성은 소용돌이를 약하게만 둔다(행성마다 변화).
    const lat = (0.2 + r6 * 0.4) * (r7 < 0.5 ? -1 : 1);
    const lon = r8 * Math.PI * 2;
    // 표면 스타일 값(스타일이 있을 때만). 색은 감정 본체에서 온다: 보조 감정 색(대표색과 어울리게 조정한 값)
    const surfaceUniforms: Record<string, { value: unknown }> = surface
      ? {
          uTime: { value: 0 },
          uSurfaceTier: { value: 0 },
          uSurfaceAmount: { value: SURFACE_STYLE_SETTINGS.amount },
          uAccentA: { value: new Color(effectPalette.accent) },
          // [2026-11-26] 솜사탕 구름: 표면을 부풀리는 높이(반지름 대비). 다른 스타일 셰이더는 이 값을 쓰지 않는다.
          ...(surface === 'pastel_cloud' ? { uCloudLift: { value: CLOUD_SHAPE.lift } } : {}),
        }
      : {};
    return {
      ...surfaceUniforms,
      uStrip: { value: bandTexture },
      uLight: { value: new Color(palette.light) },
      // 각성이 높을수록(소용돌이 무늬) 층이 더 휘어 흐른다
      uFlow: { value: style.flow * (0.85 + 0.3 * Math.min(Math.max(visual.turbulence, 0), 1)) },
      uSwirl: { value: style.swirl * (r6 < 0.5 ? 1 : 0.35) },
      uVortex: { value: new Vector3(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)) },
      uCloud: { value: style.cloud },
      uAtmo: { value: atmo },
      uAtmoColor: { value: new Color(atmoColor) },
      uEmissive: { value: 0.02 + 0.05 * Math.min(Math.max(brightness - 0.5, 0), 1) },
      // 행성마다 전체 밝기를 조금 다르게(서버 밝기 0.5~1.5 → 0.9~1.1배). 색상은 바꾸지 않는다.
      uExposure: { value: 0.9 + 0.2 * Math.min(Math.max(brightness - 0.5, 0), 1) },
      uHighlight: { value: 0 },
      uFocus: shared.uFocus,
      uDepthFade: shared.uDepthFade,
      uSeed: { value: new Vector3(r0 * 40, r1 * 40, r2 * 40) },
      uDim: { value: 0 },
    };
  }, [visual, palette, bandTexture, brightness, atmo, atmoColor, shared, r0, r1, r2, r6, r7, r8, surface, effectPalette.accent]);

  const ringUniforms = useMemo(
    () => ({
      uC1: { value: new Color(palette.light) },
      uC2: { value: new Color(palette.base).lerp(new Color(palette.light), 0.4) },
      uC3: { value: new Color(harmonizeAccent(visual.ring.color ?? palette.base, palette.base)) },
      uInner: { value: radius * 1.35 },
      uOuter: { value: radius * 2.15 },
      uRadius: { value: radius },
      uGap: { value: 0.45 + r3 * 0.25 },
      uSeed: { value: r3 },
      uHighlight: { value: 0 },
      uFocus: shared.uFocus,
      uDepthFade: shared.uDepthFade,
      uDim: { value: 0 },
    }),
    [visual.ring.color, palette, radius, shared, r3]
  );

  const atmosphereUniforms = useMemo(
    () => ({
      uColor: { value: new Color(atmoColor) },
      uStrength: { value: 0.22 * atmo },
      uHighlight: { value: 0 },
      uFocus: shared.uFocus,
      uDepthFade: shared.uDepthFade,
      uDim: { value: 0 },
    }),
    [atmoColor, atmo, shared]
  );

  // 매우 느린 자전: 한 바퀴 약 90~210초. 행성마다 속도가 다르다(감정과 무관한 고정 난수).
  const spinSpeed = 0.03 + r4 * 0.04;
  // 일기별로 한 번 왕복하는 시간과 시작 위상을 달리하고, 밀집한 별 사이의 여백 안에서 움직인다.
  const floatSpeed = (2 * Math.PI) / (4.5 + 2 * r1);
  const floatPhase = 2 * Math.PI * r2;
  const floatAmplitude = Math.min(radius * 0.18, 0.04);
  const floatStrength = useRef(0);
  // 선택 강조(0~1): 약 0.3초에 걸쳐 서서히 켜지고 꺼진다
  const highlight = useRef(0);
  // 별자리 보기: 어둡게(서서히), 화면 위치(별자리 자리 ↔ 원래 좌표)
  const dimNow = useRef(0);
  // [2026-11-21] 표면 단계(0~2, 부드럽게)와 표면 시계. 멀리(0)서는 시계를 멈춰 움직임이 없다.
  const surfaceTierNow = useRef(0);
  const surfaceClock = useRef(0);
  useFrame((_, delta) => {
    if (spinRef.current && !fractured) {
      spinRef.current.rotation.y = spinClock ? spinClock.current.seconds * spinSpeed : spinRef.current.rotation.y + delta * spinSpeed;
    }
    if (surface && bodyMat.current?.uniforms.uSurfaceTier) {
      // 선택 2 > 별자리 밖(어둡게 함) 0 > 거리별 단계
      const target = surfaceTier ?? (selected ? 2 : dim > 0 ? 0 : (SURFACE_TIERS.get(id) ?? 0));
      surfaceTierNow.current += (target - surfaceTierNow.current) * Math.min(1, delta * 3);
      const t = surfaceTierNow.current;
      surfaceClock.current += delta * Math.min(Math.max(t, 0), 1);
      bodyMat.current.uniforms.uSurfaceTier.value = t;
      bodyMat.current.uniforms.uTime.value = surfaceClock.current;
    }
    dimNow.current += (dim - dimNow.current) * Math.min(1, delta * 4);
    if (Math.abs(dimNow.current - dim) < 0.001) dimNow.current = dim;
    if (bodyMat.current?.uniforms.uDim) bodyMat.current.uniforms.uDim.value = dimNow.current;
    if (ringMat.current?.uniforms.uDim) ringMat.current.uniforms.uDim.value = dimNow.current;
    if (atmoMat.current?.uniforms.uDim) atmoMat.current.uniforms.uDim.value = dimNow.current;
    if (runtime && bodyRef.current) {
      const live = runtime.current.positions.get(id);
      const center = bodyRef.current.position;
      if (live) center.copy(live);
      else center.fromArray(position);

      // 일기를 열거나 별자리로 전환할 때도 현재 위치에서 부드럽게 가라앉는다.
      const targetStrength = floating && !live ? 1 : 0;
      floatStrength.current += (targetStrength - floatStrength.current) * Math.min(1, delta * 5);
      if (!reducedMotion && floatStrength.current > 0.001) {
        center.y += floatStrength.current * floatAmplitude * Math.sin(runtime.current.now * floatSpeed + floatPhase);
      }
    }
    const target = fractured ? 0 : selected ? 1 : unread ? 0.55 + Math.sin(_.clock.elapsedTime * 2) * 0.18 : 0;
    if (Math.abs(highlight.current - target) > 0.001) {
      highlight.current += (target - highlight.current) * Math.min(1, delta * 8);
      const h = highlight.current;
      for (const m of [bodyMat.current, ringMat.current, atmoMat.current]) {
        if (m) m.uniforms.uHighlight.value = h;
      }
      // 화면에서만 조금 크게(좌표·크기 규칙은 그대로)
      bodyRef.current?.scale.setScalar(1 + 0.06 * h);
    }
  });

  const handleClick = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (e.delta > 8) return;
    onPress?.();
  };
  // 겹쳐 있으면 카메라에 가장 가까운 행성만 선택한다(뒤 행성까지 함께 켜지지 않게)
  const isFrontmost = (e: ThreeEvent<PointerEvent>) => e.intersections[0]?.object === e.object;

  // 바깥 얇은 대기막: 모든 행성(세기는 행성마다 다름). 저품질(low)에서는 빼고 표면 가장자리 빛만 남긴다.
  const showAtmosphere = q.atmosphere;
  return (
    // 자전축 기울기는 일기마다 고정된 값(감정과 무관). 북극 쪽을 카메라로 13~20도만 기울여
    // 층은 거의 가로로 흐르고, 고리는 정면에서 얇은 타원으로 보인다.
    <group ref={bodyRef} position={position} rotation={[0.22 + r5 * 0.13, 0, (r4 - 0.5) * 0.5]}>
      {!fractured && (unread ? <NewStarHalo radius={radius} startedAt={0} persistent reducedMotion={reducedMotion} /> : newStar && <NewStarHalo radius={radius} startedAt={newStar.startedAt} reducedMotion={reducedMotion} />)}
      <group ref={spinRef}>
        {fractured ? (
          <PlanetFragments key={fractureRound ?? id} id={`${id}:${fractureRound ?? ''}`} radius={radius} reducedMotion={reducedMotion} uniforms={bodyUniforms}
            vertexShader={vertexShader} fragmentShader={fragmentShader} octaves={q.octaves}
            surfaceTier={surfaceTierNow} surfaceClock={surfaceClock} />
        ) : (
        <mesh
          ref={registerMesh}
          onClick={handleClick}
          // 누를 때는 전파를 막지 않는다(행성 위에서 시작한 드래그로도 우주를 돌릴 수 있게)
          onPointerDown={(e) => {
            if (isFrontmost(e)) onPressStart?.();
          }}
        >
          {faceted ? (
            <primitive key={faceted.uuid} object={faceted} attach="geometry" />
          ) : (
            // [2026-11-26] 솜사탕 구름은 정점 셰이더가 표면을 부풀리므로 곡면이 각지지 않게 분할을 조금 더(CLOUD_SHAPE.segments)
            <sphereGeometry
              key={surface === 'pastel_cloud' ? 'cloud' : 'base'}
              args={(() => {
                const seg = surface === 'pastel_cloud' ? Math.max(q.segments, CLOUD_SHAPE.segments[quality]) : q.segments;
                return [radius, seg, Math.round(seg * 0.75)] as [number, number, number];
              })()}
            />
          )}
          <shaderMaterial
            ref={bodyMat}
            // 품질·표면 스타일이 바뀌면 재질을 새로 만든다(셰이더가 다르다)
            key={`${quality}|${surface ?? 'base'}`}
            uniforms={bodyUniforms}
            vertexShader={vertexShader}
            fragmentShader={fragmentShader}
            defines={{ OCTAVES: q.octaves }}
            // [2026-11-26] 솜사탕 구름만 가장자리가 반투명(안개처럼 번짐). 다른 스타일·기본 행성은 기존처럼 불투명.
            transparent={surface === 'pastel_cloud'}
          />
        </mesh>
        )}
      </group>
      {!fractured && visual.ring.visible && (
        // 고리는 적도면에 둔다 → 층과 나란하다. 행성 뒤쪽은 행성에 가려지고 앞쪽은 행성 위로 지나간다(깊이 판정).
        <mesh rotation={[Math.PI / 2, 0, 0]} raycast={() => null}>
          <ringGeometry args={[radius * 1.35, radius * 2.15, q.ringSegments, 1]} />
          <shaderMaterial
            ref={ringMat}
            uniforms={ringUniforms}
            vertexShader={RING_VERTEX_SHADER}
            fragmentShader={RING_FRAGMENT_SHADER}
            transparent
            depthWrite={false}
            side={DoubleSide}
          />
        </mesh>
      )}
      {!fractured && showAtmosphere && (
        <mesh raycast={() => null}>
          <sphereGeometry args={[radius * 1.05, q.segments, Math.round(q.segments * 0.75)]} />
          <shaderMaterial
            ref={atmoMat}
            uniforms={atmosphereUniforms}
            vertexShader={ATMOSPHERE_VERTEX_SHADER}
            fragmentShader={ATMOSPHERE_FRAGMENT_SHADER}
            transparent
            depthWrite={false}
            side={BackSide}
            // 색만 더하고 캔버스 알파는 그대로 둔다. (AdditiveBlending은 알파도 더해서, 투명 캔버스에서는
            // 빛이 약한 가장자리가 페이지 배경보다 검은 테두리로 보였다.)
            blending={CustomBlending}
            blendEquation={AddEquation}
            blendSrc={OneFactor}
            blendDst={OneFactor}
            blendSrcAlpha={ZeroFactor}
            blendDstAlpha={OneFactor}
          />
        </mesh>
      )}
      {!fractured && special && (
        // 효과를 바꾸면 이전 효과의 메시·재질을 통째로 내리고(정리) 새로 만든다
        <SpecialEffect
          key={special}
          id={id}
          type={special}
          fixedTier={effectTier}
          radius={radius}
          palette={effectPalette}
          intensity={effectIntensity}
          speed={effectSpeed}
          quality={quality}
          highlight={highlight}
          dim={dimNow}
          shared={shared}
        />
      )}
    </group>
  );
}

/**
 * 화면 전체를 덮는 투명 평면. 별이 없는 빈 공간을 드래그하면 여기서 잡아서
 * 우주 전체 회전에 반영한다. RN의 View/onPointerMove로 감싸는 방식은 웹에서
 * react-three-fiber 캔버스와 조합했을 때 이벤트가 올라오지 않는 문제가 있어서,
 * r3f가 별 클릭(onClick)에 쓰는 것과 같은 자체 포인터 이벤트 시스템으로 통일함.
 */
const CAMERA_FOV = 50;
function DragPlane({ controls, onBackgroundPress }: { controls: RefObject<UniverseControls>; onBackgroundPress?: () => void }) {
  const dragging = useRef(false);
  const lastPoint = useRef({ x: 0, y: 0 });
  const wasPinching = useRef(false);

  return (
    <mesh
      position={[0, 0, -20]}
      onClick={event => { if (event.delta <= 4) onBackgroundPress?.(); }}
      onPointerDown={(e: ThreeEvent<PointerEvent>) => {
        if (Platform.OS === 'web') return;
        const touch = e.nativeEvent as unknown as GestureResponderEvent['nativeEvent'];
        wasPinching.current = touchPinchDistance(touch.touches) !== null;
        dragging.current = true;
        lastPoint.current = { x: touch.pageX, y: touch.pageY };
      }}
      onPointerMove={(e: ThreeEvent<PointerEvent>) => {
        if (Platform.OS === 'web') return;
        const touch = e.nativeEvent as unknown as GestureResponderEvent['nativeEvent'];
        const pinching = touchPinchDistance(touch.touches) !== null;
        const skipRotation = pinching || wasPinching.current;
        wasPinching.current = pinching;
        if (!dragging.current) return;
        if (skipRotation) {
          lastPoint.current = { x: touch.pageX, y: touch.pageY };
          return;
        }
        const deltaX = e.nativeEvent.pageX - lastPoint.current.x;
        const deltaY = e.nativeEvent.pageY - lastPoint.current.y;
        rotateView(controls.current, deltaX, deltaY, getRotateSensitivity());
        lastPoint.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
      }}
      onPointerUp={(e: ThreeEvent<PointerEvent>) => {
        const touch = e.nativeEvent as unknown as GestureResponderEvent['nativeEvent'];
        const remaining = touch.touches?.[0];
        wasPinching.current = touchPinchDistance(touch.touches) !== null;
        dragging.current = !!remaining;
        if (remaining) lastPoint.current = { x: remaining.pageX, y: remaining.pageY };
      }}
      onPointerOut={() => {
        wasPinching.current = false;
        dragging.current = false;
      }}
    >
      <planeGeometry args={[400, 400]} />
      {/* 보이지 않는 판이라 깊이도 쓰지 않는다(쓰면 이 판보다 먼 배경 별이 모두 가려진다) */}
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>
  );
}

type Framing = { center: [number, number, number]; spread: number; distance: number };

/** 행성 무리의 중심과, 75%의 행성이 화면(가로·세로 중 좁은 쪽)에 들어오는 카메라 거리. */
// 화면별로 처음 맞춘 화면 위치를 기억한다(홈 우주, 그룹 우주마다 따로).
// 상세·검색 화면에 갔다 돌아와 우주 화면이 다시 만들어져도 처음 위치로 되돌아가지 않게 하기 위함.
const framingCache = new Map<string, Framing>();

function computeFraming(entries: DiaryEntry[], aspect: number): Framing {
  const n = entries.length;
  const center = [0, 1, 2].map((k) => entries.reduce((s, e) => s + e.position[k], 0) / n) as [number, number, number];
  const dists = entries
    .map((e) => Math.hypot(e.position[0] - center[0], e.position[1] - center[1], e.position[2] - center[2]))
    .sort((a, b) => a - b);
  const spread = dists[Math.min(n - 1, Math.floor(n * 0.75))];
  const halfV = (CAMERA_FOV / 2) * (Math.PI / 180);
  const half = Math.min(halfV, Math.atan(Math.tan(halfV) * aspect));
  const distance = Math.max((spread + PLANET_BASE_RADIUS * 1.3) / Math.sin(half), 3);
  return { center, spread: Math.max(spread, 1), distance };
}

// ---------------------------------------------------------------- 별자리 보기 [ADDED 2026-11-12]
/** 별자리 보기 요청(화면이 정한다). null 이면 일반 우주. */
export type ConstellationRequest = {
  template: ConstellationTemplate;
  /** 별자리를 이룰 행성(일기) id. i번째 → template.points[i] (lib/constellation.ts selectMembers) */
  memberIds: string[];
  /** 연결선 색 */
  color: string;
  /** 화면 위·아래 UI가 가리는 비율(0~1)과 좌우 여백 비율. 별자리를 남은 영역 가운데에 맞춘다. */
  insets: { top: number; bottom: number; left: number; right: number };
};

/**
 * 별자리 보기에 들어가기 직전의 화면 각도·거리. 나올 때 그대로 되돌린다.
 * 화면(컴포넌트)이 다시 만들어져도 남도록 모듈 변수로 둔다(targetRotX 등과 같은 방식).
 */
// Keep each universe independent, including a tutorial opened over the real one.
const constellationSavedViews = new Map<string, UniverseControls>();
/**
 * 별자리 밖 행성을 어둡게 하는 값(uDim). 셰이더는 선형 색에서 곱한 뒤 sRGB로 바꾸므로,
 * 눈에 보이는 밝기(dimOthers, 0~1)를 선형 값으로 바꿔 준다(0.3 → 약 0.07배).
 */
const DIM_OTHERS_LINEAR = 1 - Math.pow(CONSTELLATION_CONFIG.dimOthers, 2.2);
/** 이동 중 카메라 쪽으로 떠오르는 높이: 행성마다 달라 경로가 교차해도 같은 높이에서 만나지 않는다 */
const liftFor = (i: number) => 0.35 + (i % 5) * 0.3;

type SmashScene = { confirmed: readonly string[]; destroyed: ReadonlySet<string>; shots: ReadonlySet<string>; roundId: string | null };

const LASER_AXIS = new Vector3(0, 1, 0);
const LASER_MUZZLE = new Vector3(0, -0.94, 0.65);
const SMASH_SHAKE_DURATION = 0.12;

function PlanetLaser({ position, radius, reducedMotion }: {
  position: DiaryEntry['position']; radius: number; reducedMotion: boolean;
}) {
  const anchor = useRef<Group>(null);
  const beam = useRef<Group>(null);
  const core = useRef<MeshBasicMaterial>(null);
  const glow = useRef<MeshBasicMaterial>(null);
  const elapsed = useRef(0);
  const originRef = useRef(new Vector3());
  useFrame(({ camera }, delta) => {
    if (!anchor.current || !beam.current || !core.current || !glow.current) return;
    const origin = originRef.current;
    if (elapsed.current === 0) {
      // Start at the lower center of the view, just ahead of the near plane.
      origin.copy(LASER_MUZZLE).unproject(camera);
      anchor.current.worldToLocal(origin);
      beam.current.quaternion.setFromUnitVectors(LASER_AXIS, origin.clone().normalize());
    }
    elapsed.current += delta;
    const travelTime = STAR_SMASH_LASER_TRAVEL_MS / 1000;
    const progress = Math.min(1, elapsed.current / travelTime);
    const tail = Math.min(1, Math.max(0, (elapsed.current - 0.036) / travelTime));
    const distance = origin.length();
    const travel = Math.max(0, distance - radius * 0.94);
    beam.current.position.copy(origin).multiplyScalar(1 - (progress + tail) * travel / (2 * Math.max(0.001, distance)));
    beam.current.scale.y = Math.max(0.001, (progress - tail) * travel);
    const fade = Math.min(1, progress * 5, (1 - tail) * 7);
    const intensity = travel > 0 ? (reducedMotion ? 0.65 : 1) * fade : 0;
    core.current.opacity = 0.48 * intensity;
    glow.current.opacity = 0.15 * intensity;
  });
  const width = Math.min(0.019, radius * 0.038);
  return <group ref={anchor} position={position}>
    <group ref={beam} scale={[1, 0.001, 1]}>
      <mesh>
        <cylinderGeometry args={[width * 0.46, width * 0.31, 1, 8]} />
        <meshBasicMaterial ref={core} color="#8efff1" transparent opacity={0} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh>
        <cylinderGeometry args={[width * 1.35, width * 0.76, 1, 8]} />
        <meshBasicMaterial ref={glow} color="#16d5ff" transparent opacity={0} depthWrite={false} toneMapped={false}
          blending={CustomBlending} blendSrc={SrcAlphaFactor} blendDst={OneFactor}
          blendSrcAlpha={ZeroFactor} blendDstAlpha={OneFactor} />
      </mesh>
    </group>
  </group>;
}

function PlanetFragments({ id, radius, reducedMotion, uniforms, vertexShader, fragmentShader, octaves, surfaceTier, surfaceClock }: {
  id: string;
  radius: number;
  reducedMotion: boolean;
  uniforms: ShaderMaterial['uniforms'];
  vertexShader: string;
  fragmentShader: string;
  octaves: number;
  surfaceTier: RefObject<number>;
  surfaceClock: RefObject<number>;
}) {
  const shards = useRef<Group>(null);
  const elapsed = useRef(0);
  const impactDirection = useRef(new Vector3());
  const [impactFinished, setImpactFinished] = useState(false);
  const chunks = useMemo(() => createPlanetFracture(id, Platform.OS === 'android' ? 3 : 6), [id]);
  const merged = useMemo(() => Platform.OS === 'android' ? mergePlanetFragments(chunks) : null, [chunks]);
  const transforms = useMemo(() => merged ? Array.from({ length: MAX_FRACTURE_CHUNKS }, () => new Matrix4()) : null, [merged]);
  const scratchRef = useRef({ position: new Vector3(), pivot: new Vector3(), rotation: new Euler() });
  const materialRef = useRef<ShaderMaterial | null>(null);
  const material = useMemo(() => new ShaderMaterial({
    uniforms: {
      ...uniforms,
      uHighlight: { value: 0 },
      uAtmo: { value: 0 },
      uSurfaceTier: { value: 0 },
      uTime: { value: 0 },
      ...(transforms && { uPieceTransforms: { value: transforms } }),
    },
    defines: { OCTAVES: octaves },
    vertexShader: 'attribute float aCut;\nvarying float vCut;\n' + (transforms
      ? `attribute float aPiece;\nuniform mat4 uPieceTransforms[${MAX_FRACTURE_CHUNKS}];\n` + vertexShader
        .replaceAll('modelViewMatrix', '(modelViewMatrix * piecePose)')
        .replaceAll('normalMatrix', '(normalMatrix * mat3(piecePose))')
        .replace('void main() {', 'void main() { vCut = aCut; mat4 piecePose = uPieceTransforms[int(aPiece)];')
      : vertexShader.replace('void main() {', 'void main() { vCut = aCut;')),
    fragmentShader: 'varying float vCut;\n' + fragmentShader.replace('void main() {', `
      void main() {
        if (vCut > 0.5) {
          float grain = vnoise(vObj * 31.0 + uSeed);
          float light = max(0.0, dot(normalize(vNormalV), LIGHT_DIR));
          gl_FragColor = vec4(uLight * (0.04 + (0.15 + 0.16 * grain) * light), 1.0);
          #include <colorspace_fragment>
          return;
        }
    `),
  }), [uniforms, octaves, vertexShader, fragmentShader, transforms]);
  useEffect(() => {
    materialRef.current = material;
    return () => {
      materialRef.current = null;
      material.dispose();
    };
  }, [material]);
  useEffect(() => () => chunks.forEach(({ geometry }) => geometry.dispose()), [chunks]);
  useEffect(() => () => merged?.dispose(), [merged]);

  useFrame(({ camera }, delta) => {
    if (!shards.current || !materialRef.current) return;
    if (elapsed.current === 0) {
      impactDirection.current.copy(LASER_MUZZLE).unproject(camera);
      shards.current.worldToLocal(impactDirection.current).normalize();
    }
    elapsed.current += delta;
    const time = elapsed.current;
    materialRef.current.uniforms.uSurfaceTier.value = surfaceTier.current;
    materialRef.current.uniforms.uTime.value = surfaceClock.current;
    const driftTime = time / (1 + time * FRACTURE_DRIFT_DECAY);
    const driftBlend = 1 - Math.exp(-time * 0.95);
    // The initial impulse moves the debris away from the incoming shot.
    const recoil = reducedMotion ? 0 : 0.64 * (1 - Math.exp(-time * 35)) * Math.exp(-time * 4.5);
    shards.current.position.copy(impactDirection.current).multiplyScalar(-recoil);
    const scratch = scratchRef.current;
    const [swayX, swayY, swayZ] = FRACTURE_SWAY;
    for (let index = 0; index < chunks.length; index++) {
      const { direction, pivot, spread, driftVelocity, driftPace, driftPhase, angularVelocity } = chunks[index];
      const fragment = transforms ? null : shards.current.children[index];
      const position = fragment?.position ?? scratch.position;
      const rotation = fragment?.rotation ?? scratch.rotation;
      const facing = Math.max(0, direction.dot(impactDirection.current));
      const separation = spread * (1 - Math.exp(-time * (4 + 8 * facing)));
      position.copy(pivot).addScaledVector(direction, separation);
      if (!reducedMotion) {
        const phase = time * driftPace + driftPhase;
        position.addScaledVector(driftVelocity, driftTime);
        position.x += swayX * driftBlend * Math.sin(phase);
        position.y += swayY * driftBlend * Math.sin(phase * 1.37 + 1.2);
        position.z += swayZ * driftBlend * Math.sin(phase * 0.73 + 2.4);
        const tumble = separation * 1.8 + time;
        rotation.set(tumble * angularVelocity.x, tumble * angularVelocity.y, tumble * angularVelocity.z);
      } else {
        rotation.set(0, 0, 0);
      }
      if (transforms) {
        // Rotate each piece around its own pivot while keeping its original texture coordinates.
        const pose = transforms[index].makeRotationFromEuler(rotation);
        pose.setPosition(position.sub(scratch.pivot.copy(pivot).applyMatrix4(pose)));
      }
    }
  });

  return <group scale={radius}>
    <group ref={shards}>
      {merged ? <mesh geometry={merged} material={material} dispose={null} /> : chunks.map(({ geometry, pivot, meshOffset }) => (
        <group key={geometry.uuid} position={[pivot.x, pivot.y, pivot.z]}>
          <mesh geometry={geometry} material={material} position={[meshOffset.x, meshOffset.y, meshOffset.z]} dispose={null} />
        </group>
      ))}
    </group>
    {!reducedMotion && !impactFinished && <PlanetImpactEjecta id={id} radius={radius} color={uniforms.uLight.value}
      onFinished={() => setImpactFinished(true)} />}
  </group>;
}

function PlanetImpactEjecta({ id, radius, color, onFinished }: { id: string; radius: number; color: Color; onFinished: () => void }) {
  const impact = useRef<Group>(null);
  const cloud = useRef<Points>(null);
  const material = useRef<PointsMaterial>(null);
  const wave = useRef<Group>(null);
  const waveMaterial = useRef<MeshBasicMaterial>(null);
  const streakMaterial = useRef<MeshBasicMaterial>(null);
  const elapsed = useRef(0);
  const direction = useRef(new Vector3());
  const grains = useMemo(() => {
    const random = seededRandoms(id + ':ejecta', 192);
    const positions = new Float32Array(random.length);
    for (let i = 0; i < positions.length; i += 3) {
      const angle = random[i] * Math.PI * 2;
      const width = 0.2 + random[i + 1] ** 2 * 1.6;
      positions[i] = Math.cos(angle) * width;
      positions[i + 1] = 0.12 + random[i + 2] * 1.3;
      positions[i + 2] = Math.sin(angle) * width;
    }
    return positions;
  }, [id]);
  const streaks = useMemo(() => {
    const random = seededRandoms(id + ':impact-streaks', 42);
    const positions = new Float32Array(14 * 9);
    for (let i = 0; i < 14; i++) {
      const angle = (i + random[i * 3] * 0.7) / 14 * Math.PI * 2;
      const x = Math.cos(angle);
      const z = Math.sin(angle);
      const start = 0.82 + random[i * 3 + 1] * 0.18;
      const end = start + 0.18 + random[i * 3 + 2] * 0.36;
      positions.set([
        x * start - z * 0.036, 0.015, z * start + x * 0.036,
        x * start + z * 0.036, 0.015, z * start - x * 0.036,
        x * end, 0.015, z * end,
      ], i * 9);
    }
    return positions;
  }, [id]);

  useFrame(({ camera }, delta) => {
    if (!impact.current || !cloud.current || !material.current || !wave.current
      || !waveMaterial.current || !streakMaterial.current || elapsed.current >= 0.85) return;
    if (elapsed.current === 0) {
      direction.current.copy(LASER_MUZZLE).unproject(camera);
      impact.current.parent?.worldToLocal(direction.current);
      direction.current.normalize();
      impact.current.quaternion.setFromUnitVectors(LASER_AXIS, direction.current);
      impact.current.position.copy(direction.current).multiplyScalar(1.02);
    }
    elapsed.current += delta;
    const time = elapsed.current;
    const waveProgress = Math.min(1, time / 0.44);
    wave.current.scale.setScalar(0.48 + 2.4 * (1 - (1 - waveProgress) ** 2));
    waveMaterial.current.opacity = 0.76 * (1 - waveProgress) ** 1.25;
    streakMaterial.current.opacity = 0.95 * Math.max(0, 1 - waveProgress * 1.55);
    wave.current.visible = waveProgress < 1;
    cloud.current.scale.setScalar(0.18 + 1.65 * (1 - Math.exp(-time * 6)));
    material.current.opacity = 0.58 * Math.max(0, 1 - time / 0.85) ** 1.5;
    cloud.current.visible = time < 0.85;
    if (!cloud.current.visible) onFinished();
  });

  return (
    <group ref={impact}>
      <group ref={wave} scale={0.48}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.88, 1, 48]} />
          <meshBasicMaterial ref={waveMaterial} color="#8be9ff" side={DoubleSide}
            transparent opacity={0} depthWrite={false} toneMapped={false} />
        </mesh>
        <mesh>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[streaks, 3]} />
          </bufferGeometry>
          <meshBasicMaterial ref={streakMaterial} color="#d9faff" side={DoubleSide}
            transparent opacity={0} depthWrite={false} toneMapped={false} />
        </mesh>
      </group>
      <points ref={cloud} scale={0.18}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[grains, 3]} />
        </bufferGeometry>
        <pointsMaterial ref={material} color={color} size={Math.min(radius * 0.05, 0.065)}
          transparent opacity={0} depthWrite={false} />
      </points>
    </group>
  );
}

export type UniverseOverlay = (zoomScale: number) => ReactNode;
export type PlanetWrapper = (planet: ReactNode, entry: DiaryEntry, radius: number) => ReactNode;

/** Called after the scene is mounted in the GL renderer, including empty seasons. */
export function SceneReady({ onReady }: { onReady: () => void }) {
  useEffect(() => {
    const frame = requestAnimationFrame(onReady);
    return () => cancelAnimationFrame(frame);
  }, [onReady]);
  return null;
}

export function UniverseScene({
  entries,
  onStarPress,
  floatStars = false,
  orbitInput,
  sceneKey = 'home',
  constellation = null,
  frontViewRequest = 0,
  backgroundStarScale = 1,
  smash,
  onZoomScaleChange,
  wrapPlanet,
  selectedEntryId, onStarPositionChange, onBackgroundPress, newStar, unreadIds, topicFilter, authorFilter,
}: {
  entries: DiaryEntry[];
  smash?: SmashScene;
  onZoomScaleChange?: (scale: number) => void;
  wrapPlanet?: PlanetWrapper;
  onStarPress: (id: string) => void;
  /** 화면 위치를 기억할 이름 (홈 'home', 그룹 우주는 그룹 id) */
  sceneKey?: string;
  floatStars?: boolean;
  orbitInput?: RefObject<OrbitInput>;
  /** [2026-11-12] 별자리 보기. 행성의 원래 좌표는 바꾸지 않고 화면 위치만 잠시 옮긴다. */
  constellation?: ConstellationRequest | null;
  topicFilter?: DiaryEntry['topic'];
  authorFilter?: string | null;
  /** [2026-11-13] 값이 바뀔 때마다 별자리를 정면·처음 거리로 다시 본다('정면으로 보기' 버튼) */
  frontViewRequest?: number;
  backgroundStarScale?: number;
  selectedEntryId?: string;
  onStarPositionChange?: (anchor: StarPopupAnchor) => void;
  onBackgroundPress?: () => void;
  newStar?: NewStarHighlight;
  unreadIds?: readonly string[];
}) {
  const controls = useRef(controlsFor(sceneKey));
  const reducedMotion = useReducedMotion();
  const groupRef = useRef<Group>(null);
  // 화면이 다시 만들어졌을 때 첫 프레임은 저장된 각도·거리로 바로 맞춘다(서서히 돌아가며 초기화되는 것처럼 보이지 않게).
  const synced = useRef(false);
  const lastZoomScale = useRef(0);
  const { width } = useWindowDimensions();
  const quality = choosePlanetQuality(entries.length, width);
  const size = useThree((s) => s.size);
  const getSceneState = useThree((s) => s.get);
  const isSmash = !!smash;
  const androidSmash = isSmash && Platform.OS === 'android';
  const previousShots = useRef(smash?.shots);
  const shakeTime = useRef(SMASH_SHAKE_DURATION);
  useEffect(() => {
    if (Platform.OS !== 'web' || !isSmash) return;
    const { viewport, setDpr } = getSceneState();
    const originalDpr = viewport.dpr;
    if (originalDpr <= 1.25) return;
    setDpr(1.25);
    return () => setDpr(originalDpr);
  }, [getSceneState, isSmash]);

  useEffect(() => {
    void loadSettings();
  }, []);

  // 처음 화면 맞추기: 행성들의 중심을 회전 중심으로 삼고, 대부분의 행성이 화면에 들어오는 거리에서 시작한다.
  // 좌표(일기 의미로 정한 위치)는 그대로이고, 전체를 함께 옮겨 '카메라가 행성 무리를 보게' 할 뿐이다.
  // (전에는 원점 기준이라 행성이 카메라 바로 앞이나 뒤에 놓여 크게 가리거나 안 보이는 일이 있었다.)
  // 처음 일기 목록이 들어왔을 때 한 번만 정한다(일기를 추가해도 화면이 갑자기 옮겨 가지 않게).
  const [framing, setFraming] = useState<Framing | null>(() => framingCache.get(sceneKey) ?? null);
  if (!framing && entries.length > 0) setFraming(computeFraming(entries, size.width / Math.max(size.height, 1)));
  useEffect(() => {
    if (!framing) return;
    if (!framingCache.has(sceneKey)) framingCache.set(sceneKey, framing);
  }, [framing, sceneKey]);

  // ---------------------------------------------------------------- 별자리 보기
  // 원래 좌표(일기 의미로 정한 좌표)는 entries 그대로 두고, 옮긴 화면 위치만 runtime.positions 에 둔다.
  // 화면마다 하나(그룹 우주 화면과 섞이지 않게). 값은 effect·useFrame 안에서만 바꾼다.
  const runtimeRef = useRef<ConstellationRuntime>(createRuntime());
  const entryById = useMemo(() => new Map(entries.map((e) => [e.id, e])), [entries]);
  // [2026-11-18] 행성 반지름: 일기 분량으로 정하되, 원래 좌표에서 가장 가까운 행성과 겹치지 않게 화면에서만 줄인다
  const radiusById = useMemo(() => {
    const capped = capRadiiByNeighbors(entries.map((e) => e.position), entries.map((e) => planetRadiusForText(e.text)));
    return new Map(entries.map((e, i) => [e.id, capped[i]]));
  }, [entries]);
  const radiusOf = (id: string) => radiusById.get(id) ?? PLANET_BASE_RADIUS;
  const { settledIds, settledBatches } = useMemo(() => {
    const settledIds = new Set<string>();
    const settledBatches = new Map<number, SettledSmashPlanet[]>();
    if (androidSmash && smash) {
      for (const [slot, ids] of settledSmashBatches(smash.confirmed, smash.shots, entryById)) {
        const planets: SettledSmashPlanet[] = [];
        for (const id of ids) {
          const entry = entryById.get(id);
          if (!entry) continue;
          const radius = radiusById.get(id) ?? PLANET_BASE_RADIUS;
          const { base, tone } = planetPalette(entry.planet);
          // A data refresh can replace the entry object without changing the rendered geometry.
          const geometryKey = JSON.stringify([id, ...entry.position, radius, base, tone]);
          settledIds.add(id);
          planets.push({ id, position: entry.position, radius, base, tone, geometryKey });
        }
        if (planets.length) settledBatches.set(slot, planets);
      }
    }
    return { settledIds, settledBatches };
  }, [androidSmash, smash, entryById, radiusById]);
  const origins = useMemo(() => new Map(entries.map((e) => [e.id, new Vector3(...e.position)])), [entries]);
  useEffect(() => {
    runtimeRef.current.origin = (id) => origins.get(id);
  }, [origins]);
  const focusedIds = useMemo(() => starFocusIds(entries,topicFilter,constellation?.memberIds,authorFilter),[entries,topicFilter,constellation,authorFilter]);
  const aspect = size.width / Math.max(size.height, 1);
  // [2026-12-07] 나만의 별자리는 id 가 같아도 모양(좌표)이 바뀔 수 있다('또렷한 모양으로 다시 그리기') → 좌표도 키에 넣는다
  const shapeTemplate = constellation?.template;
  const shapeSig = useMemo(
    () => (shapeTemplate ? shapeTemplate.points.map((p) => `${p[0]},${p[1]}`).join(';') : ''),
    [shapeTemplate]
  );
  const shapeKey = constellation ? `${constellation.template.id}|${shapeSig}|${constellation.memberIds.join(',')}` : '';
  const insetKey = constellation
    ? [constellation.insets.top, constellation.insets.bottom, constellation.insets.left, constellation.insets.right, aspect].map((v) => v.toFixed(3)).join('|')
    : '';
  const layoutKey = constellation ? `${shapeKey}|${insetKey}` : 'off';
  const lastShape = useRef('');
  /** 별자리 전체가 들어오도록 맞춘 카메라 거리('정면으로 보기'가 되돌아갈 거리). 일반 우주면 null */
  const fittedCameraZ = useRef<number | null>(null);

  useEffect(() => {
    const rt = runtimeRef.current;
    const T = CONSTELLATION_CONFIG.timing;
    const now = rt.now;
    const sameShape = shapeKey !== '' && shapeKey === lastShape.current;
    lastShape.current = shapeKey;
    // 다른 별자리로 바꾸거나 숨길 때: 지금 선을 먼저 서서히 지우고, 조금 뒤 행성을 옮긴다
    const linesShown = !!rt.lines && rt.lines.fadeStart == null && now > rt.lines.drawStart;
    if (!sameShape && rt.lines && rt.lines.fadeStart == null) rt.lines.fadeStart = now;
    const moveDelay = !sameShape && linesShown ? T.lineFade * 0.7 : 0;

    const sendHome = (id: string, from: Vector3, i: number) => {
      const home = rt.origin(id);
      if (!home) {
        rt.positions.delete(id);
        rt.tracks.delete(id);
        return;
      }
      rt.tracks.set(id, { from: from.clone(), to: home.clone(), start: now + moveDelay, duration: T.returnMove, lift: liftFor(i), home: true });
    };

    const template = constellation?.template;
    const members = (constellation?.memberIds ?? []).filter((id) => entryById.has(id));
    if (!constellation || !template || members.length < template.points.length) {
      // 일반 우주로: 모든 행성을 원래 좌표로, 화면 각도·거리도 들어가기 전으로
      rt.next = null;
      fittedCameraZ.current = null;
      let i = 0;
      for (const [id, pos] of rt.positions) sendHome(id, pos, i++);
      const savedView = constellationSavedViews.get(sceneKey);
      if (savedView) {
        setView(controls.current, savedView);
        constellationSavedViews.delete(sceneKey);
      }
      return;
    }

    // 들어가기 전 화면을 한 번만 기억하고, 우주 회전을 가장 가까운 '정면'(360도의 배수)으로 돌린다 → 별자리가 화면과 나란하다
    if (!constellationSavedViews.has(sceneKey)) constellationSavedViews.set(sceneKey, { ...controls.current });

    const center = framing?.center ?? [0, 0, 0];
    const centerVec = new Vector3(...center);
    const inSet = new Set(members);
    // 별자리 평면은 다른 행성들보다 카메라 쪽에 둔다(가려지지 않게). 너무 멀리 나오지 않게 무리 크기로 제한.
    const frontZ = entries.reduce((m, e) => (inSet.has(e.id) ? m : Math.max(m, e.position[2] - center[2])), 0);
    const planeZ = Math.min(Math.max(frontZ + CONSTELLATION_CONFIG.frontMargin, 0), (framing?.spread ?? 3) * 1.5);
    const radii = members.map((id) => radiusOf(id));
    const layout = layoutConstellation(
      template,
      radii,
      {
        aspect,
        fovDeg: CAMERA_FOV,
        insetTop: constellation.insets.top,
        insetBottom: constellation.insets.bottom,
        insetLeft: constellation.insets.left,
        insetRight: constellation.insets.right,
      },
      planeZ
    );

    members.forEach((id, i) => {
      const target = new Vector3(...layout.targets[i]).add(centerVec); // 우주 그룹 안쪽 좌표
      const current = rt.positions.get(id) ?? rt.origin(id)!;
      const from = current.clone();
      rt.positions.set(id, current.clone());
      rt.tracks.set(id, {
        from,
        to: target,
        // 같은 별자리에서 화면 크기만 바뀐 경우는 짧게 바로 옮긴다(선은 그대로 따라온다)
        start: now + (sameShape ? 0 : moveDelay + i * T.stagger),
        duration: sameShape ? 0.6 : T.move,
        lift: sameShape ? 0 : liftFor(i),
        home: false,
      });
    });
    let i = 0;
    for (const [id, pos] of rt.positions) if (!inSet.has(id)) sendHome(id, pos, i++);

    if (!sameShape) {
      const pairs = drawableConnections(template).map(([a, b]) => [members[a], members[b]] as [string, string]);
      const set = { pairs, drawStart: now + moveDelay + arriveDuration(members.length), fadeStart: null, color: constellation.color };
      if (rt.lines && rt.lines.fadeStart != null) rt.next = set;
      else rt.lines = set;
    }

    // 카메라: 별자리 전체(가장자리 행성 포함)가 남은 영역에 들어오는 거리
    // (카메라 거리 = 무리 기본 거리 × zoom 이므로 zoom 으로 바꿔 넣는다)
    fittedCameraZ.current = planeZ + layout.cameraDistance;
    frontView(controls.current, fittedCameraZ.current / Math.max(framing?.distance ?? 5, 0.1));
    // layoutKey(별자리·구성 행성·화면 크기)가 바뀔 때만 다시 배치한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutKey]);

  // '정면으로 보기': 드래그로 돌리거나 확대·축소했어도 별자리 정면·처음 거리로 부드럽게 돌아온다(별자리 보기 중에만)
  useEffect(() => {
    if (fittedCameraZ.current == null) return;
    frontView(controls.current, fittedCameraZ.current / Math.max(framing?.distance ?? 5, 0.1));
  }, [frontViewRequest]);

  // New diary markers are visual only; keep the user's current camera and zoom.

  // 선택: 웹은 마우스를 올린 행성, 터치는 누른 행성. 누른 강조는 잠깐 보였다가(일기 화면으로 넘어가는 동안) 서서히 꺼진다.
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [pressId, setPressId] = useState<string | null>(null);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (pressTimer.current) clearTimeout(pressTimer.current);
  }, []);
  const selectedId = selectedEntryId ?? pressId ?? hoverId;
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.body.style.cursor = hoverId ? 'pointer' : '';
    return () => {
      document.body.style.cursor = '';
    };
  }, [hoverId]);

  // 웹 마우스 올림: r3f native 이벤트는 웹에서 누르고 있을 때만 포인터 이동을 전달해서,
  // 마우스 이동을 직접 받아 카메라에서 광선을 쏴 가장 가까운 행성을 고른다(한 프레임에 한 번).
  const planetMeshes = useRef(new Map<string, Mesh>());
  const selectedEntry = entries.find(entry => entry.id === selectedEntryId);
  const projection = useRef({ center: new Vector3(), edge: new Vector3() });
  const lastAnchor = useRef<StarPopupAnchor | null>(null);
  const camera = useThree((s) => s.camera);
  const raycaster = useThree((s) => s.raycaster);
  const glElement = useThree((s) => s.gl.domElement);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    // expo-gl(웹)에서는 gl.domElement가 실제 DOM 캔버스가 아닐 수 있어, 아니면 문서의 캔버스를 쓴다(이 화면의 캔버스는 하나)
    const canvas =
      typeof HTMLCanvasElement !== 'undefined' && glElement instanceof HTMLCanvasElement
        ? glElement
        : document.querySelector('canvas');
    if (!canvas) return;
    let frame = 0;
    let last: PointerEvent | null = null;
    const pick = () => {
      frame = 0;
      if (!last) return;
      let id: string | null = null;
      // 캔버스 위에는 r3f가 깐 투명한 겹 div가 있어 target이 그 div다. 캔버스이거나 캔버스 옆의 그 겹이면 우주 화면 위로 본다
      // (메뉴 버튼 같은 다른 UI 위에서는 행성을 고르지 않는다).
      const t = last.target as Element | null;
      if (t === canvas || t?.parentElement?.contains(canvas)) {
        const r = canvas.getBoundingClientRect();
        const ndc = new Vector2(((last.clientX - r.left) / r.width) * 2 - 1, -((last.clientY - r.top) / r.height) * 2 + 1);
        raycaster.setFromCamera(ndc, camera);
        const hit = raycaster.intersectObjects([...planetMeshes.current.values()], false)[0];
        id = (hit?.object.userData.diaryId as string | undefined) ?? null;
      }
      setHoverId((cur) => (cur === id ? cur : id));
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      last = e;
      if (!frame) frame = requestAnimationFrame(pick);
    };
    const onLeave = () => setHoverId(null);
    window.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerleave', onLeave);
    return () => {
      window.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerleave', onLeave);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [camera, raycaster, glElement]);

  // 특수 효과 단계(LOD): 0.3초마다 카메라와 특수 행성 사이 거리를 재서, 가까운 순서로 maxNear개까지만 '가까이'(1).
  // 나머지는 '멀리'(0, 바탕 층만 멈춘 채). 선택한 행성(2)은 효과 쪽에서 바로 판단한다. 좌표는 바꾸지 않는다.
  const specialEntries = useMemo(() => androidSmash ? [] : entries.filter((e) => effectToDraw(e.effect)), [androidSmash, entries]);
  // [2026-11-21] 표면 스타일 행성도 같은 방식으로 거리별 단계를 정한다(멀리 0 = 광택만)
  const surfaceEntries = useMemo(() => androidSmash ? [] : entries.filter((e) => surfaceToDraw(e.surface)), [androidSmash, entries]);
  const ranking = useMemo(() => createDecorationRanking<DiaryEntry>(), []);
  const lodPoint = useMemo(() => new Vector3(), []);
  const dimmedEffects = useMemo(() => focusedIds ? new Set(specialEntries.filter(e => !focusedIds.has(e.id)).map(e => e.id)) : undefined, [specialEntries, focusedIds]);
  const dimmedSurfaces = useMemo(() => focusedIds ? new Set(surfaceEntries.filter(e => !focusedIds.has(e.id)).map(e => e.id)) : undefined, [surfaceEntries, focusedIds]);
  const lodClock = useRef(0);
  const centerRef = useRef<[number, number, number]>([0, 0, 0]);
  useEffect(() => {
    centerRef.current = framing?.center ?? [0, 0, 0];
  }, [framing]);
  useEffect(
    () => () => {
      EFFECT_TIERS.clear();
      EFFECT_DETAIL.clear();
      SURFACE_TIERS.clear();
    },
    []
  );

  // 별자리 이동: 런타임 시계를 올리고 움직이는 행성의 화면 위치를 계산한다(Planet 이 그 위치에 그린다)
  useFrame((_, delta) => {
    const rt = runtimeRef.current;
    rt.now += Math.min(delta, 0.1);
    for (const [id, tr] of rt.tracks) {
      if (rt.now < tr.start) continue;
      const pos = rt.positions.get(id) ?? new Vector3();
      pathPoint(tr, trackProgress(tr, rt.now), pos);
      rt.positions.set(id, pos);
      if (rt.now >= tr.start + tr.duration) {
        rt.tracks.delete(id);
        // 원래 자리에 도착: 화면 위치를 지운다 → Planet 이 원래 좌표(서버 값)로 그린다
        if (tr.home) rt.positions.delete(id);
      }
    }
  });

  useFrame((state, delta) => {
    if (smash) {
      const shots = previousShots.current;
      if (shots !== smash.shots) {
        if (shots && [...shots].some(id => !smash.shots.has(id) && smash.destroyed.has(id))) shakeTime.current = 0;
        previousShots.current = smash.shots;
      }
      shakeTime.current = Math.min(SMASH_SHAKE_DURATION, shakeTime.current + delta);
      const progress = shakeTime.current / SMASH_SHAKE_DURATION;
      const amplitude = reducedMotion ? 0 : Math.abs(state.camera.position.z) * 0.0025 * (1 - progress) ** 2;
      state.camera.position.x = amplitude * Math.sin(progress * Math.PI * 3);
      state.camera.position.y = amplitude * 0.4 * Math.sin(progress * Math.PI * 4);
    }
    if (selectedEntryId) limitDiaryZoom(controls.current);
    const baseDistance = framing?.distance ?? 5;
    const targetZ = Math.max(1.2, baseDistance * controls.current.zoom);
    if (!synced.current && groupRef.current) {
      groupRef.current.rotation.y = controls.current.yaw;
      groupRef.current.rotation.x = controls.current.pitch;
      state.camera.position.z = targetZ;
      synced.current = true;
    }
    lodClock.current += delta;
    if (lodClock.current > 0.3 && groupRef.current) {
      lodClock.current = 0;
      const [cx, cy, cz] = centerRef.current;
      const m = groupRef.current.matrixWorld;
      ranking.reset();
      const tmp = lodPoint;
      const rank = (list: DiaryEntry[]) => ranking.rank(list, e => {
        const p = livePosition(runtimeRef.current, e.id);
        if (p) tmp.set(p.x - cx, p.y - cy, p.z - cz);
        else tmp.set(e.position[0] - cx, e.position[1] - cy, e.position[2] - cz);
        tmp.applyMatrix4(m);
        return tmp.distanceTo(state.camera.position);
      });
      // [2026-11-12] 별자리 전환 중(여러 행성이 움직이는 동안)에는 입자·애니메이션을 잠시 멈춘다(효과의 바탕 층은 그대로 보임)
      const moving = runtimeRef.current.tracks.size > 0;
      // [2026-11-22] 꾸민 행성은 상점·꾸미기 미리보기와 같은 최고 단계로(기기별 상한까지, decoration-lod.ts).
      // 별자리 밖으로 어둡게 한 행성·전환 중에는 0(기존 별자리 가독성·성능 규칙 우선).
      EFFECT_TIERS.clear();
      if (specialEntries.length) {
        const tiers = decorationTiers(rank(specialEntries), {
          matchPreview: SPECIAL_EFFECT_SETTINGS.matchPreview,
          maxFull: SPECIAL_EFFECT_SETTINGS.maxFull[quality],
          maxNear: SPECIAL_EFFECT_SETTINGS.maxNear[quality],
          nearDistance: SPECIAL_EFFECT_SETTINGS.nearDistance,
          moving,
          dimmed: dimmedEffects,
        });
        for (const [id, tier] of tiers) EFFECT_TIERS.set(id, tier as EffectTier);
      }
      // [2026-11-25] 상세 장식(추가 입자·잔상)은 확대해서 가까이 본 효과 행성에만(전체 우주에서는 간소화)
      EFFECT_DETAIL.clear();
      if (specialEntries.length) {
        const D = SPECIAL_EFFECT_SETTINGS.detail;
        for (const id of detailIds(rank(specialEntries), {
          maxDetail: D.max[quality],
          detailDistance: D.distance,
          moving,
          dimmed: dimmedEffects,
        }))
          EFFECT_DETAIL.add(id);
      }
      SURFACE_TIERS.clear();
      if (surfaceEntries.length) {
        const tiers = decorationTiers(rank(surfaceEntries), {
          matchPreview: SURFACE_STYLE_SETTINGS.matchPreview,
          maxFull: SURFACE_STYLE_SETTINGS.maxFull[quality],
          maxNear: SURFACE_STYLE_SETTINGS.maxNear[quality],
          nearDistance: SURFACE_STYLE_SETTINGS.nearDistance,
          moving,
          dimmed: dimmedSurfaces,
        });
        for (const [id, tier] of tiers) SURFACE_TIERS.set(id, tier);
      }
    }
    const draggingInSmash = !!smash && !!orbitInput?.current.pointers.size;
    const smoothing = 1 - Math.exp(-delta * 9);
    const rotationSmoothing = draggingInSmash ? 1 - Math.exp(-delta * 28) : smoothing;
    if (groupRef.current) {
      if (orbitInput && !reducedMotion && AppState.currentState === 'active') {
        const turn = idleOrbitYaw(orbitInput.current, performance.now(), delta);
        controls.current.yaw += turn;
        groupRef.current.rotation.y += turn;
      }
      groupRef.current.rotation.y += (controls.current.yaw - groupRef.current.rotation.y) * rotationSmoothing;
      groupRef.current.rotation.x += (controls.current.pitch - groupRef.current.rotation.x) * rotationSmoothing;
    }
    const focus = SCENE_UNIFORMS.uFocus;
    focus.value += ((selectedId ? 1 : 0) - focus.value) * Math.min(1, delta * 8);
    state.camera.position.z += (targetZ - state.camera.position.z) * smoothing;
    // 무리 중심보다 먼 행성일수록 조금 어둡게(셰이더 uDepthFade)
    const camZ = state.camera.position.z;
    if (onZoomScaleChange) {
      // Match the perspective scale at the center of the universe as the camera eases in or out.
      const scale = Math.round(100 * baseDistance / camZ) / 100;
      if (scale !== lastZoomScale.current) {
        lastZoomScale.current = scale;
        onZoomScaleChange(scale);
      }
    }
    SCENE_UNIFORMS.uDepthFade.value.set(camZ, camZ + (framing?.spread ?? 3) * 1.2);

    // Convert the actual mesh position to canvas pixels after rotation/zoom has moved it.
    // Publish only visible movement, so a stationary popup doesn't rerender every frame.
    const mesh = selectedEntry && planetMeshes.current.get(selectedEntry.id);
    if (mesh && onStarPositionChange) {
      const { center: projectedCenter, edge: projectedEdge } = projection.current;
      state.camera.updateMatrixWorld();
      mesh.getWorldPosition(projectedCenter);
      projectedEdge.copy(projectedCenter);
      projectedEdge.y += radiusOf(selectedEntry.id) * 1.06;
      projectedCenter.project(state.camera);
      projectedEdge.project(state.camera);
      const anchor: StarPopupAnchor = {
        id: selectedEntry.id,
        x: (projectedCenter.x + 1) * size.width / 2,
        y: (1 - projectedCenter.y) * size.height / 2,
        radius: Math.abs(projectedEdge.y - projectedCenter.y) * size.height / 2,
        visible: Math.abs(projectedCenter.x) <= 1 && Math.abs(projectedCenter.y) <= 1
          && projectedCenter.z >= -1 && projectedCenter.z <= 1,
      };
      const previous = lastAnchor.current;
      if (!previous || previous.id !== anchor.id || previous.visible !== anchor.visible
        || Math.abs(previous.x - anchor.x) > 0.5 || Math.abs(previous.y - anchor.y) > 0.5
        || Math.abs(previous.radius - anchor.radius) > 0.5) {
        lastAnchor.current = anchor;
        onStarPositionChange(anchor);
      }
    } else {
      lastAnchor.current = null;
    }
  });

  const center = framing?.center ?? [0, 0, 0];
  return (
    <>
      <DragPlane controls={controls} onBackgroundPress={onBackgroundPress} />
      <group ref={groupRef}>
        <Starfield count={QUALITY_SETTINGS[quality].stars} sizeScale={backgroundStarScale} />

        <group position={[-center[0], -center[1], -center[2]]}>
          <ConstellationLines runtimeRef={runtimeRef} maxLines={sceneKey.includes(':group-') ? 120 : CONSTELLATION_CONFIG.maxLines} />
          <ConstellationTrails runtimeRef={runtimeRef} maxPlanets={sceneKey.includes(':group-') ? 60 : CONSTELLATION_CONFIG.thresholds[3]} />
          {smash && entries.map(entry => smash.shots.has(entry.id)
            ? <PlanetLaser key={`laser:${entry.id}`} position={entry.position} radius={radiusOf(entry.id)} reducedMotion={reducedMotion} />
            : null)}
          {smash && settledBatches.size > 0 && <SettledSmashFragments batches={settledBatches} roundId={smash.roundId} reducedMotion={reducedMotion} />}
          {entries.map((entry) => {
            if (settledIds.has(entry.id)) return null;
            const planet = <Planet
              key={entry.id}
              id={entry.id}
              position={entry.position}
              radius={radiusOf(entry.id)}
              visual={entry.planet}
              fractured={smash?.destroyed.has(entry.id) && !smash.shots.has(entry.id)}
              fractureRound={smash?.roundId}
              brightness={entry.brightness}
              quality={quality}
              selected={entry.id === selectedId}
              unread={unreadIds?.includes(entry.id)&&(!focusedIds||focusedIds.has(entry.id))}
              newStar={entry.id === newStar?.id&&(!focusedIds||focusedIds.has(entry.id)) ? newStar : undefined}
              special={androidSmash ? null : effectToDraw(entry.effect)}
              surface={surfaceToDraw(entry.surface)}
              surfaceTier={androidSmash ? 0 : undefined}
              runtime={runtimeRef}
              floating={floatStars && !reducedMotion && entry.id !== selectedEntryId}
              reducedMotion={reducedMotion}
              dim={focusedIds && !focusedIds.has(entry.id) ? DIM_OTHERS_LINEAR : 0}
              onPress={() => onStarPress(entry.id)}
              registerMesh={(mesh) => {
                if (mesh) {
                  mesh.userData.diaryId = entry.id;
                  planetMeshes.current.set(entry.id, mesh);
                } else {
                  planetMeshes.current.delete(entry.id);
                }
              }}
              onPressStart={() => {
                setPressId(entry.id);
                if (pressTimer.current) clearTimeout(pressTimer.current);
                pressTimer.current = setTimeout(() => setPressId(null), 700);
              }}
            />;
            return wrapPlanet ? wrapPlanet(planet, entry, radiusOf(entry.id)) : planet;
          })}
        </group>
      </group>
    </>
  );
}

/** 3D 우주 화면. 드래그 회전은 UniverseScene 안의 DragPlane이 처리한다. */
export function UniverseCanvas({
  entries,
  onStarPress,
  floatStars,
  orbitInput,
  sceneKey,
  constellation,
  frontViewRequest,
  backgroundStarScale = 1,
  smash,
  renderOverlay,
  wrapPlanet, paused, onReady,
  selectedEntryId, onStarPositionChange, onBackgroundPress, newStar, unreadIds, topicFilter, authorFilter,
}: {
  entries: DiaryEntry[];
  smash?: SmashScene;
  renderOverlay?: UniverseOverlay;
  wrapPlanet?: PlanetWrapper;
  paused?: boolean;
  onReady?: () => void;
  onStarPress: (id: string) => void;
  sceneKey?: string;
  /** [2026-11-12] 별자리 보기(홈 우주에서만 사용). 없으면 예전과 같다. */
  constellation?: ConstellationRequest | null;
  floatStars?: boolean;
  orbitInput?: RefObject<OrbitInput>;
  topicFilter?: DiaryEntry['topic'];
  authorFilter?: string | null;
  /** [2026-11-13] 바뀔 때마다 별자리를 정면으로 다시 본다 */
  frontViewRequest?: number;
  backgroundStarScale?: number;
  selectedEntryId?: string;
  onStarPositionChange?: (anchor: StarPopupAnchor) => void;
  onBackgroundPress?: () => void;
  newStar?: NewStarHighlight;
  unreadIds?: readonly string[];
}) {
  const container = useRef<View>(null);
  const [zoomScale, setZoomScale] = useState(1);
  const pinchDistance = useRef<number | null>(null);
  const readPinch = (event: GestureResponderEvent, moving: boolean) => {
    const previous = pinchDistance.current;
    const distance = touchPinchDistance(event.nativeEvent.touches);
    pinchDistance.current = distance;
    if (moving && previous && distance) {
      zoomView(controlsFor(sceneKey ?? 'home'), Math.pow(previous / distance, getRotateSensitivity()));
    }
  };
  const nativePinchHandlers = Platform.OS === 'web' ? {} : {
    onStartShouldSetResponderCapture: (event: GestureResponderEvent) =>
      !!renderOverlay && event.nativeEvent.touches.length > 1,
    onTouchStartCapture: (event: GestureResponderEvent) => readPinch(event, false),
    onTouchMoveCapture: (event: GestureResponderEvent) => readPinch(event, true),
    onTouchEndCapture: (event: GestureResponderEvent) => readPinch(event, false),
    onTouchCancelCapture: () => { pinchDistance.current = null; },
  };
  useEffect(() => {
    if (Platform.OS !== 'web' || !container.current) return;
    const controls = controlsFor(sceneKey ?? 'home');
    const element = container.current as unknown as HTMLElement;
    const removeOrbit = installWebOrbit(element, {
      rotate: (dx, dy) => rotateView(controls, dx, dy, getRotateSensitivity()),
      zoom: ratio => zoomView(controls, Math.pow(ratio, getRotateSensitivity())),
    });
    const wheel = (event: WheelEvent) => {
      if (event.defaultPrevented || event.deltaY === 0) return;
      if (event.cancelable) event.preventDefault();
      zoomView(controls, wheelZoomFactor(event.deltaY, event.deltaMode, element.clientHeight, getRotateSensitivity()));
    };
    element.addEventListener('wheel', wheel, { capture: true, passive: false });
    return () => {
      removeOrbit();
      element.removeEventListener('wheel', wheel, { capture: true });
    };
  }, [sceneKey]);
  return (
    <View ref={container} style={{ flex: 1 }} {...nativePinchHandlers} {...({ dataSet: { universeZoom: 'true', universeScene: sceneKey ?? 'home' } } as object)}>
      {/* 시야각 50도(기본 75도): 화면 가장자리 행성이 타원처럼 늘어나는 왜곡과 가까운 행성만 크게 보이는 차이를 줄인다 */}
      <Canvas style={{ flex: 1 }} frameloop={paused ? 'never' : 'always'} camera={{ fov: CAMERA_FOV, position: [0, 0, 5] }}>
        <UniverseScene key={sceneKey} entries={entries} onStarPress={onStarPress} sceneKey={sceneKey} backgroundStarScale={backgroundStarScale} floatStars={floatStars} orbitInput={orbitInput} smash={smash}
          onZoomScaleChange={renderOverlay ? setZoomScale : undefined}
          wrapPlanet={wrapPlanet}
          selectedEntryId={selectedEntryId} onStarPositionChange={onStarPositionChange} onBackgroundPress={onBackgroundPress} newStar={newStar} unreadIds={unreadIds}
          constellation={constellation} frontViewRequest={frontViewRequest} topicFilter={topicFilter} authorFilter={authorFilter} />
        {onReady && <SceneReady onReady={onReady} />}
      </Canvas>
      {renderOverlay?.(zoomScale)}
    </View>
  );
}

// ---------------------------------------------------------------- 미리보기 (상점·행성 꾸미기)
// [ADDED 2026-11-12] 행성 하나 + 특수 효과를 작은 화면에 그린다. 우주 화면과 같은 Planet·SpecialEffect 코드를 쓴다.
// 우주 화면의 공통 값(선택 중 어둡게 등)에 영향을 받지 않도록 자기 값을 따로 쓴다.
const PREVIEW_UNIFORMS: SharedUniforms = { uFocus: { value: 0 }, uDepthFade: { value: new Vector2(100, 200) } };

/** The diary's own surface, ring and equipped effects at the archive's distant LOD. */
export function DistantDiaryPlanet({ entry, position, radius, dim, highlighted, spinClock }: {
  entry: DiaryEntry; position: [number, number, number]; radius: number; dim: number; highlighted: boolean;
  spinClock: RefObject<{ seconds: number }>;
}) {
  return <Planet id={entry.id} position={position} radius={radius} visual={entry.planet} brightness={entry.brightness}
    quality="low" special={effectToDraw(entry.effect)} surface={surfaceToDraw(entry.surface)}
    effectTier={0} surfaceTier={1} shared={PREVIEW_UNIFORMS} dim={dim} selected={highlighted} spinClock={spinClock} />;
}

function PreviewSpin({ children }: { children: ReactNode }) {
  const ref = useRef<Group>(null);
  // 효과가 여러 방향에서 보이도록 천천히 돈다(행성 자전과 별개)
  useFrame((_, delta) => {
    if (ref.current) ref.current.rotation.y += delta * 0.25;
  });
  return <group ref={ref}>{children}</group>;
}

export function PlanetPreview({
  id,
  visual,
  radius = PLANET_BASE_RADIUS,
  effect,
  surface = null,
  quality = 'medium',
  zoom = 1,
}: {
  /** 행성 고정 난수(무늬 배치)의 기준. 실제 일기 id를 주면 우주 화면과 같은 모습이 된다. */
  id: string;
  visual: PlanetVisual;
  radius?: number;
  effect: SpecialType | null;
  /** [2026-11-21] 표면 스타일(없으면 기본). 미리보기는 항상 가장 높은 단계(2)로 그린다. */
  surface?: SurfaceStyle | null;
  quality?: PlanetQuality;
  zoom?: number;
}) {
  // 행성 크기와 상관없이 화면을 비슷하게 채우도록 카메라 거리를 반지름에 맞춘다(성운 판·궤도까지 보이게)
  const distance = radius * 5.2;
  return (
    <Canvas style={{ flex: 1 }} camera={{ fov: CAMERA_FOV, position: [0, radius * 0.9, distance], zoom }}>
      <PreviewSpin>
        <Planet
          id={id}
          position={[0, 0, 0]}
          radius={radius}
          visual={visual}
          quality={quality}
          special={effectToDraw(effect)}
          effectTier={2}
          surface={surfaceToDraw(surface)}
          surfaceTier={2}
          shared={PREVIEW_UNIFORMS}
        />
      </PreviewSpin>
    </Canvas>
  );
}

/** Static group thumbnails use the same surface colors and patterns as the universe. */
function PlanetField({ entries }: { entries: DiaryEntry[] }) {
  const size = useThree(state => state.size);
  const camera = useThree(state => state.camera);
  const invalidate = useThree(state => state.invalidate);
  const radii = useMemo(() => capRadiiByNeighbors(entries.map(e=>e.position),entries.map(e=>planetRadiusForText(e.text))),[entries]);
  const framing = useMemo(() => groupPreviewLayout(entries.map((e,i)=>({position:e.position,radius:radii[i],ring:e.planet.ring.visible})),size.width/Math.max(1,size.height)),[entries,radii,size.width,size.height]);
  useEffect(() => {
    camera.position.set(0,0,framing.distance);camera.lookAt(0,0,0);camera.updateProjectionMatrix();invalidate();
  },[camera,framing,invalidate]);
  return <group position={[-framing.center[0],-framing.center[1],-framing.center[2]]}>
    {entries.map((entry,i) => <Planet key={entry.id} id={entry.id} position={entry.position}
      radius={radii[i]} visual={entry.planet} brightness={entry.brightness} quality="low" special={effectToDraw(entry.effect)} surface={surfaceToDraw(entry.surface)} effectTier={0} surfaceTier={0} shared={PREVIEW_UNIFORMS} />)}
  </group>;
}

export function PlanetFieldPreview({ entries }: { entries: DiaryEntry[] }) {
  if (!entries.length) return null;
  return <Canvas style={{ flex: 1 }} frameloop="demand"
    camera={{ fov: CAMERA_FOV, position: [0, 0, 8] }}>
    <PlanetField entries={entries} />
  </Canvas>;
}

// ---------------------------------------------------------------- 표면 스타일 비교·성능 측정 (개발용 /surface-lab)
// [ADDED 2026-11-21] 같은 일기 행성(같은 감정 분석 결과·같은 id)을 한 줄에 여러 표면 스타일·효과로 나란히 그린다.
export type SurfaceCompareCell = {
  key: string;
  id: string;
  visual: PlanetVisual;
  surface: SurfaceStyle | null;
  effect: SpecialType | null;
};

function CompareCells({ cells, tier }: { cells: SurfaceCompareCell[]; tier: SurfaceTier }) {
  const viewport = useThree((s) => s.viewport);
  const cw = viewport.width / Math.max(cells.length, 1);
  const radius = Math.min(cw, viewport.height) * 0.34;
  return (
    <>
      {cells.map((c, i) => (
        <Planet
          key={c.key}
          id={c.id}
          position={[-viewport.width / 2 + cw * (i + 0.5), 0, 0]}
          radius={radius}
          visual={c.visual}
          quality="high"
          special={effectToDraw(c.effect)}
          effectTier={tier}
          surface={surfaceToDraw(c.surface)}
          surfaceTier={tier}
          shared={PREVIEW_UNIFORMS}
        />
      ))}
    </>
  );
}

export function SurfaceCompareRow({ cells, tier }: { cells: SurfaceCompareCell[]; tier: SurfaceTier }) {
  // 가로로 긴 줄이라 원근 카메라면 양 끝 행성이 옆으로 늘어난다 → 직교 카메라(모든 칸이 같은 모양)
  return (
    <Canvas style={{ flex: 1 }} orthographic camera={{ position: [0, 0, 10], zoom: 100 }}>
      <CompareCells cells={cells} tier={tier} />
    </Canvas>
  );
}

/**
 * 성능 측정: count개 행성을 한 화면에 그리고, 한 프레임 그리기 + GPU 완료 대기(readPixels)까지 걸린 시간(ms)을 잰다.
 * 처음 warmup 프레임(셰이더 컴파일 포함)은 빼고 samples 프레임 평균·95% 값을 onResult 로 알려 준다.
 */
export type BenchmarkResult = {
  avg: number;
  p95: number;
  /** 그리기 호출 수·삼각형 수(한 번 그릴 때), GPU 지오메트리·셰이더 프로그램 수, JS 힙(MB, Chrome 만) */
  calls: number;
  triangles: number;
  geometries: number;
  programs: number;
  heapMB: number | null;
};

function BenchmarkScene({
  visual,
  surface,
  tier,
  count,
  effects,
  surfaces,
  full,
  onResult,
}: {
  visual: PlanetVisual;
  surface: SurfaceStyle | null;
  tier: SurfaceTier;
  count: number;
  /** [2026-11-21] 행성 i 의 효과 = effects[i % 길이]. 단계는 우주 화면 규칙처럼: 1개 선택(2), 가까운 6개(1), 나머지 멀리(0) */
  effects?: (SpecialType | null)[];
  /** [2026-11-22] 행성 i 의 표면 = surfaces[i % 길이](없으면 surface) */
  surfaces?: (SurfaceStyle | null)[];
  /** [2026-11-22] 미리보기와 같게: 꾸민 행성 모두 최고 단계(상한 maxFull.high 를 넘는 행성은 가까이 단계) */
  full?: boolean;
  onResult: (r: BenchmarkResult) => void;
}) {
  const viewport = useThree((s) => s.viewport);
  const cols = Math.ceil(Math.sqrt(count * (viewport.width / viewport.height)));
  const rows = Math.ceil(count / cols);
  const cell = Math.min(viewport.width / cols, viewport.height / rows);
  const times = useRef<number[]>([]);
  const frame = useRef(0);
  const done = useRef(false);
  const pixel = useRef(new Uint8Array(4));
  useFrame(({ gl, scene, camera }) => {
    const ctx = gl.getContext();
    // 앞서 쌓인 GPU 작업을 먼저 비운 뒤, 같은 장면을 4번 그리고 끝날 때까지 기다린 시간 / 4
    ctx.readPixels(0, 0, 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, pixel.current);
    const t0 = performance.now();
    for (let k = 0; k < 4; k++) gl.render(scene, camera);
    ctx.readPixels(0, 0, 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, pixel.current);
    const ms = (performance.now() - t0) / 4;
    frame.current++;
    if (done.current || frame.current <= 20) return;
    times.current.push(ms);
    if (times.current.length >= 90) {
      done.current = true;
      const sorted = [...times.current].sort((a, b) => a - b);
      gl.info.reset();
      gl.render(scene, camera);
      const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
      onResult({
        avg: sorted.reduce((s, v) => s + v, 0) / sorted.length,
        p95: sorted[Math.floor(sorted.length * 0.95)],
        calls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        geometries: gl.info.memory.geometries,
        programs: gl.info.programs?.length ?? 0,
        heapMB: mem ? mem.usedJSHeapSize / 1048576 : null,
      });
    }
  }, 1);
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <Planet
          key={i}
          id={`bench-${i}`}
          position={[-viewport.width / 2 + cell * ((i % cols) + 0.5), viewport.height / 2 - cell * (Math.floor(i / cols) + 0.5), 0]}
          radius={cell * 0.38}
          visual={visual}
          quality="high"
          surface={surfaces ? surfaces[i % surfaces.length] : surface}
          surfaceTier={full ? (i < SURFACE_STYLE_SETTINGS.maxFull.high ? 2 : 1) : tier}
          special={effects ? effectToDraw(effects[i % effects.length]) : null}
          effectTier={full ? (i < SPECIAL_EFFECT_SETTINGS.maxFull.high ? 2 : 1) : i === 0 ? 2 : i <= 6 ? 1 : 0}
          shared={PREVIEW_UNIFORMS}
        />
      ))}
    </>
  );
}

export function SurfaceBenchmark(props: {
  visual: PlanetVisual;
  surface: SurfaceStyle | null;
  tier: SurfaceTier;
  count: number;
  effects?: (SpecialType | null)[];
  surfaces?: (SurfaceStyle | null)[];
  full?: boolean;
  onResult: (r: BenchmarkResult) => void;
}) {
  return (
    <Canvas style={{ flex: 1 }} orthographic camera={{ position: [0, 0, 10], zoom: 100 }}>
      <BenchmarkScene {...props} />
    </Canvas>
  );
}

/**
 * [2026-11-21] 효과 교체 정리 확인(개발용): 한 캔버스에서 같은 행성의 효과를 순서대로 바꾸며(효과 없음 → 8종 → … 3바퀴)
 * 바꿀 때마다 GPU 지오메트리·텍스처 수를 기록한다. 효과를 바꿔도 수가 늘어나지 않으면 이전 효과 자원이 정리된 것이다.
 */
function EffectSwapScene({
  visual,
  sequence,
  onResult,
}: {
  visual: PlanetVisual;
  sequence: (SpecialType | null)[];
  onResult: (r: { effect: string; geometries: number; textures: number }[]) => void;
}) {
  const [step, setStep] = useState(0);
  const frames = useRef(0);
  const log = useRef<{ effect: string; geometries: number; textures: number }[]>([]);
  useFrame(({ gl }) => {
    frames.current++;
    if (frames.current % 20 !== 0 || step >= sequence.length) return;
    log.current.push({ effect: sequence[step] ?? 'none', geometries: gl.info.memory.geometries, textures: gl.info.memory.textures });
    if (step + 1 >= sequence.length) onResult(log.current);
    setStep(step + 1);
  });
  const effect = sequence[Math.min(step, sequence.length - 1)];
  return (
    <Planet
      id="swap-test"
      position={[0, 0, 0]}
      radius={0.9}
      visual={visual}
      quality="high"
      special={effectToDraw(effect)}
      effectTier={2}
      shared={PREVIEW_UNIFORMS}
    />
  );
}

export function EffectSwapTest(props: {
  visual: PlanetVisual;
  sequence: (SpecialType | null)[];
  onResult: (r: { effect: string; geometries: number; textures: number }[]) => void;
}) {
  return (
    <Canvas style={{ flex: 1 }} orthographic camera={{ position: [0, 0, 10], zoom: 60 }}>
      <EffectSwapScene {...props} />
    </Canvas>
  );
}
