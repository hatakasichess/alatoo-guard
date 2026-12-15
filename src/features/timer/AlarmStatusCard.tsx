import { useState } from 'react';
import { AlertTriangle, Bot, Check, Copy, Mail, RadioTower, Send, WifiOff } from 'lucide-react';
import type { SafetyTimerRecord } from '../../db/database';
import type { TranslationDict } from '../../i18n/translations';
import { sendTestAlert, type TestAlertResult } from '../../services/cloudSync';

export type AlarmReach = 'offline' | 'telegram' | 'email' | 'nobody';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Who will get the alarm if the hiker is late, as far as the app can tell right now. */
export function alarmReach(timer: Pick<SafetyTimerRecord, 'syncedToCloud' | 'telegramLinked' | 'contactPhoneOrTg'>, emailAlerts: boolean): AlarmReach {
  if (!timer.syncedToCloud) return 'offline';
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
