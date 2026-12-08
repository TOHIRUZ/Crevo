/**
 * Структурированные данные schema.org для поисковиков (<script type="application/ld+json">).
 * < экранируем, чтобы текст из данных не мог закрыть тег script.
 */
export function JsonLd({ data }: { data: object }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(data).replace(/</g, '\\u003c'),
      }}
    />
  );
}
