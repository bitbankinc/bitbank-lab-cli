// paper dashboard（ADR-011）が呼ぶ取得関数。既存の paper コマンドの関数をそのまま使う（別実装を持たない）。
// どれも内部で lazy tick を回すので、指値の約定・信用の追証や強制決済の判定も CLI を打ったときと同じに進む。
// 叩く API は各コマンドと同じ public の ticker・candlestick・pairs だけ（chaos x09 が検査）。
import { paperActiveOrders } from "../commands/paper/active-orders.js";
import { paperAssets } from "../commands/paper/assets.js";
import { paperMarginStatus } from "../commands/paper/margin-status.js";
import { paperPnl } from "../commands/paper/pnl.js";
import type { DashboardSources } from "./store.js";

export function paperSources(statePath?: string): DashboardSources {
  return {
    assets: () => paperAssets({ statePath }),
    orders: () => paperActiveOrders({ statePath }),
    pnl: () => paperPnl({ statePath }),
    margin: () => paperMarginStatus({ statePath }),
  };
}
