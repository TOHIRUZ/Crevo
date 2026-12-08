import s from './post.module.css';

/** Аватар автора или первая буква имени на фирменном градиенте. */
export function Avatar({
  name,
  url,
  size = 36,
}: {
  name: string;
  url: string | null;
  size?: number;
}) {
  return (
    <span
      className={s.avatar}
      style={{ width: size, height: size, fontSize: size * 0.42 }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url ? (
        <img src={url} alt="" />
      ) : (
        name.trim().charAt(0).toUpperCase() || '?'
      )}
    </span>
  );
}
