import { dragRectangleTarget } from '../components/rectangleGesture';
import { annotationsTest, expect, mediaAssets, redactionsTest, test } from '../fixtures/mediaViewerTest';
import { offPageRectangle, rectangleGestureAnnotationSet } from '../fixtures/rectangleGestureAnnotations';
import { MediaViewerPage } from '../pages/mediaViewerPage';

const annotationPath = '/em-anno/annotations';
const markupPath = '/api/markups';

annotationsTest('persists a mouse drag in document coordinates after clockwise rotation', {
  tag: ['@e2e-functional', '@feature-annotations'],
}, async ({ mediaViewer, page }) => {
  await mediaViewer.openAnnotatedDocument(mediaAssets.pdf);
  const pdfPage = mediaViewer.loadState.pdfPage(1);
  await expect(pdfPage).toHaveAttribute('data-loaded', 'true');

  const created = page.waitForResponse(response => new URL(response.url()).pathname === annotationPath && response.request().method() === 'POST');
  await mediaViewer.annotations.drawOnPage(mediaViewer.loadState.drawSurface(1));
  const creation = await created;
  expect(creation.ok()).toBeTruthy();
  const initial = creation.request().postDataJSON();

  const orientation = await mediaViewer.loadState.pdfOrientation(1);
  await mediaViewer.rotation.clockwise();
  await expect.poll(() => mediaViewer.loadState.pdfOrientation(1)).not.toBe(orientation);
  const rectangle = mediaViewer.annotations.renderedRectangles;
  await expect(rectangle).toBeVisible();
  const zoom = Number(await mediaViewer.zoom.selectedValue());
  expect(zoom).toBeGreaterThan(0);
  const moved = page.waitForResponse(response => new URL(response.url()).pathname === annotationPath && response.request().method() === 'POST');
  await dragRectangleTarget(page, rectangle, { x: 40, y: 20 });
  const movement = await moved;
  expect(movement.ok()).toBeTruthy();
  const saved = movement.request().postDataJSON();
  expect(saved.id).toBe(initial.id);
  expect(saved.page).toBe(1);
  expect(saved.rectangles).toHaveLength(1);
  const [before] = initial.rectangles;
  const [after] = saved.rectangles;
  expect(Math.abs(after.x - before.x - 20 / zoom)).toBeLessThan(2);
  expect(Math.abs(after.y - before.y + 40 / zoom)).toBeLessThan(2);
  expect(Math.abs(after.width - before.width)).toBeLessThan(2);
  expect(Math.abs(after.height - before.height)).toBeLessThan(2);

  await mediaViewer.rotation.counterclockwise();
  await expect.poll(() => mediaViewer.loadState.pdfOrientation(1)).toBe(orientation);
  await mediaViewer.reloadDocument(mediaAssets.pdf);
  await expect(pdfPage).toHaveAttribute('data-loaded', 'true');
  await expect(rectangle).toBeVisible();
  const restoredZoom = Number(await mediaViewer.zoom.selectedValue());
  expect(restoredZoom).toBeGreaterThan(0);
  await expect.poll(async () => rectangle.evaluate((element, { savedRectangle, scale }) => {
    const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = element as HTMLElement;
    return Math.max(
      Math.abs(offsetLeft - savedRectangle.x * scale),
      Math.abs(offsetTop - savedRectangle.y * scale),
      Math.abs(offsetWidth - savedRectangle.width * scale),
      Math.abs(offsetHeight - savedRectangle.height * scale),
    );
  }, { savedRectangle: after, scale: restoredZoom })).toBeLessThan(2);
});

redactionsTest('resizes a redaction from its selected corner and clamps it to the minimum size', {
  tag: ['@e2e-functional', '@feature-redaction'],
}, async ({ mediaViewer, page }) => {
  await mediaViewer.goto();
  await mediaViewer.enableRedactions();
  await mediaViewer.loadDocument(mediaAssets.pdf.url, 'playwright-redaction-corner-case', mediaAssets.pdf.contentType);
  await mediaViewer.openRedactions();

  const created = page.waitForResponse(response => new URL(response.url()).pathname === markupPath && response.request().method() === 'POST');
  await mediaViewer.redactions.drawOnPage(mediaViewer.loadState.pdfPage(1));
  const creation = await created;
  expect(creation.ok()).toBeTruthy();
  const initial = creation.request().postDataJSON();
  const marker = mediaViewer.redactions.markers;
  await expect(marker).toBeVisible();
  await marker.click();
  const handle = marker.locator('.BOTTOM-RIGHT');
  await expect(handle).toBeVisible();
  const resized = page.waitForResponse(response => new URL(response.url()).pathname === markupPath && response.request().method() === 'POST');
  await dragRectangleTarget(page, handle, { x: -130, y: -80 });
  const resize = await resized;
  expect(resize.ok()).toBeTruthy();
  const saved = resize.request().postDataJSON();
  expect(saved.redactionId).toBe(initial.redactionId);
  expect(saved.page).toBe(1);
  expect(saved.rectangles).toHaveLength(1);
  const [before] = initial.rectangles;
  const [after] = saved.rectangles;
  expect(Math.abs(after.x - before.x)).toBeLessThan(1);
  expect(Math.abs(after.y - before.y)).toBeLessThan(1);
  await expect(marker).toHaveCSS('width', '20px');
  await expect(marker).toHaveCSS('height', '20px');
});

annotationsTest('ignores secondary-button drags and persists only the subsequent primary drag', {
  tag: ['@e2e-functional', '@feature-annotations'],
}, async ({ mediaViewer, page }) => {
  await mediaViewer.openAnnotatedDocument(mediaAssets.pdf);
  const pdfPage = mediaViewer.loadState.pdfPage(1);
  await expect(pdfPage).toHaveAttribute('data-loaded', 'true');
  const creation = page.waitForResponse(response => new URL(response.url()).pathname === annotationPath && response.request().method() === 'POST');
  await mediaViewer.annotations.drawOnPage(mediaViewer.loadState.drawSurface(1));
  await creation;
  const rectangle = mediaViewer.annotations.renderedRectangles;
  await expect(rectangle).toBeVisible();
  const originalStyle = await rectangle.getAttribute('style');
  const writes: unknown[] = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname === annotationPath && request.method() === 'POST') {
      writes.push(request.postDataJSON());
    }
  });

  await dragRectangleTarget(page, rectangle, { x: 35, y: 25 }, 'right');
  await expect(rectangle).toHaveAttribute('style', originalStyle);
  const moved = page.waitForResponse(response => new URL(response.url()).pathname === annotationPath && response.request().method() === 'POST');
  await dragRectangleTarget(page, rectangle, { x: 35, y: 25 });
  const movement = await moved;
  expect(movement.ok()).toBeTruthy();
  await expect(rectangle).not.toHaveAttribute('style', originalStyle);
  expect(writes).toEqual([movement.request().postDataJSON()]);
});

annotationsTest.describe('Touch rectangle gestures', () => {
  annotationsTest.use({ hasTouch: true });

  annotationsTest('rolls back a cancelled touch drag without saving', {
    tag: ['@e2e-functional', '@feature-annotations'],
  }, async ({ browserName, mediaViewer, page }) => {
    annotationsTest.skip(browserName !== 'chromium', 'Chromium exposes trusted touch movement and cancellation through CDP');
    await mediaViewer.openAnnotatedDocument(mediaAssets.pdf);
    await expect(mediaViewer.loadState.pdfPage(1)).toHaveAttribute('data-loaded', 'true');

    const creation = page.waitForResponse(response => new URL(response.url()).pathname === annotationPath && response.request().method() === 'POST');
    await mediaViewer.annotations.drawOnPage(mediaViewer.loadState.drawSurface(1));
    expect((await creation).ok()).toBeTruthy();

    const rectangle = mediaViewer.annotations.renderedRectangles;
    await rectangle.hover();
    const bounds = await rectangle.boundingBox();
    if (!bounds) {
      throw new Error('The touch drag target is not visible');
    }
    const x = bounds.x + bounds.width / 2;
    const y = bounds.y + bounds.height / 2;
    const initialStyle = await rectangle.getAttribute('style');
    const writes: string[] = [];
    page.on('request', request => {
      if (new URL(request.url()).pathname === annotationPath && request.method() === 'POST') {
        writes.push(request.url());
      }
    });

    const cdp = await page.context().newCDPSession(page);
    try {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + 45, y: y + 25 }] });
      await expect(rectangle).not.toHaveAttribute('style', initialStyle);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
      await expect(rectangle).toHaveAttribute('style', initialStyle);
      expect(writes).toHaveLength(0);
    } finally {
      await cdp.detach();
    }
  });
});

test('resizes a saved off-page annotation and reopens it with the fixed edge inside the page', {
  tag: ['@e2e-functional', '@feature-annotations'],
}, async ({ mediaViewer, page, context }) => {
  const annotationSet = rectangleGestureAnnotationSet([{ ...offPageRectangle }]);
  await mediaViewer.stubAnnotationResponses([annotationSet]);
  await mediaViewer.openAnnotatedDocument(mediaAssets.pdf);
  await expect(mediaViewer.loadState.pdfPage(1)).toHaveAttribute('data-loaded', 'true');
  const rectangle = mediaViewer.annotations.renderedRectangles;
  await expect(rectangle).toHaveCSS('left', /^-/);
  await rectangle.click();
  await expect(rectangle).toHaveClass(/selected/);
  await expect(mediaViewer.loadState.pdfCanvas(1)).toBeVisible();
  await expect(mediaViewer.loadState.pdfCanvas(1)).toHaveAttribute('width', /^[1-9]\d*$/);
  await expect(mediaViewer.loadState.pdfCanvas(1)).toHaveAttribute('height', /^[1-9]\d*$/);
  const handle = rectangle.locator('.BOTTOM-RIGHT');
  await expect(handle).toBeVisible();
  const zoom = Number(await mediaViewer.zoom.selectedValue());
  expect(zoom).toBeGreaterThan(0);

  const resized = page.waitForResponse(response => new URL(response.url()).pathname === annotationPath && response.request().method() === 'POST');
  // Move beyond the fixture's 20px off-page offset so the clamped rectangle changes size.
  const dx = 30;
  await dragRectangleTarget(page, handle, { x: dx, y: 0 });
  const response = await resized;
  expect(response.ok()).toBeTruthy();
  const saved = response.request().postDataJSON();
  expect(saved.rectangles).toHaveLength(1);
  const [geometry] = saved.rectangles;
  expect(geometry.id).toBe(offPageRectangle.id);
  expect(geometry.x).toBe(0);
  expect(Math.abs(geometry.width - (offPageRectangle.x + offPageRectangle.width + dx / zoom))).toBeLessThan(2);
  expect(Math.abs(geometry.height - offPageRectangle.height)).toBeLessThan(2);

  const reopened = new MediaViewerPage(await context.newPage());
  await reopened.stubAnnotationResponses([annotationSet]);
  await reopened.stubRotationResponses();
  await reopened.openAnnotatedDocument(mediaAssets.pdf);
  await expect(reopened.loadState.pdfPage(1)).toHaveAttribute('data-loaded', 'true');
  await expect(reopened.annotations.renderedRectangles).toHaveCSS('left', '0px');
});

test('selects a multi-box annotation without allowing pointer or keyboard moves', {
  tag: ['@e2e-functional', '@feature-annotations'],
}, async ({ mediaViewer, page }) => {
  const first = { ...offPageRectangle, x: 40 };
  const second = { ...first, id: 'pw-second-rectangle', x: 185 };
  await mediaViewer.stubAnnotationResponses([rectangleGestureAnnotationSet([first, second])]);
  await mediaViewer.openAnnotatedDocument(mediaAssets.pdf);
  await expect(mediaViewer.loadState.pdfPage(1)).toHaveAttribute('data-loaded', 'true');
  const rectangles = mediaViewer.annotations.renderedRectangles;
  await expect(rectangles).toHaveCount(2);
  const rectangle = rectangles.first();
  await rectangle.click();
  await expect(rectangle).toHaveClass(/selected/);
  await expect(rectangles.locator('.BOTTOM-RIGHT')).toHaveCount(0);
  const originalStyle = await rectangle.getAttribute('style');
  const writes: unknown[] = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname === annotationPath && request.method() === 'POST') {
      writes.push(request.postDataJSON());
    }
  });

  await dragRectangleTarget(page, rectangle, { x: 35, y: 25 });
  await expect(rectangle).toHaveAttribute('style', originalStyle);
  await rectangle.press('ArrowRight');
  await expect(rectangle).toHaveAttribute('style', originalStyle);
  expect(writes).toHaveLength(0);
});

test('saves a keyboard nudge in document coordinates and reopens the moved annotation', {
  tag: ['@e2e-functional', '@feature-annotations'],
}, async ({ mediaViewer, page, context }) => {
  const original = { ...offPageRectangle, x: 40 };
  const annotationSet = rectangleGestureAnnotationSet([original]);
  await mediaViewer.stubAnnotationResponses([annotationSet]);
  await mediaViewer.openAnnotatedDocument(mediaAssets.pdf);
  await expect(mediaViewer.loadState.pdfPage(1)).toHaveAttribute('data-loaded', 'true');

  const zoom = 1.25;
  await mediaViewer.zoom.select(zoom);
  const rectangle = mediaViewer.annotations.renderedRectangles;
  await expect(rectangle).toHaveCSS('left', `${original.x * zoom}px`);
  await rectangle.focus();
  await expect(rectangle).toBeFocused();
  await expect(rectangle).toHaveClass(/selected/);

  const writes: unknown[] = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname === annotationPath && request.method() === 'POST') {
      writes.push(request.postDataJSON());
    }
  });
  const moved = page.waitForResponse(response => new URL(response.url()).pathname === annotationPath && response.request().method() === 'POST');
  await page.keyboard.press('Shift+ArrowRight');
  const response = await moved;
  expect(response.ok()).toBeTruthy();
  const saved = response.request().postDataJSON();
  expect(saved.id).toBe(original.annotationId);
  expect(saved.page).toBe(1);
  expect(saved.rectangles).toHaveLength(1);
  const [geometry] = saved.rectangles;
  expect(geometry).toMatchObject({ id: original.id, annotationId: original.annotationId, x: original.x + 10 / zoom, y: original.y });
  expect(Math.abs(geometry.width - original.width)).toBeLessThan(1);
  expect(Math.abs(geometry.height - original.height)).toBeLessThan(1);
  await expect(rectangle).toBeFocused();

  const reopenedPage = await context.newPage();
  const reopened = new MediaViewerPage(reopenedPage);
  await reopened.stubAnnotationResponses([annotationSet]);
  await reopened.stubRotationResponses();
  await reopened.openAnnotatedDocument(mediaAssets.pdf);
  await expect(reopened.loadState.pdfPage(1)).toHaveAttribute('data-loaded', 'true');
  await expect(reopened.zoom.zoomSelect).toHaveValue('1');
  await expect(reopened.annotations.renderedRectangles).toHaveCSS('left', `${original.x + 10 / zoom}px`);
  expect(writes).toEqual([saved]);
});
