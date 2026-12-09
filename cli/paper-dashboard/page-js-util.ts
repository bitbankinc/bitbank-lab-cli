// paper dashboard（ADR-011）のブラウザ側 JS のうち、DOM と数値の書式の補助。page-js.ts が結合して /app.js で配る。
// 中身はブラウザで動く素の JS（ビルドしない）。TS のテンプレート文字列に入れるので、JS 側ではバッククォートと
// ドル記号 + 波括弧を使わない（cli/__tests__/paper/dashboard/page.test.ts が構文を検査する）。
// state 由来の文字列は必ず textContent で入れる（innerHTML を使わない）。
export const UTIL_JS = `
var $ = function (id) { return document.getElementById(id); };

function el(tag, cls, text) {
  var e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined && text !== null) e.textContent = String(text);
  return e;
}

function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function isNum(v) {
  return typeof v === "number" && isFinite(v);
}

var NUM = new Intl.NumberFormat("ja-JP", { maximumFractionDigits: 8 });
var JPY = new Intl.NumberFormat("ja-JP", { maximumFractionDigits: 2 });
var SIGNED = new Intl.NumberFormat("ja-JP", { maximumFractionDigits: 2, signDisplay: "exceptZero" });
var PCT = new Intl.NumberFormat("ja-JP", { style: "percent", maximumFractionDigits: 2 });

function fmtNum(v) { return isNum(v) ? NUM.format(v) : "—"; }
// 価格（平均取得単価・現在値・指値）。bitbank の JPY 建てペアの価格の刻みは最も細かくて小数 4 桁（pairs の price_digits）
// なので、約定・指値の価格はそのまま出て、平均取得単価だけが小数 4 桁で丸まる。BTC 建て（刻みは 8 桁）は数量と同じ 8 桁
var PRICE_JPY = new Intl.NumberFormat("ja-JP", { maximumFractionDigits: 4 });
function fmtPrice(v, pair) {
  if (!isNum(v)) return "—";
  return /_jpy$/.test(String(pair)) ? PRICE_JPY.format(v) : NUM.format(v);
}
function fmtJpy(v) { return isNum(v) ? JPY.format(v) + " 円" : "—"; }
function fmtPnl(v) { return isNum(v) ? SIGNED.format(v) + " 円" : "—"; }
// 損益計（現物・信用の合計）用。タイル・推移のグラフ・推移の表で円単位に丸めて出す（銘柄ごとの明細は小数 2 桁のまま）。
// 色も丸めた後の値で決める（-0.4 は「0 円」で色なし）。丸めは Intl の既定と同じく 0 から遠い側（-0.5 は -1）
var SIGNED_INT = new Intl.NumberFormat("ja-JP", { maximumFractionDigits: 0, signDisplay: "exceptZero" });
function fmtPnlInt(v) { return isNum(v) ? SIGNED_INT.format(v) + " 円" : "—"; }
function signClassInt(v) { return isNum(v) ? signClass(Math.sign(v) * Math.round(Math.abs(v))) : ""; }
function fmtRatio(v) { return isNum(v) ? PCT.format(v) : "—"; }
function signClass(v) { return isNum(v) && v > 0 ? "pos" : isNum(v) && v < 0 ? "neg" : ""; }
function pnlCell(v) { return { text: fmtPnl(v), cls: signClass(v) }; }
function pnlCellInt(v) { return { text: fmtPnlInt(v), cls: signClassInt(v) }; }

function fmtTime(iso) {
  var d = new Date(iso || "");
  return isNaN(d.getTime()) ? "—" : d.toLocaleTimeString("ja-JP", { hour12: false });
}

function fmtDateTime(iso) {
  var d = new Date(iso || "");
  return isNaN(d.getTime()) ? "—" : d.toLocaleString("ja-JP", { hour12: false });
}

/** head: [[見出し, 数値列か]]、rows: セルの配列（文字列か { text, cls }）。totalFrom 行目以降は合計行 */
function table(head, rows, totalFrom) {
  var t = el("table");
  var thead = el("thead");
  var hr = el("tr");
  head.forEach(function (h) { hr.appendChild(el("th", h[1] ? "num" : "", h[0])); });
  thead.appendChild(hr);
  t.appendChild(thead);
  var tb = el("tbody");
  rows.forEach(function (cells, i) {
    var tr = el("tr", totalFrom !== undefined && i >= totalFrom ? "total" : "");
    cells.forEach(function (c, j) {
      var cell = c !== null && typeof c === "object" ? c : { text: c };
      var cls = (head[j][1] ? "num " : "") + (cell.cls || "");
      tr.appendChild(el("td", cls.trim(), cell.text));
    });
    tb.appendChild(tr);
  });
  t.appendChild(tb);
  return t;
}

function emptyNote(text) { return el("p", "empty", text); }

function icon(kind, glyph) { return el("span", "icon-" + kind, glyph + " "); }
`;
