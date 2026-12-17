import type { Locator, Page } from '@playwright/test';

export async function dragRectangleTarget(
  page: Page,
  target: Locator,
  delta: { x: number; y: number },
  button: 'left' | 'right' = 'left',
): Promise<void> {
  await target.hover();
  const bounds = await target.boundingBox();
  if (!bounds) {
    throw new Error('The rectangle gesture target is not visible');
  }
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down({ button });
  await page.mouse.move(x + delta.x, y + delta.y, { steps: 5 });
  await page.mouse.up({ button });
}
