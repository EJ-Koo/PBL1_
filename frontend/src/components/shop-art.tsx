import { Image } from 'expo-image';

import { UfoSprite } from '@/components/ufo-sprite';
import { cursorEffect } from '@/lib/cursor-items';
import type { ShopItem } from '@/lib/shop-api';
import { effectOfItem } from '@/lib/special-planet';
import { surfaceOfItem, type SurfaceStyle } from '@/lib/surface-style';

const images = {
  universe: require('../../assets/images/shop/universe.png'),
  comet: require('../../assets/images/shop/comet.png'),
  blue: require('../../assets/images/shop/blue.png'),
  black: require('../../assets/images/shop/black.png'),
  mute: require('../../assets/images/shop/mute.png'),
  music_space: require('../../assets/images/shop/music_space.png'),
  music_night: require('../../assets/images/shop/music_night.png'),
  prism: require('../../assets/images/shop/prism.png'),
  stardust: require('../../assets/images/shop/stardust.png'),
  dots: require('../../assets/images/shop/dots.png'),
  diamond: require('../../assets/images/shop/diamond.png'),
  ocean: require('../../assets/images/shop/ocean.png'),
  cloud: require('../../assets/images/shop/cloud.png'),
  crystal: require('../../assets/images/shop/crystal.png'),
  nebula: require('../../assets/images/shop/nebula.png'),
  lava: require('../../assets/images/shop/lava.png'),
  celestial_ring: require('../../assets/images/shop/celestial_ring.png'),
  orbiting_moons: require('../../assets/images/shop/orbiting_moons.png'),
  shooting_stars: require('../../assets/images/shop/shooting_stars.png'),
  opal_glass: require('../../assets/images/shop/opal_glass.png'),
  pearl_silk: require('../../assets/images/shop/pearl_silk.png'),
  crystal_prism: require('../../assets/images/shop/crystal_prism.png'),
  aurora_ribbon: require('../../assets/images/shop/aurora_ribbon.png'),
  crate: require('../../assets/images/shop/crate.png'),
  astronaut_blue: require('../../public/cursors/astronaut-blue-idle.png'),
  astronaut_pink: require('../../public/cursors/astronaut-pink-idle.png'),
};

export type ShopArtKey = keyof typeof images | 'ufo_mint';

export function surfaceArt(surface: SurfaceStyle): ShopArtKey {
  return surface === 'pastel_cloud' ? 'cloud' : surface;
}

export function shopArtForItem(item: Pick<ShopItem, 'id' | 'effect' | 'slot'>): ShopArtKey {
  const special = effectOfItem(item);
  if (special) return special;
  const surface = surfaceOfItem(item);
  if (surface) return surfaceArt(surface);

  if (item.slot === 'cursor') return cursorEffect(item.effect)?.style ?? 'crate';
  if (item.slot === 'music') {
    return item.id === 'music_night' || ['milky_way', 'night'].includes(String(item.effect?.track)) ? 'music_night' : 'music_space';
  }
  if (item.slot === 'background') {
    return item.id === 'black' || /^#(?:000|000000)$/i.test(item.effect?.tint ?? '') ? 'black' : 'blue';
  }
  if (item.effect?.type === 'comet' || item.id === 'comet') return 'comet';
  if (item.effect?.type === 'streak_shield' || item.id === 'prism') return 'prism';
  return 'crate';
}

export function ShopArt({ art, size }: { art: ShopArtKey; size: number }) {
  if (art === 'ufo_mint') return <UfoSprite pose="idle" size={size} />;
  return <Image source={images[art]} contentFit="contain" accessible={false} pointerEvents="none"
    style={{ width: size, height: size, flexShrink: 0 }} />;
}
