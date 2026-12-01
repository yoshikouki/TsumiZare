import { readFile } from "node:fs/promises";
import { devices, expect, test } from "@playwright/test";

const STYLESHEET_PATTERN =
  /href="(?<hrefFirst>[^"]+)" rel="stylesheet"|rel="stylesheet" href="(?<relFirst>[^"]+)"/u;
const RESULT_FILENAME_PATTERN = /^TsumiZare-result-.*\.png$/u;
const FLIGHT_HEADERS: Record<string, string>[] = [
  { RSC: "1" },
  { Accept: "text/x-component" },
];

for (const path of ["/", "/modes/no-tick"]) {
  test(`${path}: HTML, Flight, metadata and static assets are served`, async ({
    request,
  }) => {
    const html = await request.get(path);
    expect(html.status()).toBe(200);
    expect(html.headers()["content-type"]).toContain("text/html");
    const body = await html.text();
    expect(body).toContain('<html lang="ja">');
    expect(body).toContain(`href="https://tsumizare.app${path}"`);
    const css = body.match(STYLESHEET_PATTERN);
    expect(css).not.toBeNull();
    const style = await request.get(
      css?.groups?.hrefFirst || css?.groups?.relFirst || "",
      {
        headers: { Accept: "text/css" },
      }
    );
    expect(style.status()).toBe(200);
    expect(style.headers()["content-type"]).toContain("text/css");
    await Promise.all(
      FLIGHT_HEADERS.map(async (headers) => {
        const flight = await request.get(path, { headers });
        expect(flight.status()).toBe(200);
        expect(flight.headers()["content-type"]).toContain("text/x-component");
        expect(flight.headers().vary).toContain("RSC");
        expect(flight.headers()["cache-control"]).toContain("no-store");
        expect(await flight.text()).toContain("GameSession");
      })
    );
  });
}

test("manifest, icons, fonts and missing routes are served", async ({
  request,
}) => {
  const manifest = await request.get("/manifest.webmanifest");
  expect(manifest.headers()["content-type"]).toContain(
    "application/manifest+json"
  );
  const data = await manifest.json();
  expect(data.name).toBe("TsumiZare");
  const icons = await Promise.all(
    data.icons.map((icon: { src: string }) => request.get(icon.src))
  );
  for (const icon of icons) {
    expect(icon.status()).toBe(200);
  }
  expect((await request.get("/fonts/Inter-Black.ttf")).status()).toBe(200);
  expect((await request.get("/missing")).status()).toBe(404);
});

test("the motion catalog is served only in development", async ({
  request,
}) => {
  const catalog = await request.get("/dev/motion");
  expect(catalog.status()).toBe(
    process.env.TEST_TARGET === "worker" ? 404 : 200
  );
});

test("home page links feedback to the contact form", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("link", { name: "フィードバックを送る" })
  ).toHaveAttribute("href", "https://yoshikouki.com/contact?topic=tsumizare");
});

for (const path of ["/", "/modes/no-tick"]) {
  test(`${path}: play, move, pause, resume, finish and save a result image`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => {
      errors.push(error.message);
      console.error(error.message);
    });
    page.on("console", (message) => {
      if (message.type() === "error") {
        console.error(message.text());
      }
    });
    await page.goto(path);
    const board = page.getByRole("region", { name: "ゲーム盤" });
    const active = board.locator('[data-state="active"]');
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect(active.first()).toBeVisible();
    const column = () =>
      active
        .first()
        .evaluate((cell) => Number(getComputedStyle(cell).gridColumnStart));
    const before = await column();
    await page.keyboard.press("ArrowLeft");
    await expect.poll(column).not.toBe(before);
    if (path === "/modes/no-tick") {
      const row = () =>
        active
          .first()
          .evaluate((cell) => Number(getComputedStyle(cell).gridRowStart) - 1);
      // A block placed where the next one spawns ends the game.
      await Array.from({ length: 5 }).reduce<Promise<void>>(
        (previous) => previous.then(() => page.keyboard.press("ArrowDown")),
        Promise.resolve()
      );
      await expect.poll(row).toBe(5);
      // In stacking mode the up key moves the block up instead of rotating it.
      await page.keyboard.press("ArrowUp");
      await expect.poll(row).toBe(4);
      await page.getByRole("button", { name: "ブロックを置く" }).click();
      await expect(
        board.locator('[data-state="filled"]').first()
      ).toBeVisible();
    }
    await page.getByRole("button", { name: "一時停止" }).click();
    await expect(
      page.getByRole("button", { name: "再開", exact: true })
    ).toBeVisible();
    await page.getByRole("button", { name: "再開", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "再開", exact: true })
    ).toHaveCount(0);
    await page.getByRole("button", { name: "一時停止" }).click();
    await page.getByRole("button", { name: "終了", exact: true }).click();
    const downloaded = page.waitForEvent("download");
    await page.getByRole("button", { name: "結果画像を保存" }).click();
    const download = await downloaded;
    expect(download.suggestedFilename()).toMatch(RESULT_FILENAME_PATTERN);
    const file = await download.path();
    expect(file).not.toBeNull();
    const png = await readFile(file as string);
    expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(1200);
    await page.getByRole("button", { name: "ゲーム選択に戻る" }).click();
    await expect(
      page.getByRole("button", { name: "Play", exact: true })
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "結果画像を保存" })
    ).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test.describe("touch controls", () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: devices["Pixel 7"].viewport,
  });

  test("horizontal and fast vertical swipes move the block in stacking mode", async ({
    page,
    context,
  }) => {
    await page.goto("/modes/no-tick");
    await page.getByRole("button", { name: "Play", exact: true }).click();
    const board = page.getByRole("region", { name: "ゲーム盤" });
    const active = board.locator('[data-state="active"]');
    await expect(active.first()).toBeVisible();
    const column = () =>
      active
        .first()
        .evaluate((cell) => Number(getComputedStyle(cell).gridColumnStart));
    const row = () =>
      active
        .first()
        .evaluate((cell) => Number(getComputedStyle(cell).gridRowStart));
    const bounds = await board.boundingBox();
    if (!bounds) {
      throw new Error("The game board is not visible");
    }
    const x = bounds.x + bounds.width / 2;
    const y = bounds.y + bounds.height / 2;
    const touch = await context.newCDPSession(page);
    async function swipe(dx: number, dy: number) {
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x, y }],
      });
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: x + dx, y: y + dy }],
      });
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
    }

    const initialColumn = await column();
    await swipe(-bounds.width / 4, 0);
    await expect.poll(column).toBe(initialColumn - 1);

    const initialRow = await row();
    await swipe(0, 120);
    await expect.poll(row).toBe(initialRow + 1);
    await swipe(0, -120);
    await expect.poll(row).toBe(initialRow);
  });
});
