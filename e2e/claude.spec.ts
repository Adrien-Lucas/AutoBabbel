import { expect, test, type Page, type Route } from '@playwright/test';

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
  expect(lessonCall.headers['authorization']).toBe('Bearer sk-ant-test-key');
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
