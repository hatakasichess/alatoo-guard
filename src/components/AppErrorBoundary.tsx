import { Component, type ReactNode } from 'react';
import { reportError } from '../services/errorReporting';

const TEXT = {
  ky: { title: 'Тиркемеде ката кетти', body: 'Кайра жүктөп көрүңүз. Шашылыш учурда дароо 112ге чалыңыз.', reload: 'Кайра жүктөө', call: '112ге чалуу' },
  ru: { title: 'В приложении произошла ошибка', body: 'Попробуйте перезагрузить. В экстренной ситуации сразу звоните 112.', reload: 'Перезагрузить', call: 'Позвонить 112' },
  en: { title: 'Something went wrong', body: 'Try reloading. In an emergency call 112 right away.', reload: 'Reload', call: 'Call 112' }
} as const;

/**
 * Last line of defence: if a screen crashes, show a way to reload and to call 112 instead of a
 * blank page, and report the error.
 */
export class AppErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    reportError('react', error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const saved = localStorage.getItem('alatoo_guard_lang');
    const t = TEXT[saved === 'ky' || saved === 'en' ? saved : 'ru'];
    return (
      <div role="alert" className="min-h-dvh flex items-center justify-center bg-canvas p-6 text-center text-slate-200">
        <div className="max-w-sm space-y-4">
          <h1 className="text-lg font-bold text-white">{t.title}</h1>
          <p className="text-sm text-slate-400">{t.body}</p>
          <div className="grid gap-2.5">
            <a
              href="tel:112"
              className="on-dark min-h-12 rounded-xl bg-[#FF3B30] text-white font-bold flex items-center justify-center"
            >
              {t.call}
            </a>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-12 rounded-xl bg-white/10 text-white font-semibold cursor-pointer"
            >
              {t.reload}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
