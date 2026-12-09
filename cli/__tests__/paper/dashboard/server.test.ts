// 100行超: 応答の純関数（Host 検査・メソッド・経路・ヘッダ）と、実ソケットでの待ち受け・停止・ポート衝突を網羅
import { createServer } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { isAllowedHost, routeDashboard } from "../../../paper-dashboard/routes.js";
import { type DashboardServer, startDashboardServer } from "../../../paper-dashboard/server.js";
import type { DashboardSnapshot } from "../../../paper-dashboard/store.js";

const snap: DashboardSnapshot = {
  polledAt: "2026-12-08T00:00:00.000Z",
  statePath: "/tmp/a.json",
  intervalSec: 60,
  sections: {
    assets: { data: [], error: null, updatedAt: null },
    orders: { data: [], error: null, updatedAt: null },
    pnl: { data: null, error: "x", updatedAt: null },
    margin: { data: null, error: null, updatedAt: null },
  },
  series: [],
};
const get = (url: string, host = "127.0.0.1:8787", method = "GET") =>
  routeDashboard({ method, url, host }, 8787, () => snap);

describe("routeDashboard", () => {
  it("/ は HTML を CSP 付きで返す", () => {
    const r = get("/");
    expect(r.status).toBe(200);
    expect(r.headers["Content-Type"]).toContain("text/html");
    expect(r.headers["Content-Security-Policy"]).toContain("script-src 'self'");
    expect(r.headers["Content-Security-Policy"]).not.toContain("unsafe-inline");
    expect(r.body).toContain("<!DOCTYPE html>");
  });

  it("/app.js と /app.css を返す", () => {
    expect(get("/app.js").headers["Content-Type"]).toContain("javascript");
    expect(get("/app.css").headers["Content-Type"]).toContain("text/css");
  });

  it("/api/snapshot はスナップショットを JSON で返す（クエリは無視）", () => {
    const r = get("/api/snapshot?t=1");
    expect(r.status).toBe(200);
    expect(JSON.parse(r.body)).toEqual(snap);
  });

  it("どの応答もキャッシュさせない", () => {
    for (const u of ["/", "/app.js", "/api/snapshot", "/nope"]) {
      expect(get(u).headers["Cache-Control"], u).toBe("no-store");
    }
  });

  it("知らない経路は 404（Object の既定プロパティ名も経路として扱わない）", () => {
    expect(get("/nope").status).toBe(404);
    expect(get("/constructor").status).toBe(404);
    expect(get("/__proto__").status).toBe(404);
  });

  it("GET / HEAD 以外は 405（閲覧専用。書き込みの口を作らない）", () => {
    for (const m of ["POST", "PUT", "DELETE", "PATCH"]) {
      const r = get("/api/snapshot", "127.0.0.1:8787", m);
      expect(r.status, m).toBe(405);
      expect(r.headers.Allow).toBe("GET, HEAD");
    }
    expect(get("/", "127.0.0.1:8787", "HEAD").status).toBe(200);
  });

  it("Host が 127.0.0.1 / localhost の待ち受けポート以外なら 403（DNS rebinding 対策）", () => {
    expect(get("/api/snapshot", "evil.example:8787").status).toBe(403);
    expect(get("/api/snapshot", "127.0.0.1:9999").status).toBe(403);
    expect(get("/api/snapshot", "").status).toBe(403);
    expect(get("/api/snapshot", "LOCALHOST:8787").status).toBe(200);
  });

  it("isAllowedHost は port まで一致を求める", () => {
    expect(isAllowedHost("localhost:8787", 8787)).toBe(true);
    expect(isAllowedHost("localhost", 8787)).toBe(false);
    expect(isAllowedHost("127.0.0.1", 8787)).toBe(false);
    expect(isAllowedHost(undefined, 8787)).toBe(false);
  });

  it("port 80 のときだけ、ブラウザが既定ポートを省いた Host も通す", () => {
    expect(isAllowedHost("127.0.0.1", 80)).toBe(true);
    expect(isAllowedHost("localhost", 80)).toBe(true);
    expect(isAllowedHost("127.0.0.1:80", 80)).toBe(true);
    // 省略形を通すのはローカルの名前だけ（DNS rebinding 対策は 80 でも同じ）
    expect(isAllowedHost("evil.example", 80)).toBe(false);
    expect(isAllowedHost("evil.example:80", 80)).toBe(false);
    expect(isAllowedHost("127.0.0.1:8787", 80)).toBe(false);
  });
});

describe("startDashboardServer", () => {
  let server: DashboardServer | undefined;
  afterEach(async () => {
    await server?.close();
    server = undefined;
  });

  it("127.0.0.1 で待ち受け、スナップショットを返す（port 0 は空きポート）", async () => {
    const r = await startDashboardServer(0, () => snap);
    if (!r.success) throw new Error(r.error);
    server = r.data;
    expect(server.url).toBe(`http://127.0.0.1:${server.port}/`);
    const res = await fetch(`${server.url}api/snapshot`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(snap);
  });

  it("close は keep-alive の接続が残っていても返る", async () => {
    const r = await startDashboardServer(0, () => snap);
    if (!r.success) throw new Error(r.error);
    await fetch(r.data.url, { keepalive: true });
    await expect(r.data.close()).resolves.toBeUndefined();
  });

  it("使用中のポートは PARAM の失敗にして、別の --port を案内する", async () => {
    const blocker = createServer();
    await new Promise<void>((res) => blocker.listen(0, "127.0.0.1", () => res()));
    const port = (blocker.address() as { port: number }).port;
    const r = await startDashboardServer(port, () => snap);
    blocker.close();
    expect(r.success).toBe(false);
    if (r.success) return;
    expect(r.exitCode).toBe(4);
    expect(r.error).toContain("--port");
  });
});
