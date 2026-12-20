import { useEffect, useState } from 'react';
import { Download, MapPin } from 'lucide-react';
import { withRouteTrack, type MountainRoute } from '../../data/routes';
import type { TranslationDict } from '../../i18n/translations';
import { API_BASE_URL, getCloudConfig, type CloudRescueSession } from '../../services/cloudSync';
import { checkedPacks, createPackSession, packPercent } from '../../services/offlinePack';
import { formatBishkekDateTime, type Language } from '../../utils/geo';
import { GroupShare } from './GroupShare';

type GroupSession = Pick<CloudRescueSession, 'routeId' | 'routeName' | 'deadlineAt' | 'status'> & {
  organizer: string;
};

function RouteDownload({ route, t }: { route: MountainRoute; t: TranslationDict['routes'] }) {
  const [ready, setReady] = useState(false);
  const [progress, setProgress] = useState<number>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    void withRouteTrack(route).then(track => checkedPacks([track])).then(packs => {
      if (current && packPercent(packs[route.id]) === 100) setReady(true);
    }).catch(() => {});
    return () => { current = false; };
  }, [route]);

  async function download() {
    setProgress(0);
    setFailed(false);
    try {
      const pack = await createPackSession()(await withRouteTrack(route), ({ done, total }) =>
        setProgress(Math.floor(done * 100 / total)));
      const complete = packPercent(pack) === 100;
      setReady(complete);
      setFailed(!complete);
    } catch {
      setFailed(true);
    } finally {
      setProgress(undefined);
    }
  }

  return (
    <div>
      <button type="button" disabled={ready || progress !== undefined} onClick={() => void download()}
        className="flex w-full min-h-12 items-center justify-center gap-2 rounded-xl bg-white/10 px-4 py-3 text-sm font-semibold">
        <Download size={17} aria-hidden />
        {ready ? t.offlineReady : progress !== undefined ? `${t.downloading} ${progress}%` : t.downloadOffline}
      </button>
      {failed && <p role="alert" className="mt-2 text-sm text-amber-300">{t.packFailed}</p>}
    </div>
  );
}

interface GroupProps {
  lang: Language;
  t: TranslationDict;
  routes: MountainRoute[];
  token: string;
}

export function GroupView({ lang, t, routes, token }: GroupProps) {
  const [session, setSession] = useState<GroupSession | null>();
  const [bot, setBot] = useState('AlaTooGuardBot');

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function refresh() {
      try {
        const response = await fetch(`${API_BASE_URL}/api/group/${token}`, { signal });
        const data = response.ok ? await response.json() : null;
        if (!signal.aborted) setSession(data?.session ?? null);
      } catch {
        if (!signal.aborted) setSession(null);
      }
    }
    void getCloudConfig().then(config => {
      if (config?.botUsername) setBot(config.botUsername);
    });
    void refresh();
    const interval = window.setInterval(refresh, 60_000);
    window.addEventListener('online', refresh);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      window.removeEventListener('online', refresh);
    };
  }, [token]);

  const route = routes.find(r => r.id === session?.routeId);
  return (
    <main className="min-h-screen bg-[#080B0F] px-4 py-12 text-slate-100">
      <div className="surface-card mx-auto max-w-md space-y-5 p-5">
        {!session ? <p role="status">{session === null ? t.timer.groupError : '…'}</p> : (
          <>
            <h1 className="text-xl font-bold">
              {route ? (
                <a href={`#/route/${route.id}`} className="flex items-center gap-2 text-sky-300 underline underline-offset-4">
                  <MapPin size={20} aria-hidden />{route.name[lang]}
                </a>
              ) : session.routeName || session.routeId}
            </h1>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <dt className="text-slate-400">{t.timer.organizer}</dt><dd className="break-words">{session.organizer}</dd>
              <dt className="text-slate-400">{t.rescue.deadline}</dt><dd>{formatBishkekDateTime(session.deadlineAt)}</dd>
            </dl>
            <p role="status" className={session.status === 'overdue' ? 'text-red-300' : 'text-slate-200'}>
              {t.timer.statusLabels[session.status]}
            </p>
            {route ? <RouteDownload route={route} t={t.routes} /> : <p>{t.timer.groupMapMissing}</p>}
            {session.status === 'active' && (
              <GroupShare label={t.timer.familyAlarm} copied={t.timer.copied}
                url={`https://t.me/${bot}?start=watch_${token}_${lang}&ref=group`} />
            )}
          </>
        )}
      </div>
    </main>
  );
}
