// 100行超: bitbank API のエラーコードと和訳の対応表を 1 か所に集約しているため。
import { EXIT, type ExitCode } from "./exit-codes.js";

// 公式 errors.md と整合した和訳。完全網羅ではなく CLI が実際にハンドルする主要コードに絞る。
// https://github.com/bitbankinc/bitbank-api-docs/blob/master/errors.md
export const ERROR_CODES: Record<number, string> = {
  10000: "URL不正",
  10001: "システムエラー（続く場合は bitbank サポートへ問い合わせ）",
  10003: "システムエラー（続く場合は bitbank サポートへ問い合わせ）",
  10005: "bitbank 側で応答待ちがタイムアウト",
  10007: "メンテナンスのため一時サービス停止中",
  10008: "サーバ混雑中（時間を置いて再試行）",
  10009: "リクエスト頻度過多",
  20001: "API認証失敗",
  20002: "APIキー不正",
  20003: "ACCESS-KEY が見つかりません",
  30001: "order-quantity 未指定",
  30006: "order-id 未指定",
  30007: "order-id 配列未指定",
  30009: "asset 未指定",
  30012: "order-price 未指定",
  40001: "order-quantity が不正",
  50003: "アカウントの利用が制限されています（bitbank サポートへ問い合わせ）",
  50004: "アカウントが仮登録の状態です（アカウント登録の完了後に再試行）",
  50009: "注文が見つかりません",
  50010: "キャンセルできない注文です",
  50026: "注文は既にキャンセル済みです",
  50027: "注文は既に約定済みです",
  40164: "position_side が不正（long / short のみ）",
  40167: "信用取引に対応していないペア（対応ペアは margin-status の available_balances を参照）",
  50058: "信用取引の審査が未完了（bitbank で信用取引の申込・審査が必要）",
  50059: "信用の新規注文を一時制限中（時間を置いて再試行）",
  50060: "信用の新規注文を一時制限中（時間を置いて再試行）",
  50061: "新規建て可能額を超過（margin-status の available_balances を確認）",
  50062:
    "建玉を超過（返済数量が返済可能数量 open_amount - locked_amount を超えている。margin-positions を確認）",
  50075: "現物の買い注文は現在利用できません",
  50076: "現物の売り注文は現在利用できません",
  50081: "信用の売り新規注文が停止中",
  50082: "信用の売り返済注文が停止中",
  50083: "信用の買い新規注文が停止中",
  50084: "信用の買い返済注文が停止中",
  60001: "残高不足",
  60002: "成行買い注文の数量が上限を超過",
  60003: "注文数量が上限を超過",
  60004: "注文数量が下限を下回っています",
  60005: "注文価格が上限を超過",
  60006: "注文価格が下限を下回っています",
  60011: "同時に出せる注文の件数（30 件）を超過",
  60016: "トリガー価格が上限を超過",
  60018: "すぐに発動するトリガー価格は指定できません",
  60019: "TakeProfit / StopLoss の side は返済方向でなければならない",
  70001: "システムエラー",
  70002: "システムエラー（続く場合は bitbank サポートへ問い合わせ）",
  70003: "システムエラー（続く場合は bitbank サポートへ問い合わせ）",
  70004: "取引停止中のため注文を受け付けていません",
  70005: "買い注文が停止中",
  70006: "売り注文が停止中",
  70009: "成行注文を一時制限中（指値注文は利用可）",
  70010: "システム高負荷のため、最小注文数量を一時的に引き上げ中",
  70011: "リクエスト混雑中（時間を置いて再試行）",
  70012: "システムエラー（続く場合は bitbank サポートへ問い合わせ）",
  70013: "システム高負荷のため、注文とキャンセルを一時制限中",
  70017: "指定したペアは注文停止中",
  70018: "指定したペアは注文とキャンセルが停止中",
  70019: "注文はキャンセル処理中です",
  70020: "成行注文が停止中",
  // 実機確認（Phase 7 #M-1・#M-7・#M-9、2026-11-30）で、すぐ約定してしまう側に現在値から大きく離れた指値
  // （買いなら上、売りなら下）で返った。反対側（約定しない側）に離れた指値は買い・売りとも受け付けられた。上限の率は公式 docs に無い
  70021: "指値注文の価格が乖離率の上限を超えている（ticker で現在値を確かめ、近い価格で出し直す）",
  70022: "逆指値の指値注文（stop_limit）が停止中",
  70023: "逆指値の成行注文（stop）が停止中",
  70024: "信用のロング新規建て注文が停止中",
  70025: "信用のショート新規建て注文が停止中",
  70026: "注文の受付を一時制限中",
};

// 信用注文で PARAM 相当のコードは範囲外（30001〜40001）なので個別に足す。
// 範囲を 40xxx 全体に広げると出金系の 401xx（40116 等）を巻き込むため、範囲分岐は変えない。
const MARGIN_PARAM_CODES: ReadonlySet<number> = new Set([40164, 40167]);

export function apiErrorExitCode(code: number): (typeof EXIT)[keyof typeof EXIT] {
  if (code >= 20001 && code <= 20003) return EXIT.AUTH;
  if (code === 10009) return EXIT.RATE_LIMIT;
  if (code >= 30001 && code <= 40001) return EXIT.PARAM;
  if (MARGIN_PARAM_CODES.has(code)) return EXIT.PARAM;
  return EXIT.GENERAL;
}

// public（無認証）経路で 403 を受けたときに付すヒント。public は API キー不要なので
// 403 は鍵の失敗ではなく IP/地域/WAF などネットワーク制限が原因の可能性が高い。
const PUBLIC_FORBIDDEN_HINT = "（public は API キー不要。403 は IP/地域/ネットワーク制限の可能性）";

// HTTP transport ステータス（API body code ではない）→ error 文字列と exit code。
// 401 は常に AUTH。403 は public 経路なら GENERAL（鍵の問題ではない）、private/trade は AUTH。
export function classifyHttpError(
  status: number,
  statusText: string,
  isPublic: boolean,
): { error: string; exitCode: ExitCode } {
  const base = `HTTP ${status}: ${statusText}`;
  if (status === 403 && isPublic) {
    return { error: `${base} ${PUBLIC_FORBIDDEN_HINT}`, exitCode: EXIT.GENERAL };
  }
  const exitCode = status === 401 || status === 403 ? EXIT.AUTH : EXIT.GENERAL;
  return { error: base, exitCode };
}

export function formatApiError(code: number): string {
  const msg = ERROR_CODES[code];
  return msg ? `${code}: ${msg}` : `API error: ${code}`;
}
