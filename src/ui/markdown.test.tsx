import { render } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { balance, lessonPrompt, reflectionPrompt } from '../ai/prompts';
import { EMPTY_PROFILE } from '../domain/placement';
import { buildReflectionInput, clampNovelty } from '../domain/reflection';
import { noveltyLabel } from './Settings';
import { buildLessonContext } from '../domain/summary';
import { DEFAULT_SETTINGS, EMPTY_SUMMARY } from '../domain/types';
import { Markdown, parseBlocks } from './Markdown';

const html = (text: string) => render(<Markdown text={text} />).container.querySelector('.md')!.innerHTML;

describe('markdown', () => {
  it('separates paragraphs and keeps single line breaks', () => {
    expect(html('Un.\nDeux.\n\nTrois.')).toBe('<p>Un.<br>Deux.</p><p>Trois.</p>');
  });

  it('renders bold, italics and code, nested too', () => {
    expect(html('Le **verbe** vient *avant* `inte`, **très *souvent* utile**.')).toBe(
      '<p>Le <strong>verbe</strong> vient <em>avant</em> <code>inte</code>, <strong>très <em>souvent</em> utile</strong>.</p>',
    );
  });

  it('leaves lone stars, blanks and pipes inside a sentence alone', () => {
    expect(html('2 * 3 = 6 et Jag ___ svensk. case 1 | VERBE | sujet')).toBe('<p>2 * 3 = 6 et Jag ___ svensk. case 1 | VERBE | sujet</p>');
  });

  it('renders bullet lists, including the • the model likes, and numbered lists', () => {
    expect(html('Liste :\n• och, men\n• att, om\n\n1. Un\n2) Deux')).toBe(
      '<p>Liste :</p><ul><li>och, men</li><li>att, om</li></ul><ol><li>Un</li><li>Deux</li></ol>',
    );
    expect(html('- un\n  suite\n- deux')).toBe('<ul><li>un<br>suite</li><li>deux</li></ul>');
  });

  it('renders headings, quotes and rules', () => {
    expect(html('### Titre\n> – Hej!\n> – Hej hej!\n\n---\nFin')).toBe(
      '<h3>Titre</h3><blockquote>– Hej!<br>– Hej hej!</blockquote><hr><p>Fin</p>',
    );
  });

  it('renders tables and pads short rows', () => {
    const out = html('| Moule | Ordre |\n|---|:---:|\n| Principale | verbe, **inte** |\n| Subordonnée |\nAprès');
    expect(out).toContain('<th>Moule</th><th>Ordre</th>');
    expect(out).toContain('<td>Principale</td><td>verbe, <strong>inte</strong></td>');
    expect(out).toContain('<td>Subordonnée</td><td></td>');
    expect(out).toContain('<p>Après</p>');
  });

  it('keeps code blocks verbatim', () => {
    expect(html('```\nsujet | **inte** | verbe\n```')).toBe('<pre>sujet | **inte** | verbe</pre>');
  });

  it('never turns text into markup or links', () => {
    const out = html('<img src=x onerror=alert(1)> [clic](javascript:alert(1)) <b>gras</b>');
    expect(out).not.toContain('<img');
    expect(out).not.toContain('<a');
    expect(out).not.toContain('<b>');
    expect(out).toContain('&lt;img');
  });

  it('copes with empty and odd input', () => {
    expect(parseBlocks('')).toEqual([]);
    expect(html('**pas fermé')).toBe('<p>**pas fermé</p>');
    expect(html('```\nouvert')).toBe('<pre>ouvert</pre>');
  });
});

describe('prompts', () => {
  it('tell the writer that note text is displayed as Markdown', () => {
    const prompt = lessonPrompt(buildLessonContext(DEFAULT_SETTINGS, EMPTY_SUMMARY));
    expect(prompt).toContain('s\'affiche en Markdown');
    expect(prompt).toContain('tableaux');
  });

  it('ask the reflection to balance new material and consolidation', () => {
    const prompt = reflectionPrompt(buildReflectionInput(DEFAULT_SETTINGS, EMPTY_SUMMARY, EMPTY_PROFILE, [], '2026-01-05'));
    expect(prompt).toContain('moitié découverte, moitié consolidation');
    expect(prompt).toContain('ni de ses erreurs');
    expect(prompt).toContain('actualité');
  });
});

describe('lesson content setting', () => {
  const prompt = (novelty: number) =>
    reflectionPrompt(buildReflectionInput({ ...DEFAULT_SETTINGS, novelty }, EMPTY_SUMMARY, EMPTY_PROFILE, [], '2026-01-05'));

  it('is balanced by default', () => {
    expect(DEFAULT_SETTINGS.novelty).toBe(5);
    expect(prompt(5)).toContain('réglé lui-même, sur 5 sur une échelle de 0');
  });

  it('asks for pure consolidation at 0 and for nothing but new material at 10', () => {
    expect(prompt(0)).toContain('consolidation pure : la leçon ne retravaille que ce qu\'il a déjà vu');
    expect(prompt(0)).toContain('newPoints reste vide');
    expect(prompt(10)).toContain('nouveauté totale : toute la leçon est du neuf');
    expect(prompt(10)).toContain('review reste vide');
  });

  it('gives the share in between and says which side leads', () => {
    expect(prompt(2)).toContain('environ 20 % de découverte et 80 % de consolidation');
    expect(prompt(2)).toContain('La consolidation domine');
    expect(prompt(8)).toContain('environ 80 % de découverte et 20 % de consolidation');
    expect(prompt(8)).toContain('La découverte domine');
  });

  it('gives a different brief at each of the eleven positions and tolerates odd values', () => {
    expect(new Set(Array.from({ length: 11 }, (_, n) => balance(n))).size).toBe(11);
    expect(clampNovelty(undefined)).toBe(5);
    expect(clampNovelty(42)).toBe(10);
    expect(clampNovelty(-3)).toBe(0);
    expect(clampNovelty(6.6)).toBe(7);
  });
});

describe('lesson content slider', () => {
  it('describes each position in words', () => {
    expect(noveltyLabel(0)).toContain('Consolidation pure');
    expect(noveltyLabel(5)).toContain('Équilibré');
    expect(noveltyLabel(10)).toContain('Nouveauté totale');
    expect(noveltyLabel(3)).toContain('30 % de nouveautés');
    expect(noveltyLabel(7)).toContain('Surtout des nouveautés');
  });
});
