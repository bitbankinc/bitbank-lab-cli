// 信用の新規建て・返済（dry-run 既定。ADR-009 / docs/dev/margin-order-plan.md §3）。
// POST /user/spot/order は現物と同じで、position_side を付けると信用になる。新規建てか返済かは
// side × position_side で決まり（cli/margin-operation.ts）、dry-run にその操作ラベルを出す（決定 2）。
// --intent は任意のクロスチェックで、API には送らない。承認フレーズは現物と別（決定 1）。
// 信用の手数料・利息は現物と別体系なので見積りを出さない（決定 3）。dry-run は private も POST も叩かない（決定 4）。
import { EXIT } from "../../exit-codes.js";
import { type PrivatePostOptions, privatePost } from "../../http-private-post.js";
import {
  checkMarginIntent,
  MarginIntentSchema,
  PositionSideSchema,
} from "../../margin-operation.js";
import { OrderInputBase, orderBody, orderHintArgs, refineOrderType } from "../../order-body.js";
import { parseOrderResponse } from "../../post-outcome.js";
import type { DryRunData, Result } from "../../types.js";
import { formatZodError } from "../../validators.js";
import { OrderSchema } from "../shared-schemas.js";
import { refineExecuteConfirm } from "./confirm-guard.js";
import type { OrderResponse } from "./create-order.js";
import { dryRunResult } from "./dry-run.js";

const CreateMarginOrderInputSchema = OrderInputBase.extend({
  positionSide: PositionSideSchema,
  intent: MarginIntentSchema.optional(),
}).superRefine((val, ctx) => {
  refineOrderType(val, ctx);
  refineExecuteConfirm("create-margin-order")(val, ctx);
});

const MARGIN_NOTE =
  "信用の手数料・利息は見積りに含みません。margin-status / margin-positions で確認してください";

export type CreateMarginOrderArgs = {
  pair?: string;
  side?: string;
  positionSide?: string;
  type?: string;
  price?: string;
  amount?: string;
  triggerPrice?: string;
  postOnly?: boolean;
  intent?: string;
  execute?: boolean;
  confirm?: string;
};

export async function createMarginOrder(
  args: CreateMarginOrderArgs,
  opts?: PrivatePostOptions,
): Promise<Result<OrderResponse | DryRunData>> {
  const parsed = CreateMarginOrderInputSchema.safeParse({
    pair: args.pair,
    side: args.side,
    positionSide: args.positionSide,
    type: args.type,
    price: args.price,
    amount: args.amount,
    triggerPrice: args.triggerPrice,
    postOnly: args.postOnly,
    intent: args.intent,
    execute: args.execute,
    confirm: args.confirm,
  });
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error), exitCode: EXIT.PARAM };
  }
  const { side, positionSide, intent } = parsed.data;
  // --execute の有無にかかわらず、POST より前に意図と向きを突き合わせる
  const op = checkMarginIntent(side, positionSide, intent);
  if (!op.success) return op;

  const body = orderBody(parsed.data);

  if (!parsed.data.execute) {
    return dryRunResult({
      command: "create-margin-order",
      endpoint: "/v1/user/spot/order",
      body,
      args: { ...orderHintArgs(parsed.data), intent },
      operation: op.data,
      note: MARGIN_NOTE,
    });
  }

  const result = await privatePost<unknown>("/user/spot/order", body, opts);
  return parseOrderResponse(result, OrderSchema);
}
