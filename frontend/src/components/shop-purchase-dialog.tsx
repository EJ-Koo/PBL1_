import { Platform, StyleSheet } from 'react-native';

import { Text } from '@/components/app-text';
import { CoinIcon } from '@/components/coin-icon';
import { ShopArt, shopArtForItem } from '@/components/shop-art';
import { MotionModal, MotionSurface } from '@/components/ui/motion';
import { AngularButton, SpaceDialogFrame } from '@/components/ui/space-dialog';
import { UIThemePressable as Pressable, UIThemeView as View } from '@/components/ui-themed';
import { DesignFonts } from '@/constants/ui-design';
import { useLanguage } from '@/lib/language';
import type { ShopItem } from '@/lib/shop-api';
import { PLANET_EFFECT_SLOT } from '@/lib/special-planet';
import { PLANET_SURFACE_SLOT } from '@/lib/surface-style';

export function ShopPurchaseDialog({ item, onCancel, onConfirm }: {
  item: ShopItem | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { t } = useLanguage();
  return <MotionModal transparent visible={!!item} onRequestClose={onCancel}>
    {item && <View style={styles.backdrop}>
      <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={onCancel} />
      <MotionSurface role="dialog" accessibilityViewIsModal accessibilityLabel={t('구매')} style={styles.dialog}>
        <SpaceDialogFrame />
        <Text accessibilityRole="header" style={styles.title}>{t('구매할까요?')}</Text>
        <View style={styles.product}>
          <ShopArt art={shopArtForItem(item)} size={45} />
          <View style={styles.details}>
            <Text style={styles.message}>{item.name}</Text>
            <View style={styles.price}><CoinIcon size={16} /><Text style={styles.amount}>{item.price}</Text></View>
          </View>
        </View>
        {(item.slot === PLANET_EFFECT_SLOT || item.slot === PLANET_SURFACE_SLOT) &&
          <Text style={styles.hint}>{t('1개로 행성 1개를 꾸밀 수 있어요.')}</Text>}
        {Platform.OS !== 'web' && item.slot === 'cursor' &&
          <Text style={styles.hint}>{t('구매하면 이 우주친구가 바로 장착돼요.')}</Text>}
        <View style={styles.actions}>
          <AngularButton label={t('취소')} onPress={onCancel} style={styles.button} />
          <AngularButton label={t('구매')} primary onPress={onConfirm} style={styles.button} />
        </View>
      </MotionSurface>
    </View>}
  </MotionModal>;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', alignItems: 'center' },
  dialog: { width: '90%', maxWidth: 420, padding: 28, gap: 12 },
  title: { color: '#fff', fontFamily: DesignFonts.bold, fontSize: 20, lineHeight: 28 },
  product: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  details: { flex: 1, gap: 4 },
  message: { color: '#fff', fontSize: 15, lineHeight: 22 },
  price: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  amount: { color: '#D9D9D9', fontFamily: DesignFonts.bold, fontSize: 13 },
  hint: { color: '#ADADB2', fontSize: 12, lineHeight: 18 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 6 },
  button: { flex: 1 },
});
