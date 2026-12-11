import { test, expect, openList } from './fixtures';
import { LISTS, type ListKind } from '../replica/site';

for (const kind of ['ebupot', 'efaktur'] as ListKind[]) {
  test(`content script and catcher load on the routed ${kind} replica page`, async ({ page }) => {
    await openList(page, kind);

    expect(new URL(page.url()).origin).toBe('https://coretaxdjp.pajak.go.id');
    await expect(page.locator('html')).toHaveAttribute('data-ctd-content-script', 'ready');
    await expect(page.locator('html')).toHaveAttribute('data-ctd-catcher', 'ready');
    await expect(page.getByRole('heading', { name: LISTS[kind].title })).toBeVisible();
  });
}

test('the extension service worker is running', async ({ extensionId }) => {
  expect(extensionId).toMatch(/^[a-p]{32}$/);
});
