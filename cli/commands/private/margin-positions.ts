// GET /user/margin/positions は公式仕様でパラメータを取らず、全ペアの建玉を返す。--pair は CLI 側の絞り込み。
// locked_amount（未約定の返済注文が予約している数量）を通すのは、返済可能数量 open_amount − locked_amount を
// 利用者が判定できるようにするため（docs/dev/margin-order-plan.md §2・Step 1.5。50062 の案内もこれを前提にする）。
import { z } from "zod";
import { type PrivateHttpOptions, privateGet } from "../../http-private.js";
import { parseResponse } from "../../parse-response.js";
import { nullableNumStr, numStr } from "../../schema-helpers.js";
import type { Result } from "../../types.js";
import { validatePair } from "../../validators.js";

const PositionSchema = z.object({
  pair: z.string(),
  position_side: z.string(),
  open_amount: numStr,
  locked_amount: numStr,
  product: numStr,
  average_price: numStr,
  unrealized_fee_amount: numStr,
  unrealized_interest_amount: numStr,
});

// 追証等のイベント通知。発生していないときは API が省略 / 各値 null を返すため
// notice 自体を nullable+optional、内側も全て nullable にして「追証発生時だけ
// パース失敗」を防ぐ（occurred_at / due_date_at は Unix ms の number）。
const NoticeSchema = z.object({
  what: z.string().nullable(),
  occurred_at: z.number().nullable(),
  amount: nullableNumStr,
  due_date_at: z.number().nullable(),
});

const PayablesSchema = z.object({
  amount: numStr,
});

// 強制決済しきい値（individual: 個別設定 / company: 会社規定）
const LosscutThresholdSchema = z.object({
  individual: numStr,
  company: numStr,
});

const ResponseSchema = z.object({
  notice: NoticeSchema.nullable().optional(),
  payables: PayablesSchema,
  positions: z.array(PositionSchema),
  losscut_threshold: LosscutThresholdSchema,
});

export type MarginPositions = z.infer<typeof ResponseSchema>;

export async function marginPositions(
  args: { pair?: string },
  opts?: PrivateHttpOptions,
): Promise<Result<MarginPositions>> {
  const { pair } = args;
  let normalizedPair = pair;
  if (pair !== undefined) {
    const pv = validatePair(pair);
    if (!pv.success) return pv;
    normalizedPair = pv.data;
  }
  const result = await privateGet<unknown>("/user/margin/positions", undefined, opts);
  const parsed = parseResponse(result, ResponseSchema);
  if (!parsed.success || normalizedPair === undefined) return parsed;
  const positions = parsed.data.positions.filter((p) => p.pair === normalizedPair);
  // parseResponse が引き継いだ partial / meta（rateLimit 等）は残し、positions だけを差し替える
  return { ...parsed, data: { ...parsed.data, positions } };
}
