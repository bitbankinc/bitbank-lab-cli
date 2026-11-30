import { p, type SchemaDef } from "./types.js";

// trade の入金確認（資金に影響するので --execute + --confirm の二段ロック）。注文系は defs-trade.ts
const execute = p("boolean", "Execute for real (default: dry-run)");
const confirm = p("string", "Confirmation phrase (required with --execute, see trading-safety.md)");

export const tradeDepositSchemas: Record<string, SchemaDef> = {
  "confirm-deposits": {
    category: "trade",
    params: {
      deposits: p(
        "string",
        "Deposits to confirm as <deposit-uuid>:<originator-uuid>,... (UUIDs from unconfirmed-deposits / deposit-originators)",
      ),
      execute,
      confirm,
    },
    // 実 API は成功時 data を空 {} で返す（rest-api.md "Confirm deposits"）。
    output: { type: "object", description: "Empty object on success" },
  },
  "confirm-deposits-all": {
    category: "trade",
    params: {
      "originator-uuid": p("string", "Originator UUID whose deposits to confirm (required)"),
      execute,
      confirm,
    },
    // 実 API は成功時 data を空 {} で返す（rest-api.md "Confirm all deposits"）。
    output: { type: "object", description: "Empty object on success" },
  },
};
