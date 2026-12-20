import { expect, test, type Page, type Route } from '@playwright/test';
import { reload } from './helpers';

// The real Claude code path runs in the browser; only the network is replaced.
test.use({ serviceWorkers: 'block' });

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
};

const LESSON = {
  title: 'Leçon venue de Claude',
  theme: 'La météo',
  objectives: ['Parler du temps qu’il fait'],
  topics: ['météo'],
  vocabulary: [{ sv: 'sol', fr: 'soleil' }],
  exercises: [
    { type: 'note', prompt: 'À retenir', title: 'Le temps', body: 'Det är soligt = il fait beau.', examples: [] },
    { type: 'multiple_choice', prompt: 'Que veut dire « sol » ?', options: ['soleil', 'pluie'], answer: 0, explanation: 'sol = soleil.' },
    { type: 'hologram', prompt: 'Type inconnu de l’app' },
    { type: 'fill_blank', prompt: 'Complète', sentence: 'Det ___ soligt.', answers: ['är'], translation: 'Il fait beau.', explanation: 'är = est.' },
  ],
};

const RECAP = {
  summary: 'Bilan écrit par Claude.',
  mistakes: [{ exerciseId: 'e3', explanation: 'Explication de Claude.' }],
  advice: ['Conseil de Claude.'],
  weakPoints: ['verbe är'],
};

function message(payload: unknown) {
  return {
    id: 'msg_test',
    type: 'message',
    role: 'assistant',
    model: 'claude-opus-5-5',
    content: [{ type: 'text', text: JSON.stringify(payload) }],
    stop_reason: 'end_turn',
    stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 10 },
  };
}

interface Call {
  headers: Record<string, string>;
  body: Record<string, any>;
}

async function mockApi(page: Page, respond: (call: Call, index: number) => { status: number; json: unknown }) {
  const calls: Call[] = [];
  await page.route('https://api.anthropic.com/**', async (route: Route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const call = { headers: await request.allHeaders(), body: request.postDataJSON() };
    calls.push(call);
    const { status, json } = respond(call, calls.length - 1);
    await route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(json) });
  });
  return calls;
}

async function setKey(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Réglages' }).click();
  await page.getByLabel('Clé API Claude').fill('sk-ant-test-key');
  await page.getByRole('button', { name: 'Leçon', exact: true }).click();
  await expect(page.getByText(/Mode démo/)).toHaveCount(0);
}

const isRecap = (call: Call) => JSON.stringify(call.body.messages).includes('vient de terminer');

test('lesson and recap come from the Claude API when a key is set', async ({ page }) => {
  const calls = await mockApi(page, (call) => ({ status: 200, json: message(isRecap(call) ? RECAP : LESSON) }));
  await setKey(page);

  await page.getByRole('button', { name: 'Générer la leçon' }).click();
  await expect(page.getByRole('heading', { name: 'Leçon venue de Claude' })).toBeVisible();

  const lessonCall = calls[0]!;
  expect(lessonCall.headers['x-api-key']).toBe('sk-ant-test-key');
  expect(lessonCall.headers['anthropic-dangerous-direct-browser-access']).toBe('true');
  expect(lessonCall.headers['anthropic-beta']).toContain('server-side-fallback-2026-07-01');
  expect(lessonCall.body.model).toBe('claude-opus-5-5');
  expect(lessonCall.body.fallbacks).toBe('default');
  expect(lessonCall.body.output_config.effort).toBe('medium');
  expect(lessonCall.body.output_config.format.type).toBe('json_schema');
  expect(JSON.stringify(lessonCall.body.output_config.format)).toContain('word_order');
  expect(lessonCall.body.system).toContain('professeur de suédois');
  expect(lessonCall.body.messages[0].content).toContain('"level": "A1"');
  // No sampling or thinking parameters the model would reject.
  expect(lessonCall.body.temperature).toBeUndefined();
  expect(lessonCall.body.thinking).toBeUndefined();

  // The unknown « hologram » exercise is skipped: note, question, fill = 3 screens.
  await page.getByRole('button', { name: 'Commencer' }).click();
  await page.getByRole('button', { name: 'Continuer' }).click();
  await page.getByRole('radio', { name: 'soleil' }).click();
  await page.getByRole('button', { name: 'Vérifier' }).click();
  await page.getByRole('button', { name: 'Continuer' }).click();
  await page.getByRole('textbox').fill('ar');
  await page.getByRole('button', { name: 'Vérifier' }).click();
  await expect(page.getByRole('status')).toHaveAttribute('data-verdict', 'accent');
  await page.getByRole('button', { name: 'Terminer la leçon' }).click();

  await expect(page.getByTestId('recap-summary')).toHaveText('Bilan écrit par Claude.');
  await expect(page.locator('.mistake')).toContainText('Explication de Claude.');
  await expect(page.locator('.mistake')).toContainText('Det är soligt.');
  await expect(page.locator('.tag')).toHaveText('verbe är');

  expect(calls).toHaveLength(2);
  const recapCall = calls[1]!;
  expect(recapCall.body.output_config.effort).toBe('low');
  expect(recapCall.body.messages[0].content).toContain('"verdict": "accent"');
});

test('a rejected key shows a clear error and nothing is stored', async ({ page }) => {
  let reject = true;
  await mockApi(page, () =>
    reject
      ? { status: 401, json: { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } } }
      : { status: 200, json: message(LESSON) },
  );
  await setKey(page);
  await page.getByRole('button', { name: 'Générer la leçon' }).click();
  await expect(page.getByRole('alert')).toHaveText('Clé API refusée. Vérifie-la dans les réglages.');

  await page.getByRole('button', { name: 'Historique' }).click();
  await expect(page.getByText('Aucune leçon pour l’instant')).toBeVisible();

  reject = false;
  await page.getByRole('button', { name: 'Leçon', exact: true }).click();
  await page.getByRole('button', { name: 'Réessayer' }).click();
  await expect(page.getByRole('heading', { name: 'Leçon venue de Claude' })).toBeVisible();
});

test('an unusable answer is retried once, then reported', async ({ page }) => {
  const calls = await mockApi(page, () => ({ status: 200, json: message({ title: 'Vide', exercises: [] }) }));
  await setKey(page);
  await page.getByRole('button', { name: 'Générer la leçon' }).click();
  await expect(page.getByRole('alert')).toHaveText('L’IA a renvoyé une leçon inutilisable. Réessaie.');
  expect(calls).toHaveLength(2);
});

test('a refusal is reported as such', async ({ page }) => {
  await mockApi(page, () => ({ status: 200, json: { ...message({}), content: [], stop_reason: 'refusal' } }));
  await setKey(page);
  await page.getByRole('button', { name: 'Générer la leçon' }).click();
  await expect(page.getByRole('alert')).toHaveText('L’IA a refusé de répondre à cette demande.');
});

test('the recap falls back to a local one when the API fails after the lesson', async ({ page }) => {
  await mockApi(page, (call) =>
    isRecap(call)
      ? { status: 400, json: { type: 'error', error: { type: 'invalid_request_error', message: 'nope' } } }
      : { status: 200, json: message(LESSON) },
  );
  await setKey(page);
  await page.getByRole('button', { name: 'Générer la leçon' }).click();
  await page.getByRole('button', { name: 'Commencer' }).click();
  await page.getByRole('button', { name: 'Continuer' }).click();
  await page.getByRole('radio', { name: 'pluie' }).click();
  await page.getByRole('button', { name: 'Vérifier' }).click();
  await page.getByRole('button', { name: 'Continuer' }).click();
  await page.getByRole('textbox').fill('är');
  await page.getByRole('button', { name: 'Vérifier' }).click();
  await page.getByRole('button', { name: 'Terminer la leçon' }).click();
  await expect(page.getByTestId('recap-summary')).toHaveText('1 bonnes réponses sur 2.');
  await expect(page.getByText(/n’a pas pu être généré/)).toBeVisible();
  await expect(page.locator('.mistake')).toContainText('sol = soleil.');
});

const OPEN_LESSON = {
  ...LESSON,
  title: 'Leçon à réponses libres',
  exercises: [
    { type: 'translation', prompt: 'Traduis en suédois', direction: 'fr-sv', source: 'Il fait beau.', reference: 'Det är soligt.', explanation: 'Det är… = il fait…' },
    { type: 'free_writing', prompt: 'À toi d’écrire', instructions: 'Décris le temps qu’il fait.', guidance: ['Det är'], minWords: 3 },
  ],
};

const isGrade = (call: Call) => JSON.stringify(call.body.messages).includes('Corrige la réponse');

test('open answers are sent to Claude for grading', async ({ page }) => {
  const calls = await mockApi(page, (call) => {
    if (isRecap(call)) return { status: 200, json: message(RECAP) };
    if (!isGrade(call)) return { status: 200, json: message(OPEN_LESSON) };
    const partial = { verdict: 'partial', corrected: 'Det är fint väder.', comments: ['« väder » est un mot en ett : fint, pas fin.'] };
    const good = { verdict: 'correct', corrected: 'Det är soligt idag.', comments: ['Essaie d’ajouter la température.'] };
    return { status: 200, json: message(call.body.messages[0].content.includes('"type": "free_writing"') ? good : partial) };
  });
  await setKey(page);
  await page.getByRole('button', { name: 'Générer la leçon' }).click();
  await page.getByRole('button', { name: 'Commencer' }).click();

  // Another wording than the model answer: only the AI can judge it.
  await page.getByRole('textbox').fill('Det är fin väder.');
  await page.getByRole('button', { name: 'Vérifier' }).click();
  await expect(page.getByRole('status')).toHaveAttribute('data-verdict', 'partial');
  await expect(page.getByRole('status')).toContainText('Bonne réponse : Det är fint väder.');
  await expect(page.getByRole('status')).toContainText('fint, pas fin');

  const gradeCall = calls[1]!;
  expect(gradeCall.body.model).toBe('claude-opus-5-5');
  expect(gradeCall.body.output_config.effort).toBe('low');
  expect(JSON.stringify(gradeCall.body.output_config.format)).toContain('verdict');
  const prompt: string = gradeCall.body.messages[0].content;
  expect(prompt).toContain('"answer": "Det är fin väder."');
  expect(prompt).toContain('"reference": "Det är soligt."');
  expect(prompt).toContain('"level": "A1"');

  await page.getByRole('button', { name: 'Continuer' }).click();
  await page.getByRole('textbox').fill('Det är soligt idag.');
  await page.getByRole('button', { name: 'Vérifier' }).click();
  await expect(page.getByRole('status')).toHaveAttribute('data-verdict', 'correct');
  await expect(page.getByRole('status')).toContainText('Essaie d’ajouter la température.');
  await expect(page.getByRole('status')).not.toContainText('Version corrigée');
  await page.getByRole('button', { name: 'Terminer la leçon' }).click();

  await expect(page.getByLabel('Score : 1 sur 2')).toBeVisible();
  // Lesson, two gradings, recap.
  expect(calls).toHaveLength(4);
  expect(calls[3]!.body.messages[0].content).toContain('fint, pas fin');
});

test('the exact model answer is accepted without calling Claude', async ({ page }) => {
  const calls = await mockApi(page, () => ({ status: 200, json: message(OPEN_LESSON) }));
  await setKey(page);
  await page.getByRole('button', { name: 'Générer la leçon' }).click();
  await page.getByRole('button', { name: 'Commencer' }).click();
  await page.getByRole('textbox').fill('det är soligt');
  await page.getByRole('button', { name: 'Vérifier' }).click();
  await expect(page.getByRole('status')).toHaveAttribute('data-verdict', 'correct');
  expect(calls).toHaveLength(1);
});

test('when Claude cannot grade, the answer can be retried or kept for later', async ({ page }) => {
  let down = true;
  await mockApi(page, (call) => {
    if (isRecap(call)) return { status: 200, json: message(RECAP) };
    if (!isGrade(call)) return { status: 200, json: message(OPEN_LESSON) };
    return down
      ? { status: 400, json: { type: 'error', error: { type: 'invalid_request_error', message: 'nope' } } }
      : { status: 200, json: message({ verdict: 'wrong', corrected: 'Det är soligt.', comments: ['Contresens.'] }) };
  });
  await setKey(page);
  await page.getByRole('button', { name: 'Générer la leçon' }).click();
  await page.getByRole('button', { name: 'Commencer' }).click();

  await page.getByRole('textbox').fill('Det regnar.');
  await page.getByRole('button', { name: 'Vérifier' }).click();
  await expect(page.getByRole('alert')).toContainText('La correction n’a pas pu se faire');
  await page.getByRole('button', { name: 'Corriger plus tard' }).click();
  await expect(page.getByRole('status')).toHaveAttribute('data-verdict', 'pending');

  // Reloading keeps the saved answer.
  await reload(page);
  await page.getByRole('button', { name: 'Continuer' }).click();
  await expect(page.getByRole('textbox')).toHaveValue('Det regnar.');
  await expect(page.getByRole('status')).toHaveAttribute('data-verdict', 'pending');
  await page.getByRole('button', { name: 'Continuer' }).click();

  await page.getByRole('textbox').fill('Det är kallt.');
  await page.getByRole('button', { name: 'Vérifier' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  down = false;
  await page.getByRole('button', { name: 'Réessayer' }).click();
  await expect(page.getByRole('status')).toHaveAttribute('data-verdict', 'wrong');
  await page.getByRole('button', { name: 'Terminer la leçon' }).click();

  // The answer kept for later was corrected when the lesson closed.
  await expect(page.getByLabel('Score : 0 sur 2')).toBeVisible();
  await expect(page.locator('.mistake')).toHaveCount(2);
  await expect(page.getByText(/pas pu être corrigée/)).toHaveCount(0);
});

// ---- Placement test ----

const stage = (prefix: string, level: string) => ({
  questions: [1, 2].map((n) => ({
    level,
    skill: 'grammar',
    exercise: { type: 'multiple_choice', prompt: `${prefix} question ${n}`, options: ['juste', 'faux'], answer: 0, explanation: '' },
  })),
});

test('the placement test is written and rated by Claude, and a failure can be retried', async ({ page }) => {
  let failNextStage = false;
  const calls = await mockApi(page, (call) => {
    const prompt: string = call.body.messages[0].content;
    if (prompt.includes('vient de terminer un test de niveau')) {
      return {
        status: 200,
        json: message({
          level: 'B1',
          justification: 'Tu maîtrises les bases, la subordonnée te freine encore.',
          skills: { grammar: 'B1', vocabulary: 'B2', reading: 'B1', writing: 'A2' },
        }),
      };
    }
    if (failNextStage) {
      failNextStage = false;
      return { status: 400, json: { type: 'error', error: { type: 'invalid_request_error', message: 'nope' } } };
    }
    const target = JSON.parse(prompt.slice(prompt.indexOf('{'), prompt.indexOf('\n\nConsignes'))).targetLevel;
    return { status: 200, json: message(stage(`Étape ${target}`, target)) };
  });
  await setKey(page);
  await page.getByRole('button', { name: 'Passer le test' }).click();

  const answerBoth = async (lastButton: string) => {
    for (const [i, name] of ['Continuer', lastButton].entries()) {
      await expect(page.getByRole('heading', { name: `question ${i + 1}` })).toBeVisible();
      await page.getByRole('radio', { name: 'juste' }).click();
      await page.getByRole('button', { name: 'Vérifier' }).click();
      await page.getByRole('button', { name }).click();
    }
  };

  // Stage 1 at A2; a perfect score aims stage 2 two levels up.
  await expect(page.getByRole('heading', { name: 'Étape A2 question 1' })).toBeVisible();
  failNextStage = true;
  await answerBoth('Étape suivante');
  await expect(page.getByRole('alert')).toContainText('Erreur du service IA');
  await page.getByRole('button', { name: 'Réessayer' }).click();
  await expect(page.getByRole('heading', { name: 'Étape B2 question 1' })).toBeVisible();
  await answerBoth('Étape suivante');
  await expect(page.getByRole('heading', { name: 'Étape C2 question 1' })).toBeVisible();
  await answerBoth('Voir mon niveau');

  await expect(page.getByLabel('Ton niveau : B1')).toBeVisible();
  await expect(page.getByText('la subordonnée te freine encore')).toBeVisible();
  await expect(page.getByText(/Estimation calculée/)).toHaveCount(0);

  const stages = calls.filter((c) => c.body.messages[0].content.startsWith('Écris l\'étape'));
  expect(stages.length).toBeGreaterThanOrEqual(3);
  expect(stages.at(-1)!.body.messages[0].content).toContain('"withFreeWriting": true');
  expect(calls.at(-1)!.body.output_config.format.schema.required).toEqual(['level', 'justification', 'skills']);
});
