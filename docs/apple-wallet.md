# 支援パスを Apple Wallet に入れる

世帯の画面の「Apple ウォレットに追加」で、支援パスの QR 付きパス（`.pkpass`）を iPhone のウォレットに入れられる。QR の中身は画面の QR と同じ署名付きトークンなので、店のレジのカメラ（または貼り付け）でそのまま受け付けられる。

## 仕組み

1. 画面の「Apple ウォレットに追加」は、トークンを `POST /api/demo/passes/apple` に **HTML のフォーム送信**で渡す（`fetch` ではない）。ブラウザが応答を直接開くので、iPhone の Safari が「ウォレットに追加」を出す。
2. API は、トークンの署名と期限を確かめる（偽造・期限切れは断る）。通ったものだけを、事業者の証明書で署名した `.pkpass` にして返す。
3. パスのバーコードは QR（`PKBarcodeFormatQR`）で、メッセージはトークンそのもの。額面、ゾーン、区分、有効期限を表に、店のアドレス・パス ID・観測の ID を裏に出す。有効期限（`expirationDate`）を過ぎると、ウォレットが期限切れ表示にする。

`GET /api/demo/wallet` が `{ "apple": true | false }` を返す。署名設定がない環境では `false` で、画面にボタンは出ない（`POST` は 501 `wallet_not_configured`）。

## 準備（実機で開くために必要。コードには同梱しない）

署名には、Apple Developer Program（有料）で作る Pass Type ID の証明書が要る。

1. Apple Developer で Pass Type ID（例: `pass.xyz.example.todoke`）を作り、証明書を発行する。
2. 証明書（`.cer`）とその秘密鍵から、PEM を作る。Apple の WWDR（中間）証明書も PEM にする。
3. 環境変数に入れる（値は `.env` に書き、リポジトリには入れない）。

| 変数                        | 内容                                               |
| --------------------------- | -------------------------------------------------- |
| `APPLE_PASS_TYPE_ID`        | Pass Type ID                                       |
| `APPLE_TEAM_ID`             | Team ID（10 文字）                                 |
| `APPLE_PASS_CERT`           | Pass Type ID の証明書（PEM、または PEM の base64） |
| `APPLE_PASS_KEY`            | その秘密鍵（PEM、または PEM の base64）            |
| `APPLE_WWDR_CERT`           | Apple WWDR 中間証明書（PEM、または PEM の base64） |
| `APPLE_PASS_KEY_PASSPHRASE` | 鍵にパスフレーズがあれば                           |
| `APPLE_PASS_ORGANIZATION`   | 組織名（既定 `Todoke`）                            |

## 確認の範囲

- 自動テスト（`apps/api/test/wallet`）: 自己署名の証明書で `.pkpass` を作り、バーコード・識別子・署名の有無、偽造と期限切れの拒否、フォーム送信、未設定時の 501 を確かめる。
- **未確認**: 実機の iPhone で「ウォレットに追加」できること。自己署名の証明書では、iPhone は開かない。Apple の証明書での実機確認が要る。
- AWS（Lambda）では、いまの CDK は Apple の設定をまだ渡さない（Secrets Manager の項目と環境変数の追加が要る）。ローカルの API（`pnpm dev:api` / `dev:local`）では、上の環境変数で有効になる。

## 限界

- ウォレットのパスは、署名時点の内容の写し。店のレジで使っても、パス上の額面は更新されない（残高は店のレジが管理する。更新には、Apple のウェブサービスによるパスの更新が要る）。
- パスの QR は、画面の QR と同じ秘密のトークン。画面を人に見せないのと同じく、パスも他人に渡さない。
