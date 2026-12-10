// Neon につながるかを確かめる。どの DB につないだかが分かるように、ホスト名を出す
// （パスワードを含む接続文字列そのものは出さない）
import { neon } from "@neondatabase/serverless";

// アプリは DATABASE_URL、マイグレーションは DATABASE_URL_UNPOOLED を使う。
// 片方だけ別のブランチを指していると、気づかないまま別の DB を変えてしまうので、両方を確かめる
async function checkConnection(name: string): Promise<string> {
  const databaseUrl = process.env[name];
  if (!databaseUrl) {
    throw new Error(`${name} が設定されていません。リポジトリのルートの .env を確認してください。`);
  }

  const host = new URL(databaseUrl).host;
  const sql = neon(databaseUrl);
  const rows = await sql`select current_database() as database_name, version() as version`;
  const row = rows[0];
  if (!row) {
    throw new Error(`${name} で接続はできましたが、結果が返りませんでした。`);
  }

  console.log(`${name}: 接続できました host=${host} database=${row.database_name}`);
  console.log(`  ${row.version}`);
  return host;
}

try {
  const pooledHost = await checkConnection("DATABASE_URL");
  const unpooledHost = await checkConnection("DATABASE_URL_UNPOOLED");

  // Neon の pooler のホスト名は、同じ接続先の名前に -pooler を足したもの
  if (unpooledHost.includes("-pooler.")) {
    throw new Error("DATABASE_URL_UNPOOLED が pooler のホストを指しています。");
  }
  if (pooledHost.replace("-pooler.", ".") !== unpooledHost) {
    throw new Error("DATABASE_URL と DATABASE_URL_UNPOOLED が別の接続先を指しています。");
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
