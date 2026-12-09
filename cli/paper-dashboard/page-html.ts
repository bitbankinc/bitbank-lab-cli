// paper dashboard（ADR-011）の HTML。chaos x15 で cli/ には .ts しか置けないので、文字列として持つ。
// 中身はすべて app.js が textContent で埋める（state 由来の文字列を HTML として解釈させない）。
// 下の前提の注記は skill の可視化規約（PAPER の明記・約定の前提）と同じ内容。
export const PAGE_HTML = `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>bitbank paper dashboard（仮想資金）</title>
<link rel="stylesheet" href="/app.css">
</head>
<body>
<div class="viz-root">
  <header class="top">
    <div class="title-row">
      <span class="paper-badge">PAPER（仮想資金）</span>
      <h1>paper dashboard</h1>
    </div>
    <p class="meta" id="meta">最初の取得を待っています…</p>
    <p class="notice" id="conn" role="alert" hidden></p>
    <ul class="errors" id="errors" role="alert" hidden></ul>
  </header>
  <main>
    <section class="tiles" id="tiles" aria-label="損益の合計"></section>
    <section class="card">
      <h2>起動してからの損益の推移</h2>
      <p class="sub">ダッシュボードを起動してからの値です。プロセスを止めると消えます（state には保存しません）。</p>
      <div class="chart" id="chart"></div>
      <details><summary>推移を表で見る</summary><div id="series-table"></div></details>
    </section>
    <section class="card" id="margin-card" hidden>
      <h2>信用の口座</h2>
      <div id="margin"></div>
    </section>
    <section class="card">
      <h2>ペア別の損益</h2>
      <div id="pnl"></div>
    </section>
    <div class="two">
      <section class="card"><h2>残高</h2><div id="assets"></div></section>
      <section class="card"><h2>未約定の注文</h2><div id="orders"></div></section>
    </div>
  </main>
  <footer class="foot">
    <p>PAPER（仮想資金）の値で、実口座の損益ではありません。表示はすべて <code>bitbank paper</code> の
    assets / active-orders / pnl / margin-status の出力そのものです。</p>
    <p>成行は last 価格、指値は指値ぴったりで約定（スリッページなし）。手数料はライブの maker / taker。
    信用の評価価格は ticker の last、保証金は JPY 残高だけです（本番の口座の状態は private の margin-status で確認してください）。</p>
    <p>このページは閲覧専用です。発注・取り消しは CLI から行ってください。</p>
  </footer>
  <div class="tooltip" id="tooltip" hidden></div>
</div>
<script src="/app.js" defer></script>
</body>
</html>
`;
