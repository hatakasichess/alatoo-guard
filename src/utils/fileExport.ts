import { Capacitor } from '@capacitor/core';

/**
 * Saving and sharing generated files (story PNGs, GPX tracks).
 *
 * In a browser we use the Web Share API and <a download>. Inside the Android app neither works:
 * the WebView has no Web Share API and silently ignores blob downloads. There we write the file
 * with @capacitor/filesystem and open the system share sheet with @capacitor/share.
 */

export type SaveResult = 'saved' | 'shared' | 'failed';

export const isNativeApp = (): boolean => Capacitor.isNativePlatform();

/** Folder inside the public Documents directory where the Android app saves files. */
export const NATIVE_SAVE_FOLDER = 'AlaTooGuard';

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < buffer.length; i += chunk) {
    binary += String.fromCharCode(...buffer.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** True when this environment can open a share sheet with a file. */
export function canShareFile(file: File): boolean {
  if (isNativeApp()) return true;
  const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
  return typeof nav.share === 'function' && typeof nav.canShare === 'function' && nav.canShare({ files: [file] });
}

/**
 * Opens the share sheet with the file. In a browser call it straight from a tap: browsers only
 * allow sharing during a fresh user gesture. Closing the sheet counts as success.
 */
export async function shareFile(file: File, title: string): Promise<boolean> {
  if (isNativeApp()) {
    try {
      const [{ Filesystem, Directory }, { Share }] = await Promise.all([
        import('@capacitor/filesystem'),
        import('@capacitor/share')
      ]);
      // Capacitor's FileProvider only exposes the cache folder to other apps.
      const written = await Filesystem.writeFile({
        path: `share/${file.name}`,
        data: await blobToBase64(file),
        directory: Directory.Cache,
        recursive: true
      });
      await Share.share({ title, files: [written.uri], dialogTitle: title });
      return true;
    } catch (err) {
      return isCancel(err);
    }
  }

  try {
    await navigator.share({ files: [file], title });
    return true;
  } catch (err) {
    return isCancel(err);
  }
}

function isCancel(err: unknown): boolean {
  if (err instanceof Error && err.name === 'AbortError') return true;
  const message = err instanceof Error ? err.message : String(err);
  return /cancel/i.test(message);
}

/**
 * Saves the file for the user. Browser: regular download. Android app: Documents/AlaTooGuard,
 * and if that is not possible (old Android without storage permission), the share sheet,
 * where the user can pick "Save to Drive/Files".
 */
export async function saveFile(blob: Blob, fileName: string, title: string): Promise<SaveResult> {
  if (!isNativeApp()) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    return 'saved';
  }

  try {
    const { Filesystem, Directory } = await import('@capacitor/filesystem');
    const perm = await Filesystem.checkPermissions();
    if (perm.publicStorage !== 'granted') {
      const asked = await Filesystem.requestPermissions();
      if (asked.publicStorage !== 'granted') throw new Error('storage permission denied');
    }
    await Filesystem.writeFile({
      path: `${NATIVE_SAVE_FOLDER}/${fileName}`,
      data: await blobToBase64(blob),
      directory: Directory.Documents,
      recursive: true
    });
    return 'saved';
  } catch {
    const file = new File([blob], fileName, { type: blob.type });
    return (await shareFile(file, title)) ? 'shared' : 'failed';
  }
}

/**
 * Shares plain text through the system share sheet (Telegram, WhatsApp…); falls back to the
 * clipboard. Returns what happened so the UI can say "copied".
 */
export async function shareText(text: string, title: string): Promise<'shared' | 'copied' | 'failed'> {
  try {
    if (isNativeApp()) {
      const { Share } = await import('@capacitor/share');
      await Share.share({ title, text, dialogTitle: title });
      return 'shared';
    }
    if (typeof navigator.share === 'function') {
      await navigator.share({ title, text });
      return 'shared';
    }
  } catch (err) {
    if (isCancel(err)) return 'shared';
  }
  try {
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch {
    return 'failed';
  }
}
