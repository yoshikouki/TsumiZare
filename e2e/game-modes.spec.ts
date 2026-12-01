import { expect, test } from "@playwright/test";

test("each game mode is one tab stop and opens with Enter", async ({
  page,
}) => {
  await page.goto("/");
  const standard = page.getByRole("link", { name: "標準モード" });
  const stacking = page.getByRole("link", { name: "つみき" });
  await standard.focus();
  await page.keyboard.press("Tab");
  await expect(stacking).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/modes/no-tick");
});
