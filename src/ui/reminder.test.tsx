import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import { describe, expect, it, vi } from 'vitest';
import { EMPTY_PROFILE } from '../domain/placement';
import { DEFAULT_SETTINGS, type Settings } from '../domain/types';
import { ReminderError } from '../logic/reminders';
import { SettingsScreen, type ReminderControls } from './Settings';

function setup(overrides: Partial<ReminderControls> = {}, initial: Partial<Settings> = {}) {
  const reminder: ReminderControls = {
    supported: true,
    stale: false,
    enable: vi.fn().mockResolvedValue(undefined),
    disable: vi.fn().mockResolvedValue(undefined),
    config: vi.fn().mockResolvedValue('{"v":1,"secret":"config"}'),
    test: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
  const saved: Settings[] = [];
  function Host() {
    const [settings, setSettings] = useState<Settings>({ ...DEFAULT_SETTINGS, ...initial });
    return (
      <SettingsScreen
        settings={settings}
        onChange={(s) => {
          saved.push(s);
          setSettings(s);
        }}
        onReset={() => {}}
        diagnostic={async () => ''}
        profile={EMPTY_PROFILE}
        testInProgress={false}
        onTest={() => {}}
        today="2026-01-05"
        onExport={async () => ({ app: 'autobabbel', version: 1, exportedAt: '', data: {} })}
        onImport={async () => {}}
        reminder={reminder}
      />
    );
  }
  render(<Host />);
  return { reminder, saved };
}

const click = async (name: string | RegExp) => fireEvent.click(await screen.findByRole('button', { name }));
const ON = { reminder: { enabled: true, hour: 19 } };

describe('daily reminder settings', () => {
  it('says so when the browser cannot receive notifications', () => {
    setup({ supported: false });
    expect(screen.getByText('Ce navigateur ne sait pas recevoir de notifications pour cette app.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Activer le rappel' })).toBeNull();
  });

  it('turns on once the device is subscribed, then shows the hour and the steps', async () => {
    const { reminder, saved } = setup();
    await click('Activer le rappel');
    await waitFor(() => expect(saved.at(-1)?.reminder).toEqual({ enabled: true, hour: 19 }));
    expect(reminder.enable).toHaveBeenCalledTimes(1);
    expect((screen.getByLabelText('Heure du rappel') as HTMLSelectElement).value).toBe('19');
    expect(screen.getByText('REMINDER_CONFIG')).toBeTruthy();
  });

  it('stays off and explains when permission is refused', async () => {
    const { saved } = setup({ enable: vi.fn().mockRejectedValue(new ReminderError('Les notifications sont bloquées pour ce site.')) });
    await click('Activer le rappel');
    expect((await screen.findByRole('alert')).textContent).toBe('Les notifications sont bloquées pour ce site.');
    expect(saved).toEqual([]);
  });

  it('saves the chosen hour', async () => {
    const { saved } = setup({}, ON);
    fireEvent.change(screen.getByLabelText('Heure du rappel'), { target: { value: '7' } });
    await waitFor(() => expect(saved.at(-1)?.reminder).toEqual({ enabled: true, hour: 7 }));
    expect(screen.getAllByRole('option')).toHaveLength(24 + 6);
  });

  it('copies the configuration, or shows it when the clipboard is unavailable', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    setup({}, ON);
    await click('Copier la configuration');
    expect((await screen.findByRole('status')).textContent).toContain('Configuration copiée');
    expect(writeText).toHaveBeenCalledWith('{"v":1,"secret":"config"}');
    expect(screen.queryByLabelText('Configuration du rappel')).toBeNull();

    writeText.mockRejectedValue(new Error('denied'));
    await click('Copier la configuration');
    expect(((await screen.findByLabelText('Configuration du rappel')) as HTMLTextAreaElement).value).toBe('{"v":1,"secret":"config"}');
  });

  it('shows a test notification and can be turned off', async () => {
    const { reminder, saved } = setup({}, ON);
    await click('Tester l’affichage');
    await waitFor(() => expect(reminder.test).toHaveBeenCalled());
    await click('Désactiver le rappel');
    await waitFor(() => expect(saved.at(-1)?.reminder.enabled).toBe(false));
    expect(reminder.disable).toHaveBeenCalled();
    expect(await screen.findByRole('button', { name: 'Activer le rappel' })).toBeTruthy();
  });

  it('warns when this phone no longer receives the reminders', () => {
    setup({ stale: true }, ON);
    expect(screen.getByRole('alert').textContent).toContain('ne reçoit plus les rappels');
  });
});

describe('lesson content slider in the settings', () => {
  it('starts in the middle and saves the chosen position', async () => {
    const { saved } = setup();
    const slider = screen.getByRole('slider', { name: 'Contenu des leçons' }) as HTMLInputElement;
    expect([slider.min, slider.max, slider.value]).toEqual(['0', '10', '5']);
    expect(screen.getByTestId('novelty-text').textContent).toContain('Équilibré');
    fireEvent.input(slider, { target: { value: '8' } });
    await waitFor(() => expect(saved.at(-1)?.novelty).toBe(8));
    expect(screen.getByTestId('novelty-text').textContent).toContain('80 % de nouveautés');
  });
});
