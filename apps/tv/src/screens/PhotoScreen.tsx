import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import { Focusable } from '../components/Focusable';

/** Фото на весь экран. «Назад» на пульте закрывает. */
export function PhotoScreen({ url }: { url: string }) {
  return (
    <View style={styles.wrap}>
      <Image
        source={url}
        style={StyleSheet.absoluteFill}
        contentFit="contain"
      />
      {/* Невидимая точка фокуса: без неё пульт на Android TV «проваливается» на экран под фото. */}
      <Focusable autoFocus style={styles.focusSink} scale={1}>
        <View />
      </Focusable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: '#000' },
  focusSink: { position: 'absolute', width: 1, height: 1, opacity: 0 },
});
