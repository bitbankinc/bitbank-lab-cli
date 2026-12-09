// 100行超: 画面の各欄（見出し・取得失敗の申告・合計のタイル・ペア別の損益・残高・未約定の注文）の描画と、
// /api/snapshot のポーリングを 1 つにまとめる。どれも同じスナップショットを読むだけの短い関数の並び。
//
// paper dashboard（ADR-011）のブラウザ側 JS の本体。page-js.ts が結合する。
// 値はスナップショット（= paper の各コマンドの出力）をそのまま書式化して出すだけで、計算しない。
// ブラウザは 5 秒ごとにローカルのプロセスへ問い合わせる。API を叩く頻度はプロセス側の --interval で決まり、
// ここを短くしても bitbank へのリクエストは増えない。
export const MAIN_JS = `
var LABELS = { assets: "残高", orders: "未約定の注文", pnl: "損益", margin: "信用の口座" };
var KEYS = ["assets", "orders", "pnl", "margin"];
// lastPolledAt は undefined から始める（最初の応答は polledAt が null でも描画し、各欄に「まだ取得できていません」を出す）
var latest = null, lastPolledAt;

function renderMeta(s) {
  if (!s.polledAt) return;
  $("meta").textContent = "口座: " + (s.statePath || "—") + " ・ 最終取得: " + fmtDateTime(s.polledAt) +
    " ・ 取得間隔: " + s.intervalSec + " 秒";
}

function renderErrors(s) {
  var ul = $("errors");
  clear(ul);
  KEYS.forEach(function (k) {
    var sec = s.sections[k];
    if (!sec.error) return;
    var li = el("li");
    li.appendChild(icon("warning", "▲"));
    var held = sec.updatedAt ? "（" + fmtTime(sec.updatedAt) + " 時点の値を表示中）" : "";
    li.appendChild(document.createTextNode(LABELS[k] + "の取得に失敗しました: " + sec.error + held));
    ul.appendChild(li);
  });
  ul.hidden = !ul.firstChild;
}

function tile(labelText, value, cls, sub, stale) {
  var t = el("div", "tile" + (stale ? " stale" : ""));
  t.appendChild(el("div", "tile-label", labelText));
  t.appendChild(el("div", "tile-value " + (cls || ""), value));
  if (sub) t.appendChild(el("div", "tile-sub", sub));
  return t;
}

function renderTiles(s) {
  var host = $("tiles"), pnl = s.sections.pnl, mg = s.sections.margin;
  clear(host);
  var tot = pnl.data ? pnl.data.total : null;
  host.appendChild(tile("現物の損益計", tot ? fmtPnlInt(tot.totalPnl) : "—", tot ? signClassInt(tot.totalPnl) : "",
    tot ? "実現 " + fmtPnlInt(tot.realizedPnl) + " ・ 含み " + fmtPnlInt(tot.unrealizedPnl) : null, !!pnl.error));
  var mt = pnl.data && pnl.data.margin ? pnl.data.margin.total : null;
  if (mt) {
    host.appendChild(tile("信用の損益計", fmtPnlInt(mt.totalPnl), signClassInt(mt.totalPnl),
      "実現 " + fmtPnlInt(mt.realizedPnl) + " ・ 含み " + fmtPnlInt(mt.unrealizedPnl), !!pnl.error));
  }
  var md = mg.data;
  if (md && isNum(md.total_margin_balance_percentage)) {
    var th = md.thresholds;
    host.appendChild(tile("保証金率", md.total_margin_balance_percentage + "%", "",
      "追証ライン " + th.margin_call_below_percentage + "% ・ 強制決済ライン " + th.losscut_below_percentage + "%",
      !!mg.error));
  }
}

var SIDE = { buy: "買い", sell: "売り" };
var POS = { long: "ロング", short: "ショート" };
var TYPE = { limit: "指値", market: "成行" };

function renderPnl(s) {
  var host = $("pnl"), d = s.sections.pnl.data;
  clear(host);
  host.parentElement.classList.toggle("stale", !!s.sections.pnl.error);
  if (!d) { host.appendChild(emptyNote("まだ取得できていません")); return; }
  var row = function (r, kind) {
    return [r.pair, kind, fmtNum(r.position), fmtPrice(r.avgCost, r.pair), fmtPrice(r.currentPrice, r.pair),
      pnlCell(r.realizedPnl), pnlCell(r.unrealizedPnl), pnlCell(r.totalPnl)];
  };
  var rows = Object.keys(d.perPair).sort().map(function (k) { return row(d.perPair[k], "現物"); });
  var mp = d.margin ? d.margin.perPosition : [];
  mp.forEach(function (r) { rows.push(row(r, "信用" + POS[r.positionSide])); });
  if (rows.length === 0) { host.appendChild(emptyNote("まだ取引がありません")); return; }
  var body = rows.length;
  var total = function (name, t) { return [name, "", "", "", "", pnlCell(t.realizedPnl), pnlCell(t.unrealizedPnl), pnlCell(t.totalPnl)]; };
  rows.push(total("現物の合計", d.total));
  if (d.margin) rows.push(total("信用の合計", d.margin.total));
  host.appendChild(table([["ペア", false], ["区分", false], ["数量", true], ["平均取得単価", true],
    ["現在値", true], ["実現損益", true], ["含み損益", true], ["損益計", true]], rows, body));
}

function renderAssets(s) {
  var host = $("assets"), d = s.sections.assets.data;
  clear(host);
  host.parentElement.classList.toggle("stale", !!s.sections.assets.error);
  if (!d) { host.appendChild(emptyNote("まだ取得できていません")); return; }
  var rows = d.map(function (a) { return [a.asset, fmtNum(a.total), fmtNum(a.locked), fmtNum(a.available)]; });
  host.appendChild(table([["通貨", false], ["合計", true], ["ロック", true], ["利用可能", true]], rows));
}

function renderOrders(s) {
  var host = $("orders"), d = s.sections.orders.data;
  clear(host);
  host.parentElement.classList.toggle("stale", !!s.sections.orders.error);
  if (!d) { host.appendChild(emptyNote("まだ取得できていません")); return; }
  if (d.length === 0) { host.appendChild(emptyNote("未約定の注文はありません")); return; }
  var rows = d.map(function (o) {
    return [fmtDateTime(o.createdAt), o.pair, SIDE[o.side] || o.side, o.positionSide ? "信用" + POS[o.positionSide] : "現物",
      TYPE[o.type] || o.type, fmtPrice(o.price, o.pair), fmtNum(o.amount), o.id];
  });
  host.appendChild(table([["発注時刻", false], ["ペア", false], ["売買", false], ["区分", false],
    ["種別", false], ["価格", true], ["数量", true], ["ID", false]], rows));
}

function render(s) {
  latest = s;
  renderMeta(s);
  renderErrors(s);
  renderTiles(s);
  renderChart($("chart"), s.series);
  renderSeriesTable($("series-table"), s.series);
  renderMargin(s);
  renderPnl(s);
  renderAssets(s);
  renderOrders(s);
}

function setConn(ok) {
  var n = $("conn");
  n.hidden = ok;
  if (ok) return;
  clear(n);
  n.appendChild(icon("critical", "■"));
  n.appendChild(document.createTextNode("ダッシュボードのプロセスに接続できません。ターミナルで bitbank paper dashboard が" +
    "動いているか確認してください（最後に受け取った値を表示しています）。"));
}

function poll() {
  fetch("/api/snapshot", { cache: "no-store" })
    .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error("HTTP " + r.status)); })
    .then(function (s) {
      setConn(true);
      if (s.polledAt !== lastPolledAt) { lastPolledAt = s.polledAt; render(s); }
    })
    .catch(function () { setConn(false); })
    .then(function () { setTimeout(poll, 5000); });
}

var resizeTimer = null;
window.addEventListener("resize", function () {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(function () { if (latest) renderChart($("chart"), latest.series); }, 150);
});
poll();
`;
