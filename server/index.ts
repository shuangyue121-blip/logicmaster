import "dotenv/config";
import cors from "cors";
import express from "express";
import { z } from "zod";
import { getUserIdFromRequest } from "./auth.js";
import {
  appendMessage,
  createSession,
  getGrowthSnapshot,
  getSession,
  listSessions,
  updateSessionState,
} from "./db.js";
import { generateCoachReply } from "./logic.js";

const app = express();
app.use(cors());
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.use("/api", async (req, res, next) => {
  const userId = await getUserIdFromRequest(req);
  if (!userId) {
    return res.status(401).json({ error: "unauthorized" });
  }
  req.userId = userId;
  next();
});

app.get("/api/bootstrap", async (req, res) => {
  res.json({
    sessions: await listSessions(req.userId),
    growth: await getGrowthSnapshot(req.userId),
  });
});

app.post("/api/sessions", async (req, res) => {
  const schema = z.object({
    initialRequirement: z.string().min(3),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "initialRequirement is required" });
  }

  const session = await createSession(req.userId, parsed.data.initialRequirement);
  return res.status(201).json({
    session,
    growth: await getGrowthSnapshot(req.userId),
  });
});

app.get("/api/sessions/:id", async (req, res) => {
  const session = await getSession(req.userId, Number(req.params.id));
  if (!session) {
    return res.status(404).json({ error: "session not found" });
  }
  return res.json({
    session,
    growth: await getGrowthSnapshot(req.userId),
  });
});

app.post("/api/sessions/:id/messages", async (req, res) => {
  const sessionId = Number(req.params.id);
  const session = await getSession(req.userId, sessionId);
  if (!session) {
    return res.status(404).json({ error: "session not found" });
  }

  const schema = z.object({
    content: z.string().min(1),
    forceSupport: z.boolean().optional().default(false),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "content is required" });
  }

  await appendMessage(req.userId, sessionId, {
    role: "user",
    content: parsed.data.content,
  });

  const reply = await generateCoachReply({
    state: session.state,
    messages: session.messages,
    userInput: parsed.data.content,
    forceSupport: parsed.data.forceSupport,
  });

  await appendMessage(req.userId, sessionId, {
    role: "assistant",
    kind: reply.assistantKind,
    content: reply.content,
  });
  if (session.state.progress < 4 && reply.state.progress >= 4) {
    await appendMessage(req.userId, sessionId, {
      role: "assistant",
      kind: "report",
      content: reply.report,
    });
  }
  await updateSessionState(req.userId, sessionId, reply.state, reply.report);

  return res.json({
    session: await getSession(req.userId, sessionId),
    growth: await getGrowthSnapshot(req.userId),
  });
});

export default app;

if (process.env.VERCEL !== "1") {
  const port = Number(process.env.PORT ?? 3001);
  app.listen(port, () => {
    console.log(`PM Logic Master API listening on http://localhost:${port}`);
  });
}
