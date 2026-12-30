import { afterEach, describe, expect, it } from 'vitest';
import { conversePrompt } from '../ai/conversation-prompt';
import { gradePrompt, recapPrompt, tutorSystem } from '../ai/prompts';
import { rewardPrompt } from '../ai/reward-prompt';
import { wordPrompt } from '../ai/word-prompt';
import { moreUrl, siteLabel } from '../domain/more';
import { moreSites } from '../domain/reward';
import { knownWord } from '../domain/word';
import { langName, locale, setTexts, t } from '../i18n';
import { DEFAULT_LANGS, learnable, setLangs } from './langs';

afterEach(() => setLangs(DEFAULT_LANGS));

const reward = { level: 'A2', streak: 7, milestone: true, interests: '', previous: [] } as unknown as Parameters<typeof rewardPrompt>[0];

describe('the pair of languages in the instructions given to the AI', () => {
  it('is Swedish explained in French by default', () => {
    expect(tutorSystem()).toContain('Tu es un professeur de suédois pour un francophone.');
    expect(tutorSystem()).toContain('tu expliques toujours en français');
    expect(tutorSystem()).toContain('en le tutoyant');
    expect(tutorSystem()).not.toContain('ne lit pas le français');
  });

  it('follows the language learned and the learner’s own', () => {
    setLangs({ target: 'en', native: 'sv' });
    const system = tutorSystem();
    expect(system).toContain('Tu es un professeur d\'anglais pour un suédophone.');
    expect(system).toContain('tu expliques toujours en suédois');
    expect(system).toContain('l\'élève ne lit pas le français : tout ce qui lui est destiné');
    const all = [
      // The instructions say of themselves that they are written in French: that sentence apart.
      system.replace('Ces consignes sont rédigées en français', ''),
      recapPrompt({ title: 'x', level: 'A1' } as Parameters<typeof recapPrompt>[0]),
      gradePrompt({ level: 'A1' } as Parameters<typeof gradePrompt>[0]),
      wordPrompt({ level: 'A1' } as Parameters<typeof wordPrompt>[0]),
      conversePrompt({ level: 'A1' } as Parameters<typeof conversePrompt>[0]),
      rewardPrompt(reward),
      rewardPrompt({ ...reward, milestone: false }),
    ].join('\n');
    // Nothing of the first pair is left: no Swedish to teach, no French to explain in, no Swedish letters or sites.
    expect(all).not.toMatch(/Suède|Sveriges|svtplay|Klartext|å, ä, ö|att gå|Ord att minnas/);
    expect(all).not.toMatch(/en français|traduction française|francophone/);
    expect(all).toContain('"to go"');
    expect(all).toContain('### Words to remember');
    expect(all).toContain('"bbc" pour BBC');
  });
});

describe('what depends on the language learned', () => {
  it('points readings to that language’s sites', () => {
    expect(moreSites()).toEqual(['youtube', 'wikipedia', 'web', 'svtplay', 'radio']);
    expect(moreUrl({ label: '', site: 'wikipedia', query: 'fika' })).toBe('https://sv.wikipedia.org/w/index.php?search=fika');
    setLangs({ target: 'fr', native: 'en' });
    expect(moreSites()).toEqual(['youtube', 'wikipedia', 'web', 'arte']);
    expect(moreUrl({ label: '', site: 'wikipedia', query: 'la baguette' })).toBe('https://fr.wikipedia.org/w/index.php?search=la%20baguette');
    expect(moreUrl({ label: '', site: 'arte', query: 'paris' })).toBe('https://www.arte.tv/fr/search/?q=paris');
    expect(siteLabel('arte')).toBe('Arte');
  });

  it('knows a stored word behind its article or particle', () => {
    expect(knownWord('bok', [], [{ target: 'en bok', native: 'un livre' }])).toEqual({ target: 'en bok', native: 'un livre' });
    setLangs({ target: 'en', native: 'fr' });
    expect(knownWord('go', [], [{ target: 'to go', native: 'aller' }])).toEqual({ target: 'to go', native: 'aller' });
    expect(knownWord('bok', [], [{ target: 'en bok', native: 'un livre' }])).toBeUndefined();
    setLangs({ target: 'fr', native: 'en' });
    expect(knownWord('école', [], [{ target: 'l’école', native: 'school' }])).toEqual({ target: 'l’école', native: 'school' });
  });

  it('offers every language but the app’s own', () => {
    expect(learnable('fr')).toEqual(['sv', 'en']);
    expect(learnable('sv')).toEqual(['en', 'fr']);
  });
});

describe('the app’s texts', () => {
  it('are French as written, and translated from a dictionary otherwise', () => {
    expect(t('Série de {n} jours', { n: 3 })).toBe('Série de 3 jours');
    expect(langName('sv')).toBe('suédois');
    expect(locale()).toBe('fr-FR');
    setLangs({ target: 'sv', native: 'en' });
    setTexts('en', { 'Série de {n} jours': '{n}-day streak' });
    expect(t('Série de {n} jours', { n: 3 })).toBe('3-day streak');
    // A text without translation stays readable.
    expect(t('Texte sans traduction')).toBe('Texte sans traduction');
    expect(langName('sv')).toBe('Swedish');
    expect(locale()).toBe('en-GB');
  });
});

describe('listening passages named in another language', () => {
  it('are found whatever the words around the times', async () => {
    const { passagesIn } = await import('../domain/passages');
    expect(passagesIn('Listen from 0:56 to 1:20, then around 2:36.', 300).map((p) => [p.from, p.to])).toEqual([[56, 80], [152, 168]]);
    expect(passagesIn('Lyssna från 0:10 till 0:30.', 300).map((p) => [p.from, p.to])).toEqual([[10, 30]]);
  });
});

describe('the logo on the phone', () => {
  it('is the language’s own until a second language is started', async () => {
    const { launcherLogo } = await import('./theme');
    expect(launcherLogo('sv', [])).toBe('sv');
    expect(launcherLogo('sv', ['sv'])).toBe('sv');
    expect(launcherLogo('en', ['en'])).toBe('en');
    expect(launcherLogo('sv', ['sv', 'en'])).toBe('all');
    expect(launcherLogo('fr', ['sv'])).toBe('all');
  });
});
