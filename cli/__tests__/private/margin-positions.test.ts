import { describe, expect, it } from "vitest";
import { marginPositions } from "../../commands/private/margin-positions.js";
import { marginPositionsFixture } from "../__fixtures__/private/margin-positions.js";
import { mockFetchData, mockFetchDataCapture, mockFetchRaw, TEST_CREDS } from "../test-helpers.js";

// モックは実 API 準拠: 形状は __fixtures__/private/margin-positions.ts に集約する
// （インライン即席モック禁止 / docs/dev/conventions.md「private モックの実 API 準拠」参照）。
const MOCK = marginPositionsFixture;

describe("marginPositions", () => {
  it("returns margin positions", async () => {
    const result = await marginPositions(
      { pair: "btc_jpy" },
      {
        fetch: mockFetchData(MOCK),
        retries: 0,
        credentials: TEST_CREDS,
        nonce: "1",
      },
    );
    expect(result.success).toBe(true);
    if (result.success) {
      // 建玉が無い short も open_amount 0 の行で返る（API の形をそのまま通す）
      expect(result.data.positions.map((p) => [p.position_side, p.open_amount])).toEqual([
        ["long", 0.01],
        ["short", 0],
      ]);
      const pos = result.data.positions[0];
      expect(pos.pair).toBe("btc_jpy");
      expect(pos.position_side).toBe("long");
      // numStr で文字列 → number に変換されていること
      expect(pos.open_amount).toBe(0.01);
      // 返済可能数量（open_amount − locked_amount）を判定できるよう、未約定の返済注文の予約分も通す
      expect(pos.locked_amount).toBe(0.004);
      expect(pos.product).toBe(150000);
      expect(pos.average_price).toBe(15000000);
      expect(pos.unrealized_fee_amount).toBe(0.5);
      expect(pos.unrealized_interest_amount).toBe(1.2);
      // トップレベルの追加フィールド
      expect(result.data.notice).toEqual({
        what: "additional_margin",
        occurred_at: 1700000000000,
        amount: 5000,
        due_date_at: 1700600000000,
      });
      expect(result.data.payables.amount).toBe(0);
      expect(result.data.losscut_threshold).toEqual({ individual: 0.5, company: 0.5 });
    }
  });

  it("accepts a null/omitted notice (no margin event)", async () => {
    const { notice, ...withoutNotice } = MOCK;
    for (const variant of [{ ...withoutNotice }, { ...withoutNotice, notice: null }]) {
      const result = await marginPositions(
        {},
        { fetch: mockFetchData(variant), retries: 0, credentials: TEST_CREDS, nonce: "1" },
      );
      expect(result.success).toBe(true);
      if (result.success) expect(result.data.notice ?? null).toBe(null);
    }
  });

  it("returns every pair without --pair", async () => {
    const result = await marginPositions(
      {},
      {
        fetch: mockFetchData(MOCK),
        retries: 0,
        credentials: TEST_CREDS,
        nonce: "1",
      },
    );
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.positions.map((p) => p.pair)).toEqual(["btc_jpy", "btc_jpy", "eth_jpy"]);
    }
  });

  it("filters --pair on the CLI side and sends no query (the API takes no parameters)", async () => {
    const { fetch, urls } = mockFetchDataCapture(MOCK);
    const result = await marginPositions(
      { pair: "eth_jpy" },
      { fetch, retries: 0, credentials: TEST_CREDS, nonce: "1" },
    );
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.positions.map((p) => [p.pair, p.position_side])).toEqual([
        ["eth_jpy", "short"],
      ]);
      // 絞り込みは positions だけ。口座全体の欄（notice / payables / losscut_threshold）はそのまま
      expect(result.data.payables.amount).toBe(0);
    }
    expect(urls).toHaveLength(1);
    expect(new URL(urls[0]).search).toBe("");
  });

  it("keeps the result meta (rateLimit) when filtering --pair", async () => {
    const fetch: typeof globalThis.fetch = async () =>
      new Response(JSON.stringify({ success: 1, data: MOCK }), {
        headers: {
          "X-RateLimit-Remaining": "5",
          "X-RateLimit-Limit": "10",
          "X-RateLimit-Reset": "1",
        },
      });
    const result = await marginPositions(
      { pair: "btc_jpy" },
      { fetch, retries: 0, credentials: TEST_CREDS, nonce: "1" },
    );
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.positions).toHaveLength(2);
      expect(result.meta?.rateLimit).toBeDefined();
    }
  });

  it("rejects an invalid --pair before calling the API", async () => {
    const { fetch, urls } = mockFetchDataCapture(MOCK);
    const result = await marginPositions(
      { pair: "btc/jpy" },
      { fetch, retries: 0, credentials: TEST_CREDS, nonce: "1" },
    );
    expect(result.success).toBe(false);
    expect(urls).toEqual([]);
  });

  it("propagates API error", async () => {
    const result = await marginPositions(
      { pair: "btc_jpy" },
      {
        fetch: mockFetchRaw({ success: 0, data: { code: 70001 } }),
        retries: 0,
        credentials: TEST_CREDS,
        nonce: "1",
      },
    );
    expect(result.success).toBe(false);
  });

  it("returns error on invalid response shape", async () => {
    const result = await marginPositions(
      { pair: "btc_jpy" },
      {
        fetch: mockFetchData("invalid"),
        retries: 0,
        credentials: TEST_CREDS,
        nonce: "1",
      },
    );
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toContain("Invalid response");
  });
});
