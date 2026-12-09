// paper dashboard（ADR-011）の HTTP の応答を決める純関数。ソケットを持たないので、テストから直接呼べる。
// - 閲覧専用: GET / HEAD だけを受ける。発注・取り消しなど state を書き換える口は作らない
// - Host ヘッダが 127.0.0.1:<port> / localhost:<port> 以外なら 403。外部のサイトが DNS rebinding で
//   このサーバーを自分のオリジンに見せかけ、仮想口座の中身を読み出すのを防ぐ（127.0.0.1 で待ち受けるだけでは防げない）。
//   port が 80 のときだけ、ブラウザが既定のポートを省いて送る 127.0.0.1 / localhost も通す
// - CSP で、このサーバー自身の JS / CSS / API 以外を読ませない。どの応答もキャッシュさせない
import { PAGE_CSS } from "./page-css.js";
import { PAGE_HTML } from "./page-html.js";
import { PAGE_JS } from "./page-js.js";
import type { DashboardSnapshot } from "./store.js";

export type DashboardRequest = { method?: string; url?: string; host?: string };
export type DashboardResponse = { status: number; headers: Record<string, string>; body: string };

const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

const COMMON: Record<string, string> = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
};

const STATIC: Record<string, { type: string; body: string }> = {
  "/": { type: "text/html; charset=utf-8", body: PAGE_HTML },
  "/app.js": { type: "text/javascript; charset=utf-8", body: PAGE_JS },
  "/app.css": { type: "text/css; charset=utf-8", body: PAGE_CSS },
};

export function routeDashboard(
  req: DashboardRequest,
  port: number,
  snapshot: () => DashboardSnapshot,
): DashboardResponse {
  if (!isAllowedHost(req.host, port)) return plain(403, "forbidden: unexpected Host header");
  if (req.method !== "GET" && req.method !== "HEAD") {
    const r = plain(405, "method not allowed (this dashboard is read-only)");
    return { ...r, headers: { ...r.headers, Allow: "GET, HEAD" } };
  }
  const path = (req.url ?? "/").split("?")[0];
  if (path === "/api/snapshot") {
    return {
      status: 200,
      headers: { ...COMMON, "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify(snapshot()),
    };
  }
  const asset = Object.hasOwn(STATIC, path) ? STATIC[path] : undefined;
  if (!asset) return plain(404, "not found");
  return {
    status: 200,
    headers: { ...COMMON, "Content-Type": asset.type, "Content-Security-Policy": CSP },
    body: asset.body,
  };
}

const LOCAL_NAMES = ["127.0.0.1", "localhost"];
// http の既定ポート。URL 標準ではこのポートを書かないので、ブラウザは Host からも省く
const HTTP_DEFAULT_PORT = 80;

export function isAllowedHost(host: string | undefined, port: number): boolean {
  const h = (host ?? "").toLowerCase();
  return LOCAL_NAMES.some(
    (name) => h === `${name}:${port}` || (port === HTTP_DEFAULT_PORT && h === name),
  );
}

function plain(status: number, body: string): DashboardResponse {
  return { status, headers: { ...COMMON, "Content-Type": "text/plain; charset=utf-8" }, body };
}
