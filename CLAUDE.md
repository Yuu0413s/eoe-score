# eoe-score

## 概要

論文の EoE score（実行しやすさ特徴量）の式を確かめるため、ゼミ生約50名の計画と実績を、なるべく手入力なしで集めるシステム。旧 Tsumori を作り直したもの。
設計は `docs/design/eoe-score.md`（全体）と `docs/design/db-eoe-score.md`（DB）が正。

## 技術スタック

- ランタイム: Bun 1.3.14（bun workspaces のモノレポ）
- Web: Vite / React / TypeScript / Tailwind CSS（PWA）→ Cloudflare Workers（静的ファイルの配信）
- API: Hono → Cloudflare Workers
- Mac アプリ: Swift（中身は未着手）
- DB: Neon PostgreSQL + Drizzle ORM
- ログイン: better-auth（Google）※未導入
- 通知メール: Resend ※未導入
- Lint / 整形: Biome
- テスト: `bun test`（バックエンドのみ。フロントエンドのテストは書かない）

## ディレクトリ構成

```
eoe-score/
├── apps/
│   ├── api/        Hono（/api/* を受け取る Worker）
│   ├── web/        Vite + React（/api 以外を受け取る Worker）
│   └── mac/        Mac のメニューバーアプリ（Swift。未着手）
├── packages/
│   ├── core/       DB や通信に触れない処理
│   └── db/         Drizzle のスキーマと接続
└── docs/
    ├── design/       設計メモ・DB設計
    └── conventions/  プロジェクト固有の規約
```

## コマンド

| コマンド                          | 用途                                                |
| --------------------------------- | --------------------------------------------------- |
| `bun run dev:api`                 | API の開発サーバー（wrangler dev、ポート 8787）     |
| `bun run dev:web`                 | Web の開発サーバー（Vite。/api は 8787 に中継）     |
| `bun run test`                    | テスト（apps/api と packages）                      |
| `bun run typecheck`               | 型チェック（全パッケージ）                          |
| `bun run lint`                    | Lint（Biome）                                       |
| `bun run format` / `format:check` | 整形 / 整形の確認（Biome）                          |
| `bun run build`                   | ビルド（Web は Vite、API は wrangler の dry-run）   |
| `bun run db:generate`             | スキーマからマイグレーションを作る                  |
| `bun run db:migrate`              | マイグレーションを DB に当てる                      |
| `bun run db:check-connection`     | Neon につながるか確かめる（つないだホスト名を出す） |

## このプロジェクト固有のルール

- ベースブランチは `main`（データ収集を始める前に、`develop` を分けるかを見直す）
- 秘密情報はリポジトリのルートの `.env` に書く（`.env.example` を写す）。手元からは Neon の `dev` ブランチにつなぐ
- Neon: プロジェクト `eoe-score`（`royal-meadow-94700970`、組織 Yuu0413`s personal Develop、シンガポール、PostgreSQL 18）。ブランチは `production`（既定）と `dev`。今のプランでは `production` を保護（誤って消さない設定）できないので、`production` につなぐ操作は特に気をつける
- `packages/db` のコマンドは、シェルの `DATABASE_URL` / `DATABASE_URL_UNPOOLED` を消してから `.env` を読む。シェルに残った値で別の DB を触る事故（旧 Tsumori で起きた）を防ぐため。新しく DB を触るコマンドを足すときも同じ書き方にそろえる
- Drizzle の列名の変換（`casing: "snake_case"`）は、`drizzle.config.ts` と `src/client.ts` の2か所にある。片方だけ変えない
- リリースは `v*` のタグを push すると、GitHub がリリースノートを作る。PR に付けたラベル（`enhancement` / `bug` / `chore`）で分類される
- 自動デプロイは未設定（ログインの Issue で足す）
- （ほかは未定。開発しながら追記する）
