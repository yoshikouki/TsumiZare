import { expect, test } from "@playwright/test";

const NONCE = /'nonce-(?<nonce>[^']+)'/u;
const BEACON_SCRIPT =
  /<script[^>]+src="https:\/\/static\.cloudflareinsights\.com\/beacon\.min\.js"[^>]*>/u;

test.skip(
  process.env.TEST_TARGET !== "worker",
  "The policy is on built Worker responses"
);

test("the Worker binds script nonces to individual HTML responses", async ({
  request,
}) => {
  const first = await request.get("/");
  const second = await request.get("/");
  const policy = first.headers()["content-security-policy"];
  const nonce = policy?.match(NONCE)?.groups?.nonce;

  expect(policy).toContain("base-uri 'none'");
  expect(nonce).toBeTruthy();
  expect(await first.text()).toContain(`nonce="${nonce}"`);
  expect(
    second.headers()["content-security-policy"]?.match(NONCE)?.groups?.nonce
  ).not.toBe(nonce);

  const productionHost = await request.get("/", {
    headers: { Host: "tsumizare.app" },
  });
  const beaconNonce = productionHost
    .headers()
    ["content-security-policy"]?.match(NONCE)?.groups?.nonce;
  const beacon = (await productionHost.text()).match(BEACON_SCRIPT)?.[0];
  expect(beaconNonce).toBeTruthy();
  expect(beacon).toContain(`nonce="${beaconNonce}"`);
});

for (const path of ["/", "/modes/no-tick"]) {
  test(`${path}: conditional HTML requests get a full response with a fresh nonce`, async ({
    request,
  }) => {
    const responses = await Promise.all([
      request.get(path),
      request.get(path, { headers: { "If-None-Match": "*" } }),
      request.get(path, {
        headers: { "If-Modified-Since": new Date().toUTCString() },
      }),
    ]);
    const nonces = await Promise.all(
      responses.map(async (response) => {
        const headers = response.headers();
        expect(response.status()).toBe(200);
        expect(headers["cache-control"]).toBe("private, no-cache");
        expect(headers.etag).toBeUndefined();
        expect(headers["last-modified"]).toBeUndefined();
        const nonce =
          headers["content-security-policy"]?.match(NONCE)?.groups?.nonce;
        expect(nonce).toBeTruthy();
        expect(await response.text()).toContain(`nonce="${nonce}"`);
        return nonce;
      })
    );
    expect(new Set(nonces).size).toBe(responses.length);
  });
}

test("HTML, Flight, JSON, missing pages and static files have nosniff", async ({
  request,
}) => {
  const responses = await Promise.all([
    request.get("/"),
    request.get("/", { headers: { RSC: "1" } }),
    request.get("/healthz"),
    request.get("/manifest.webmanifest"),
    request.get("/missing"),
    request.get("/favicon.svg"),
  ]);
  expect(responses.map((response) => response.status())).toEqual([
    200, 200, 200, 200, 404, 200,
  ]);
  expect(
    responses.map((response) => response.headers()["x-content-type-options"])
  ).toEqual(responses.map(() => "nosniff"));
});

test("playing and saving a result image works under the Worker policy", async ({
  page,
}) => {
  const violations: string[] = [];
  page.on("console", (message) => {
    if (message.text().startsWith("CSP violation:")) {
      violations.push(message.text());
    }
  });
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      console.error(
        "CSP violation:",
        event.effectiveDirective,
        event.blockedURI
      );
    });
  });
  const response = await page.goto("/modes/no-tick");
  expect(response?.headers()["content-security-policy"]).toContain(
    "script-src"
  );
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.getByRole("button", { name: "一時停止" }).click();
  await page.getByRole("button", { name: "終了", exact: true }).click();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "結果画像を保存" }).click(),
  ]);
  expect(await download.failure()).toBeNull();
  expect(violations).toEqual([]);
});
