// 100行超: trade create-margin-order の安全ガード（dry-run 既定・二段ロック・現物フレーズの流用拒否）、
// side × position_side の 4 組合せのラベルと --intent のクロスチェック、送る body、監査ログを 1 か所で検査する
// （docs/dev/margin-order-plan.md Step 4 の項目をそのまま並べる）
import { existsSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMarginOrder } from "../../commands/trade/create-margin-order.js";
import { tradeCommands } from "../../commands/trade-handlers.js";
import { EXIT } from "../../exit-codes.js";
import { machineOutput } from "../../output.js";
import { printDryRunBox } from "../../output-dry-run.js";
import type { DryRunData } from "../../types.js";
import { captureStdout, TEST_CREDS } from "../test-helpers.js";

const PHRASE = "I-UNDERSTAND-CREATE-MARGIN-ORDER";
const LONG_CLOSE = {
  ...{ pair: "btc_jpy", side: "sell", positionSide: "long", type: "limit" },
  ...{ price: "15000000", amount: "0.001" },
};
const ORDER_RESPONSE = {
  success: 1,
  data: {
    ...{ order_id: 456, pair: "btc_jpy", side: "sell", type: "limit", position_side: "long" },
    ...{ start_amount: "0.001", remaining_amount: "0.001", executed_amount: "0" },
    ...{ price: "15000000", post_only: false, average_price: "0", ordered_at: 1700000000000 },
    status: "UNFILLED",
  },
};

/** 送った body を控える fetch。呼ばれたかどうかの検査にも使う */
function recordingFetch() {
  const bodies: unknown[] = [];
  const fetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify(ORDER_RESPONSE));
  });
  return { fetch: fetch as unknown as typeof globalThis.fetch, spy: fetch, bodies };
}
const optsWith = (fetch: typeof globalThis.fetch) => ({
  ...{ fetch, retries: 0, credentials: TEST_CREDS, nonce: "1" },
});

afterEach(() => {
  vi.restoreAllMocks();
  process.exitCode = undefined;
});

describe("dry-run (default)", () => {
  it("returns the operation label, the margin note and position_side in the body, without any request", async () => {
    const globalFetch = vi.spyOn(globalThis, "fetch");
    const r = await createMarginOrder(LONG_CLOSE);
    expect(globalFetch).not.toHaveBeenCalled(); // 信用は手数料を見積らないので public も叩かない
    if (!r.success) throw new Error(r.error);
    const d = r.data as DryRunData;
    expect(d.dryRun).toBe(true);
    expect(d.operation).toEqual({ label: "ロング返済（sell × long）", intent: "close" });
    expect(d.note).toContain("信用の手数料・利息は見積りに含みません");
    expect(d.fee).toBeUndefined();
    expect(d.body).toEqual({
      ...{ pair: "btc_jpy", side: "sell", position_side: "long", type: "limit" },
      ...{ amount: "0.001", price: "15000000" },
    });
    expect(d.confirmPhrase).toBe(PHRASE);
    expect(d.executeHint).toBe(
      "npx bitbank trade create-margin-order --pair=btc_jpy --side=sell --position-side=long " +
        `--type=limit --price=15000000 --amount=0.001 --execute --confirm=${PHRASE}`,
    );
  });

  it("carries --intent into the execute hint so the approved command keeps the cross-check", async () => {
    const r = await createMarginOrder({ ...LONG_CLOSE, intent: "close" });
    expect(r.success && (r.data as DryRunData).executeHint).toContain("--intent=close --execute");
  });

  it.each([
    ["buy", "long", "ロング新規建て（buy × long）", "open"],
    ["sell", "long", "ロング返済（sell × long）", "close"],
    ["sell", "short", "ショート新規建て（sell × short）", "open"],
    ["buy", "short", "ショート返済（buy × short）", "close"],
  ])("%s × %s → %s", async (side, positionSide, label, intent) => {
    const r = await createMarginOrder({ ...LONG_CLOSE, side, positionSide });
    expect(r.success && (r.data as DryRunData).operation).toEqual({ label, intent });
  });

  it("puts the operation first in the human box and the note before the execute line", async () => {
    const r = await createMarginOrder(LONG_CLOSE);
    if (!r.success) throw new Error(r.error);
    const cap = captureStdout();
    printDryRunBox(r.data as DryRunData);
    cap.restore();
    const out = cap.read();
    // 欠けていると indexOf が -1 になり順序の比較だけでは通ってしまうので、先に存在を確かめる
    for (const line of [
      "操作: ロング返済（sell × long）",
      "リクエスト内容:",
      "※ 信用の手数料",
      "実行するには",
    ]) {
      expect(out).toContain(line);
    }
    expect(out.indexOf("操作: ロング返済（sell × long）")).toBeLessThan(
      out.indexOf("リクエスト内容:"),
    );
    expect(out).toContain('position_side: "long"');
    expect(out).not.toContain("手数料見積り:");
    expect(out.indexOf("※ 信用の手数料")).toBeLessThan(out.indexOf("実行するには"));
  });

  it("puts operation and note in the --machine envelope", async () => {
    const r = await createMarginOrder(LONG_CLOSE);
    const cap = captureStdout();
    machineOutput(r);
    cap.restore();
    const env = JSON.parse(cap.read().trim());
    expect(env.data.operation).toEqual({ label: "ロング返済（sell × long）", intent: "close" });
    expect(env.data.note).toContain("margin-positions");
    expect(env.data).not.toHaveProperty("fee");
  });
});

describe("--execute + --confirm (two-step lock)", () => {
  it.each([
    ["no --confirm", undefined],
    ["a wrong phrase", "I-UNDERSTAND"],
    ["the spot phrase", "I-UNDERSTAND-CREATE-ORDER"],
  ])("rejects --execute with %s as PARAM and never POSTs", async (_name, confirm) => {
    const { fetch, spy } = recordingFetch();
    const r = await createMarginOrder({ ...LONG_CLOSE, execute: true, confirm }, optsWith(fetch));
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.exitCode).toBe(EXIT.PARAM);
      expect(r.error).toContain(PHRASE);
    }
    expect(spy).not.toHaveBeenCalled();
  });

  it("POSTs position_side and parses the margin order response", async () => {
    const { fetch, spy, bodies } = recordingFetch();
    const r = await createMarginOrder(
      { ...LONG_CLOSE, execute: true, confirm: PHRASE },
      optsWith(fetch),
    );
    expect(spy).toHaveBeenCalledTimes(1);
    expect(String(spy.mock.calls[0][0])).toContain("/v1/user/spot/order");
    expect(bodies[0]).toEqual({
      ...{ pair: "btc_jpy", side: "sell", position_side: "long", type: "limit" },
      ...{ amount: "0.001", price: "15000000" },
    });
    if (!r.success) throw new Error(r.error);
    expect(r.data).toMatchObject({ order_id: 456, position_side: "long", remaining_amount: 0.001 });
  });
});

describe("input validation (PARAM, no request)", () => {
  it.each([
    ["missing --position-side", { positionSide: undefined }],
    ["an unknown --position-side", { positionSide: "both" }],
    ["take_profit", { type: "take_profit" }],
    ["stop_loss", { type: "stop_loss" }],
    ["losscut", { type: "losscut" }],
    ["limit without --price", { price: undefined }],
    ["stop without --trigger-price", { type: "stop" }],
    ["an unknown --intent", { intent: "flip" }],
  ])("rejects %s", async (_name, patch) => {
    const { fetch, spy } = recordingFetch();
    const r = await createMarginOrder(
      { ...LONG_CLOSE, ...patch, execute: true, confirm: PHRASE },
      optsWith(fetch),
    );
    expect(!r.success && r.exitCode).toBe(EXIT.PARAM);
    expect(spy).not.toHaveBeenCalled();
  });

  it("rejects --intent that contradicts side × position_side even with the right phrase", async () => {
    const { fetch, spy } = recordingFetch();
    const r = await createMarginOrder(
      { ...LONG_CLOSE, side: "buy", intent: "close", execute: true, confirm: PHRASE },
      optsWith(fetch),
    );
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.exitCode).toBe(EXIT.PARAM);
      expect(r.error).toContain("buy × long は ロング新規建て（open）");
      expect(r.error).toContain("--side=sell");
    }
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("audit log (trade-log)", () => {
  it("records params.positionSide through the CLI handler", async () => {
    const logFile = join(tmpdir(), `margin-order-log-${process.pid}-${Date.now()}.jsonl`);
    const errSpy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    // --execute だけ（フレーズなし）は POST の手前で落ちるが、実行の試みとして監査ログに残る
    await tradeCommands["create-margin-order"].handler(
      [],
      {
        ...{ pair: "btc_jpy", side: "sell", "position-side": "long", type: "market" },
        ...{ amount: "0.001", execute: true, "log-file": logFile },
      },
      "json",
    );
    errSpy.mockRestore();
    try {
      expect(existsSync(logFile)).toBe(true);
      const record = JSON.parse(readFileSync(logFile, "utf8").trim());
      expect(record.command).toBe("createMarginOrder");
      expect(record.params).toMatchObject({ positionSide: "long", side: "sell", execute: true });
      expect(record.success).toBe(false);
    } finally {
      rmSync(logFile, { force: true });
    }
  });
});
