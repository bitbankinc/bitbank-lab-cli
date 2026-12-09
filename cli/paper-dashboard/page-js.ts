// paper dashboard（ADR-011）のブラウザ側 JS（/app.js）。役割ごとの断片を結合し、1 つの即時関数に包んで配る。
// 断片はビルドせずにそのままブラウザで動く素の JS。結合順は util → chart → margin → main（main が最後に poll を始める）。
import { CHART_JS } from "./page-js-chart.js";
import { MAIN_JS } from "./page-js-main.js";
import { MARGIN_JS } from "./page-js-margin.js";
import { UTIL_JS } from "./page-js-util.js";

export const PAGE_JS = [
  "(function () {",
  '"use strict";',
  UTIL_JS,
  CHART_JS,
  MARGIN_JS,
  MAIN_JS,
  "})();",
  "",
].join("\n");
