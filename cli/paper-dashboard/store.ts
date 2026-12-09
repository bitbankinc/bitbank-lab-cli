// 100行超: 欄ごとの取得・失敗時の前回値の保持・損益の推移・statePath の申告を 1 つの状態として持つ。
// 分けると「どの欄がいつ更新されたか」の整合を複数ファイルで保つことになるため、1 ファイルにまとめる。
//
// paper dashboard（ADR-011）のスナップショット。既存の paper コマンドの関数（assets / active-orders / pnl /
// margin-status）を順に呼び、結果をそのまま束ねる。**数値はここで計算しない**（合算もしない）。画面に出る値は
// すべてコマンドの出力そのもので、`bitbank paper pnl` などを打ったときと同じ数字になる。
// 失敗した欄は前回の値を残し、error と updatedAt で古さを申告する（画面が空になって状況が分からなくなるのを避ける）。
import type { PaperActiveOrder } from "../commands/paper/active-orders.js";
import type { PaperAssetRow } from "../commands/paper/assets.js";
import type { PaperPnlOutput } from "../commands/paper/pnl-format.js";
import { sanitizeErrorMessage } from "../error-sanitize.js";
import type { MarginStatusView } from "../paper-margin/status.js";
import type { Result } from "../types.js";

/** 欄ごとの中身。どれも paper の各コマンドの出力の型そのもの */
type SectionData = {
  assets: PaperAssetRow[];
  orders: PaperActiveOrder[];
  pnl: PaperPnlOutput;
  margin: MarginStatusView;
};
type SectionKey = keyof SectionData;

export type DashboardSources = { [K in SectionKey]: () => Promise<Result<SectionData[K]>> };

export type DashboardSection<T> = {
  data: T | null;
  /** 直近の取得が失敗したときの理由。成功すれば null に戻る */
  error: string | null;
  /** data を最後に取れた時刻（ISO 8601） */
  updatedAt: string | null;
};

/** paper pnl の total.totalPnl（現物）と margin.total.totalPnl（信用。無ければ null）。足し合わせない */
export type PnlPoint = { at: string; spot: number; margin: number | null };

type Sections = { [K in SectionKey]: DashboardSection<SectionData[K]> };

export type DashboardSnapshot = {
  /** 直近のポーリングを終えた時刻。まだ 1 回も終えていなければ null */
  polledAt: string | null;
  /** コマンドの meta.statePath（実際に読んだ state file） */
  statePath: string | null;
  intervalSec: number;
  sections: Sections;
  /** 起動してからの損益の推移。メモリ上だけに持ち、state には書かない */
  series: PnlPoint[];
};

export type DashboardStore = {
  refresh: () => Promise<void>;
  snapshot: () => DashboardSnapshot;
};

export type DashboardStoreOptions = {
  sources: DashboardSources;
  intervalSec: number;
  /** series の上限。既定 1440（60 秒間隔で 24 時間分） */
  maxPoints?: number;
  now?: () => number;
};

const emptySection = () => ({ data: null, error: null, updatedAt: null });

export function createDashboardStore(opts: DashboardStoreOptions): DashboardStore {
  const now = opts.now ?? Date.now;
  const maxPoints = opts.maxPoints ?? 1440;
  const snap: DashboardSnapshot = {
    polledAt: null,
    statePath: null,
    intervalSec: opts.intervalSec,
    sections: {
      assets: emptySection(),
      orders: emptySection(),
      pnl: emptySection(),
      margin: emptySection(),
    },
    series: [],
  };
  let running: Promise<void> | null = null;

  const iso = () => new Date(now()).toISOString();
  // 1 欄を取り直す。失敗したら前回の data と updatedAt を残して error だけ更新する
  const update = async <K extends SectionKey>(key: K): Promise<Result<SectionData[K]>> => {
    const fn: DashboardSources[K] = opts.sources[key];
    const r = await callSafely(fn);
    // TS は汎用キーへの代入を全欄の型の交差で検査するので、書き込みだけ欄の型を緩めて行う（読む側の型は Sections のまま）
    const sections = snap.sections as Record<SectionKey, DashboardSection<unknown>>;
    if (r.success) {
      sections[key] = { data: r.data, error: null, updatedAt: iso() };
      snap.statePath = r.meta?.statePath ?? snap.statePath;
    } else {
      sections[key] = { ...sections[key], error: sanitizeErrorMessage(r.error) };
    }
    return r;
  };

  const pollOnce = async (): Promise<void> => {
    // 順に呼ぶ（並列にすると各コマンドの lazy tick が state の lock を取り合い、API も同時に叩く）
    await update("assets");
    await update("orders");
    const pnl = await update("pnl");
    if (pnl.success) pushPoint(snap, pnl.data, iso(), maxPoints);
    await update("margin");
    snap.polledAt = iso();
  };

  return {
    // 実行中に呼ばれたら同じ取得を待つ（取得を重ねない）
    refresh: () => {
      running ??= pollOnce().finally(() => {
        running = null;
      });
      return running;
    },
    snapshot: () => ({ ...snap, sections: { ...snap.sections }, series: [...snap.series] }),
  };
}

function pushPoint(snap: DashboardSnapshot, pnl: PaperPnlOutput, at: string, max: number): void {
  snap.series.push({ at, spot: pnl.total.totalPnl, margin: pnl.margin?.total.totalPnl ?? null });
  if (snap.series.length > max) snap.series.splice(0, snap.series.length - max);
}

/** 取得関数は Result を返す規約だが、想定外の例外で常駐プロセスごと落ちないよう欄の失敗に変える */
async function callSafely<T>(fn: () => Promise<Result<T>>): Promise<Result<T>> {
  try {
    return await fn();
  } catch (e) {
    return { success: false, error: `unexpected error: ${sanitizeErrorMessage(e)}` };
  }
}
