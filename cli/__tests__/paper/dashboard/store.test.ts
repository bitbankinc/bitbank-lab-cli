// 100行超: 欄の成功・失敗・前回値の保持・推移の上限・取得の重複防止の各シナリオを網羅
import { describe, expect, it, vi } from "vitest";
import type { PaperPnlOutput } from "../../../commands/paper/pnl-format.js";
import { createDashboardStore, type DashboardSources } from "../../../paper-dashboard/store.js";
import type { MarginStatusView } from "../../../paper-margin/status.js";
import type { Result } from "../../../types.js";

const T0 = Date.parse("2026-12-08T00:00:00Z");

function pnl(spot: number, margin?: number): PaperPnlOutput {
  const total = { realizedPnl: 0, unrealizedPnl: spot, totalPnl: spot };
  const out: PaperPnlOutput = { perPair: {}, total } as PaperPnlOutput;
  if (margin === undefined) return out;
  return {
    ...out,
    margin: {
      perPosition: [],
      total: { realizedPnl: 0, unrealizedPnl: margin, totalPnl: margin },
    },
  };
}

function ok<T>(data: T, statePath = "/tmp/a.json"): Result<T> {
  return { success: true, data, meta: { statePath } } as Result<T>;
}

function sources(over: Partial<DashboardSources> = {}): DashboardSources {
  return {
    assets: async () => ok([{ asset: "jpy", total: 1, locked: 0, available: 1 }]),
    orders: async () => ok([]),
    pnl: async () => ok(pnl(100)),
    margin: async () => ok({ status: "NORMAL" } as MarginStatusView),
    ...over,
  };
}

describe("paper dashboard store", () => {
  it("取得前は全欄が空で polledAt は null", () => {
    const s = createDashboardStore({ sources: sources(), intervalSec: 60 }).snapshot();
    expect(s.polledAt).toBeNull();
    expect(s.sections.pnl).toEqual({ data: null, error: null, updatedAt: null });
    expect(s.series).toEqual([]);
  });

  it("各コマンドの出力をそのまま欄に入れ、meta.statePath を申告する", async () => {
    const store = createDashboardStore({ sources: sources(), intervalSec: 60, now: () => T0 });
    await store.refresh();
    const s = store.snapshot();
    expect(s.sections.assets.data).toEqual([{ asset: "jpy", total: 1, locked: 0, available: 1 }]);
    expect(s.sections.pnl.data?.total.totalPnl).toBe(100);
    expect(s.sections.margin.data?.status).toBe("NORMAL");
    expect(s.statePath).toBe("/tmp/a.json");
    expect(s.polledAt).toBe("2026-12-08T00:00:00.000Z");
    expect(s.intervalSec).toBe(60);
  });

  it("推移は現物と信用の totalPnl を別々に積み、合算しない", async () => {
    const store = createDashboardStore({
      sources: sources({ pnl: async () => ok(pnl(100, -30)) }),
      intervalSec: 60,
      now: () => T0,
    });
    await store.refresh();
    expect(store.snapshot().series).toEqual([
      { at: "2026-12-08T00:00:00.000Z", spot: 100, margin: -30 },
    ]);
  });

  it("信用が無ければ margin は null", async () => {
    const store = createDashboardStore({ sources: sources(), intervalSec: 60, now: () => T0 });
    await store.refresh();
    expect(store.snapshot().series[0].margin).toBeNull();
  });

  it("失敗した欄は前回の値と更新時刻を残し、error を申告する", async () => {
    let fail = false;
    let t = T0;
    const store = createDashboardStore({
      sources: sources({
        pnl: async () => (fail ? { success: false, error: "ticker down" } : ok(pnl(100))),
      }),
      intervalSec: 60,
      now: () => t,
    });
    await store.refresh();
    fail = true;
    t = T0 + 60_000;
    await store.refresh();
    const s = store.snapshot();
    expect(s.sections.pnl.data?.total.totalPnl).toBe(100);
    expect(s.sections.pnl.error).toBe("ticker down");
    expect(s.sections.pnl.updatedAt).toBe("2026-12-08T00:00:00.000Z");
    expect(s.sections.assets.updatedAt).toBe("2026-12-08T00:01:00.000Z");
    // 失敗した回は推移に点を足さない
    expect(s.series).toHaveLength(1);
  });

  it("成功すれば error は null に戻る", async () => {
    let fail = true;
    const store = createDashboardStore({
      sources: sources({ orders: async () => (fail ? { success: false, error: "x" } : ok([])) }),
      intervalSec: 60,
    });
    await store.refresh();
    expect(store.snapshot().sections.orders.error).toBe("x");
    fail = false;
    await store.refresh();
    expect(store.snapshot().sections.orders.error).toBeNull();
  });

  it("取得関数の想定外の例外は欄の失敗に変え、他の欄は続ける", async () => {
    const store = createDashboardStore({
      sources: sources({ assets: () => Promise.reject(new Error("boom")) }),
      intervalSec: 60,
    });
    await store.refresh();
    const s = store.snapshot();
    expect(s.sections.assets.error).toContain("boom");
    expect(s.sections.pnl.data).not.toBeNull();
  });

  it("推移は maxPoints を超えたら古い点から捨てる", async () => {
    let t = T0;
    const store = createDashboardStore({
      sources: sources(),
      intervalSec: 60,
      maxPoints: 2,
      now: () => t,
    });
    for (let i = 0; i < 3; i++) {
      t = T0 + i * 60_000;
      await store.refresh();
    }
    expect(store.snapshot().series.map((p) => p.at)).toEqual([
      "2026-12-08T00:01:00.000Z",
      "2026-12-08T00:02:00.000Z",
    ]);
  });

  it("取得中に refresh を重ねて呼んでも取得は 1 回", async () => {
    const assets = vi.fn(async () => ok([]));
    const store = createDashboardStore({ sources: sources({ assets }), intervalSec: 60 });
    await Promise.all([store.refresh(), store.refresh()]);
    expect(assets).toHaveBeenCalledTimes(1);
  });

  it("欄は assets → orders → pnl → margin の順に 1 つずつ呼ぶ（lazy tick の lock を取り合わない）", async () => {
    const order: string[] = [];
    const track =
      <T>(name: string, v: Result<T>) =>
      async () => {
        order.push(`${name}:start`);
        await Promise.resolve();
        order.push(`${name}:end`);
        return v;
      };
    const store = createDashboardStore({
      sources: {
        assets: track("assets", ok([])),
        orders: track("orders", ok([])),
        pnl: track("pnl", ok(pnl(0))),
        margin: track("margin", ok({ status: "NORMAL" } as MarginStatusView)),
      },
      intervalSec: 60,
    });
    await store.refresh();
    expect(order).toEqual([
      "assets:start",
      "assets:end",
      "orders:start",
      "orders:end",
      "pnl:start",
      "pnl:end",
      "margin:start",
      "margin:end",
    ]);
  });
});
