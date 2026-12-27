import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

const PNG_FILENAME = /^TsumiZare-result-.*\.png$/u;

async function showResult(page: Page) {
  await page.goto("/modes/no-tick");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.getByRole("button", { name: "一時停止" }).click();
  await page.getByRole("button", { name: "終了", exact: true }).click();
  return page.getByRole("button", { name: "結果を共有" });
}

for (const textOnly of [false, true]) {
  test(`sharing saves the PNG if the browser ${textOnly ? "can only share text" : "cannot share"}`, async ({
    page,
  }) => {
    const share = await showResult(page);
    await page.evaluate((supportsText) => {
      Object.defineProperties(navigator, {
        share: {
          value: supportsText
            ? (data: ShareData) =>
                data.files?.length
                  ? Promise.reject(new TypeError("File sharing unavailable"))
                  : Promise.resolve()
            : undefined,
        },
        canShare: {
          value: supportsText
            ? (data: ShareData) => !data.files?.length
            : undefined,
        },
      });
    }, textOnly);

    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 5000 }),
      share.click(),
    ]);
    expect(download.suggestedFilename()).toMatch(PNG_FILENAME);
    expect(await download.failure()).toBeNull();
    await expect(share).toBeVisible();
  });
}

test("sharing sends the PNG and the displayed score to the native share API", async ({
  page,
}) => {
  const share = await showResult(page);
  const calls = await page.evaluateHandle(() => {
    const received: ShareData[] = [];
    Object.defineProperties(navigator, {
      share: {
        value: (data: ShareData) => {
          received.push(data);
          return Promise.resolve();
        },
      },
      canShare: { value: (data: ShareData) => data.files?.length === 1 },
    });
    return received;
  });

  await share.click();
  await expect
    .poll(() =>
      calls.evaluate((received) =>
        received.map(({ title, files }) => ({
          title,
          files: files?.map(({ name, type }) => ({ name, type })),
        }))
      )
    )
    .toEqual([
      {
        title: "TsumiZare Result: 0 points",
        files: [
          {
            name: expect.stringMatching(PNG_FILENAME),
            type: "image/png",
          },
        ],
      },
    ]);
});
