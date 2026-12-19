'use client';

import { QUIZ_LIMITS, type LessonQuiz } from '@crevo/shared';
import { useT } from '../../../../lib/i18n';
import f from '../../_auth/form.module.css';
import s from '../studio.module.css';

const newId = () => Math.random().toString(36).slice(2, 10);

export const emptyQuestion = (): LessonQuiz['questions'][number] => ({
  id: newId(),
  text: '',
  multiple: false,
  options: [
    { id: newId(), text: '', correct: true },
    { id: newId(), text: '', correct: false },
  ],
});

/** Проблема в тесте, из-за которой его нельзя сохранить (null: всё хорошо). */
export function quizProblem(
  quiz: LessonQuiz,
  t: (key: string, ...args: (string | number)[]) => string,
): string | null {
  for (const [i, q] of quiz.questions.entries()) {
    const n = i + 1;
    if (!q.text.trim()) return t('Вопрос {0}: напишите текст вопроса', n);
    if (q.options.some((o) => !o.text.trim()))
      return t('Вопрос {0}: заполните все варианты ответа', n);
    const right = q.options.filter((o) => o.correct).length;
    if (right === 0) return t('Вопрос {0}: отметьте верный ответ', n);
  }
  return null;
}

/** Конструктор теста к уроку: вопросы с одним или несколькими верными ответами. */
export function QuizBuilder({
  quiz,
  onChange,
}: {
  quiz: LessonQuiz;
  onChange: (q: LessonQuiz) => void;
}) {
  const t = useT();
  type Q = LessonQuiz['questions'][number];
  const setQ = (i: number, q: Q) =>
    onChange({
      ...quiz,
      questions: quiz.questions.map((x, j) => (j === i ? q : x)),
    });
  const move = (i: number, d: -1 | 1) => {
    const list = [...quiz.questions];
    const j = i + d;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    onChange({ ...quiz, questions: list });
  };

  return (
    <div className={s.quiz}>
      <label className={f.field} style={{ maxWidth: 260 }}>
        <span className={f.label}>{t('Проходной балл, %')}</span>
        <input
          className={f.input}
          type="number"
          min={1}
          max={100}
          value={quiz.passPercent}
          onChange={(e) =>
            onChange({
              ...quiz,
              passPercent: Math.min(
                100,
                Math.max(1, Math.round(Number(e.target.value) || 1)),
              ),
            })
          }
        />
        <span className={f.hint}>
          {t(
            'Урок засчитывается, когда ученик наберёт столько верных ответов.',
          )}
        </span>
      </label>

      {quiz.questions.map((q, i) => (
        <div key={q.id} className={s.qCard}>
          <div className={s.qHead}>
            <strong>{t('Вопрос {0}', i + 1)}</strong>
            <div className={s.qTools}>
              <button
                type="button"
                className={s.iconBtn}
                disabled={i === 0}
                onClick={() => move(i, -1)}
                aria-label={t('Выше')}
              >
                ↑
              </button>
              <button
                type="button"
                className={s.iconBtn}
                disabled={i === quiz.questions.length - 1}
                onClick={() => move(i, 1)}
                aria-label={t('Ниже')}
              >
                ↓
              </button>
              <button
                type="button"
                className={s.iconBtn}
                disabled={quiz.questions.length === 1}
                onClick={() =>
                  onChange({
                    ...quiz,
                    questions: quiz.questions.filter((_, j) => j !== i),
                  })
                }
                aria-label={t('Удалить вопрос')}
              >
                ✕
              </button>
            </div>
          </div>
          <textarea
            className={f.textarea}
            style={{ minHeight: 64 }}
            placeholder={t('Текст вопроса')}
            value={q.text}
            maxLength={2000}
            onChange={(e) => setQ(i, { ...q, text: e.target.value })}
          />
          <label className={f.check}>
            <input
              type="checkbox"
              checked={q.multiple}
              onChange={(e) => {
                const multiple = e.target.checked;
                // В вопросе с одним ответом оставляем только первый отмеченный.
                let seen = false;
                const options = multiple
                  ? q.options
                  : q.options.map((o) => {
                      const keep = o.correct && !seen;
                      if (o.correct) seen = true;
                      return { ...o, correct: keep };
                    });
                setQ(i, { ...q, multiple, options });
              }}
            />
            {t('Несколько верных ответов')}
          </label>
          <div className={s.qOptions}>
            {q.options.map((o, k) => (
              <div key={o.id} className={s.qOption}>
                <input
                  type={q.multiple ? 'checkbox' : 'radio'}
                  name={`correct-${q.id}`}
                  checked={o.correct}
                  title={t('Верный ответ')}
                  onChange={(e) =>
                    setQ(i, {
                      ...q,
                      options: q.options.map((x, m) =>
                        m === k
                          ? {
                              ...x,
                              correct: q.multiple ? e.target.checked : true,
                            }
                          : q.multiple
                            ? x
                            : { ...x, correct: false },
                      ),
                    })
                  }
                />
                <input
                  className={f.input}
                  placeholder={t('Вариант {0}', k + 1)}
                  value={o.text}
                  maxLength={500}
                  onChange={(e) =>
                    setQ(i, {
                      ...q,
                      options: q.options.map((x, m) =>
                        m === k ? { ...x, text: e.target.value } : x,
                      ),
                    })
                  }
                />
                <button
                  type="button"
                  className={s.iconBtn}
                  disabled={q.options.length <= 2}
                  onClick={() =>
                    setQ(i, {
                      ...q,
                      options: q.options.filter((_, m) => m !== k),
                    })
                  }
                  aria-label={t('Удалить вариант')}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
          <div className={s.qFoot}>
            {q.options.length < QUIZ_LIMITS.options && (
              <button
                type="button"
                className={s.linkBtn}
                onClick={() =>
                  setQ(i, {
                    ...q,
                    options: [
                      ...q.options,
                      { id: newId(), text: '', correct: false },
                    ],
                  })
                }
              >
                {t('+ Вариант ответа')}
              </button>
            )}
            <span className={f.hint}>
              {t('Слева отметьте верные ответы.')}
            </span>
          </div>
        </div>
      ))}

      {quiz.questions.length < QUIZ_LIMITS.questions && (
        <button
          type="button"
          className={s.ghost}
          onClick={() =>
            onChange({
              ...quiz,
              questions: [...quiz.questions, emptyQuestion()],
            })
          }
        >
          {t('+ Вопрос')}
        </button>
      )}
    </div>
  );
}
