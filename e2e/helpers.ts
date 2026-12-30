import { DEMO_TEST_BANK } from '../src/ai/demo-test';
import { expect, type Page } from '@playwright/test';

/** Solves the exercise on screen from the data the demo lessons are built with. */
export type Strategy = 'right' | 'wrong';

export const footer = (page: Page) => page.locator('.player-foot');
export const body = (page: Page) => page.locator('.player-body');

/**
 * Reloads once every pending save is on disk. IndexedDB runs write
 * transactions on a store in order, so when this empty one completes, the
 * app's earlier ones have too.
 */
export async function reload(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('autobabbel', 1);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction('kv', 'readwrite');
          tx.objectStore('kv').get('settings');
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
  // Never while the back-button history entry is being taken away: the browser would drop the reload.
  await page.waitForFunction(() => document.documentElement.dataset.back !== 'leaving');
  await page.reload();
}

/**
 * Gives the learner a streak that ran until yesterday, so that today's lesson
 * is not its first day: rewards start on the second. The app must be open.
 */
export async function seedStreak(page: Page, count = 1) {
  await page.getByTestId('streak-count').waitFor();
  await page.evaluate(
    (count) =>
      new Promise<void>((resolve, reject) => {
        const d = new Date();
        d.setDate(d.getDate() - 1);
        const lastDay = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const open = indexedDB.open('autobabbel', 1);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction('kv', 'readwrite');
          tx.objectStore('kv').put({ streak: { count, lastDay, best: count } }, 'sv/summary');
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        };
      }),
    count,
  );
  await page.reload();
}

export async function start(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Générer la leçon' }).click();
  await page.getByRole('button', { name: 'Commencer' }).click();
}

const DEMO_ANSWERS: Record<string, Record<string, string | string[]>> = {
  'Hej! Se présenter': {
    e2: 'Tack',
    e5: 'heter',
    e6: ['Jag', 'kommer', 'från', 'Frankrike'],
    e7: 'från',
    e8: 'Au revoir !',
    e9: ['Jag', 'heter', 'Erik', 'och', 'jag', 'kommer', 'från', 'Sverige'],
    e10: 'heter',
    e11: 'Tack, hej då!',
    e12: 'Jag kommer från Frankrike.',
    e13: 'Hej! Jag heter Anna och jag kommer från Frankrike.',
  },
  'Fika! Au café': {
    e3: 'ett',
    e4: 'en',
    e6: ['Jag', 'vill', 'ha', 'ett', 'glas', 'vatten'],
    e7: 'Une pause-café avec une douceur',
    e8: 'kostar',
    e9: ['Ett', 'te', 'och', 'en', 'kanelbulle', 'tack'],
    e10: 'mjölk',
    e11: 'Jag vill ha en kopp kaffe, tack.',
    e12: 'Jag vill ha ett glas vatten.',
    e13: 'Hej! Jag vill ha ett te och en kanelbulle, tack. Vad kostar det?',
  },
};

const PAIRS: Record<string, string> = {
  hej: 'salut', tack: 'merci', ja: 'oui', nej: 'non', 'hej då': 'au revoir',
  kaffe: 'café', te: 'thé', vatten: 'eau', mjölk: 'lait',
};

async function tapWords(page: Page, words: string[]) {
  for (const word of words) {
    await page.getByTestId('bank').getByRole('button', { name: word, exact: true }).first().click();
  }
}

/** Answers the current exercise and leaves it on its feedback (or on the note). */
export async function answer(page: Page, lessonTitle: string, strategy: Strategy) {
  const main = body(page);
  const id = (await main.getAttribute('data-exercise'))!;
  const type = await main.getAttribute('data-type');
  const expected = DEMO_ANSWERS[lessonTitle]?.[id];

  if (type === 'note') return;

  if (type === 'matching') {
    const left = main.locator('[data-side="target"]');
    const count = await left.count();
    if (strategy === 'wrong') {
      // One wrong pairing first: the first Swedish word with a French word that is not its match.
      const target = (await left.nth(0).textContent())!;
      const right = main.locator('[data-side="native"]');
      for (let i = 0; i < count; i++) {
        const native = (await right.nth(i).textContent())!;
        if (PAIRS[target] !== native) {
          await left.nth(0).click();
          await right.nth(i).click();
          break;
        }
      }
    }
    for (let i = 0; i < count; i++) {
      const target = (await left.nth(i).textContent())!;
      await left.nth(i).click();
      await main.locator('[data-side="native"]', { hasText: new RegExp(`^${PAIRS[target]}$`) }).click();
    }
    return;
  }

  if (type === 'multiple_choice') {
    const options = main.getByRole('radio');
    if (strategy === 'right') await options.filter({ hasText: new RegExp(`^${expected}$`) }).click();
    else await options.filter({ hasNotText: new RegExp(`^${expected}$`) }).first().click();
  } else if (type === 'fill_blank') {
    const input = main.getByRole('textbox');
    if (await input.count()) {
      await input.fill(strategy === 'right' ? (expected as string) : 'xyz');
    } else {
      const chips = main.getByRole('radio');
      if (strategy === 'right') await chips.filter({ hasText: new RegExp(`^${expected}$`) }).click();
      else await chips.filter({ hasNotText: new RegExp(`^${expected}$`) }).first().click();
    }
  } else if (type === 'word_order') {
    const words = expected as string[];
    await tapWords(page, strategy === 'right' ? words : [...words].reverse());
  } else if (type === 'free_writing') {
    // The demo grader only checks the length, so free writing is always accepted.
    await main.getByRole('textbox').fill(expected as string);
  } else {
    await main.getByRole('textbox').fill(strategy === 'right' ? (expected as string) : 'fel svar');
  }
  await page.getByRole('button', { name: 'Vérifier' }).click();
  // A sentence in the wrong order gets a second try: the same order again is a wrong answer.
  if (type === 'word_order' && strategy !== 'right') {
    await expect(page.locator('.retry-hint')).toBeVisible();
    await page.getByRole('button', { name: 'Vérifier' }).click();
  }
  // Open answers are graded asynchronously.
  await expect(page.locator('.feedback')).toBeVisible();
}

/** Plays the lesson from the current exercise to the recap screen. */
export async function playThrough(page: Page, lessonTitle: string, strategy: (id: string) => Strategy) {
  for (;;) {
    const id = (await body(page).getAttribute('data-exercise'))!;
    await answer(page, lessonTitle, strategy(id));
    const finish = page.getByRole('button', { name: 'Terminer la leçon' });
    if (await finish.isVisible()) {
      await finish.click();
      break;
    }
    await page.getByRole('button', { name: 'Continuer' }).click();
    await expect(body(page)).not.toHaveAttribute('data-exercise', id);
  }
  await expect(page.getByTestId('recap-summary')).toBeVisible();
  await passStreak(page);
}

/** After a lesson the streak is celebrated over the recap: moves on to the recap itself. */
export async function passStreak(page: Page) {
  await page.getByTestId('recap-summary').waitFor({ state: 'attached' });
  const intro = page.getByRole('button', { name: 'Voir mon bilan' });
  if (await intro.isVisible()) await intro.click();
  await expect(intro).toHaveCount(0);
}

// ---- Placement test (demo mode) ----

const TEST_ANSWERS = Object.values(DEMO_TEST_BANK)
  .flat()
  .map(({ exercise }) => {
    const e = exercise as { options: string[]; answer?: number; answers?: string[] };
    return { options: e.options, right: e.answers ? e.answers[0]! : e.options[e.answer!]! };
  });

/** Answers the current demo test question and leaves it on its feedback. */
export async function answerTest(page: Page, strategy: Strategy) {
  const main = body(page);
  const type = await main.getAttribute('data-type');
  if (type === 'free_writing') {
    await main.getByRole('textbox').fill('Hej! Jag heter Anna. I går arbetade jag hemma och sedan lagade jag mat.');
  } else {
    const radios = main.getByRole('radio');
    const shown = await radios.allTextContents();
    const item = TEST_ANSWERS.find((a) => a.options.join('|') === shown.join('|'));
    if (!item) throw new Error(`Unknown demo test question with options ${shown.join(', ')}`);
    const index = shown.indexOf(item.right);
    await radios.nth(strategy === 'right' ? index : (index + 1) % shown.length).click();
  }
  await page.getByRole('button', { name: 'Vérifier' }).click();
  await expect(page.getByRole('status')).toBeVisible();
}

/** Answers every question of the current stage, stopping on the feedback of the last one. */
export async function answerStage(page: Page, strategy: Strategy, count = 4) {
  for (let i = 0; i < count; i++) {
    await answerTest(page, strategy);
    if (i < count - 1) {
      const id = (await body(page).getAttribute('data-exercise'))!;
      await page.getByRole('button', { name: 'Continuer' }).click();
      await expect(body(page)).not.toHaveAttribute('data-exercise', id);
    }
  }
}

/** From the recap: unwraps the reward of the day, checks its title when given, and puts it in the collection. */
export async function unwrap(page: Page, title?: string) {
  await page.getByRole('button', { name: /Récupérer ma récompense/ }).click();
  await expect(page.locator('.reward')).toHaveCount(0);
  // The present never stops moving: no waiting for it to hold still.
  await page.getByRole('button', { name: 'Ouvrir le cadeau' }).click({ force: true });
  await expect(page.locator('.unboxed .reward')).toBeVisible();
  if (title) await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Ajouter à ma collection' }).click();
}
