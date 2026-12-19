import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Focusable } from '../components/Focusable';

/**
 * Фото на весь экран. «Назад» на пульте закрывает. slides: слайд-шоу — кадры сменяются
 * сами каждые slideSec секунд, кнопка «ОК» ставит на паузу.
 */
export function PhotoScreen({
  url,
  slides,
  slideSec = 5,
}: {
  url: string;
  slides?: string[];
  slideSec?: number;
}) {
  const list = slides?.length ? slides : [url];
  const [i, setI] = useState(Math.max(0, list.indexOf(url)));
  const [playing, setPlaying] = useState(list.length > 1);

  useEffect(() => {
    if (!playing) return;
    const id = setTimeout(
      () => setI((x) => (x + 1) % list.length),
      slideSec * 1000,
    );
    return () => clearTimeout(id);
  }, [playing, i, list.length, slideSec]);

  return (
    <View style={styles.wrap}>
      <Image
        source={list[i]}
        style={StyleSheet.absoluteFill}
        contentFit="contain"
        transition={700}
      />
      {list.length > 1 && (
        <Text style={styles.counter}>
          {playing ? '▶' : '❚❚'} {i + 1} / {list.length}
        </Text>
      )}
      {/* Невидимая точка фокуса: без неё пульт на Android TV «проваливается» на экран под фото. */}
      <Focusable
        autoFocus
        style={styles.focusSink}
        scale={1}
        onPress={list.length > 1 ? () => setPlaying((p) => !p) : undefined}
      >
        <View />
      </Focusable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: '#000' },
  focusSink: { position: 'absolute', width: 1, height: 1, opacity: 0 },
  counter: {
    position: 'absolute',
    right: 40,
    bottom: 30,
    color: '#fff',
    fontSize: 20,
    fontWeight: '700',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 99,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
});
