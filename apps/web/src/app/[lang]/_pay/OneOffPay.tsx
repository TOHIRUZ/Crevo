'use client';

import { type ReactNode, useCallback, useState } from 'react';
import { errorText, formatSum, type PaymentResult } from '../../../lib/api';
import { useT } from '../../../lib/i18n';
import s from '../_auth/form.module.css';
import { CardPicker, TestModeNote } from './CardPicker';
import { payAndWait } from './pay';

/**
 * Разовая оплата картой на сайте (донат, покупка поста): выбор карты и кнопка «Оплатить».
 * Шапку и экран «готово» задаёт страница.
 */
export function OneOffPay({
  url,
  body,
  amountTiyin,
  disabled,
  children,
  onDone,
}: {
  url: string;
  body: object;
  amountTiyin: number | null;
  disabled?: boolean;
  /** Что-то между картой и кнопкой (например, сообщение автору). */
  children?: ReactNode;
  onDone: (res: PaymentResult) => void;
}) {
  const t = useT();
  const [cardId, setCardId] = useState<string | null>(null);
  const [isTest, setIsTest] = useState(false);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onCard = useCallback((id: string | null, info: { isTest: boolean }) => {
    setCardId(id);
    setIsTest(info.isTest);
  }, []);

  async function pay() {
    if (!cardId || !amountTiyin) return;
    setError(null);
    setPaying(true);
    try {
      const res = await payAndWait(url, { ...body, paymentMethodId: cardId });
      if (!res) {
        setError(
          t(
            'Платёжная система ещё обрабатывает оплату. Итог появится в кабинете через несколько минут.',
          ),
        );
        return;
      }
      onDone(res);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setPaying(false);
    }
  }

  return (
    <>
      {isTest && <TestModeNote />}
      <CardPicker onChange={onCard} />
      {cardId && (
        <div className={s.form}>
          {children}
          <span className={s.hint}>
            {t('Разовый платёж: больше ничего списываться не будет.')}
          </span>
          {error && <div className={s.error}>{error}</div>}
          <button
            className={s.submit}
            disabled={paying || disabled || !amountTiyin}
            onClick={pay}
          >
            {paying
              ? t('Оплачиваем…')
              : amountTiyin
                ? t('Оплатить {0}', formatSum(amountTiyin))
                : t('Укажите сумму')}
          </button>
        </div>
      )}
    </>
  );
}
