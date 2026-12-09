// 100行超: ライト / ダークの配色トークンと、カード・表・タイル・メーター・グラフ・ツールチップの見た目を 1 枚にまとめる。
// ブラウザへは /app.css の 1 ファイルで配る（ビルドステップを持たないため、分割しても結合する場所が無い）。
//
// paper dashboard（ADR-011）のスタイル。系列色は青（現物）・橙（信用）の 2 色で、ライト・ダークとも
// 色覚多様性の検査を通る組み合わせ。文字は系列色を使わず、識別は線の見本で行う。
export const PAGE_CSS = `
.viz-root {
  color-scheme: light;
  --page: #f9f9f9; --surface-1: #ffffff;
  --text-primary: #191919; --text-secondary: #666666;
  --grid: #e7e7e7; --axis: #c2c2c2; --border: rgba(11,11,11,0.10);
  --series-1: #257de0; --series-2: #f47230; --track: #cce3fd;
  --good: #0aac23; --warning: #fbb315; --critical: #dc3c3d;
  --up: #006c10; --down: #c4302f;
}
@media (prefers-color-scheme: dark) {
  .viz-root {
    color-scheme: dark;
    --page: #0b0b0b; --surface-1: #191919;
    --text-primary: #efefef; --text-secondary: #9c9c9c;
    --grid: #303030; --axis: #474747; --border: rgba(255,255,255,0.10);
    --series-1: #338ced; --series-2: #e76624; --track: #0f4a96;
    --up: #53c556; --down: #f07576;
  }
}
* { box-sizing: border-box; }
body { margin: 0; }
.viz-root {
  min-height: 100vh; padding: 24px; background: var(--page); color: var(--text-primary);
  font: 14px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif;
}
.top, main, .foot { max-width: 1120px; margin: 0 auto; }
.title-row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
h1 { font-size: 20px; margin: 0; font-weight: 600; }
h2 { font-size: 15px; margin: 0 0 8px; font-weight: 600; }
.paper-badge {
  border: 1px solid var(--text-primary); border-radius: 4px; padding: 2px 8px;
  font-size: 12px; font-weight: 700; letter-spacing: 0.04em;
}
.meta, .sub { color: var(--text-secondary); margin: 4px 0 0; }
.sub { margin: 0 0 8px; font-size: 13px; }
.notice, .errors li {
  margin: 8px 0 0; padding: 8px 12px; border-radius: 6px; background: var(--surface-1);
  border: 1px solid var(--border); list-style: none;
}
.errors { margin: 0; padding: 0; }
.icon-warning { color: var(--warning); } .icon-critical { color: var(--critical); }
.icon-good { color: var(--good); }
main { display: grid; gap: 16px; margin-top: 16px; }
.card {
  background: var(--surface-1); border: 1px solid var(--border); border-radius: 8px; padding: 16px;
  overflow-x: auto;
}
.card.stale, .tile.stale { opacity: 0.6; }
.two { display: grid; gap: 16px; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); }
@media (max-width: 860px) { .two { grid-template-columns: minmax(0, 1fr); } }
.tiles { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); }
.tile { background: var(--surface-1); border: 1px solid var(--border); border-radius: 8px; padding: 16px; }
.tile-label { color: var(--text-secondary); font-size: 13px; }
.tile-value { font-size: 28px; font-weight: 600; margin-top: 4px; }
.tile-sub { color: var(--text-secondary); font-size: 12px; margin-top: 4px; }
.pos { color: var(--up); } .neg { color: var(--down); }
table { border-collapse: collapse; width: 100%; font-size: 13px; }
th, td { padding: 6px 8px; text-align: left; border-bottom: 1px solid var(--grid); white-space: nowrap; }
th { color: var(--text-secondary); font-weight: 500; }
td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
tr.total td { font-weight: 600; border-top: 1px solid var(--axis); }
.empty { color: var(--text-secondary); margin: 0; }
.chart { position: relative; min-height: 240px; }
.chart svg { display: block; width: 100%; height: 260px; outline: none; }
.chart svg:focus-visible { box-shadow: 0 0 0 2px var(--series-1); border-radius: 4px; }
.legend { display: flex; gap: 16px; color: var(--text-secondary); font-size: 12px; margin-bottom: 4px; }
.key { display: inline-block; width: 14px; height: 2px; vertical-align: middle; margin-right: 6px; }
.k-1 { background: var(--series-1); } .k-2 { background: var(--series-2); }
.chart .grid { stroke: var(--grid); stroke-width: 1; } .chart .axis { stroke: var(--axis); stroke-width: 1; }
.chart .tick { fill: var(--text-secondary); font-size: 11px; font-variant-numeric: tabular-nums; }
.chart .ln { fill: none; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
.chart .ln-1 { stroke: var(--series-1); } .chart .ln-2 { stroke: var(--series-2); }
.chart .dot { stroke: var(--surface-1); stroke-width: 2; }
.chart .dot-1 { fill: var(--series-1); } .chart .dot-2 { fill: var(--series-2); }
.chart .end-label { fill: var(--text-primary); font-size: 12px; }
.chart .cross { stroke: var(--text-secondary); stroke-width: 1; }
.tooltip {
  position: fixed; pointer-events: none; z-index: 10; background: var(--surface-1);
  color: var(--text-primary); border: 1px solid var(--border); border-radius: 6px;
  padding: 8px 10px; font-size: 12px; box-shadow: 0 2px 8px rgba(0,0,0,0.12);
}
.tooltip .t-row { display: flex; align-items: center; gap: 6px; }
.tooltip strong { font-variant-numeric: tabular-nums; }
.tooltip .t-name { color: var(--text-secondary); }
.meter { position: relative; height: 8px; border-radius: 4px; background: var(--track); margin: 28px 0 24px; }
.meter-fill { height: 8px; border-radius: 4px; background: var(--series-1); }
.meter-fill.warn { background: var(--warning); } .meter-fill.crit { background: var(--critical); }
.meter-mark { position: absolute; top: -6px; width: 1px; height: 20px; background: var(--text-primary); }
.meter-mark span {
  position: absolute; top: -18px; transform: translateX(-50%); white-space: nowrap;
  font-size: 11px; color: var(--text-secondary);
}
.meter-mark.below span { top: 22px; }
.kv { display: grid; grid-template-columns: max-content 1fr; gap: 4px 16px; margin: 0; }
.kv dt { color: var(--text-secondary); } .kv dd { margin: 0; font-variant-numeric: tabular-nums; }
.status { font-weight: 600; margin: 0 0 4px; }
.foot { color: var(--text-secondary); font-size: 12px; margin-top: 24px; }
.foot p { margin: 4px 0; }
details { margin-top: 8px; } summary { cursor: pointer; color: var(--text-secondary); }
`;
