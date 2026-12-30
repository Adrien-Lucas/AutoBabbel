import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from './en';
import sv from './sv';

/** Every source file of the app, tests and translations apart. */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'i18n' ? [] : sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.|fixture/.test(name) ? [path] : [];
  });
}

/** The French texts passed to `t(...)` in a file. */
function keys(code: string): string[] {
  const out: string[] = [];
  const call = /(?<![\w.])t\(\s*(?:'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\$]|\\.)*)`)/g;
  for (const m of code.matchAll(call)) out.push((m[1] ?? m[2] ?? m[3] ?? '').replace(/\\(['"`\\])/g, '$1').replace(/\\n/g, '\n'));
  return out;
}

const used = new Map<string, string>();
for (const file of sources('src')) for (const key of keys(readFileSync(file, 'utf8'))) if (!used.has(key)) used.set(key, file);

const marks = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

describe.each([
  ['English', en],
  ['Swedish', sv],
])('%s texts', (_name, dict) => {
  it('translate every text the app shows', () => {
    const missing = [...used].filter(([key]) => !(key in dict)).map(([key, file]) => `${file}: ${key}`);
    expect(missing).toEqual([]);
  });

  it('keep the same {marks} as the French text', () => {
    const broken = Object.entries(dict).filter(([key, value]) => marks(key) !== marks(value)).map(([key]) => key);
    expect(broken).toEqual([]);
  });

  it('are never empty', () => {
    expect(Object.entries(dict).filter(([, value]) => !value.trim()).map(([key]) => key)).toEqual([]);
  });
});
