import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileString } from 'sass';

const repoRoot = fileURLToPath(new URL('../', import.meta.url));
const archive = path.resolve(process.argv[2] || path.join(repoRoot, 'dist/media-viewer/package.tgz'));
const temporaryDirectory = mkdtempSync(path.join(tmpdir(), 'media-viewer-assets-'));

try {
  // Inspect fonts in the actual publishable archive.
  execFileSync('tar', ['-xzf', archive, '-C', temporaryDirectory]);
  const packageRoot = path.join(temporaryDirectory, 'package');

  function checkAsset(file, reference) {
    assert.ok(file.startsWith(packageRoot + path.sep), `Asset escapes package: ${reference}`);
    assert.ok(statSync(file, { throwIfNoEntry: false })?.isFile(), `Missing packaged asset: ${reference}`);
    assert.ok(statSync(file).size > 0, `Empty packaged asset: ${reference}`);
  }

  // GOV.UK generates font URLs through Sass helpers, so scanning the source
  // styles alone misses them. Compile the consumer imports using archived styles.
  const { css } = compileString('@use "govuk-frontend/govuk/all" as * with ($govuk-global-styles: true); @use "all" as mediaViewer;', {
    loadPaths: [path.join(repoRoot, 'node_modules'), path.join(packageRoot, 'assets'), repoRoot],
    logger: { warn() {}, debug() {} }
  });
  const fontUrls = new Set(
    [...css.matchAll(/@font-face\s*\{([^}]+)\}/g)].flatMap(([, face]) =>
      [...face.matchAll(/url\(\s*['"]?([^\s'"\)]+)['"]?\s*\)/g)].map(([, url]) => url)
    )
  );
  assert.ok(fontUrls.size > 0, 'No font URLs found in compiled consumer styles');
  for (const url of fontUrls) {
    assert.ok(url.startsWith('/assets/fonts/'), `Unsupported font asset path: ${url}`);
    checkAsset(path.resolve(packageRoot, '.' + url.split(/[?#]/)[0]), `compiled @font-face: ${url}`);
  }

  console.log(`Verified ${fontUrls.size} referenced fonts in ${path.relative(repoRoot, archive)}.`);
} finally {
  rmSync(temporaryDirectory, { recursive: true, force: true });
}
