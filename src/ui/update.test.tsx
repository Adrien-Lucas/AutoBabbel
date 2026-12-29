import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UpdateStep } from '../logic/platform';
import { UpdateNotice } from './Home';

afterEach(cleanup);
const update = { name: '0.6', url: 'https://example.org/app.apk' };

describe('update notice', () => {
  it('is a plain link where the app cannot install by itself', () => {
    render(<UpdateNotice update={update} />);
    expect(screen.getByRole('link', { name: 'Mettre à jour' }).getAttribute('href')).toBe(update.url);
  });

  it('downloads on one tap, showing how far it is, then hands over to the installer', async () => {
    let report: (step: UpdateStep) => void = () => undefined;
    const install = vi.fn(async (_url: string, onProgress: (step: UpdateStep) => void) => {
      report = onProgress;
    });
    render(<UpdateNotice update={update} install={install} />);
    fireEvent.click(screen.getByRole('button', { name: 'Mettre à jour' }));
    expect(install).toHaveBeenCalledWith(update.url, expect.any(Function));
    expect(screen.queryByRole('button')).toBeNull();
    await act(() => report({ state: 'downloading', percent: 42, message: '' }));
    expect(screen.getByRole('status').textContent).toContain('42 %');
    // The file is handed to the phone's installer: the rest happens in its window.
    await act(() => report({ state: 'confirm', percent: 100, message: '' }));
    expect(screen.getByRole('status').textContent).toContain('Confirme l’installation');
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Télécharger à la main' })).toBeTruthy();
  });

  it('says so when it fails, and offers to retry or to download by hand', async () => {
    let report: (step: UpdateStep) => void = () => undefined;
    const install = vi.fn(async (_url: string, onProgress: (step: UpdateStep) => void) => {
      report = onProgress;
    });
    render(<UpdateNotice update={update} install={install} />);
    fireEvent.click(screen.getByRole('button', { name: 'Mettre à jour' }));
    await act(() => report({ state: 'failed', percent: 0, message: 'HTTP 404' }));
    expect(screen.getByRole('status').textContent).toContain('HTTP 404');
    expect(screen.getByRole('link', { name: 'Télécharger à la main' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(install).toHaveBeenCalledTimes(2);
  });
});
