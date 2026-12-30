import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { describe, expect, it, vi } from 'vitest';
import { DemoProvider } from '../ai/demo';
import { App } from '../app';
import type { NativeBridge, Permissions } from '../logic/platform';
import { missing } from '../logic/platform';
import type { Deps } from '../logic/session';
import { Repo } from '../storage/repo';
import { MemoryStore } from '../storage/store';
import { Setup } from './Setup';

const ALL: Permissions = { notifications: true, battery: true, exactAlarms: true, autostart: false };

function fakeBridge(start: Permissions) {
  let state = { ...start };
  const bridge: NativeBridge = {
    permissions: vi.fn(async () => ({ ...state })),
    askNotifications: vi.fn(async () => void (state = { ...state, notifications: true })),
    askBattery: vi.fn(async () => void (state = { ...state, battery: true })),
    askExactAlarms: vi.fn(async () => void (state = { ...state, exactAlarms: true })),
    openAutostart: vi.fn(async () => undefined),
    schedule: vi.fn(async () => undefined),
    test: vi.fn(async () => undefined),
    prepareNow: vi.fn(async () => undefined),
    icon: vi.fn(async () => undefined),
    http: vi.fn(async () => ({ status: 200, body: {} })),
    share: vi.fn(async () => undefined),
    update: vi.fn(async () => undefined),
    diary: vi.fn(async () => ({ phone: '', events: [] })),
  };
  return bridge;
}

describe('what is still to allow', () => {
  it('lists the missing permissions in the order to grant them', () => {
    expect(missing(ALL, false)).toEqual([]);
    expect(missing({ notifications: false, battery: false, exactAlarms: false, autostart: true }, false)).toEqual(['notifications', 'exactAlarms', 'battery', 'autostart']);
    // The maker's autostart screen cannot be read: the learner's word is taken.
    expect(missing({ ...ALL, autostart: true }, true)).toEqual([]);
  });
});

describe('permissions guide', () => {
  it('asks for each missing permission and shows it granted', async () => {
    localStorage.clear();
    const bridge = fakeBridge({ notifications: false, battery: false, exactAlarms: true, autostart: true });
    const onClose = vi.fn();
    render(<Setup bridge={bridge} onClose={onClose} />);
    await screen.findByText('Notifications');
    expect(screen.getByRole('button', { name: 'Plus tard' })).toBeTruthy();
    expect(document.querySelector('[data-step="exactAlarms"]')!.getAttribute('data-ok')).toBe('true');

    fireEvent.click(document.querySelector('[data-step="notifications"] button')!);
    await waitFor(() => expect(document.querySelector('[data-step="notifications"]')!.getAttribute('data-ok')).toBe('true'));
    fireEvent.click(document.querySelector('[data-step="battery"] button')!);
    await waitFor(() => expect(document.querySelector('[data-step="battery"]')!.getAttribute('data-ok')).toBe('true'));
    expect(bridge.askBattery).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le réglage' }));
    expect(bridge.openAutostart).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'C’est fait' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Tout est prêt' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('looks again when the app comes back from a system screen', async () => {
    const bridge = fakeBridge({ ...ALL, battery: false });
    render(<Setup bridge={bridge} onClose={vi.fn()} />);
    await screen.findByText('Batterie sans restriction');
    const before = (bridge.permissions as ReturnType<typeof vi.fn>).mock.calls.length;
    fireEvent(window, new Event('focus'));
    await waitFor(() => expect((bridge.permissions as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThan(before));
  });
});

describe('inside the Android app', () => {
  const NOW = new Date(2027, 0, 4, 6, 0, 0);
  async function open(bridge: NativeBridge, settings: object = {}) {
    const repo = new Repo(new MemoryStore());
    await repo.saveSettings({ ...(await repo.loadSettings()), ...settings });
    const deps: Deps = { repo, provider: () => new DemoProvider(0), now: () => NOW, native: () => Promise.resolve(bridge) };
    render(<App deps={deps} />);
    await screen.findByRole('button', { name: 'Générer la leçon' });
    return repo;
  }

  it('opens the guide when something is missing, and not otherwise', async () => {
    await open(fakeBridge({ ...ALL, notifications: false }));
    expect(await screen.findByRole('dialog', { name: 'Autorisations de l’app' })).toBeTruthy();
  });

  it('plans the reminders on the phone at the chosen hour, and none when they are off', async () => {
    const off = fakeBridge(ALL);
    await open(off);
    await waitFor(() => expect(off.schedule).toHaveBeenCalledWith([]));
    expect(screen.queryByRole('dialog', { name: 'Autorisations de l’app' })).toBeNull();

    const on = fakeBridge(ALL);
    await open(on, { reminder: { enabled: true, hour: 7 }, breakDays: [2] });
    await waitFor(() => expect(on.schedule).toHaveBeenCalled());
    const dates = (on.schedule as ReturnType<typeof vi.fn>).mock.calls.at(-1)![0] as Date[];
    // Monday 7:00 first, Tuesday is a day off.
    expect(dates[0]).toEqual(new Date(2027, 0, 4, 7, 0, 0));
    expect(dates[1]).toEqual(new Date(2027, 0, 6, 7, 0, 0));
  });
});

describe('update notice', () => {
  it('links to the newer app', async () => {
    const { UpdateNotice } = await import('./Home');
    render(<UpdateNotice update={{ name: '0.12', url: 'https://example.test/app/android/autobabbel.apk' }} />);
    expect(screen.getByText('Nouvelle version 0.12 disponible.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Mettre à jour' }).getAttribute('href')).toBe('https://example.test/app/android/autobabbel.apk');
  });
});
