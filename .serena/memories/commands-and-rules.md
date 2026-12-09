# コマンドとルール（最終更新 2026-12-09）

## コマンド（ルートで実行）
- `pnpm install`
- `pnpm dev:api`（http://localhost:8787/health）/ `pnpm dev:web`（:5173）
- `pnpm lint`（Biome 2.6.10）/ `pnpm format`（biome check --write）
- `pnpm knip` / `pnpm dup`（jscpd）
- `pnpm typecheck`（TypeScript 7.0.2）/ `pnpm test`（API の vitest）/ `pnpm build`
- `pnpm check` = lint → knip → dup → typecheck → test → build（全て通過済み）
- `pnpm --filter @todoke/cdk synth`（AWS認証不要、`cdk synth --strict`）

## フック（2026-12-09 追加）
- `.claude/hooks/biome-on-save.sh`（PostToolUse Edit|Write）: 編集ファイルに biome check --write。残エラーは exit 2 で Claude に返す。
- `.claude/hooks/check-on-stop.sh`（Stop）: `pnpm check` 一式。`stop_hook_active` でループ回避、作業ツリーのハッシュ（`.claude/logs/last-check.sha`）が同じならスキップ。全体約6秒。
- lefthook（`lefthook.yml`、`prepare` で自動インストール）: pre-commit=staged に biome + 型検査、pre-push=`pnpm check`。
- 旧 `format-on-save.sh` / `lint-on-save.sh`（Prettier/ESLint 前提）は settings から外した。ファイルは残存、削除は要判断。
- `.claude/hooks/block-dangerous-commands.sh` は Bash コマンド文字列中の `rm -f` を誤検知する（heredoc 内でも）。スクリプトは Write ツールで書き、`rm` はフラグなしで使う。

## 設定の要点
- `knip.json` は `.claude/**` を ignore。`.jscpd.json` は apps/packages の ts/tsx、threshold 0。
- `biome.json` は `.claude`、dist、cdk.out、drawio、lock を除外。
- `.env.example` のみコミット。`.env*` は git 管理外。

## コード規約（ユーザー指示）
- テストファイルは各パッケージの `test/` 配下に置き、`src/` に混ぜない（例: `apps/api/test/oracle/score.test.ts` が `../../src/oracle/score` を import）。tsconfig の include に `test` を含める。

## 守るルール（~/git/AGENTS.md 由来）
- 返答・コミット・ドキュメントは日本語。push、PR作成、デプロイ、依存の無断追加はしない。git add/commit は依頼時のみ（ファイル指定）。
- 秘密情報（.env、鍵、ウォレット）は読まない。XRPL は Testnet のみ。
- 失敗の記録は学習ログ運用（.claude/rules/learning-loop.md）。
- コミットメッセージ末尾に `Co-Authored-By` の付与指示あり（セッションの指示に従う）。
