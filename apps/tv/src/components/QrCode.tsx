import qrcode from 'qrcode-generator';
import { useMemo } from 'react';
import { View } from 'react-native';

/**
 * QR-код из обычных View: без react-native-svg и нативных модулей, одинаково на Android TV и в браузере ТВ.
 * Наведя камеру телефона, зритель попадает на crevo.uz/tv с уже подставленным кодом.
 */
export function QrCode({
  value,
  size = 200,
}: {
  value: string;
  size?: number;
}) {
  const rows = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(value);
    qr.make();
    const n = qr.getModuleCount();
    return Array.from({ length: n }, (_, r) =>
      Array.from({ length: n }, (_, col) => qr.isDark(r, col)),
    );
  }, [value]);
  const quiet = 2;
  const cell = Math.floor(size / (rows.length + quiet * 2));
  return (
    <View
      style={{
        backgroundColor: '#fff',
        padding: cell * quiet,
        borderRadius: 12,
        alignSelf: 'flex-start',
      }}
    >
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: 'row' }}>
          {row.map((dark, col) => (
            <View
              key={col}
              style={{
                width: cell,
                height: cell,
                backgroundColor: dark ? '#000' : '#fff',
              }}
            />
          ))}
        </View>
      ))}
    </View>
  );
}
