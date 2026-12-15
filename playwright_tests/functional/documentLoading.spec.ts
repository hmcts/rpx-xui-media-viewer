import { expect, mediaAssets, test } from '../fixtures/mediaViewerTest';

test.describe('Document loading and media types', () => {
  test('loads an image fixture and confirms the rendered media state', { tag: ['@e2e-functional', '@feature-document-loading'] }, async ({ mediaViewer }) => {
    await mediaViewer.goto();
    await expect(mediaViewer.loadState.successMessage).toBeHidden();

    await Promise.all([
      expect(mediaViewer.loadState.successMessage).toBeVisible(),
      mediaViewer.loadDocument(mediaAssets.image.url, 'standalone-media-viewer-fixture', mediaAssets.image.contentType)
    ]);
    await expect(mediaViewer.loadState.image).toBeVisible();
  });

  test('replaces a rendered PDF with a second PDF and exposes its page contract', { tag: ['@e2e-functional', '@feature-document-loading'] }, async ({ mediaViewer }) => {
    await mediaViewer.openDocument(mediaAssets.pdf);
    await expect(mediaViewer.loadState.firstPdfPage).toHaveAttribute('data-loaded', 'true');

    await mediaViewer.loadDocument(
      mediaAssets.replacementPdf.url,
      'standalone-media-viewer-replacement',
      mediaAssets.replacementPdf.contentType
    );

    await expect(mediaViewer.navigation.pageCount).toHaveText(`/ ${mediaAssets.replacementPdf.pageCount}`);
    await expect(mediaViewer.loadState.firstPdfPage).toHaveAttribute('data-loaded', 'true');
    await expect(mediaViewer.loadState.pdfCanvas(1)).toHaveAttribute('width', /^[1-9]\d*$/);
  });

  test('reports an unsupported document type through the rendered viewer state', { tag: ['@e2e-functional', '@feature-document-loading'] }, async ({ mediaViewer }) => {
    await mediaViewer.openDocument(mediaAssets.unsupported);

    await expect(mediaViewer.loadState.unsupportedViewer).toBeVisible();
    await expect(mediaViewer.loadState.errorMessage).toContainText('UNSUPPORTED');
  });

  test('reports a failed PDF load through the rendered viewer state', { tag: ['@e2e-functional', '@feature-document-loading'] }, async ({ mediaViewer, page }) => {
    await mediaViewer.goto();
    const documentUrl = mediaViewer.resolveDocumentUrl('assets/missing.pdf');
    await page.route('**/assets/missing.pdf', async (route) => route.fulfill({ status: 404 }));
    const documentResponse = page.waitForResponse((response) => response.url() === documentUrl);

    await mediaViewer.submitDocumentDetails('assets/missing.pdf', 'playwright-missing-pdf', 'pdf');
    expect((await documentResponse).status()).toBe(404);
    await expect(mediaViewer.loadState.errorMessage).toContainText('FAILURE');
    await expect(mediaViewer.loadState.firstPdfPage).toHaveCount(0);
  });

  test('reports a failed image load through the rendered viewer state', { tag: ['@e2e-functional', '@feature-document-loading'] }, async ({ mediaViewer, page }) => {
    await mediaViewer.goto();
    const documentUrl = mediaViewer.resolveDocumentUrl('assets/missing-image.jpg');
    await page.route('**/assets/missing-image.jpg', async (route) => route.fulfill({ status: 404 }));
    const documentResponse = page.waitForResponse((response) => response.url() === documentUrl);

    await mediaViewer.submitDocumentDetails('assets/missing-image.jpg', 'playwright-missing-image', 'image');
    expect((await documentResponse).status()).toBe(404);
    await expect(mediaViewer.loadState.errorMessage).toContainText('FAILURE');
    await expect(mediaViewer.loadState.image).toHaveCount(0);
  });
});
