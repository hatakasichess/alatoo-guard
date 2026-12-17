import { useState } from 'react';
import { CheckCircle2, Clock, RefreshCw, XCircle } from 'lucide-react';
import type { Language } from '../../utils/geo';
import type { MountainRoute } from '../../data/routes';
import { refreshSubmissions, useMySubmissions, type MySubmission } from '../../services/mySubmissions';
import { MY_SUBMISSIONS_TEXT, type MySubmissionsText } from './mySubmissionsText';

/** What became of a submission, from the server's status and what this version of the app holds. */
export function describeSubmission(s: MySubmission, routes: MountainRoute[], tx: MySubmissionsText): { text: string; tone: 'wait' | 'ok' | 'no' } {
  if (s.status === 'pending') return { text: tx.pending, tone: 'wait' };
  if (s.status === 'rejected') return { text: tx.rejected, tone: 'no' };
  if (s.kind === 'proposal') {
    const live = routes.some((r) => r.id === `guide-${s.id.slice(0, 8)}`);
    return live ? { text: tx.proposalLive, tone: 'ok' } : { text: tx.proposalWaiting, tone: 'wait' };
  }
  if (!s.hasTrack) return { text: tx.checkPublished, tone: 'ok' };
  const route = routes.find((r) => r.id === s.routeId);
  return route?.guideTrack?.checkId === s.id ? { text: tx.checkTrackLive, tone: 'ok' } : { text: tx.checkTrackWaiting, tone: 'ok' };
}

export function MySubmissions({ lang, routes }: { lang: Language; routes: MountainRoute[] }) {
  const items = useMySubmissions();
  const [busy, setBusy] = useState(false);
  if (items.length === 0) return null;
  const tx = MY_SUBMISSIONS_TEXT[lang];
  const locale = lang === 'en' ? 'en-GB' : lang === 'ky' ? 'ky-KG' : 'ru-RU';
  const anyPending = items.some((s) => s.status === 'pending');

  return (
    <section className="surface-card p-4 space-y-3" aria-labelledby="my-submissions-title">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="my-submissions-title" className="text-sm font-semibold text-white">
            {tx.title}
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">{tx.intro}</p>
        </div>
        {anyPending && (
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await refreshSubmissions(true);
              setBusy(false);
            }}
            className="btn-tactile shrink-0 min-h-11 px-3 rounded-xl bg-white/[0.05] ring-1 ring-inset ring-white/[0.09] text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" />
            {tx.refresh}
          </button>
        )}
      </div>
      <ul className="space-y-2">
        {items.map((s) => {
          const { text, tone } = describeSubmission(s, routes, tx);
          const Icon = tone === 'ok' ? CheckCircle2 : tone === 'no' ? XCircle : Clock;
          const color = tone === 'ok' ? 'text-emerald-300' : tone === 'no' ? 'text-slate-400' : 'text-amber-300';
          return (
            <li key={s.id} className="surface-inset p-3 text-xs">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-semibold text-slate-100 min-w-0 truncate">{s.name[lang] || s.name.ru}</span>
                <span className="text-slate-500 shrink-0">{s.kind === 'check' ? tx.kindCheck : tx.kindProposal}</span>
              </div>
              <div className={`mt-1.5 flex items-start gap-1.5 ${color}`}>
                <Icon className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
                <span>{text}</span>
              </div>
              <div className="mt-1 text-slate-500">{tx.sentOn(new Date(s.sentAt).toLocaleDateString(locale))}</div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
