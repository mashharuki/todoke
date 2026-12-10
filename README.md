# Todoke（トドケ）

**圏外でも、まず水を買える。店の代金は、つながる場所から払う。**

地震で通信が途切れても、事前発行の支援パスを協力店で使え、復旧後に店へ RLUSD を精算できる仕組み。県と支援団体は、同じ合成世帯に届いた各自の支援と未使用分の返還を、取引ハッシュから確認できる。
大会版の圏外受付は協力店1軒・レジ1台。発災後は観測データの確定に応じて追加発券する。

[XRPL Hackathon at Blockchain Kaigi 2026](https://luma.com/l55q8bdw) の提出用リポジトリ。XRPL は **Testnet のみ**、ID は**合成データのみ**を使う。

## 構成

| パス               | 内容                                                                                                        | 状態                                                                              |
| ------------------ | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `apps/web`         | React 19 / TypeScript / Vite / lism-css。世帯・店舗・ドナー／管理者の画面を1つにまとめる（Vercel 配信予定） | 起動画面と API 疎通表示のみ                                                       |
| `apps/api`         | Hono。ローカルは Node、AWS では Lambda で動かす予定                                                         | `/health`、`/api/demo/runs`（採点・AI 抽出・Oracle 送信）                         |
| `apps/cdk`         | AWS CDK（TypeScript）                                                                                       | **空のスタック。リソース未定義で、デプロイ可能な実装ではない**                    |
| `packages/shared`  | 共有の型・定数（`HealthResponse`、ゾーンID と N03 コード）。ソースを直接参照する                            | 最小限                                                                            |
| `packages/openapi` | OpenAPI 仕様（`openapi.yaml`）。クライアント生成の元                                                        | `/health` のみ                                                                    |
| `docs/`            | 概要設計、実装計画、構成図                                                                                  | [overview](docs/overview.md) / [implementation-plan](docs/implementation-plan.md) |

AWS 構成図: [PNG](docs/architecture/todoke-aws-architecture.png) / [draw.io](docs/architecture/todoke-aws-architecture.drawio)

## 必要環境

- Node.js 24.20.0（`.nvmrc`。Lambda の `nodejs24.x` に合わせる）
- pnpm 10.33.0（`packageManager`）

## コマンド

```sh
pnpm install
pnpm dev:api        # http://localhost:8787/health
pnpm dev:web        # http://localhost:5173
pnpm lint           # Biome
pnpm knip           # 未使用コード・依存の検出
pnpm dup            # jscpd（重複コード検出）
pnpm typecheck      # 全パッケージ tsc
pnpm test           # API の vitest
pnpm build          # 全パッケージのビルド（web は dist/ を生成）
pnpm check          # 上記を一括実行
pnpm --filter @todoke/cdk synth   # CDK 合成（AWS 認証情報は不要）
pnpm --filter @todoke/api verify:testnet   # .env の Testnet アカウントを検証（公開情報のみ出力）
pnpm --filter @todoke/api wallet:new XRPL_ORACLE_SEED   # Testnet ウォレット作成＋Faucet＋.env 追記（シード非表示）
pnpm --filter @todoke/api oracle:smoke      # 採点→OracleSet 送信→読み戻しを Testnet で通す
BEDROCK_MODEL_ID=jp.amazon.nova-2-lite-v1:0 pnpm --filter @todoke/api extract:smoke   # Bedrock（東京）の AI 抽出を実機で通す（要 aws login）
```

## 自動チェック（フック）

| タイミング                                              | 内容                                                                                      |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Claude の編集直後（`.claude/hooks/biome-on-save.sh`）   | 編集したファイルに Biome の整形と lint --fix                                              |
| Claude の応答完了時（`.claude/hooks/check-on-stop.sh`） | `pnpm check` 一式。失敗すると Claude に差し戻す。作業ツリーが前回成功時と同じならスキップ |
| `git commit`（lefthook）                                | ステージ済みファイルに Biome、TS 変更時は型検査                                           |
| `git push`（lefthook）                                  | `pnpm check`                                                                              |

lefthook は `pnpm install` の `prepare` で自動的に入る。設定は `lefthook.yml`。

環境変数は `.env.example` を `.env.local` にコピーして設定する（`.env*` は git 管理外）。

## 次に実装する一つ目の機能

未定。観測データ投入、AI 抽出と原文照合（Bedrock）、固定式の採点、Testnet の `OracleSet` 送信と読み戻しは実装済み。残りの項目（Lean、ZKP、発券、圏外受付、精算・返還、ダッシュボード）は [implementation-plan](docs/implementation-plan.md) を参照。

## 新規実装と再利用の区別

このリポジトリのコードはすべて大会期間中の新規実装。事前検証（spike）のソース、`.state`、`.env.local` は取り込んでいない。事前検証の結果は設計の参照情報としてのみ扱う。
