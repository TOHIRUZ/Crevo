/**
 * Пульт в браузере телевизора (Samsung Tizen, LG webOS) присылает стрелки как клавиши.
 * На Android TV фокусом управляет система, а в браузере стрелки сами по себе фокус не двигают:
 * ищем ближайший элемент в нужном направлении и переводим фокус на него.
 */
const DIRS: Record<number, 'left' | 'up' | 'right' | 'down'> = {
  37: 'left',
  38: 'up',
  39: 'right',
  40: 'down',
};

function focusables(): HTMLElement[] {
  return Array.from(
    document.querySelectorAll<HTMLElement>('[tabindex="0"], button, input'),
  ).filter((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && !el.hasAttribute('disabled');
  });
}

function center(r: DOMRect) {
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

export function nextInDirection(
  from: DOMRect,
  dir: 'left' | 'up' | 'right' | 'down',
  candidates: { el: HTMLElement; rect: DOMRect }[],
) {
  const a = center(from);
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  for (const { el, rect } of candidates) {
    const b = center(rect);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const main =
      dir === 'left' ? -dx : dir === 'right' ? dx : dir === 'up' ? -dy : dy;
    const cross =
      dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx);
    // Только то, что действительно лежит в нужной стороне.
    if (main <= 1) continue;
    // Сосед в той же строке (колонке) лучше дальнего по диагонали.
    const score = main + cross * 2.5;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }
  return best;
}

export function installSpatialNavigation() {
  const onKey = (e: KeyboardEvent) => {
    const dir = DIRS[e.keyCode];
    if (!dir) return;
    const active = document.activeElement as HTMLElement | null;
    if (active?.tagName === 'INPUT' && (dir === 'left' || dir === 'right'))
      return;
    const all = focusables();
    if (!active || active === document.body || !all.includes(active)) {
      all[0]?.focus();
      e.preventDefault();
      return;
    }
    const next = nextInDirection(
      active.getBoundingClientRect(),
      dir,
      all
        .filter((el) => el !== active)
        .map((el) => ({ el, rect: el.getBoundingClientRect() })),
    );
    if (next) {
      next.focus({ preventScroll: true });
      next.scrollIntoView({
        block: 'nearest',
        inline: 'nearest',
        behavior: 'smooth',
      });
    }
    e.preventDefault();
  };
  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
}
