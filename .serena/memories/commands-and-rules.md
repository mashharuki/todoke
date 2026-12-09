# コマンドとルール（最終更新 2026-12-09）

## コマンド（ルートで実行）
- `pnpm install`
- `pnpm dev:api`（http://localhost:8787/health）/ `pnpm dev:web`（:5173）
- `pnpm lint`（Biome 2.6.10）/ `pnpm format`（biome check --write）
- `pnpm knip` / `pnpm dup`（jscpd）
- `pnpm typecheck`（TypeScript 7.0.2）/ `pnpm test`（API の vitest）/ `pnpm build`
- `pnpm check` = lint → knip → dup → typecheck → test → build（全て通過済み）
- `pnpm --filter @todoke/cdk synth`（AWS認証不要、`cdk synth --strict`）

## 設定の要点
- `knip.json` は `.claude/**` を ignore。`.jscpd.json` は apps/packages の ts/tsx、threshold 0。
- `biome.json` は `.claude`、dist、cdk.out、drawio、lock を除外。
- `.env.example` のみコミット。`.env*` は git 管理外。

## 守るルール（~/git/AGENTS.md 由来）
- 返答・コミット・ドキュメントは日本語。push、PR作成、デプロイ、依存の無断追加はしない。git add/commit は依頼時のみ（ファイル指定）。
- 秘密情報（.env、鍵、ウォレット）は読まない。XRPL は Testnet のみ。
- 失敗の記録は学習ログ運用（.claude/rules/learning-loop.md）。
- コミットメッセージ末尾に `Co-Authored-By` の付与指示あり（セッションの指示に従う）。
