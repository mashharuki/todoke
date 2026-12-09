# 構成（最終更新 2026-12-09）

pnpm workspaces（`apps/*`, `packages/*`）。Node 24.20.0（`.nvmrc`、Lambda `nodejs24.x` に合わせる）、pnpm 10.33.0。依存は exact 固定。

| パス | 内容 |
| --- | --- |
| `apps/web` | React 19 / TypeScript / Vite 8 / lism-css。世帯・店舗・ドナー/管理者画面を1アプリに集約予定（Vercel 配信）。現状は起動画面＋API疎通表示。lism-css は `import "lism-css/main.css"`、コンポーネントは `lism-css/react`（見出しは `Lism as="h1"`、`Text` は h1 不可） |
| `apps/api` | Hono。`src/app.ts`（`/health`）、`src/server.ts`（ローカル Node）、vitest。AWS では Lambda で動かす予定 |
| `apps/cdk` | AWS CDK（TS）。**空スタック `TodokeStack`、リソース未定義。デプロイ可能ではない**。`env` 未設定 |
| `packages/shared` | `@todoke/shared`。`HealthResponse`、`ZONES`（NOTO-SUZU=17205 等）。ソース直接参照（exports は src/index.ts） |
| `packages/openapi` | `@todoke/openapi`。`openapi.yaml`（`/health` のみ）。OpenAPI Generator は Java 要のため未導入 |
| `docs/` | overview、implementation-plan、architecture（drawio/png） |

## 採用アーキテクチャ（設計）
Vercel(Web) + Privy(世帯ウォレット) / AWS CDK: API Gateway, Lambda(Hono), Step Functions, Aurora PostgreSQL Serverless v2(RDS Data API), EventBridge Scheduler, Secrets Manager / AI抽出は Lambda から Bedrock 直呼び / XRPL Testnet: OracleSet, Token Escrow(RLUSD) / Lean 4(制度ルール・共通テストベクトル), Noir/WASM(世帯PWAで証明、発券Lambdaで検証)。
第1・2段階の対象外: zkVM, AgentCore, Redshift, 複数店舗間の圏外同期。
