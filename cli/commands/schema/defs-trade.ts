import { p, type SchemaDef } from "./types.js";

const pair = p("string", "Trading pair (e.g. btc_jpy)");
const execute = p("boolean", "Execute for real (default: dry-run)");
const confirm = p("string", "Confirmation phrase (required with --execute, see trading-safety.md)");
const n = { type: "number" };
const s = { type: "string" };
const nn = { type: ["number", "null"] };
const b = { type: "boolean" };

// 注文の約定前レスポンス（現物・信用で同じ形。信用の注文にだけ position_side が付く）
const orderOutput = {
  type: "object",
  properties: {
    order_id: n,
    pair: s,
    side: s,
    type: s,
    start_amount: nn,
    remaining_amount: nn,
    executed_amount: n,
    price: nn,
    post_only: b,
    status: s,
    ordered_at: n,
    position_side: s,
    user_cancelable: b,
    triggered_at: n,
    trigger_price: nn,
  },
};

// 現物と信用で共通の注文パラメータ。take_profit / stop_loss / losscut は受けない（ADR-009）
const orderParams = {
  pair,
  side: p("string", "Order side", { enum: ["buy", "sell"] }),
  type: p("string", "Order type", { enum: ["limit", "market", "stop", "stop_limit"] }),
  price: p("string", "Price (required for limit/stop_limit)"),
  amount: p("string", "Order amount"),
  "trigger-price": p("string", "Trigger price (required for stop/stop_limit)"),
  "post-only": p("boolean", "Post-only flag"),
};

export const tradeSchemas: Record<string, SchemaDef> = {
  "create-order": {
    category: "trade",
    params: { ...orderParams, execute, confirm },
    output: orderOutput,
  },
  "create-margin-order": {
    category: "trade",
    params: {
      ...orderParams,
      "position-side": p(
        "string",
        "Position side (required): buy×long / sell×short open, sell×long / buy×short close",
        { enum: ["long", "short"] },
      ),
      intent: p(
        "string",
        "Optional cross-check (not sent to the API); rejected with PARAM if it does not match side × position-side",
        { enum: ["open", "close"] },
      ),
      execute,
      confirm,
    },
    output: orderOutput,
  },
  "cancel-order": {
    category: "trade",
    params: { pair, "order-id": p("string", "Order ID to cancel"), execute, confirm },
    // position_side は信用の注文を取り消したときだけ付く
    output: {
      type: "object",
      properties: { order_id: n, pair: s, side: s, type: s, status: s, position_side: s },
    },
  },
  "cancel-orders": {
    category: "trade",
    params: { pair, "order-ids": p("string", "Comma-separated order IDs"), execute, confirm },
    output: {
      type: "array",
      items: { type: "object", properties: { order_id: n, pair: s, status: s, position_side: s } },
    },
  },
};
