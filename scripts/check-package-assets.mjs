import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('../', import.meta.url));
const archive = path.resolve(process.argv[2] || path.join(repoRoot, 'dist/media-viewer/package.tgz'));
const temporaryDirectory = mkdtempSync(path.join(tmpdir(), 'media-viewer-assets-'));

try {
  // Inspect the actual publishable archive, including its compiled runtime configuration.
  execFileSync('tar', ['-xzf', archive, '-C', temporaryDirectory]);
  const packageRoot = path.join(temporaryDirectory, 'package');
  const checked = new Set();

  function checkAsset(file, reference) {
    assert.ok(file.startsWith(packageRoot + path.sep), `Asset escapes package: ${reference}`);
    assert.ok(statSync(file, { throwIfNoEntry: false })?.isFile(), `Missing packaged asset: ${reference}`);
    assert.ok(statSync(file).size > 0, `Empty packaged asset: ${reference}`);
    checked.add(file);
  }

  function checkStyles(directory) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        checkStyles(file);
      } else if (/\.(scss|css)$/.test(entry.name)) {
        for (const match of readFileSync(file, 'utf8').matchAll(/url\(\s*['"]?([^\s'"\)]+)['"]?\s*\)/g)) {
          const url = match[1];
          if (/^(data:|https?:|\/\/|#)/.test(url)) continue;
          const assetPath = url.split(/[?#]/)[0];
          const target = assetPath.startsWith('/assets/')
            ? path.resolve(packageRoot, '.' + assetPath)
            : path.resolve(path.dirname(file), assetPath);
          checkAsset(target, `${path.relative(packageRoot, file)}: ${url}`);
        }
      }
    }
  }

  checkStyles(path.join(packageRoot, 'assets'));

  const bundle = readFileSync(path.join(packageRoot, 'fesm2022/hmcts-media-viewer.mjs'), 'utf8');
  const imagePaths = [...bundle.matchAll(/imageResourcesPath:\s*['"]([^'"]+)['"]/g)];
  assert.ok(imagePaths.length > 0, 'PDF.js imageResourcesPath missing from packaged runtime');
  // Use the installed PDF.js icon set so dependency upgrades also validate newly added icons.
  const pdfImages = path.join(repoRoot, 'projects/media-viewer/node_modules/pdfjs-dist/web/images');
  const annotationIcons = readdirSync(pdfImages).filter(name => /^annotation-.*\.svg$/.test(name));
  assert.ok(annotationIcons.includes('annotation-noicon.svg'), 'PDF.js fallback icon not found');
  for (const [, imagePath] of imagePaths) {
    assert.ok(imagePath.startsWith('/assets/') && imagePath.endsWith('/'), `Unsupported PDF.js image path: ${imagePath}`);
    for (const icon of annotationIcons) {
      checkAsset(path.resolve(packageRoot, '.' + imagePath, icon), imagePath + icon);
    }
  }

  console.log(`Verified ${checked.size} referenced image assets in ${path.relative(repoRoot, archive)}.`);
} finally {
  rmSync(temporaryDirectory, { recursive: true, force: true });
}
