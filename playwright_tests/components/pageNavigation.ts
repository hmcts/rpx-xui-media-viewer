import type { Locator, Page } from '@playwright/test';

export class PageNavigation {
  readonly previousPageButton: Locator;
  readonly nextPageButton: Locator;
  readonly pageNumberInput: Locator;
  readonly visiblePageNumberInput: Locator;
  readonly pageCount: Locator;

  constructor(private readonly page: Page) {
    this.previousPageButton = page.getByRole('button', { name: 'Previous page' });
    this.nextPageButton = page.getByRole('button', { name: 'Next page' });
    this.pageNumberInput = page.getByRole('spinbutton', { name: 'Page number' });
    this.visiblePageNumberInput = page.locator('#pageNumber:visible').first();
    this.pageCount = page.locator('#numPages');
  }

  async show(): Promise<void> {
    if (!(await this.page.getByRole('checkbox', { name: 'Toggle navigate' }).isChecked())) {
      await this.page.locator('label[for="navigate-btn-toggle"]').click();
    }
    if (!(await this.page.locator('#pageNumber:visible').count())) {
      await this.page.getByRole('button', { name: 'More options' }).click();
    }
  }

  async goToPage(pageNumber: number): Promise<void> {
    await this.pageNumberInput.fill(String(pageNumber));
    await this.pageNumberInput.press('Tab');
  }

  async goToNextPage(): Promise<void> {
    await this.nextPageButton.click();
  }

  async goToPreviousPage(): Promise<void> {
    await this.previousPageButton.click();
  }

  async currentPage(): Promise<number> {
    return Number(await this.pageNumberInput.inputValue());
  }
}
