import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { articleTitle, imageHint } from '../domain/image';
import { findPicture, plainWord, setFetcher, type Reply } from './images';

const SV = { lang: 'sv', particle: /^(en|ett|att)\s+/i };

const entity = (file?: string, kinds: string[] = []) => ({
  entities: {
    Q1: {
      claims: {
        P31: kinds.map((id) => ({ mainsnak: { datavalue: { value: { id } } } })),
        ...(file ? { P18: [{ mainsnak: { datavalue: { value: file } } }] } : {}),
      },
    },
  },
});
const missing = { entities: { '-1': { site: 'svwiki', title: 'X', missing: '' } } };
const commons = (name: string) => ({
  query: { pages: { 1: { imageinfo: [{ thumburl: `https://upload.wikimedia.org/thumb/${name}`, extmetadata: { Artist: { value: '<a href="x">Ann &amp; Bo</a>' }, LicenseShortName: { value: 'CC BY-SA 4.0' } } }] } } },
});

/** A fake of the two services: answers by what the address contains, and counts the calls. */
function serve(routes: [string, Reply | Error][]) {
  const calls: string[] = [];
  setFetcher(async (url) => {
    calls.push(decodeURIComponent(url));
    const hit = routes.find(([part]) => decodeURIComponent(url).includes(part));
    if (!hit) return { status: 404, body: undefined };
    if (hit[1] instanceof Error) throw hit[1];
    return hit[1];
  });
  return calls;
}

beforeEach(() => localStorage.clear());
afterEach(() => setFetcher(undefined));

describe('what a picture is looked up with', () => {
  it('keeps a title and a keyword, and nothing that is not one', () => {
    expect(imageHint({ wiki: ' Railway track ', picto: 'rails' })).toEqual({ wiki: 'Railway track', picto: 'rails' });
    expect(imageHint({ wiki: '', picto: '' })).toBeUndefined();
    expect(imageHint({ wiki: 'https://evil.example/x', picto: 'a|b' })).toBeUndefined();
    expect(imageHint('rails')).toBeUndefined();
  });

  it('files a word under its bare form, and a phrase nowhere', () => {
    expect(articleTitle('en axel', SV.particle)).toBe('Axel');
    expect(articleTitle('att klättra', SV.particle)).toBe('Klättra');
    expect(articleTitle('ha ont i halsen', SV.particle)).toBe('');
  });
});

describe('finding a picture', () => {
  it('takes the picture of the article that bears the word’s name', async () => {
    const calls = serve([
      ['sites=svwiki&titles=Feber', { status: 200, body: entity('Thermometer.jpg') }],
      ['File:Thermometer.jpg', { status: 200, body: commons('t.jpg') }],
    ]);
    expect(await findPicture({ word: 'feber', ...SV })).toEqual({ url: 'https://upload.wikimedia.org/thumb/t.jpg', source: 'wikimedia', credit: 'Ann & Bo · CC BY-SA 4.0 · Wikimedia Commons' });
    expect(calls).toHaveLength(2);
  });

  it('shows nothing for a name with several meanings, then follows the tutor’s title', async () => {
    serve([
      ['sites=svwiki&titles=Spår', { status: 200, body: entity('Wrong.jpg', ['Q4167410']) }],
      ['sites=enwiki&titles=Railway track', { status: 200, body: entity('Rails.jpg') }],
      ['File:Rails.jpg', { status: 200, body: commons('r.jpg') }],
    ]);
    expect(await findPicture({ word: 'ett spår', ...SV })).toBeNull();
    expect((await findPicture({ word: 'ett spår', hint: { wiki: 'Railway track' }, ...SV }))?.url).toContain('r.jpg');
  });

  it('does not take a person or a film for a word', async () => {
    serve([
      ['sites=svwiki&titles=Axel', { status: 200, body: entity('Someone.jpg', ['Q5']) }],
      ['File:Someone.jpg', { status: 200, body: commons('s.jpg') }],
    ]);
    expect(await findPicture({ word: 'en axel', ...SV })).toBeNull();
  });

  it('falls back on a pictogram, by the tutor’s keyword', async () => {
    serve([
      ['sites=svwiki', { status: 200, body: missing }],
      ['sites=enwiki', { status: 200, body: entity() }],
      ['/en/search/improve', { status: 200, body: [{ _id: 4242 }] }],
    ]);
    expect(await findPicture({ word: 'att förbättra', hint: { wiki: 'Self-improvement', picto: 'improve' }, ...SV })).toEqual({
      url: 'https://static.arasaac.org/pictograms/4242/4242_300.png',
      source: 'arasaac',
      credit: 'Sergio Palao · ARASAAC · CC BY-NC-SA',
    });
  });

  it('remembers what it found, and what it did not, without asking again', async () => {
    const calls = serve([
      ['sites=svwiki&titles=Feber', { status: 200, body: entity('Thermometer.jpg') }],
      ['File:Thermometer.jpg', { status: 200, body: commons('t.jpg') }],
      ['sites=svwiki&titles=Vana', { status: 200, body: entity() }],
    ]);
    await findPicture({ word: 'feber', ...SV });
    await findPicture({ word: 'en vana', ...SV });
    const asked = calls.length;
    // A new session: only what was written on the device is left.
    serve([]);
    expect((await findPicture({ word: 'feber', ...SV }))?.source).toBe('wikimedia');
    expect(await findPicture({ word: 'en vana', ...SV })).toBeNull();
    expect(asked).toBe(3);
  });

  it('concludes nothing when a service does not answer, and asks again later', async () => {
    serve([['sites=svwiki', { status: 429, body: undefined }]]);
    expect(await findPicture({ word: 'feber', ...SV })).toBeNull();
    serve([
      ['sites=svwiki&titles=Feber', { status: 200, body: entity('Thermometer.jpg') }],
      ['File:Thermometer.jpg', { status: 200, body: commons('t.jpg') }],
    ]);
    expect((await findPicture({ word: 'feber', ...SV }))?.url).toContain('t.jpg');
  });

  it('asks no service at all without one to ask, as in tests', async () => {
    expect(await findPicture({ word: 'feber', ...SV })).toBeNull();
  });
});

describe('a word nobody gave a picture for', () => {
  const FR = { native: 'étroit, serré', nativeLang: 'fr', nativeParticle: /^(un|une|le|la)\s+/i };

  it('reads a translation down to the word to look up', () => {
    expect(plainWord('un abri (en cas de guerre)', FR.nativeParticle)).toBe('abri');
    expect(plainWord('raide, en forte pente', FR.nativeParticle)).toBe('raide');
    expect(plainWord('avoir mal à la gorge', FR.nativeParticle)).toBe('');
  });

  it('takes the pictogram that bears its translation as its name', async () => {
    const calls = serve([['/fr/search/étroit', { status: 200, body: [{ _id: 9, keywords: [{ keyword: 'rue étroite' }] }, { _id: 4643, keywords: [{ keyword: 'Étroit' }] }] }]]);
    expect(await findPicture({ word: 'smal', ...SV, ...FR })).toMatchObject({ url: 'https://static.arasaac.org/pictograms/4643/4643_300.png', source: 'arasaac' });
    expect(calls.at(-1)).toContain('/fr/search/étroit');
  });

  it('takes none that is only named after something close', async () => {
    serve([['/fr/search/étroit', { status: 200, body: [{ _id: 9, keywords: [{ keyword: 'rue étroite' }] }] }]]);
    expect(await findPicture({ word: 'smal', ...SV, ...FR })).toBeNull();
  });

  it('looks again for what was not found before translations were tried', async () => {
    localStorage.setItem('autobabbel-pictures', JSON.stringify({ 'sv|smal||': 1, 'sv|feber||': { url: 'https://upload.wikimedia.org/f.jpg', source: 'wikimedia', credit: 'c' } }));
    const calls = serve([['/fr/search/étroit', { status: 200, body: [{ _id: 4643, keywords: [{ keyword: 'étroit' }] }] }]]);
    expect(await findPicture({ word: 'smal', ...SV, ...FR })).not.toBeNull();
    expect(await findPicture({ word: 'feber', ...SV })).toMatchObject({ url: 'https://upload.wikimedia.org/f.jpg' });
    expect(calls.some((c) => c.includes('Feber'))).toBe(false);
  });
});

describe('a source out of reach', () => {
  it('is passed over for the next one, and asked again later', async () => {
    const calls = serve([
      ['wikidata', new Error('offline')],
      ['/en/search/narrow', { status: 200, body: [{ _id: 4643 }] }],
    ]);
    expect(await findPicture({ word: 'smal', hint: { picto: 'narrow' }, ...SV })).toMatchObject({ source: 'arasaac' });
    // Not remembered: Wikipedia is asked again once the picture is wanted anew.
    expect(localStorage.getItem('autobabbel-pictures-2')).toBeNull();
    expect(calls.filter((c) => c.includes('wikidata'))).toHaveLength(1);
  });
});
