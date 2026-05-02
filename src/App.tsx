import { useEffect, useMemo, useState } from "react";
import { AlertCircle, BarChart3, BrainCircuit, CircleHelp, LoaderCircle, LogOut, Plus, Sparkles } from "lucide-react";
import { createSession, getBootstrap, getSession, sendMessage, setAccessToken } from "./api";
import { supabase } from "./lib/supabase";
import type { GrowthSnapshot, SessionDetail, SessionSummary, StepId } from "./types";

const stepMeta: Array<{ id: StepId; label: string }> = [
  { id: "origin", label: "需求溯源" },
  { id: "scale", label: "容量规模" },
  { id: "value", label: "业务价值" },
  { id: "alternative", label: "替代方案" },
];

const initialGrowth: GrowthSnapshot = {
  totalSessions: 0,
  totalReports: 0,
  averageProgress: 0,
  weakestStep: "origin",
  recommendation: "先创建第一条需求分析任务。",
};

function formatTime(raw?: string) {
  if (!raw) return "";
  return new Date(raw).toLocaleString("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function progressLabel(progress: number) {
  return `${progress}/4`;
}

export default function App() {
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [activeSession, setActiveSession] = useState<SessionDetail | null>(null);
  const [growth, setGrowth] = useState<GrowthSnapshot>(initialGrowth);
  const [draft, setDraft] = useState("");
  const [newRequirement, setNewRequirement] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [creating, setCreating] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [currentUserEmail, setCurrentUserEmail] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    void restoreAuthSession();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const token = session?.access_token ?? "";
      setAccessToken(token);
      setCurrentUserEmail(session?.user?.email ?? "");
      if (token) {
        void bootstrap();
      } else {
        setSessions([]);
        setActiveSession(null);
        setGrowth(initialGrowth);
      }
      setAuthLoading(false);
    });
    return () => subscription.unsubscribe();
  }, []);

  async function restoreAuthSession() {
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token ?? "";
      setAccessToken(token);
      setCurrentUserEmail(data.session?.user?.email ?? "");
      if (token) {
        await bootstrap();
      }
    } finally {
      setAuthLoading(false);
    }
  }

  async function bootstrap() {
    try {
      setLoading(true);
      setError("");
      const data = await getBootstrap();
      setSessions(data.sessions);
      setGrowth(data.growth);
      if (data.sessions[0]) {
        const detail = await getSession(data.sessions[0].id);
        setActiveSession(detail.session);
        setGrowth(detail.growth);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "初始化失败");
    } finally {
      setLoading(false);
    }
  }

  async function handleSignUp() {
    if (!authEmail.trim() || !authPassword.trim()) return;
    setError("");
    const { error: signUpError } = await supabase.auth.signUp({
      email: authEmail.trim(),
      password: authPassword,
    });
    if (signUpError) {
      setError(signUpError.message);
      return;
    }
    setError("注册成功，请检查邮箱确认链接后登录。");
  }

  async function handleSignIn() {
    if (!authEmail.trim() || !authPassword.trim()) return;
    setError("");
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: authEmail.trim(),
      password: authPassword,
    });
    if (signInError) {
      setError(signInError.message);
      return;
    }
    setAuthPassword("");
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    setAccessToken("");
    setCurrentUserEmail("");
    setSessions([]);
    setActiveSession(null);
    setGrowth(initialGrowth);
  }

  async function handleCreateSession() {
    if (!newRequirement.trim()) return;
    try {
      setCreating(true);
      setError("");
      const response = await createSession(newRequirement.trim());
      setSessions((prev) => [response.session, ...prev.filter((item) => item.id !== response.session.id)]);
      setActiveSession(response.session);
      setGrowth(response.growth);
      setNewRequirement("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "创建失败");
    } finally {
      setCreating(false);
    }
  }

  async function handleOpenSession(sessionId: number) {
    try {
      setLoading(true);
      const response = await getSession(sessionId);
      setActiveSession(response.session);
      setGrowth(response.growth);
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载会话失败");
    } finally {
      setLoading(false);
    }
  }

  async function handleSend(forceSupport = false) {
    if (!activeSession) return;
    const content = draft.trim() || (forceSupport ? "我没思路，请给我一个逻辑支架。" : "");
    if (!content) return;
    try {
      setSending(true);
      setError("");
      const response = await sendMessage(activeSession.id, content, forceSupport);
      setActiveSession(response.session);
      setGrowth(response.growth);
      setSessions((prev) =>
        [response.session, ...prev.filter((item) => item.id !== response.session.id)].sort(
          (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
        ),
      );
      setDraft("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "发送失败");
    } finally {
      setSending(false);
    }
  }

  const activeStepIndex = useMemo(
    () => stepMeta.findIndex((item) => item.id === activeSession?.state.currentStep),
    [activeSession],
  );

  if (authLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-950 text-slate-300">
        <LoaderCircle className="mr-2 h-5 w-5 animate-spin" />
        正在校验登录状态...
      </div>
    );
  }

  if (!currentUserEmail) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-950 px-4 text-slate-100">
        <div className="card w-full max-w-md space-y-4">
          <div className="text-xl font-semibold">登录 PM Logic Master</div>
          <p className="text-sm text-slate-400">登录后你的需求分析记录将按账号独立隔离。</p>
          <input
            className="input"
            placeholder="邮箱"
            value={authEmail}
            onChange={(event) => setAuthEmail(event.target.value)}
          />
          <input
            className="input"
            type="password"
            placeholder="密码（至少 6 位）"
            value={authPassword}
            onChange={(event) => setAuthPassword(event.target.value)}
          />
          <div className="grid grid-cols-2 gap-3">
            <button className="button-secondary" onClick={handleSignUp}>
              注册
            </button>
            <button className="button-primary" onClick={handleSignIn}>
              登录
            </button>
          </div>
          {error && <div className="text-sm text-rose-400">{error}</div>}
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen overflow-hidden bg-slate-950 text-slate-100">
      <div className="grid h-full grid-cols-1 xl:grid-cols-[320px_minmax(0,1fr)_360px]">
        <aside className="h-full overflow-y-auto border-r border-slate-800 bg-slate-925/80 p-5">
          <div className="mb-5">
            <div className="mb-2 flex items-center gap-2 text-lg font-semibold">
              <BrainCircuit className="h-5 w-5 text-cyan-400" />
              <span>PM Logic Master</span>
            </div>
            <p className="text-sm text-slate-400">用挑战式对话把模糊需求压成可诊断问题。</p>
            <button className="mt-3 inline-flex items-center gap-2 text-xs text-slate-400 hover:text-slate-200" onClick={handleSignOut}>
              <LogOut className="h-3.5 w-3.5" />
              退出账号（{currentUserEmail}）
            </button>
          </div>

          <div className="card mb-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-medium text-slate-200">
              <Plus className="h-4 w-4 text-cyan-400" />
              新建任务
            </div>
            <textarea
              className="input min-h-24 resize-none"
              placeholder="例如：商家想增加一个订单催付入口"
              value={newRequirement}
              onChange={(event) => setNewRequirement(event.target.value)}
            />
            <button className="button-primary w-full" onClick={handleCreateSession} disabled={creating}>
              {creating ? "创建中..." : "开始分析"}
            </button>
          </div>

          <div className="card mb-5">
            <div className="mb-3 flex items-center gap-2 text-sm font-medium">
              <BarChart3 className="h-4 w-4 text-amber-400" />
              成长观察
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="metric">
                <div className="metric-value">{growth.totalSessions}</div>
                <div className="metric-label">累计任务</div>
              </div>
              <div className="metric">
                <div className="metric-value">{growth.totalReports}</div>
                <div className="metric-label">完成报告</div>
              </div>
              <div className="metric">
                <div className="metric-value">{growth.averageProgress}</div>
                <div className="metric-label">平均进度</div>
              </div>
              <div className="metric">
                <div className="metric-value">{stepMeta.find((item) => item.id === growth.weakestStep)?.label}</div>
                <div className="metric-label">高频卡点</div>
              </div>
            </div>
            <p className="mt-3 text-sm leading-6 text-slate-400">{growth.recommendation}</p>
          </div>

          <div className="space-y-3">
            <div className="text-sm font-medium text-slate-300">历史任务</div>
            <div className="space-y-2">
              {sessions.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-700 p-4 text-sm text-slate-500">
                  还没有任务，先创建一个需求分析。
                </div>
              ) : (
                sessions.map((session) => (
                  <button
                    key={session.id}
                    className={`w-full rounded-2xl border p-3 text-left transition ${
                      activeSession?.id === session.id
                        ? "border-cyan-500 bg-cyan-500/10"
                        : "border-slate-800 bg-slate-900 hover:border-slate-700"
                    }`}
                    onClick={() => handleOpenSession(session.id)}
                  >
                    <div className="mb-1 line-clamp-2 text-sm font-medium text-slate-100">{session.title}</div>
                    <div className="mb-2 text-xs text-slate-400">{formatTime(session.updatedAt)}</div>
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span>进度 {progressLabel(session.state.progress)}</span>
                      <span>求助 {session.state.supportCount}</span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </aside>

        <main className="flex h-full min-h-0 flex-col overflow-hidden">
          <div className="border-b border-slate-800 bg-slate-950/80 px-6 py-5 backdrop-blur">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-lg font-semibold">{activeSession?.title ?? "选择或创建一个任务"}</div>
                <div className="mt-1 text-sm text-slate-400">
                  默认是挑战模式，连续卡壳或主动求助时切换到托底模式。
                </div>
              </div>
              {activeSession && (
                <div className="rounded-full border border-slate-700 px-3 py-1 text-sm text-slate-300">
                  当前进度 {progressLabel(activeSession.state.progress)}
                </div>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto overscroll-contain px-6 py-5">
            {loading ? (
              <div className="flex h-full items-center justify-center text-slate-400">
                <LoaderCircle className="mr-2 h-5 w-5 animate-spin" />
                加载中...
              </div>
            ) : !activeSession ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-slate-400">
                <Sparkles className="mb-4 h-10 w-10 text-cyan-400" />
                <p className="text-lg font-medium text-slate-200">先创建一个需求分析任务</p>
                <p className="mt-2 max-w-lg text-sm leading-6">
                  系统会记住每次需求深挖任务、过程中的卡点和报告结果，逐步形成 PM 成长轨迹。
                </p>
              </div>
            ) : (
              <div className="mx-auto max-w-3xl space-y-4">
                {activeSession.messages.map((message, index) => (
                  <div
                    key={`${message.role}-${index}-${message.createdAt ?? ""}`}
                    className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`message ${
                        message.role === "user"
                          ? "bg-cyan-500 text-slate-950"
                          : message.kind === "support"
                            ? "border border-amber-500/30 bg-amber-500/10 text-amber-50"
                            : "border border-slate-800 bg-slate-900 text-slate-100"
                      }`}
                    >
                      {message.role === "assistant" && (
                        <div className="mb-2 flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-slate-400">
                          {message.kind === "support" ? (
                            <>
                              <CircleHelp className="h-3.5 w-3.5 text-amber-300" />
                              智囊团补盲
                            </>
                          ) : message.kind === "report" ? (
                            <>
                              <Sparkles className="h-3.5 w-3.5 text-emerald-300" />
                              诊断报告
                            </>
                          ) : (
                            <>
                              <AlertCircle className="h-3.5 w-3.5 text-cyan-300" />
                              挑战追问
                            </>
                          )}
                        </div>
                      )}
                      <div className="whitespace-pre-wrap text-sm leading-7">{message.content}</div>
                      <div className="mt-3 text-right text-[11px] text-slate-400">{formatTime(message.createdAt)}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-slate-800 bg-slate-950 px-6 py-4">
            <div className="mx-auto flex max-w-3xl gap-3">
              <textarea
                className="input min-h-28 flex-1 resize-none"
                placeholder={activeSession ? "输入你的回答，或者直接说不知道" : "先在左侧创建一个任务"}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                disabled={!activeSession || sending}
              />
              <div className="flex w-36 flex-col gap-3">
                <button
                  className="button-secondary"
                  disabled={!activeSession || sending}
                  onClick={() => handleSend(true)}
                >
                  求助
                </button>
                <button
                  className="button-primary flex-1"
                  disabled={!activeSession || sending || !draft.trim()}
                  onClick={() => handleSend(false)}
                >
                  {sending ? "发送中..." : "发送"}
                </button>
              </div>
            </div>
            {error && <div className="mx-auto mt-3 max-w-3xl text-sm text-rose-400">{error}</div>}
          </div>
        </main>

        <aside className="h-full overflow-y-auto border-l border-slate-800 bg-slate-925/70 p-5">
          <div className="mb-4 text-lg font-semibold">分析面板</div>
          {activeSession ? (
            <div className="space-y-5">
              <div className="card">
                <div className="mb-3 text-sm font-medium text-slate-200">四步进度</div>
                <div className="space-y-3">
                  {stepMeta.map((step, index) => {
                    const done = activeSession.state.completedSteps.includes(step.id);
                    const current = activeSession.state.currentStep === step.id;
                    return (
                      <div key={step.id} className="flex items-center gap-3">
                        <div
                          className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold ${
                            done
                              ? "bg-emerald-500 text-slate-950"
                              : current
                                ? "bg-cyan-500 text-slate-950"
                                : "bg-slate-800 text-slate-400"
                          }`}
                        >
                          {index + 1}
                        </div>
                        <div>
                          <div className="text-sm text-slate-100">{step.label}</div>
                  <div className="text-xs text-slate-400">
                    {activeSession.state.progress >= 4
                      ? "已完成，报告已生成"
                      : done
                        ? "已形成阶段性共识"
                        : current
                          ? "当前正在深挖"
                          : "待进入"}
                  </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="card">
                <div className="mb-3 text-sm font-medium text-slate-200">共识摘要</div>
                <div className="space-y-2">
                  {activeSession.state.consensus.length === 0 ? (
                    <p className="text-sm leading-6 text-slate-500">还没有形成稳定共识，继续追问中。</p>
                  ) : (
                    activeSession.state.consensus.map((item, index) => (
                      <div key={`${item}-${index}`} className="rounded-xl border border-slate-800 bg-slate-900 p-3 text-sm leading-6 text-slate-300">
                        {item}
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="card">
                <div className="mb-3 text-sm font-medium text-slate-200">诊断报告预览</div>
                <pre className="max-h-[420px] overflow-auto whitespace-pre-wrap text-sm leading-6 text-slate-300">
                  {activeSession.latestReport || "继续对话后，这里会实时汇总结构化报告。"}
                </pre>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-700 p-5 text-sm leading-6 text-slate-500">
              这里会显示任务当前步骤、共识摘要和实时诊断报告。
            </div>
          )}

          {activeSession && activeStepIndex >= 0 && (
            <div className="mt-5 rounded-2xl border border-cyan-500/20 bg-cyan-500/10 p-4 text-sm leading-6 text-cyan-50">
              当前正在做第 {activeStepIndex + 1} 步：{stepMeta[activeStepIndex].label}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
