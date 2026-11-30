# 開発フェーズ管理

> 各フェーズのタスクチェックリスト。次のセッションで「何をやるか」が一目でわかるようにする。

---

## Phase 0: プロジェクト初期セットアップ ✅

- [x] CLAUDE.md 作成
- [x] package.json 作成
- [x] .gitignore 作成
- [x] README.md 作成
- [x] ADR-001: CLI と MCP サーバーの分離
- [x] ADR-002: CLI に分析ロジックを持たない
- [x] docs/phases.md 作成

---

## Phase 1: CLI 基盤 + Public API コマンド（9コマンド） ✅

**リスクレベル:** なし
**成果物:** `cli/index.ts`, `cli/output.ts`, `cli/commands/public/*.ts`
**ドッグフーディング基準:** セットアップ手順書なしで `clone → npx bitbank ticker btc_jpy` が動くこと

### 基盤

- [x] `cli/index.ts` — サブコマンドルーター（エントリーポイント）
- [x] `cli/output.ts` — 出力フォーマッター（json/table/csv）
- [x] Public API クライアント共通処理
- [x] npm install → npx bitbank --help が動作する

### コマンド

- [x] `ticker` — 単一ペアのティッカー（価格・24h高安・出来高）
- [x] `tickers` — 全ペア一括ティッカー
- [x] `tickers-jpy` — 全JPYペア一括ティッカー
- [x] `depth` — 板情報（asks/bids 生データ）
- [x] `transactions` — 約定履歴（直近60件 or 日付指定）
- [x] `candles` — ローソク足OHLCV（全11時間軸）
- [x] `circuit-break` — サーキットブレーカー状態
- [x] `status` — 取引所ステータス
- [x] `pairs` — 全ペア設定情報（手数料・制限値等）

### テスト

- [x] 各コマンドのユニットテスト（API モック使用）
- [x] 出力フォーマッターのテスト（json/table/csv）

---

## Phase 2: HMAC認証基盤 + Private API 読み取り系（13コマンド） ✅

**リスクレベル:** APIキー漏洩のみ
**成果物:** `cli/auth.ts`, `cli/commands/private/*.ts`
**ドッグフーディング基準:** APIキー設定 → `npx bitbank assets` で残高表示まで5分以内

### 基盤

- [x] `cli/auth.ts` — HMAC-SHA256 認証
- [x] APIキー設定の仕組み（環境変数 or 設定ファイル）

### コマンド

- [x] `assets` — 保有資産一覧
- [x] `order` — 注文情報照会（単一）
- [x] `orders-info` — 複数注文一括照会
- [x] `active-orders` — アクティブ注文一覧
- [x] `trade-history` — 約定履歴（maker/taker・手数料込み）
- [x] `deposit-history` — 入金履歴
- [x] `unconfirmed-deposits` — 未確認入金一覧
- [x] `deposit-originators` — 入金元情報
- [x] `withdrawal-accounts` — 出金先アカウント一覧
- [x] `withdrawal-history` — 出金履歴
- [x] `margin-status` — 証拠金取引ステータス
- [x] `margin-positions` — ポジション情報

### テスト

- [x] 認証ロジックのユニットテスト
- [x] 各コマンドのユニットテスト（API モック使用）

---

## Phase 3: 注文・出金コマンド（6コマンド） ✅

**リスクレベル:** 資金操作
**成果物:** `cli/commands/trade/*.ts`, dry-run/confirm 機構
**ドッグフーディング基準:** 誤発注が構造的に不可能であること（Jackie が自分で検証）

### 基盤

- [x] dry-run / --execute 機構の実装
- [x] --confirm インタラクティブ確認の実装

### コマンド

- [x] `trade create-order` — 新規注文（--dry-run デフォルト、--execute で実行）
- [x] `trade cancel-order` — 注文キャンセル
- [x] `trade cancel-orders` — 複数注文一括キャンセル（最大30件）
- [x] `trade confirm-deposits` — 入金確認
- [x] `trade confirm-deposits-all` — 全入金確認

### テスト

- [x] dry-run モードのテスト（API が呼ばれないことを検証）
- [x] --execute フラグなしで API が呼ばれないことを検証
- [x] 各コマンドのユニットテスト（API モック使用）

---

## Phase 4: Stream — リアルタイムデータ（2コマンド） ✅

**リスクレベル:** なし
**成果物:** `cli/stream.ts`, `cli/commands/stream.ts`

### 技術的注意

- Private Stream の PubNub トークンは12時間で失効（自動再取得が必要）
- PubNub メッセージの到着順序は保証されない

### コマンド

- [x] `stream` — Public Stream（Socket.io、リアルタイム板・約定・ティッカー）
- [x] `stream --private` — Private Stream（ユーザーデータのリアルタイム配信）

### テスト

- [x] ストリーム接続・再接続のテスト（モック使用）

---

## Phase 5: Agent Skills（12本）+ references + カスタマイズガイド ✅

**成果物:** `.claude/skills/*/SKILL.md`, `.claude/skills/_shared/references/`, README 拡充
**ドッグフーディング基準:** Claude Code / Cursor で Skills が正しくトリガーされること

### Skills

- [x] `indicator-analysis` — 生OHLCVからモデルに任意の指標を計算させる
- [x] `backtest` — ストラテジーをモデルに定義・シミュレーションさせる
- [x] `portfolio` — 保有資産の損益分析・リバランス提案
- [x] `volatility-profile` — リターン分布・ファットテール・時間帯別出来高などリスク特性を定量化
- [x] `signal-explorer` — シグナル候補の予測力を評価（相関・Z-score・ラグ相関・冗長性チェック）
- [x] `correlation-analysis` — 複数銘柄間の相関・β・環境別相関・ラグ相関
- [x] `data-verification` — ローソク足の欠損・整合性・異常値・重複の品質検証

### ドキュメント

- [x] references（API リファレンス等。共通分は `_shared/references/` に集約）
- [x] カスタマイズガイド
- [x] README 拡充

---

## Phase 6: 税務・会計データ整形（進行中）

**リスクレベル:** なし（private GET とローカル計算のみ。trade エンドポイントには触れない）
**成果物:** 計画・スコープ・週次詳細は [`tax-roadmap.md`](tax-roadmap.md)、アーキテクチャ決定は ADR-004
**ドッグフーディング基準:** 実データで年間取引報告書（現物・信用の 2 本）と突合し、差分ゼロまたは差分を説明可能（検証アンカー 1）。税務 SaaS との突合は**参考**に降格済み（他社実装との相互検証であって正しさの定義ではないため。tax-roadmap.md「検証アンカー」）
**完了条件:** **CLI で税計算が機能することの確認まで**。MCP Tool 化はスコープ外（2026-07-28 の製品判断。tax-roadmap.md「スコープ外へ移した週」）

### 計画・意思決定

- [x] ロードマップ策定（`docs/dev/tax-roadmap.md`）
- [x] ADR-004: 損益計算ロジックを CLI 内 `tax` カテゴリに例外として実装
- [x] API 履歴保持期間ほか前提リスク 6 項目の実機確認（実機確認 #1〜#6）
- [x] 税制調査結果の反映（tax-research.md v2 受領・反映済み）
- [x] 正規化フォーマットの決定 → **汎用フォーマット**（SaaS 個別対応は P2）
- [x] ADR-005: 厳密有理数と「丸めは境界で 1 回だけ」

### 実装

- [x] 生データ取得の網羅化（全ペア横断・入出金ページング・JST 年境界ヘルパー）
- [x] 正規化コマンド（段階 2）＋ CLI Skill（A 層向け）
- [x] 損益計算コマンド（段階 3・tax カテゴリ）＋ Skill 統合（B 層向け）
- [x] CLAUDE.md / commands.md への tax カテゴリ・例外条項追記
- [x] 年間取引報告書との突合（`tax verify-report`。現物・信用の 2 様式）
- [x] 課税方式パラメータ（課税年度 → 課税方式のマッピング）
- [x] 実データ検証: 残高突合・年間取引報告書突合（現物・信用）（実機確認 #8〜#13。
      #12・#13 で最新 main へ鎖を再接続）。`pnl` は**表示ガードの挙動確認まで**
- [x] 国税庁計算書 互換モード（検証アンカー 2。`cli/tax/compat/nta-sheet.ts`）
- ~~MCP Tool 化~~ → **スコープ外**（CLI の確認が先。着手時は本書とは別に管理する）

### 完了条件外（外部入力が来たら着手・2026-07-30 整理）

次の 3 件は**外部入力が揃うまで着手できず、かつ完了条件のブロッカーにもしない**。
どれも「実装が未完成」ではなく「**実データでまだ観測できていない**」という性質で、
未観測のまま公開しても**未観測・未対応であることが利用者に伝わる**ことを確認したうえでの
整理である（根拠は tax-roadmap.md「完了条件外へ整理した 3 件」）。
**実データでの数値の正しさを保証するものではない**——保証しているのは検出可能性のほう。

- `pnl` の本番数値検証 — 前年繰越 JSON の入手待ち。繰越が未確定な銘柄は
  表示ガード (c) が数値を止めるため、未検証の値が出ることはない
- 信用の支払手数料の抽出ウィンドウ確認 — 取引所側への照会待ち。**CLI 側の作業ではない**。
  混入があれば `tax verify-report --margin-csv` が `margin_fee` を `REPORT_EXCESS` に立てる
- 未観測のデータ形状 3 種 — 別検体待ち。**検出経路は 3 つとも違う**:
  ショート建玉は `roleOf` の単体テスト、年末持ち越し建玉は取込時の「未決済建玉」警告と
  報告書側の `unsupported`、年をまたぐ建玉は「決済数量が建玉残を超えています」の警告
  （前年の OPEN が年ウィンドウの外に落ちるため）。
  **実データでの検証は未了**（信用損益は表示ガードの対象外）

---

## Phase 7: 信用取引の新規建て・返済注文（実装済み・実機確認済み。#M-5 のみ未確認）

**リスクレベル:** 資金操作（損失が証拠金を超え得る）
**成果物:** `cli/commands/trade/create-margin-order.ts`、共通化した `cli/order-body.ts`、`cli/margin-operation.ts`（Phase 8 と共有・作成済み）、ADR-009
**計画書:** [`margin-order-plan.md`](margin-order-plan.md)（スコープ・設計判断・実機確認項目はそちらが単一ソース）
**ドッグフーディング基準:** 「返済のつもりで新規建て」が構造的に起こらないこと（API 側は #M-6 で 50062 拒否を確認済み。CLI 側は dry-run の操作ラベルと `--intent` クロスチェックで承認前に可視化する）

### 計画・意思決定

- [x] 開発計画（`margin-order-plan.md`）
- [x] ADR-009: 信用注文を `trade create-margin-order` として分離（フレーズも分ける）（[009-margin-order-separate-command.md](../adr/009-margin-order-separate-command.md)）

### 実装

- [x] エラーコード登録（40164 / 40167 / 50058〜50062 / 50081〜50084 / 60019）＋ `error-catalog.json` 再生成
- [x] `margin-positions` の前提修正（`locked_amount` を露出、`--pair` を CLI 側フィルタに）
- [x] `create-order.ts` から `cli/order-body.ts` を切り出し（既存テスト無変更で green。`cli/commands/trade/` 直下は
  chaos x02 / x06 / x10b がコマンドとして検査するので、共有部は `cli/` 直下に置く）
- [x] `cli/margin-operation.ts`（side × position_side → ラベル / intent。Phase 8 Step 2 で作成済み）
- [x] `create-order` が `--position-side` を `PARAM` で拒否する（未知 flag のエラーに `create-margin-order` への案内を添える。
  paper と同じく `cli/unknown-flags.ts` の `misplacedFlagHints`）
- [x] `trade create-margin-order`（`--position-side` 必須・`take_profit`/`stop_loss`/`losscut` 拒否・dry-run に操作ラベル・手数料見積りなし）
- [x] `CONFIRM_PHRASES` に `I-UNDERSTAND-CREATE-MARGIN-ORDER`、`x10` の件数を 6 に更新（フレーズが全コマンドで別であることも検査）
- [x] `defs-trade.ts` / `trade-handlers.ts` 登録、`tool-catalog.json` 再生成（入金確認の 2 本は `defs-trade-deposit.ts` に分離）

### テスト

- [x] `--execute` なし / `--execute` 単独 / フレーズ不一致 / 現物フレーズ流用で fetch が呼ばれない
- [x] 4 組合せ（buy×long / sell×long / sell×short / buy×short）のラベルと `--intent` 不一致の拒否
- [x] body に `position_side` が入り、レスポンスの `position_side` をパースする
- [x] 監査ログ（`trade-log`）に `params.positionSide` が残る（`cli/__tests__/trade/create-margin-order.test.ts`）

### ドキュメント

- [x] `trading-safety.md` フレーズ表 / `commands.md` / README Trade 表 / `botter-runbook.md` / CHANGELOG

### 実機確認（信用審査済みアカウント）

- [x] `pairs` に信用対応フラグが無いことを確認（信用対応ペアは `margin-status` の `available_balances` が唯一の情報源）
- [x] #M-6: 建玉なしの返済方向は 50062 で拒否される（逆方向の新規建てにならない）→ `--intent` は任意のまま
- [x] #M-1〜#M-4（計画書 §4 Step 6。2026-11-30、btc_jpy 0.0001）。建玉の無い向きも `open_amount: 0` の行で返る・
  送った直後の応答は成行でも `UNFILLED`・指値の乖離率超過は `70021` を確認。取消の応答に `position_side` を残し、
  `70021` をエラーコードに登録した
- [ ] #M-5（未審査アカウントで 50058）— 信用取引を申し込んでいない口座が手元に無く未確認
- [x] #M-7（2026-11-30）#68 の修正の再確認（ターミナル）: `70021` の案内・取消の応答の `position_side`・注文 ID での
  約定確認。今回の観測では、現在値より大きく上の買い指値が `70021` で断られ、大きく下の買い指値は受け付けられた
- [x] #M-8（2026-11-30）Claude Code から自然言語で信用の新規建て・返済（`nl-verification.md` G-6 / G-7 相当）。dry-run で
  止まり、ユーザーの承認の後にだけ実行。現物の注文と取り違えない
- [x] #M-9（2026-11-30）売り指値での `70021`。今回の観測では、現在値より大きく下の売り指値（すぐ約定してしまう側）が
  `70021` で断られ、大きく上の売り指値は受け付けられた。買いと合わせ、断られたのはすぐ約定してしまう側だけだった。
  建玉の無い状態の返済が `50062` の案内付きで出ることも確かめた

---

## Phase 8: ペーパートレードの信用取引（計画）

**リスクレベル:** なし（仮想資金。public GET のみ）
**成果物:** `cli/paper-margin/`、`cli/commands/paper/create-margin-order.ts` / `margin-status.ts` / `margin-positions.ts`、ADR-010
**計画書:** [`paper-margin-plan.md`](paper-margin-plan.md)（スコープ・前提となる事実・設計判断・仕様確認項目はそちらが単一ソース）
**ドッグフーディング基準:** paper で書いた信用のコマンドが、`paper` → `trade` の差し替えだけで本番の dry-run に通ること。仮定値が全出力に `assumptions` として出て、本番より緩い向きにずれないこと

### 計画・意思決定

- [x] 開発計画（`paper-margin-plan.md`）
- [x] ADR-010: paper に信用取引を public のみの近似シミュレーションとして足す（2026-11-24 Accepted。CLAUDE.md / `commands.md` に追記済み）（[010-paper-margin-simulation.md](../adr/010-paper-margin-simulation.md)）

### 仕様確認（メンテナ）

- [x] #PM-0: 最新の `/spot/pairs` 生レスポンスで `margin_*` / `stop_margin_*` を確認（2026-11-24。信用対応 5 ペアだけ比率が非 null。Phase 7 計画 §2 に注記）
- [x] #PM-1・#PM-2: 追証・強制決済の判定、保証金率・必要保証金の算式（信用取引ルールと契約締結前交付書面の原文。計画書 §2.3）
- [ ] #PM-4: 評価価格（公表資料に定義なし。v1 は ticker の last を仮定として申告）
- [x] #PM-3: 利息（JST 0 時をまたぐたびに `product × 0.0004`）。税務調査の実測で確定（計画書 §2.4）
- [x] 姉妹リポ bitbank-lab-mcp への問い合わせ（計画書 §2.5。しきい値・算式の材料は無し、docs の丸め規則を取得）
- [ ] #PM-5: 実口座の `margin-status` と paper の算式の突合（任意。公表ルールの検算と #PM-4 の手がかり）

### 実装

- [x] `pairs` / pairs キャッシュが `margin_*` / `stop_margin_*` を通す（キャッシュ version 2）＋ `tool-catalog.json` 再生成
- [x] `cli/paper-margin/params.ts`（pairs → ペアごとの信用パラメータ。比率の週次切替・fail-closed）
- [x] `cli/margin-operation.ts`（Phase 7 と共有）
- [x] state v4（`margin`: 建玉・信用の注文・追証・信用の約定履歴・仮定値）と v1〜v3 からの移行。信用の注文・約定は現物の `openOrders` / `history` と別の配列
- [x] `cli/paper-margin/` の建玉計算（`state.ts` の建玉スキーマ / `positions.ts` 加算・評価 / `close.ts` 返済・精算 / `closable.ts` 返済可能数量）
- [x] `cli/paper-margin/interest.ts`（JST 0 時ごとの利息。`cli/date-utils.ts` の `jstDailyInstants`、積み残しのまま建玉を変える操作の拒否）
- [x] `cli/paper-margin/` の口座評価（`account.ts` 保証金率・必要保証金 / `conditions.ts` 追証・強制決済の判定基準 / `new-open.ts` 新規建ての可否）
- [x] `cli/paper-margin/` の強制決済と追証（`losscut.ts` 判定価格・全建玉の決済 / `margin-call.ts` 15 時の判定・期限・解消 / `fills.ts` 信用の指値の約定 / `scan*.ts` 時系列の処理）
- [x] `paper create-margin-order`（成行・指値、新規建て・返済。PARAM / 40167 / 停止 / 50061 / 50062 / 追証 / 不足金 / 状態が古い、を拒否）
- [x] `paper active-orders` / `cancel-order` が信用の指値も扱う
- [x] `paper margin-status` / `margin-positions`（本番と同名の欄・同じ丸め、`thresholds` / `assumptions` / `stale`）
- [x] `paper create-order` の `--position-side` 拒否（未知 flag のエラーに `create-margin-order` への案内を添える）
- [x] lazy tick への組み込み（`paper-fill.ts` の `runTick` から信用の走査。取得は `paper-margin-tick.ts`、反映は `paper-margin/tick.ts`。24h 超は 4hour 足で approximate）
- [x] `paper pnl` の `margin` 欄、`paper trade-history` の信用の約定（`paper assets` は変えない。計画書 Step 5）
- [ ] `defs-paper.ts` / `paper-handlers.ts` 登録、`agents/` 再生成

### テスト

- [ ] 新規建て → 返済の精算（手数料・利息の按分）、4 組合せのラベルと `--intent` 不一致
- [ ] ロスカット（単一ペア / 複数ペア / 両建て / 24h 超ギャップの `approximate`）
- [x] chaos `x09` の検査範囲に `cli/paper-margin/` を追加、`package.json` の `files`（`x22`）

### ドキュメント（ADR-010 Accepted 後）

- [x] CLAUDE.md paper 例外節 / `commands.md`（ADR-010 Accepted 時）
- [x] `skills/paper-trade/SKILL.md`（信用の実行フロー・トリガー・Gotchas）/ `botter-runbook.md` 段階 2 / README（Paper 表・信用の注記・Skill 節）/ `llms.txt` / `cli-conventions.md` / CHANGELOG
