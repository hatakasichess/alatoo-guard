import { useState } from 'react';
import { Check, MessageSquare, Share2, ShieldCheck } from 'lucide-react';
import type { TranslationDict } from '../../i18n/translations';
import type { LiveGpsFix } from '../../types/gps';
import { shareText } from '../../utils/fileExport';
import { buildCheckInMessage, buildSmsHref, type Language } from '../../utils/geo';
import { useEmergencyContact } from './useEmergencyContact';

/**
 * "I'm here, all OK": sends the current position to someone without going into SOS mode.
 * SMS goes to the timer's emergency contact when there is one; Share opens Telegram/WhatsApp.
 */
export function CheckInShare({
  fix,
  routeName,
  lang,
  t
}: {
  fix: LiveGpsFix | null;
  routeName: string;
  lang: Language;
  t: TranslationDict['safety'];
}) {
  const contact = useEmergencyContact();
  const [copied, setCopied] = useState(false);
  const message = fix
    ? buildCheckInMessage({
        lat: fix.lat,
        lon: fix.lon,
        altitudeM: fix.altitudeM,
        routeName,
        nowMs: Date.now(),
        lang
      })
    : null;

  const handleShare = async () => {
    if (!message) return;
    const result = await shareText(message, t.checkInTitle);
    if (result === 'copied') {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    }
  };

  const btn =
    'btn-tactile min-h-11 rounded-xl px-3 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer aria-disabled:opacity-50 aria-disabled:cursor-default';

  return (
    <div className="rounded-xl bg-emerald-500/[0.06] ring-1 ring-inset ring-emerald-400/20 p-3 space-y-2.5">
      <div className="flex items-start gap-2 text-xs">
        <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-px" />
        <div>
          <div className="font-semibold text-white">{t.checkInTitle}</div>
          <div className="text-slate-400 mt-0.5">
            {!fix
              ? t.checkInNeedsGps
              : contact
                ? `${t.checkInSmsTo}: ${contact.name ? `${contact.name} · ` : ''}${contact.phone}`
                : t.checkInHint}
          </div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <a
          href={message ? buildSmsHref(message, undefined, undefined, undefined, contact?.phone) : undefined}
          aria-disabled={!message}
          onClick={(e) => {
            if (!message) e.preventDefault();
          }}
          className={`${btn} bg-emerald-500 hover:bg-emerald-400 text-slate-950`}
        >
          <MessageSquare className="w-4 h-4" />
          {t.checkInSms}
        </a>
        <button
          type="button"
          onClick={() => void handleShare()}
          aria-disabled={!message}
          className={`${btn} bg-white/[0.06] ring-1 ring-inset ring-white/[0.1] text-slate-100`}
        >
          {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Share2 className="w-4 h-4" />}
          {copied ? t.checkInCopied : t.checkInShare}
        </button>
      </div>
    </div>
  );
}
