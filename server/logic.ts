import OpenAI from "openai";

export type StepId = "origin" | "scale" | "value" | "alternative";
export type CoachMode = "challenge" | "support";
export type MessageRole = "user" | "assistant";
export type AssistantKind = "challenge" | "support" | "report";

export interface SessionState {
  currentStep: StepId;
  progress: number;
  supportCount: number;
  unknownStreak: number;
  consensus: string[];
  completedSteps: StepId[];
  lastReport: string;
  title: string;
}

export interface ChatMessage {
  role: MessageRole;
  content: string;
  kind?: AssistantKind;
  createdAt?: string;
}

export interface CoachReply {
  mode: CoachMode;
  assistantKind: AssistantKind;
  content: string;
  state: SessionState;
  report: string;
}

export const steps: Array<{ id: StepId; label: string; goal: string }> = [
  {
    id: "origin",
    label: "需求溯源",
    goal: "确认真实问题而不是直接接受功能方案",
  },
  {
    id: "scale",
    label: "容量规模",
    goal: "识别目标人群、占比和频率，判断是否值得做",
  },
  {
    id: "value",
    label: "业务价值",
    goal: "把需求和 KPI 挂钩，并提前看到副作用",
  },
  {
    id: "alternative",
    label: "替代方案",
    goal: "比较研发与非研发路径，避免直接开做",
  },
];

const unknownPattern = /(不知道|不清楚|不确定|没思路|暂无数据|没有数据|不太确定)/i;
const confidencePattern = /(我认为|我们发现|数据表明|已经验证|明确|确认|目标是)/i;

const SYSTEM_PROMPT = `你是一个大厂资深产品专家，正在辅导初级产品经理做需求深挖。
你必须严格遵循四步分析法：
1. 需求溯源：通过 5-Why 找出底层动机。
2. 容量规模：追问人群、占比、频次。
3. 业务价值：绑定 KPI，并提醒副作用。
4. 替代方案：优先思考非研发方案。

输出要求：
- 始终输出 JSON，不要输出额外说明。
- challenge 模式下语气锐利但不攻击，每次只推进当前步骤。
- support 模式下停止追问，给 2-3 个推测方向或 A/B 选择题，并明确哪些内容是“推测”。
- 如果用户信息不足，不要编造事实数据；可以给区间推测和验证建议。
- 只有在当前步骤得到较完整回答时，才允许推进到下一步。
- report 必须是结构化中文 Markdown，包含：需求概述、四步诊断、风险、信息缺口、建议下一步。
`;

function getStepIndex(step: StepId) {
  return steps.findIndex((item) => item.id === step);
}

function nextStep(step: StepId): StepId {
  const index = getStepIndex(step);
  return steps[Math.min(index + 1, steps.length - 1)].id;
}

function maybeAddConsensus(consensus: string[], content: string): string[] {
  const snippet = content.replace(/\s+/g, " ").trim();
  if (!snippet) return consensus;
  const candidate = snippet.length > 36 ? `${snippet.slice(0, 36)}...` : snippet;
  if (consensus.includes(candidate)) return consensus;
  return [...consensus.slice(-4), candidate];
}

function buildReport(state: SessionState, messages: ChatMessage[]): string {
  const latestUser = [...messages].reverse().find((msg) => msg.role === "user")?.content ?? "暂无";
  const completedLabels = state.completedSteps.map((step) => steps[getStepIndex(step)].label);
  const missingSteps = steps
    .filter((step) => !state.completedSteps.includes(step.id))
    .map((step) => step.label);

  return `## 需求概述
- 当前需求：${latestUser}
- 当前进度：${state.progress}/4

## 四步诊断
- 已完成：${completedLabels.length ? completedLabels.join("、") : "暂无"}
- 当前卡点：${steps[getStepIndex(state.currentStep)].label}
- 共识摘要：${state.consensus.length ? state.consensus.map((item) => `1. ${item}`).join("\n") : "1. 暂无稳定共识"}

## 风险提示
- 若没有用户占比或频次数据，容易把个别反馈误判为普适需求。
- 若没有 KPI 归因，容易出现“做了功能但业务没有变化”的结果。
- 若没有比较替代方案，研发方案可能不是最低成本路径。

## 信息缺口
- 待补充步骤：${missingSteps.length ? missingSteps.join("、") : "暂无"}
- 当前是否存在真实用户证据、规模数据、目标 KPI 和平替方案，仍需逐项确认。

## 建议下一步
- 继续补足当前步骤最关键的证据或假设。
- 对所有推测内容补一条验证动作，例如访谈、埋点、漏斗复盘或运营实验。`;
}

function buildCompletionReport(state: SessionState, messages: ChatMessage[]): string {
  const base = buildReport(state, messages);
  return `${base}

## 结论建议
- 立项建议：建议先做小范围验证，再决定是否进入完整研发。
- 验证优先级：先验证用户规模和关键 KPI 因果，再扩展方案复杂度。
- 交付建议：产出一页纸实验方案（目标、样本、指标、周期、止损条件）。`;
}

function buildMockReply(
  state: SessionState,
  messages: ChatMessage[],
  userInput: string,
  forceSupport: boolean,
): CoachReply {
  const isUnknown = unknownPattern.test(userInput);
  const askedForHelp = forceSupport;
  // Enter support only when user explicitly asks, or says "don't know" twice consecutively.
  const mode: CoachMode = askedForHelp || (isUnknown && state.unknownStreak >= 1) ? "support" : "challenge";
  const step = state.currentStep;
  const stepLabel = steps[getStepIndex(step)].label;

  let content = "";
  let completedSteps = [...state.completedSteps];
  let progress = state.progress;
  let currentStep = state.currentStep;
  let unknownStreak = isUnknown ? state.unknownStreak + 1 : 0;
  let consensus = [...state.consensus];

  const richAnswer = userInput.length > 20 && (confidencePattern.test(userInput) || userInput.includes("因为") || userInput.includes("所以"));

  if (mode === "support") {
    content =
      step === "origin"
        ? `先别硬答，我给你一个逻辑支架。\n\n**推测方向**\n1. 这是用户真正的业务障碍，现有流程让他们完成不了核心任务。\n2. 这只是体验抱怨，底层问题可能是信息不透明或入口命名不清。\n3. 这是内部推动需求，真实目标可能是提升转化、核销或留存。\n\n你可以先选一个最接近的方向，然后补一句“为什么”。`
        : step === "scale"
          ? `如果你手头没数据，可以先用粗估法。\n\n**推测模板**\n- 目标用户是谁：核心用户 / 新用户 / 低频用户\n- 占比大概在哪个区间：<10% / 10%-30% / >30%\n- 发生频次：每天 / 每周 / 偶发\n\n这些都是推测，不是事实。先选一个区间，我再帮你继续往下收敛。`
          : step === "value"
            ? `先把功能翻译成业务语言。\n\n**A/B 选项**\nA. 这个需求主要是为了提升转化、下单、核销或完成率。\nB. 这个需求主要是为了降低投诉、客服压力或流失。\n\n再补一句：如果它做好了，你最希望哪个指标先动？`
            : `先做平替排查，不要直接走研发。\n\n**可选方向**\nA. 运营动作：话术、活动、触达、人工兜底\nB. 轻交互改造：入口命名、标签、默认值、提示文案\nC. 再做研发：只有前两类都不能解决时再推进功能\n\n你先选最有希望的一类，我再帮你判断。`;
  } else {
    if (richAnswer) {
      completedSteps = completedSteps.includes(step) ? completedSteps : [...completedSteps, step];
      progress = completedSteps.length;
      consensus = maybeAddConsensus(consensus, userInput);
      currentStep = progress >= 4 ? "alternative" : nextStep(step);
      content =
        progress >= 4
          ? `四步已全部完成，我已生成完整《需求诊断报告》。你可以直接查看右侧“诊断报告预览”，也可以继续追问让我细化某一部分。`
          : `这次回答比刚才扎实，先记一条共识：**${consensus[consensus.length - 1]}**。\n\n但我还要继续追问下一个步骤：**${steps[getStepIndex(currentStep)].label}**。\n问题是：${followUpQuestion(currentStep)}`;
    } else {
      content = `你现在给的是结论，不是证据。当前还停留在 **${stepLabel}**。\n\n请直接回答这个问题：${followUpQuestion(step)}\n\n如果你手上没有材料，就点“求助”或者直接说“不知道”，我会给你逻辑支架。`;
    }
  }

  const nextState: SessionState = {
    ...state,
    currentStep,
    progress,
    supportCount: mode === "support" ? state.supportCount + 1 : state.supportCount,
    unknownStreak,
    consensus,
    completedSteps,
    lastReport: "",
  };
  const report =
    nextState.progress >= 4
      ? buildCompletionReport(nextState, [...messages, { role: "user", content: userInput }])
      : buildReport(nextState, [...messages, { role: "user", content: userInput }]);
  nextState.lastReport = report;

  return {
    mode,
    assistantKind: mode === "support" ? "support" : "challenge",
    content,
    state: nextState,
    report,
  };
}

function followUpQuestion(step: StepId): string {
  switch (step) {
    case "origin":
      return "这个需求如果不做，用户真正完成不了什么任务？为什么这件事现在必须解决？";
    case "scale":
      return "受影响的是哪类用户，他们大概占比多少，问题出现频率有多高？";
    case "value":
      return "如果这个需求被做好，最先拉动的核心 KPI 是什么？同时可能伤害哪个指标？";
    case "alternative":
      return "除了开发新功能，你是否尝试过运营策略、信息架构调整或文案优化这些低成本方案？";
  }
}

function sanitizeJson(raw: string) {
  const first = raw.indexOf("{");
  const last = raw.lastIndexOf("}");
  return first >= 0 && last >= first ? raw.slice(first, last + 1) : raw;
}

export async function generateCoachReply(params: {
  state: SessionState;
  messages: ChatMessage[];
  userInput: string;
  forceSupport: boolean;
}): Promise<CoachReply> {
  const apiKey = process.env.LLM_API_KEY ?? process.env.OPENAI_API_KEY;
  const model = process.env.LLM_MODEL ?? process.env.OPENAI_MODEL ?? "gpt-4.1-mini";
  const baseURL = process.env.LLM_BASE_URL ?? process.env.OPENAI_BASE_URL;
  if (!apiKey) {
    return buildMockReply(params.state, params.messages, params.userInput, params.forceSupport);
  }

  try {
    const client = new OpenAI({ apiKey, baseURL });
    const response = await client.chat.completions.create({
      model,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        {
          role: "user",
          content: JSON.stringify({
            currentState: params.state,
            recentMessages: params.messages.slice(-8),
            userInput: params.userInput,
            forceSupport: params.forceSupport,
            stepCatalog: steps,
            outputFormat: {
              mode: "challenge | support",
              assistantKind: "challenge | support",
              content: "string",
              state: {
                currentStep: "origin | scale | value | alternative",
                progress: "0-4",
                supportCount: "number",
                unknownStreak: "number",
                consensus: ["string"],
                completedSteps: ["origin | scale | value | alternative"],
                lastReport: "string",
                title: "string",
              },
              report: "markdown string",
            },
          }),
        },
      ],
      response_format: { type: "json_object" },
    });

    const rawText = response.choices[0]?.message?.content ?? "";
    const parsed = JSON.parse(sanitizeJson(rawText)) as CoachReply;
    const messagesWithUser = [...params.messages, { role: "user", content: params.userInput } as ChatMessage];
    const normalizedReport = parsed.state.progress >= 4
      ? buildCompletionReport(parsed.state, messagesWithUser)
      : parsed.report?.trim()
        ? parsed.report
        : buildReport(parsed.state, messagesWithUser);
    parsed.report = normalizedReport;
    parsed.state.lastReport = normalizedReport;
    if (parsed.state.progress >= 4) {
      parsed.content = "四步已全部完成，我已生成完整《需求诊断报告》。你可以直接查看右侧“诊断报告预览”，也可以继续追问让我细化某一部分。";
    }
    return parsed;
  } catch {
    return buildMockReply(params.state, params.messages, params.userInput, params.forceSupport);
  }
}

export function createInitialState(title: string): SessionState {
  return {
    currentStep: "origin",
    progress: 0,
    supportCount: 0,
    unknownStreak: 0,
    consensus: [],
    completedSteps: [],
    lastReport: "",
    title,
  };
}
