import { Hono } from "hono";

// Web と同じドメインで /api/* だけをこの Worker に振り分けるので、ルートは /api から始める
const app = new Hono().basePath("/api");

app.get("/health", (c) => c.json({ status: "ok" }));

export default app;
