import { Image } from 'expo-image';

const compassCoin = require('../../assets/images/hud/coin.png');

export function CoinIcon({ size = 24 }: { size?: number }) {
  return (
    <Image source={compassCoin} contentFit="contain" accessible={false} pointerEvents="none"
      style={{ width: size, height: size }} />
  );
}
