import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";

// Workers では環境変数を process.env ではなく、リクエストごとの env から受け取る。
// そのため接続文字列を引数でもらい、呼び出す側で DB の接続を作る
export function createDb(databaseUrl: string) {
  return drizzle({
    client: neon(databaseUrl),
    schema,
    // drizzle.config.ts と同じ変換にそろえる（そろえないと、列名がずれる）
    casing: "snake_case",
  });
}

export type Db = ReturnType<typeof createDb>;
