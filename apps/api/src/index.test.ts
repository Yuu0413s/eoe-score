import { describe, expect, test } from "bun:test";
import app from "./index";

// テストランナーが動くかを確かめるためのテスト
describe("GET /api/health", () => {
  test("200 と status: ok を返す", async () => {
    const response = await app.request("/api/health");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });

  test("/api を付けないパスは 404 を返す", async () => {
    const response = await app.request("/health");

    expect(response.status).toBe(404);
  });
});
