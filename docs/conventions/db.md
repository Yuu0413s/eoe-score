# DB 規約（eoe-score）

> 判断したものだけを書く。未定のまま残してよい。
> 設計の中身は `docs/design/db-eoe-score.md`。

## テーブル名

複数形にする（`users`・`plans`・`activities`）。better-auth の表も、設定で複数形にそろえる。

選んだ理由: 予約語を避けるため（単数形の `user` は PostgreSQL の予約語で、SQL を手で書くときに引用符が要る）（2026-12-08）

---

## 列名

DB は `snake_case`（`planned_minutes`）、TypeScript は `camelCase`（`plannedMinutes`）。Drizzle の `casing: "snake_case"` の設定で変換し、列名を2回書かない。

選んだ理由: 慣れているから（2026-12-08）

---

## 主キー

`uuid` にする。

選んだ理由: 分けやすい（2026-12-08）

---

## 決まった値の集合

PostgreSQL の `enum` にする（例: カテゴリの7つ）。

選んだ理由: おすすめされたから（2026-12-08）
