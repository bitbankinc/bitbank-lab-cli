// paper dashboard（ADR-011）のハンドラ。paper-handlers.ts の paperCommands に展開される。
// 待ち受けを始めた時点で URL を Result として出し（--machine なら 1 行の envelope）、止まるまで戻らない。
import { output } from "../output.js";
import type { CommandEntry } from "./handler-types.js";
import { str, valStr } from "./handler-types.js";

export const paperDashboardCommands: Record<string, CommandEntry> = {
  dashboard: {
    description:
      "Open a local read-only dashboard of paper P&L, balances, orders and margin (127.0.0.1; refreshed every --interval seconds; runs until Ctrl+C)",
    options: { port: str, interval: str, duration: str },
    handler: async (_a, values, format) => {
      const { paperDashboard } = await import("./paper/dashboard.js");
      const raw = values.raw === true;
      const machine = values.machine === true;
      const r = await paperDashboard({
        port: valStr(values, "port"),
        interval: valStr(values, "interval"),
        duration: valStr(values, "duration"),
        onReady: (ready) => {
          output(ready, format, raw, machine);
          if (ready.success && !machine) {
            process.stderr.write(
              `paper dashboard: ${ready.data.url} をブラウザで開いてください（Ctrl+C で停止）\n`,
            );
          }
        },
      });
      if (!r.success) output(r, format, raw, machine);
      else if (!machine) process.stderr.write(`Stopped: ${r.data.reason}\n`);
    },
  },
};
