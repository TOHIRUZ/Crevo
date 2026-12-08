import { t } from '../lib/i18n';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Фото на весь экран. Закрыть: крестик или нажатие на фото. */
export default function PhotoScreen() {
  const { url } = useLocalSearchParams<{ url: string }>();
  const insets = useSafeAreaInsets();
  const close = () =>
    router.canGoBack() ? router.back() : router.replace('/');
  return (
    <View style={styles.wrap}>
      <Pressable style={StyleSheet.absoluteFill} onPress={close}>
        <Image
          source={url}
          style={StyleSheet.absoluteFill}
          contentFit="contain"
        />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('Закрыть')}
        onPress={close}
        style={[styles.close, { top: insets.top + 8 }]}
      >
        <Text style={{ color: '#fff', fontSize: 20 }}>✕</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: '#000' },
  close: {
    position: 'absolute',
    right: 16,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
