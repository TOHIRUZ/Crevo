import { useState } from 'react';
import {
  Image,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  HOMEWORK_LIMITS,
  type HomeworkSubmissionView,
  type LessonView,
  type QuizAttemptResult,
  type QuizView,
} from '@crevo/shared';
import { api, errorText } from '../lib/api';
import { WEB_URL } from '../lib/config';
import { t } from '../lib/i18n';
import { useColors } from '../lib/theme';
import { Button, ErrorBox } from './ui';

/** Тест и домашнее задание под уроком. Файлы к заданию прикладываются на сайте. */
export function LessonTasks({
  lesson,
  onCompleted,
}: {
  lesson: LessonView;
  onCompleted: () => void;
}) {
  if (lesson.locked || (!lesson.quiz && !lesson.homework)) return null;
  return (
    <View style={{ gap: 16 }}>
      {lesson.quiz && (
        <Quiz lessonId={lesson.id} quiz={lesson.quiz} onPassed={onCompleted} />
      )}
      {lesson.homework && (
        <Homework
          lessonId={lesson.id}
          prompt={lesson.homework.prompt}
          initial={lesson.homework.submission}
        />
      )}
    </View>
  );
}

function Quiz({
  lessonId,
  quiz,
  onPassed,
}: {
  lessonId: string;
  quiz: QuizView;
  onPassed: () => void;
}) {
  const c = useColors();
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [result, setResult] = useState<QuizAttemptResult | null>(null);
  const [best, setBest] = useState(quiz.best);
  const [open, setOpen] = useState(!quiz.best?.passed);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wrong = new Set(
    result?.results.filter((r) => !r.correct).map((r) => r.questionId) ?? [],
  );

  function pick(qid: string, oid: string, multiple: boolean) {
    if (result) return;
    setAnswers((a) => {
      const cur = a[qid] ?? [];
      return {
        ...a,
        [qid]: multiple
          ? cur.includes(oid)
            ? cur.filter((x) => x !== oid)
            : [...cur, oid]
          : [oid],
      };
    });
  }

  async function submit() {
    setSending(true);
    setError(null);
    try {
      const r = await api<QuizAttemptResult>(
        `/lessons/${lessonId}/quiz/attempts`,
        { method: 'POST', body: { answers } },
      );
      setResult(r);
      setBest(r.best);
      if (r.passed) onPassed();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSending(false);
    }
  }

  const shown = result ?? (best && !open ? best : null);
  return (
    <View style={[styles.card, { borderColor: c.line }]}>
      <Text style={[styles.badge, { color: c.brand }]}>{t('Тест')}</Text>
      <Text style={[styles.h2, { color: c.text }]}>{t('Проверьте себя')}</Text>
      <Text style={{ color: c.muted, fontSize: 13 }}>
        {t('Проходной балл {0}%', quiz.passPercent)}
      </Text>
      {shown && (
        <View
          style={[
            styles.result,
            { backgroundColor: shown.passed ? '#16a34a22' : '#f59e0b26' },
          ]}
        >
          <Text style={[styles.score, { color: c.text }]}>
            {shown.scorePercent}%
          </Text>
          <Text style={{ color: c.text, fontWeight: '700', flex: 1 }}>
            {shown.passed
              ? t('Тест сдан')
              : result
                ? t('Не хватило до проходного балла')
                : t('Тест пока не сдан')}
          </Text>
        </View>
      )}
      {shown && (
        <Button
          title={t('Пройти ещё раз')}
          variant="secondary"
          onPress={() => {
            setResult(null);
            setAnswers({});
            setOpen(true);
          }}
        />
      )}
      {(open || result) &&
        quiz.questions.map((q, i) => (
          <View
            key={q.id}
            style={[
              styles.question,
              { backgroundColor: c.surfaceAlt },
              result && {
                borderWidth: 1.5,
                borderColor: wrong.has(q.id) ? '#dc2626' : '#16a34a',
              },
            ]}
          >
            <Text style={{ color: c.text, fontWeight: '700', fontSize: 15 }}>
              {i + 1}. {q.text}
            </Text>
            <Text style={{ color: c.muted, fontSize: 12 }}>
              {q.multiple
                ? t('Несколько верных ответов')
                : t('Один верный ответ')}
            </Text>
            {q.options.map((o) => {
              const on = (answers[q.id] ?? []).includes(o.id);
              return (
                <Pressable
                  key={o.id}
                  accessibilityRole={q.multiple ? 'checkbox' : 'radio'}
                  accessibilityState={{ checked: on }}
                  onPress={() => pick(q.id, o.id, q.multiple)}
                  style={[
                    styles.option,
                    {
                      backgroundColor: c.surface,
                      borderColor: on ? c.brand : c.line,
                    },
                  ]}
                >
                  <Text style={{ color: on ? c.brand : c.muted, fontSize: 16 }}>
                    {q.multiple ? (on ? '☑' : '☐') : on ? '◉' : '○'}
                  </Text>
                  <Text style={{ color: c.text, flex: 1, fontSize: 15 }}>
                    {o.text}
                  </Text>
                </Pressable>
              );
            })}
            {result && (
              <Text
                style={{
                  color: wrong.has(q.id) ? '#dc2626' : '#16a34a',
                  fontWeight: '700',
                }}
              >
                {wrong.has(q.id) ? t('✗ Неверно') : t('✓ Верно')}
              </Text>
            )}
          </View>
        ))}
      {open && !result && (
        <Button
          title={t('Проверить ответы')}
          loading={sending}
          onPress={() => void submit()}
        />
      )}
      {error && <ErrorBox text={error} />}
    </View>
  );
}

const STATUS: Record<HomeworkSubmissionView['status'], string> = {
  submitted: 'На проверке',
  accepted: 'Принято',
  returned: 'На доработку',
};

function Homework({
  lessonId,
  prompt,
  initial,
}: {
  lessonId: string;
  prompt: string;
  initial: HomeworkSubmissionView | null;
}) {
  const c = useColors();
  const [sub, setSub] = useState(initial);
  const [editing, setEditing] = useState(!initial);
  const [text, setText] = useState(initial?.text ?? '');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setSending(true);
    setError(null);
    try {
      // Файлы, приложенные на сайте, сохраняем.
      const saved = await api<HomeworkSubmissionView>(
        `/lessons/${lessonId}/homework`,
        {
          method: 'PUT',
          body: { text, fileIds: sub?.files.map((f) => f.id) ?? [] },
        },
      );
      setSub(saved);
      setEditing(false);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSending(false);
    }
  }

  return (
    <View style={[styles.card, { borderColor: c.line }]}>
      <View style={styles.headRow}>
        <Text style={[styles.badge, { color: c.brand }]}>
          {t('Домашнее задание')}
        </Text>
        {sub && (
          <Text style={{ color: c.muted, fontWeight: '700', fontSize: 12 }}>
            {t(STATUS[sub.status])}
          </Text>
        )}
      </View>
      <Text style={{ color: c.text, fontSize: 15, lineHeight: 22 }} selectable>
        {prompt}
      </Text>
      {sub?.feedback ? (
        <View
          style={[
            styles.feedback,
            { backgroundColor: c.surfaceAlt, borderColor: c.brand },
          ]}
        >
          <Text style={{ color: c.muted, fontSize: 12, fontWeight: '700' }}>
            {t('Комментарий автора')}
          </Text>
          <Text style={{ color: c.text, fontSize: 15 }}>{sub.feedback}</Text>
        </View>
      ) : null}
      {sub && !editing ? (
        <>
          <Text style={{ color: c.muted, fontSize: 12 }}>{t('Ваш ответ')}</Text>
          {sub.text ? (
            <Text style={{ color: c.text, fontSize: 15 }}>{sub.text}</Text>
          ) : null}
          <View style={styles.thumbs}>
            {sub.files.map((f) =>
              f.url && f.contentType.startsWith('image/') ? (
                <Image
                  key={f.id}
                  source={{ uri: f.url }}
                  style={styles.thumb}
                />
              ) : (
                <Text key={f.id} style={{ color: c.muted }}>
                  📄 {f.fileName}
                </Text>
              ),
            )}
          </View>
          {sub.status !== 'accepted' && (
            <Button
              title={
                sub.status === 'returned'
                  ? t('Исправить и сдать снова')
                  : t('Изменить ответ')
              }
              variant="secondary"
              onPress={() => setEditing(true)}
            />
          )}
        </>
      ) : (
        <>
          <TextInput
            multiline
            value={text}
            onChangeText={setText}
            maxLength={HOMEWORK_LIMITS.text}
            placeholder={t('Ваш ответ')}
            placeholderTextColor={c.muted}
            style={[
              styles.input,
              {
                color: c.text,
                backgroundColor: c.surfaceAlt,
                borderColor: c.line,
              },
            ]}
          />
          <Button
            title={t('Сдать на проверку')}
            loading={sending}
            onPress={() => {
              if (!text.trim() && !sub?.files.length) {
                setError(t('Напишите ответ или приложите файл'));
                return;
              }
              void submit();
            }}
          />
          <Pressable
            onPress={() =>
              void Linking.openURL(`${WEB_URL}/lesson/${lessonId}`)
            }
          >
            <Text style={{ color: c.muted, fontSize: 13 }}>
              {t('Фото и PDF к заданию можно приложить на сайте crevo.uz')}
            </Text>
          </Pressable>
        </>
      )}
      {error && <ErrorBox text={error} />}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 12 },
  headRow: { flexDirection: 'row', justifyContent: 'space-between' },
  badge: { fontSize: 12, fontWeight: '800', textTransform: 'uppercase' },
  h2: { fontSize: 18, fontWeight: '800' },
  result: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 12,
  },
  score: { fontSize: 26, fontWeight: '800' },
  question: { borderRadius: 14, padding: 12, gap: 8 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  feedback: { borderLeftWidth: 3, borderRadius: 10, padding: 12, gap: 4 },
  thumbs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  thumb: { width: 96, height: 96, borderRadius: 10 },
  input: {
    minHeight: 110,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    fontSize: 15,
    textAlignVertical: 'top',
  },
});
