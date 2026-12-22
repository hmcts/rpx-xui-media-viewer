const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const mediaViewerPackage = JSON.parse(
  readFileSync(path.join(__dirname, '../../projects/media-viewer/package.json'), 'utf8')
);

test('Media Viewer accepts the Angular 22 and Core facade Translation prerelease peers explicitly', () => {
  assert.equal(
    mediaViewerPackage.peerDependencies['rpx-xui-translation'],
    '^1.2.18 || 1.2.20-angular-22-upgrade || 1.2.21-core-alpha.1'
  );
});
