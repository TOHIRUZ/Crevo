import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { IS_WEB } from '../lib/config';
import { useIsActive } from '../lib/nav';
import { c } from '../lib/theme';

/**
 * Всё, что можно выбрать пультом. В фокусе: белая рамка и лёгкое увеличение, чтобы с дивана было видно,
 * где сейчас курсор. На Android TV фокусом управляет система (react-native-tvos), в браузере ТВ: lib/spatial.ts.
 */
export function Focusable({
  onPress,
  onFocus,
  autoFocus,
  style,
  focusedStyle,
  children,
  label,
  radius = 14,
  scale = 1.04,
}: {
  onPress?: () => void;
  onFocus?: () => void;
  /** Получить фокус при открытии экрана. */
  autoFocus?: boolean;
  style?: StyleProp<ViewStyle>;
  focusedStyle?: StyleProp<ViewStyle>;
  children: ReactNode | ((focused: boolean) => ReactNode);
  label?: string;
  radius?: number;
  scale?: number;
}) {
  const [focused, setFocused] = useState(false);
  const ref = useRef<{ focus?: () => void } | null>(null);

  // Экран снова наверху (вернулись «Назад»): фокус опять на главную кнопку экрана.
  const active = useIsActive();
  const preferFocus = Boolean(autoFocus) && active;

  useEffect(() => {
    if (!IS_WEB || !preferFocus) return;
    // В браузере hasTVPreferredFocus не работает: ставим фокус сами, когда элемент появился.
    const t = setTimeout(() => ref.current?.focus?.(), 50);
    return () => clearTimeout(t);
  }, [preferFocus]);

  return (
    <Pressable
      ref={ref as never}
      accessibilityRole="button"
      accessibilityLabel={label}
      focusable
      hasTVPreferredFocus={preferFocus}
      onPress={onPress}
      onFocus={() => {
        setFocused(true);
        onFocus?.();
      }}
      onBlur={() => setFocused(false)}
      style={[
        { borderRadius: radius },
        style,
        focused && [
          styles.focused,
          { borderRadius: radius, transform: [{ scale }] },
          focusedStyle,
        ],
      ]}
    >
      {typeof children === 'function' ? children(focused) : children}
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { borderRadius: radius + 3, margin: -3 },
          focused ? styles.ring : null,
        ]}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  focused: { zIndex: 2 },
  ring: { borderWidth: 3, borderColor: c.focus },
});

/** Кнопка с текстом. */
export function TvButton({
  title,
  onPress,
  autoFocus,
  variant = 'primary',
}: {
  title: string;
  onPress: () => void;
  autoFocus?: boolean;
  variant?: 'primary' | 'secondary';
}) {
  return (
    <Focusable
      onPress={onPress}
      autoFocus={autoFocus}
      radius={12}
      style={[
        buttonStyles.button,
        variant === 'primary'
          ? { backgroundColor: c.brand }
          : { backgroundColor: c.surfaceAlt },
      ]}
    >
      <ButtonText title={title} />
    </Focusable>
  );
}

function ButtonText({ title }: { title: string }) {
  return <Text style={buttonStyles.text}>{title}</Text>;
}

const buttonStyles = StyleSheet.create({
  button: {
    paddingHorizontal: 28,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { color: c.onBrand, fontSize: 18, fontWeight: '600' },
});
