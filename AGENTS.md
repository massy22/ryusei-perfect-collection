# AGENTS.md — 流星のロックマン パーフェクトコレクションまとめサイト（`chipcom.org/ryusei-perfect-collection/`）

このリポジトリでコンテンツ作成・改修・PR作成を行う際の共通ガイドラインです。

## 1. コンテンツ制作・著作権ポリシー（厳守）
- **外部攻略サイトからの転載・コピー・スクレイピングは厳禁**。
- 新規ページや追記は、**カプコン公式情報・Webマニュアル・公式発表・CHIPCOM 傘下サイト（`ryusei` / `ryusei2` / `ryusei3`）の既存データ**のみを根拠に作成する。
- 未発表の仕様や未確認の挙動を推測で断定しない。

## 2. サイト構成・技術仕様
- **構成**: Hugo（`hugo-book` テーマ、`hugo.yaml`）＋ Cloudflare Workers Static Assets（`wrangler.jsonc`）
- **ブランドアクセント色**: `--sf-accent: #1d4ed8`（ロイヤル青）
- **テーブル絞り込み＆チェックリストUI**:
  - `static/js/table-tools.js` はフロントマターの `tableTools: "filter"` または `tableTools: "checklist"` で有効化される（例：`content/postgame-checklist.md`）。
- **構造化データ（JSON-LD）と `noindex`**:
  - `layouts/partials/seo-schema.html` で `WebSite` / `Article`（`about: VideoGame` 付き） / `BreadcrumbList` / `FAQPage` / `ItemList` を出力する。
  - `FAQPage` のフロントマター `faq:` は、必ず同一ページ本文の可視 Q&A と内容を一致させる（Google 構造化データガイドライン準拠）。

## 3. Hugo / Goldmark の注意点
- **フロントマターの `date` / `lastmod` に未来時刻を指定しない**（未来時刻のページは Hugo ビルドでサイレント除外される）。
- **記事間の相対リンク**は Hugo の出力URL構造に合わせて `./slug`（トップから）または `../slug/`（下層ページから）を使い、ビルド後の `public/` で404がないか確認する。

## 4. 変更後の必須検証
```bash
hugo --minify --cleanDestinationDir --enableGitInfo=false
```
- ビルド後の `public/` で全ページが生成され、リンク切れ・不正 JSON-LD が 0 件であることを確認する。

## 5. Git / PR 運用ルール
- **ブランチ名・コミット・PR タイトル／本文に「フェーズ1」「Phase」等の連番フェーズ表記を使わない**。
- 目的の異なる変更や未使用 CSS を1つの PR に混ぜない（用途ごとに PR を分ける）。
- `.DS_Store` や `.idea/` をコミットしない（`git add .` を使わず対象ファイルを明示してステージする）。
- マージはユーザー承認後に `--merge --delete-branch` で行う。

## 6. 本番運用・クローラー設定（Cloudflare / AdSense / Search Console）
- `chipcom.org` 全体のインフラ・広告・Search Console 設定と判断根拠は [chipcom-root/docs/operations.md](https://github.com/massy22/chipcom-root/blob/main/docs/operations.md) を正本とする。
- **最優先ガードレール**: Cloudflare の `bot_management.ai_training` は絶対に `"block"` にしない（Googlebot・全 `sitemap.xml`・`/ads.txt` が HTTP 403 になるため `"disallow"` を維持）。
