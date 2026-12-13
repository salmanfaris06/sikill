import type { Indicator, Task } from './model';

// Classify the user's request, never an injected skill body or the assistant's reply.
export function taskKind(request: string): Task['kind'] {
  const docs = /\b(?:docs?|documentation|document|dokumentasi(?:kan)?|readme|changelog)\b/i.test(request);
  const review = /\b(?:review|audit|tinjau|ulas|ulasan|periksa kode)\b/i.test(request);
  const bug = /\b(?:bug|fix|debug|repair|broken|crash|error|perbaiki|betulkan|benahi|rusak|galat|gagal)\b/i.test(request);
  const feature = /\b(?:fitur|feature|implement(?:asi(?:kan)?)?|tambahkan|tambah|add)\b/i.test(request)
    || (!docs && /\b(?:buat(?:kan)?|build|create)\b/i.test(request));
  if (Number(docs) + Number(review) + Number(bug) + Number(feature) !== 1) return null;
  return docs ? 'docs' : review ? 'review' : bug ? 'bug' : 'feature';
}

// Only explicit feedback on the previous answer. A new request or silence is not approval.
export function feedback(request: string): boolean | undefined {
  const reply = request.trim().replace(/^(?:no|tidak|bukan|maaf|sorry)[,.!]\s*/i, '');
  const id = reply.replace(/^(?:(?:jawaban|solusi|perbaikan|hasil|kode|perubahan)(?:mu|nya)?(?: (?:tadi|sebelumnya|kamu|anda|itu|ini))?|ini|itu) /i, '');
  if ((id !== reply || /^masih /i.test(id))
    && /^(?:masih )?(?:salah|keliru|gagal|error|rusak|tidak (?:benar|sesuai|berfungsi|jalan)|belum (?:benar|sesuai|berhasil|jalan))\b/i.test(id)) return true;
  if (/^(?:bukan (?:itu|ini) yang (?:saya|aku) minta|(?:kamu|anda) salah)\b/i.test(reply)) return true;
  if (/^(?:sekarang )?sudah (?:benar|sesuai|berhasil|berfungsi|beres)\b/i.test(id)) return false;

  const en = reply.replace(/^(?:(?:your|the) (?:previous |last )?(?:answer|fix|solution|change|code|response)|that|this|it) /i, '');
  if (en !== reply) {
    if (/^(?:(?:is |was )?(?:still )?(?:wrong|incorrect|broken|fails?|failed|not working)|(?:still )?(?:did not|does not|didn['’]t|doesn['’]t) (?:work|fix|solve)|is not what I asked for)\b/i.test(en)) return true;
    if (/^(?:fixed it|works now|is correct|solved it)\b/i.test(en)) return false;
  }
  if (/^(?:still (?:broken|failing|wrong)|you (?:got (?:it|that) wrong|misunderstood)|not what I asked for)\b/i.test(reply)) return true;
  return undefined;
}

export type Check = Exclude<Indicator, 'tests' | 'correction'>;

export function checkKind(command: unknown): Check | null {
  if (typeof command !== 'string' || /[;&|`$<>\r\n]/.test(command)) return null;
  const cmd = command.trim().replace(/^(?:(?:npm|bun|yarn|pnpm)(?: run(?:-script)?| exec)?|npx|bunx)\s+/, '');
  if (/^(?:test(?::[\w-]+)?|jest|vitest|mocha|pytest|python3? -m pytest|node --test|(?:cargo|go|deno|dotnet) test|playwright test)(?:\s|$)/.test(cmd)) {
    // Bare `test` is a shell predicate, not a test runner.
    return /^test(?:\s|$)/.test(command.trim()) ? null : 'testCommand';
  }
  if (/^(?:lint|eslint|oxlint|biome lint|ruff check|cargo clippy)(?:\s|$)/.test(cmd)) return 'lint';
  if (/^(?:typecheck|type-check|check:types|tsc|vue-tsc|mypy|pyright|cargo check)(?:\s|$)/.test(cmd)) return 'typecheck';
  if (/^(?:build|vite build|next build|(?:cargo|go|dotnet) build)(?:\s|$)/.test(cmd)) return 'build';
  return null;
}

// A successful shell exit alone is never evidence that tests passed.
export function testSummary(output: string): boolean | undefined {
  let passed = false;
  let noFailures = false;
  for (const [line] of output.replace(/\x1b\[[\d;]*m/g, '').matchAll(/[^\r\n]+/g)) {
    const count = /^\s*(?:(\d+) (pass|fail)|# (pass|fail)\s+(\d+))\s*$/.exec(line);
    if (count) {
      const value = Number(count[1] ?? count[4]);
      if ((count[2] ?? count[3]) === 'fail') {
        if (value > 0) return true;
        noFailures = true;
      } else passed ||= value > 0;
      continue;
    }
    // Jest, Vitest, pytest and cargo summaries (not individual test names).
    if (/^\s*Test (?:Suites:|Files:?)\s+\d+ /i.test(line) && /\b[1-9]\d* failed\b/i.test(line)) return true;
    if (!/^\s*(?:Tests(?::|\s)\s*\d+ |(?:=+\s*)?\d+ (?:passed|failed|errors?|skipped)\b.*\bin \d|test result: (?:ok|FAILED)\.)/i.test(line)) continue;
    if (/\b[1-9]\d* (?:failed|errors?)\b/i.test(line)) return true;
    noFailures = true;
    passed ||= Number(/\b(\d+) passed\b/i.exec(line)?.[1] ?? 0) > 0;
  }
  return passed && noFailures ? false : undefined;
}
