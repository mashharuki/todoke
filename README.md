![Todoke: aid that works even when the network doesn't](docs/assets/cover.png)

> **English summary** — The Japanese README follows below. The live demo has an EN / 日本語 switch.

**Todoke** turns disaster-relief money into _ration tickets_ that keep working when the network is down. After an earthquake, a household shows a pre-issued pass at a participating shop; the shop checks its signature **offline**, and is paid in RLUSD later, when connectivity returns. Donors (a prefecture and an NGO) can follow each of their units from funding to payout or refund on the XRPL ledger.

- **Live demo:** https://todoke-gold.vercel.app/ (installable as a PWA; the register opens offline)
- **Which XRPL primitive does what a database cannot?** Token Escrow (RLUSD) with `FinishAfter` / `CancelAfter`: the _ledger itself_ enforces when a shop may be paid and returns unused funds to the donor after expiry — even if the operator's servers are gone.
- **The four layers:** (1) _eligibility_ — damage scored from a public report by AI, every number checked against the quoted source and recorded in an XRPL Oracle; household eligibility proven on the device with a Noir ZK proof (synthetic IDs only); (2) _payout_ — one RLUSD Escrow per unit; (3) _layered donors_ — prefecture and NGO funded separately and traced separately; (4) _expiry and return_ — a Keeper returns unused units to their donors. Verified end to end on XRPL Testnet.
- **Three screens, one per role:** Operator (confirm the observation, follow the ledger) · Household (get a pass) · Shop (offline register).
- **Limits, honestly:** the observation replays a fixed public report (no satellite data); identities are synthetic; shops self-report receipts. See [docs/threat-model.md](docs/threat-model.md).
- **Built with AI tools** (Claude Code); design docs and rules are in `docs/` and `.claude/`. All code was written during the hackathon.

---

# Todoke（トドケ）

**圏外でも、まず水を買える。店の代金は、つながる場所から払う。**

地震で通信が途切れても、事前発行の支援パスを協力店で使え、復旧後に店へ RLUSD を精算できる仕組み。県と支援団体は、同じ世帯に届いた各自の支援と、未使用分の返還を、取引ハッシュから確認できる。

[XRPL Hackathon at Blockchain Kaigi 2026](https://luma.com/l55q8bdw) の提出用リポジトリ（トラック 1: 都市の地震。題材は能登半島地震）。XRPL は **Testnet のみ**、本人確認は**合成データのみ**を使う。

- **ライブデモ**: https://todoke-gold.vercel.app/
- **API**: `https://rdorx9kj51.execute-api.ap-northeast-1.amazonaws.com`（`/health`、`/api/demo/dashboard`）

## どの XRPL の機能が、従来の決済にできないことをしているか

**Token Escrow（RLUSD）の `FinishAfter` と `CancelAfter` が、受け取りの開始と期限、期限後の返還を、台帳そのものが強制する。** 運営のサーバーが止まっても、期限を過ぎた未使用分は、`EscrowCancel` で寄付元の口座へ戻る（資金は運営の口座に入らない）。データベースだけの仕組みでは、「運営が資金を返さない」可能性が残る。

Oracle（`OracleSet`）には、被害のスコアを台帳に記録し、発券はその確定値だけを根拠にする。

## 大会の 4 つの層と、実装

| 層                     | Todoke での実現                                                                                                                                                                                                                         | 実環境での確認（2026-12-11）                                   |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| 1 受給資格             | 内閣府の報告を Bedrock（Nova 2 Lite）で AI 抽出し、**原文の引用と照合**して通ったものだけを採点 → XRPL Testnet の Oracle に記録して読み戻す。世帯の資格は、Noir の ZKP（ブラウザで証明生成）で示す。ナリファイアで 1 世帯 1 ゾーン 1 枚 | 通った                                                         |
| 2 プログラム可能な給付 | 支援パスの額面を、1 単位 = 1 RLUSD の Token Escrow にして、店のアドレスを宛先に拠出（`EscrowCreate`）。店のレジが署名済みパスを圏外で受け付け、復旧後に精算（`EscrowFinish`）。段階は basic（10 RLUSD）と upper（15 RLUSD）             | 通った                                                         |
| 3 層になった寄付元     | **県**が基本の給付（10 単位）を、**支援団体**が upper の上乗せ（5 単位）を拠出。同じ世帯のパスに対し、拠出元別に、配分・給付・失効・返還を追跡（ダッシュボード）                                                                        | 通った（条件の違いは薄い。下の「限界」を参照）                 |
| 4 期限切れと返還       | すべての Escrow に `CancelAfter`（パスの有効期限 + 猶予）。Keeper が毎分、期限切れの未使用分を `EscrowCancel` で寄付元へ返す                                                                                                            | **通った**（10 RLUSD のパス: 給付 1、返還 9。発行から約 7 分） |

## 流れ

1. **平時**: 世帯が、自分の端末で秘密から公開コミットメントを作り、登録簿に登録する（秘密は端末から出ない）。
2. **観測の確定**: 管理画面から観測データを投入。AI 抽出 → 原文照合 → 固定式の採点 → Oracle に記録 → 読み戻し。必須の観測が欠けるゾーンは、発券を保留する。
3. **発券**: 世帯が、ブラウザで資格の ZKP を生成して提示。サーバーが検証し、確定した Oracle・制度版・店・額面に結び付けた**署名付きパス**（Ed25519）を発行。同時に、県と支援団体の資金を Escrow に確保する。
4. **圏外の受け付け**: 店のレジは、ネットなしでパスの署名と有効期限を検証し、残高を減らして、受付記録を IndexedDB に残す。
5. **復旧後の精算**: 通信できるようになると、受付記録が自動で精算拠点へ送られる。サーバーがパスを検証し、利用分の `EscrowFinish` を送る。同じ受付の再送は、1 回の精算にまとまる。
6. **期限後の返還**: Keeper が、期限切れの未使用分を寄付元へ返す。

## 構成

| パス                   | 内容                                                                                                                                                                                                                                                      |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web`             | React 19 / TypeScript / Vite の PWA（Vercel）。世帯・レジ・ダッシュボードを 1 画面にまとめる                                                                                                                                                              |
| `apps/api`             | Hono。ローカルは Node、AWS では Lambda（API Gateway HTTP API）。状態はストアの抽象化で、メモリまたは DynamoDB                                                                                                                                             |
| `apps/cdk`             | AWS CDK。DynamoDB、API と worker の Lambda、HTTP API、EventBridge Scheduler、Secrets Manager                                                                                                                                                              |
| `circuits/eligibility` | Noir の回路（世帯資格の ZKP）                                                                                                                                                                                                                             |
| `lean/`                | Lean 4。制度ルールの証明と、TypeScript との共通テストベクトルの照合                                                                                                                                                                                       |
| `packages/shared`      | 共有の型・定数                                                                                                                                                                                                                                            |
| `packages/openapi`     | OpenAPI 仕様                                                                                                                                                                                                                                              |
| `docs/`                | [設計の概要](docs/overview.md) / [実装計画](docs/implementation-plan.md) / [**前提と脅威モデル**](docs/threat-model.md) / [デモの台本](docs/demo-script.md) / [ZKP の仕様](docs/zkp-spec.md) / [DynamoDB の状態保存の設計](docs/dynamodb-state-design.md) |

AWS 構成図: [PNG](docs/architecture/todoke-aws-architecture.png) / [draw.io](docs/architecture/todoke-aws-architecture.drawio)。図は計画時のもので、実際の構成は **API Gateway + Lambda（API / worker） + DynamoDB（Stream、TTL） + EventBridge Scheduler** である（図にある Aurora と Step Functions は使っていない。理由は [設計書](docs/dynamodb-state-design.md)）。

## 限界（正直に）

- 観測データは、内閣府の公開報告を**固定のデータとして再生**している。衛星・地理空間データやセンサーは使っていない。
- 本人確認は**合成**。世帯の登録は、運営のトークン、またはデモ用に上限を設けた自己登録で行う。
- 店は、受付を**自己申告**する（店の署名はない）。パスの署名と額面の上限で、被害は拠出額の範囲に収まる。詳細は [脅威モデル](docs/threat-model.md)。
- 層 3 の「条件の違う寄付元」は、県（基本）と支援団体（上乗せ）の**役割の違い**までで、地域・使える期間などの条件の違いは、まだ薄い。
- AI の抽出は、まれに原文と一致せず「保留」になる（誤った値を採用しない設計どおりの動き）。もう一度押すと通る。
- 資金の拠出が途中で失敗したパスは、Keeper が自動で再開する（上限 10 回）。それでも足りないときは、パスの有効期限後に、ロック済みの分が寄付元へ返る。

## 新規実装と再利用の区別

このリポジトリのコードは、すべて大会期間中の新規実装。事前検証（spike）のソース、`.state`、`.env.local` は取り込んでいない。事前検証の結果は、設計の参照情報としてのみ扱う。公開ライブラリ（xrpl.js、Hono、Noir / bb.js、AWS CDK など）は、依存として使う。

## AI ツールの利用

このプロジェクトは、AI ツール（Claude Code）を使って開発した。設計書、計画、実装の指示は、リポジトリに含めてある。

- 設計・計画: `docs/`（概要設計、実装計画、脅威モデル、DynamoDB の状態保存の設計）
- AI への指示とルール: `.claude/`（`rules/`、`skills/`、`hooks/`）、`.serena/memories/`
- アプリ内で AI を使う箇所: 報告の文章から断水戸数を抽出する処理（`apps/api/src/extraction/`）。**抽出結果は、原文の引用と照合して一致したものだけを採用する**（AI の出力を、そのまま信用しない）。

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

## デプロイ（AWS と Vercel）

```sh
# AWS（Lambda のバンドルを作ってから CDK でデプロイ。要 aws login）
pnpm --filter @todoke/cdk deploy:aws -c corsOrigins=https://<フロントの URL> [-c settlementGraceSeconds=300]
```

- 出力の `ApiUrl` を、Vercel の環境変数 `VITE_API_BASE_URL` に設定してフロントを再デプロイする。
- Secrets Manager の `ApiSecret` に、`XRPL_ORACLE_SEED` / `XRPL_PREFECTURE_SEED` / `XRPL_NGO_SEED` / `XRPL_SETTLER_SEED`（Testnet のシード）を入れ、`-c secretsRevision=<数字を上げる>` で再デプロイすると Lambda に反映される。
- `settlementGraceSeconds` は、パス失効から返還までの猶予（既定 3600 秒）。デモで返還を短時間で見せるときは 300 に下げる。
