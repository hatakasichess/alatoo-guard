import type { Language } from '../utils/geo';

const LANGUAGES: { code: Language; label: string }[] = [
  { code: 'ky', label: 'КЫР' },
  { code: 'ru', label: 'РУС' },
  { code: 'en', label: 'ENG' }
];

export function LanguageSwitch({ lang, onChange }: { lang: Language; onChange: (lang: Language) => void }) {
  return (
    // Sizes in px: with a very large system font the header must not take over the screen.
    <div
      role="group"
      aria-label="Language"
      className="inline-flex max-w-full flex-wrap rounded-lg bg-white/[0.05] ring-1 ring-inset ring-white/[0.07] p-[2px] text-[length:min(0.75rem,15px)] font-semibold"
    >
      {LANGUAGES.map(({ code, label }) => (
        <button
          key={code}
          type="button"
          onClick={() => onChange(code)}
          aria-pressed={lang === code}
          className={`btn-tactile min-h-[36px] px-[8px] max-[359px]:px-[6px] rounded-md cursor-pointer ${
            lang === code ? 'bg-white/[0.14] text-white shadow-xs' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
