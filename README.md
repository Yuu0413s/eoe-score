# eoe-score

ゼミ生の日々の作業について、計画（いつ・何分やるつもりか）と実績（実際にいつ・何分やったか）を、なるべく手入力なしで集める研究用のシステム。

- 設計: `docs/design/eoe-score.md`
- DB設計: `docs/design/db-eoe-score.md`

## はじめかた

```sh
bun install
cp .env.example .env   # 値は Neon の画面から写す
bun run db:check-connection
bun run dev:api        # 別のターミナルで
bun run dev:web
```

Web は http://localhost:5173 、API は http://localhost:8787/api/health で開ける。

## よく使うコマンド

```sh
bun run test
bun run typecheck
bun run lint
bun run format
```
