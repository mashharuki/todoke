# Todoke（トドケ）

**圏外でも、まず水を買える。店の代金は、つながる場所から払う。**

地震で通信が途切れても、事前発行の支援パスを協力店で使え、復旧後に店へ RLUSD を精算できる仕組み。県と支援団体は、同じ合成世帯に届いた各自の支援と未使用分の返還を、取引ハッシュから確認できる。
大会版の圏外受付は協力店1軒・レジ1台。発災後は観測データの確定に応じて追加発券する。

[XRPL Hackathon at Blockchain Kaigi 2026](https://luma.com/l55q8bdw) の提出用リポジトリ。XRPL は **Testnet のみ**、ID は**合成データのみ**を使う。

## 構成

| パス               | 内容                                                                                                        | 状態                                                                                                                                                          |
| ------------------ | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web`         | React 19 / TypeScript / Vite / lism-css。世帯・店舗・ドナー／管理者の画面を1つにまとめる（Vercel 配信予定） | 起動画面と API 疎通表示のみ                                                                                                                                   |
| `apps/api`         | Hono。ローカルは Node、AWS では Lambda で動かす予定                                                         | `/health`、`/api/demo/runs`（採点・AI 抽出・Oracle 送信）                                                                                                     |
| `apps/cdk`         | AWS CDK（TypeScript）                                                                                       | **空のスタック。リソース未定義で、デプロイ可能な実装ではない**                                                                                                |
| `packages/shared`  | 共有の型・定数（`HealthResponse`、ゾーンID と N03 コード）。ソースを直接参照する                            | 最小限                                                                                                                                                        |
| `packages/openapi` | OpenAPI 仕様（`openapi.yaml`）。クライアント生成の元                                                        | `/health` のみ                                                                                                                                                |
| `docs/`            | 概要設計、実装計画、脅威モデルと実運用条件、デモの台本、ZKP の仕様、構成図                                  | [overview](docs/overview.md) / [implementation-plan](docs/implementation-plan.md) / [threat-model](docs/threat-model.md) / [demo-script](docs/demo-script.md) |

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
pnpm zk:test         # Noir 回路（世帯資格の ZKP）のテスト（要 nargo）
pnpm lean:check      # Lean 4 の証明のビルドと、TS との共通ベクトル照合（要 Lean 4。`pnpm check` には含めない）
pnpm --filter @todoke/api verify:testnet   # .env の Testnet アカウントを検証（公開情報のみ出力）
pnpm --filter @todoke/api wallet:new XRPL_ORACLE_SEED   # Testnet ウォレット作成＋Faucet＋.env 追記（シード非表示）
pnpm --filter @todoke/api settle:smoke      # 発券の裏付け→精算→期限後の返還を Testnet で通す（要 RLUSD、約3分）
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

API の主な環境変数（値は `.env` に書き、リポジトリには入れない）:

| 変数                                                           | 役割                                                                                                                                                                                                                                                                                                                                                                 |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ADMIN_API_TOKEN`                                              | 運営者の秘密値。**世帯を登録簿に追加する操作だけ**に必要（`Authorization: Bearer ...`。例: `curl -X POST -H "Authorization: Bearer $ADMIN_API_TOKEN" -H "Content-Type: application/json" -d '{"commitment":"0x…","zoneId":"NOTO-SUZU"}' $API/api/demo/registry`）。画面には入力しない。ローカルで未設定のときは、登録を誰でもできる（起動時に警告）。Lambda では必須 |
| `DEMO_SELF_REGISTRATION`                                       | デモ用。画面から世帯が自分で登録できる人数の上限（合成世帯）。既定 0（運営者だけが登録）                                                                                                                                                                                                                                                                             |
| `CORS_ORIGINS`                                                 | ブラウザからの呼び出しを許可するオリジン（カンマ区切り）。既定は `http://localhost:5173`                                                                                                                                                                                                                                                                             |
| `BEDROCK_MODEL_ID`                                             | 設定すると断水戸数を Bedrock の AI 抽出＋原文照合で求める（例: `jp.amazon.nova-2-lite-v1:0`、リージョンは `AWS_REGION`、既定 `ap-northeast-1`）                                                                                                                                                                                                                      |
| `XRPL_ORACLE_SEED`                                             | Oracle の送信元。未設定だと採点までで止まる                                                                                                                                                                                                                                                                                                                          |
| `XRPL_PREFECTURE_SEED` / `XRPL_NGO_SEED` / `XRPL_SETTLER_SEED` | Escrow の拠出元（県・支援団体）と、精算・返還の手数料を払うウォレット。3つ揃うと発券の裏付けと精算が有効になる（`XRPL_SETTLER_SEED` 未設定時は `XRPL_SHOP_SEED`）                                                                                                                                                                                                    |
| `REQUIRE_ELIGIBILITY_PROOF`                                    | `1` で、発券に世帯資格の ZKP（[zkp-spec](docs/zkp-spec.md)）を必須にする。登録簿はインメモリで、再起動すると空になる                                                                                                                                                                                                                                                 |
| `STATE_FILE`                                                   | 状態（Escrow の記録、精算済みの受付、登録簿、使用済みのナリファイア）を保存する JSON のパス。設定すると再起動で復元される。未設定ならインメモリ（再起動で消える）                                                                                                                                                                                                    |
| `KEEPER_INTERVAL_SECONDS`                                      | 期限切れの未使用分を自動で返還する間隔（秒）。既定 30、`0` で無効                                                                                                                                                                                                                                                                                                    |
| `TICKET_SIGNING_KEY`                                           | 支援パスの署名鍵（Ed25519、PKCS8 DER の base64）。未設定だと起動ごとの一時鍵                                                                                                                                                                                                                                                                                         |
| `SETTLEMENT_GRACE_SECONDS`                                     | パス失効後、店が精算できる猶予（秒）。既定 3600                                                                                                                                                                                                                                                                                                                      |

## 次に実装する一つ目の機能

未定。観測データ投入、AI 抽出と原文照合（Bedrock）、固定式の採点、Testnet の `OracleSet` 送信と読み戻しは実装済み。残りの項目（Lean、ZKP、発券、圏外受付、精算・返還、ダッシュボード）は [implementation-plan](docs/implementation-plan.md) を参照。

## 新規実装と再利用の区別

このリポジトリのコードはすべて大会期間中の新規実装。事前検証（spike）のソース、`.state`、`.env.local` は取り込んでいない。事前検証の結果は設計の参照情報としてのみ扱う。
