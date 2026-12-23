'use client';

import type { StudioMode } from '@crevo/shared';
import { useT } from '../../../lib/i18n';
import { modeLabels } from './mode';
import s from './studio.module.css';

type Props = {
  value: StudioMode | null;
  onChange: (mode: StudioMode) => void;
  /** Карточки друг под другом: для узкой формы. */
  stacked?: boolean;
};

/** Выбор «что вы публикуете»: контент, курсы или всё вместе. */
export function ModeChoice({ value, onChange, stacked }: Props) {
  const t = useT();
  return (
    <div
      className={stacked ? s.choicesStack : s.choices}
      role="radiogroup"
      aria-label={t('Что вы публикуете')}
    >
      {(Object.keys(modeLabels) as StudioMode[]).map((mode) => (
        <label key={mode} className={value === mode ? s.choiceOn : s.choice}>
          <input
            type="radio"
            name="studioMode"
            value={mode}
            checked={value === mode}
            onChange={() => onChange(mode)}
          />
          <strong>{t(modeLabels[mode].title)}</strong>
          <span>{t(modeLabels[mode].hint)}</span>
        </label>
      ))}
    </div>
  );
}
