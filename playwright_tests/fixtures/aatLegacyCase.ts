import { readFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import type { APIRequestContext, APIResponse, TestInfo } from '@playwright/test';
import { setPhase } from '../common/analytics/phase';
import { observeServiceRequest } from '../common/analytics/serviceFailure';

const totp = require('totp-generator') as (secret: string, options: { digits: number; period: number }) => string;

const requiredEnvironment = [
  'CCD_CASEWORKER_E2E_EMAIL',
  'CCD_CASEWORKER_E2E_PASSWORD',
  'MICROSERVICE_CCD_GW',
  'IDAM_URL',
  'S2S_URL',
] as const;

const aatUrl = (value: string | undefined, fallback: string): string => value ?? fallback;
const aatRequestTimeout = 15_000;

export const missingAatEnvironment = (): string[] => {
  return requiredEnvironment.filter((name) => !process.env[name]);
};

export const assertAatLegacyMigrationEnvironment = (): void => {
  const missing = missingAatEnvironment();
  if (missing.length > 0) {
    throw new Error(`AAT legacy migration requires: ${missing.join(', ')}`);
  }
};

const checkResponse = (response: APIResponse, description: string): void => {
  if (!response.ok()) throw new Error(`${description} failed with ${response.status()}`);
};

const responseJson = <T>(response: APIResponse, description: string): Promise<T> => {
  checkResponse(response, description);
  return response.json() as Promise<T>;
};

const responseText = (response: APIResponse, description: string): Promise<string> => {
  checkResponse(response, description);
  return response.text();
};

export const createAatCcdCase = async (request: APIRequestContext, testInfo?: TestInfo): Promise<string> => {
  assertAatLegacyMigrationEnvironment();
  const username = process.env.CCD_CASEWORKER_E2E_EMAIL;
  const password = process.env.CCD_CASEWORKER_E2E_PASSWORD;
  const ccdGatewayKey = process.env.MICROSERVICE_CCD_GW;

  const idamUrl = aatUrl(process.env.IDAM_URL, 'https://idam-api.aat.platform.hmcts.net').replace(/\/$/, '');
  const s2sUrl = aatUrl(process.env.S2S_URL, 'http://rpe-service-auth-provider-aat.service.core-compute-aat.internal').replace(/\/$/, '');
  const ccdUrl = aatUrl(process.env.CCD_DATA_STORE_API_URL, 'http://ccd-data-store-api-aat.service.core-compute-aat.internal').replace(/\/$/, '');

  setPhase(testInfo, 'auth');
  const loginRoute = '/loginUser';
  const login = await responseJson<{ access_token: string }>(
    await observeServiceRequest({ url: loginRoute, service: 'idam', method: 'POST' },
      () => request.post(`${idamUrl}${loginRoute}`, { form: { username, password }, timeout: aatRequestTimeout }), testInfo),
    'AAT IdAM login'
  );
  const detailsRoute = '/details';
  const user = await responseJson<{ id: string }>(
    await observeServiceRequest({ url: detailsRoute, service: 'idam', method: 'GET' },
      () => request.get(`${idamUrl}${detailsRoute}`, { headers: { Authorization: `Bearer ${login.access_token}` }, timeout: aatRequestTimeout }), testInfo),
    'AAT IdAM user lookup'
  );
  const leaseRoute = '/testing-support/lease';
  const leaseData = { microservice: 'ccd_gw', oneTimePassword: totp(ccdGatewayKey, { digits: 6, period: 30 }) };
  const serviceToken = await responseText(
    await observeServiceRequest({ url: leaseRoute, service: 'rpe-service-auth-provider', method: 'POST' },
      () => request.post(`${s2sUrl}${leaseRoute}`, { data: leaseData, timeout: aatRequestTimeout }), testInfo),
    'AAT S2S lease'
  );

  setPhase(testInfo, 'setup');
  const ccdRoute = '/caseworkers/:id/jurisdictions/EMPLOYMENT/case-types/Leeds';
  const caseworkerUrl = `${ccdUrl}${ccdRoute.replace(':id', encodeURIComponent(user.id))}`;
  const headers = {
    Authorization: `Bearer ${login.access_token}`,
    ServiceAuthorization: `Bearer ${serviceToken}`,
    'Content-Type': 'application/json',
  };
  const eventTokenRoute = '/event-triggers/initiateCase/token';
  const eventToken = await responseJson<{ token: string }>(
    await observeServiceRequest({ url: `${ccdRoute}${eventTokenRoute}`, service: 'ccd-data-store', method: 'GET' },
      () => request.get(`${caseworkerUrl}${eventTokenRoute}`, { headers, timeout: aatRequestTimeout }), testInfo),
    'AAT CCD create-case event'
  );
  const data = JSON.parse(await readFile(resolve('playwright_tests/fixtures/assets/ccd-case-basic-data.json'), 'utf8'));
  const created = await responseJson<{ id: string }>(
    await observeServiceRequest({ url: `${ccdRoute}/cases`, service: 'ccd-data-store', method: 'POST' },
      () => request.post(`${caseworkerUrl}/cases`, {
        headers,
        data: JSON.stringify({
          data,
          event: { id: 'initiateCase', summary: 'Creating CCD Case', description: 'For Media Viewer Playwright migration' },
          event_token: eventToken.token,
        }),
        timeout: aatRequestTimeout,
      }), testInfo),
    'AAT CCD case creation'
  );

  return String(created.id);
};

export type AatDocument = {
  id: string;
  url: string;
};

type DmStoreUploadResponse = {
  _embedded?: {
    documents?: Array<{
      _links?: {
        self?: {
          href?: string;
        };
      };
    }>;
  };
};

export const uploadAatDocument = async (request: APIRequestContext, filename: string, testInfo?: TestInfo): Promise<AatDocument> => {
  const filePath = resolve('playwright_tests/fixtures/assets', filename);
  const buffer = await readFile(filePath);
  const response = await observeServiceRequest({ url: '/documents', service: 'dm-store', method: 'POST' }, () => request.post('/documents', {
    multipart: {
      files: {
        name: basename(filePath),
        mimeType: filename.endsWith('.jpg') ? 'image/jpeg' : 'application/octet-stream',
        buffer,
      },
      classification: 'PUBLIC',
      'metadata[type]': 'civil',
      'metadata[jurisdiction]': 'probate',
    },
    timeout: aatRequestTimeout,
  }), testInfo);
  const uploaded = await responseJson<DmStoreUploadResponse>(response, 'AAT DM Store upload');
  const url = uploaded._embedded?.documents?.[0]?._links?.self?.href;
  const id = url?.split('/').pop();
  if (!id) {
    throw new Error('AAT DM Store upload did not return a document identifier');
  }
  return { id, url: `/documents/${id}/binary` };
};
