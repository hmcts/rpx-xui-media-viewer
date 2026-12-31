import { expect, mediaAssets, test } from '../fixtures/mediaViewerTest';

test.describe('Search', () => {
  test('finds a term in a PDF document', { tag: ['@e2e-functional', '@feature-search'] }, async ({ mediaViewer }) => {
    await mediaViewer.openDocument(mediaAssets.pdf);

    await expect(mediaViewer.loadState.pdfPage(1)).toBeVisible();
    await expect(mediaViewer.loadState.pdfPage(1)).toHaveAttribute('data-loaded', 'true');

    await mediaViewer.search.open();
    await expect(mediaViewer.search.input).toBeVisible();
    await expect(mediaViewer.search.results).toBeAttached();
    await expect(mediaViewer.search.results).toHaveText('');
    const liveRegion = await mediaViewer.search.results.elementHandle();

    await mediaViewer.search.searchFor('Based');
    await expect(mediaViewer.search.results).toHaveText('Found 1 of 24');
    expect(liveRegion).not.toBeNull();
    expect(await liveRegion!.evaluate(element => element.isConnected)).toBe(true);
  });

  test('navigates search results and reports an empty search', { tag: ['@e2e-functional', '@feature-search'] }, async ({ mediaViewer }) => {
    await mediaViewer.openDocument(mediaAssets.pdf);

    await mediaViewer.search.searchFor('Based');
    await expect(mediaViewer.search.results).toHaveText('Found 1 of 24');

    await mediaViewer.search.nextResult();
    await expect(mediaViewer.search.results).toHaveText('Found 2 of 24');

    await mediaViewer.search.previousResult();
    await expect(mediaViewer.search.results).toHaveText('Found 1 of 24');

    await mediaViewer.search.searchFor('term-that-does-not-exist');
    await expect(mediaViewer.search.results).toHaveText('No results found');
    await expect(mediaViewer.search.nextResultButton).toHaveCount(0);

    await mediaViewer.search.close();
    await expect(mediaViewer.search.input).toBeHidden();
  });

  test('moves to the next search result when Enter activates the focused result link', { tag: ['@e2e-functional', '@feature-search'] }, async ({ mediaViewer }) => {
    await mediaViewer.openDocument(mediaAssets.pdf);

    await mediaViewer.search.open();
    await mediaViewer.search.input.fill('Based');
    await mediaViewer.search.submitSearch();
    await expect(mediaViewer.search.results).toHaveText('Found 1 of 24');

    await mediaViewer.search.nextResultButton.focus();
    await expect(mediaViewer.search.nextResultButton).toBeFocused();
    await mediaViewer.search.pressEnterOnFocusedResult();
    await expect(mediaViewer.search.results).toHaveText('Found 2 of 24');
  });

  test('tabs through search controls to the current PDF result without resetting its page', { tag: ['@e2e-functional', '@feature-search'] }, async ({ page, mediaViewer }) => {
    await mediaViewer.openDocument(mediaAssets.pdf);
    await mediaViewer.search.open();
    await mediaViewer.search.input.fill('Based');
    await mediaViewer.search.submitSearch();
    await expect(mediaViewer.search.results).toHaveText('Found 1 of 24');

    const searchPanel = page.locator('mv-search-bar .document-searchbar');
    const selectedResult = page.locator('#viewerContainer .textLayer .highlight.selected').first();
    await expect(selectedResult).toBeVisible();
    const selectedPageNumber = () => selectedResult.evaluate((element) =>
      Number(element.closest('.page')?.getAttribute('data-page-number'))
    );

    for (let resultIndex = 0; resultIndex < 24 && (await selectedPageNumber()) <= 1; resultIndex += 1) {
      await mediaViewer.search.nextResult();
    }
    const pageBeforeLeavingSearch = await selectedPageNumber();
    expect(pageBeforeLeavingSearch).toBeGreaterThan(1);

    await mediaViewer.search.input.focus();
    await page.keyboard.press('Tab');
    await expect(mediaViewer.search.submitButton).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(mediaViewer.search.previousResultButton).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(mediaViewer.search.nextResultButton).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(mediaViewer.search.advancedOptionsButton).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(mediaViewer.search.closeButton).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(selectedResult).toBeFocused();
    await expect.poll(selectedPageNumber).toBe(pageBeforeLeavingSearch);

    const searchPanelBox = await searchPanel.boundingBox();
    const selectedResultBox = await selectedResult.boundingBox();
    if (!searchPanelBox || !selectedResultBox) {
      throw new Error('Expected the search panel and selected PDF result to have visible bounds');
    }

    expect(selectedResultBox.y).toBeGreaterThanOrEqual(searchPanelBox.y + searchPanelBox.height);
  });

  test('recovers from empty search results to a positive match', { tag: ['@e2e-functional', '@feature-search'] }, async ({ mediaViewer }) => {
    await mediaViewer.openDocument(mediaAssets.pdf);

    await mediaViewer.search.searchFor('term-that-does-not-exist');
    await expect(mediaViewer.search.results).toHaveText('No results found');

    await mediaViewer.search.searchFor('Based');
    await expect(mediaViewer.search.results).toHaveText('Found 1 of 24');
  });

  test('limits matches when exact case is selected', { tag: ['@e2e-functional', '@feature-search'] }, async ({ mediaViewer }) => {
    await mediaViewer.openDocument(mediaAssets.pdf);
    await mediaViewer.search.searchFor('Based');
    await expect(mediaViewer.search.results).toHaveText('Found 1 of 24');
    const allCaseMatches = Number((await mediaViewer.search.results.textContent())?.match(/of (\d+)/)?.[1]);

    expect(allCaseMatches).toBeGreaterThan(0);
    await expect(mediaViewer.search.advancedOptionsButton).toHaveText('Advanced');
    await expect(mediaViewer.search.advancedOptionsButton).toHaveAccessibleName('Advanced');
    await mediaViewer.search.openAdvancedOptions();
    await expect(mediaViewer.search.matchCaseCheckbox).toBeVisible();
    await mediaViewer.search.matchCaseCheckbox.check();
    await expect(mediaViewer.search.matchCaseCheckbox).toBeChecked();
    await expect.poll(async () => {
      const exactCaseMatches = Number((await mediaViewer.search.results.textContent())?.match(/of (\d+)/)?.[1]);
      return exactCaseMatches > 0 && exactCaseMatches < allCaseMatches;
    }).toBe(true);
  });

  test('excludes partial-word matches when whole-word search is selected', { tag: ['@e2e-functional', '@feature-search'] }, async ({ mediaViewer }) => {
    await mediaViewer.openDocument(mediaAssets.pdf);
    // `type` appears both as a standalone word and inside `typed`/`types` in
    // the checked-in PDF fixture, so it proves the whole-word filter rather
    // than relying on a term the document no longer contains.
    await mediaViewer.search.searchFor('type');
    await expect(mediaViewer.search.results).toContainText('of');
    const partialWordMatches = Number((await mediaViewer.search.results.textContent())?.match(/of (\d+)/)?.[1]);

    expect(partialWordMatches).toBeGreaterThan(0);
    await mediaViewer.search.openAdvancedOptions();
    await mediaViewer.search.wholeWordCheckbox.check();
    await expect(mediaViewer.search.wholeWordCheckbox).toBeChecked();
    await expect.poll(async () => {
      const wholeWordMatches = Number((await mediaViewer.search.results.textContent())?.match(/of (\d+)/)?.[1]);
      return wholeWordMatches > 0 && wholeWordMatches < partialWordMatches;
    }).toBe(true);
  });

  test('changes rendered PDF highlights when highlight-all is disabled and restored', { tag: ['@e2e-functional', '@feature-search'] }, async ({ mediaViewer }) => {
    await mediaViewer.openDocument(mediaAssets.pdf);
    await mediaViewer.search.searchFor('Dynamic');
    await expect.poll(() => mediaViewer.search.highlights.count()).toBeGreaterThan(1);

    await mediaViewer.search.openAdvancedOptions();
    await mediaViewer.search.highlightAllCheckbox.uncheck();
    await expect(mediaViewer.search.highlightAllCheckbox).not.toBeChecked();
    await expect.poll(() => mediaViewer.search.highlights.count()).toBe(1);

    await mediaViewer.search.highlightAllCheckbox.check();
    await expect(mediaViewer.search.highlightAllCheckbox).toBeChecked();
    await expect.poll(() => mediaViewer.search.highlights.count()).toBeGreaterThan(1);
  });
});
