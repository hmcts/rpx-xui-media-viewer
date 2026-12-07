import { defineConfig, devices, type ReporterDescription } from '@playwright/test';
import { execSync } from 'node:child_process';
import { cpus, totalmem } from 'node:os';
import { version as appVersion } from './package.json';

type ReporterName = 'dot' | 'junit' | 'line' | 'list' | 'odhin' | 'odhin-progress';
type EnvMap = NodeJS.ProcessEnv;

const defaultOutputRoot = 'functional-output/tests/playwright';
const defaultOdhinReportFile = 'xui-playwright.html';
const smokeSpecPattern = 'playwright_tests/smoke/smokeTest.spec.ts';
const functionalSpecPattern = 'playwright_tests/functional/**/*.spec.ts';
const externalServiceContractSpecPattern = 'playwright_tests/external-service-contracts/**/*.spec.ts';
const supportSpecPattern = 'playwright_tests/support/**/*.spec.ts';
const accessibilitySpecPattern = 'playwright_tests/accessibility/**/*.spec.ts';
const cspAuditSpecPattern = 'playwright_tests/csp-audit/**/*.spec.ts';
const maxWorkerCount = 64;
const defaultFunctionalWorkerCount = 7;
const defaultExternalServiceContractWorkerCount = 1;
const knownExternalDefectTags = /@defect-EXUI-(4961|5123|5124)/;
const includeKnownDefectTests = process.env.PLAYWRIGHT_INCLUDE_KNOWN_DEFECTS === 'true';
const runExternalServiceContracts = process.env.PLAYWRIGHT_RUN_EXTERNAL_SERVICE_CONTRACTS === 'true';
const cspAuditBrowserExecutable = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;

const resolveBaseUrl = (env: EnvMap): string =>
  env.PLAYWRIGHT_BASE_URL ?? env.TEST_URL ?? 'http://localhost:3000/';

const resolveBranchName = (env: EnvMap): string => {
  const envBranch =
    env.PLAYWRIGHT_REPORT_BRANCH ||
    env.CHANGE_BRANCH ||
    env.GIT_BRANCH ||
    env.BRANCH_NAME ||
    env.GITHUB_HEAD_REF ||
    env.GITHUB_REF_NAME ||
    env.BUILD_SOURCEBRANCHNAME;
  if (envBranch) {
    return envBranch.replace(/^(?:refs\/heads\/|origin\/)/, '').trim();
  }
  try {
    const gitBranch = execSync('git rev-parse --abbrev-ref HEAD', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .trim()
      .replace(/^(?:refs\/heads\/|origin\/)/, '');
    if (gitBranch && gitBranch !== 'HEAD') {
      return gitBranch;
    }
  } catch {
    // The local label is used when the report is generated outside a Git checkout.
  }
  return 'local';
};

const resolveEnvironmentFromUrl = (baseUrl: string): string => {
  try {
    const hostname = new URL(baseUrl).hostname.toLowerCase();
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return 'local';
    }
    for (const environment of ['aat', 'ithc', 'demo', 'perftest']) {
      if (hostname.includes(`.${environment}.`) || hostname.includes(`-${environment}.`)) {
        return environment;
      }
    }
    return hostname;
  } catch {
    return 'unknown';
  }
};

const resolveTestEnvironmentLabel = (env: EnvMap, workerCount: number): string => {
  const targetEnvironment = env.TEST_TYPE ?? resolveEnvironmentFromUrl(resolveBaseUrl(env));
  const runContext = env.CI ? 'ci' : 'local-run';
  const cpuCores = cpus().length;
  const totalRamGiB = Math.round((totalmem() / 1024 ** 3) * 10) / 10;
  return `${targetEnvironment} | ${runContext} | workers=${workerCount} | agent_cpu_cores=${cpuCores} | agent_ram_gib=${totalRamGiB}`;
};

const resolveWorkerCount = (raw: string | undefined, environmentVariable: string, defaultWorkerCount: number): number => {
  const configured = raw?.trim();
  if (!configured) {
    return defaultWorkerCount;
  }
  if (!/^[1-9]\d*$/.test(configured)) {
    throw new Error(`${environmentVariable} must be an integer between 1 and ${maxWorkerCount}`);
  }
  const workers = Number(configured);
  if (!Number.isSafeInteger(workers) || workers > maxWorkerCount) {
    throw new Error(`${environmentVariable} must be an integer between 1 and ${maxWorkerCount}`);
  }
  return workers;
};

const splitReporters = (raw: string | undefined): ReporterName[] =>
  (raw ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter((value): value is ReporterName =>
      ['dot', 'junit', 'line', 'list', 'odhin', 'odhin-progress'].includes(value)
    );

const resolveTerminalReporter = (env: EnvMap): ReporterName => {
  const configured = env.PLAYWRIGHT_DEFAULT_REPORTER;
  return configured && ['dot', 'line', 'list'].includes(configured)
    ? (configured as ReporterName)
    : env.CI
      ? 'dot'
      : 'list';
};

const resolveReporters = (env: EnvMap, workerCount: number): ReporterDescription[] => {
  const terminalReporter = resolveTerminalReporter(env);
  const requestedReporters = splitReporters(env.PLAYWRIGHT_REPORTERS);
  const reporterNames = requestedReporters.length
    ? requestedReporters
    : [terminalReporter, 'junit', 'odhin-progress', 'odhin'];
  const uniqueReporterNames = [...new Set(reporterNames)];
  if (env.PW_ENABLE_PERFETTO !== 'false' && !uniqueReporterNames.includes('perfetto')) {
    uniqueReporterNames.unshift('perfetto');
  }

  const reporters = uniqueReporterNames.map((reporterName): ReporterDescription => {
    if (reporterName === 'junit') {
      return [
        'junit',
        {
          outputFile: env.PLAYWRIGHT_JUNIT_OUTPUT ?? `${defaultOutputRoot}/playwright-junit.xml`,
        },
      ] as const;
    }

    if (reporterName === 'odhin') {
      return [
        './playwright_tests/common/reporters/odhin-adaptive.reporter.cjs',
        {
          outputFolder: env.PLAYWRIGHT_REPORT_FOLDER ?? `${defaultOutputRoot}/odhin-report`,
          indexFilename: env.PLAYWRIGHT_REPORT_INDEX_FILENAME ?? defaultOdhinReportFile,
          title: env.PLAYWRIGHT_REPORT_TITLE ?? 'RPX XUI Media Viewer Playwright',
          project: env.PLAYWRIGHT_REPORT_PROJECT ?? 'RPX XUI Media Viewer',
          release: env.PLAYWRIGHT_REPORT_RELEASE ?? `${appVersion} | branch=${resolveBranchName(env)}`,
          testEnvironment:
            env.PLAYWRIGHT_REPORT_TEST_ENVIRONMENT ??
            env.PW_ODHIN_ENV ??
            resolveTestEnvironmentLabel(env, workerCount),
          startServer: false,
          consoleLog: Boolean(env.CI),
          consoleError: Boolean(env.CI),
          testOutput: 'only-on-failure',
        },
      ] as const;
    }

    if (reporterName === 'perfetto') {
      return [
        'perfetto',
        { outputFile: env.PLAYWRIGHT_PERFETTO_OUTPUT_FILE ?? `${defaultOutputRoot}/test-results/perfetto.json` },
      ] as const;
    }

    if (reporterName === 'odhin-progress') {
      return [
        './playwright_tests/common/reporters/odhin-progress.reporter.cjs',
        {
          enabled: Boolean(env.CI),
          graceMs: 1_500,
          intervalMs: 5_000,
          hardTimeoutMs: 0,
          forceExitOnCompletion: Boolean(env.CI),
        },
      ] as const;
    }

    return [reporterName] as const;
  });

  if (env.CI && env.PLAYWRIGHT_INCLUDE_A11Y !== 'true' && env.PLAYWRIGHT_INCLUDE_WAVE_A11Y !== 'true') {
    reporters.push([
      'json',
      { outputFile: env.PLAYWRIGHT_JSON_OUTPUT ?? `${env.PLAYWRIGHT_REPORT_FOLDER ?? `${defaultOutputRoot}/odhin-report`}/ci-evidence/playwright.json` },
    ]);
  }
  // Test ledger: one line per test attempt, passes included, beside playwright.json. Always registered; it fails open.
  reporters.push([
    './playwright_tests/common/reporters/test-ledger.reporter.cjs',
    { outputFolder: env.PLAYWRIGHT_REPORT_FOLDER ?? `${defaultOutputRoot}/odhin-report`, repository: 'rpx-xui-media-viewer' },
  ]);
  return reporters;
};

const workerCount = resolveWorkerCount(process.env.FUNCTIONAL_TESTS_WORKERS, 'FUNCTIONAL_TESTS_WORKERS', defaultFunctionalWorkerCount);
const externalServiceContractWorkerCount = runExternalServiceContracts
  ? resolveWorkerCount(
      process.env.EXTERNAL_SERVICE_CONTRACT_TESTS_WORKERS,
      'EXTERNAL_SERVICE_CONTRACT_TESTS_WORKERS',
      defaultExternalServiceContractWorkerCount
    )
  : defaultExternalServiceContractWorkerCount;

export default defineConfig({
  testDir: '.',
  testMatch: ['playwright_tests/**/*.spec.ts'],
  outputDir: process.env.PLAYWRIGHT_TEST_OUTPUT_DIR ?? `${defaultOutputRoot}/test-results`,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: workerCount,
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  reporter: resolveReporters(process.env, workerCount),
  use: {
    baseURL: resolveBaseUrl(process.env),
    trace: { mode: 'retain-on-failure', snapshots: { dom: true, aria: true, screen: true }, screenshots: true, sources: true },
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [
    {
      name: 'smoke',
      testMatch: [smokeSpecPattern],
      use: {
        ...devices['Desktop Chrome'],
      },
    },
    {
      name: 'smoke-firefox',
      testMatch: [smokeSpecPattern],
      use: {
        ...devices['Desktop Firefox'],
      },
    },
    {
      name: 'smoke-webkit',
      testMatch: [smokeSpecPattern],
      use: {
        ...devices['Desktop Safari'],
      },
    },
    {
      name: 'functional',
      testMatch: [functionalSpecPattern],
      // Ticketed product defects stay discoverable without being reported as
      // skipped. Set PLAYWRIGHT_INCLUDE_KNOWN_DEFECTS=true after the owning
      // product has been fixed to execute the exact browser contract.
      grepInvert: includeKnownDefectTests ? undefined : knownExternalDefectTags,
      use: {
        ...devices['Desktop Chrome'],
      },
    },
    ...(runExternalServiceContracts
      ? [{
          // External CCD, DM Store and annotation probes are deliberately opt-in.
          // The standalone Media Viewer migration is proved by Functional route
          // fakes; these are retained only for deliberate environment diagnostics.
          name: 'external-service-contracts',
          testMatch: [externalServiceContractSpecPattern],
          workers: externalServiceContractWorkerCount,
          grepInvert: includeKnownDefectTests ? undefined : knownExternalDefectTags,
          use: {
            ...devices['Desktop Chrome'],
            actionTimeout: 10_000,
            navigationTimeout: 20_000,
          },
        }]
      : []),
    {
      name: 'support',
      testMatch: [supportSpecPattern],
      use: {
        ...devices['Desktop Chrome'],
      },
    },
    {
      name: 'csp-audit',
      testMatch: [cspAuditSpecPattern],
      workers: 1,
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: cspAuditBrowserExecutable ? { executablePath: cspAuditBrowserExecutable } : undefined,
      },
    },
    {
      name: 'accessibility',
      testMatch: [accessibilitySpecPattern],
      use: {
        ...devices['Desktop Chrome'],
      },
    },
  ],
});
