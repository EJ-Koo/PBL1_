import { UIThemeG as G, UIThemePath as Path, UIThemeRect as Rect } from '@/components/ui-themed';
import { Image } from 'expo-image';
import { useId } from 'react';
import Svg, { ClipPath, Defs } from 'react-native-svg';

import { CoinIcon } from '@/components/coin-icon';
import { DesignColors, DesignPaint } from '@/constants/ui-design';
import type { getBottomNavLayout } from '@/lib/responsive-layout';

export function HomeHudFrame({ scale, width = 393 * scale, statsWidth, wide = false, highlightMenu=false }: { scale: number; width?: number; statsWidth: number; wide?: boolean; highlightMenu?:boolean }) {
  const frameWidth = scale > 0 ? width / scale : 393;
  const center = frameWidth / 2;
  const halfNotch = statsWidth / 2 + (wide ? 18 : 8);
  const notchLeft = center - halfNotch;
  const notchRight = center + halfNotch;
  const stripes = Math.max(0, Math.floor((notchLeft + 5) / 7));
  return (
    <Svg width={width} height={75 * scale} viewBox={`0 0 ${frameWidth} 75`} pointerEvents="none">
      <Path
        d={`M2 .5H${notchLeft - 10}L${notchLeft} 8H${notchRight}L${notchRight + 11} .5H${frameWidth}
          M2 58H${notchLeft - 10}L${notchLeft} 50H${notchRight}L${notchRight + 10} 58H${frameWidth}
          ${wide ? '' : `M${notchLeft} .5H${notchRight} M${notchLeft} 58H${notchRight}`}`}
        fill="none"
        stroke={DesignPaint.hudFrame}
        strokeWidth={1}
      />
      <Path
        d="M23 10H15V18 M15 22V38 M15 42V47H23 M58 10H66V18 M66 22V38 M66 42V47H58"
        fill="none"
        stroke={highlightMenu?'#f6d879':DesignPaint.ink}
        strokeWidth={highlightMenu?2.5:1.5}
      />
      <Path d="M29 20H51 M29 28.5H51 M29 37H51" stroke={DesignPaint.ink} strokeWidth={1.3} />
      <G stroke={DesignPaint.hudHatching} strokeWidth={1}>
        {Array.from({ length: stripes }, (_, i) => (
          <Path key={i} d={`M${2 + i * 7} 73L${10 + i * 7} 65 M${frameWidth - 2 - i * 7} 73L${frameWidth - 10 - i * 7} 65`} />
        ))}
      </G>
    </Svg>
  );
}

export function QuestFrame({ scale, width = 77 * scale, highlighted=false }: { scale: number; width?: number; highlighted?:boolean }) {
  const frameWidth = width / scale;
  return (
    <Svg width={width} height={38 * scale} viewBox={`0 0 ${frameWidth} 38`} pointerEvents="none">
      <Path
        d={`M11 1H${frameWidth - 1}V27L${frameWidth - 11} 37H1V12Z`}
        fill={DesignPaint.quest}
        stroke={highlighted?'#f6d879':DesignPaint.ink}
        strokeWidth={highlighted?2.5:1.5}
      />
    </Svg>
  );
}

const hudIcons = {
  star: require('../../../assets/images/hud/star.png'),
  check: require('../../../assets/images/hud/check.png'),
};

export function HudIcon({ kind, scale }: { kind: 'coin' | keyof typeof hudIcons; scale: number }) {
  if (kind === 'coin') return <CoinIcon size={24 * scale} />;
  return (
    <Image source={hudIcons[kind]} contentFit="contain" accessible={false} pointerEvents="none"
      style={{ width: 22 * scale, height: 24 * scale }} />
  );
}

type BottomLayout = ReturnType<typeof getBottomNavLayout>;

export function BottomNavFrame({ layout, pressed, highlighted }: { layout: BottomLayout; pressed?: string | null; highlighted?:string }) {
  const clipId = 'bottom-stripes-' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const { viewWidth, viewHeight, scale, offset, height, items } = layout;
  if (scale === 0) return null;
  const stripeWidth = 139 + offset;
  const bands = [21, 617 + offset];
  return (
    <Svg width="100%" height={height} viewBox={`0 0 ${viewWidth} ${viewHeight}`} preserveAspectRatio="xMidYMax meet" pointerEvents="none" aria-hidden>
      <Rect width="100%" height="100%" fill={DesignColors.black} />
      <Defs>
        <ClipPath id={clipId}>
          {bands.map(x => <Rect key={x} x={x} y={58.5} width={stripeWidth} height={30} />)}
        </ClipPath>
      </Defs>
      <Path d={`M0 44.5H${182 + offset}L${201 + offset} 29.5H${574 + offset}L${595 + offset} 44.5H${viewWidth}`}
        fill="none" stroke={DesignPaint.ink} strokeWidth={2} />
      <G clipPath={`url(#${clipId})`} fill={DesignColors.gray}>
        {bands.map(left => <Path key={left} d={Array.from({ length: Math.ceil(stripeWidth / 31) + 1 }, (_, i) =>
          `M${left + (i - 1) * 31} 88.5h20l28 -30h-20Z`).join(' ')} />)}
      </G>
      {items.map(({ id, x, width }) => {
        const right = x + width;
        const top = id === 'diary' ? `V71L${x + 35} 45.5H${right}`
          : id === 'group' ? `V45.5H${right - 35}L${right} 71` : `V45.5H${right}`;
        return <Path key={id} d={`M${x} 87.5${top}V87.5Z`}
          fill={pressed === id ? '#686868' : highlighted===id?'#665c3b':DesignPaint.bottomBar}
          stroke={highlighted===id?'#f6d879':DesignPaint.ink} strokeWidth={highlighted===id?3:2} />;
      })}
    </Svg>
  );
}
