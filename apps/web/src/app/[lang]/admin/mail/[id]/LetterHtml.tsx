'use client';

import { useMemo, useRef, useState } from 'react';
import { useT } from '../../../../../lib/i18n';
import a from '../../_ui/admin.module.css';
import m from '../mail.module.css';

/**
 * HTML чужого письма. Скрипты и формы в нём не работают (sandbox без allow-scripts и allow-forms),
 * а картинки с чужих серверов по умолчанию не грузятся: по ним отправитель узнал бы, что письмо открыли.
 * allow-same-origin нужен только чтобы измерить высоту: без скриптов он письму ничего не даёт.
 */
export function LetterHtml({ html }: { html: string }) {
  const t = useT();
  const ref = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(120);
  const [images, setImages] = useState(false);
  const hasRemote = useMemo(
    () => /(?:src|background)\s*=\s*["']?\s*(?:https?:)?\/\/|url\(\s*["']?\s*(?:https?:)?\/\//i.test(html),
    [html],
  );
  const doc = useMemo(() => {
    const img = images ? 'data: https: http:' : 'data:';
    return (
      `<!doctype html><meta charset="utf-8">` +
      `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${img}; style-src 'unsafe-inline'">` +
      `<meta name="referrer" content="no-referrer"><base target="_blank">` +
      `<style>body{margin:12px;font:15px/1.5 Arial,sans-serif;color:#14121a;background:#fff;overflow-wrap:anywhere}img{max-width:100%;height:auto}</style>` +
      html
    );
  }, [html, images]);

  function fit() {
    const root = ref.current?.contentDocument?.documentElement;
    if (root) setHeight(Math.min(root.scrollHeight + 4, 6000));
  }

  return (
    <>
      {hasRemote && !images && (
        <p style={{ marginBottom: 10 }}>
          <button type="button" className={a.btnGhost} onClick={() => setImages(true)}>
            {t('Показать картинки')}
          </button>
        </p>
      )}
      <iframe
        ref={ref}
        className={m.frame}
        title={t('Текст письма')}
        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        srcDoc={doc}
        style={{ height }}
        onLoad={fit}
      />
    </>
  );
}
