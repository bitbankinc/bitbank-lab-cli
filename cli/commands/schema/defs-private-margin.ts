import { p, type SchemaDef } from "./types.js";

const n = { type: "number" };
const s = { type: "string" };
const sn = { type: ["string", "null"] };
const nn = { type: ["number", "null"] };

export const privateMarginSchemas: Record<string, SchemaDef> = {
  "margin-status": {
    category: "private",
    params: {},
    output: {
      type: "object",
      properties: {
        status: s,
        total_margin_balance: n,
        total_margin_balance_percentage: nn,
        margin_position_profit_loss: n,
        margin_call_percentage: nn,
        losscut_percentage: nn,
        buy_credit: n,
        sell_credit: n,
        unrealized_cost: n,
        total_margin_position_product: n,
        open_margin_position_product: n,
        open_margin_order_product: n,
        total_position_maintenance_margin: n,
        total_long_position_maintenance_margin: n,
        total_short_position_maintenance_margin: n,
        total_open_order_maintenance_margin: n,
        total_long_open_order_maintenance_margin: n,
        total_short_open_order_maintenance_margin: n,
        available_balances: {
          type: "array",
          items: { type: "object", properties: { pair: s, long: n, short: n } },
        },
      },
    },
  },
  "margin-positions": {
    category: "private",
    // API はパラメータを取らず全ペアを返す。--pair は CLI 側で positions を絞り込むだけ
    params: { pair: p("string", "Filter positions by pair on the CLI side (e.g. btc_jpy)") },
    output: {
      type: "object",
      properties: {
        notice: {
          type: ["object", "null"],
          properties: { what: sn, occurred_at: nn, amount: nn, due_date_at: nn },
        },
        payables: { type: "object", properties: { amount: n } },
        positions: {
          type: "array",
          description:
            "One row per margin pair × side, returned even with no position (open_amount 0)",
          items: {
            type: "object",
            properties: {
              pair: s,
              position_side: s,
              open_amount: n,
              locked_amount: {
                type: "number",
                description:
                  "Amount reserved by unfilled close orders; closable = open_amount - locked_amount",
              },
              product: n,
              average_price: n,
              unrealized_fee_amount: n,
              unrealized_interest_amount: n,
            },
          },
        },
        losscut_threshold: {
          type: "object",
          description: "Ratios as returned by the API (e.g. 0.5), not percentages",
          properties: { individual: n, company: n },
        },
      },
    },
  },
};
