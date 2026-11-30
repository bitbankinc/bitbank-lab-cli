// 実 bitbank API `GET /user/margin/positions` の代表レスポンス（`data` 部分）。
//
// なぜ共有フィクスチャか: margin-status.ts の冒頭コメント参照。実 API 形状の
//   単一ソースとして固定し、各テストがインライン即席モックで実装と
//   トートロジーを組むのを防ぐ。
//
// 形状の根拠: PR #281（fix: margin-positions を実 bitbank API のレスポンス形式に整合）。
//   position は最低 1 件入れて「建玉が 1 件でもあるとパース失敗」だった回帰を踏み続ける。
//   数値は API が返す「文字列」のまま（CLI 側 numStr が number へ変換する）。
//   occurred_at / due_date_at のみ Unix ms の number。
//   locked_amount は未約定の返済注文が予約している数量（公式 rest-api.md「Get margin positions」）。
//   建玉が無い向きも open_amount 0 の行で返る（信用対応ペア × long / short。docs/dev/tax-evidence/FIELDS.md §5、
//   Phase 7 #M-1 の実機確認）ので、btc_jpy の short に 0 の行を置く。eth_jpy の行は --pair の CLI 側の絞り込みの検査用。
//   losscut_threshold は比率（実機は "0.5"）で、百分率ではない。

export const marginPositionsFixture = {
  notice: {
    what: "additional_margin",
    occurred_at: 1700000000000,
    amount: "5000",
    due_date_at: 1700600000000,
  },
  payables: { amount: "0" },
  positions: [
    {
      pair: "btc_jpy",
      position_side: "long",
      open_amount: "0.01",
      locked_amount: "0.004",
      product: "150000",
      average_price: "15000000",
      unrealized_fee_amount: "0.5",
      unrealized_interest_amount: "1.2",
    },
    {
      pair: "btc_jpy",
      position_side: "short",
      open_amount: "0.0000",
      locked_amount: "0.0000",
      product: "0.0000",
      average_price: "0",
      unrealized_fee_amount: "0.0000",
      unrealized_interest_amount: "0.0000",
    },
    {
      pair: "eth_jpy",
      position_side: "short",
      open_amount: "0.5",
      locked_amount: "0",
      product: "250000",
      average_price: "500000",
      unrealized_fee_amount: "0",
      unrealized_interest_amount: "3.4",
    },
  ],
  losscut_threshold: { individual: "0.5", company: "0.5" },
};
