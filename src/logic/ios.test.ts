import { afterEach, describe, expect, it, vi } from 'vitest';
import { installLater, isIos, playsOpus, shouldInstall } from './ios';
import { shareFile } from './ios-share';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const as = (userAgent: string, more: Record<string, unknown> = {}) => {
  vi.stubGlobal('navigator', { userAgent, maxTouchPoints: 0, ...more });
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('on an iPhone', () => {
  it('knows an iPhone, and an iPad that calls itself a Mac', () => {
    as(IPHONE);
    expect(isIos()).toBe(true);
    as('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', { maxTouchPoints: 5 });
    expect(isIos()).toBe(true);
    as('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15');
    expect(isIos()).toBe(false);
    as('Mozilla/5.0 (Android 13; Mobile; rv:162.0) Gecko/162.0 Firefox/162.0');
    expect(isIos()).toBe(false);
  });

  it('asks to install from a browser tab, until told later, and never from the Home Screen', () => {
    as(IPHONE);
    expect(shouldInstall()).toBe(true);
    installLater();
    expect(shouldInstall()).toBe(false);
    localStorage.clear();
    as(IPHONE, { standalone: true });
    expect(shouldInstall()).toBe(false);
    as('Mozilla/5.0 (Android 13; Mobile; rv:162.0) Gecko/162.0 Firefox/162.0');
    expect(shouldInstall()).toBe(false);
  });

  it('does without the recordings only on an iPhone that cannot read them', () => {
    const can = vi.spyOn(HTMLMediaElement.prototype, 'canPlayType');
    can.mockReturnValue('');
    as('Mozilla/5.0 (Android 13; Mobile; rv:162.0) Gecko/162.0 Firefox/162.0');
    expect(playsOpus()).toBe(true);
    as(IPHONE);
    expect(playsOpus()).toBe(false);
    can.mockReturnValue('probably');
    expect(playsOpus()).toBe(true);
  });

  it('hands a backup to the share sheet, and tells a closed sheet from a missing one', async () => {
    const share = vi.fn(async () => undefined);
    as(IPHONE, { share, canShare: () => true });
    expect(await shareFile('a.json', '{}', 'application/json')).toBe(true);
    const sent = (share.mock.calls[0] as unknown as [{ files: File[] }])[0].files[0]!;
    expect(sent.name).toBe('a.json');

    share.mockRejectedValueOnce(Object.assign(new Error('closed'), { name: 'AbortError' }));
    expect(await shareFile('a.json', '{}', 'application/json')).toBe('cancelled');
    share.mockRejectedValueOnce(Object.assign(new Error('no'), { name: 'NotAllowedError' }));
    expect(await shareFile('a.json', '{}', 'application/json')).toBe(false);

    as(IPHONE, { share, canShare: () => false });
    expect(await shareFile('a.json', '{}', 'application/json')).toBe(false);
    as('Mozilla/5.0 (Android 13; Mobile; rv:162.0) Gecko/162.0 Firefox/162.0', { share, canShare: () => true });
    expect(await shareFile('a.json', '{}', 'application/json')).toBe(false);
  });
});
