// paper dashboard（ADR-011）のブラウザ側 JS のうち、信用の口座のパネル。page-js.ts が結合する。
// しきい値・状態（NORMAL / CALL / DEBT）は margin-status の出力をそのまま使う。メーターの色は保証金率が
// しきい値のどちら側にあるかを示すだけで、追証の判定ではない（paper の追証は毎日 JST 15 時に判定され、status に出る）。
export const MARGIN_JS = `
var STATUS = {
  NORMAL: ["good", "●", "通常（NORMAL）"],
  CALL: ["warning", "▲", "追証が発生しています（CALL）"],
  DEBT: ["critical", "■", "不足金があります（DEBT）"]
};

function hasMarginActivity(d) {
  return d.open_margin_position_product > 0 || d.open_margin_order_product > 0 || d.status !== "NORMAL" ||
    d.payables.amount > 0 || d.margin_call !== null;
}

function meter(pct, th) {
  var wrap = el("div");
  var mc = th.margin_call_below_percentage, lc = th.losscut_below_percentage;
  var max = Math.max(200, isNum(mc) ? mc * 4 : 0);
  var bar = el("div", "meter");
  bar.setAttribute("role", "meter");
  bar.setAttribute("aria-label", "保証金率");
  bar.setAttribute("aria-valuemin", "0");
  bar.setAttribute("aria-valuemax", String(max));
  bar.setAttribute("aria-valuenow", String(Math.min(pct, max)));
  var level = isNum(lc) && pct < lc ? " crit" : isNum(mc) && pct < mc ? " warn" : "";
  var fill = el("div", "meter-fill" + level);
  fill.style.width = (Math.min(pct, max) / max) * 100 + "%";
  bar.appendChild(fill);
  [[mc, "追証 ", ""], [lc, "強制決済 ", " below"]].forEach(function (t) {
    if (!isNum(t[0])) return;
    var mark = el("div", "meter-mark" + t[2]);
    mark.style.left = (Math.min(t[0], max) / max) * 100 + "%";
    mark.appendChild(el("span", "", t[1] + t[0] + "%"));
    bar.appendChild(mark);
  });
  wrap.appendChild(el("div", "", "保証金率 " + pct + "%" + (pct > max ? "（メーターの右端を超えています）" : "")));
  wrap.appendChild(bar);
  return wrap;
}

function kv(pairs) {
  var dl = el("dl", "kv");
  pairs.forEach(function (p) {
    dl.appendChild(el("dt", "", p[0]));
    var dd = el("dd", p[2] || "", p[1]);
    dl.appendChild(dd);
  });
  return dl;
}

function renderMargin(s) {
  var card = $("margin-card"), host = $("margin"), sec = s.sections.margin, d = sec.data;
  card.hidden = !(d && hasMarginActivity(d));
  if (card.hidden) return;
  clear(host);
  card.classList.toggle("stale", !!sec.error);
  var st = STATUS[d.status] || ["warning", "▲", d.status];
  var head = el("p", "status");
  head.appendChild(icon(st[0], st[1]));
  head.appendChild(document.createTextNode(st[2]));
  host.appendChild(head);
  if (d.stale) {
    var n = el("p", "notice");
    n.appendChild(icon("warning", "▲"));
    n.appendChild(document.createTextNode("信用の状態を今の時刻まで走査できていません（stale）。数値が古い可能性があります。"));
    host.appendChild(n);
  }
  if (isNum(d.total_margin_balance_percentage)) host.appendChild(meter(d.total_margin_balance_percentage, d.thresholds));
  var call = d.margin_call;
  var rows = [
    ["受入保証金合計", fmtJpy(d.total_margin_balance)],
    ["維持必要保証金", fmtJpy(d.total_position_maintenance_margin)],
    ["建玉の評価損益", fmtPnl(d.margin_position_profit_loss), signClass(d.margin_position_profit_loss)],
    ["未精算の手数料・利息", fmtJpy(d.unrealized_cost)],
    ["建玉の約定代金", fmtJpy(d.open_margin_position_product)],
    ["追証", call ? fmtJpy(call.amount) + "（期限 " + fmtDateTime(call.deadline) + "）" : "なし"]
  ];
  if (d.payables.amount > 0) rows.push(["不足金", fmtJpy(d.payables.amount)]);
  rows.push(["信用の走査時刻", fmtDateTime(d.last_scan_at)]);
  host.appendChild(kv(rows));
  var a = d.assumptions;
  var ratios = Object.keys(a.riskRatios).filter(function (p) {
    return Object.prototype.hasOwnProperty.call(a.valuationPrices, p);
  }).map(function (p) {
    var r = a.riskRatios[p];
    return p + " " + fmtRatio(r.ratio) + (r.source === "last-known" ? "（最後に読めた値）" : "");
  });
  var note = "前提: 評価価格は ticker の last、保証金は JPY 残高だけ。" +
    (ratios.length ? "リスク想定比率は " + ratios.join("、") + "。" : "") +
    "1 分足の不利な側の価格で判定するため、本番より早く強制決済されることがあります。";
  host.appendChild(el("p", "sub", note));
}
`;
