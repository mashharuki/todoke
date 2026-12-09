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
**次の一手**: OracleSet を Testnet へ送信し確定値を読み戻す（stage を進める）。xrpl.js の追加（依存追加→承認要）、Oracle の台帳仕様は Vault の 20261209-xrpl-price-oracle-research.md を参照。送信は Testnet 専用で、ウォレット鍵は .env.local（読まない）。
第2段階: 同一受付IDの再送で二重精算しない（Testnet実演）。

## 未確認・要判断
- Lean・TS・Noir の完全同値性は未検証。事前検証コードの再利用可否は不明（取り込まない）。
- Bedrock モデル/リージョン、Aurora 費用、Lambda での ZKP 検証時間は未測定。
- `.claude/commands/kiro/` が作業中に削除されていた（原因不明、ユーザーに確認依頼済み）。
- `.claude/rules/ehtglobal.md` が別大会の内容。
- `.gitignore` 末尾に stray な `Claude outputs` 行。
