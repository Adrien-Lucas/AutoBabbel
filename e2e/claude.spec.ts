import { expect, test, type Page, type Route } from '@playwright/test';
import { body, reload, passStreak, seedStreak, unwrap } from './helpers';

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
  vocabulary: [{ target: 'sol', native: 'soleil' }],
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

/** Answers like the API: as a stream of events when the request asked for one. */
function reply(route: Route, body: Record<string, any> | null, status: number, json: any) {
  if (status !== 200 || !body?.stream || json?.type !== 'message') {
    return route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(json) });
  }
  const text: string = json.content[0]?.text ?? '';
  const half = Math.ceil(text.length / 2);
  const events: [string, unknown][] = [
    ['message_start', { type: 'message_start', message: { ...json, content: [], stop_reason: null } }],
    ...(text ? ([
    ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }],
    ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: text.slice(0, half) } }],
    ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: text.slice(half) } }],
    ['content_block_stop', { type: 'content_block_stop', index: 0 }],
    ] as [string, unknown][]) : []),
    ['message_delta', { type: 'message_delta', delta: { stop_reason: json.stop_reason, stop_sequence: null }, usage: { output_tokens: 10 } }],
    ['message_stop', { type: 'message_stop' }],
  ];
  return route.fulfill({ status: 200, headers: CORS, contentType: 'text/event-stream', body: events.map(([name, data]) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`).join('') });
}

interface Call {
  headers: Record<string, string>;
  body: Record<string, any>;
}

const PLAN = {
  assessment: 'Tu maîtrises les salutations ; on passe à la météo en revoyant « är ».',
  theme: 'La météo',
  objectives: ['Dire le temps qu’il fait'],
  newPoints: ['det är + adjectif'],
  review: ['verbe är : raté 1 fois'],
  difficulty: 'same',
  guidance: 'Un texte libre sur le temps du jour.',
  form: 'decouverte',
  skills: [],
  listen: [],
  memory: { learner: [], teaching: ['Élève motivé, oublie les accents.'], threads: [] },
};

const isPlan = (call: Call) => String(call.body.messages?.[0]?.content).startsWith('Avant d');
const isReward = (call: Call) => String(call.body.messages?.[0]?.content).startsWith('Récompense du jour');
const REWARD = { kind: 'history', title: 'Gustav Vasa', target: 'Gustav Vasa blev kung år 1523.', native: 'Gustave Vasa est devenu roi en 1523.' };
/** Reward requests seen by the mocked API. */
const rewardCalls: Call[] = [];

/**
 * Replaces the Claude API. The reflection that precedes each lesson is
 * answered with PLAN and kept in `plans`, so `calls` holds only the rest.
 */
async function mockApi(
  page: Page,
  respond: (call: Call, index: number) => { status: number; json: unknown },
  plans: Call[] = [],
) {
  const calls: Call[] = [];
  await page.route('https://api.anthropic.com/**', async (route: Route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const call = { headers: await request.allHeaders(), body: request.postDataJSON() };
    if (isPlan(call)) {
      plans.push(call);
      return reply(route, call.body, 200, message(PLAN));
    }
    if (isReward(call)) {
      rewardCalls.push(call);
      return reply(route, call.body, 200, message(REWARD));
    }
    calls.push(call);
    const { status, json } = respond(call, calls.length - 1);
    await reply(route, call.body, status, json);
  });
  return calls;
}

async function setKey(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Réglages' }).click();
  await page.getByLabel('Clé API Claude').fill('sk-ant-test-key');
  await page.getByRole('button', { name: 'Leçon', exact: true }).click();
  await expect(page.getByText(/Aucune IA n’est branchée/)).toHaveCount(0);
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
  expect(lessonCall.body.model).toBe('claude-sonnet-5-6');
  expect(lessonCall.body.fallbacks).toBe('default');
  expect(lessonCall.body.output_config.effort).toBe('high');
  // The lesson format is too large for the API's strict mode: it is described in the request itself.
  expect(lessonCall.body.output_config.format).toBeUndefined();
  expect(lessonCall.body.stream).toBe(true);
  expect(String(lessonCall.body.messages[0].content)).toContain('Réponds uniquement par un objet JSON');
  expect(String(lessonCall.body.messages[0].content)).toContain('word_order');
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
  await passStreak(page);

  await expect(page.getByTestId('recap-summary')).toHaveText('Bilan écrit par Claude.');
  await expect(page.locator('.mistake')).toContainText('Explication de Claude.');
  await expect(page.locator('.mistake')).toContainText('Det är soligt.');
  // Points to rework now come from the rules the answers broke, not from the recap's wording: none here.
  await expect(page.locator('.tag:not(.grade)')).toHaveCount(0);

  expect(calls).toHaveLength(2);
  const recapCall = calls[1]!;
  expect(recapCall.body.model).toBe('claude-haiku-5-5');
  expect(recapCall.body.fallbacks).toBeUndefined();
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
  await passStreak(page);
  await expect(page.getByTestId('recap-summary')).toHaveText('1 bonnes réponses sur 2.');
  await expect(page.getByText(/n’a pas pu être généré/)).toBeVisible();
  await expect(page.locator('.mistake')).toContainText('sol = soleil.');
});

test('the teacher reflects on the whole record before writing each lesson', async ({ page }) => {
  const plans: Call[] = [];
  const calls = await mockApi(page, (call) => ({ status: 200, json: message(isRecap(call) ? RECAP : LESSON) }), plans);
  await setKey(page);
  await page.getByRole('button', { name: 'Générer la leçon' }).click();
  await expect(page.getByText('Le mot du professeur')).toBeVisible();
  await expect(page.locator('.teacher-note')).toContainText('on passe à la météo');

  expect(plans).toHaveLength(1);
  expect(plans[0]!.body.output_config.effort).toBe('high');
  expect(JSON.stringify(plans[0]!.body.output_config.format)).toContain('memory');
  expect(plans[0]!.body.messages[0].content).toContain('"recentLessons": []');
  // The writer gets the plan, not the private notebook.
  const written: string = calls[0]!.body.messages[0].content;
  expect(written).toContain('Un texte libre sur le temps du jour.');
  expect(written).not.toContain('Carnet :');

  await page.getByRole('button', { name: 'Commencer' }).click();
  await page.getByRole('button', { name: 'Continuer' }).click();
  await page.getByRole('radio', { name: 'pluie' }).click();
  await page.getByRole('button', { name: 'Vérifier' }).click();
  await page.getByRole('button', { name: 'Continuer' }).click();
  await page.getByRole('textbox').fill('är');
  await page.getByRole('button', { name: 'Vérifier' }).click();
  await page.getByRole('button', { name: 'Terminer la leçon' }).click();
  await passStreak(page);
  await page.getByRole('button', { name: 'Terminer' }).click();

  // A second lesson the same day: the reflection now reads the first one and its own notebook.
  await page.getByRole('button', { name: 'Nouvelle leçon' }).click();
  await expect(page.getByRole('button', { name: 'Commencer' })).toBeVisible();
  // The fake tutor names the same form again: it is asked once more, then its plan is taken.
  expect(plans).toHaveLength(3);
  const dossier: string = plans[1]!.body.messages[0].content;
  expect(dossier).toContain('"forbiddenForm": "decouverte"');
  expect(dossier).toContain('"lessonsAlreadyDoneToday": 1');
  expect(dossier).toContain('Élève motivé, oublie les accents.');
  expect(dossier).toContain('Leçon venue de Claude');
  expect(dossier).toContain('"given": "pluie"');
  expect(dossier).toContain('Bilan écrit par Claude.');
});

test('the lesson is still written when the reflection fails', async ({ page }) => {
  await page.route('https://api.anthropic.com/**', async (route: Route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const plan = isPlan({ headers: {}, body: request.postDataJSON() });
    await reply(route, request.postDataJSON(), plan ? 400 : 200, plan ? { type: 'error', error: { type: 'invalid_request_error', message: 'nope' } } : message(LESSON));
  });
  await setKey(page);
  await page.getByRole('button', { name: 'Générer la leçon' }).click();
  await expect(page.getByRole('heading', { name: 'Leçon venue de Claude' })).toBeVisible();
  await expect(page.getByText('Le mot du professeur')).toHaveCount(0);
});

const LISTENING_LESSON = {
  ...LESSON,
  title: 'Leçon à l’écoute',
  exercises: [
    { type: 'multiple_choice', prompt: 'Écoute. De quoi parle-t-on ?', options: ['D’un appartement', 'D’un train'], answer: 0, explanation: 'lägenheten = l’appartement.', clip: '213' },
    { type: 'dictation', prompt: 'Écris ce que tu entends', clip: '213', translation: 'Personne n’était dans l’appartement.', explanation: 'Le « ä » est long.' },
    { type: 'dictation', prompt: 'Enregistrement inventé', clip: 'does-not-exist', translation: '', explanation: '' },
  ],
};

test('listening: the AI picks real recordings, the app plays them and corrects a dictation', async ({ page }) => {
  const plans: Call[] = [];
  const calls = await mockApi(page, (call) => ({ status: 200, json: message(isRecap(call) ? RECAP : LISTENING_LESSON) }), plans);
  await setKey(page);
  await page.getByRole('button', { name: 'Générer la leçon' }).click();
  await expect(page.getByRole('heading', { name: 'Leçon à l’écoute' })).toBeVisible();

  // Both calls were offered real recordings with their transcript, short ones at A1.
  const offered = JSON.parse(String(plans[0]!.body.messages[0].content).split('Dossier (JSON) :')[1]!.split('\n\nCe que contient')[0]!).audioClips;
  expect(offered.length).toBe(16);
  // A beginner is offered the easiest sentences there are, by their rated level and not by their length.
  expect(offered.every((c: { level: string }) => ['A1', 'A2', 'B1'].includes(c.level))).toBe(true);
  expect(offered.filter((c: { level: string }) => c.level !== 'B1').length).toBeGreaterThanOrEqual(12);
  const written: string = calls[0]!.body.messages[0].content;
  expect(written).toContain(`"id": "${offered[0].id}"`);
  expect(written).toContain('"dictation"');
  expect(String(calls[0]!.body.messages[0].content)).toContain('"clip"');

  await page.getByRole('button', { name: 'Commencer' }).click();
  // The recording really plays, and nothing shows what is said.
  await expect(body(page)).not.toContainText('lägenheten');
  await page.getByRole('button', { name: 'Écouter' }).click();
  await expect.poll(() => page.locator('audio').evaluate((a: HTMLAudioElement) => a.currentTime)).toBeGreaterThan(0.3);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: 'Lentement' }).click();
  expect(await page.locator('audio').evaluate((a: HTMLAudioElement) => a.playbackRate)).toBe(0.7);

  await page.getByRole('radio', { name: 'D’un appartement' }).click();
  await page.getByRole('button', { name: 'Vérifier' }).click();
  await expect(page.getByRole('status')).toContainText('Tu as entendu : Ingen var i lägenheten.');
  await page.getByRole('button', { name: 'Continuer' }).click();

  await page.getByRole('textbox').fill('Ingen var lägenheten');
  await page.getByRole('button', { name: 'Vérifier' }).click();
  await expect(page.getByRole('status')).toHaveAttribute('data-verdict', 'partial');
  await expect(page.getByRole('status')).toContainText('Personne n’était dans l’appartement.');
  // The exercise on an invented recording was dropped: this was the last one.
  await page.getByRole('button', { name: 'Terminer la leçon' }).click();
  await passStreak(page);
  await expect(page.getByLabel(/^Score : [\d,]+ sur 2$/)).toBeVisible();
  expect(calls[1]!.body.messages[0].content).toContain('Dictée');

  // The recording is not offered again.
  await page.getByRole('button', { name: 'Terminer' }).click();
  await page.getByRole('button', { name: 'Nouvelle leçon' }).click();
  await expect(page.getByRole('button', { name: 'Commencer' })).toBeVisible();
  const again = JSON.parse(String(plans[1]!.body.messages[0].content).split('Dossier (JSON) :')[1]!.split('\n\nCe que contient')[0]!).audioClips;
  expect(again.map((c: { id: string }) => c.id)).not.toContain('213');
});

test('news: the latest Sveriges Radio bulletin is offered, played and questioned from its summary', async ({ page }) => {
  const aired = Date.now() - 20 * 3_600_000;
  const episode = (id: number, at: number, description: string) => ({
    id,
    title: 'Klartext – nyheter på ett enklare sätt',
    description,
    url: `https://www.sverigesradio.se/avsnitt/${id}`,
    publishdateutc: `/Date(${at})/`,
    listenpodfile: { duration: 300, url: `https://static-cdn.sr.se/laddahem/podradio/klartext_${id}.mp3` },
  });
  const summary = 'Årets influensavaccin fungerar sämre än vanligt. Scott är årets tjänstehund.';
  let asked = 0;
  await page.route('https://api.sr.se/**', async (route) => {
    asked++;
    await route.fulfill({
      status: 200,
      headers: CORS,
      contentType: 'application/json',
      body: JSON.stringify({ episodes: [episode(11, aired, summary), episode(10, aired - 7_200_000, summary), episode(9, aired - 86_400_000, 'Elen är dyr just nu. Israel har fått en ny premiärminister.')] }),
    });
  });
  await page.route('https://static-cdn.sr.se/**', (route) => route.fulfill({ path: 'public/audio/sv/213.ogg', contentType: 'audio/ogg' }));

  const NEWS_LESSON = {
    ...LESSON,
    title: 'Les nouvelles du jour',
    exercises: [
      { type: 'note', prompt: 'Avant d’écouter', title: 'Le journal Klartext', body: 'Écoute les cinq minutes en entier.', examples: [] },
      { type: 'multiple_choice', prompt: 'Quel animal est à l’honneur ?', options: ['Un chien', 'Un chat'], answer: 0, explanation: 'tjänstehund = chien de service.', clip: '', news: 'sr-11' },
      { type: 'free_writing', prompt: 'Raconte', instructions: 'Raconte une des nouvelles en suédois.', guidance: [], minWords: 3, clip: '', news: 'sr-11' },
    ],
  };
  const plans: Call[] = [];
  const calls = await mockApi(
    page,
    (call) => {
      if (isRecap(call)) return { status: 200, json: message(RECAP) };
      if (isGrade(call)) return { status: 200, json: message({ verdict: 'correct', corrected: 'Vaccinet fungerar sämre i år.', comments: [] }) };
      return { status: 200, json: message(NEWS_LESSON) };
    },
    plans,
  );
  await setKey(page);
  await page.getByRole('button', { name: 'Générer la leçon' }).click();
  await expect(page.getByRole('heading', { name: 'Les nouvelles du jour' })).toBeVisible();
  expect(asked).toBe(1);

  // The AI was offered the two distinct bulletins with their summaries, not the audio address.
  const dossier: string = plans[0]!.body.messages[0].content;
  expect(dossier).toContain('"id": "sr-11"');
  expect(dossier).toContain('"id": "sr-9"');
  expect(dossier).not.toContain('"id": "sr-10"');
  expect(calls[0]!.body.messages[0].content).toContain(summary);
  expect(calls[0]!.body.messages[0].content).not.toContain('static-cdn');

  await page.getByRole('button', { name: 'Commencer' }).click();
  await page.getByRole('button', { name: 'Continuer' }).click();
  const player = page.locator('[data-listen] audio');
  await expect(player).toHaveAttribute('src', 'https://static-cdn.sr.se/laddahem/podradio/klartext_11.mp3');
  await expect(body(page)).not.toContainText('influensavaccin');
  await player.evaluate((a: HTMLAudioElement) => a.play());
  await expect.poll(() => player.evaluate((a: HTMLAudioElement) => a.currentTime)).toBeGreaterThan(0.3);
  await page.getByRole('radio', { name: 'Un chien' }).click();
  await page.getByRole('button', { name: 'Vérifier' }).click();
  await expect(page.getByRole('status')).toContainText(`Résumé de Sveriges Radio : ${summary}`);
  await page.getByRole('button', { name: 'Continuer' }).click();

  await page.getByRole('textbox').fill('Vaccinet fungerar sämre i år.');
  await page.getByRole('button', { name: 'Vérifier' }).click();
  await expect(page.getByRole('status')).toHaveAttribute('data-verdict', 'correct');
  // The grader knows it only has the summary.
  expect(calls[1]!.body.messages[0].content).toContain(`"newsSummary": "${summary}"`);
  await page.getByRole('button', { name: 'Terminer la leçon' }).click();
  await passStreak(page);
  await page.getByRole('button', { name: 'Terminer' }).click();

  // Next lesson: that bulletin is no longer offered.
  await page.getByRole('button', { name: 'Nouvelle leçon' }).click();
  await expect.poll(() => plans.length).toBeGreaterThanOrEqual(2);
  expect(plans[1]!.body.messages[0].content).not.toContain('"id": "sr-11"');
  expect(plans[1]!.body.messages[0].content).toContain('"id": "sr-9"');
});

const OPEN_LESSON = {
  ...LESSON,
  title: 'Leçon à réponses libres',
  exercises: [
    { type: 'translation', prompt: 'Traduis en suédois', direction: 'to-target', source: 'Il fait beau.', reference: 'Det är soligt.', explanation: 'Det är… = il fait…' },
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

  // A translation is corrected by the small model.
  const gradeCall = calls[1]!;
  expect(gradeCall.body.model).toBe('claude-haiku-5-5');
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
  await passStreak(page);

  await expect(page.getByLabel(/^Score : [\d,]+ sur 2$/)).toBeVisible();
  // Lesson, two gradings, recap. The free text stays with the main model.
  expect(calls).toHaveLength(4);
  expect(calls[2]!.body.model).toBe('claude-sonnet-5-6');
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
  await passStreak(page);

  // The answer kept for later was corrected when the lesson closed.
  await expect(page.getByLabel(/^Score : [\d,]+ sur 2$/)).toBeVisible();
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
  failNextStage = false;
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

const REJECTED = { type: 'error', error: { type: 'invalid_request_error', message: 'output_config.format.schema: too complex' } };

test('a request the API rejects is asked again as plain JSON', async ({ page }) => {
  // Every request in the strict format is refused: the reflection is asked again as plain JSON.
  const bodies: Record<string, any>[] = [];
  await page.route('https://api.anthropic.com/**', async (route: Route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const body = request.postDataJSON();
    bodies.push(body);
    if (body.output_config?.format) return reply(route, body, 400, REJECTED);
    const payload = isPlan({ headers: {}, body }) ? PLAN : LESSON;
    await reply(route, body, 200, { ...message(payload), content: [{ type: 'text', text: `Voici :\n${JSON.stringify(payload)}` }] });
  });
  await setKey(page);
  await page.getByRole('button', { name: 'Générer la leçon' }).click();
  await expect(page.getByRole('heading', { name: 'Leçon venue de Claude' })).toBeVisible();
  await expect(page.getByText('Le mot du professeur')).toBeVisible();
  expect(bodies).toHaveLength(3);
  expect(bodies[0]!.output_config.format.type).toBe('json_schema');
  expect(String(bodies[1]!.messages[0].content)).toContain('Réponds uniquement par un objet JSON');

  await page.getByRole('button', { name: 'Réglages' }).click();
  await page.getByRole('button', { name: 'Copier le diagnostic' }).click();
  await expect(page.getByLabel('Diagnostic')).toHaveValue(/too complex/);
});

test('a rejected request shows the reason given by the API', async ({ page }) => {
  await mockApi(page, () => ({ status: 400, json: REJECTED }));
  await setKey(page);
  await page.getByRole('button', { name: 'Générer la leçon' }).click();
  await expect(page.getByRole('alert')).toHaveText('Erreur du service IA (400) : output_config.format.schema: too complex');
});

test('the reward of the day is written by Claude after the lesson', async ({ page }) => {
  rewardCalls.length = 0;
  await mockApi(page, (call) => ({ status: 200, json: message(isRecap(call) ? RECAP : LESSON) }));
  await setKey(page);
  await seedStreak(page);
  await page.getByRole('button', { name: 'Générer la leçon' }).click();
  await page.getByRole('button', { name: 'Commencer' }).click();
  await page.getByRole('button', { name: 'Continuer' }).click();
  await page.getByRole('radio', { name: 'sol' }).click();
  await page.getByRole('button', { name: 'Vérifier' }).click();
  await page.getByRole('button', { name: 'Continuer' }).click();
  await page.getByRole('textbox').fill('är');
  await page.getByRole('button', { name: 'Vérifier' }).click();
  await page.getByRole('button', { name: 'Terminer la leçon' }).click();
  await passStreak(page);

  // The reward is written while the recap is read, once, and is there when the present is opened.
  await expect.poll(() => rewardCalls.length).toBe(1);
  await unwrap(page, 'Gustav Vasa');
  expect(rewardCalls).toHaveLength(1);
  const prompt = String(rewardCalls[0]!.body.messages[0].content);
  expect(prompt).toContain('faits bien établis');
  expect(rewardCalls[0]!.body.output_config.effort).toBe('low');

  await page.getByRole('button', { name: 'Collection' }).click();
  await expect(page.getByText('Gustav Vasa blev kung år 1523.')).toBeVisible();
});


test('the app in English teaches French: its own lessons, recordings, news and instructions to the AI', async ({ page }) => {
  const plans: Call[] = [];
  const calls = await mockApi(page, () => ({ status: 200, json: message(LESSON) }), plans);
  const fetched: string[] = [];
  page.on('request', (request) => {
    if (/\/(audio|news)\/fr\/index\.json$/.test(request.url())) fetched.push(new URL(request.url()).pathname.replace(/^.*\/(audio|news)\//, '$1/'));
  });
  await page.route('**/news/fr/index.json', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify([
        { id: 'rfi-0123456789', title: 'Journal du jour', date: new Date().toISOString().slice(0, 10), seconds: 600, audio: 'https://example.org/journal.mp3', summary: 'Au sommaire : les élections, la météo et un reportage sur les marchés de Noël.', link: '' },
      ]),
    }),
  );
  await setKey(page);

  // The app's language is chosen in the settings.
  await page.getByRole('button', { name: 'Réglages' }).click();
  await page.getByRole('button', { name: 'English' }).click();
  await page.getByRole('button', { name: 'Lesson', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ready for your Swedish lesson?' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');

  // The language learned is chosen from the bubble in the corner of the home screen.
  await page.getByRole('button', { name: 'Language you’re learning: Swedish. Change' }).click();
  const picker = page.getByRole('dialog');
  await expect(picker.getByTestId('lang-progress-fr')).toHaveText('Not started yet');
  // English is the app's own language: it cannot be learned.
  await expect(picker.getByRole('button', { name: /English/ })).toHaveCount(0);
  await picker.getByRole('button', { name: /French/ }).click();
  await expect(page.getByRole('heading', { name: 'Ready for your French lesson?' })).toBeVisible();
  // The app wears the colours and the logo of the language learned.
  await expect(page.locator('html')).toHaveAttribute('data-learning', 'fr');
  await expect(page.locator('.brand img')).toHaveAttribute('src', './icons/fr.png');
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--blue').trim())).toBe('#2440b3');

  await page.getByRole('button', { name: 'Generate the lesson' }).click();
  await expect(page.getByRole('heading', { name: 'Leçon venue de Claude' })).toBeVisible();
  const system = JSON.stringify(plans[0]!.body.system);
  expect(system).toContain('Tu es un professeur de français pour un anglophone.');
  expect(system).toContain('tout ce qui lui est destiné');
  // French recordings and the French news were offered, not the Swedish ones.
  expect(fetched.sort()).toEqual(['audio/fr/index.json', 'news/fr/index.json']);
  const asked = JSON.stringify(calls[0]!.body.messages);
  expect(asked).toContain('rfi-0123456789');
  expect(asked).toContain('Journal en français facile');
  expect(asked).not.toContain('Klartext');

  // Swedish kept its own space: nothing of the French lesson shows there.
  await page.getByRole('button', { name: 'Language you’re learning: French. Change' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Swedish/ }).click();
  await expect(page.getByRole('heading', { name: 'Ready for your Swedish lesson?' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Leçon venue de Claude' })).toHaveCount(0);
});
