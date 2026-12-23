import { createHash } from 'node:crypto';
// Guards on what this public repository contains: no internal name, no other contact address, crypto shown first.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SKIP = new Set(['node_modules', 'dist', '.git', 'package-lock.json', 'OPEN_QUESTIONS.md']);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (SKIP.has(name)) return [];
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

const ALL = files(ROOT).filter((f) => !f.endsWith('repo.test.ts'));
const read = (f: string): string => readFileSync(f, 'utf8');

// Internal names are checked by their SHA-256 fingerprint, so this public file never spells them out.
const FORBIDDEN_FINGERPRINTS = new Set<string>(["7f9f0fee24a32d38","32c002a10b29b0e3","e0cdb825437213f3","6fc5dc837b912078","697e7458abc07661","e112c4b7454aa135","95a5bde3268419e6","cb4043b2b7f31179","7584adda721543c1","795e3469e8c7cb05"]);
const fingerprint = (w: string): string => createHash('sha256').update(w).digest('hex').slice(0, 16);
const forbiddenWords = (text: string): string[] =>
  (text.toLowerCase().match(/[a-z0-9]+(?:\.[a-z0-9]+)*/g) ?? []).filter((w) => FORBIDDEN_FINGERPRINTS.has(fingerprint(w)));

describe('repository', () => {
  it('names no payment provider or internal service', () => {
    for (const f of ALL) expect(forbiddenWords(read(f)), relative(ROOT, f)).toEqual([]);
  });

  it('uses hi@kemypay.com as the only contact address', () => {
    for (const f of ALL) {
      const emails = read(f).match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/g) ?? [];
      for (const email of emails) expect(email, relative(ROOT, f)).toBe('hi@kemypay.com');
    }
  });

  it('contains no real-looking key', () => {
    for (const f of ALL) expect(read(f), relative(ROOT, f)).not.toMatch(/\b(sk|pk)_(live|test)_[A-Za-z0-9]{20,}\b/);
  });

  it('shows crypto before mobile money in the README', () => {
    const readme = read(join(ROOT, 'README.md'));
    expect(readme.indexOf('payWithCrypto')).toBeLessThan(readme.indexOf('payWithMobileMoney'));
    expect(readme).not.toMatch(/diaspora/i);
  });
});
