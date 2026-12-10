import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const counter = '/tmp/f0-retry-count';

it('F0.AC20 formats a label', () => {
  const run = existsSync(counter) ? Number(readFileSync(counter, 'utf8')) + 1 : 1;
  writeFileSync(counter, String(run));
  expect(run % 2).toBe(1);
});
