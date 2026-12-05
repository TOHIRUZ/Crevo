import { Image } from 'expo-image';
import { Text, View } from 'react-native';
import { useColors } from '../lib/theme';

/** Фото автора или первая буква имени на фирменном фоне. */
export function Avatar({
  name,
  url,
  size = 40,
}: {
  name: string;
  url: string | null;
  size?: number;
}) {
  const c = useColors();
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
