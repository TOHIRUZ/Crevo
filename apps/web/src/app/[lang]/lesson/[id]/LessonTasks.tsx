'use client';

import { useRef, useState } from 'react';
import {
  HOMEWORK_LIMITS,
  type HomeworkFileView,
  type HomeworkSubmissionView,
  type HomeworkUploadTicket,
  type LessonView,
  type QuizAttemptResult,
  type QuizView,
} from '@crevo/shared';
import { api, errorText, putFile } from '../../../../lib/api';
import { useT } from '../../../../lib/i18n';
import { timeAgo } from '../../_watch/format';
import s from './tasks.module.css';

/** Тест и домашнее задание под уроком. onCompleted: урок засчитан (тест сдан). */
export function LessonTasks({
  lesson,
  signedIn,
  onCompleted,
}: {
  lesson: LessonView;
  signedIn: boolean;
  onCompleted: () => void;
}) {
  if (lesson.locked || (!lesson.quiz && !lesson.homework)) return null;
  return (
    <div className={s.tasks}>
      {lesson.quiz && (
        <Quiz
          lessonId={lesson.id}
          quiz={lesson.quiz}
          signedIn={signedIn}
          onPassed={onCompleted}
        />
      )}
      {lesson.homework && (
        <Homework
          lessonId={lesson.id}
          prompt={lesson.homework.prompt}
          initial={lesson.homework.submission}
          signedIn={signedIn}
        />
      )}
    </div>
  );
}

// ---------- Тест ----------

function Quiz({
  lessonId,
  quiz,
  signedIn,
  onPassed,
}: {
  lessonId: string;
  quiz: QuizView;
  signedIn: boolean;
  onPassed: () => void;
}) {
  const t = useT();
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [result, setResult] = useState<QuizAttemptResult | null>(null);
  const [best, setBest] = useState(quiz.best);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Пока ученик не начал новую попытку после сданного теста, показываем итог.
  const [open, setOpen] = useState(!quiz.best?.passed);
  const top = useRef<HTMLElement>(null);

  const answered = quiz.questions.filter(
    (q) => (answers[q.id] ?? []).length > 0,
  ).length;
  const wrong = new Set(
    result?.results.filter((r) => !r.correct).map((r) => r.questionId) ?? [],
  );

  function pick(qid: string, oid: string, multiple: boolean) {
    if (result) return;
    setAnswers((a) => {
      const cur = a[qid] ?? [];
      const next = multiple
        ? cur.includes(oid)
          ? cur.filter((x) => x !== oid)
          : [...cur, oid]
        : [oid];
      return { ...a, [qid]: next };
    });
  }

  async function submit() {
    setSending(true);
    setError(null);
    try {
      const r = await api<QuizAttemptResult>(
        `/lessons/${lessonId}/quiz/attempts`,
        { method: 'POST', body: { answers }, auth: true },
      );
      setResult(r);
      setBest(r.best);
      if (r.passed) onPassed();
      top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSending(false);
    }
  }

  function retry() {
    setResult(null);
    setAnswers({});
    setOpen(true);
    top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  const count = quiz.questions.length;
  return (
    <section className={s.card} ref={top}>
      <div className={s.head}>
        <span className={s.badge}>{t('Тест')}</span>
        <h2 className={s.h2}>{t('Проверьте себя')}</h2>
        <span className={s.muted}>
          {t(
            '{0} · проходной балл {1}%',
            t(
              count % 10 === 1 && count % 100 !== 11
                ? '{0} вопрос'
                : [2, 3, 4].includes(count % 10) &&
                    ![12, 13, 14].includes(count % 100)
                  ? '{0} вопроса'
                  : '{0} вопросов',
              count,
            ),
            quiz.passPercent,
          )}
        </span>
      </div>

      {result ? (
        <div className={result.passed ? s.resultOk : s.resultBad}>
          <strong className={s.score}>{result.scorePercent}%</strong>
          <div>
            <div className={s.resultTitle}>
              {result.passed
                ? t('Тест сдан, урок засчитан')
                : t('Не хватило до проходного балла')}
            </div>
            <div className={s.muted}>
              {t(
                'Верно {0} из {1}. Вопросы с ошибками отмечены ниже.',
                result.correct,
                result.total,
              )}
            </div>
          </div>
          <button type="button" className={s.btnGhost} onClick={retry}>
            {t('Пройти ещё раз')}
          </button>
        </div>
      ) : best && !open ? (
        <div className={best.passed ? s.resultOk : s.resultBad}>
          <strong className={s.score}>{best.scorePercent}%</strong>
          <div>
            <div className={s.resultTitle}>
              {best.passed ? t('Тест сдан') : t('Тест пока не сдан')}
            </div>
            <div className={s.muted}>
              {t('Лучший результат · {0}', timeAgo(best.at))}
            </div>
          </div>
          <button type="button" className={s.btnGhost} onClick={retry}>
            {t('Пройти ещё раз')}
          </button>
        </div>
      ) : best ? (
        <p className={s.muted}>
          {t('Лучший результат: {0}%', best.scorePercent)}
        </p>
      ) : null}

      {(open || result) && (
        <>
          <ol className={s.questions}>
            {quiz.questions.map((q, i) => {
              const mark = result
                ? wrong.has(q.id)
                  ? s.qWrong
                  : s.qRight
                : '';
              return (
                <li key={q.id} className={`${s.question} ${mark}`}>
                  <div className={s.qText}>
                    <span className={s.qNum}>{i + 1}.</span> {q.text}
                  </div>
                  <div className={s.muted}>
                    {q.multiple
                      ? t('Несколько верных ответов')
                      : t('Один верный ответ')}
                  </div>
                  <div className={s.options}>
                    {q.options.map((o) => {
                      const on = (answers[q.id] ?? []).includes(o.id);
                      return (
                        <label
                          key={o.id}
                          className={`${s.option} ${on ? s.optionOn : ''}`}
                        >
                          <input
                            type={q.multiple ? 'checkbox' : 'radio'}
                            name={`q-${q.id}`}
                            checked={on}
                            disabled={Boolean(result) || !signedIn}
                            onChange={() => pick(q.id, o.id, q.multiple)}
                          />
                          <span>{o.text}</span>
                        </label>
                      );
                    })}
                  </div>
                  {result && (
                    <div className={wrong.has(q.id) ? s.bad : s.ok}>
                      {wrong.has(q.id) ? t('✗ Неверно') : t('✓ Верно')}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
          {!result &&
            (signedIn ? (
              <div className={s.footer}>
                <button
                  type="button"
                  className={s.btn}
                  disabled={sending || answered === 0}
                  onClick={() => void submit()}
                >
                  {sending ? t('Проверяем…') : t('Проверить ответы')}
                </button>
                <span className={s.muted}>
                  {t('Отвечено {0} из {1}', answered, count)}
                </span>
                {error && <span className={s.bad}>{error}</span>}
              </div>
            ) : (
              <p className={s.muted}>{t('Войдите, чтобы пройти тест.')}</p>
            ))}
        </>
      )}
    </section>
  );
}

// ---------- Домашнее задание ----------

type Pending = {
  key: string;
  name: string;
  progress?: number;
  error?: string;
  file?: HomeworkFileView;
};

const STATUS: Record<HomeworkSubmissionView['status'], string> = {
  submitted: 'На проверке',
  accepted: 'Принято',
  returned: 'На доработку',
};

function Homework({
  lessonId,
  prompt,
  initial,
  signedIn,
}: {
  lessonId: string;
  prompt: string;
  initial: HomeworkSubmissionView | null;
  signedIn: boolean;
}) {
  const t = useT();
  const [sub, setSub] = useState(initial);
  const [editing, setEditing] = useState(!initial);
  const [text, setText] = useState(initial?.text ?? '');
  const [files, setFiles] = useState<Pending[]>(
    (initial?.files ?? []).map((f) => ({
      key: f.id,
      name: f.fileName,
      file: f,
    })),
  );
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const patch = (key: string, p: Partial<Pending>) =>
    setFiles((l) => l.map((f) => (f.key === key ? { ...f, ...p } : f)));

  async function add(list: FileList | null) {
    for (const file of Array.from(list ?? [])) {
      const key = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      setFiles((l) => [...l, { key, name: file.name, progress: 0 }]);
      if (
        !(HOMEWORK_LIMITS.contentTypes as readonly string[]).includes(file.type)
      ) {
        patch(key, {
          error: t('Можно фото (JPG, PNG, WebP, HEIC) или PDF'),
          progress: undefined,
        });
        continue;
      }
      if (file.size > HOMEWORK_LIMITS.maxBytes) {
        patch(key, { error: t('Файл больше 20 МБ'), progress: undefined });
        continue;
      }
      try {
        const ticket = await api<HomeworkUploadTicket>('/homework/uploads', {
          method: 'POST',
          body: {
            contentType: file.type,
            sizeBytes: file.size,
            fileName: file.name,
          },
          auth: true,
        });
        await putFile(ticket.upload.url, file, ticket.upload.headers, (f) =>
          patch(key, { progress: f }),
        );
        const done = await api<HomeworkFileView>(
          `/homework/files/${ticket.file.id}/complete`,
          { method: 'POST', auth: true },
        );
        patch(key, { file: done, progress: undefined });
      } catch (err) {
        patch(key, { error: errorText(err), progress: undefined });
      }
    }
  }

  const uploading = files.some((f) => f.progress !== undefined);
  const ready = files.filter((f) => f.file);

  async function submit() {
    setSending(true);
    setError(null);
    try {
      const saved = await api<HomeworkSubmissionView>(
        `/lessons/${lessonId}/homework`,
        {
          method: 'PUT',
          body: { text, fileIds: ready.map((f) => f.file!.id) },
          auth: true,
        },
      );
      setSub(saved);
      setFiles(
        saved.files.map((f) => ({ key: f.id, name: f.fileName, file: f })),
      );
      setEditing(false);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSending(false);
    }
  }

  return (
    <section className={s.card}>
      <div className={s.head}>
        <span className={s.badge}>{t('Домашнее задание')}</span>
        {sub && (
          <span className={`${s.status} ${s[`st_${sub.status}`]}`}>
            {t(STATUS[sub.status])}
          </span>
        )}
      </div>
      <div className={s.prompt}>{prompt}</div>

      {sub?.feedback && (
        <div className={s.feedback}>
          <div className={s.feedbackTitle}>{t('Комментарий автора')}</div>
          <div>{sub.feedback}</div>
        </div>
      )}

      {!signedIn ? (
        <p className={s.muted}>{t('Войдите, чтобы сдать задание.')}</p>
      ) : sub && !editing ? (
        <div className={s.answer}>
          <div className={s.muted}>
            {t('Ваш ответ · отправлен {0}', timeAgo(sub.submittedAt))}
          </div>
          {sub.text && <div className={s.answerText}>{sub.text}</div>}
          <FileList files={sub.files} />
          {sub.status !== 'accepted' && (
            <div className={s.footer}>
              <button
                type="button"
                className={s.btnGhost}
                onClick={() => setEditing(true)}
              >
                {sub.status === 'returned'
                  ? t('Исправить и сдать снова')
                  : t('Изменить ответ')}
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className={s.form}>
          <textarea
            className={s.textarea}
            rows={5}
            maxLength={HOMEWORK_LIMITS.text}
            placeholder={t('Ваш ответ')}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          {files.length > 0 && (
            <ul className={s.files}>
              {files.map((f) => (
                <li key={f.key} className={s.file}>
                  <span className={s.fileName}>{f.name}</span>
                  {f.progress !== undefined && (
                    <span className={s.muted}>
                      {Math.round(f.progress * 100)}%
                    </span>
                  )}
                  {f.error && <span className={s.bad}>{f.error}</span>}
                  <button
                    type="button"
                    className={s.remove}
                    aria-label={t('Убрать')}
                    onClick={() =>
                      setFiles((l) => l.filter((x) => x.key !== f.key))
                    }
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
          <input
            ref={input}
            type="file"
            hidden
            multiple
            accept={HOMEWORK_LIMITS.contentTypes.join(',')}
            onChange={(e) => {
              void add(e.target.files);
              e.target.value = '';
            }}
          />
          <div className={s.footer}>
            <button
              type="button"
              className={s.btn}
              disabled={
                sending || uploading || (!text.trim() && ready.length === 0)
              }
              onClick={() => void submit()}
            >
              {sending ? t('Отправляем…') : t('Сдать на проверку')}
            </button>
            <button
              type="button"
              className={s.btnGhost}
              disabled={files.length >= HOMEWORK_LIMITS.files}
              onClick={() => input.current?.click()}
            >
              {t('Прикрепить файл')}
            </button>
            {sub && (
              <button
                type="button"
                className={s.link}
                onClick={() => {
                  setEditing(false);
                  setText(sub.text);
                  setFiles(
                    sub.files.map((f) => ({
                      key: f.id,
                      name: f.fileName,
                      file: f,
                    })),
                  );
                }}
              >
                {t('Отмена')}
              </button>
            )}
            {error && <span className={s.bad}>{error}</span>}
          </div>
          <span className={s.muted}>
            {t(
              'Фото или PDF, до 20 МБ, не больше {0} файлов',
              HOMEWORK_LIMITS.files,
            )}
          </span>
        </div>
      )}
    </section>
  );
}

/** Файлы работы: фото превью, PDF ссылкой. */
export function FileList({ files }: { files: HomeworkFileView[] }) {
  if (!files.length) return null;
  return (
    <div className={s.thumbs}>
      {files.map((f) =>
        f.url &&
        f.contentType.startsWith('image/') &&
        f.contentType !== 'image/heic' ? (
          <a key={f.id} href={f.url} target="_blank" rel="noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={f.url} alt={f.fileName} className={s.thumb} />
          </a>
        ) : (
          <a
            key={f.id}
            href={f.url ?? undefined}
            target="_blank"
            rel="noreferrer"
            className={s.doc}
          >
            📄 {f.fileName || 'file'}
          </a>
        ),
      )}
    </div>
  );
}
