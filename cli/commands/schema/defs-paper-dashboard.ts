// paper dashboard（ADR-011）の params / output（agents カタログの単一ソース）。
// 常駐するコマンドで、待ち受けを始めた時点の URL を 1 回だけ出し、その後は SIGINT / SIGTERM（または --duration）まで戻らない。
import {
  DASHBOARD_DEFAULT_INTERVAL_SEC,
  DASHBOARD_DEFAULT_PORT,
  DASHBOARD_MAX_DURATION_SEC,
  DASHBOARD_MAX_INTERVAL_SEC,
  DASHBOARD_MIN_INTERVAL_SEC,
} from "../paper/dashboard.js";
import { p, type SchemaDef } from "./types.js";

const s = { type: "string" };
const n = { type: "number" };

export const paperDashboardSchemas: Record<string, SchemaDef> = {
  dashboard: {
    category: "paper",
    params: {
      port: p("string", "Local port to listen on. Binds 127.0.0.1 only (0 = any free port)", {
        default: String(DASHBOARD_DEFAULT_PORT),
      }),
      interval: p(
        "string",
        `Seconds between refreshes (${DASHBOARD_MIN_INTERVAL_SEC}-${DASHBOARD_MAX_INTERVAL_SEC}). Each refresh calls paper assets / active-orders / pnl / margin-status, which run the usual lazy tick`,
        { default: String(DASHBOARD_DEFAULT_INTERVAL_SEC) },
      ),
      // 停止条件を付けないと SIGINT まで動き続ける（エージェントが起動するなら付けるか、バックグラウンドで動かす）
      duration: p(
        "string",
        `Stop after N seconds, up to ${DASHBOARD_MAX_DURATION_SEC} (default: run until interrupted)`,
      ),
    },
    output: {
      type: "object",
      description:
        "Emitted once when the server starts listening; the command then keeps running. The page is read-only and shows the outputs of the paper commands as-is",
      properties: { url: s, port: n, intervalSec: n },
    },
  },
};
