# Todoke core（入口。最終更新 2026-12-11）

XRPL Hackathon at Blockchain Kaigi 2026 の提出用リポジトリ（origin: mashharuki/todoke、編集可）。
コンセプト: 圏外でも事前発行の支援パスを協力店で使え、復旧後に店へ RLUSD を精算。県・支援団体は同じ合成世帯への支援を拠出元別に追跡。XRPL は Testnet のみ、ID は合成データのみ。
締切: 2026-12-11 23:59 JST 提出、12/12 に選抜10チームがピッチ。動画は3〜5分で4層（受給資格・RLUSD給付・複数ドナー・失効と返還）を実演。

## 読む順
- `mem:structure` … ディレクトリとパッケージ構成、技術スタック
- `mem:commands-and-rules` … コマンド、品質ツール、このリポジトリの禁止事項
- `mem:status` … 実装の進捗と次の作業
- 詳細設計は `README.md` / `docs/overview.md` / `docs/implementation-plan.md`、AWS構成図は `docs/architecture/`

## 注意
- `.claude/rules/ehtglobal.md` は、本大会（XRPL Hackathon at Blockchain Kaigi 2026）の公式ルール（Luma ページ https://luma.com/l55q8bdw、2026-12-11 取得）に書き直し済み。ファイル名は経緯で `ehtglobal.md` のまま（以前は別大会 ETHGlobal の内容だった）。
- 事前検証（spike）のソースは取り込まない（再利用条件が公式要項で不明）。
- 企画資料は Vault 側（12_hackathon_judge/cases/xrpl-blockchain-kaigi-2026/todoke）にあり読み取り専用。公開文書に個人PCの絶対パスを書かない。
