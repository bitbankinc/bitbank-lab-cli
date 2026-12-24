// 100行超: 現物・信用の発注 2 コマンドに、結果が分からない失敗と拒否が確定した失敗を同じ表で当てる
import { afterEach, describe, expect, it, vi } from "vitest";
import { cancelOrder } from "../../commands/trade/cancel-order.js";
import { createMarginOrder } from "../../commands/trade/create-margin-order.js";
import { createOrder } from "../../commands/trade/create-order.js";
import { EXIT } from "../../exit-codes.js";
import { machineOutput, output } from "../../output.js";
import { ORDER_OUTCOME_UNKNOWN_HINT } from "../../post-outcome.js";
import type { Result } from "../../types.js";
import { captureStdout, TEST_CREDS } from "../test-helpers.js";

type Fetch = typeof globalThis.fetch;
const LIMIT = { pair: "btc_jpy", side: "buy", type: "limit", price: "5000000", amount: "0.001" };

const optsWith = (fetch: Fetch) => ({ fetch, credentials: TEST_CREDS, nonce: "1", throttleMs: 0 });
const COMMANDS: [string, (fetch: Fetch) => Promise<Result<unknown>>][] = [
  [
    "create-order",
    (f) =>
      createOrder(
        { ...LIMIT, execute: true, confirm: "I-UNDERSTAND-CREATE-ORDER" },
        // retries を渡しても POST は 1 回しか送らない
        { ...optsWith(f), retries: 5 },
      ),
  ],
  [
    "create-margin-order",
    (f) =>
      createMarginOrder(
        {
          ...LIMIT,
          positionSide: "long",
          execute: true,
          confirm: "I-UNDERSTAND-CREATE-MARGIN-ORDER",
        },
        { ...optsWith(f), retries: 5 },
      ),
  ],
];

const json = (body: unknown) => async () => new Response(JSON.stringify(body));
const apiError = (code: number) => json({ success: 0, data: { code } });
const http = (status: number, statusText: string) => async () =>
  new Response("", { status, statusText });
const rejects = (e: Error) => async () => Promise.reject(e);

/** [名前, 応答, error の先頭, exit code（この案内を足す前と同じ値）] */
const UNKNOWN: [string, Fetch, RegExp, number | undefined][] = [
  ["HTTP 500", http(500, "Internal Server Error"), /^HTTP 500: /, EXIT.GENERAL],
  ["HTTP 503", http(503, "Service Unavailable"), /^HTTP 503: /, EXIT.GENERAL],
  ["HTTP 504", http(504, "Gateway Timeout"), /^HTTP 504: /, EXIT.GENERAL],
  ["timeout", rejects(new DOMException("aborted", "AbortError")), /^aborted/, EXIT.NETWORK],
  ["disconnect", rejects(new Error("ECONNRESET")), /^ECONNRESET/, EXIT.NETWORK],
  ["unreadable body", async () => new Response("<html>"), /./, EXIT.NETWORK],
  ["no success flag nor code", json({}), /^API error: 0/, EXIT.GENERAL],
  ["success without data", json({ success: 1 }), /^Invalid response: /, undefined],
  ["schema mismatch", json({ success: 1, data: { id: 1 } }), /^Invalid response: /, undefined],
  ...[10001, 10003, 10005, 70001, 70002, 70003, 70012].map(
    (code): [string, Fetch, RegExp, number] => [
      `API ${code}`,
      apiError(code),
      new RegExp(`^${code}: \\S`),
      EXIT.GENERAL,
    ],
  ),
];

const REJECTED: [string, Fetch, number][] = [
  ["60001", apiError(60001), EXIT.GENERAL],
  ["60003", apiError(60003), EXIT.GENERAL],
  ["70004", apiError(70004), EXIT.GENERAL],
  ["70021", apiError(70021), EXIT.GENERAL],
  ["50003", apiError(50003), EXIT.GENERAL],
  ["10007", apiError(10007), EXIT.GENERAL],
  ["10009", apiError(10009), EXIT.RATE_LIMIT],
  ["20001", apiError(20001), EXIT.AUTH],
  ["40001", apiError(40001), EXIT.PARAM],
  ["unregistered code", apiError(99999), EXIT.GENERAL],
  ["HTTP 429", http(429, "Too Many Requests"), EXIT.RATE_LIMIT],
  ["HTTP 401", http(401, "Unauthorized"), EXIT.AUTH],
  ["HTTP 400", http(400, "Bad Request"), EXIT.GENERAL],
];

afterEach(() => {
  vi.restoreAllMocks();
  process.exitCode = undefined;
});

describe.each(COMMANDS)("%s: outcome-unknown guidance", (_name, run) => {
  it.each(UNKNOWN)("%s: appends the hint, posts once", async (_case, respond, head, exitCode) => {
    const fetch = vi.fn(respond);
    const r = await run(fetch);
    if (r.success) throw new Error("expected failure");
    expect(r.error).toMatch(head);
    expect(r.error.endsWith(ORDER_OUTCOME_UNKNOWN_HINT)).toBe(true);
    expect(r.exitCode).toBe(exitCode);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each(REJECTED)("%s: rejected for certain, no hint", async (_case, respond, exitCode) => {
    const fetch = vi.fn(respond);
    const r = await run(fetch);
    if (r.success) throw new Error("expected failure");
    expect(r.error).not.toContain("受理されている可能性");
    expect(r.exitCode).toBe(exitCode);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  // 表示時に error は 500 文字で切られる。長い検証エラーでも案内が残り、exit code は 1 のまま
  it("keeps the whole hint in --machine and human output for a long schema error", async () => {
    const r = await run(json({ success: 1, data: {} }));
    const out = captureStdout();
    machineOutput(r);
    out.restore();
    const env = JSON.parse(out.read());
    expect(env.error).toMatch(/^Invalid response: /);
    expect(env.error).toContain("[truncated]");
    expect(env.error.endsWith(ORDER_OUTCOME_UNKNOWN_HINT)).toBe(true);
    expect(env.exitCode).toBe(1);

    const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    output(r, "json");
    expect(String(stderr.mock.calls[0][0])).toContain(ORDER_OUTCOME_UNKNOWN_HINT);
  });

  // 出力時の再サニタイズは「token=」の後ろを値としてマスクする。案内がその値に巻き込まれないこと
  it.each([
    "token=",
    "nonce:",
    "token= ",
  ])("keeps the hint after an error ending in %j", async (tail) => {
    const r = await run(rejects(new Error(`proxy error ${tail}`)));
    const out = captureStdout();
    machineOutput(r);
    out.restore();
    const { error } = JSON.parse(out.read());
    expect(error).toMatch(/^proxy error /);
    expect(error.endsWith(ORDER_OUTCOME_UNKNOWN_HINT)).toBe(true);
  });

  it("names both commands to check with", () => {
    expect(ORDER_OUTCOME_UNKNOWN_HINT).toContain("bitbank active-orders");
    expect(ORDER_OUTCOME_UNKNOWN_HINT).toContain("bitbank trade-history");
  });
});

// 取消はもう一度送っても二重にならず、50026 / 50027 で結果が分かる（trading-safety.md）
it("cancel-order does not get the order hint", async () => {
  const r = await cancelOrder(
    { pair: "btc_jpy", orderId: "1", execute: true, confirm: "I-UNDERSTAND-CANCEL-ORDER" },
    optsWith(http(503, "Service Unavailable")),
  );
  expect(r).toEqual({ success: false, error: "HTTP 503: Service Unavailable", exitCode: 1 });
});
