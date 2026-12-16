'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const {
  BoundedNdjsonWriter,
  buildLedgerLine,
  computeTestKey,
  errorCodeOf,
  phaseOf,
  resolveLedgerPath,
} = require('../../playwright_tests/common/analytics/testLedger.cjs');
const TestLedgerReporter = require('../../playwright_tests/common/reporters/test-ledger.reporter.cjs');

const fakeTest = (overrides = {}) => ({
  title: 'works',
  titlePath: () => ['', 'functional', 'spec.ts', 'suite', 'works'],
  location: { file: '/repo/playwright_tests/functional/spec.ts' },
  parent: { project: () => ({ name: 'functional' }) },
  annotations: [],
  outcome: () => 'expected',
  ...overrides,
});
const fakeResult = (overrides = {}) => ({ status: 'passed', retry: 0, workerIndex: 2, duration: 12.6, ...overrides });

test('test_key is stable and depends on repository, project, file and title', () => {
  const base = { repository: 'r', project: 'p', file: 'a/b.ts', titlePath: ['s', 't'] };
  const key = computeTestKey(base);
  assert.match(key, /^[0-9a-f]{16}$/);
  assert.equal(computeTestKey({ ...base }), key);
  for (const change of [{ repository: 'x' }, { project: 'x' }, { file: 'x.ts' }, { titlePath: ['s', 'u'] }]) {
    assert.notEqual(computeTestKey({ ...base, ...change }), key);
  }
});

test('line carries the required fields for a pass, including phase', () => {
  const line = buildLedgerLine(fakeTest(), fakeResult(), { rootDir: '/repo' });
  assert.deepEqual(
    { ...line, test_key: undefined },
    {
      v: 1,
      test_key: undefined,
      retry: 0,
      worker: 2,
      project: 'functional',
      status: 'passed',
      duration_ms: 13,
      file: path.join('playwright_tests', 'functional', 'spec.ts'),
      phase: 'test',
    }
  );
  assert.match(line.test_key, /^[0-9a-f]{16}$/);
});

test('records the last phase, a stable error code, and drops conflicting phases', () => {
  const failed = buildLedgerLine(
    fakeTest({ annotations: [{ type: 'phase', description: 'auth' }] }),
    fakeResult({
      annotations: [{ type: 'phase', description: 'setup' }],
      status: 'failed',
      retry: 1,
      error: { message: 'Error: [CCD_IDENTITY_PREFLIGHT_DENIED] denied' },
    }),
    { rootDir: '/repo' }
  );
  assert.equal(failed.phase, 'setup');
  assert.equal(failed.error_code, 'CCD_IDENTITY_PREFLIGHT_DENIED');
  assert.equal(failed.retry, 1);
  assert.equal(Object.hasOwn(failed, 'outcome'), false);
  assert.equal(
    phaseOf([
      { type: 'phase', description: 'auth' },
      { type: 'phase', description: 'setup' },
    ]),
    undefined
  );
  assert.equal(errorCodeOf({ error: { message: 'API_STATUS_UNEXPECTED actual=502 x' } }), 'API_STATUS_UNEXPECTED');
  assert.equal(errorCodeOf({ error: { message: 'plain failure' } }), undefined);
  assert.equal(errorCodeOf({ error: { message: `[API_${'A'.repeat(65)}] failed` } }), undefined);
});

test('resolves the ledger beside playwright.json', () => {
  assert.equal(
    resolveLedgerPath({ PLAYWRIGHT_JSON_OUTPUT: 'out/ci-evidence/playwright.json' }, {}),
    path.join('out/ci-evidence', 'test-ledger.ndjson')
  );
  assert.equal(resolveLedgerPath({}, { outputFolder: 'f' }), path.join('f', 'ci-evidence', 'test-ledger.ndjson'));
});

test('writer bounds the file and marks truncation', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ledger-'));
  const file = path.join(dir, 'l.ndjson');
  const writer = new BoundedNdjsonWriter(file, 120);
  assert.equal(writer.write({ index: 0 }), true);
  assert.equal(writer.write({ text: 'é'.repeat(40) }), false);
  assert.equal(writer.write({ index: 2 }), false);
  writer.close();
  const lines = fs
    .readFileSync(file, 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  assert.deepEqual(lines, [{ index: 0 }, { v: 1, truncated: true, dropped: 2 }]);
  assert.ok(fs.statSync(file).size <= 120);
});

test('reporter writes one line per attempt and never throws on bad input', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ledger-'));
  const reporter = new TestLedgerReporter({ outputFolder: dir });
  const saved = process.env.PLAYWRIGHT_JSON_OUTPUT;
  delete process.env.PLAYWRIGHT_JSON_OUTPUT;
  try {
    reporter.onBegin({ rootDir: '/repo' });
    reporter.onTestEnd(fakeTest(), fakeResult());
    reporter.onTestEnd(fakeTest(), fakeResult({ status: 'failed', retry: 1 }));
    assert.doesNotThrow(() => reporter.onTestEnd(null, null));
    reporter.onEnd();
  } finally {
    if (saved !== undefined) {
      process.env.PLAYWRIGHT_JSON_OUTPUT = saved;
    }
  }
  const lines = fs.readFileSync(path.join(dir, 'ci-evidence', 'test-ledger.ndjson'), 'utf8').trim().split('\n');
  assert.equal(lines.length, 2);
  const second = JSON.parse(lines[1]);
  assert.equal(second.status, 'failed');
  assert.equal(second.retry, 1);
});


test('discovery without attempts leaves a previous ledger intact', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ledger-discovery-'));
  const file = path.join(dir, 'test-ledger.ndjson');
  fs.writeFileSync(file, 'previous run');
  const reporter = new TestLedgerReporter({ outputFile: file });
  reporter.onBegin({ rootDir: '/repo' });
  reporter.onEnd();
  assert.equal(fs.readFileSync(file, 'utf8'), 'previous run');
});
