import { expect, test } from "@playwright/test";

test.use({ hasTouch: true, isMobile: true });

for (const { path, viewport } of [
  { path: "/", viewport: { width: 375, height: 500 } },
  { path: "/modes/no-tick", viewport: { width: 667, height: 375 } },
]) {
  test(`${path}: board and controls fit a short mobile viewport`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto(path);
    await page.getByRole("button", { name: "Play", exact: true }).tap();
    const board = page.getByRole("region", { name: "ゲーム盤" });
    const pause = page.getByRole("button", { name: "一時停止" });
    await expect(pause).toBeInViewport({ ratio: 1 });
    await expect(board.locator('[data-state="empty"]').last()).toBeInViewport({
      ratio: 1,
    });

    await pause.tap();
    await page.getByRole("button", { name: "終了", exact: true }).tap();
    await page.getByRole("button", { name: "もう一度遊ぶ" }).tap();
    await expect(pause).toBeInViewport({ ratio: 1 });
  });
}
