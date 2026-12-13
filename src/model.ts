import type { ScanDiagnostic } from './diagnostics';

export type Skill = { name: string; source: string };
export type Load = Skill & { at: number; via: 'command' | 'read' | 'autoload' | 'unknown' };
export type Indicator = 'testCommand' | 'lint' | 'typecheck' | 'build' | 'tests' | 'correction';
export type TaskMetrics = {
  tokens: number | null;
  cost: number | null;
  durationMs: number | null;
  toolCalls: number;
  checks: number;
  retries: number;
  recoveries: number;
};
export type Task = {
  at: number;
  kind: 'bug' | 'feature' | 'review' | 'docs' | null;
  model: string | null;
  // Index of first load in this task; null means no observed load.
  firstLoad: number | null;
  loadCount: number;
  // true = adverse outcome, false = positive evidence, absent = unknown.
  outcomes: Partial<Record<Indicator, boolean>>;
  metrics?: TaskMetrics;
};
export type Session = {
  agent?: string;
  id: string;
  project: string;
  subagent: boolean;
  loads: Load[];
  tasks: Task[];
  incomplete: boolean;
  durationMs: number | null;
  cost: number | null;
};
export type AgentStatus = {
  id: string;
  name: string;
  files: number;
  sessions: number;
  loads: number;
  warnings: number;
  status: 'not-found' | 'unreadable' | 'usage-only' | 'unrecognized' | 'no-evidence' | 'observed';
};
export type Snapshot = {
  agents?: AgentStatus[];
  diagnostics: ScanDiagnostic[];
  sessions: Session[];
  inventory: (Skill & { project: string | null })[];
  warnings: number;
};
export type Evidence = { bad: number; known: number; unknown: number; refs: string[] };
export type Comparison = {
  agent?: string;
  match: 'exact' | 'similar' | 'unmatched';
  companions: Skill[];
  controlSkills: Skill[];
  project: string;
  kind: string;
  model: string;
  indicator: Indicator;
  withSkill: Evidence;
  baseline: Evidence;
  delta: number | null; // percentage points
  review: boolean;
};
export type Counts = { known: number; bad: number };
export type OutcomeSummary = {
  tasks: number;
  incomplete: number;
  observed: number;
  outcomes: Partial<Record<Indicator, Counts>>;
};
export type Exploratory = {
  agent?: string;
  project: string;
  model: string;
  kind: string;
  indicator: Indicator;
  withSkill: Counts;
  baseline: Counts;
  delta: number;
};
export type SkillImpact = OutcomeSummary & {
  eligible: number;
  metrics: Record<keyof TaskMetrics, { total: number; known: number }>;
  recommendation: 'insufficient' | 'retain' | 'review' | 'improve';
};
export type Installation = Skill & {
  sessions: number;
  loads: number;
  category: Row['category'];
  evidence?: OutcomeSummary;
  comparisons: Comparison[];
  exploratory: Exploratory[];
  recommendation?: SkillImpact['recommendation'];
};
export type Row = {
  name: string;
  sources: Installation[];
  category: 'routine' | 'specific' | null;
  sessions: number;
  loads: number;
  shared: number;
  unassessed: number;
  via: Record<Load['via'], number>;
  daily: Record<string, number>; // YYYY-MM-DD, unique sessions
  refs: string[];
  impact?: SkillImpact;
  review: boolean;
};
export type Combination = {
  skills: { name: string; sources: string[] }[];
  tasks: number;
  refs: string[];
  hasRoutine: boolean;
  evidence?: OutcomeSummary;
  contrasts?: (Exploratory & { omitted: Skill; companions: Skill[] })[];
};
export type SkillCount = Skill & { loads: number };
export type ActivityDay = {
  date: string;
  loads: number;
  sessions: number;
  via: Row['via'];
  hours: number[];
  skills: SkillCount[];
};
export type ActivityProject = {
  project: string;
  loads: number;
  sessions: number;
  skills: SkillCount[];
};
export type ActivitySession = {
  agent?: string;
  id: string;
  project: string;
  first: number;
  last: number;
  loads: number;
  skills: SkillCount[];
};
export type Activity = {
  total: number;
  activeDays: number;
  streak: number;
  longest: number;
  peakHour: number | null;
  daily: ActivityDay[];
  projects: ActivityProject[];
  sessions: ActivitySession[];
};
export type Report = {
  agents?: AgentStatus[];
  diagnostics: ScanDiagnostic[];
  activity: Activity;
  coverage: OutcomeSummary & { eligible: number };
  incompleteSessions: number;
  main: Row[];
  mainSessions: number;
  pairs: Combination[];
  combinations: Combination[];
  subagents: Row[];
  unused: Skill[];
  projects: string[];
  warnings: number;
  // Totals across selected main sessions, never attributed to individual skills.
  durationMs: number | null;
  cost: number | null;
};
export type Days = 7 | 30 | 90 | 0;
export type GetReport = (days: Days, project: string | null, refresh: boolean, signal?: AbortSignal) => Promise<Report>;
