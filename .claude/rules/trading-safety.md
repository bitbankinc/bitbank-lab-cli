# 取引安全ガード

ここで定義する個々のガード（ドライラン / `--execute` / `--confirm` / POST 非冪等）を、
read-only profile → paper → dry-run → 本番という 1 本の運用手順に連結したものが
[`docs/botter-runbook.md`](../../docs/botter-runbook.md)。bot 運用の導線はそちらを参照。

## 対象コマンド

`trade create-order`, `trade create-margin-order`, `trade cancel-order`, `trade cancel-orders` は資金に影響する trade サブコマンド（`bitbank trade <cmd>` で呼び出す）。

注: サブコマンド形式は discoverability と視覚的な警告が目的で、実行ガードではない。実際の安全ガードは以下 `--execute` / `--confirm` フラグ側にある。

## ドライラン（デフォルト）

- `--execute` フラグなしでは **API を叩かない**
- `cli/commands/trade/dry-run.ts` でドライラン出力を生成
- ドライラン時は「実行するには --execute と --confirm=<phrase> を付けてください」と表示

## --execute フラグ

- 付与時のみ実際の API リクエストを送信
- ただし `--execute` 単独では POST に到達しない。下記 `--confirm` も必須
- コマンド実装では Zod スキーマで `execute` / `confirm` を一括検証してから送信

## --confirm=<phrase> フラグ（二段確認）

- `--execute` と同時に固定フレーズを渡したときだけ実 POST に到達する
- LLM / スクリプト / 誤コピーから confirm なしで実注文・キャンセル・入金確認が
  発火するリスクを下げるための二段ロック
- フレーズは `cli/commands/trade/confirm-guard.ts` の `CONFIRM_PHRASES` が
  単一ソース。コマンドハンドラで生 if 比較せず、`refineExecuteConfirm()` を
  各 Zod スキーマの `.superRefine()` から呼ぶ
- フレーズは secret ではなく flag 値（shell 履歴に残るのは許容）

| コマンド | フレーズ |
|---|---|
| `trade create-order` | `I-UNDERSTAND-CREATE-ORDER` |
| `trade create-margin-order` | `I-UNDERSTAND-CREATE-MARGIN-ORDER` |
| `trade cancel-order` | `I-UNDERSTAND-CANCEL-ORDER` |
| `trade cancel-orders` | `I-UNDERSTAND-CANCEL-ORDERS` |
| `trade confirm-deposits` | `I-UNDERSTAND-CONFIRM-DEPOSITS` |
| `trade confirm-deposits-all` | `I-UNDERSTAND-CONFIRM-DEPOSITS-ALL` |

挙動マトリクス:

| `--execute` | `--confirm=<correct>` | 結果 |
|:-:|:-:|---|
| なし | -（任意） | ドライラン |
| あり | なし | error（API を叩かない） |
| あり | 不一致 | error（API を叩かない） |
| あり | 一致 | 実 POST |

## 信用の注文（`trade create-margin-order`）

[ADR-009](../../docs/adr/009-margin-order-separate-command.md)。現物と同じ `POST /user/spot/order` に
`position_side` を付けると信用になるが、コマンドは分けている。

- **承認フレーズは現物と別。** 現物の `I-UNDERSTAND-CREATE-ORDER` では通らない。現物の `trade create-order` は
  `--position-side` を受けず、渡されたら未知 flag のエラー（PARAM）に `create-margin-order` への案内が付く
  （`cli/unknown-flags.ts`）
- **dry-run に操作ラベルを出す。** 新規建てか返済かは `side × position_side` で決まる（`cli/margin-operation.ts`）。
  任意の `--intent=open|close` が導出と食い違えば、`--execute` の有無にかかわらず POST の手前で PARAM
- **dry-run は手数料見積りを出さない。** 信用の手数料・利息は現物の maker / taker と別体系なので、
  `fee` を付けずに note で「見積りに含まない」と出す。現物の dry-run と違って public GET も叩かない
- **dry-run は private を叩かない。** 信用対応ペアか・新規建て可能額は確かめない（read-only profile での
  練習を壊さないため）。事前確認は `margin-status` → dry-run → 本番の手順で行う（runbook 段階 3）
- `take_profit` / `stop_loss` / `losscut` は受けない（PARAM）。返済数量は明示指定のみ（建玉からの自動解決は無い）
- 入力と body の組立は現物と共有（`cli/order-body.ts`）。`refineExecuteConfirm()` の呼び出しは各コマンドのファイルに置く

## POST のリトライ無効化（冪等性の保護）

- bitbank API は `Idempotency-Key` 相当のヘッダを受け付けない
- POST はサーバ側で副作用が発生し得るため、`cli/http-private-post.ts` は
  `retries: 0` と `retryOnNetworkError: false` を強制している
- trade コマンドはネットワーク例外（タイムアウト・ECONNRESET 等）でも
  自動再送しない。CLI が「失敗」を返しても、注文や出金が実際には通って
  いる可能性がある（silent success）
- タイムアウトや 5xx を受け取った場合は、再実行する前に必ず
  `bitbank active-orders` / `bitbank trade-history` / `bitbank assets`
  などで実際の状態を確認すること

### 結果が分からない発注の案内

- `trade create-order` / `trade create-margin-order` は、注文が受理されたか分からない失敗のとき、
  `error` の末尾に「出し直す前に active-orders / trade-history で確認する」案内を足す
  （`cli/post-outcome.ts`）。対象は 5xx・タイムアウト・切断・読めない応答・`OUTCOME_UNKNOWN_CODES`・
  成功応答のスキーマ検証失敗（`Invalid response`）
- 60001 のように拒否が確定しているエラーには付けない（付けると案内が読み飛ばされるようになる）
- 先頭の `<code>:` 形式と exit code は変えない
- 取消（`cancel-order` / `cancel-orders`）と入金確認（`confirm-deposits` / `confirm-deposits-all`）には
  付けない。もう一度送っても注文や入金が二重にならず、取消なら 50026（キャンセル済み）・
  50027（約定済み）で結果が分かるため

## 実装チェックリスト（新規 trade コマンド追加時）

1. `dry-run.ts` のドライラン表示を実装
2. `--execute` なしでドライランになることをテストで確認
3. 資金移動を伴う場合は `--confirm` ガードも追加
   3.5. `cli/commands/trade/confirm-guard.ts` の `CONFIRM_PHRASES` に
        コマンドごとの固定フレーズ（例: `I-UNDERSTAND-<COMMAND-NAME>`）を追加し、
        Zod スキーマの `.superRefine()` から `refineExecuteConfirm(command)`
        を呼ぶ
4. テストでは実 API を叩かない（モック使用）。`--execute` 単独 / `--confirm`
   不一致でも fetch が呼ばれないことを mock で検証する
