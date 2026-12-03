// [2026-12-03] 성운 효과 색: 어두운 감정 색에서도 검은 우주에서 보이고, 색상(감정)은 그대로인지. 실행: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { Color, SRGBColorSpace } from 'three';

import { nebulaColors } from '../src/components/planet-effects-shared.ts';

// ai/configs/planet_mapping.json 의 감정 그룹 대표색
const GROUPS = {
  joy: '#FFD23F', warmth: '#FF8FB1', calm: '#5ED3A4', curiosity: '#3EC6E0', anger: '#E5383B',
  contempt: '#7A8B2E', sadness: '#3A5BD9', anxiety: '#8E5BD9', fatigue: '#8C7B6B', shame: '#A23B72', neutral: '#B8BCC6',
};
// 화면 색(sRGB) 기준 HSL
const hsl = (c) => c.getHSL({ h: 0, s: 0, l: 0 }, SRGBColorSpace);
const hueGap = (a, b) => Math.min(Math.abs(a - b), 1 - Math.abs(a - b));
// 대표색 하나만 있는 행성(보조 감정 없음 → accent = 밝은 색)과 같은 팔레트
const palette = (base) => {
  const light = new Color(base).lerp(new Color('#ffffff'), 0.4).getHexString();
  return { deep: base, base, tone: base, light: `#${light}`, accent: `#${light}` };
};

test('성운 기체는 어두운 감정 색이어도 밝기 하한을 지키고, 색상은 대표색 그대로다', () => {
  for (const [group, base] of Object.entries(GROUPS)) {
    const { gas, gas2, core } = nebulaColors(palette(base));
    const b = hsl(new Color(base));
    for (const [name, c] of Object.entries({ gas, gas2 })) {
      const x = hsl(c);
      assert.ok(x.l >= 0.55, `${group} ${name} 밝기 ${x.l.toFixed(2)}`);
      if (b.s >= 0.2) assert.ok(hueGap(x.h, b.h) < 0.02, `${group} ${name} 색상이 바뀜`);
    }
    assert.ok(hsl(core).l >= 0.7, `${group} core`);
  }
});

test('채도가 낮은 감정 색(없음·지침)은 성운도 채도를 올리지 않는다', () => {
  for (const base of [GROUPS.neutral, GROUPS.fatigue]) {
    const { gas, gas2 } = nebulaColors(palette(base));
    assert.ok(hsl(gas).s < 0.25 && hsl(gas2).s < 0.25, base);
  }
});

test('보조 감정 색이 다르면 두 번째 기체가 그 색상을 쓴다', () => {
  const { gas, gas2 } = nebulaColors({ ...palette(GROUPS.sadness), accent: GROUPS.joy });
  assert.ok(hueGap(hsl(gas2).h, hsl(new Color(GROUPS.joy)).h) < 0.02);
  assert.ok(hueGap(hsl(gas).h, hsl(new Color(GROUPS.sadness)).h) < 0.02);
});
