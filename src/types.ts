export type StepId = "origin" | "scale" | "value" | "alternative";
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
  role: "user" | "assistant";
  content: string;
  kind?: AssistantKind;
  createdAt?: string;
}

export interface SessionSummary {
  id: number;
  title: string;
  initialRequirement: string;
  state: SessionState;
  latestReport: string;
  createdAt: string;
  updatedAt: string;
}

export interface SessionDetail extends SessionSummary {
  messages: ChatMessage[];
}

export interface GrowthSnapshot {
  totalSessions: number;
  totalReports: number;
  averageProgress: number;
  weakestStep: StepId;
  recommendation: string;
}

export interface BootstrapResponse {
  sessions: SessionSummary[];
  growth: GrowthSnapshot;
}
