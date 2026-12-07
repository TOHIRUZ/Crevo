import { Image } from 'expo-image';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { c } from '../lib/theme';

export function Loading() {
  return (
    <View style={styles.center}>
      <ActivityIndicator size="large" color={c.brand} />
    </View>
  );
}

export function Message({
  title,
  text,
  children,
}: {
  title: string;
  text?: string;
  children?: React.ReactNode;
}) {
  return (
    <View style={styles.center}>
      <Text style={styles.title}>{title}</Text>
      {text ? <Text style={styles.text}>{text}</Text> : null}
      {children}
    </View>
  );
}

/** Фото автора или первая буква имени на фирменном фоне. */
export function Avatar({
  name,
  url,
  size = 48,
}: {
  name: string;
  url: string | null;
  size?: number;
}) {
  if (url) {
    return (
      <Image
        source={url}
        style={{ width: size, height: size, borderRadius: size / 2 }}
        contentFit="cover"
      />
    );
  }
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: c.brand,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text
        style={{ color: c.onBrand, fontSize: size * 0.42, fontWeight: '700' }}
      >
        {name.trim().charAt(0).toUpperCase() || '?'}
      </Text>
    </View>
  );
}

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View
        style={{
          width: size * 1.3,
          height: size * 1.3,
          borderRadius: size * 0.35,
          backgroundColor: c.brand,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text
          style={{ color: '#fff', fontWeight: '800', fontSize: size * 0.8 }}
        >
          C
        </Text>
      </View>
      <Text style={{ color: c.text, fontWeight: '800', fontSize: size }}>
        Crevo
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 40,
    gap: 12,
  },
  title: {
    color: c.text,
    fontSize: 26,
    fontWeight: '700',
    textAlign: 'center',
  },
  text: {
    color: c.muted,
    fontSize: 18,
    textAlign: 'center',
    maxWidth: 620,
    lineHeight: 26,
  },
});
