import { useEffect, useState } from 'preact/hooks';
import type { ImageHint } from '../domain/types';
import { langs } from '../lang/langs';
import { native, target } from '../lang/packs';
import type { Picture as Found } from '../logic/images';
import './picture.css';

/** Off when the learner turned pictures off in the settings. */
export const pictures = { on: true };

/**
 * The picture of a word, once found: `undefined` while it is looked up, `null`
 * when there is none. The code that looks it up is fetched on first use.
 */
export function usePicture(word: string | undefined, hint: ImageHint | undefined, wanted = true, translation?: string): Found | null | undefined {
  const [found, setFound] = useState<Found | null | undefined>(undefined);
  const key = `${word ?? ''}|${hint?.wiki ?? ''}|${hint?.picto ?? ''}`;
  useEffect(() => {
    let current = true;
    setFound(undefined);
    if (!wanted || !pictures.on || (!word && !hint)) {
      setFound(null);
      return;
    }
    // A picture that takes too long is done without.
    const late = setTimeout(() => current && setFound((now) => (now === undefined ? null : now)), 5000);
    void import('../logic/images')
      .then((m) => m.findPicture({ word, hint, ...place(), native: translation }))
      .catch(() => null)
      .then((picture) => current && setFound(picture));
    return () => {
      current = false;
      clearTimeout(late);
    };
  }, [key, wanted]);
  return found;
}

/** The languages a picture is looked up in. */
export const place = () => ({ lang: langs().target, particle: target().particle, nativeLang: langs().native, nativeParticle: native().particle });

/** A found picture, with the credit its source asks for. */
export function Shown({ picture, class: cls, credit = true, onBroken }: { picture: Found; class?: string; credit?: boolean; onBroken?: () => void }) {
  const [broken, setBroken] = useState(false);
  // Shown from the copy kept on the device, which is made the first time.
  const [src, setSrc] = useState<string | undefined>(typeof caches === 'undefined' ? picture.url : undefined);
  useEffect(() => {
    let current = true;
    if (typeof caches !== 'undefined')
      void import('../logic/images')
        .then((m) => m.localUrl(picture.url))
        .catch(() => picture.url)
        .then((url) => current && setSrc(url));
    return () => {
      current = false;
    };
  }, [picture.url]);
  if (broken) return null;
  return (
    <figure class={`pic ${picture.source} ${cls ?? ''}`} data-testid="picture">
      <img src={src} alt="" loading="lazy" referrerpolicy="no-referrer" onError={() => {
          setBroken(true);
          onBroken?.();
        }} />
      {credit && <figcaption>{picture.credit}</figcaption>}
    </figure>
  );
}

/** The picture of a word, or nothing at all when it has none. */
export function Picture({ word, hint, native: translation, class: cls, credit }: { word?: string; hint?: ImageHint; native?: string; class?: string; credit?: boolean }) {
  const picture = usePicture(word, hint, true, translation);
  return picture ? <Shown picture={picture} class={cls} credit={credit} /> : null;
}
