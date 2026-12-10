import { defineConfig } from "drizzle-kit";

// drizzle-kit migrate は pooler 経由だと失敗することがあるので、
// pooler を通らない DATABASE_URL_UNPOOLED を優先する（旧 Tsumori #40 で確かめた）
const databaseUrl = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error(
    "DATABASE_URL_UNPOOLED または DATABASE_URL が設定されていません。リポジトリのルートの .env を確認してください。",
  );
}

export default defineConfig({
  schema: "./src/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  // TypeScript の camelCase の名前を、DB では snake_case の列名にする（docs/conventions/db.md）
  casing: "snake_case",
  dbCredentials: {
    url: databaseUrl,
  },
  strict: true,
  verbose: true,
});
