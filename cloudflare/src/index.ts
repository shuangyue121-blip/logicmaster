import { Hono } from "hono";
import { getUserId, requireAuth, type Env } from "./auth";

type Variables = {
  userId: string;
};

const app = new Hono<{ Bindings: Env; Variables: Variables }>();

app.get("/health", (c) => c.json({ ok: true }));

app.use("/api/*", requireAuth);

app.get("/api/bootstrap", async (c) => {
  const userId = getUserId(c);
  const { results } = await c.env.DB.prepare(
    "SELECT id, title, initial_requirement, state_json, latest_report, created_at, updated_at FROM sessions WHERE user_id = ? ORDER BY updated_at DESC LIMIT 50",
  )
    .bind(userId)
    .all();
  return c.json({ sessions: results ?? [] });
});

app.post("/api/sessions", async (c) => {
  const userId = getUserId(c);
  const body = await c.req.json<{ initialRequirement?: string }>();
  const requirement = body.initialRequirement?.trim();
  if (!requirement) return c.json({ error: "initialRequirement is required" }, 400);

  const now = new Date().toISOString();
  const title = requirement.length > 24 ? `${requirement.slice(0, 24)}...` : requirement;
  const state = {
    currentStep: "origin",
    progress: 0,
    supportCount: 0,
    unknownStreak: 0,
    consensus: [],
    completedSteps: [],
    lastReport: "",
    title,
  };

  const insert = await c.env.DB.prepare(
    "INSERT INTO sessions (user_id, title, initial_requirement, state_json, latest_report, created_at, updated_at) VALUES (?, ?, ?, ?, '', ?, ?)",
  )
    .bind(userId, title, requirement, JSON.stringify(state), now, now)
    .run();

  const sessionId = Number(insert.meta.last_row_id);
  await c.env.DB.prepare(
    "INSERT INTO messages (session_id, user_id, role, kind, content, created_at) VALUES (?, ?, 'assistant', 'challenge', ?, ?)",
  )
    .bind(
      sessionId,
      userId,
      "我们先不聊方案，先聊问题本身。第一步是需求溯源：这个需求如果不做，用户真正完成不了什么任务？",
      now,
    )
    .run();

  return c.json({ id: sessionId, title, state }, 201);
});

app.get("/api/sessions/:id", async (c) => {
  const userId = getUserId(c);
  const sessionId = Number(c.req.param("id"));
  if (!Number.isInteger(sessionId)) return c.json({ error: "invalid session id" }, 400);

  const session = await c.env.DB.prepare(
    "SELECT id, title, initial_requirement, state_json, latest_report, created_at, updated_at FROM sessions WHERE id = ? AND user_id = ?",
  )
    .bind(sessionId, userId)
    .first();

  if (!session) return c.json({ error: "session not found" }, 404);

  const { results: messages } = await c.env.DB.prepare(
    "SELECT id, role, kind, content, created_at FROM messages WHERE session_id = ? AND user_id = ? ORDER BY id ASC",
  )
    .bind(sessionId, userId)
    .all();

  return c.json({ session, messages: messages ?? [] });
});

app.post("/api/sessions/:id/messages", async (c) => {
  const userId = getUserId(c);
  const sessionId = Number(c.req.param("id"));
  const body = await c.req.json<{ content?: string }>();
  const content = body.content?.trim();
  if (!Number.isInteger(sessionId)) return c.json({ error: "invalid session id" }, 400);
  if (!content) return c.json({ error: "content is required" }, 400);

  const session = await c.env.DB.prepare(
    "SELECT id FROM sessions WHERE id = ? AND user_id = ?",
  )
    .bind(sessionId, userId)
    .first();
  if (!session) return c.json({ error: "session not found" }, 404);

  await c.env.DB.prepare(
    "INSERT INTO messages (session_id, user_id, role, kind, content, created_at) VALUES (?, ?, 'user', NULL, ?, ?)",
  )
    .bind(sessionId, userId, content, new Date().toISOString())
    .run();

  // TODO: wire your existing PM logic engine here, then write assistant reply.
  return c.json({ ok: true, note: "message stored with per-user isolation" });
});

export default app;
