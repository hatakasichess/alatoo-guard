import { useSyncExternalStore } from 'react';
import { Moon, Smartphone, Sun } from 'lucide-react';
import type { TranslationDict } from '../i18n/translations';
import { currentTheme, setThemeChoice, subscribeTheme, themeChoice, type ThemeChoice } from '../utils/theme';

interface ThemeProps {
  t: TranslationDict['theme'];
}

/** One tap between light and dark, next to the route list where people notice the glare. */
export function ThemeToggle({ t, className }: ThemeProps & { className: string }) {
  const theme = useSyncExternalStore(subscribeTheme, currentTheme);
  const next = theme === 'dark' ? 'light' : 'dark';
  const Icon = next === 'light' ? Sun : Moon;
  return (
    <button type="button" onClick={() => setThemeChoice(next)} aria-label={t[next]} title={t[next]} className={className}>
      <Icon className="w-4 h-4 shrink-0" />
    </button>
  );
}

const CHOICES: { id: ThemeChoice; Icon: typeof Sun }[] = [
  { id: 'light', Icon: Sun },
  { id: 'dark', Icon: Moon },
  { id: 'auto', Icon: Smartphone }
];

export function ThemePicker({ t }: ThemeProps) {
  const choice = useSyncExternalStore(subscribeTheme, themeChoice);
  return (
    <section className="surface-card p-4" aria-labelledby="theme-title">
      <h2 id="theme-title" className="text-sm font-semibold text-white">
        {t.title}
      </h2>
      <p className="mt-0.5 text-sm leading-relaxed text-slate-400">{t.hint}</p>
      <div role="group" aria-labelledby="theme-title" className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(min(100%,5.75rem),1fr))] gap-2">
        {CHOICES.map(({ id, Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={choice === id}
            onClick={() => setThemeChoice(id)}
            className={`btn-tactile flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl px-1 text-center text-xs font-medium ring-1 ring-inset cursor-pointer ${
              choice === id
                ? 'bg-sky-500/20 ring-sky-400/50 text-sky-200'
                : 'hover-surface bg-inset ring-white/[0.09] text-slate-300'
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t[id]}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
