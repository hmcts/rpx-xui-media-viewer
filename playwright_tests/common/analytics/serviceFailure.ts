import type { APIResponse, TestInfo } from '@playwright/test';

/**
 * Producer-contract section 3: a `service-failure` attachment names the logical service behind an HTTP failure.
 * Everything here is fail-open: it never throws and never changes a test outcome. Only a logical service name, the
 * HTTP method, a redacted URL path (no host, query, fragment or identifiers), the status and the duration are kept.
 */
export const SERVICE_FAILURE_ATTACHMENT_NAME = 'service-failure';
export const MAX_SERVICE_FAILURES_PER_TEST = 5;
const MAX_PATH_LENGTH = 240;

export type ServiceFailureRecord = {
  service: string;
  method: string;
  url_path: string;
  /** HTTP status; 0 when no response arrived (timeout or connection error). */
  status: number;
  duration_ms: number;
  correlation_id?: string;
};

export type ServiceFailureInput = {
  url: string;
  method: string;
  status: number;
  durationMs?: number;
  /** Logical service name; derived from the path when omitted. */
  service?: string;
  correlationId?: string;
};

// Logical name of this repository's node layer; anything not matched below is attributed to it, never left unnamed.
const DEFAULT_SERVICE = 'xui-media-viewer';

// Route prefix to the logical downstream service the Media Viewer node layer proxies to (see api/config.ts).
const SERVICE_ROUTES: ReadonlyArray<[RegExp, string]> = [
  [/^\/em-anno(?:\/|$)/i, 'em-annotation-api'],
  [/^\/api\/(?:markups|redaction)(?:\/|$)/i, 'em-npa-app'],
  [/^\/documents(?:\/|$)/i, 'dm-store'],
  [/^\/hearing-recordings(?:\/|$)/i, 'em-hrs-api'],
  [/^\/icp(?:\/|$)/i, 'em-icp-api'],
  [/^\/(?:api\/form-definitions|api\/template-renditions|doc-assembly)(?:\/|$)/i, 'em-doc-assembly'],
];

export function serviceForPath(path: string): string {
  return SERVICE_ROUTES.find(([pattern]) => pattern.test(path))?.[1] ?? DEFAULT_SERVICE;
}

const ID_SEGMENT = /^(?:\d{8,}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{16,}|(?=.*\d)[a-z0-9_-]{6,}|[a-z0-9_-]{24,})$/i;

/** Path only: no host, query or fragment, and long numeric/uuid segments (case references, ids) become `:id`. */
export function redactUrlPath(url: string): string | undefined {
  try {
    const pathname = new URL(url, 'http://placeholder.invalid').pathname;
    const path = pathname
      .split('/')
      .map((segment) => {
        let decoded: string;
        try {
          decoded = decodeURIComponent(segment);
        } catch {
          return ':id';
        }
        return ID_SEGMENT.test(decoded) ? ':id' : segment;
      })
      .join('/');
    return path.startsWith('/') && path.length <= MAX_PATH_LENGTH ? path : undefined;
  } catch {
    return undefined;
  }
}

export function buildServiceFailureRecord(input: ServiceFailureInput): ServiceFailureRecord | undefined {
  try {
    const urlPath = redactUrlPath(input.url);
    const method = input.method?.toUpperCase();
    if (!urlPath || !/^(?:DELETE|GET|HEAD|OPTIONS|PATCH|POST|PUT)$/.test(method)) return undefined;
    const service = (input.service ?? serviceForPath(urlPath)).toLowerCase();
    if (!/^[a-z0-9](?:[a-z0-9.-]{0,120}[a-z0-9])?$/.test(service)) return undefined;
    const correlation = input.correlationId && /^[\w-]{1,64}$/.test(input.correlationId) ? input.correlationId : undefined;
    return {
      service,
      method,
      url_path: urlPath,
      status: Number.isFinite(input.status) ? Math.max(0, Math.trunc(input.status)) : 0,
      duration_ms: Number.isFinite(input.durationMs) ? Math.max(0, Math.round(input.durationMs as number)) : 0,
      ...(correlation ? { correlation_id: correlation } : {}),
    };
  } catch {
    return undefined;
  }
}

const attachedCounts = new WeakMap<object, number>();

function alreadyAttached(testInfo: object, record: ServiceFailureRecord): boolean {
  const attachments = (testInfo as { attachments?: Array<{ name?: string; body?: Buffer }> }).attachments ?? [];
  return attachments.some((attachment) => {
    if (attachment.name !== SERVICE_FAILURE_ATTACHMENT_NAME || !attachment.body) return false;
    try {
      const existing = JSON.parse(attachment.body.toString('utf8')) as Partial<ServiceFailureRecord>;
      return existing.method === record.method && existing.url_path === record.url_path && existing.status === record.status;
    } catch {
      return false;
    }
  });
}

/** Attaches one record. Capped per test; returns whether it was attached. */
export async function attachServiceFailure(
  testInfo: Pick<TestInfo, 'attach'> | undefined,
  input: ServiceFailureInput,
  cap = MAX_SERVICE_FAILURES_PER_TEST
): Promise<boolean> {
  try {
    if (!testInfo) return false;
    const count = attachedCounts.get(testInfo) ?? 0;
    if (count >= cap) return false;
    const record = buildServiceFailureRecord(input);
    if (!record || alreadyAttached(testInfo, record)) return false;
    attachedCounts.set(testInfo, count + 1);
    await testInfo.attach(SERVICE_FAILURE_ATTACHMENT_NAME, { body: JSON.stringify(record), contentType: 'application/json' });
    return true;
  } catch {
    return false;
  }
}

function logServiceFailure(input: ServiceFailureInput): void {
  try {
    const record = buildServiceFailureRecord(input);
    if (record) process.stderr.write(`[service-failure] ${JSON.stringify(record)}\n`);
  } catch {
    // Telemetry must never replace a request failure.
  }
}

/** Observes a request without retaining response URLs, bodies or transport error messages. */
export async function observeServiceRequest(
  input: Pick<ServiceFailureInput, 'url' | 'method' | 'service'>,
  request: () => Promise<APIResponse>,
  testInfo?: Pick<TestInfo, 'attach'>
): Promise<APIResponse> {
  const started = performance.now();
  const report = async (status: number) => {
    const failure = { ...input, status, durationMs: performance.now() - started };
    if (testInfo) {
      await attachServiceFailure(testInfo, failure);
    } else {
      logServiceFailure(failure);
    }
  };

  let response: APIResponse;
  try {
    response = await request();
  } catch (error) {
    await report(0);
    throw error;
  }
  if (!response.ok()) await report(response.status());
  return response;
}
