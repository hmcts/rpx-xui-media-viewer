# CI analytics evidence

Additive, fail-open helpers that publish the evidence the CI failure analytics harness reads. Nothing here changes test
behaviour or results; every helper swallows its own errors.

| File | What it does |
| --- | --- |
| `phase.ts` | `setPhase(testInfo, 'auth' \| 'setup' \| 'test' \| 'teardown' \| 'runner')` keeps exactly one `phase` annotation per result. Wired around the AAT sign-in (`auth`) and the AAT case and document set-up (`setup`) in `external-service-contracts`. |
| `serviceFailure.ts` | Attaches a `service-failure` JSON record (`service`, `method`, `url_path`, `status`, `duration_ms`): at most 5 per test. Used by `fixtures/aatLegacyCase.ts` with fixed route templates to time IdAM, S2S, CCD and DM Store failures. Transport errors record status 0. Logs one `[service-failure]` line when no test is available. |
| `testLedger.cjs` and `../reporters/test-ledger.reporter.cjs` | One NDJSON line per test attempt, passes and skips included, in `ci-evidence/test-ledger.ndjson` beside `playwright.json`. Registered in `playwright.config.ts`. Capped at 8 MB (`PW_TEST_LEDGER_MAX_BYTES`); disable with `PW_TEST_LEDGER=false`. |
| `buildSummary.cjs` and `scripts/write-build-summary.cjs` | Writes `build-summary.json` (job, build number, commit, lane, stages, expected suites with `evidence_present`). CNP archives the planned suites at checkout and refreshes them after serial report publication. Nightly archives its summary after the test stages or from its failure callback. Always exits 0. |

The shared `mediaViewerTest` fixtures fake every backend route, so no browser response listener is attached there: a 4xx
from a fake is test data, not a failing service.

Unit tests: `test/unit/analytics*.test.js` (`node --test test/unit/analytics*.test.js`).
