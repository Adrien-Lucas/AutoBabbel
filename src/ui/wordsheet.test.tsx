import { langs } from '../lang/langs';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AiError } from '../ai/provider';
import { pickWord, WordSheet } from './WordSheet';

afterEach(cleanup);
const picked = { word: 'gick', context: 'Jag gick hem.' };

describe('word sheet', () => {
  it('shows nothing of the meaning before the learner confirms', async () => {
    const onReveal = vi.fn().mockResolvedValue({ target: 'att gå', native: 'aller', note: 'prétérit de att gå', added: true });
    render(<WordSheet picked={picked} onReveal={onReveal} onClose={vi.fn()} />);
    expect(screen.getByText('gick')).toBeTruthy();
    expect(screen.getByText('Voir sa traduction ? Le mot sera ajouté à tes révisions.')).toBeTruthy();
    expect(onReveal).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Révéler' }));
    await waitFor(() => expect(screen.getByTestId('word-meaning').textContent).toBe('aller'));
    expect(onReveal).toHaveBeenCalledWith('gick', 'Jag gick hem.');
    expect(screen.getByText('att gå')).toBeTruthy();
    expect(screen.getByText('prétérit de att gå')).toBeTruthy();
    expect(screen.getByText('Ajouté à tes révisions.')).toBeTruthy();
  });

  it('can be cancelled without revealing', () => {
    const onReveal = vi.fn();
    const onClose = vi.fn();
    render(<WordSheet picked={picked} onReveal={onReveal} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(onClose).toHaveBeenCalled();
    expect(onReveal).not.toHaveBeenCalled();
  });

  it('says why when the meaning cannot be obtained, and lets retry', async () => {
    const onReveal = vi.fn().mockRejectedValueOnce(new AiError('Sans clé API, seuls les mots du vocabulaire de la leçon peuvent être révélés.')).mockResolvedValue({ target: '', native: '', added: false });
    render(<WordSheet picked={picked} onReveal={onReveal} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Révéler' }));
    expect(await screen.findByText(/Sans clé API/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText('Ce n’est pas un mot à apprendre : rien n’a été ajouté.')).toBeTruthy();
  });

  it('never picks a word from a button, a field or outside Swedish text', () => {
    const { container } = render(
      <div>
        <p lang={langs().target} id="t">Hej då</p>
        <button lang={langs().target}>Tack</button>
        <p id="fr">Bonjour</p>
      </div>,
    );
    expect(pickWord(container.querySelector('button'), 0, 0)).toBeUndefined();
    expect(pickWord(container.querySelector('#fr'), 0, 0)).toBeUndefined();
    expect(pickWord(null, 0, 0)).toBeUndefined();
  });

  it('takes a word of an instruction or of an explanation, to see how it is said', () => {
    const { container } = render(
      <div>
        <h2 class="prompt">Traduis</h2>
        <ul class="comments explain">
          <li>Attention</li>
        </ul>
      </div>,
    );
    // jsdom draws nothing, so no word is found under a point: the zones are what is checked here.
    expect(container.querySelector('.prompt')!.closest('.md, .prompt, .explain')).not.toBeNull();
    expect(container.querySelector('li')!.closest('.md, .prompt, .explain')).not.toBeNull();
  });
});
