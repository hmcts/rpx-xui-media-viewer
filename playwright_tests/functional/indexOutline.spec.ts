import { expect, test, mediaAssets } from '../fixtures/mediaViewerTest';

test.describe('PDF index and outline', () => {
  test('shows a created bookmark from the sidebar bookmark view', { tag: ['@e2e-functional', '@feature-index-outline'] }, async ({ mediaViewer }) => {
    await mediaViewer.bookmarks.stubApi();
    await mediaViewer.openDocument(mediaAssets.outlinePdf);
    await mediaViewer.bookmarks.open();
    const created = await mediaViewer.bookmarks.add('Outline bookmark');
    expect(created).toMatchObject({ name: 'Outline bookmark' });

    await mediaViewer.sidePanels.toggleIndex();
    await expect(mediaViewer.indexOutline.item('Index Page')).toBeVisible();
    await mediaViewer.sidePanels.toggleBookmarks();
    await expect(mediaViewer.bookmarks.name()).toHaveText('Outline bookmark');
    await expect(mediaViewer.bookmarks.panel).toBeVisible();
  });

  test('skip to index opens the index when the bookmarks panel is open', { tag: ['@e2e-functional', '@feature-index-outline'] }, async ({ mediaViewer, page }) => {
    await mediaViewer.bookmarks.stubApi();
    await mediaViewer.openDocument(mediaAssets.outlinePdf);
    await mediaViewer.bookmarks.open();
    await mediaViewer.bookmarks.add('Bookmark in side panel');
    await expect(mediaViewer.bookmarks.name()).toHaveText('Bookmark in side panel');
    await expect(mediaViewer.indexOutline.item('Index Page')).toBeHidden();

    const skipLink = page.getByRole('link', { name: 'Skip to index menu' });
    await skipLink.focus();
    await page.keyboard.press('Enter');

    await expect(page.locator('#sidebarContent')).toBeFocused();
    await expect(mediaViewer.indexOutline.item('Index Page')).toBeVisible();
    await expect(mediaViewer.bookmarks.name()).toBeHidden();
  });

  test('navigates a top-level outline document destination', { tag: ['@e2e-functional', '@feature-index-outline'] }, async ({ mediaViewer }) => {
    await mediaViewer.openDocument(mediaAssets.outlinePdf);
    await mediaViewer.sidePanels.toggleIndex();
    const title = 'Index Page';
    await expect(mediaViewer.indexOutline.item(title)).toBeVisible();
    await mediaViewer.indexOutline.item(title).click();
    await expect(mediaViewer.navigation.pageNumberInput).toHaveValue('2');
    await expect(mediaViewer.indexOutline.item(title)).toHaveClass(/highlightedOutlineItem/);
  });

  test('navigates a nested outline document destination and retains the parent selection', { tag: ['@e2e-functional', '@feature-index-outline'] }, async ({ mediaViewer }) => {
    await mediaViewer.openDocument(mediaAssets.outlinePdf);
    await mediaViewer.sidePanels.toggleIndex();
    const parentTitle = 'B. Section B - Applications and Orders';
    const childTitle = 'Prepared Discharge Final Order';
    const child = mediaViewer.indexOutline.item(childTitle).nth(1);
    await expect(child).toBeVisible();
    await child.click();
    await expect(mediaViewer.navigation.pageNumberInput).toHaveValue('8');
    await expect(child).toHaveClass(/highlightedOutlineItem/);
    await expect(mediaViewer.indexOutline.item(parentTitle)).toHaveClass(/highlightedOutlineItem/);
  });

  test('expands the bundle and navigates to both historical nested destinations', { tag: ['@e2e-functional', '@feature-index-outline'] }, async ({ mediaViewer }) => {
    await mediaViewer.openDocument(mediaAssets.outlinePdf);
    await mediaViewer.sidePanels.toggleIndex();

    const bundle = mediaViewer.indexOutline.item('Bundle').first();
    const bundleToggle = bundle.locator('..').locator(':scope > button.outlineItemToggler');
    const firstSection = mediaViewer.indexOutline.item('A. Section A - Chronology');
    await expect(firstSection).toBeVisible();
    await expect(bundleToggle).toHaveCount(1);
    await expect(bundleToggle).toHaveAttribute('aria-expanded', 'true');
    await bundleToggle.press('Enter');
    await expect(firstSection).toBeHidden();
    await expect(bundleToggle).toHaveAttribute('aria-expanded', 'false');
    await bundleToggle.press('Space');
    await expect(firstSection).toBeVisible();
    await expect(bundleToggle).toHaveAttribute('aria-expanded', 'true');

    const nestedDestinations = [
      { index: 0, page: '4' },
      { index: 4, page: '20' },
    ];
    for (const destination of nestedDestinations) {
      const link = mediaViewer.indexOutline.item('Prepared Discharge Final Order').nth(destination.index);
      await link.click();
      await expect(mediaViewer.navigation.pageNumberInput).toHaveValue(destination.page);
      await expect(link).toHaveClass(/highlightedOutlineItem/);
    }
  });
});
