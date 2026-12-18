import { useEffect, useState } from 'react';
import { AlertTriangle, BellRing, Bot, Check, Copy, Mail, RadioTower, Send, UserPlus, WifiOff } from 'lucide-react';
import type { SafetyTimerRecord } from '../../db/database';
import type { TranslationDict } from '../../i18n/translations';
import { getHikerLinkCode, sendTestAlert, type TestAlertResult } from '../../services/cloudSync';
import type { Language } from '../../utils/geo';

export type AlarmReach = 'offline' | 'server_down' | 'telegram' | 'email' | 'nobody';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Who will get the alarm if the hiker is late, as far as the app can tell right now. */
export function alarmReach(
  timer: Pick<SafetyTimerRecord, 'syncedToCloud' | 'telegramLinked' | 'contactPhoneOrTg' | 'serverRefused'>,
  emailAlerts: boolean
): AlarmReach {
  if (!timer.syncedToCloud) return timer.serverRefused ? 'server_down' : 'offline';
  if (timer.telegramLinked) return 'telegram';
  if (emailAlerts && EMAIL_RE.test(timer.contactPhoneOrTg.trim())) return 'email';
  return 'nobody';
}

interface Props {
  timer: SafetyTimerRecord;
  botUsername: string | null;
  botDeepLink: string | null;
  emailAlerts: boolean;
  t: TranslationDict['timer'];
}

/**
 * Replaces the old "connect the bot" link: says plainly whether anyone will receive the alarm,
 * helps send the bot link to the contact, and once connected lets the hiker send a test message.
 */
export function AlarmStatusCard({ timer, botUsername, botDeepLink, emailAlerts, t }: Props) {
  const reach = alarmReach(timer, emailAlerts);
  const [testState, setTestState] = useState<'idle' | 'sending' | TestAlertResult>('idle');
  const [copied, setCopied] = useState(false);

  const runTest = async () => {
    if (!timer.editSecret) return;
    setTestState('sending');
    setTestState(await sendTestAlert(timer.id, timer.editSecret));
  };

  const copyLink = async () => {
    if (!botDeepLink) return;
    try {
      await navigator.clipboard.writeText(botDeepLink);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard blocked: the link is still in the Telegram button
    }
  };

  if (reach === 'server_down') {
    return (
      <div role="alert" className="surface-card p-4 space-y-1.5 ring-1 ring-red-400/50 bg-red-500/[0.08]">
        <div className="flex items-center gap-2 text-sm font-semibold text-red-200">
          <AlertTriangle className="w-4 h-4 shrink-0 text-red-300" />
          <span>{t.alertServerDownTitle}</span>
        </div>
        <p className="text-xs text-red-100/90 leading-relaxed">{t.alertServerDownBody}</p>
      </div>
    );
  }

  if (reach === 'offline') {
    return (
      <div role="status" className="surface-card p-4 space-y-1.5 ring-1 ring-amber-400/40 bg-amber-500/[0.06]">
        <div className="flex items-center gap-2 text-sm font-semibold text-amber-200">
          <WifiOff className="w-4 h-4 shrink-0 text-amber-300" />
          <span>{t.alertNotOnServerTitle}</span>
        </div>
        <p className="text-xs text-amber-100/90 leading-relaxed">{t.alertNotOnServerBody}</p>
      </div>
    );
  }

  const watchers = Math.max(1, timer.watchers ?? 1);
  if (reach === 'telegram') {
    const message =
      testState === 'delivered'
        ? t.testAlertOk
        : testState === 'not_linked'
          ? t.testAlertNotLinked
          : testState === 'rate_limited'
            ? t.testAlertLimit
            : testState === 'failed'
              ? t.testAlertFailed
              : null;
    return (
      <div className="surface-card p-4 space-y-2.5 ring-1 ring-emerald-500/30 bg-emerald-500/[0.04]">
        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
          <Bot className="w-4 h-4 shrink-0 text-emerald-400" />
          <span>{t.telegramLinkedBadge}</span>
        </div>
        <p className="text-xs text-slate-300 leading-relaxed">
          <span className="font-semibold text-emerald-200">{t.watchersCount.replace('{n}', String(watchers))}</span>
          {watchers < 3 && <> · {t.addAnotherHint}</>}
        </p>
        {watchers < 3 && botDeepLink && (
          <a
            href={`https://t.me/share/url?url=${encodeURIComponent(botDeepLink)}`}
            target="_blank"
            rel="noreferrer"
            className="btn-tactile hover-surface w-full min-h-11 rounded-xl bg-white/[0.04] ring-1 ring-inset ring-white/[0.08] text-xs font-medium text-sky-200 flex items-center justify-center gap-2"
          >
            <UserPlus className="w-4 h-4 text-sky-400" />
            <span>{t.addAnotherBtn}</span>
          </a>
        )}
        <button
          type="button"
          onClick={() => void runTest()}
          disabled={testState === 'sending' || !timer.editSecret}
          className="btn-tactile hover-surface w-full min-h-11 rounded-xl bg-white/[0.05] ring-1 ring-inset ring-emerald-500/30 text-xs font-medium text-emerald-100 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
        >
          <RadioTower className="w-4 h-4 text-emerald-400" />
          <span>{testState === 'sending' ? t.testAlertSending : t.testAlertBtn}</span>
        </button>
        {message && (
          <p role="status" className={`text-xs leading-relaxed ${testState === 'delivered' ? 'text-emerald-200' : 'text-amber-200'}`}>
            {message}
          </p>
        )}
      </div>
    );
  }

  const nobody = reach === 'nobody';
  return (
    <div
      role={nobody ? 'alert' : 'status'}
      className={`surface-card p-4 space-y-2.5 ${nobody ? 'ring-1 ring-[#FF3B30]/60 bg-[#FF3B30]/[0.07]' : 'ring-1 ring-sky-400/30'}`}
    >
      <div className={`flex items-center gap-2 text-sm font-semibold ${nobody ? 'text-red-200' : 'text-sky-200'}`}>
        {nobody ? <AlertTriangle className="w-4 h-4 shrink-0 text-[#FF3B30]" /> : <Mail className="w-4 h-4 shrink-0 text-sky-400" />}
        <span>{nobody ? t.alertNobodyTitle : t.alertEmailTitle}</span>
      </div>
      <p className="text-xs text-slate-200 leading-relaxed">
        {nobody
          ? t.alertNobodyBody.replace('{bot}', botUsername ?? 'AlaTooGuardBot')
          : t.alertEmailBody.replace('{email}', timer.contactPhoneOrTg.trim())}
      </p>
      {nobody && timer.telegramInvited && <p className="text-xs text-sky-200 leading-relaxed">{t.alertInvitedNote}</p>}
      {botDeepLink && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <a
            href={`https://t.me/share/url?url=${encodeURIComponent(botDeepLink)}`}
            target="_blank"
            rel="noreferrer"
            className="btn-tactile min-h-11 rounded-xl bg-sky-500 hover:bg-sky-400 text-xs font-semibold text-slate-950 flex items-center justify-center gap-2"
          >
            <Send className="w-4 h-4" />
            <span>{t.alertSendLinkBtn}</span>
          </a>
          <button
            type="button"
            onClick={() => void copyLink()}
            className="btn-tactile hover-surface min-h-11 rounded-xl bg-white/[0.05] ring-1 ring-inset ring-white/[0.09] text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-slate-400" />}
            <span>{copied ? t.copied : t.alertOpenBotBtn}</span>
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * The hiker's own reminder: connect the bot once and it writes 30 minutes before the deadline,
 * with "I am back" and "+1 hour" buttons. Shown once the server has the timer.
 */
export function HikerReminderCard({
  timer,
  botUsername,
  lang,
  t
}: {
  timer: SafetyTimerRecord;
  botUsername: string | null;
  lang: Language;
  t: TranslationDict['timer'];
}) {
  const [code, setCode] = useState<string | null>(null);
  const wanted = Boolean(timer.syncedToCloud && botUsername && timer.editSecret && !timer.hikerLinked);
  useEffect(() => {
    if (!wanted || !timer.editSecret) return;
    let cancelled = false;
    void getHikerLinkCode(timer.id, timer.editSecret).then((c) => {
      if (!cancelled) setCode(c);
    });
    return () => {
      cancelled = true;
    };
  }, [wanted, timer.id, timer.editSecret]);

  if (!timer.syncedToCloud || !botUsername) return null;
  if (timer.hikerLinked) {
    return (
      <div role="status" className="flex items-center gap-2 rounded-xl bg-emerald-500/[0.06] ring-1 ring-inset ring-emerald-500/25 px-3.5 py-2.5 text-xs font-medium text-emerald-200">
        <BellRing className="w-4 h-4 shrink-0 text-emerald-400" />
        <span>{t.hikerLinkedNote}</span>
      </div>
    );
  }
  if (!code) return null;
  return (
    <div className="surface-card p-4 space-y-2.5">
      <p className="text-xs text-slate-300 leading-relaxed">{t.hikerRemindHint}</p>
      <a
        href={`https://t.me/${botUsername}?start=hk_${code}_${lang}`}
        target="_blank"
        rel="noreferrer"
        className="btn-tactile hover-surface w-full min-h-11 rounded-xl bg-white/[0.05] ring-1 ring-inset ring-white/[0.09] text-xs font-semibold text-slate-100 flex items-center justify-center gap-2"
      >
        <BellRing className="w-4 h-4 text-amber-300" />
        <span>{t.hikerRemindBtn}</span>
      </a>
    </div>
  );
}
