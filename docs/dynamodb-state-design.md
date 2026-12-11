# 状態保存の設計（DynamoDB の条件付き書き込み）

状態: **設計**（未実装・未検証）。Lambda 構成で動かすための状態保存と、二重精算・ナリファイアの同時請求の防止を扱う。

## 背景

今の API は 1 つの Node プロセスで動き、同時リクエストの競合を「`await` を挟まない同期処理」で防いでいる。Lambda は呼び出しごとに別のコンテナで動くため、この前提が成り立たない。守るべき競合は次の 7 つ。

| #   | 守る不変条件                                                      | 今の防ぎ方                                          | 場所                                      |
| --- | ----------------------------------------------------------------- | --------------------------------------------------- | ----------------------------------------- |
| 1   | 同じ世帯は 1 実行につき 1 枚（ナリファイアは 1 回だけ請求できる） | `claimed.has` → `claimed.add` の間に `await` がない | `zk/eligibility.ts`                       |
| 2   | 資格証明なしのとき、実行 × ゾーンにつき資金つきパスは 1 枚        | `issued` セットの確認 → 登録                        | `ticket/routes.ts`、`settlement/store.ts` |
| 3   | 同じ受付 ID は 1 回だけ精算される                                 | `receipts` の確認 → 保存                            | `settlement/plan.ts`、`service.ts`        |
| 4   | 1 つの Escrow は 1 つの受付にしか割り当てられない                 | `status === "locked"` の確認 → `"assigned"` に変更  | `settlement/service.ts`                   |
| 5   | 1 つの Escrow に対する Finish / Cancel の送信は 1 つの実行者だけ  | 実質なし（XRPL が最後の裁定者）                     | `settlement/service.ts`                   |
| 6   | 同じ Idempotency-Key は同じ実行を返す                             | `byIdempotencyKey` の確認 → 保存                    | `runs/store.ts`                           |
| 7   | 登録簿の葉は順序が一意（根が決まる）                              | 配列への追加                                        | `zk/registry.ts`                          |

方針は「**読んでから判断して書く**を、**判断を条件にして書く**に置き換える」こと。DynamoDB の `ConditionExpression` と `TransactWriteItems` で、判断と書き込みを 1 つの原子的な操作にする。

## テーブル設計（単一テーブル `todoke-state`）

- キー: `pk`（文字列）、`sk`（文字列）。課金は オンデマンド。TTL 属性 `ttl`。ポイントインタイムリカバリを有効にする。
- 判断に使う読み取りは**強い整合性**（`ConsistentRead`）で行う。GSI は結果整合なので、候補の発見だけに使い、最終判断は必ず条件付き書き込みで行う。

| 項目                    | pk                        | sk                 | 主な属性                                                                           |
| ----------------------- | ------------------------- | ------------------ | ---------------------------------------------------------------------------------- |
| 実行                    | `RUN#<runId>`             | `META`             | `DemoRun` 全体、`version`（段階の進行に使う）                                      |
| Idempotency-Key         | `IDEM#<key>`              | `META`             | `runId`、`datasetId`、`ttl`（24 時間）                                             |
| 世帯のナリファイア      | `NULL#<hex>`              | `META`             | `status`（reserved / issued）、`leaseUntil`、`claimId`                             |
| 実行 × ゾーンの発行済み | `ISSUED#<runId>#<zoneId>` | `META`             | `ticketId`                                                                         |
| パス                    | `TICKET#<ticketId>`       | `META`             | `payload`、`funding`、`error`、`fundLeaseUntil`                                    |
| Escrow（1 単位）        | `TICKET#<ticketId>`       | `ESCROW#<index>`   | `UnitEscrow` の全属性、`status`、`receiptId`、`execLeaseUntil`、`gsi1pk`、`gsi1sk` |
| 受付                    | `RECEIPT#<receiptId>`     | `META`             | `ticketId`、`amount`、`error`                                                      |
| 登録簿の葉              | `REGISTRY`                | `LEAF#<slot 4 桁>` | `leaf`（0x hex）                                                                   |

~~GSI（疎なインデックス）~~: 作らないことにした（M2 の実装状況を参照）。Keeper は強い整合性の `Scan` で期限切れの候補を得る。

ダッシュボードは全パスと全 Escrow を読む。デモの規模（数十件）では `Scan` で足りる。規模が増えたら GSI を足す。

## 競合ごとの書き込み

### 1. ナリファイアの請求（世帯の二重請求を防ぐ）

予約: `PutItem NULL#<hex>`、条件は `attribute_not_exists(pk) OR (status = :reserved AND leaseUntil < :now)`、属性は `status=reserved, leaseUntil=now+120s, claimId=<乱数>`。

- 条件が失敗したら `household_already_claimed`（409）。
- 発券に成功したら、`claimId` が一致する場合だけ `status = issued` にする（`leaseUntil` を外す）。
- 発券に失敗したら、`claimId` が一致する場合だけ `DeleteItem` する（`releaseClaim`）。
- **今のメモリ実装にない弱点を直す**: Lambda が予約後に落ちると、世帯の予約が残り続ける。リース期限（`leaseUntil`）を過ぎた `reserved` は別の請求が奪えるようにして、永久に詰まらないようにする。`issued` は奪えない。

### 2. 実行 × ゾーンの発行済み（資格証明なしのとき）

`PutItem ISSUED#<runId>#<zoneId>`、条件は `attribute_not_exists(pk)`。失敗なら `ticket_already_issued`（409）。パス作成失敗時は `claimId` 相当の照合つきで削除する。

### 3・4. 受付の割り当て（二重精算の中核）

1 回の受付を 1 つの `TransactWriteItems`（上限 100 項目。1 受付は数単位なので十分）にまとめる。

1. `Put RECEIPT#<id>/META`、条件 `attribute_not_exists(pk)`
2. 割り当てる各 Escrow に `Update`、条件 `status = :locked`、設定 `status = assigned, receiptId = :id`

流れ:

1. 受付の `RECEIPT#` を強い整合性で読む。あれば今の `known` の経路（`receipt-conflict` / `alreadySettled` / `resume`）。
2. なければ、パスの Escrow を強い整合性で読み、純関数 `planSettlement` で候補を選ぶ（今のロジックを変えない）。
3. トランザクションを送る。`TransactionCanceledException` なら、別の受付が先に同じ Escrow を取った可能性がある。**再読み込みして再計画する**（最大 3 回）。3 回で取れなければ `exceeds-funding` として拒否する。受付の `Put` が原因で失敗した場合は、同じ受付 ID の並行リクエストなので、1 に戻って既存を読む。

これで「1 つの受付は全部取れるか、何も取れない」「1 つの Escrow は 1 つの受付にしか付かない」「同じ受付 ID は 1 回だけ受理される」が、トランザクションの原子性で保証される。

### 5. Finish / Cancel の実行権（リース）

実行前に `Update ESCROW#`、条件は `status IN (:locked, :assigned) AND (attribute_not_exists(execLeaseUntil) OR execLeaseUntil < :now)`、設定 `execLeaseUntil = now+60s`。

- 取れたら XRPL に送る。**送信前に `pendingTxHash` を書く**（今の `onSubmitted` と同じ。応答が失われても照会で解決できる）。
- 成功したら `status = finished|cancelled` に更新（条件は `status` が期待値）し、`gsi1pk`、`gsi1sk`、`execLeaseUntil` を外す。
- 取れなかったら、他の実行者が処理中なので何もしない。
- 最後の裁定者は XRPL。リースは重複送信を減らすためのもので、二重に払われることは台帳が拒否する。

### 6. Idempotency-Key

`PutItem IDEM#<key>`、条件 `attribute_not_exists(pk)`。失敗したら既存を読み、`datasetId` が違えば 409、同じなら既存の実行を返す。実行の `PutItem` は先に行い、IDEM の `Put` が後（`TransactWriteItems` で 1 つにする）。

### 7. 登録簿

運用者専用の操作で頻度は低い。`PutItem REGISTRY/LEAF#<slot>`、条件 `attribute_not_exists(sk)`。slot は「現在の葉の数」を強い整合性の `Query` で数えて決め、競合したら再試行する。根と経路は、葉を全部読んで毎回計算する（深さ 8、最大 256 葉）。

## 非同期処理（Lambda では応答後に動けない）

今の `void fundTicket(...)`、`void executeSettlement(...)`、`void publishRun(...)` は、Lambda では応答を返した時点で凍結される。

- API Lambda は処理の依頼だけを書いて、**同じ関数の別呼び出し（ワーカー Lambda）を非同期起動**する（`InvocationType: Event`。失敗時は自動で 2 回再試行される）。デッドレターは SQS に置く。
- ワーカーは冪等でなければならない。上のリースと条件付き書き込みで、再実行しても二重に書かない。
- Oracle の確定待ち（約 10 秒）は、図では Step Functions。最初はワーカー内で待つ（Lambda の上限は 15 分）。時間が余れば Step Functions に分離する。
- Keeper は EventBridge Scheduler が 1 分ごとにワーカーを起動し、`gsi1` で期限切れ候補を引いて 5 のリース経由で Cancel する。

### 要修正: `EscrowCreate` が冪等でない

`ledger.create` には、finish/cancel にある「送信前のハッシュ記録」がない。ワーカーが `EscrowCreate` の送信後・記録前に落ちて再実行されると、(a) Escrow が二重に作られる、または (b) 作られた Escrow が記録されず、Keeper が返還できない。

対処: Escrow の各単位の意図を先に書く。

1. `ESCROW#<index>` を `status = creating`、署名済みの `pendingTxHash` つきで `Put`（条件 `attribute_not_exists(sk)`）
2. `create` に `onSubmitted` を足し、送信後に `status = locked` と `sequence` を書く
3. 再実行時は `creating` の単位について、`pendingTxHash` を台帳に照会して作成済みか判断する（finish/cancel の `alreadyApplied` と同じ形）

これは `ledger.ts` と `service.ts` の変更になるので、DynamoDB への差し替えと同時に行う。

## コードの構成

- 今の `RunStore`、`FundingStore`、`EligibilityGate.claimed`、`Registry` は同期の `Map`。これを**非同期のリポジトリ**に置き換える（`async`）。
- `planSettlement` と `planExpiry` は純関数のまま保つ。入力に「読み込んだスナップショット」を渡す形にする。
- メモリ実装を残し、ローカル開発とテストで使う。DynamoDB 実装と**同じ契約テスト**（下記）を通す。
- `STATE_FILE` と `state-file.ts` は、DynamoDB に移したら不要になる。

## テスト

契約テスト（メモリ実装・DynamoDB 実装の両方に同じものを流す）:

- 同じナリファイアを 20 並列で請求 → ちょうど 1 件だけ成功する
- 予約後にリースが切れた請求は、別の請求が奪える。`issued` は奪えない
- 同じ受付 ID を 20 並列で送信 → 受理はちょうど 1 回、残りは `alreadySettled` または `resume`
- 同じ Escrow を狙う別々の受付を並列で送信 → 各 Escrow はちょうど 1 つの受付に付く。取れなかった受付は `exceeds-funding`
- 受付が 2 単位以上のとき、片方だけ取られた状態が残らない（全部か、何もないか）
- 同じ Escrow に対する Finish と Cancel の実行権は 1 つだけ
- 同じ Idempotency-Key を並列で送信 → 実行は 1 つ

DynamoDB 実装のテストは、実際の DynamoDB に一時テーブルを作って行う（この環境には Docker がなく、DynamoDB Local は使えない）。オンデマンドなので費用は小さい。テーブルの作成・削除はその都度承認を得る。

## 依存関係（承認が必要）

AGENTS.md に従い、依存の追加は承認を得てから行う。提案:

- `@aws-sdk/client-dynamodb` と `@aws-sdk/lib-dynamodb`、`apps/api` の `dependencies` に追加。
- バージョンは、既存の `@aws-sdk/client-bedrock-runtime`（3.1188.0）と同じ系統。最新は 3.1189.0（`npm view` で確認済み）。同じ系統に揃えるなら 3.1188.0、最新を使うなら 3.1189.0。
- 理由: 条件付き書き込みとトランザクションに必要。

## 作業の順序

1. **M1**: 非同期リポジトリの境界を作り、メモリ実装で契約テストを通す。`ledger.create` の冪等化もここで行う。AWS は不要。
2. **M2**: DynamoDB 実装を追加し、同じ契約テストを一時テーブルで通す（依存追加の承認と、テーブル作成の承認が必要）。
3. **M3**: Hono を `hono/aws-lambda` で包み、ワーカーと Keeper を Lambda にする。CDK でテーブル、API Gateway、Lambda、Scheduler、Secrets Manager を定義する。ZKP 検証は 2026-12-11 の実測（WASM、1769MB、CRS 同梱、コールドスタート約 3 秒・検証約 0.6 秒）の構成を使う。
4. **M4**: デプロイし、Testnet で通しを確認する（二重送信、通信断後の再送を含む。計画書の 2-1 と 2-2）。

## M1 の実装状況（2026-12-11）

メモリ実装でのリポジトリ境界と契約テストは**実装済み**（`pnpm check` 通過。API 230 件）。DynamoDB 実装（M2）と Lambda 化（M3）は未着手。

- ストアを非同期インターフェースにした: `NullifierStore`（`zk/nullifier-store.ts`）、`FundingStore`（`settlement/store.ts`）、`RunStore`（`runs/store.ts`）。メモリ実装は `Memory*Store` で、コピーを返し、判断と書き込みの間に `await` を挟まない。
- 競合 1〜6 を、原子操作（`reserve`、`registerTicket({ oncePerZone })`、`assignReceipt`、`acquireExecution`、`closeEscrow`、`create`）に置き換えた。受付の割り当ては、競合したら再計画する（最大 3 回）。
- `EscrowCreate` の冪等化（本書の「要修正」）を実装した。単位は送信前に `creating` で記録し、再実行時に台帳へ照会する（`applied` で確定、`failed` で破棄して作り直し、`pending` は待つ）。Keeper も `creating` の単位を先に解決する。
- 契約テスト（`test/contract/`）は、DynamoDB 実装にもそのまま流せる形。同時実行テストは `test/settlement/concurrency.test.ts`。実装を壊す変異（リースの無効化、割り当て条件の削除、受付 ID の確認の削除、回復処理の無効化）で、テストが落ちることを確認した。
- **未実装**: 7（登録簿の追記）は `Registry` のまま（運用者専用で低頻度のため）。`STATE_FILE` はメモリ実装向けに残してある。
- **未確認**: `XrplEscrowLedger` の `create` の送信前フックと `resolveCreate` は、型検査とメモリ上の偽台帳でのみ確認した。Testnet では未実測（`pnpm --filter @todoke/api settle:smoke` で確認できる）。

## M2 の実装状況（2026-12-11）

DynamoDB 実装は**実装済みで、実際の DynamoDB（東京）で契約テスト 37 件が通った**（3 回連続で安定）。テストは `pnpm --filter @todoke/api test:dynamo`（`TODOKE_DYNAMODB_TEST=1`、AWS 認証が必要、一時テーブルを作って終わりに削除する）。通常の `pnpm check` では実行されない。Lambda 化（M3）は未着手。

- 実装: `src/dynamo/`（`table.ts`、`nullifier-store.ts`、`funding-store.ts`、`run-store.ts`）。依存は `@aws-sdk/client-dynamodb` と `@aws-sdk/lib-dynamodb`（どちらも 3.1188.0 固定）。
- **設計の変更**: GSI は作らなかった。GSI は結果整合で、期限切れ候補や `creating` の回収の判断に使えないため。Keeper とダッシュボードは、強い整合性の `Scan` を使う（デモ規模では十分。規模が増えたら再検討）。受付→Escrow の対応は、受付項目に単位の `indexes` を持たせて、強い整合性の `Query` で引く（GSI を使わない）。
- **実測で分かったこと**（メモリ実装では起きない）:
  1. 他のトランザクションが進行中の項目への単体の更新は、`TransactionConflictException` で拒否される。SDK は再試行しない。`makeTable` で、競合の例外を再試行するクライアントにした。
  2. トランザクションの取消理由に `TransactionConflict` が 1 つでも混ざると、他の項目の `ConditionalCheckFailed` は答えにならない。全体を再送する。20 並列の同一受付で、最初は 5 件が誤って「conflict」と答えた。
  3. 競合が長引いて再試行を使い果たしたときは、「条件が偽」と答えずに例外を投げる（呼び出し側が再試行する。受付の送信は冪等）。
- 契約テストは、メモリ実装と DynamoDB 実装の両方で同じものを流す（`test/contract/`）。受付の同時精算、Keeper との競合、`EscrowCreate` の回復も、両方で通る。

## 拠出の失敗からの復旧（2026-12-11）

Lambda の worker で 10〜15 単位の拠出を実機で通したところ、2 つの失敗が出た。

- `FinishAfter` を発行の 20 秒後に固定していたため、Escrow を 1 件ずつ確定させる間に過去になり、4〜5 単位目で `tecNO_PERMISSION`（台帳は過去の `FinishAfter` を拒否する）。`FinishAfter` を「発行 + 20 秒 + 1 単位あたり 10 秒」にした。
- 県のアカウントの RLUSD が尽きて `tecINSUFFICIENT_FUNDS`。拠出は失敗のまま止まり、ナリファイアは使い切られているので、世帯は同じゾーンで二度とパスを受け取れなかった。

**復旧の方針**: ナリファイアは解放しない。解放すると、失敗したパスの手元のトークンと、再発行されたパスで二重に受け取れてしまう。代わりに、失敗した拠出を Keeper（毎分の `expire` ジョブ。ローカルでは `startKeeper`）が自動で再開する。

- `fundTicket` はもともと途中から再開できる（ロック済みは飛ばし、`creating` は台帳に問い合わせる）。足りなかったのは、再開させる人。
- `reopenFunding(ticketId, maxAttempts)`: `failed` → `pending` と試行回数の加算を、条件付きの 1 回の書き込みで行う。複数の worker のうち 1 つだけが勝つ。上限は `MAX_FUNDING_ATTEMPTS = 10`（1 分に 1 回で約 10 分）。
- 遅れて作る単位は、元の `FinishAfter` が過去になるので、再開した時刻から数え直す（`fundingUnits` の `notBefore`）。すでにロックされた単位は、元の `FinishAfter` のまま。
- パスの有効期限を過ぎたもの、上限に達したものは `failed` のまま。ロック済みの単位は、期限後に Keeper が寄付元へ返す。

テスト: 契約テスト（`reopenFunding` の回数、上限、同時の 1 勝。メモリと実 DynamoDB の両方）、`retryFailedFundings`（足りない単位だけ作る、重複送信なし、上限、期限切れ、同時実行）、`expire` ジョブでの再開。

## 未確認

- DynamoDB のトランザクションが、並列の受付の競合で期待どおりに片方だけ成功すること（M2 で実測）。
- Lambda からの XRPL Testnet への接続時間（確定待ち約 10 秒）と、非同期起動の再試行が重複送信を起こさないこと。
- リースの長さ（予約 120 秒、実行 60 秒）は仮の値。XRPL の確定時間と Lambda の上限から再検討する。
