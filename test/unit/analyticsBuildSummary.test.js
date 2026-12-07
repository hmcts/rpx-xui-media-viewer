'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { buildSummary, writeBuildSummary } = require('../../playwright_tests/common/analytics/buildSummary.cjs');

const sha = 'a'.repeat(40);

test('follows the producer contract and lists suites that did not run', () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-'));
  const summary = buildSummary({
    cwd,
    env: {
      JOB_NAME: 'HMCTS_j_to_z/rpx-xui-media-viewer/PR-1',
      BUILD_NUMBER: '3',
      GIT_COMMIT: sha,
      BRANCH_NAME: 'PR-1',
      PREVIEW_URL: 'https://x.preview.platform.hmcts.net/',
      PREVIEW_READY_AFTER_SECONDS: '94',
      PREVIEW_READINESS_ATTEMPTS: '7',
    },
    stages: [
      { name: 'Build', result: 'success' },
      { name: 'bad<name>', result: 'SUCCESS' },
    ],
    suites: [
      { suite: 'functional', evidence: 'out/functional/ci-evidence/playwright.json' },
      { suite: 'functional', evidence: 'dup.json' },
      { suite: 'x', evidence: '../escape.json' },
    ],
  });
  assert.deepEqual(summary, {
    schema: 'xui-ci-build-summary/v1',
    job: 'HMCTS_j_to_z/rpx-xui-media-viewer/PR-1',
    build_number: 3,
    commit_sha: sha,
    lane: 'pr',
    stages: [{ name: 'Build', result: 'SUCCESS' }],
    expected_suites: [{ suite: 'functional', evidence: 'out/functional/ci-evidence/playwright.json', evidence_present: false }],
    preview: { url: 'https://x.preview.platform.hmcts.net/', ready_after_seconds: 94, readiness_attempts: 7 },
  });
});

test('never copies unlisted environment values such as secrets', () => {
  const summary = JSON.stringify(
    buildSummary({
      env: { BUILD_NUMBER: '1', IDAM_PASSWORD: 'hunter2', TOKEN: 'abc', GIT_COMMIT: 'not-a-sha', PREVIEW_URL: 'https://user:pw@h.example/' },
    })
  );
  assert.doesNotMatch(summary, /hunter2|abc|user:pw|not-a-sha/);
});

test('lane is nightly for nightly jobs and master otherwise', () => {
  assert.equal(buildSummary({ env: { JOB_NAME: 'HMCTS_j_to_z/rpx-xui-media-viewer/nightly' } }).lane, 'nightly');
  assert.equal(buildSummary({ env: { BRANCH_NAME: 'master' } }).lane, 'master');
});

test('writes the file and marks evidence that exists', () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-'));
  fs.writeFileSync(path.join(cwd, 'playwright.json'), '{}');
  const { file, summary } = writeBuildSummary({ cwd, env: {}, suites: [{ suite: 'api', evidence: 'playwright.json' }] });
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), summary);
  assert.equal(summary.expected_suites[0].evidence_present, true);
});


test('uses the suite roots supplied by Jenkins and omits an unfinished stage result', () => {
  const env = {
    BUILD_SUMMARY_LANE: 'pr',
    BUILD_SUMMARY_SUITE_ROOTS: 'preview-smoke=out/smoke\npreview-functional=out/functional\nbad=../escape\nother=https://private.example',
    BUILD_SUMMARY_STAGE_NAME: 'Playwright tests (preview)',
  };
  const initial = buildSummary({ env, checkEvidence: false });
  assert.deepEqual(initial.stages, []);
  assert.deepEqual(initial.expected_suites, [
    { suite: 'preview-smoke', evidence: 'out/smoke/odhin-report/ci-evidence/playwright.json' },
    { suite: 'preview-functional', evidence: 'out/functional/odhin-report/ci-evidence/playwright.json' },
  ]);
  env.BUILD_SUMMARY_STAGE_RESULT = 'FAILURE';
  assert.deepEqual(buildSummary({ env }).stages, [{ name: 'Playwright tests (preview)', result: 'FAILURE' }]);
});
