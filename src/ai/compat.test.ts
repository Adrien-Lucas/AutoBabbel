import { describe, expect, it, vi } from 'vitest';
import { CompatProvider, DEEPSEEK, OPENAI, pickModel, type Http } from './compat';

const WORD = { word: 'hund', sentence: 'Jag har en hund.', level: 'A1' } as never;

function service(models: string[], answer: { status: number; body: unknown }) {
  const http = vi.fn<Http>(async (method) => (method === 'GET' ? { status: 200, body: { data: models.map((id) => ({ id })) } } : answer));
  return http;
}
const reply = (content: string, finish = 'stop') => ({ status: 200, body: { choices: [{ finish_reason: finish, message: { content } }] } });

describe('model choice', () => {
  it('takes the first preferred model the key can use, else the first preference', () => {
    expect(pickModel(['a', 'b', 'c'], ['x', 'c', 'b'])).toBe('b');
    expect(pickModel(['a', 'b'], [])).toBe('a');
  });
});

describe('ChatGPT and DeepSeek', () => {
  it('asks the small model for a touched word, with the key and a JSON answer', async () => {
    const http = service(['deepseek-flash', 'deepseek-pro'], reply('{"meaning":"chien"}'));
    const provider = new CompatProvider(DEEPSEEK, 'sk-test', http);
    expect(provider.name).toBe('deepseek');
    expect(await provider.explainWord(WORD)).toEqual({ meaning: 'chien' });
    const [method, url, headers, body] = http.mock.calls.at(-1)!;
    expect([method, url]).toEqual(['POST', 'https://api.deepseek.com/chat/completions']);
    expect(headers.Authorization).toBe('Bearer sk-test');
    const sent = body as { model: string; response_format: unknown; messages: { role: string; content: string }[] };
    expect(sent.model).toBe('deepseek-flash');
    expect(sent.response_format).toEqual({ type: 'json_object' });
    expect(sent.messages.map((m) => m.role)).toEqual(['system', 'user']);
    expect(sent.messages[1]!.content).toContain('hund');
    expect(sent.messages[1]!.content).toContain('JSON');
  });

  it('asks the larger model for corrections except translations, and lists the models only once', async () => {
    const http = service(['gpt-6-luna', 'gpt-6.1-terra'], reply('Voici : {"verdict":"correct"}'));
    const provider = new CompatProvider(OPENAI, 'sk-test', http);
    expect(await provider.gradeAnswer({ type: 'free_writing', answer: 'x' } as never)).toEqual({ verdict: 'correct' });
    await provider.gradeAnswer({ type: 'translation', answer: 'x' } as never);
    await provider.explainWord(WORD);
    const posts = http.mock.calls.filter((c) => c[0] === 'POST').map((c) => (c[3] as { model: string }).model);
    // A translation goes to the small model, like a touched word.
    expect(posts).toEqual(['gpt-6.1-terra', 'gpt-6-luna', 'gpt-6-luna']);
    expect(http.mock.calls.filter((c) => c[0] === 'GET')).toHaveLength(1);
    expect(http.mock.calls[0]![1]).toBe('https://api.openai.com/v1/models');
  });

  it('explains failures in French', async () => {
    const ask = (answer: { status: number; body: unknown }) => new CompatProvider(OPENAI, 'k', service([], answer)).explainWord(WORD);
    await expect(ask({ status: 401, body: {} })).rejects.toThrow('Clé API refusée');
    await expect(ask({ status: 402, body: {} })).rejects.toThrow('crédit');
    await expect(ask({ status: 429, body: { error: { message: 'You exceeded your current quota' } } })).rejects.toThrow('You exceeded your current quota');
    await expect(ask({ status: 404, body: { error: { message: 'model not found' } } })).rejects.toThrow('Erreur du service IA (404) : model not found');
    await expect(ask(reply('{"a":', 'length'))).rejects.toThrow('coupée');
    await expect(ask(reply('', 'content_filter'))).rejects.toThrow('refusé');
    await expect(ask(reply('pas de json'))).rejects.toThrow('inutilisable');
    const offline: Http = async (method) => {
      if (method === 'GET') throw new Error('offline');
      throw new TypeError('Failed to fetch');
    };
    await expect(new CompatProvider(OPENAI, 'k', offline).explainWord(WORD)).rejects.toThrow('Connexion impossible');
  });
});
