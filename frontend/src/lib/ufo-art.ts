export type UfoPose = 'idle' | 'swim' | 'beam';

// The front and beam PNGs share the same hull. Only the banked pose needs
// a horizontal offset to center it in the same viewport.
export const UFO_CANVAS = 1200;
const frontBounds = { width: 1296, height: 1296, left: 48, top: 98 } as const;
export const UFO_FRAMES = {
  idle: { ...frontBounds, source: require('../../assets/images/cursors/ufo-mint-idle.png') },
  swim: { ...frontBounds, left: 75, source: require('../../assets/images/cursors/ufo-mint-swim.png') },
  beam: { ...frontBounds, source: require('../../assets/images/cursors/ufo-mint-beam.png') },
} as const;

export const UFO_ITEM_ID = 'cursor_ufo_mint';
export const UFO_NAME = 'UFO(민트)';
export const UFO_DESCRIPTION = '좌우로 움직이면 유영하고, 클릭하면 민트빛 빔을 쏘는 UFO 커서';
