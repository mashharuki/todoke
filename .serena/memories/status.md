# 進捗（最終更新 2026-12-09、セットアップ直後）

## 完了
- ワークスペース、Biome、Knip、jscpd、tsc、vitest、Vite ビルド、CDK synth（空スタック）がローカルで成功。
- README / docs/overview / docs/implementation-plan / 構成図の配置。
- Git: 未コミット（ユーザー依頼待ち）。

## 未着手（第1段階）
観測データ投入API → AI抽出(Bedrock)と原文照合 → 固定式採点 → OracleSet送信と読み戻し → 合成ID・ZKP → 発券QR → 店舗圏外受付 → RLUSD精算・返還 → ダッシュボード → 提出動画。
**次の一手**: 採点の純関数と固定データセット（珠洲95→97、輪島100、98点閾値、欠測で保留）を `apps/api` にテスト付きで実装。
第2段階: 同一受付IDの再送で二重精算しない（Testnet実演）。

## 未確認・要判断
- Lean・TS・Noir の完全同値性は未検証。事前検証コードの再利用可否は不明（取り込まない）。
- Bedrock モデル/リージョン、Aurora 費用、Lambda での ZKP 検証時間は未測定。
- `.claude/commands/kiro/` が作業中に削除されていた（原因不明、ユーザーに確認依頼済み）。
- `.claude/rules/ehtglobal.md` が別大会の内容。
- `.gitignore` 末尾に stray な `Claude outputs` 行。
