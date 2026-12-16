'use strict';

require('ts-node/register');

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { currentPhase, setPhase, withPhase } = require('../../playwright_tests/common/analytics/phase');

const holder = (annotations = []) => ({ annotations });

test('adds exactly one phase annotation', () => {
  const info = holder([{ type: 'other', description: 'x' }]);
  setPhase(info, 'auth');
  assert.deepEqual(
    info.annotations.filter((annotation) => annotation.type === 'phase'),
    [{ type: 'phase', description: 'auth' }]
  );
});

test('replaces the value instead of appending', () => {
  const info = holder();
  setPhase(info, 'auth');
  setPhase(info, 'setup');
  setPhase(info, 'test');
  assert.deepEqual(info.annotations, [{ type: 'phase', description: 'test' }]);
});

test('collapses pre-existing duplicate phase annotations', () => {
  const info = holder([
    { type: 'phase', description: 'auth' },
    { type: 'keep', description: 'k' },
    { type: 'phase', description: 'setup' },
  ]);
  setPhase(info, 'teardown');
  assert.deepEqual(info.annotations, [
    { type: 'phase', description: 'teardown' },
    { type: 'keep', description: 'k' },
  ]);
});

test('never throws on missing test info', () => {
  assert.doesNotThrow(() => setPhase(undefined, 'runner'));
  assert.doesNotThrow(() => setPhase({ annotations: undefined }, 'runner'));
});

test('withPhase returns to test after success and keeps the phase on failure', async () => {
  const ok = holder();
  assert.equal(await withPhase(ok, 'setup', async () => 42), 42);
  assert.equal(currentPhase(ok), 'test');

  const failing = holder();
  await assert.rejects(
    withPhase(failing, 'auth', async () => {
      throw new Error('boom');
    }),
    /boom/
  );
  assert.equal(currentPhase(failing), 'auth');
  assert.equal(failing.annotations.length, 1);
});
