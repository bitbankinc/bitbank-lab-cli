// 現物の注文（dry-run 既定）。入力と body の組立は信用の create-margin-order と共有する（cli/order-body.ts）。
// 現物専用で --position-side は受けない。渡されたら未知 flag のエラー（PARAM）に create-margin-order への
// 案内が付く（cli/unknown-flags.ts。ADR-009 決定 1）。dry-run だけが手数料見積りを足す（cli/fees.ts）。
import type { z } from "zod";
import { EXIT } from "../../exit-codes.js";
import { type GetPairs, resolveDryRunFee } from "../../fees.js";
import { type PrivatePostOptions, privatePost } from "../../http-private-post.js";
import { OrderInputBase, orderBody, orderHintArgs, refineOrderType } from "../../order-body.js";
import { parseOrderResponse } from "../../post-outcome.js";
import type { DryRunData, Result } from "../../types.js";
import { formatZodError } from "../../validators.js";
import { OrderSchema } from "../shared-schemas.js";
import { refineExecuteConfirm } from "./confirm-guard.js";
import { dryRunResult } from "./dry-run.js";

const CreateOrderInputSchema = OrderInputBase.superRefine((val, ctx) => {
  refineOrderType(val, ctx);
  refineExecuteConfirm("create-order")(val, ctx);
});

export type OrderResponse = z.infer<typeof OrderSchema>;

export type CreateOrderArgs = {
  pair?: string;
  side?: string;
  type?: string;
  price?: string;
  amount?: string;
  triggerPrice?: string;
  postOnly?: boolean;
  execute?: boolean;
  confirm?: string;
  // pairs 取得の注入 seam（テストで実 API を叩かないため）。
  getPairs?: GetPairs;
};

export async function createOrder(
  args: CreateOrderArgs,
  opts?: PrivatePostOptions,
): Promise<Result<OrderResponse | DryRunData>> {
  const parsed = CreateOrderInputSchema.safeParse({
    pair: args.pair,
    side: args.side,
    type: args.type,
    price: args.price,
    amount: args.amount,
    triggerPrice: args.triggerPrice,
    postOnly: args.postOnly,
    execute: args.execute,
    confirm: args.confirm,
  });
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error), exitCode: EXIT.PARAM };
  }

  const body = orderBody(parsed.data);

  if (!parsed.data.execute) {
    // dry-run のみライブ手数料を引いて見積りを足す（public GET 1回・private/POST 不可）。
    const fee = await resolveDryRunFee(parsed.data, args.getPairs);
    return dryRunResult({
      command: "create-order",
      endpoint: "/v1/user/spot/order",
      body,
      args: orderHintArgs(parsed.data),
      fee,
    });
  }

  const result = await privatePost<unknown>("/user/spot/order", body, opts);
  return parseOrderResponse(result, OrderSchema);
}
