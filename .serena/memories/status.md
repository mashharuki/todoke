# 進捗（最終更新 2026-12-09、セットアップ直後）

## 完了
- ワークスペース、Biome、Knip、jscpd、tsc、vitest、Vite ビルド、CDK synth（空スタック）がローカルで成功。
- README / docs/overview / docs/implementation-plan / 構成図の配置。
- Git: 未コミット（ユーザー依頼待ち）。

## 未着手（第1段階）
観測データ投入API → AI抽出(Bedrock)と原文照合 → 固定式採点 → OracleSet送信と読み戻し → 合成ID・ZKP → 発券QR → 店舗圏外受付 → RLUSD精算・返還 → ダッシュボード → 提出動画。
**実装済み（2026-12-09）**: 採点の純関数と固定データセット `apps/api/src/oracle/`（policy.ts, score.ts, datasets.ts, score.test.ts）。珠洲 95+2=97 基本 / 輪島 100 上位。気象欠測は基礎96〜97で `upper-pending`。noto-missing-v1 は輪島の断水欠測（デモ用の仮定）。pnpm check 全通過（29テスト）。
**実装済み（2026-12-09）**: `POST /api/demo/runs`（202、Idempotency-Key 再送は200、別datasetで同キーは409、入力不正は400）と `GET /api/demo/runs/{runId}`。`apps/api/src/runs/`（store.ts インメモリ, create-run.ts, routes.ts）、`createApp(store)` で注入。型は `packages/shared/src/oracle.ts`（DatasetId, ZoneScore, DemoRun 等）、`openapi.yaml` 更新済み。stages は received/scored が done、oracle-submitted/confirmed は pending。入力検証は zod 4.6.7（apps/api、承認済み。`runs/schema.ts` の strictObject。@hono/zod-validator は未導入）。テスト43件。
**xrpl 5.4.0 を apps/api に追加済み（承認済み）**。`apps/api/scripts/verify-testnet-account.ts`（`pnpm --filter @todoke/api verify:testnet`、`tsx --env-file=../../.env`）は Testnet 限定で、アドレス・残高・trust line のみ出力（シード非表示）。ダミーで動作確認済み。ユーザーの `.env`（ルート、git管理外）はユーザー自身の実行で検証済み: .env.example の5変数のみ・placeholder/Mainnet なし。**XRPL シード変数は未作成**（Bash の .env アクセスは権限拒否）。`pnpm --filter @todoke/api wallet:new XRPL_ORACLE_SEED`（scripts/create-testnet-wallet.ts）でウォレット作成＋Faucet資金投入＋.env追記（シード非表示、既存変数は上書き拒否）。`XRPL_*_SEED|SECRET` を verify が自動検出する。シードは sEd 始まりなら ed25519、他は secp256k1 で導出。
**Oracle 公開 実装済み・Testnet実測済み（2026-12-09）**: `apps/api/src/oracle/`（publisher.ts=インターフェース, xrpl-publisher.ts, zone-code.ts）、`runs/publish-run.ts`。POSTは202即返し→裏で scored→oracle-submitted(署名後・送信前にtxHash保存)→oracle-confirmed(同じ検証済み台帳からledger_entryで読み戻し一致確認)。失敗は run.error と stage=failed に記録。`XRPL_ORACLE_SEED` 未設定なら公開なし（scoredで停止）。`pnpm --filter @todoke/api oracle:smoke`（一時ウォレットで約10秒、成功）。優先度が確定したゾーンのみ公開（欠測ゾーンは載せない＝発券側で保留）。
**罠**: rippled は `Scale: 0` を拒否（"may not be explicitly set to default"）、xrpl.js は AssetPrice と Scale の両方を要求 → 優先度×10・Scale 1 で公開、読み戻しは AssetPrice×10^-Scale。BaseAsset はゾーンID ASCII→20byte hex、QuoteAsset は "SCR"。
**制限**: 裏処理は fire-and-forget（Lambda では Step Functions へ移行要）。実行ごとに Oracle オブジェクトが残る（所有者準備金、OracleDelete は未実装）。ユーザーの XRPL_ORACLE_SEED アカウントは rwnXVga2…M29（Testnet、100 XRP、trust line なし）。
**RLUSD 調査結果（2026-12-09、公式 docs.ripple.com の "RLUSD on the XRPL" を全文確認 + Testnet台帳で実測）**: Testnet 発行元 `rpcFL7MzZvGYFCihoUx9nrhhgAp4nSDdvG`（devnetと同一）、通貨コード `524C555344000000000000000000000000000000`。発行元は AllowTrustLineLocking=true・RequireAuth/TransferRate なし → **RLUSD の Token Escrow は Testnet で可能**（TokenEscrow amendment 有効も確認）。Testnet RLUSD の入手は https://tryrlusd.com/（先に trust line が必要、ブラウザ操作）。定数は `packages/shared/src/rlusd.ts`。
**教訓**: Web検索の要約が示した発行元 `rQhWct2f…` は誤りで、台帳上は何も発行していなかった。アドレスは必ず公式ページ全文＋台帳（gateway_balances 等）で確認する。
**スクリプト**: `trustline:rlusd <SEED_VAR...>`（発行元のロッキングフラグを確認してから TrustSet）。`.env.example` に XRPL_PREFECTURE_SEED / XRPL_NGO_SEED / XRPL_SHOP_SEED を追加（ユーザーが wallet:new で作成予定、未作成）。
**次の一手（RLUSD フロー）**: ドナー2者の Escrow（固定額）→ 店舗精算（EscrowFinish）→ 期限後の返還（EscrowCancel）の設計と実装。Finish の条件方式（Condition/Fulfillment か FinishAfter か）は Vault の spike 17 レビュー（20261128-implementation-codex-spike17.md）を読んで決める。
**旧次の一手**: Bedrock による断水表のAI抽出と原文照合（1-2）、または発券側（確定Oracle参照→ZKP→署名QR、1-6/1-7）。旧記述: OracleSet を Testnet へ送信し確定値を読み戻す（stage を進める）。xrpl.js の追加（依存追加→承認要）、Oracle の台帳仕様は Vault の 20261209-xrpl-price-oracle-research.md を参照。送信は Testnet 専用で、ウォレット鍵は .env.local（読まない）。
第2段階: 同一受付IDの再送で二重精算しない（Testnet実演）。

## 未確認・要判断
- Lean・TS・Noir の完全同値性は未検証。事前検証コードの再利用可否は不明（取り込まない）。
- Bedrock モデル/リージョン、Aurora 費用、Lambda での ZKP 検証時間は未測定。
- `.claude/commands/kiro/` が作業中に削除されていた（原因不明、ユーザーに確認依頼済み）。
- （解決済み 2026-12-11）`.claude/rules/ehtglobal.md` は本大会の内容に書き直した。
- `.gitignore` 末尾に stray な `Claude outputs` 行。
