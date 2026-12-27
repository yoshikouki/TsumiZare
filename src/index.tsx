import type { HonoRouteSource } from "@yoshikouki/hono-file-router";
import { createFileRouter } from "@yoshikouki/hono-file-router";
import { rscRenderer } from "@yoshikouki/hono-rsc-renderer";
import { Hono } from "hono";
import { NONCE, secureHeaders } from "hono/secure-headers";
import { Document } from "@/components/document";
import type { AppEnv } from "@/lib/app-env";

const app = new Hono<AppEnv>({ strict: false });

app.use(
  "*",
  secureHeaders({
    strictTransportSecurity: "max-age=15552000",
    contentSecurityPolicy: import.meta.env.PROD
      ? {
          defaultSrc: ["'self'"],
          baseUri: ["'none'"],
          objectSrc: ["'none'"],
          // Satori compiles its layout engine from WebAssembly in the browser.
          scriptSrc: ["'self'", NONCE, "'wasm-unsafe-eval'"],
          styleSrcAttr: ["'unsafe-inline'"],
          imgSrc: ["'self'", "data:"],
          connectSrc: ["'self'", "https://cloudflareinsights.com"],
        }
      : undefined,
  })
);

app.use("*", async (c, next) => {
  await next();
  if (c.res.headers.get("Content-Type")?.split(";")[0] === "text/html") {
    c.header("Cache-Control", "private, no-cache");
  }
});

app.use(
  "*",
  rscRenderer<AppEnv>(
    (props, c) => (
      <Document
        pathname={c.req.path}
        analytics={new URL(c.req.url).hostname === "tsumizare.app"}
        nonce={c.get("secureHeadersNonce")}
      >
        {props.children}
      </Document>
    ),
    {
      getNonce: (c) => c.get("secureHeadersNonce"),
      onError: (error) => console.error(error),
    }
  )
);

app.route(
  "/",
  createFileRouter({
    sources: [
      {
        files: import.meta.glob<HonoRouteSource<AppEnv>>("./**/*.{ts,tsx}", {
          base: "./routes",
          eager: true,
        }),
      },
    ],
    strict: false,
  })
);

app.notFound((c) => {
  c.status(404);
  return c.render(
    <main>
      <h1>ページが見つかりません</h1>
      <a href="/">TsumiZareへ戻る</a>
    </main>
  );
});

export default app.fetch;

if (import.meta.hot) {
  import.meta.hot.accept();
}
