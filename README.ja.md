# Stock Checker — 好きな商品の在庫と価格を見張って、変化があったら通知

<div align="center">

[![English](https://img.shields.io/badge/README-English-lightgrey?style=for-the-badge)](README.md)
[![日本語](https://img.shields.io/badge/README-日本語-2563eb?style=for-the-badge)](README.ja.md)

</div>

セルフホスト型の商品ウォッチャー。商品名と商品ページの URL を登録するだけで、在庫状況と
価格を定期チェックし、Web ダッシュボードに履歴をグラフ表示、再入荷や価格変動があれば
Discord に通知します。Cloudflare の無料枠だけで動作します。

> **ステータス:** 開発中 — 2026-07-08 に設計承認、実装進行中。
> 以下の内容は想定される使い方で、機能の実装に合わせて更新していきます。

---

## なぜ作ったか

再入荷や値下がりを狙って商品ページを手動でリロードし続けるのに疲れたのがきっかけです。
サイトごとにスクレイパーを書かずに *どんなサイトでも* 見張れるウォッチャーを、ホスティング
費用 0 円で作りたかった。ポートフォリオ用の題材でもあります。

- **汎用 Web 抽出** — サイト個別のスクレイパーではなく、任意の HTML から構造化データ
  （JSON-LD、OpenGraph、microdata）を取り出す設計。
- **エッジでのサーバーレス cron** — Cloudflare Workers + D1 によるスケジュール実行。
  管理するサーバーはゼロ。
- **AI アップグレードを見据えた設計** — ヒューリスティックが失敗したときだけ LLM に
  フォールバックできるパイプライン構造。AI 費用は使った分だけ。

---

## 主な機能

- **任意の商品 URL を監視** — サイト別アダプタ不要。汎用抽出器が JSON-LD、メタタグ、
  microdata を読み、最後はヒューリスティック（日英の在庫キーワード）にフォールバック。
- **価格・在庫の履歴** — 毎回のチェックを保存し、商品ごとに価格チャートと在庫タイム
  ラインを表示。
- **Discord 通知** — 再入荷 🎉、値下がり 📉、値上がり 📈、ページが読めなくなったときの
  一度きりの警告。
- **保存前にテスト** — 商品追加フォームの「テストチェック」で、抽出器が何を取れたかを
  登録前にプレビュー。
- **デフォルトで非公開** — ダッシュボード全体がログインの内側にあり、管理ユーザー名と
  パスワードを知っている人だけが監視中の商品の閲覧・追加・チェックを行えます。
- **ライト/ダークテーマ & 日英 UI 切替** — ヘッダーのピル型トグルで切替
  （minpyaythein.dev と同じデザイン）。テーマは選択するまで OS 設定に追従し、
  どちらの選択も保存されます。商品名は入力されたまま表示 — ユーザーデータは翻訳しません。
- **ホスティング 0 円** — Cloudflare Workers 無料枠。30 分間隔の cron も無料枠内。

---

## 技術スタック

| 分野 | 採用技術 |
|---|---|
| ランタイム / ホスティング | [Cloudflare Workers](https://workers.cloudflare.com/)（無料枠）+ Cron Triggers |
| Web フレームワーク | [Hono](https://hono.dev/) |
| 言語 | TypeScript |
| データベース | [Cloudflare D1](https://developers.cloudflare.com/d1/)（SQLite） |
| フロントエンド | React + [Vite](https://vitejs.dev/)（Worker の静的アセットとして配信） |
| 通知 | Discord Webhook |
| テスト | Vitest + Cloudflare Workers テストプール |

---

## セットアップ

**前提条件:** Node.js 20 以上、npm。Cloudflare アカウントはデプロイ時のみ必要で、
ローカル実行だけならアカウントは不要です。

**クイックスタート（ローカル）:**

```bash
./local_setup.sh   # 依存関係のインストール、ローカル .env + D1 の準備、開発サーバー起動
```

このスクリプトは冪等（何度実行しても安全）です。API とダッシュボードを
http://localhost:8787 で、ローカルの SQLite データベースに対して起動します —
Cloudflare には一切触れません。`.env` の `ADMIN_PASSWORD` でログインして商品を追加できます。

**手動コマンド:**

```bash
npm install
npm run dev       # wrangler によるローカル開発サーバー (http://localhost:8787)
npm test          # テスト実行
npm run deploy    # Cloudflare Workers へデプロイ
```

手動で実行する場合は、先にローカル D1 のマイグレーションを適用し
（`wrangler d1 migrations apply stock-checker --local`）、シークレットを設定してください（下記参照）。

> **注意:** `wrangler dev` では cron は自動実行されません。商品ごとの「今すぐチェック」
> ボタンを使うか、スケジュールハンドラを手動でトリガーしてください:
> `curl "http://localhost:8787/__scheduled?cron=*/30+*+*+*+*"`。

### 環境変数

本番では Worker シークレット（`wrangler secret put <NAME>`）、ローカルでは `.env`
に設定します。

| 変数 | 必須 | 備考 |
|---|---|---|
| `ADMIN_USERNAME` | はい | ログインユーザー名。`ADMIN_PASSWORD` と組み合わせて**アプリ全体**を保護します。サーバー専用。 |
| `ADMIN_PASSWORD` | はい | ログインパスワード。ユーザー名と合わせて**アプリ全体**（商品の閲覧・追加・チェック）を保護します。サーバー専用。 |
| `DISCORD_WEBHOOK_URL` | はい | 在庫・価格アラートを受け取る Webhook。サーバー専用。 |

> `.env` は git 管理外 — 実際のシークレットは絶対にコミットしない。

---

## 仕組み

商品は「名前 + URL」だけ。30 分ごとの cron がアクティブな商品のページを取得し、生の
HTML に汎用抽出器（JSON-LD → メタタグ → microdata → ヒューリスティック）をかけます。
チェックのたびに不変の**スナップショット**（価格・通貨・在庫・抽出方法）を追記し、この
スナップショットテーブルが信頼できる唯一の情報源です。最新の 1 件が現在の状態、全件が
履歴、最新 2 件の比較が通知判定。`null` は常に「不明」を意味し、推測はしません。

---

## デプロイ

`npm run deploy` で Worker（API + ダッシュボード + cron）を Cloudflare に公開します。
D1 バインディングと cron スケジュールは `wrangler.toml`、シークレットは
`wrangler secret put` で設定。この規模なら無料枠で完結します。

---

## 関連ドキュメント

- `ARCHITECTURE.md` — 設計と「なぜ」の解説（英語）。
- `DEVELOPMENT_LOG.md` — 構築の経緯を日付付きで記録（英語）。
- `docs/superpowers/specs/` — 承認済みの設計仕様。
