# 開発とデプロイ（コマンド、環境変数、自動チェック）

README の「動かし方」の詳細。

## 必要環境

- Node.js 24.20.0（`.nvmrc`。Lambda の `nodejs24.x` に合わせる）
- pnpm 10.33.0（`packageManager`）

## コマンド

```sh
pnpm install
pnpm dev:api        # http://localhost:8787/health
pnpm dev:web        # http://localhost:5173
pnpm --filter @todoke/api dev:local   # XRPL・AWS なしのローカル API（確定済みの観測 local-demo、ZKP 必須、世帯の自己登録 5 件）。http://localhost:5173/#/household?run=local-demo で、登録 → 証明 → 発券 → QR まで通せる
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

環境変数は `.env.example` を `.env` にコピーして設定する（`.env*` は git 管理外）。

API の主な環境変数（値は `.env` に書き、リポジトリには入れない）:

| 変数                                                                                              | 役割                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ADMIN_API_TOKEN`                                                                                 | 運営者の秘密値。**世帯を登録簿に追加する操作だけ**に必要（`Authorization: Bearer ...`。例: `curl -X POST -H "Authorization: Bearer $ADMIN_API_TOKEN" -H "Content-Type: application/json" -d '{"commitment":"0x…","zoneId":"NOTO-SUZU"}' $API/api/demo/registry`）。画面には入力しない。ローカルで未設定のときは、登録を誰でもできる（起動時に警告）。Lambda では必須 |
| `DEMO_SELF_REGISTRATION`                                                                          | デモ用。画面から世帯が自分で登録できる人数の上限（合成世帯）。既定 0（運営者だけが登録）                                                                                                                                                                                                                                                                             |
| `CORS_ORIGINS`                                                                                    | ブラウザからの呼び出しを許可するオリジン（カンマ区切り）。既定は `http://localhost:5173`                                                                                                                                                                                                                                                                             |
| `BEDROCK_MODEL_ID`                                                                                | 設定すると断水戸数を Bedrock の AI 抽出＋原文照合で求める（例: `jp.amazon.nova-2-lite-v1:0`、リージョンは `AWS_REGION`、既定 `ap-northeast-1`）                                                                                                                                                                                                                      |
| `XRPL_ORACLE_SEED`                                                                                | Oracle の送信元。未設定だと採点までで止まる                                                                                                                                                                                                                                                                                                                          |
| `XRPL_PREFECTURE_SEED` / `XRPL_NGO_SEED` / `XRPL_SETTLER_SEED`                                    | Escrow の拠出元（県・支援団体）と、精算・返還の手数料を払うウォレット。3つ揃うと発券の裏付けと精算が有効になる（`XRPL_SETTLER_SEED` 未設定時は `XRPL_SHOP_SEED`）                                                                                                                                                                                                    |
| `REQUIRE_ELIGIBILITY_PROOF`                                                                       | `1` で、発券に世帯資格の ZKP（[zkp-spec](zkp-spec.md)）を必須にする。登録簿はインメモリで、再起動すると空になる                                                                                                                                                                                                                                                      |
| `STATE_FILE`                                                                                      | 状態（Escrow の記録、精算済みの受付、登録簿、使用済みのナリファイア）を保存する JSON のパス。設定すると再起動で復元される。未設定ならインメモリ（再起動で消える）                                                                                                                                                                                                    |
| `KEEPER_INTERVAL_SECONDS`                                                                         | 期限切れの未使用分を自動で返還する間隔（秒）。既定 30、`0` で無効                                                                                                                                                                                                                                                                                                    |
| `TICKET_SIGNING_KEY`                                                                              | 支援パスの署名鍵（Ed25519、PKCS8 DER の base64）。未設定だと起動ごとの一時鍵                                                                                                                                                                                                                                                                                         |
| `APPLE_PASS_TYPE_ID` / `APPLE_TEAM_ID` / `APPLE_PASS_CERT` / `APPLE_PASS_KEY` / `APPLE_WWDR_CERT` | Apple Wallet の `.pkpass` の署名設定（[apple-wallet](apple-wallet.md)）。5 つ揃うと有効。証明書と鍵は PEM（または PEM の base64）。任意で `APPLE_PASS_KEY_PASSPHRASE`、`APPLE_PASS_ORGANIZATION`                                                                                                                                                                     |
| `SETTLEMENT_GRACE_SECONDS`                                                                        | パス失効後、店が精算できる猶予（秒）。既定 3600                                                                                                                                                                                                                                                                                                                      |

## デプロイ（AWS と Vercel）

```sh
# AWS（Lambda のバンドルを作ってから CDK でデプロイ。要 aws login）
pnpm --filter @todoke/cdk deploy:aws -c corsOrigins=https://<フロントの URL> [-c settlementGraceSeconds=300]
```

- 出力の `ApiUrl` を、Vercel の環境変数 `VITE_API_BASE_URL` に設定してフロントを再デプロイする。
- Secrets Manager の `ApiSecret` に、`XRPL_ORACLE_SEED` / `XRPL_PREFECTURE_SEED` / `XRPL_NGO_SEED` / `XRPL_SETTLER_SEED`（Testnet のシード）を入れ、`-c secretsRevision=<数字を上げる>` で再デプロイすると Lambda に反映される。
- `settlementGraceSeconds` は、パス失効から返還までの猶予（既定 3600 秒）。デモで返還を短時間で見せるときは 300 に下げる。
