# eoe-score DB設計

- 作成日: 2026-12-08
- 元になった設計メモ: `docs/design/eoe-score.md`（§6 データ構造）
- 規約: `docs/conventions/db.md`
- DB: Neon PostgreSQL + Drizzle ORM。ログインは better-auth（Google）

## 1. 全体の形

```
users（参加者。better-auth の表に参加者ID・役割・同意した日時を足す）
├── 1対1  ── notification_settings（通知の時刻）
├── 1対多 ── pairing_codes（連携コード）
├── 1対多 ── devices（Mac の連携。取り消していないのは1人1件まで）
│             └── 1対多 ── activities（Mac の記録）
├── 1対多 ── daily_reviews（夜の確認。1人・1日に1件）
└── 1対多 ── plans（計画）
              ├── 1対1  ── results（実績）
              │             └── 1対多 ── result_segments（作業した区間）
              └── 1対多 ── candidates（候補）
```

better-auth の `sessions`・`accounts`・`verifications` も `users` につながる（better-auth が決める形なので、ここでは扱わない）。

```mermaid
erDiagram
    users ||--o| notification_settings : "設定"
    users ||--o{ pairing_codes : "発行"
    users ||--o{ devices : "連携"
    devices ||--o{ activities : "記録"
    pairing_codes }o--o| devices : "このコードで作った連携"
    users ||--o{ daily_reviews : "夜の確認"
    users ||--o{ plans : "計画"
    plans ||--o| results : "実績"
    results ||--o{ result_segments : "区間"
    plans ||--o{ candidates : "候補"

    users {
        uuid id PK
        text participant_code UK
        user_role role
        timestamptz consented_at
    }
    notification_settings {
        uuid user_id PK, FK
        time morning_notification_time
        time evening_notification_time
    }
    pairing_codes {
        uuid id PK
        uuid user_id FK
        text code
        timestamptz expires_at
        timestamptz used_at
        uuid device_id FK
    }
    devices {
        uuid id PK
        uuid user_id FK
        text key_hash UK
        timestamptz revoked_at
    }
    activities {
        uuid id PK
        uuid device_id FK
        timestamptz started_at
        timestamptz ended_at
        text app_name
        text app_bundle_id
        text window_title
        boolean is_idle
        boolean is_paused
    }
    daily_reviews {
        uuid id PK
        uuid user_id FK
        date review_date
        timestamptz completed_at
    }
    plans {
        uuid id PK
        uuid user_id FK
        date plan_date
        text task_name
        task_category category
        timestamptz planned_start_at
        integer planned_minutes
        task_category original_category
        timestamptz original_planned_start_at
        integer original_planned_minutes
        timestamptz deleted_at
    }
    results {
        uuid id PK
        uuid plan_id FK, UK
        boolean is_skipped
        timestamptz first_confirmed_at
        timestamptz confirmed_at
        smallint ease_rating
        text focus_reason
    }
    result_segments {
        uuid id PK
        uuid result_id FK
        timestamptz started_at
        timestamptz ended_at
        segment_source source
    }
    candidates {
        uuid id PK
        uuid plan_id FK
        timestamptz started_at
        timestamptz ended_at
    }
```

## 2. enum（決まった値の集合）

| 名前             | 値                                                                                                              | 使う列                                      |
| ---------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| `task_category`  | `development`・`meetings`・`research`・`review`・`documentation`・`reading`・`other`                            | `plans.category`・`plans.original_category` |
| `user_role`      | `participant`・`researcher`                                                                                     | `users.role`                                |
| `segment_source` | `candidate`（候補をそのまま確定）・`candidate_edited`（候補の時刻やタスクを直して確定）・`manual`（手で足した） | `result_segments.source`                    |

## 3. 表ごとの列

共通:

- 日時は `timestamptz`（タイムゾーン付きの日時）。Workers は世界標準時で動くので、9時間ずれる事故を防ぐため
- 文字列は `text`。PostgreSQL では `varchar(255)` と速さが変わらず、長さを制限したくなったら制約で足せるため
- 「任意の入力」は NULL を「入力しなかった」の意味にする。空の文字列は入れない

### users（better-auth の表に足す列）

| 列                 | 型            | NULL | 既定値                          | 制約・中身                    |
| ------------------ | ------------- | ---- | ------------------------------- | ----------------------------- |
| `participant_code` | `text`        | 不可 | シーケンスから `P001`・`P002` … | 重複なし。参加者ID            |
| `role`             | `user_role`   | 不可 | `participant`                   | 役割                          |
| `consented_at`     | `timestamptz` | 可   |                                 | 同意した日時。NULL なら未同意 |

- better-auth の `additionalFields` で足す
- 参加者IDは PostgreSQL のシーケンス（重ならない番号を順に出す仕組み）で作る。2人が同時に登録しても同じ番号にならないようにするため
- 名前・メールアドレスと参加者IDが同じ行に並ぶ。CSV を作る処理は「出す列を名前で決めて、それ以外は出さない」書き方にする

### notification_settings（通知の時刻。users と1対1）

| 列                          | 型                  | NULL | 既定値   | 制約・中身                |
| --------------------------- | ------------------- | ---- | -------- | ------------------------- |
| `user_id`                   | `users.id` と同じ型 | 不可 |          | 主キー。外部キー（users） |
| `morning_notification_time` | `time`              | 不可 | `09:00`  | 朝の通知の時刻            |
| `evening_notification_time` | `time`              | 不可 | `22:00`  | 夜の通知の時刻            |
| `updated_at`                | `timestamptz`       | 不可 | 今の時刻 |                           |

### pairing_codes（連携コード）

| 列           | 型                  | NULL | 既定値   | 制約・中身                                    |
| ------------ | ------------------- | ---- | -------- | --------------------------------------------- |
| `id`         | `uuid`              | 不可 | 自動     | 主キー                                        |
| `user_id`    | `users.id` と同じ型 | 不可 |          | 外部キー（users）。誰が発行したか             |
| `code`       | `text`              | 不可 |          | 6桁のコード                                   |
| `expires_at` | `timestamptz`       | 不可 |          | 有効期限（発行から10分。仮の値）              |
| `used_at`    | `timestamptz`       | 可   |          | 使った日時。NULL なら未使用                   |
| `device_id`  | `uuid`              | 可   |          | 外部キー（devices）。このコードで作られた連携 |
| `created_at` | `timestamptz`       | 不可 | 今の時刻 |                                               |

- 使ったコード・期限切れのコードも行を残す
- 「有効なコードどうしで重ならない」は、有効期限が時刻しだいなので DB の制約では書けない。発行するときにアプリで確かめる

### devices（Mac の連携）

| 列           | 型                  | NULL | 既定値   | 制約・中身                     |
| ------------ | ------------------- | ---- | -------- | ------------------------------ |
| `id`         | `uuid`              | 不可 | 自動     | 主キー                         |
| `user_id`    | `users.id` と同じ型 | 不可 |          | 外部キー（users）。誰の Mac か |
| `key_hash`   | `text`              | 不可 |          | 記録用の鍵のハッシュ。重複なし |
| `revoked_at` | `timestamptz`       | 可   |          | 取り消した日時。NULL なら有効  |
| `created_at` | `timestamptz`       | 不可 | 今の時刻 | 連携した日時                   |

- 「取り消していない連携は1人1件まで」: `user_id` に、`revoked_at IS NULL` の行だけを対象にした重複禁止の制約を付ける
- 鍵はハッシュ（元に戻せない形に変換した値）で持つ。DB の中身が漏れても、鍵として使えないようにするため

### activities（Mac の記録）

| 列              | 型            | NULL | 既定値   | 制約・中身                                                                                 |
| --------------- | ------------- | ---- | -------- | ------------------------------------------------------------------------------------------ |
| `id`            | `uuid`        | 不可 | 自動     | 主キー                                                                                     |
| `device_id`     | `uuid`        | 不可 |          | 外部キー（devices）。どの連携から届いたか                                                  |
| `started_at`    | `timestamptz` | 不可 |          |                                                                                            |
| `ended_at`      | `timestamptz` | 不可 |          |                                                                                            |
| `app_name`      | `text`        | 不可 |          | 前面のアプリの名前                                                                         |
| `app_bundle_id` | `text`        | 可   |          | アプリの識別子（例: `com.apple.Safari`）。名前は言語の設定で変わるので、突き合わせ用に持つ |
| `window_title`  | `text`        | 可   |          | ウィンドウ名。許可がない人と、消したあとは NULL                                            |
| `is_idle`       | `boolean`     | 不可 |          | 操作していない時間か                                                                       |
| `is_paused`     | `boolean`     | 不可 |          | 記録を一時停止していた時間か                                                               |
| `received_at`   | `timestamptz` | 不可 | 今の時刻 | サーバーに届いた日時                                                                       |

- `(device_id, started_at)` に重複禁止の制約。送り直しで同じ記録が2回届いたら、2回目は無視する（`ON CONFLICT DO NOTHING`）

### daily_reviews（夜の確認）

| 列             | 型                  | NULL | 既定値   | 制約・中身                         |
| -------------- | ------------------- | ---- | -------- | ---------------------------------- |
| `id`           | `uuid`              | 不可 | 自動     | 主キー                             |
| `user_id`      | `users.id` と同じ型 | 不可 |          | 外部キー（users）                  |
| `review_date`  | `date`              | 不可 |          | どの日の確認か                     |
| `completed_at` | `timestamptz`       | 不可 |          | 済ませた日時。やり直したら更新する |
| `created_at`   | `timestamptz`       | 不可 | 今の時刻 |                                    |

- `(user_id, review_date)` に重複禁止の制約（1人・1日に1件）

### plans（計画）

| 列                          | 型                  | NULL | 既定値   | 制約・中身                                    |
| --------------------------- | ------------------- | ---- | -------- | --------------------------------------------- |
| `id`                        | `uuid`              | 不可 | 自動     | 主キー                                        |
| `user_id`                   | `users.id` と同じ型 | 不可 |          | 外部キー（users）                             |
| `plan_date`                 | `date`              | 不可 |          | どの日の計画か（日本時間の0時区切り）         |
| `task_name`                 | `text`              | 不可 |          |                                               |
| `category`                  | `task_category`     | 不可 |          |                                               |
| `planned_start_at`          | `timestamptz`       | 不可 |          | 予定開始時刻                                  |
| `planned_minutes`           | `integer`           | 不可 |          | 予定時間（分）。1以上                         |
| `original_category`         | `task_category`     | 不可 |          | 作った時点のカテゴリ。あとから変えない        |
| `original_planned_start_at` | `timestamptz`       | 不可 |          | 作った時点の予定開始時刻。あとから変えない    |
| `original_planned_minutes`  | `integer`           | 不可 |          | 作った時点の予定時間。1以上。あとから変えない |
| `deleted_at`                | `timestamptz`       | 可   |          | 消した日時（論理削除）。NULL なら有効         |
| `created_at`                | `timestamptz`       | 不可 | 今の時刻 | 計画を入力した日時                            |
| `updated_at`                | `timestamptz`       | 不可 | 今の時刻 | 最後に直した日時                              |

- 論理削除: 画面から消しても行は残す。計画を読むすべての処理に `deleted_at IS NULL` の条件が要る

### results（実績。plans と1対1）

| 列                   | 型            | NULL | 既定値   | 制約・中身                           |
| -------------------- | ------------- | ---- | -------- | ------------------------------------ |
| `id`                 | `uuid`        | 不可 | 自動     | 主キー                               |
| `plan_id`            | `uuid`        | 不可 |          | 外部キー（plans）。重複なし          |
| `is_skipped`         | `boolean`     | 不可 | `false`  | 未実施か                             |
| `first_confirmed_at` | `timestamptz` | 不可 |          | 最初に確定した日時。あとから変えない |
| `confirmed_at`       | `timestamptz` | 不可 |          | 最後に確定した日時                   |
| `ease_rating`        | `smallint`    | 可   |          | ☆1〜5（やりやすさ）。1〜5 だけを許す |
| `focus_reason`       | `text`        | 可   |          | なぜ集中できた・できなかったか       |
| `created_at`         | `timestamptz` | 不可 | 今の時刻 |                                      |
| `updated_at`         | `timestamptz` | 不可 | 今の時刻 |                                      |

- 「未実施なのに区間がある」は表をまたぐので DB では止められない。アプリで止める

### result_segments（作業した区間）

| 列           | 型               | NULL | 既定値   | 制約・中身                                         |
| ------------ | ---------------- | ---- | -------- | -------------------------------------------------- |
| `id`         | `uuid`           | 不可 | 自動     | 主キー                                             |
| `result_id`  | `uuid`           | 不可 |          | 外部キー（results）                                |
| `started_at` | `timestamptz`    | 不可 |          |                                                    |
| `ended_at`   | `timestamptz`    | 不可 |          | `started_at` より後                                |
| `source`     | `segment_source` | 不可 |          | 候補から確定したか、直して確定したか、手で足したか |
| `created_at` | `timestamptz`    | 不可 | 今の時刻 |                                                    |

- 同時にやった作業は、同じ時刻の区間を実績ごとに1行ずつ作る

### candidates（候補）

| 列           | 型            | NULL | 既定値   | 制約・中身        |
| ------------ | ------------- | ---- | -------- | ----------------- |
| `id`         | `uuid`        | 不可 | 自動     | 主キー            |
| `plan_id`    | `uuid`        | 不可 |          | 外部キー（plans） |
| `started_at` | `timestamptz` | 不可 |          |                   |
| `ended_at`   | `timestamptz` | 不可 |          |                   |
| `created_at` | `timestamptz` | 不可 | 今の時刻 | 作った日時        |

- Mac の記録とも、確定した区間とも直接つながない。対応は時刻の重なりで求める

## 4. 削除時の挙動

| 親を消したとき | 子                                                         | 挙動     | 理由                                                 |
| -------------- | ---------------------------------------------------------- | -------- | ---------------------------------------------------- |
| `users`        | `plans`・`devices`・`daily_reviews`                        | RESTRICT | 研究データなので、誤って消さない                     |
| `users`        | `notification_settings`・`pairing_codes`・better-auth の表 | CASCADE  | 研究データではない                                   |
| `plans`        | `results`・`candidates`                                    | CASCADE  | 撤回の手順で、計画を消せば下もまとめて消えるように   |
| `results`      | `result_segments`                                          | CASCADE  | 区間だけ残っても意味がない                           |
| `devices`      | `activities`                                               | CASCADE  | 撤回の手順で、連携を消せば記録もまとめて消えるように |
| `devices`      | `pairing_codes.device_id`                                  | SET NULL | （未確認。下の「確認が要る点」）                     |

- ふだんの画面からは行を消さない。計画は論理削除（`deleted_at`）、連携は取り消し（`revoked_at`）
- 行が本当に消えるのは、参加者が参加を撤回してデータの削除を求めたときだけ。研究者が `plans` → `devices` → `daily_reviews` → `users` の順に消す

## 5. インデックス

| 表                | インデックス                                       | 使う場面                                 |
| ----------------- | -------------------------------------------------- | ---------------------------------------- |
| `users`           | `participant_code`（重複禁止）                     | CSV と研究者の画面                       |
| `devices`         | `key_hash`（重複禁止）                             | Mac から届いたときの鍵の照合             |
| `devices`         | `user_id`（`revoked_at IS NULL` の行だけ重複禁止） | 有効な連携を探す                         |
| `pairing_codes`   | `code`                                             | 連携コードの照合                         |
| `activities`      | `(device_id, started_at)`（重複禁止）              | 途中経過と夜の確認で、時間帯の記録を読む |
| `daily_reviews`   | `(user_id, review_date)`（重複禁止）               | 確認を済ませたかどうか                   |
| `plans`           | `(user_id, plan_date)`                             | 今日の計画、途中経過と夜の確認           |
| `results`         | `plan_id`（重複禁止）                              | 計画から実績を読む                       |
| `result_segments` | `result_id`                                        | 実績から区間を読む                       |
| `candidates`      | `plan_id`                                          | 計画から候補を読む                       |

- `activities` は一番たくさん書かれる表（約50名から10分おき）なので、インデックスは重複禁止の1つだけにする

## 6. DB の外（アプリ）で守る決まり

| 決まり                                                                                                                                   | 守る場所                 |
| ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| 1日の区切りは日本時間の0時で固定（参加者ごとには変えない）                                                                               | API                      |
| 計画に結びついた作業は、時刻にかかわらず計画の日に入る。0時で切るのは、どの計画にも結びつかない作業だけ                                  | 候補づくり・夜の確認     |
| 「最初から日付をまたぐ予定」かどうかは、作った時点の値（`original_planned_start_at` と `original_planned_minutes`）で判断する            | 候補づくり・夜の確認     |
| ウィンドウ名は、夜の確認を済ませたときにその日の分を消す。確認しなかった日も、7日たったら消す（行は残し、`window_title` を NULL にする） | 夜の確認の API・定期実行 |
| 夜の確認を済ませた日は、候補を作り直さない（確定した時点の候補を残し、精度を測るため）                                                   | 候補づくり               |
| 計画を読む処理は、すべて `deleted_at IS NULL` で絞る                                                                                     | API                      |
| CSV は出す列を名前で決め、名前・メールアドレス・ウィンドウ名を出さない                                                                   | CSV の取り出し           |
| 未実施（`is_skipped`）の実績には区間を付けない                                                                                           | 夜の確認の API           |
| 有効な連携コードどうしが重ならないように発行する                                                                                         | 連携コードの API         |

## 7. Drizzle のスキーマの下書き

実装のときの叩き台。Drizzle と better-auth の書き方は版で変わることがあるので、環境構築のときに確かめる（不確か）。

```ts
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgEnum,
  pgSequence,
  pgTable,
  smallint,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// 列名は drizzle の設定 casing: "snake_case" で自動変換する
const timestamptz = () => timestamp({ withTimezone: true });

export const taskCategory = pgEnum("task_category", [
  "development",
  "meetings",
  "research",
  "review",
  "documentation",
  "reading",
  "other",
]);
export const userRole = pgEnum("user_role", ["participant", "researcher"]);
export const segmentSource = pgEnum("segment_source", ["candidate", "candidate_edited", "manual"]);

export const participantCodeSequence = pgSequence("participant_code_seq");

// better-auth の表。better-auth が要る列（name, email など）は CLI が作るものに合わせる
export const users = pgTable("users", {
  id: uuid().primaryKey().defaultRandom(),
  // …better-auth の列…
  participantCode: text()
    .notNull()
    .unique()
    .default(sql`'P' || lpad(nextval('participant_code_seq')::text, 3, '0')`),
  role: userRole().notNull().default("participant"),
  consentedAt: timestamptz(),
});

export const notificationSettings = pgTable("notification_settings", {
  userId: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  morningNotificationTime: time().notNull().default("09:00"),
  eveningNotificationTime: time().notNull().default("22:00"),
  updatedAt: timestamptz().notNull().defaultNow(),
});

export const devices = pgTable(
  "devices",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    keyHash: text().notNull().unique(),
    revokedAt: timestamptz(),
    createdAt: timestamptz().notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("devices_active_user_id_unique")
      .on(table.userId)
      .where(sql`${table.revokedAt} is null`),
  ],
);

export const pairingCodes = pgTable(
  "pairing_codes",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    code: text().notNull(),
    expiresAt: timestamptz().notNull(),
    usedAt: timestamptz(),
    deviceId: uuid().references(() => devices.id, { onDelete: "set null" }),
    createdAt: timestamptz().notNull().defaultNow(),
  },
  (table) => [index("pairing_codes_code_index").on(table.code)],
);

export const activities = pgTable(
  "activities",
  {
    id: uuid().primaryKey().defaultRandom(),
    deviceId: uuid()
      .notNull()
      .references(() => devices.id, { onDelete: "cascade" }),
    startedAt: timestamptz().notNull(),
    endedAt: timestamptz().notNull(),
    appName: text().notNull(),
    appBundleId: text(),
    windowTitle: text(),
    isIdle: boolean().notNull(),
    isPaused: boolean().notNull(),
    receivedAt: timestamptz().notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("activities_device_id_started_at_unique").on(table.deviceId, table.startedAt),
  ],
);

export const dailyReviews = pgTable(
  "daily_reviews",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    reviewDate: date().notNull(),
    completedAt: timestamptz().notNull(),
    createdAt: timestamptz().notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("daily_reviews_user_id_review_date_unique").on(table.userId, table.reviewDate),
  ],
);

export const plans = pgTable(
  "plans",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    planDate: date().notNull(),
    taskName: text().notNull(),
    category: taskCategory().notNull(),
    plannedStartAt: timestamptz().notNull(),
    plannedMinutes: integer().notNull(),
    originalCategory: taskCategory().notNull(),
    originalPlannedStartAt: timestamptz().notNull(),
    originalPlannedMinutes: integer().notNull(),
    deletedAt: timestamptz(),
    createdAt: timestamptz().notNull().defaultNow(),
    updatedAt: timestamptz().notNull().defaultNow(),
  },
  (table) => [
    index("plans_user_id_plan_date_index").on(table.userId, table.planDate),
    check("plans_planned_minutes_positive", sql`${table.plannedMinutes} >= 1`),
    check("plans_original_planned_minutes_positive", sql`${table.originalPlannedMinutes} >= 1`),
  ],
);

export const results = pgTable(
  "results",
  {
    id: uuid().primaryKey().defaultRandom(),
    planId: uuid()
      .notNull()
      .unique()
      .references(() => plans.id, { onDelete: "cascade" }),
    isSkipped: boolean().notNull().default(false),
    firstConfirmedAt: timestamptz().notNull(),
    confirmedAt: timestamptz().notNull(),
    easeRating: smallint(),
    focusReason: text(),
    createdAt: timestamptz().notNull().defaultNow(),
    updatedAt: timestamptz().notNull().defaultNow(),
  },
  (table) => [check("results_ease_rating_range", sql`${table.easeRating} between 1 and 5`)],
);

export const resultSegments = pgTable(
  "result_segments",
  {
    id: uuid().primaryKey().defaultRandom(),
    resultId: uuid()
      .notNull()
      .references(() => results.id, { onDelete: "cascade" }),
    startedAt: timestamptz().notNull(),
    endedAt: timestamptz().notNull(),
    source: segmentSource().notNull(),
    createdAt: timestamptz().notNull().defaultNow(),
  },
  (table) => [
    index("result_segments_result_id_index").on(table.resultId),
    check("result_segments_ended_after_started", sql`${table.endedAt} > ${table.startedAt}`),
  ],
);

export const candidates = pgTable(
  "candidates",
  {
    id: uuid().primaryKey().defaultRandom(),
    planId: uuid()
      .notNull()
      .references(() => plans.id, { onDelete: "cascade" }),
    startedAt: timestamptz().notNull(),
    endedAt: timestamptz().notNull(),
    createdAt: timestamptz().notNull().defaultNow(),
  },
  (table) => [index("candidates_plan_id_index").on(table.planId)],
);
```

## 8. 設計判断

| #   | 判断                                                                                                    | 選んだ理由（選んだ本人の言葉）                       |
| --- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| 1   | 参加者と Mac の連携は「1人1台」。連携の行は残し、取り消していないものだけ1人1件に制限する               | （未記入）                                           |
| 2   | 同時にやった作業は、同じ時刻の区間を実績ごとに作る（区間と実績は1対多）                                 | （未記入）                                           |
| 3   | 参加者の情報は better-auth の `users` に列を足す（別の表に分けない）                                    | （未記入）                                           |
| 4   | 候補は「計画 ＋ 開始・終了の時刻」だけを持ち、Mac の記録とは時刻で対応させる                            | （未記入）                                           |
| 5   | 夜の確認は1人・1日に1件。やり直したら済ませた日時を更新する                                             | （未記入）                                           |
| 6   | 通知の時刻は別の表（`notification_settings`）にする                                                     | （未記入）                                           |
| 7   | 連携コードは何度も発行でき、使ったもの・期限切れのものも行を残す                                        | （未記入）                                           |
| 8   | 候補と確定した区間は直接つながない。区間には確定のしかたを持たせ、精度は時刻の重なりで測る              | （未記入）                                           |
| 9   | テーブル名は複数形                                                                                      | 予約語を避けるため                                   |
| 10  | 列名は DB が `snake_case`、TypeScript が `camelCase`                                                    | 慣れているから                                       |
| 11  | 主キーは `uuid`                                                                                         | 分けやすい                                           |
| 12  | 1日の区切りは0時で固定。参加者ごとには変えない（途中で一度「参加者ごとに設定」を選んだが、見直した）    | 今回は式を割り出すためなので、なしでよい             |
| 13  | 最初から日付をまたぐ予定を立てていた場合は、当日として扱う。延びて0時を越えた作業も、計画の実績に含める | （未記入）                                           |
| 14  | 「最初から日付をまたぐ」は、作った時点の値で判断する                                                    | （未記入）                                           |
| 15  | カテゴリは PostgreSQL の `enum`                                                                         | おすすめされたから                                   |
| 16  | 旧 Tsumori のデータは移さない。旧 DB はそのまま残す                                                     | 計測方法自体が変わるので、移さなくていいかもしれない |
| 17  | 計画をあとから直しても、予定時間・予定開始時刻・カテゴリの、作った時点の値を残す                        | （未記入）                                           |
| 18  | 計画は論理削除（`deleted_at`）                                                                          | （未記入）                                           |
| 19  | 実績を確定し直しても、最初に確定した日時（`first_confirmed_at`）を残す                                  | （未記入）                                           |
| 20  | 区間の確定のしかたは3つ（そのまま・直して・手で足した）                                                 | （未記入）                                           |
| 21  | ウィンドウ名は、夜の確認をしなかった日も7日たったら消す                                                 | （未記入）                                           |
| 22  | 参加者を消すときは RESTRICT（研究データがあると消せない）                                               | （未記入）                                           |
| 23  | よく使う読み方のために、同じ情報を2か所に持たない（正規化のまま）                                       | （未記入）                                           |
| 24  | 参加者IDは登録順の連番（`P001` …）                                                                      | （未記入）                                           |
| 25  | 通知の時刻の初めの値は、朝9時・夜22時                                                                   | （未記入）                                           |
| 26  | 削除時の挙動は §4 の表のとおり                                                                          | （未記入）                                           |
| 27  | インデックスは §5 の表のとおり                                                                          | （未記入）                                           |

## 9. 確認が要る点

DB設計の会話で聞かずに置いたもの。実装の前に確かめる。

| 点                                                                                   | いまの案                                       | 理由                                                                                    |
| ------------------------------------------------------------------------------------ | ---------------------------------------------- | --------------------------------------------------------------------------------------- |
| 連携コードの有効期限                                                                 | 発行から10分                                   | Claude の仮の値                                                                         |
| 連携を消したときの `pairing_codes.device_id`                                         | SET NULL（コードの行は残し、つながりだけ外す） | 撤回の手順で連携を消すときに、コードの行が邪魔をしないようにするため                    |
| `activities` と `candidates` の「終わりは始まりより後」の制約                        | 付けていない                                   | `result_segments` にだけ付けると決めた。Mac が長さ0の記録を送るかどうかが分からないため |
| better-auth の表を複数形にする設定（`usePlural`）と、`users.id` を `uuid` にできるか | 複数形・`uuid` の前提で書いた                  | better-auth の設定でどこまで変えられるかは、環境構築のときに確かめる（不確か）          |
