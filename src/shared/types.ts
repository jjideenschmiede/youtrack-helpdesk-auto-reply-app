export type Trigger = 'created' | 'reply' | 'both' | 'unanswered';
export type WaitType = 'hours' | 'sla';
export type ScheduleType = 'always' | 'period' | 'outsideHours';

export interface Schedule {
  type: ScheduleType;
  from: string;
  to: string;
  days: number[];
  start: string;
  end: string;
}

export interface Wait {
  type: WaitType;
  hours: number;
  field: string;
  before: number;
}

export interface Rule {
  id: string;
  name: string;
  enabled: boolean;
  trigger: Trigger;
  wait: Wait;
  schedule: Schedule;
  text: string;
}

export interface Config {
  enabled: boolean;
  author: string;
  timeZone: string;
  cooldownHours: number;
  rules: Rule[];
}

export interface Author {
  login: string;
  name: string;
  avatarUrl: string | null;
  problem: string | null;
}

export interface Status {
  sent: number;
  lastSentAt: number | null;
  lastSentIssue: string | null;
  lastError: string | null;
  lastErrorAt: number | null;
  lastErrorIssue: string | null;
}

export interface Update {
  login: string;
  name: string;
  at: number | null;
  assisted: boolean;
}

export interface Limits {
  maxRules: number;
  maxText: number;
  maxName: number;
  minCooldown: number;
  maxCooldown: number;
  minWait: number;
  maxWait: number;
  maxBefore: number;
}

export interface SettingsView {
  helpdesk: boolean;
  config: Config;
  author: Author | null;
  status: Status;
  updated?: Update | null;
  limits: Limits;
  placeholders: string[];
  timerFields: string[];
}
