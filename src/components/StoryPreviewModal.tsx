import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Instagram, Link2, Loader2, RotateCcw, Share2, X } from 'lucide-react';
import { withRouteTrack, type MountainRoute } from '../data/routes';
import type { TranslationDict } from '../i18n/translations';
import { buildRouteShareUrl, type Language } from '../utils/geo';
import { canShareFile, isNativeApp, NATIVE_SAVE_FOLDER, saveFile, shareFile } from '../utils/fileExport';
import { renderRouteStory } from '../utils/storyImage';
import { buildStoryCaption } from '../utils/storyCaption';
import { publicAppOrigin } from '../utils/publicOrigin';

interface StoryPreviewModalProps {
  route: MountainRoute;
  lang: Language;
  t: TranslationDict['routes'];
  onClose: () => void;
}

type Status = 'loading' | 'ready' | 'error';
type Feedback = 'downloaded' | 'copied' | 'captionCopied' | 'shareFailed' | 'saveFailed' | null;

/**
 * Shows the generated story image first, with explicit actions underneath (share to
 * Instagram/Telegram, download, copy the route link) instead of downloading immediately.
 */
export function StoryPreviewModal({ route, lang, t, onClose }: StoryPreviewModalProps) {
  const [status, setStatus] = useState<Status>('loading');
  const [blob, setBlob] = useState<Blob | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [attempt, setAttempt] = useState(0);
  const closeRef = useRef<HTMLButtonElement>(null);
  const fileName = `alatoo-guard-${route.id}.png`;

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    withRouteTrack(route)
      .then((full) =>
        renderRouteStory(full, lang, {
          difficulty: t.difficulty,
          distance: t.distance,
          elevation: t.elevation,
          duration: t.duration
        })
      )
      .then((b) => {
        if (cancelled) return;
        setBlob(b);
        setStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [route, lang, t, attempt]);

  const previewUrl = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]);
  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const file = useMemo(() => (blob ? new File([blob], fileName, { type: 'image/png' }) : null), [blob, fileName]);
  const canShare = file !== null && canShareFile(file);
  const native = isNativeApp();

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  const flash = (f: Feedback) => {
    setFeedback(f);
    window.setTimeout(() => setFeedback((prev) => (prev === f ? null : prev)), 2500);
  };

  const handleShare = async () => {
    if (!file) return;
    const ok = await shareFile(file, route.name[lang]);
    if (!ok) flash('shareFailed');
  };

  const handleDownload = async () => {
    if (!blob) return;
    const result = await saveFile(blob, fileName, route.name[lang]);
    if (result === 'saved') flash('downloaded');
    else if (result === 'failed') flash('saveFailed');
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(buildRouteShareUrl(publicAppOrigin(), route.id));
      flash('copied');
    } catch {
      // clipboard blocked: nothing else to do
    }
  };

  const caption = useMemo(
    () => buildStoryCaption(route, lang, t.difficulty[route.difficulty], publicAppOrigin()),
    [route, lang, t]
  );

  const handleCopyCaption = async () => {
    try {
      await navigator.clipboard.writeText(caption);
      flash('captionCopied');
    } catch {
      // clipboard blocked: the text is still selectable in the box
    }
  };

  const secondary =
    'btn-tactile hover-surface min-h-12 rounded-xl bg-white/[0.06] ring-1 ring-inset ring-white/[0.1] text-sm font-medium text-slate-100 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-default';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="story-modal-title"
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-sm max-h-[100dvh] overflow-y-auto rounded-t-[24px] sm:rounded-2xl bg-[#10151C] ring-1 ring-white/[0.1] p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4 shadow-[0_-12px_40px_rgba(0,0,0,0.6)] space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <h2 id="story-modal-title" className="text-base font-semibold text-white flex items-center gap-2">
            <Instagram className="w-5 h-5 text-pink-400 shrink-0" />
            {t.storyTitle}
          </h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label={t.storyClose}
            className="btn-tactile hover-surface h-10 w-10 rounded-xl flex items-center justify-center text-slate-300 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mx-auto w-full max-w-[min(100%,calc((100dvh-300px)*9/16))] aspect-[9/16] rounded-2xl overflow-hidden bg-black ring-1 ring-white/[0.08] flex items-center justify-center">
          {status === 'loading' && (
            <div className="flex flex-col items-center gap-2.5 text-sm text-slate-400" role="status">
              <Loader2 className="w-6 h-6 animate-spin text-sky-400" />
              <span>{t.storyRendering}</span>
            </div>
          )}
          {status === 'error' && (
            <div className="flex flex-col items-center gap-3 px-6 text-center text-sm text-slate-300">
              <span>{t.storyError}</span>
              <button
                type="button"
                onClick={() => setAttempt((n) => n + 1)}
                className="btn-tactile min-h-10 rounded-xl bg-white/[0.08] px-4 text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {t.storyRetry}
              </button>
            </div>
          )}
          {status === 'ready' && previewUrl && (
            <img
              src={previewUrl}
              alt={`${t.storyTitle}: ${route.name[lang]}`}
              className="w-full h-full object-contain"
            />
          )}
        </div>

        <div className="grid gap-2">
          {canShare && (
            <button
              type="button"
              onClick={() => void handleShare()}
              disabled={status !== 'ready'}
              className="btn-tactile min-h-12 rounded-xl bg-gradient-to-r from-[#f58529] via-[#dd2a7b] to-[#8134af] text-sm font-semibold text-white flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-default"
            >
              <Share2 className="w-4 h-4" />
              {t.storyShare}
            </button>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void handleDownload()}
              disabled={status !== 'ready'}
              className={
                canShare
                  ? secondary
                  : 'btn-tactile min-h-12 rounded-xl bg-sky-500 hover:bg-sky-400 text-sm font-semibold text-slate-950 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-default'
              }
            >
              {feedback === 'downloaded' ? <Check className="w-4 h-4" /> : <Download className="w-4 h-4" />}
              {feedback === 'downloaded' ? t.storyDownloaded : t.storyDownload}
            </button>
            <button type="button" onClick={() => void handleCopyLink()} className={secondary}>
              {feedback === 'copied' ? (
                <Check className="w-4 h-4 text-emerald-400" />
              ) : (
                <Link2 className="w-4 h-4" />
              )}
              {feedback === 'copied' ? t.routeLinkCopied : t.storyCopyLink}
            </button>
          </div>
        </div>

        <div className="rounded-xl bg-white/[0.03] ring-1 ring-inset ring-white/[0.08] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-200">{t.storyCaptionTitle}</span>
            <button
              type="button"
              onClick={() => void handleCopyCaption()}
              className="btn-tactile min-h-9 rounded-lg bg-white/[0.07] hover:bg-white/[0.1] px-2.5 text-xs font-medium text-slate-100 flex items-center gap-1.5 cursor-pointer"
            >
              {feedback === 'captionCopied' ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {feedback === 'captionCopied' ? t.storyCaptionCopied : t.storyCaptionCopy}
            </button>
          </div>
          <textarea
            readOnly
            value={caption}
            rows={5}
            aria-label={t.storyCaptionTitle}
            onFocus={(e) => e.currentTarget.select()}
            className="w-full resize-none rounded-lg bg-black/30 p-2.5 text-[11px] leading-relaxed text-slate-300 font-mono focus:outline-none focus:ring-1 focus:ring-sky-400/40"
          />
        </div>

        <p className="text-xs text-slate-400 leading-relaxed" aria-live="polite">
          {feedback === 'shareFailed'
            ? t.storyShareFailed
            : feedback === 'saveFailed'
              ? t.storySaveFailed
              : feedback === 'downloaded' && native
                ? `${t.storySavedTo} Documents/${NATIVE_SAVE_FOLDER}`
                : canShare
                  ? t.storyHintShare
                  : t.storyHintDownload}
        </p>
      </div>
    </div>
  );
}
