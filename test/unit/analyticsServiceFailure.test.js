'use strict';

require('ts-node/register');

const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
  attachServiceFailure,
  buildServiceFailureRecord,
  flushPendingServiceFailures,
  listenForBrowserServiceFailures,
  recordServiceFailure,
  redactUrlPath,
  serviceForPath,
} = require('../../playwright_tests/common/analytics/serviceFailure');

function fakeInfo() {
  const attachments = [];
  return {
    attachments,
    attach: async (name, options) => {
      attachments.push({ name, body: Buffer.from(options.body), contentType: options.contentType });
    },
    list: () => attachments.map((attachment) => JSON.parse(attachment.body.toString())),
  };
}

test('keeps path only and masks long identifiers', () => {
  assert.equal(
    redactUrlPath('https://host.example/documents/1234567890123456/binary?token=abc#frag'),
    '/documents/:id/binary'
  );
  assert.equal(redactUrlPath('/documents/123e4567-e89b-12d3-a456-426614174000'), '/documents/:id');
});

test('names the logical service from the path', () => {
  assert.equal(serviceForPath('/em-anno/annotation-sets/filter'), 'em-annotation-api');
  assert.equal(serviceForPath('/api/markups/:id'), 'em-npa-app');
  assert.equal(serviceForPath('/documents/:id/binary'), 'dm-store');
  assert.equal(serviceForPath('/hearing-recordings/:id'), 'em-hrs-api');
  assert.equal(serviceForPath('/icp/sessions'), 'em-icp-api');
  assert.equal(serviceForPath('/unknown'), 'xui-media-viewer');
});

test('builds a record with no host or query and rejects bad input', () => {
  const record = buildServiceFailureRecord({
    url: 'https://h.example/em-anno/annotations?x=1',
    method: 'post',
    status: 504,
    durationMs: 30012.4,
  });
  assert.deepEqual(record, {
    service: 'em-annotation-api',
    method: 'POST',
    url_path: '/em-anno/annotations',
    status: 504,
    duration_ms: 30012,
  });
  assert.ok(!JSON.stringify(record).includes('h.example'));
  assert.equal(buildServiceFailureRecord({ url: '/x', method: 'TRACE', status: 500 }), undefined);
  assert.equal(buildServiceFailureRecord({ url: '/x', method: 'GET', status: 500, service: 'Bad Service!' }), undefined);
});

test('caps attachments per test, never throws and does not duplicate', async () => {
  const info = fakeInfo();
  for (let index = 0; index < 8; index += 1) {
    await attachServiceFailure(info, { url: `/documents/r${index}`, method: 'GET', status: 500 });
  }
  assert.equal(info.list().length, 5);

  const broken = { attach: async () => Promise.reject(new Error('nope')) };
  assert.equal(await attachServiceFailure(broken, { url: '/documents/x', method: 'GET', status: 500 }), false);
  assert.equal(await attachServiceFailure(undefined, { url: '/documents/x', method: 'GET', status: 500 }), false);

  const single = fakeInfo();
  await attachServiceFailure(single, { url: '/documents/x', method: 'GET', status: 502 });
  assert.equal(await attachServiceFailure(single, { url: '/documents/x?y=1', method: 'GET', status: 502 }), false);
});

test('queues records raised outside a test and flushes them to the next one', async () => {
  const original = process.stderr.write.bind(process.stderr);
  process.stderr.write = () => true;
  try {
    recordServiceFailure({ url: 'https://h.example/documents/x', method: 'GET', status: 503, durationMs: 12 });
  } finally {
    process.stderr.write = original;
  }
  const info = fakeInfo();
  await flushPendingServiceFailures(info);
  assert.deepEqual(info.list(), [
    { service: 'dm-store', method: 'GET', url_path: '/documents/x', status: 503, duration_ms: 12 },
  ]);
  await flushPendingServiceFailures(info);
  assert.equal(info.list().length, 1);
});

test('browser listener records >=400 and slow responses only, deduplicated', async () => {
  const handlers = new Map();
  const page = { on: (event, handler) => handlers.set(event, handler) };
  let clock = 0;
  const listener = listenForBrowserServiceFailures(page, { now: () => clock });
  const call = (url, status, elapsed) => {
    const request = { method: () => 'GET' };
    clock = 1000;
    handlers.get('request')(request);
    clock = 1000 + elapsed;
    handlers.get('response')({ status: () => status, url: () => url, request: () => request });
  };
  call('https://h.example/documents/ok?x=1', 200, 100);
  call('https://h.example/documents/slow?x=1', 200, 3500);
  call('https://h.example/em-anno/annotations?token=secret', 500, 40);
  call('https://h.example/em-anno/annotations?token=other', 500, 40);
  handlers.get('response')({
    status: () => {
      throw new Error('boom');
    },
  });
  const info = fakeInfo();
  await listener.flush(info);
  assert.deepEqual(
    info.list().map((record) => `${record.service} ${record.url_path} ${record.status}`),
    ['dm-store /documents/slow 200', 'em-annotation-api /em-anno/annotations 500']
  );
  assert.ok(!JSON.stringify(info.list()).includes('secret'));
});
