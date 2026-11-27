// Harness driver (program/v1): the harness runs `node /bot/main.ts`
// (node22). Reads every case from /input/cases.json (a JSON array of
// { id, input }), answers each one alone with run() from solve.js, and
// writes /output/answers.json: a JSON array of the answers (the raw
// patch strings), one per case and in the cases' order. Outside a
// container MAKEFUN_INPUT_DIR and MAKEFUN_OUTPUT_DIR stand in for
// /input and /output. Any failure still exits 0.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setFlagsFromString } from 'node:v8';

// V8's incremental marking off, set before solve.js is imported so all
// of its work runs under it.
setFlagsFromString('--no-incremental-marking');

const { run } = await import(new URL('./solve.js', import.meta.url).href);

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

function main() {
  let cases = [];
  try {
    const parsed = JSON.parse(readFileSync(join(INPUT_DIR, 'cases.json'), 'utf8'));
    if (Array.isArray(parsed)) cases = parsed;
  } catch {
    cases = [];
  }
  const answers = [];
  for (const c of cases) {
    let answer = '';
    try {
      const value = run(c && c.input);
      answer = typeof value === 'string' ? value : String(value ?? '');
    } catch {
      answer = '';
    }
    answers.push(answer);
  }
  try {
    mkdirSync(OUTPUT_DIR, { recursive: true });
    writeFileSync(join(OUTPUT_DIR, 'answers.json'), JSON.stringify(answers));
  } catch {
    // Nothing more can be done; the exit code stays 0 either way.
  }
}

try {
  main();
} catch {
  // Swallow everything: the driver must exit 0.
}
process.exit(0);
