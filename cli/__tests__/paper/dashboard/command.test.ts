// 100行超: 入力検証（port / interval / duration）・未初期化・起動から停止までの流れ（SIGINT / --duration）・meta.statePath の申告を網羅
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type DashboardReady, paperDashboard } from "../../../commands/paper/dashboard.js";
import { paperInit } from "../../../commands/paper/init.js";
import type { PaperPnlOutput } from "../../../commands/paper/pnl-format.js";
import type { DashboardSnapshot, DashboardSources } from "../../../paper-dashboard/store.js";
import type { MarginStatusView } from "../../../paper-margin/status.js";
import type { Result } from "../../../types.js";

let dir: string;
let statePath: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "paper-dashboard-"));
  statePath = join(dir, "paper-state.json");
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const fakeSources = (): DashboardSources => ({
  assets: async () => ({
    success: true,
    data: [{ asset: "jpy", total: 5, locked: 0, available: 5 }],
  }),
  orders: async () => ({ success: true, data: [] }),
  pnl: async () => ({
    success: true,
    data: {
      perPair: {},
      total: { realizedPnl: 0, unrealizedPnl: 12, totalPnl: 12 },
    } as unknown as PaperPnlOutput,
  }),
  margin: async () => ({ success: true, data: { status: "NORMAL" } as MarginStatusView }),
});

// 最初の取得が終わるまで /api/snapshot を読み直す（待ち受けの開始と最初の取得は並行して進む）
async function readFirstSnapshot(url: string): Promise<DashboardSnapshot> {
  for (let i = 0; i < 50; i++) {
    const s = (await (await fetch(`${url}api/snapshot`)).json()) as DashboardSnapshot;
    if (s.polledAt) return s;
    await new Promise((res) => setTimeout(res, 20));
  }
  throw new Error("first refresh did not finish");
}

describe("paper dashboard: 入力検証", () => {
  it.each([
    ["port", { port: "abc" }, "--port"],
    ["port", { port: "70000" }, "--port"],
    ["port", { port: "-1" }, "--port"],
    ["interval", { interval: "10" }, "--interval"],
    ["interval", { interval: "3601" }, "--interval"],
    ["interval", { interval: "1.5" }, "--interval"],
    ["duration", { duration: "0" }, "--duration"],
    ["duration", { duration: "abc" }, "--duration"],
    // setTimeout の上限（2^31-1 ms）を超えると即座に止まってしまうので弾く
    ["duration", { duration: "2147484" }, "--duration"],
  ])("不正な %s は PARAM（API を叩かず待ち受けもしない）", async (_k, input, flag) => {
    const sources = fakeSources();
    const spy = vi.spyOn(sources, "assets");
    const onReady = vi.fn();
    const r = await paperDashboard({ ...input, statePath, sources, onReady });
    expect(r.success).toBe(false);
    if (r.success) return;
    expect(r.exitCode).toBe(4);
    expect(r.error).toContain(flag);
    expect(onReady).not.toHaveBeenCalled();
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("paper dashboard: 起動と停止", () => {
  it("未初期化なら待ち受けを始めず init を案内する", async () => {
    const onReady = vi.fn();
    const r = await paperDashboard({ port: "0", statePath, sources: fakeSources(), onReady });
    expect(r.success).toBe(false);
    if (r.success) return;
    expect(r.error).toContain("paper init");
    expect(onReady).not.toHaveBeenCalled();
  });

  it("URL を申告して待ち受け、取得した値を /api/snapshot で返す", async () => {
    await paperInit({ jpy: "1000000", statePath });
    let ready: Result<DashboardReady> | undefined;
    let snap: DashboardSnapshot | undefined;
    let fetchError: unknown;
    // 停止はタイマーに任せず、HTTP の確認が終わってから SIGINT で止める（確認の途中で閉じないように）
    const r = await paperDashboard({
      port: "0",
      interval: "30",
      statePath,
      sources: fakeSources(),
      onReady: (x) => {
        ready = x;
        if (!x.success) return;
        void readFirstSnapshot(x.data.url)
          .then((s) => {
            snap = s;
          })
          .catch((e) => {
            fetchError = e;
          })
          .finally(() => process.emit("SIGINT"));
      },
    });
    expect(fetchError).toBeUndefined();
    expect(r.success).toBe(true);
    if (!r.success || !ready?.success) return;
    expect(r.data.reason).toBe("SIGINT");
    expect(ready.data.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/);
    expect(ready.data.intervalSec).toBe(30);
    // 全 paper コマンドと同じく、実際に読む state file を申告する
    expect(ready.meta?.statePath).toBe(resolve(statePath));
    expect(snap?.sections.pnl.data?.total.totalPnl).toBe(12);
    expect(snap?.intervalSec).toBe(30);
    // 止めた後はもう接続できない
    await expect(fetch(ready.data.url)).rejects.toThrow();
  });

  it("--duration 秒で止まり、止めた後は接続できない", async () => {
    await paperInit({ jpy: "1000000", statePath });
    let url = "";
    const r = await paperDashboard({
      port: "0",
      duration: "0.05",
      statePath,
      sources: fakeSources(),
      onReady: (x) => {
        if (x.success) url = x.data.url;
      },
    });
    expect(r.success).toBe(true);
    if (!r.success) return;
    expect(r.data.reason).toBe("duration");
    expect(url).not.toBe("");
    await expect(fetch(url)).rejects.toThrow();
  });

  it("既定の取得間隔は 60 秒", async () => {
    await paperInit({ jpy: "1000000", statePath });
    let interval = 0;
    await paperDashboard({
      port: "0",
      duration: "0.05",
      statePath,
      sources: fakeSources(),
      onReady: (x) => {
        if (x.success) interval = x.data.intervalSec;
      },
    });
    expect(interval).toBe(60);
  });

  it("SIGINT / SIGTERM のハンドラは停止後に外れる", async () => {
    await paperInit({ jpy: "1000000", statePath });
    const beforeInt = process.listenerCount("SIGINT");
    const beforeTerm = process.listenerCount("SIGTERM");
    await paperDashboard({ port: "0", duration: "0.05", statePath, sources: fakeSources() });
    expect(process.listenerCount("SIGINT")).toBe(beforeInt);
    expect(process.listenerCount("SIGTERM")).toBe(beforeTerm);
  });
});
