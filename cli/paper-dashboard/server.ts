// paper dashboard（ADR-011）のローカル HTTP サーバー。127.0.0.1 だけで待ち受ける（LAN や外部からは開けない）。
// 応答の中身は routes.ts が決める。依存を増やさないよう node:http だけで書く。
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { sanitizeErrorMessage } from "../error-sanitize.js";
import { EXIT } from "../exit-codes.js";
import type { Result } from "../types.js";
import { routeDashboard } from "./routes.js";
import type { DashboardSnapshot } from "./store.js";

export const DASHBOARD_HOST = "127.0.0.1";

export type DashboardServer = { url: string; port: number; close: () => Promise<void> };

export function startDashboardServer(
  port: number,
  snapshot: () => DashboardSnapshot,
): Promise<Result<DashboardServer>> {
  return new Promise((resolve) => {
    let bound = port;
    const server = createServer((req, res) => {
      const r = safeRoute(() =>
        routeDashboard(
          { method: req.method, url: req.url, host: req.headers.host },
          bound,
          snapshot,
        ),
      );
      res.writeHead(r.status, {
        ...r.headers,
        "Content-Length": String(Buffer.byteLength(r.body)),
      });
      res.end(req.method === "HEAD" ? undefined : r.body);
    });
    server.once("error", (e: NodeJS.ErrnoException) => resolve(listenError(e, port)));
    server.listen(port, DASHBOARD_HOST, () => {
      bound = (server.address() as AddressInfo).port;
      // 待ち受けを始めた後のエラーで常駐プロセスごと落とさない（stderr に出して続ける）
      server.on("error", (e) =>
        process.stderr.write(`Warning: dashboard server: ${sanitizeErrorMessage(e)}\n`),
      );
      resolve({
        success: true,
        data: {
          url: `http://${DASHBOARD_HOST}:${bound}/`,
          port: bound,
          close: () => closeServer(server),
        },
      });
    });
  });
}

/** 想定外の例外は 500 にする（http の request handler で投げるとプロセスが落ちる） */
function safeRoute(fn: () => ReturnType<typeof routeDashboard>): ReturnType<typeof routeDashboard> {
  try {
    return fn();
  } catch (e) {
    return {
      status: 500,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
      body: `internal error: ${sanitizeErrorMessage(e)}`,
    };
  }
}

function listenError(e: NodeJS.ErrnoException, port: number): Result<DashboardServer> {
  if (e.code === "EADDRINUSE") {
    return {
      success: false,
      error: `port ${port} is already in use on ${DASHBOARD_HOST}. Pass another port with --port=<n>`,
      exitCode: EXIT.PARAM,
    };
  }
  if (e.code === "EACCES") {
    return {
      success: false,
      error: `permission denied to listen on port ${port}. Pass --port=<n> with n >= 1024`,
      exitCode: EXIT.PARAM,
    };
  }
  return { success: false, error: `failed to start dashboard server: ${sanitizeErrorMessage(e)}` };
}

/** ブラウザは keep-alive で接続を持ち続けるので、閉じる前に切る（切らないと close が返らない） */
function closeServer(server: Server): Promise<void> {
  return new Promise((resolve) => {
    server.closeAllConnections();
    server.close(() => resolve());
  });
}
