import { Canvas, type CanvasProps } from '@react-three/fiber';
import { useWindowDimensions } from 'react-native';

export const GALAXY_IMAGE = require('../../assets/images/archive/annual-galaxy.webp');

// The DOM renderer owns the actual drawing buffer, including after a resize or a change of display.
export function ArchiveCanvas(props: CanvasProps) {
  const { scale } = useWindowDimensions();
  return <Canvas {...props} dpr={Math.min(scale, 2)} />;
}
