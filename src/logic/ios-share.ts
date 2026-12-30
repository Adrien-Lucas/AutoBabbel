import { isIos } from './ios';

/**
 * Hands a file to the iPhone's share sheet (« Save to Files », mail…), since a
 * web app on the Home Screen cannot download. False when the sheet is not
 * offered here, and the caller downloads as elsewhere; `cancelled` when the
 * person closed the sheet.
 */
export async function shareFile(name: string, text: string, type: string): Promise<boolean | 'cancelled'> {
  if (!isIos() || typeof navigator.share !== 'function' || typeof File === 'undefined') return false;
  const files = [new File([text], name, { type })];
  if (navigator.canShare?.({ files }) !== true) return false;
  try {
    await navigator.share({ files });
    return true;
  } catch (error) {
    return (error as { name?: string }).name === 'AbortError' ? 'cancelled' : false;
  }
}
