import { createClient } from "@supabase/supabase-js";
import { createInitialState, type ChatMessage, type SessionState, steps } from "./logic.js";

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !supabaseServiceRoleKey) {
  throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");
}

const supabase = createClient(supabaseUrl, supabaseServiceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function nowIso() {
  return new Date().toISOString();
}

function parseState(raw: string): SessionState {
  return JSON.parse(raw) as SessionState;
}

function titleFromRequirement(input: string) {
  const normalized = input.replace(/\s+/g, " ").trim();
  return normalized.length > 24 ? `${normalized.slice(0, 24)}...` : normalized;
}

export async function createSession(userId: string, initialRequirement: string) {
  const title = titleFromRequirement(initialRequirement) || "新的需求分析";
  const createdAt = nowIso();
  const state = createInitialState(title);

  const { data: inserted, error: sessionInsertError } = await supabase
    .from("sessions")
    .insert({
      user_id: userId,
      title,
      initial_requirement: initialRequirement,
      state_json: JSON.stringify(state),
      latest_report: "",
      created_at: createdAt,
      updated_at: createdAt,
    })
    .select("id")
    .single();
  if (sessionInsertError || !inserted) throw sessionInsertError ?? new Error("failed to create session");

  const { error: messageInsertError } = await supabase.from("messages").insert({
    session_id: inserted.id,
    user_id: userId,
    role: "assistant",
    kind: "challenge",
    content: `我们先不聊方案，先聊问题本身。\n\n**第一步：${steps[0].label}**\n请你先回答：这个需求如果不做，用户真正完成不了什么任务？为什么它现在必须解决？`,
    created_at: createdAt,
  });
  if (messageInsertError) throw messageInsertError;

  return getSession(userId, Number(inserted.id));
}

export async function listSessions(userId: string) {
  const { data: rows, error } = await supabase
    .from("sessions")
    .select("*")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false });
  if (error) throw error;

  return (rows ?? []).map((row) => ({
    id: row.id,
    title: row.title,
    initialRequirement: row.initial_requirement,
    state: parseState(row.state_json),
    latestReport: row.latest_report,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

export async function getSession(userId: string, sessionId: number) {
  const { data: session, error: sessionError } = await supabase
    .from("sessions")
    .select("*")
    .eq("id", sessionId)
    .eq("user_id", userId)
    .single();
  if (sessionError) return null;
  if (!session) return null;

  const { data: messages, error: messageError } = await supabase
    .from("messages")
    .select("*")
    .eq("session_id", sessionId)
    .eq("user_id", userId)
    .order("id", { ascending: true });
  if (messageError) throw messageError;

  return {
    id: session.id,
    title: session.title,
    initialRequirement: session.initial_requirement,
    state: parseState(session.state_json),
    latestReport: session.latest_report,
    createdAt: session.created_at,
    updatedAt: session.updated_at,
    messages: (messages ?? []).map((message) => ({
      role: message.role,
      kind: message.kind ?? undefined,
      content: message.content,
      createdAt: message.created_at,
    })),
  };
}

export function appendMessage(
  userId: string,
  sessionId: number,
  message: ChatMessage & { kind?: "challenge" | "support" | "report" },
) {
  const createdAt = nowIso();
  return supabase.from("messages").insert({
    session_id: sessionId,
    user_id: userId,
    role: message.role,
    kind: message.kind ?? null,
    content: message.content,
    created_at: createdAt,
  });
}

export function updateSessionState(userId: string, sessionId: number, state: SessionState, report: string) {
  const updatedAt = nowIso();
  return supabase
    .from("sessions")
    .update({
      title: state.title,
      state_json: JSON.stringify(state),
      latest_report: report,
      updated_at: updatedAt,
    })
    .eq("id", sessionId)
    .eq("user_id", userId);
}

export async function getGrowthSnapshot(userId: string) {
  const rows = await listSessions(userId);
  const totalSessions = rows.length;
  const totalReports = rows.filter((row) => row.state.progress >= 4).length;

  const stepSupportMap = new Map<string, number>();
  rows.forEach((row) => {
    const current = row.state.currentStep;
    stepSupportMap.set(current, (stepSupportMap.get(current) ?? 0) + row.state.supportCount);
  });

  const weakestStep =
    [...stepSupportMap.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "origin";

  return {
    totalSessions,
    totalReports,
    averageProgress:
      totalSessions === 0
        ? 0
        : Number(
            (
              rows.reduce((sum, row) => sum + row.state.progress, 0) / totalSessions
            ).toFixed(1),
          ),
    weakestStep,
    recommendation:
      totalSessions === 0
        ? "先创建第一条需求分析任务，系统会开始累计你的成长轨迹。"
        : `你在「${steps.find((item) => item.id === weakestStep)?.label}」阶段更容易求助，建议后续优先补这类证据。`,
  };
}
