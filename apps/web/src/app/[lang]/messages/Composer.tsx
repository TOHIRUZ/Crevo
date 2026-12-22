'use client';

import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  MAX_MESSAGE_TEASER,
  MAX_MESSAGE_TEXT,
  type SendMessageInput,
} from '@crevo/shared';
import { errorText } from '../../../lib/api';
import { useT } from '../../../lib/i18n';
import { ClipIcon, CloseIcon, LockIcon, SendIcon } from '../_watch/icons';
import s from './messages.module.css';
import { useMessageFiles } from './useMessageFiles';

const MIN_SUM = 1000;
const MAX_SUM = 10_000_000;

/**
 * Поле ввода. У автора (rich) ещё файлы и цена: сообщение с ценой подписчик открывает после
 * оплаты на сайте. Используется в переписке и в рассылке.
 */
export function Composer({
  rich,
  wide,
  sendLabel,
  children,
  onSend,
}: {
  rich: boolean;
  /** Форма рассылки: большое поле и кнопка с текстом, Enter переносит строку. */
  wide?: boolean;
  sendLabel?: string;
  children?: ReactNode;
  onSend: (input: SendMessageInput) => Promise<void>;
}) {
  const t = useT();
  const picker = useRef<HTMLInputElement>(null);
  const files = useMessageFiles();
  const [text, setText] = useState('');
  const [paid, setPaid] = useState(false);
  const [price, setPrice] = useState('');
  const [teaser, setTeaser] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sum = Number(price.replace(/\D/g, ''));
  const priceOk = !paid || (sum >= MIN_SUM && sum <= MAX_SUM);
  const canSend =
    (text.trim().length > 0 || files.ids.length > 0) &&
    files.ready &&
    priceOk &&
    !busy;

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    if (!canSend) return;
    setBusy(true);
    setError(null);
    try {
      await onSend({
        text: text.trim(),
        mediaIds: files.ids,
        priceTiyin: paid ? sum * 100 : null,
        teaser: paid ? teaser.trim() : '',
      });
      setText('');
      setPaid(false);
      setPrice('');
      setTeaser('');
      files.clear();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className={wide ? s.composerWide : s.composer}
      onSubmit={(e) => void submit(e)}
    >
      {error && <p className={s.error}>{error}</p>}
      {files.files.length > 0 && (
        <div className={s.files}>
          {files.files.map((f) => (
            <div key={f.key} className={f.error ? s.fileBad : s.file}>
              {f.preview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={f.preview} alt="" />
              ) : (
                <span className={s.fileKind}>
                  {f.kind === 'video' ? '▶' : f.kind === 'audio' ? '♪' : '▤'}
                </span>
              )}
              <span className={s.fileText}>
                <b>{f.name}</b>
                <small>
                  {f.error ??
                    (f.progress !== undefined
                      ? `${Math.round(f.progress * 100)}%`
                      : f.media?.status === 'processing'
                        ? t('Видео обрабатывается')
                        : t('Готово'))}
                </small>
              </span>
              <button
                type="button"
                onClick={() => files.remove(f)}
                aria-label={t('Убрать файл')}
              >
                <CloseIcon size={16} />
              </button>
            </div>
          ))}
        </div>
      )}
      {paid && (
        <div className={s.paidBox}>
          <label>
            {t('Цена, сум')}
            <input
              inputMode="numeric"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="15 000"
              autoFocus
            />
          </label>
          <label className={s.paidTeaser}>
            {t('Что увидят до оплаты')}
            <input
              value={teaser}
              maxLength={MAX_MESSAGE_TEASER}
              onChange={(e) => setTeaser(e.target.value)}
              placeholder={t('Например: рецепт с пошаговым видео')}
            />
          </label>
          <p>
            {price && !priceOk
              ? t('Цена от 1 000 до 10 000 000 сум.')
              : t(
                  'Текст и файлы откроются после оплаты. Оплаченное сообщение удалить нельзя.',
                )}
          </p>
        </div>
      )}
      {children}
      <div className={s.inputRow}>
        {rich && (
          <>
            <input
              ref={picker}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files) files.add(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              className={s.tool}
              disabled={files.full}
              onClick={() => picker.current?.click()}
              aria-label={t('Прикрепить файл')}
              title={t('Прикрепить файл')}
            >
              <ClipIcon size={22} />
            </button>
            <button
              type="button"
              className={paid ? s.toolOn : s.tool}
              aria-pressed={paid}
              onClick={() => setPaid((p) => !p)}
              aria-label={t('Платное сообщение')}
              title={t('Платное сообщение')}
            >
              <LockIcon size={21} />
            </button>
          </>
        )}
        <textarea
          className={s.textarea}
          rows={wide ? 5 : 1}
          value={text}
          maxLength={MAX_MESSAGE_TEXT}
          placeholder={t('Сообщение')}
          aria-label={t('Сообщение')}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // На телефоне Enter переносит строку, отправляет кнопка.
            if (
              !wide &&
              e.key === 'Enter' &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing &&
              window.matchMedia('(hover: hover)').matches
            ) {
              e.preventDefault();
              void submit();
            }
          }}
        />
        <button
          type="submit"
          className={wide ? s.sendWide : s.send}
          disabled={!canSend}
          aria-label={sendLabel ?? t('Отправить')}
        >
          {wide ? busy ? t('Отправляем…') : sendLabel : <SendIcon size={21} />}
        </button>
      </div>
    </form>
  );
}
