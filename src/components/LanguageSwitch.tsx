import type { Language } from '../utils/geo';

const LANGUAGES: { code: Language; label: string }[] = [
  { code: 'ky', label: 'КЫР' },
  { code: 'ru', label: 'РУС' },
  { code: 'en', label: 'ENG' }
];

export function LanguageSwitch({ lang, onChange }: { lang: Language; onChange: (lang: Language) => void }) {
  return (
    <div
      role="group"
      aria-label="Language"
      className="inline-flex rounded-lg bg-white/[0.05] ring-1 ring-inset ring-white/[0.07] p-0.5 text-xs font-semibold"
    >
      {LANGUAGES.map(({ code, label }) => (
        <button
          key={code}
          type="button"
          onClick={() => onChange(code)}
          aria-pressed={lang === code}
          className={`btn-tactile min-h-9 px-2 max-[359px]:px-1.5 rounded-md cursor-pointer ${
            lang === code ? 'bg-white/[0.14] text-white shadow-xs' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
