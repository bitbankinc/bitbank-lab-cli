// 100行超: 入力検証・state の有無の確認・サーバーの起動・定期取得・停止条件・後始末を、起動から停止までの 1 本の流れとして持つ。
// 途中で失敗したときに開いた資源（サーバー・タイマー・シグナルの登録）を閉じる順序を 1 か所で読めるようにするため分けない。
//
// paper dashboard（ADR-011）。ローカルの閲覧専用ダッシュボードを 127.0.0.1 で開き、paper の損益・残高・未約定の注文・
// 信用の口座を --interval 秒ごとに取り直して表示する。SIGINT / SIGTERM（または --duration 秒後）まで動き続ける。
// 取得は既存の paper コマンドの関数（paper-dashboard/sources.ts）で、public の API だけを叩く。計算はしない。
import { z } from "zod";
import { EXIT } from "../../exit-codes.js";
import { startPolling } from "../../paper-dashboard/poller.js";
import { startDashboardServer } from "../../paper-dashboard/server.js";
import { paperSources } from "../../paper-dashboard/sources.js";
import { createDashboardStore, type DashboardSources } from "../../paper-dashboard/store.js";
import { withStatePath } from "../../paper-result.js";
import { defaultStatePath, loadState } from "../../paper-state.js";
import type { Result } from "../../types.js";
import { formatZodError } from "../../validators.js";
import { type LifecycleReason, MAX_TIMER_SEC, setupLifecycle } from "../../watch/lifecycle.js";

export const DASHBOARD_DEFAULT_PORT = 8787;
export const DASHBOARD_DEFAULT_INTERVAL_SEC = 60;
// 指値の約定・信用の判定は 1 分足で進むので、30 秒より細かく取り直しても値はほとんど変わらず API を叩く回数だけ増える
export const DASHBOARD_MIN_INTERVAL_SEC = 30;
export const DASHBOARD_MAX_INTERVAL_SEC = 3600;
// setTimeout の上限（約 24.8 日）。超えると Node は 1ms に丸めて即座に止まるので、入力の段階で弾く
export const DASHBOARD_MAX_DURATION_SEC = MAX_TIMER_SEC;

const intFlag = (flag: string, min: number, max: number) => {
  const msg = `--${flag} must be an integer between ${min} and ${max}`;
  return z
    .string()
    .regex(/^\d+$/, msg)
    .transform(Number)
    .refine((n) => n >= min && n <= max, msg);
};

const DURATION_MSG = `--duration must be a positive number of seconds up to ${DASHBOARD_MAX_DURATION_SEC}`;

const InputSchema = z.object({
  port: intFlag("port", 0, 65535).optional(),
  interval: intFlag("interval", DASHBOARD_MIN_INTERVAL_SEC, DASHBOARD_MAX_INTERVAL_SEC).optional(),
  duration: z
    .string()
    .regex(/^\d+(\.\d+)?$/, DURATION_MSG)
    .transform(Number)
    .refine((n) => n > 0 && n <= DASHBOARD_MAX_DURATION_SEC, DURATION_MSG)
    .optional(),
});

export type DashboardReady = { url: string; port: number; intervalSec: number };
export type DashboardStopped = { url: string; reason: LifecycleReason };

export type PaperDashboardArgs = {
  port?: string;
  interval?: string;
  duration?: string;
  statePath?: string;
  /** テスト用の注入口。既定は paper の各コマンドの関数 */
  sources?: DashboardSources;
  /** 待ち受けを始めたときに 1 回呼ぶ（URL を出す） */
  onReady?: (r: Result<DashboardReady>) => void;
};

export async function paperDashboard(
  args: PaperDashboardArgs = {},
): Promise<Result<DashboardStopped>> {
  const parsed = InputSchema.safeParse({
    port: args.port,
    interval: args.interval,
    duration: args.duration,
  });
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error), exitCode: EXIT.PARAM };
  }
  const port = parsed.data.port ?? DASHBOARD_DEFAULT_PORT;
  const intervalSec = parsed.data.interval ?? DASHBOARD_DEFAULT_INTERVAL_SEC;
  const path = args.statePath ?? defaultStatePath();
  // 未初期化なら待ち受けを始めない（画面を開いても何も出せないため、先に init を案内する）
  const st = await loadState(path);
  if (!st.success) return st;
  if (!st.data) {
    return {
      success: false,
      error: "paper state not initialized. Run 'bitbank paper init --jpy=<amount>' first.",
    };
  }
  const store = createDashboardStore({ sources: args.sources ?? paperSources(path), intervalSec });
  const srv = await startDashboardServer(port, store.snapshot);
  if (!srv.success) return srv;
  const { url } = srv.data;
  args.onReady?.(
    withStatePath({ success: true, data: { url, port: srv.data.port, intervalSec } }, path),
  );
  const poller = startPolling(store.refresh, intervalSec);
  const reason = await waitForStop(parsed.data.duration);
  await poller.stop();
  await srv.data.close();
  return withStatePath({ success: true, data: { url, reason } }, path);
}

function waitForStop(duration?: number): Promise<LifecycleReason> {
  return new Promise((resolve) => {
    const lifecycle = setupLifecycle({
      duration,
      onStop: (reason) => {
        // シグナルの登録を外す（2 回目の Ctrl+C は既定どおりプロセスを止める）
        lifecycle.teardown();
        resolve(reason);
      },
    });
  });
}
