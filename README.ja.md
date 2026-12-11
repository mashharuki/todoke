![Todoke: 圏外でも使える支援](docs/assets/cover.png)

# Todoke（トドケ）

**圏外でも、まず水を買える。店の代金は、つながる場所から払う。**

[English](README.md) | 日本語

Todoke は、災害支援金を、圏外でも使える「配給券」にします。地震のあと、世帯は事前に発行された支援パスを店で見せ、店はネットワークなしで受け付け、つながったときに XRPL 上で RLUSD の支払いを受けます。使われなかった資金は、自動で寄付元へ戻ります。

## ライブデモ

https://todoke-gold.vercel.app/

## デモ動画

YouTube: 準備中

<!-- 動画を公開したら、上の 1 行を次に置き換える: [YouTube で見る](https://www.youtube.com/watch?v=VIDEO_ID) -->

## 処理の流れ

![Todoke の処理の流れ: 通信が途切れる、運営が被害を確定する、寄付元が RLUSD を Escrow にロックする、世帯が資格を証明する、店が圏外で受け付ける、店に支払われる、未使用分が戻る](docs/assets/flow-ja.gif)

## システム構成図

![システム構成図](docs/architecture/todoke-aws-architecture.ja.png)

ソース: [draw.io](docs/architecture/todoke-aws-architecture.drawio)

## 動かし方

Node.js 24 と pnpm 10 が必要です（`.nvmrc` と `packageManager` を参照）。

```sh
pnpm install
cp .env.example .env   # 必要な分だけ埋める。XRPL のシードがなくても起動する
pnpm dev:api           # http://localhost:8787
pnpm dev:web           # http://localhost:5173
pnpm check             # lint、未使用コード、重複、型、テスト、ビルド
```

http://localhost:5173/ を開き、運営・世帯・店舗の 3 つの画面を順に進めます。XRPL の機能には、`.env` に Testnet のウォレットのシードが要ります。コマンド、環境変数、デプロイ（AWS CDK）の詳細は [docs/development.md](docs/development.md) を参照してください。

## 技術スタック

| 領域           | 技術                                                                                                                        |
| -------------- | --------------------------------------------------------------------------------------------------------------------------- |
| フロントエンド | React 19、TypeScript、Vite 8、PWA（Service Worker、IndexedDB）、自作の多言語対応（日本語 / 英語）。Vercel で配信            |
| API            | AWS Lambda 上の Hono 5（API Gateway の HTTP API）、zod 4                                                                    |
| 状態とジョブ   | Amazon DynamoDB（条件付き書き込み、Streams、TTL）、Amazon EventBridge Scheduler                                             |
| AI             | Amazon Bedrock（Nova 2 Lite）で公開の報告から数字を抽出。数字は、原文の引用と照合する                                       |
| 台帳           | XRPL Testnet と xrpl.js 5.4: Oracle（`OracleSet`）、Token Escrow（`EscrowCreate` / `EscrowFinish` / `EscrowCancel`）、RLUSD |
| ゼロ知識証明   | Noir 1.0 と Barretenberg（bb.js 6）。ブラウザで証明を作り、Lambda で検証                                                    |
| 形式手法       | Lean 4（制度のルールと、共通のテストベクトル）                                                                              |
| インフラ       | AWS CDK 2（TypeScript）、esbuild                                                                                            |
| 開発ツール     | pnpm workspaces、Biome、knip、jscpd、Vitest、lefthook                                                                       |
