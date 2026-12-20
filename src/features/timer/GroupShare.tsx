import { useState } from 'react';
import { Share2 } from 'lucide-react';

export function GroupShare({ label, url, copied }: { label: string; url: string; copied: string }) {
  const [result, setResult] = useState('');

  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ url });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setResult(copied);
    } catch {
      setResult(url);
    }
  }

  return (
    <>
      <button type="button" onClick={() => void share()}
        className="flex w-full min-h-12 items-center justify-center gap-2 rounded-xl bg-sky-400 px-4 py-3 text-sm font-semibold text-slate-950">
        <Share2 size={17} aria-hidden />{label}
      </button>
      {result && <p role="status" className="mt-2 break-all select-all text-sm text-sky-200">{result}</p>}
    </>
  );
}
