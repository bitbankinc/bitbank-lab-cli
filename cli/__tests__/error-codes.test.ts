// 100行超: 公式 errors.md と突き合わせるコード表（上限 / 下限・買い / 売りの取り違え防止）を並べる
import { describe, expect, it } from "vitest";
import { buildErrorCatalog } from "../../scripts/gen-agents-catalog.js";
import { apiErrorExitCode, ERROR_CODES, formatApiError } from "../error-codes.js";
import { EXIT } from "../exit-codes.js";
import { OUTCOME_UNKNOWN_CODES } from "../post-outcome.js";

/** [code, 含むべき語, 含んではいけない語（取り違えの相手）]。正は bitbank-api-docs の errors_JP.md */
const ORDER_CODES: [number, RegExp, RegExp?][] = [
  [10001, /システムエラー/],
  [10003, /システムエラー/],
  // 公式の文は「再度実行」を促すが、発注では二重注文になり得るので文に入れない
  [10005, /タイムアウト/, /再試行|再度/],
  [10007, /メンテナンス/],
  [10008, /混雑/],
  [50010, /キャンセルできない/, /済み/],
  [50026, /キャンセル済み/, /約定/],
  [50027, /約定済み/, /キャンセル/],
  [50075, /現物の買い/, /売り/],
  [50076, /現物の売り/, /買い/],
  [60002, /成行買い.*上限/, /下限/],
  [60003, /数量が上限/, /下限|価格/],
  [60004, /数量が下限/, /上限|価格/],
  [60005, /注文価格が上限/, /下限|数量/],
  [60006, /注文価格が下限/, /上限|数量/],
  [60011, /30 件/],
  [60016, /トリガー価格が上限/, /下限/],
  [60018, /すぐに発動するトリガー価格/],
  [70002, /システムエラー/],
  [70003, /システムエラー/],
  [70004, /取引停止中/, /買い|売り/],
  [70005, /買い注文が停止中/, /売り/],
  [70006, /売り注文が停止中/, /買い/],
  [70009, /成行注文を一時制限中.*指値/],
  [70010, /最小注文数量.*引き上げ/],
  [70011, /混雑/],
  [70012, /システムエラー/],
  [70013, /注文とキャンセルを一時制限中/],
  [70017, /ペアは注文停止中/, /キャンセル/],
  [70018, /ペアは注文とキャンセルが停止中/],
  [70019, /キャンセル処理中/],
  [70020, /成行注文が停止中/, /逆指値/],
  [70022, /stop_limit/],
  [70023, /成行注文（stop）/, /stop_limit/],
  [70024, /ロング新規建て/, /ショート/],
  [70025, /ショート新規建て/, /ロング/],
  [70026, /一時制限中/],
];

const catalog = new Map(buildErrorCatalog().api_codes.map((c) => [c.code, c]));
/** 生成カタログの 1 件。retry / hint / post は GENERAL のコードにだけ付く */
function entry(code: number): { retry?: string; hint?: string; post?: string } {
  return catalog.get(code) ?? {};
}

describe("order / cancel error codes follow the official errors.md", () => {
  it.each(
    ORDER_CODES,
  )("%i has a Japanese message with the right side and bound", (code, has, not) => {
    expect(formatApiError(code)).toMatch(new RegExp(`^${code}: `));
    expect(ERROR_CODES[code]).toMatch(has);
    if (not) expect(ERROR_CODES[code]).not.toMatch(not);
  });

  it.each(ORDER_CODES)("%i keeps exit code GENERAL and has retry guidance", (code) => {
    expect(apiErrorExitCode(code)).toBe(EXIT.GENERAL);
    expect(entry(code).retry).toBeTruthy();
    expect(entry(code).hint).toBeTruthy();
  });

  it("every GENERAL code in the catalog has retry guidance", () => {
    const missing = [...catalog.values()].filter(
      (c) => c.category === "GENERAL" && !entry(c.code).retry,
    );
    expect(missing).toEqual([]);
  });
});

describe("50003 / 50004 are account states, not a trading halt", () => {
  it("50003 is a restricted account: contact support", () => {
    expect(ERROR_CODES[50003]).toMatch(/アカウント.*制限.*サポート/);
    expect(entry(50003).hint).toContain("support");
  });

  it("50004 is a provisional account: complete the registration", () => {
    expect(ERROR_CODES[50004]).toMatch(/仮登録.*登録の完了後/);
    expect(entry(50004).hint).toContain("registration");
  });

  it.each([50003, 50004])("%i is no_retry (waiting does not help)", (code) => {
    expect(entry(code).retry).toBe("no_retry");
    expect(entry(code).hint).not.toMatch(/\d+-\d+ min/);
    expect(apiErrorExitCode(code)).toBe(EXIT.GENERAL);
  });
});

describe("codes that leave a POST outcome unknown", () => {
  it("carry post: abort_and_verify in the catalog, and no other code does", () => {
    const withPost = [...catalog.keys()].filter((c) => entry(c).post === "abort_and_verify");
    expect(withPost).toEqual([...OUTCOME_UNKNOWN_CODES].sort((a, b) => a - b));
  });
});
