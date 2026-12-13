# newtab v2 — 個人用スタートページ

ブラウザの新しいタブ／起動ページとして使う、toyfer 個人用のダッシュボードです。
GitHub Pages で公開: https://toyfer.github.io/newtab/

- Vite + TypeScript でビルドし、GitHub Actions がビルド→GitHub Pages へデプロイします（Pages ソース = GitHub Actions）。
- 完全クライアントサイド。外部リクエストは天気（Open-Meteo、キー不要）のみ。
- 表示: 時計・日本語日付・挨拶（分単位更新）、bang 検索（`!g` / `!y` / `!gh` / `!w` / `!m` / `!z` / `!p` / `!a`、未知は Google）、グループ別リンク集、東松島の天気（失敗時は無表示、30分キャッシュ）。
- テーマは suite 共通キー `suite-theme`（light / dark / system）で他ツールと連動。
- データは localStorage（テーマ・表示設定・レイアウト）と IndexedDB（Dexie、DB 名 `newtab-v2`：ブックマーク／ウィジェット設定／コマンド設定／バックアップ）に保存。画面下部のデータ管理パネルから JSON export / import（検証→自動退避→replace/merge）/ 全消去ができます。

## 開発

```sh
npm ci
npm run dev     # 開発サーバー
npm run build   # tsc + vite build → dist/
```

設計: DESIGN.md（newtab-v2-design ジョブ）§3 / §5-P1。ターミナル入力・コマンド群は後続フェーズ（P2〜）で追加されます。
