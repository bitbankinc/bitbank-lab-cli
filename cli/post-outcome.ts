// 発注の POST で「受理されたか分からない失敗」を見分け、出し直す前の確認を案内する。
// 対象は trade create-order / create-margin-order。取消と入金確認は、もう一度送っても注文や入金が
// 二重にならないので付けない（.claude/rules/trading-safety.md「結果が分からない発注の案内」）。
import type { z } from "zod";
import { MAX_ERROR_LENGTH, sanitizeErrorMessage } from "./error-sanitize.js";
import { EXIT } from "./exit-codes.js";
import { parseResponse } from "./parse-response.js";
import type { Result } from "./types.js";

/** bitbank のタイムアウト（10005）と、理由を示さないシステムエラー。コードだけでは受理の有無を判断できない。 */
export const OUTCOME_UNKNOWN_CODES: ReadonlySet<number> = new Set([
  10001, 10003, 10005, 70001, 70002, 70003, 70012,
]);

export const ORDER_OUTCOME_UNKNOWN_HINT =
  "※注文が受理されている可能性があります。出し直す前に bitbank active-orders と bitbank trade-history で確認してください";

// 元のエラーが「token=」等で終わると、出力時の再サニタイズが案内を値とみなして消す。「;」で値を終端しておく
const SEPARATOR = "; ";

type Failure = Extract<Result<unknown>, { success: false }>;

/** privatePost の失敗が、注文が受理されたか分からないものか。拒否が確定しているものは false。 */
export function isOutcomeUnknown(failure: Failure): boolean {
  // タイムアウト・切断・JSON として読めない応答（http-core の catch）
  if (failure.exitCode === EXIT.NETWORK) return true;
  if (/^HTTP 5\d\d:/.test(failure.error)) return true;
  // 成否もエラーコードも無い応答は、http-core がコード 0 として扱う
  if (failure.error === "API error: 0") return true;
  const code = /^(\d+):/.exec(failure.error)?.[1];
  return code !== undefined && OUTCOME_UNKNOWN_CODES.has(Number(code));
}

/** 案内は末尾に足す（先頭の「<code>:」を保つ）。表示時の文字数上限で案内が切れないよう、元の文を先に縮める。 */
function withOrderHint(failure: Failure): Failure {
  const base = sanitizeErrorMessage(
    failure.error,
    MAX_ERROR_LENGTH - SEPARATOR.length - ORDER_OUTCOME_UNKNOWN_HINT.length,
  );
  return { ...failure, error: `${base}${SEPARATOR}${ORDER_OUTCOME_UNKNOWN_HINT}` };
}

/** 発注の応答を検証する。成功応答がスキーマに合わない場合（Invalid response）も、注文は通っている可能性がある。 */
export function parseOrderResponse<T>(
  result: Result<unknown>,
  schema: z.ZodType<T, unknown>,
): Result<T> {
  if (!result.success) return isOutcomeUnknown(result) ? withOrderHint(result) : result;
  const parsed = parseResponse(result, schema);
  return parsed.success ? parsed : withOrderHint(parsed);
}
