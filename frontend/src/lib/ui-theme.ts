import type { ItemEffect } from './shop-api';

export type UITheme = 'original' | 'blue' | 'black';
export function equippedUITheme(effects: ItemEffect[]): UITheme {
  const tint = effects.find(effect => effect.type === 'background')?.tint;
  return typeof tint !== 'string' ? 'original' : /^#0{3}(?:0{3})?$/i.test(tint) ? 'black' : 'blue';
}

/** Only neutral UI chrome changes. Emotion colors, photos and semantic colors stay intact. */
export function uiThemeColor(value: unknown, theme: UITheme): unknown {
  if (theme !== 'blue' || typeof value !== 'string') return value;
  let rgb: number[] = [], alpha: string | undefined;
  const hex = value.match(/^#([\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/i);
  if (hex) {
    const raw = hex[1].length === 3 ? [...hex[1]].map(c=>c+c).join('') : hex[1];
    rgb = [0,2,4].map(i=>parseInt(raw.slice(i,i+2),16));
    if (raw.length === 8) alpha = String(parseInt(raw.slice(6),16)/255);
  } else {
    const match = value.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/);
    if (match) { rgb = match.slice(1,4).map(Number); alpha = match[4]; }
    else if (value === 'black') rgb = [0,0,0];
    else if (value === 'white') rgb = [255,255,255];
  }
  if (rgb.length !== 3 || Math.max(...rgb)-Math.min(...rgb)>20) return value;
  const level = rgb.reduce((sum,c)=>sum+c,0)/3;
  const tint = level < 70 ? [6,27,54] : level < 150 ? [50,104,157] : [185,222,255];
  return alpha === undefined ? `#${tint.map(c=>c.toString(16).padStart(2,'0')).join('')}` : `rgba(${tint.join(',')},${alpha})`;
}

export function uiThemeStyle<T extends object>(style: T, theme: UITheme): T {
  if (theme !== 'blue') return style;
  return Object.fromEntries(Object.entries(style).map(([key,value])=>[
    key, /^(backgroundColor|border.*Color|shadowColor)$/.test(key) ? uiThemeColor(value,theme) : value,
  ])) as T;
}
