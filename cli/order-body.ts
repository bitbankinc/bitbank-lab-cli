// trade create-order（現物）と trade create-margin-order（信用）が共有する、注文の入力と body の組立
// （ADR-009 / docs/dev/margin-order-plan.md §3.5）。POST /user/spot/order は現物と信用で同じで、
// position_side を付けたときだけ信用になる。ここは検証と組立だけで API を叩かない。
// --execute / --confirm の検証（refineExecuteConfirm）は各コマンドのファイルに置く
// （chaos x10b がファイル単位で検査するため）。cli/commands/trade/ の直下はコマンドだけにする
// （chaos x02 / x06 / x10b が直下のファイルを trade コマンドとして検査する）ので、ここ cli/ 直下に置く。
import { z } from "zod";
import type { PositionSide } from "./margin-operation.js";
import { PairSchema, PositiveDecimalSchema } from "./validators.js";

// take_profit / stop_loss / losscut は入れない。公式 docs に挙動の記述が無く、losscut はシステムが起動する
// 注文のため（ADR-009 影響「スコープ外」）。enum に無いので PARAM で拒否される
const OrderTypeSchema = z.enum(["limit", "market", "stop", "stop_limit"]);

/** 両コマンドの入力の土台。信用は `.extend()` で position_side と intent を足す（refine 前に extend する） */
export const OrderInputBase = z.object({
  pair: PairSchema,
  side: z.enum(["buy", "sell"]),
  type: OrderTypeSchema,
  price: PositiveDecimalSchema.optional(),
  amount: PositiveDecimalSchema,
  triggerPrice: PositiveDecimalSchema.optional(),
  postOnly: z.boolean().optional(),
  execute: z.boolean().optional(),
  confirm: z.string().optional(),
});

export type OrderInput = z.infer<typeof OrderInputBase>;

/** 注文種別ごとに要る値（limit / stop_limit の price、stop / stop_limit の trigger-price）。superRefine から呼ぶ */
export function refineOrderType(
  val: Pick<OrderInput, "type" | "price" | "triggerPrice">,
  ctx: z.RefinementCtx,
): void {
  if ((val.type === "limit" || val.type === "stop_limit") && !val.price) {
    ctx.addIssue({ code: "custom", message: `price is required for type=${val.type}` });
  }
  if ((val.type === "stop" || val.type === "stop_limit") && !val.triggerPrice) {
    ctx.addIssue({ code: "custom", message: `trigger-price is required for type=${val.type}` });
  }
}

/** POST /user/spot/order の body。position_side は信用の注文にだけ付ける */
export function orderBody(
  val: OrderInput & { positionSide?: PositionSide },
): Record<string, unknown> {
  const body: Record<string, unknown> = { pair: val.pair, side: val.side };
  if (val.positionSide) body.position_side = val.positionSide;
  body.type = val.type;
  body.amount = val.amount;
  if (val.price) body.price = val.price;
  if (val.triggerPrice) body.trigger_price = val.triggerPrice;
  if (val.postOnly) body.post_only = true;
  return body;
}

/** dry-run の executeHint に並べる注文の引数（キーは camelCase。dry-run.ts が --kebab-case に写し、
 *  undefined は飛ばす）。position_side は body と同じく side の直後に置く */
export function orderHintArgs(
  val: OrderInput & { positionSide?: PositionSide },
): Record<string, unknown> {
  return {
    pair: val.pair,
    side: val.side,
    positionSide: val.positionSide,
    type: val.type,
    price: val.price,
    amount: val.amount,
    triggerPrice: val.triggerPrice,
    postOnly: val.postOnly,
  };
}
