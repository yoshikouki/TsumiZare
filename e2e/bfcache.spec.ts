import { expect, test } from "@playwright/test";

const STACKING_MODE = /^つみき/u;

test.skip(process.env.TEST_TARGET !== "worker", "Requires the built Worker");
test.use({
  channel: "chromium",
  launchOptions: { ignoreDefaultArgs: ["--disable-back-forward-cache"] },
});

test("back and forward restore the paused game and it can resume", async ({
  page,
}) => {
  const violations: string[] = [];
  page.on("console", (message) => {
    if (message.text().startsWith("CSP violation:")) {
      violations.push(message.text());
    }
  });
  await page.addInitScript(() => {
    const snapshot = () => {
      const cells = document
        .querySelector('[aria-label="ゲーム盤"]')
        ?.querySelectorAll(
          '[data-state="empty"], [data-state="filled"], [data-state="active"]'
        );
      return JSON.stringify(
        Array.from(cells ?? [], (cell) => {
          const state = cell.getAttribute("data-state");
          if (state === "active") {
            const { gridColumnStart, gridRowStart } = getComputedStyle(cell);
            return [gridColumnStart, gridRowStart];
          }
          return state;
        })
      );
    };

    let frozenBoard: string | undefined;
    // The game pauses on visibilitychange before Chromium freezes the page.
    document.addEventListener("freeze", () => {
      frozenBoard = snapshot();
      delete document.documentElement.dataset.restored;
    });
    window.addEventListener("pageshow", (event) => {
      const { dataset } = document.documentElement;
      dataset.restored = String(event.persisted);
      dataset.boardPreserved = String(snapshot() === frozenBoard);
    });
    document.addEventListener("securitypolicyviolation", (event) => {
      console.error(
        "CSP violation:",
        event.effectiveDirective,
        event.blockedURI
      );
    });
  });

  await page.goto("/modes/no-tick");
  await page
    .getByRole("banner")
    .getByRole("link", { name: "TsumiZare" })
    .click();
  await page.waitForURL("/");
  const board = page.getByRole("region", { name: "ゲーム盤" });
  const active = board.locator('[data-state="active"]').first();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(active).toBeVisible();
  await Array.from({ length: 25 }).reduce<Promise<void>>(
    (previous) => previous.then(() => page.keyboard.press("ArrowDown")),
    Promise.resolve()
  );
  await expect(board.locator('[data-state="filled"]').first()).toBeVisible();
  await expect(active).toBeVisible();

  const root = page.locator("html");
  const resume = page.getByRole("button", { name: "再開", exact: true });
  const expectRestoredGame = async () => {
    // BFCache restoration has no load event. Observe the commit and pageshow.
    await page.waitForURL("/", { waitUntil: "commit" });
    await expect(root).toHaveAttribute("data-restored", "true");
    await expect(root).toHaveAttribute("data-board-preserved", "true");
    await expect(resume).toBeVisible();
  };

  await page.evaluate(() => history.back());
  await page.waitForURL("/modes/no-tick", { waitUntil: "commit" });
  // Spend multiple gravity ticks away to test that the game does not catch up.
  await page.waitForTimeout(1500);
  await page.evaluate(() => history.forward());
  await expectRestoredGame();

  await resume.click();
  await page.getByRole("link", { name: STACKING_MODE }).click();
  await page.waitForURL("/modes/no-tick", { waitUntil: "commit" });
  await page.evaluate(() => history.back());
  await expectRestoredGame();

  const position = () =>
    active.evaluate((cell) => {
      const { gridColumnStart, gridRowStart } = getComputedStyle(cell);
      return { column: Number(gridColumnStart), row: Number(gridRowStart) };
    });
  const before = await position();
  await resume.click();
  await page.keyboard.press("ArrowLeft");
  await expect
    .poll(async () => (await position()).column)
    .toBe(before.column - 1);
  await expect
    .poll(async () => (await position()).row)
    .toBeGreaterThan(before.row);
  expect(violations).toEqual([]);
});
