import { formatTvCode, type TvLoginStart } from '@crevo/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { TvButton } from '../components/Focusable';
import { QrCode } from '../components/QrCode';
import { Loading, Logo } from '../components/ui';
import { api, ApiRequestError, errorText, type TvPollResult } from '../lib/api';
import { useAuth } from '../lib/auth';
import { c, SAFE } from '../lib/theme';

/**
 * Вход на ТВ: печатать email и пароль пультом мучительно, поэтому ТВ показывает код,
 * а зритель подтверждает его на сайте с телефона (QR-код) или компьютера.
 */
export function LoginScreen() {
  const { signInWithToken } = useAuth();
  const [ticket, setTicket] = useState<TvLoginStart | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [signingIn, setSigningIn] = useState(false);
  const alive = useRef(true);

  const start = useCallback(async () => {
    setError(null);
    setTicket(null);
    try {
      const t = await api<TvLoginStart>('/auth/tv/start', { body: {} });
      if (alive.current) setTicket(t);
    } catch (err) {
      if (alive.current) setError(err);
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    void start();
    return () => {
      alive.current = false;
    };
  }, [start]);

  // Опрашиваем API, пока зритель не подтвердит код. Код устарел: берём новый.
  useEffect(() => {
    if (!ticket) return;
    let stopped = false;
    const expiresAt = Date.now() + ticket.expiresIn * 1000;
    const tick = async () => {
      if (stopped) return;
      if (Date.now() > expiresAt) return void start();
      try {
        const res = await api<TvPollResult>('/auth/tv/poll', {
          body: { deviceCode: ticket.deviceCode },
        });
        if (stopped) return;
        if (res.status === 'approved') {
          setSigningIn(true);
          await signInWithToken(res.token);
          return;
        }
      } catch (err) {
        if (stopped) return;
        if (
          err instanceof ApiRequestError &&
          (err.status === 410 || err.status === 404)
        )
          return void start();
        // Сеть моргнула: просто пробуем ещё раз на следующем шаге.
      }
      timer = setTimeout(tick, ticket.interval * 1000);
    };
    let timer = setTimeout(tick, ticket.interval * 1000);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [ticket, start, signInWithToken]);

  if (signingIn) return <Loading />;

  const site = ticket?.verifyUrl.replace(/^https?:\/\//, '') ?? '';
  return (
    <View style={styles.wrap}>
      <View style={styles.left}>
        <Logo size={30} />
        <Text style={styles.title}>Вход на телевизоре</Text>
        {error ? (
          <>
            <Text style={styles.text}>{errorText(error)}</Text>
            <View style={{ flexDirection: 'row' }}>
              <TvButton title="Попробовать ещё раз" onPress={start} autoFocus />
            </View>
          </>
        ) : !ticket ? (
          <Text style={styles.text}>Получаем код…</Text>
        ) : (
          <>
            <Step n={1} text="Наведите камеру телефона на QR-код" />
            <Step
              n={2}
              text={`или откройте ${site} на телефоне или компьютере`}
            />
            <Step n={3} text="Войдите в аккаунт Crevo и введите код:" />
            <Text
              style={styles.code}
              accessibilityLabel={`Код ${ticket.userCode.split('').join(' ')}`}
            >
              {formatTvCode(ticket.userCode)}
            </Text>
            <Text style={styles.hint}>
              Код действует {Math.round(ticket.expiresIn / 60)} минут, потом
              появится новый. Аккаунт тот же, что на сайте и в телефоне: все
              ваши подписки сразу будут здесь.
            </Text>
          </>
        )}
      </View>
      <View style={styles.right}>
        {ticket ? <QrCode value={ticket.verifyUrlComplete} size={260} /> : null}
      </View>
    </View>
  );
}

function Step({ n, text }: { n: number; text: string }) {
  return (
    <View style={styles.step}>
      <View style={styles.stepN}>
        <Text style={{ color: '#fff', fontWeight: '700', fontSize: 16 }}>
          {n}
        </Text>
      </View>
      <Text style={styles.stepText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    padding: SAFE,
    gap: 60,
    backgroundColor: c.bg,
  },
  left: { flex: 1, gap: 16, maxWidth: 560 },
  right: { alignItems: 'center', justifyContent: 'center', minWidth: 280 },
  title: { color: c.text, fontSize: 34, fontWeight: '800', marginTop: 12 },
  text: { color: c.muted, fontSize: 18, lineHeight: 26 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  stepN: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: c.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { color: c.text, fontSize: 19, flexShrink: 1 },
  code: {
    color: c.text,
    fontSize: 54,
    fontWeight: '800',
    letterSpacing: 6,
    marginVertical: 6,
    fontVariant: ['tabular-nums'],
  },
  hint: { color: c.muted, fontSize: 15, lineHeight: 22 },
});
