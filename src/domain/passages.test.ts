import { describe, expect, it } from 'vitest';
import { clock, partsOf, passagesIn, sentencesOf } from './passages';

describe('passages named in an instruction', () => {
  it('reads ranges written in the usual ways', () => {
    expect(passagesIn('Écoute de 0:56 à 3:20 (réécoute permise).', 300)).toEqual([{ from: 56, to: 200, label: '0:56 – 3:20' }]);
    expect(passagesIn('Toujours entre 0:56 et 3:20, puis 4:00–4:30.', 300).map((p) => p.label)).toEqual(['0:56 – 3:20', '4:00 – 4:30']);
  });

  it('turns a single time into a few seconds around it, or into the sentence said then', () => {
    expect(passagesIn('Vers 2:36, quel mot manque ?', 300)).toEqual([{ from: 152, to: 168, label: 'Vers 2:36' }]);
    const sentences = sentencesOf([{ start: 150, text: 'a' }, { start: 155, text: 'b' }, { start: 161, text: 'c' }, { start: 170, text: 'd' }], 300);
    expect(passagesIn('Vers 2:36, quel mot manque ?', 300, sentences)).toEqual([{ from: 155, to: 170, label: 'Vers 2:36' }]);
  });

  it('keeps each passage once, in order, and ignores times outside the recording', () => {
    expect(passagesIn('Vers 1:23 (dans le passage de 0:56 à 3:20). Encore de 0:56 à 3:20. Rien à 9:59.', 300).map((p) => p.label)).toEqual(['0:56 – 3:20', 'Vers 1:23']);
    expect(passagesIn('Écoute le journal en entier.', 300)).toEqual([]);
  });
});

describe('segments of a recording', () => {
  it('are the sentences of a transcript, each ending where the next begins', () => {
    expect(sentencesOf([{ start: 0, text: 'a' }, { start: 72, text: 'b' }], 300)).toEqual([{ from: 0, to: 72, label: '1' }, { from: 72, to: 300, label: '2' }]);
    expect(sentencesOf(undefined, 300)).toEqual([]);
  });

  it('are equal parts for a short recording, and none when it is very short', () => {
    expect(partsOf(3)).toEqual([]);
    expect(partsOf(8).map((p) => [Math.round(p.from), Math.round(p.to)])).toEqual([[0, 4], [4, 8]]);
    expect(partsOf(40)).toHaveLength(4);
  });

  it('shows times as minutes and seconds', () => {
    expect(clock(65)).toBe('1:05');
    expect(clock(0)).toBe('0:00');
  });
});
