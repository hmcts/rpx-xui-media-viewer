'use strict';

require('ts-node/register');

const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
  attachServiceFailure,
  buildServiceFailureRecord,
  observeServiceRequest,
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
  assert.equal(redactUrlPath('/api/cases/Ab12Cd34Ef56'), '/api/cases/:id');
  assert.equal(redactUrlPath('/api/cases/Ab12%43d34Ef56'), '/api/cases/:id');
  assert.equal(redactUrlPath('/documents/opaqueDocumentReferenceABCDEF012345'), '/documents/:id');
  assert.equal(redactUrlPath('/api/v2/user/details'), '/api/v2/user/details');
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

test('records a fixed route and elapsed time for a failed HTTP response', async () => {
  const info = fakeInfo();
  const response = { ok: () => false, status: () => 503, url: () => { throw new Error('Private response URL'); } };
  const operation = { url: '/caseworkers/:id/cases', method: 'POST', service: 'ccd-data-store' };
  const observed = await observeServiceRequest(operation, async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
    return response;
  }, info);
  assert.equal(observed, response);
  assert.equal(info.list().length, 1);
  const [failure] = info.list();
  assert.equal(failure.url_path, operation.url);
  assert.equal(failure.status, 503);
  assert.ok(failure.duration_ms > 0);
});

test('records status zero without replacing the transport error and ignores success', async () => {
  const info = fakeInfo();
  const operation = { url: '/loginUser', method: 'POST', service: 'idam' };
  const original = new Error('Synthetic timeout containing a private value');
  await assert.rejects(observeServiceRequest(operation, () => Promise.reject(original), info), (error) => error === original);
  const response = { ok: () => true };
  assert.equal(await observeServiceRequest(operation, () => Promise.resolve(response), info), response);
  assert.equal(info.list().length, 1);
  assert.equal(info.list()[0].status, 0);
  assert.doesNotMatch(JSON.stringify(info.list()), /private value/);
});
