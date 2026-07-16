# Stock Checker — 好きな商品の在庫と価格を見張って、変化があったら通知

<div align="center">

[![English](https://img.shields.io/badge/README-English-lightgrey?style=for-the-badge)](README.md)
[![日本語](https://img.shields.io/badge/README-日本語-2563eb?style=for-the-badge)](README.ja.md)

</div>

セルフホスト型の商品ウォッチャー。商品名と商品ページの URL を登録するだけで、自分で決めた
スケジュールで在庫状況と価格をチェックし、Web ダッシュボードに履歴をグラフ表示、在庫あり・
目標価格到達のタイミングで Discord に通知します。Cloudflare の無料枠だけで動作します。

> **ステータス:** 稼働中 — 2026-07-16 に Cloudflare Workers へデプロイ済み。
> **デモ:** https://stock-checker.minpyaythein.dev — ログインなしで自由に
> 閲覧できます（読み取り専用ゲストモード）。変更には管理者ログインが必要です。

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
- **買うための Discord 通知** — 🎉 再入荷時に通知、在庫が続く間は 1 日 1 回まで
  リマインド。手動の「今すぐチェック」は在庫があれば必ず通知。📉 価格が商品ごとに
  設定した*目標価格*以下になったら通知（目標未設定なら価格通知なし。値上がりは常に
  通知しません）。さらにページが読めなくなったときの一度きりの ⚠️ 警告。
- **チェックスケジュールも自分で** — 間隔（15 分〜24 時間）、稼働時間帯（JST）、曜日を
  ダッシュボードの設定ページから選べます。
- **保存前にテスト** — 商品追加フォームの「テストチェック」で、抽出器が何を取れたかを
  登録前にプレビュー。
- **閲覧専用ゲストモード** — ログインなしでダッシュボードを閲覧できます（商品・
  チャート・チェックスケジュール）。公開デモとしてそのまま共有可能。商品の追加・削除、
  チェックの実行、価格アラート、スケジュール変更などの**あらゆる変更**には管理
  ユーザー名とパスワードが必要です。
- **ライト/ダークテーマ & 日英 UI 切替** — ヘッダーのピル型トグルで切替。テーマは
  選択するまで OS 設定に追従し、どちらの選択も保存されます。ダッシュボード全体は
  Claude Design のモックから起こした「Clean SaaS」デザイン（ネイビーのアクセント、
  Instrument Sans + IBM Plex Mono）。商品名は入力されたまま表示 — ユーザーデータは
  翻訳しません。
- **ホスティング 0 円** — Cloudflare Workers 無料枠。最短 15 分間隔の定期チェックも
  無料枠内。無料枠のチェック回数を守るため、監視リストは最大 20 商品 — 追加するには
  どれかを削除してください。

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

**前提条件:** Node.js 22 以上（wrangler の最低要件）、npm。Cloudflare アカウントはデプロイ時のみ必要で、
ローカル実行だけならアカウントは不要です。

**クイックスタート（ローカル）:**

```bash
./local_setup.sh   # 依存関係のインストール、ローカル .dev.vars + D1 の準備、開発サーバー起動
```

このスクリプトは冪等（何度実行しても安全）です。API とダッシュボードを
http://localhost:8787 で、ローカルの SQLite データベースに対して起動します —
Cloudflare には一切触れません。`.dev.vars` の `ADMIN_PASSWORD` でログインして商品を追加できます。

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

本番では Worker シークレット（`wrangler secret put <NAME>`）、ローカルでは `.dev.vars`
に設定します。

| 変数 | 必須 | 備考 |
|---|---|---|
| `ADMIN_USERNAME` | はい | ログインユーザー名。`ADMIN_PASSWORD` と組み合わせて**すべての変更操作**を保護します（閲覧は公開 — ゲストモード）。サーバー専用。 |
| `ADMIN_PASSWORD` | はい | ログインパスワード。ユーザー名と合わせて**すべての変更操作**（追加・編集・削除・チェック実行・スケジュール）を保護します。サーバー専用。 |
| `DISCORD_WEBHOOK_STOCK` | いいえ | 在庫あり通知チャンネル 🎉 の Webhook。未設定なら在庫通知なし。サーバー専用。 |
| `DISCORD_WEBHOOK_PRICE` | いいえ | 目標価格通知チャンネル 📉 の Webhook。未設定なら価格通知なし。サーバー専用。 |
| `DISCORD_WEBHOOK_ERROR` | いいえ | チェック失敗通知チャンネル ⚠️ の Webhook。未設定ならエラー通知なし。サーバー専用。 |

> `.dev.vars` は git 管理外 — 実際のシークレットは絶対にコミットしない。

---

## 仕組み

商品は「名前 + URL」（+ 任意の目標価格）。設定したスケジュール（デフォルト: 30 分ごと・
終日・毎日）で cron がアクティブな商品のページを取得し、生の HTML に汎用抽出器
（JSON-LD → メタタグ → microdata → ヒューリスティック）をかけます。チェックのたびに
不変の**スナップショット**（価格・通貨・在庫・抽出方法）を追記し、このスナップショット
テーブルが信頼できる唯一の情報源です。最新の 1 件が現在の状態、全件が履歴、通知判定は
最新 2 件と目標価格から行います。`null` は常に「不明」を意味し、推測はしません。

---

## デプロイ

初回デプロイ（一度だけのセットアップ）:

1. `npx wrangler login`
2. 本番データベースを作成 — `npx wrangler d1 create stock-checker` — 出力された
   `database_id` を `wrangler.toml` に記入。
3. スキーマをリモートに適用: `npx wrangler d1 migrations apply stock-checker --remote`
4. 上の表のシークレットを設定: `npx wrangler secret put <NAME>`（それぞれ値の入力を
   求められます）。
5. `npm run deploy` — ダッシュボードのビルドと Worker（API + ダッシュボード + cron
   トリガー）の公開を一括で実行。

以降の更新は `npm run deploy` だけ — もしくは push するだけです。GitHub Actions の
ワークフロー（`.github/workflows/deploy.yml`）が `main` への push ごとにテスト →
未適用の D1 マイグレーション適用 → デプロイを実行します。リポジトリシークレット
2 つ（`CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID`）が必要で、手動デプロイも
引き続き使えます。この規模なら無料枠で完結します。

---

## 関連ドキュメント

- `ARCHITECTURE.md` — 設計と「なぜ」の解説（英語）。
- `DEVELOPMENT_LOG.md` — 構築の経緯を日付付きで記録（英語）。
- `docs/superpowers/specs/` — 承認済みの設計仕様。
