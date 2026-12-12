import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const tscPath = path.join(root, 'node_modules', 'typescript', 'bin', 'tsc');
const baselinePath = path.join(root, 'scripts', 'typecheck-baseline.json');

if (!existsSync(tscPath)) {
  console.error('TypeScript compiler not found. Run bun install before this check.');
  process.exit(2);
}
if (!existsSync(baselinePath)) {
  console.error('The committed TypeScript diagnostic baseline is missing.');
  process.exit(2);
}

const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
if (!Array.isArray(baseline.diagnostics) || !Number.isInteger(baseline.capturedDiagnostics)) {
  console.error('The TypeScript diagnostic baseline has an invalid format.');
  process.exit(2);
}

const result = spawnSync(
  process.execPath,
  [tscPath, '--noEmit', '--strict', '--pretty', 'false'],
  { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
);

if (result.error) {
  console.error('Could not execute TypeScript compiler:', result.error.message);
  process.exit(2);
}

const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
const diagnosticPattern = /^(.+?)\((\d+),(\d+)\): error (TS\d+): (.*)$/gm;
const current = new Map();
let parsed = 0;
for (const match of output.matchAll(diagnosticPattern)) {
  parsed += 1;
  // Line/column are deliberately excluded: moving existing code should not
  // make an unchanged baseline diagnostic look like a new one.
  const fingerprint = `${match[1]}|${match[4]}|${match[5]}`;
  current.set(fingerprint, (current.get(fingerprint) ?? 0) + 1);
}

const compilerErrorLines = output.split(/\r?\n/).filter((line) => /error TS\d+/.test(line));
if (compilerErrorLines.length !== parsed) {
  const classifiable = /^.+\(\d+,\d+\): error TS\d+: .+$/;
  console.error(
    `Unable to classify all compiler diagnostics: parsed ${parsed} of ${compilerErrorLines.length}.`,
  );
  console.error(compilerErrorLines.filter((line) => !classifiable.test(line)).slice(0, 20).join('\n'));
  process.exit(2);
}
if (result.status !== 0 && parsed === 0) {
  console.error('TypeScript failed without a parseable diagnostic; this is not an accepted baseline failure.');
  console.error(output.slice(-12000));
  process.exit(2);
}

const allowed = new Map(
  baseline.diagnostics.map((entry) => [entry.fingerprint, entry.count]),
);
const regressions = [];
for (const [fingerprint, count] of current) {
  const allowedCount = allowed.get(fingerprint) ?? 0;
  if (count > allowedCount) {
    regressions.push({ fingerprint, newCount: count - allowedCount, currentCount: count, baselineCount: allowedCount });
  }
}

if (regressions.length > 0) {
  console.error(`TypeScript regression gate failed: ${regressions.length} new diagnostic fingerprint(s).`);
  for (const item of regressions) {
    console.error(`+ ${item.newCount}: ${item.fingerprint}`);
  }
  process.exit(1);
}

const totalExisting = [...current.values()].reduce((sum, count) => sum + count, 0);
console.log(
  `TypeScript regression gate passed: ${totalExisting} existing diagnostic(s), no new diagnostics beyond baseline (${baseline.capturedDiagnostics} captured).`,
);
