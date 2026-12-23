import type {Wait} from '../shared/types';

const MINUTE = 60000;
const HOUR = 3600000;
const MAX_PER_CUSTOMER = 5;
const CUSTOMER_WINDOW = HOUR;
const MAX_FOLLOW_UPS = 5;
const MAX_WAITING_DAYS = 31;
const HOURS_PER_DAY = 24;
const MAX_WAITING = MAX_WAITING_DAYS * HOURS_PER_DAY * HOUR;

export type ReplyTrigger = 'created' | 'reply';

const TRIGGERS: ReplyTrigger[] = ['created', 'reply'];

export interface Pending {
  ruleId: string;
  trigger: ReplyTrigger;
  at: number;
}

export interface Waiting {
  since: number;
}

export interface State {
  pending: Pending | null;
  waiting: Waiting | null;
  lastSentAt: number | null;
  sent: number;
  followUps: number;
}

export const LIMITS = {
  maxPerCustomer: MAX_PER_CUSTOMER,
  customerWindow: CUSTOMER_WINDOW,
  maxFollowUps: MAX_FOLLOW_UPS,
  maxWaiting: MAX_WAITING
};

export function empty(): State {
  return {pending: null, waiting: null, lastSentAt: null, sent: 0, followUps: 0};
}

function isPending(entry: unknown): entry is Pending {
  const candidate = entry as Partial<Pending> | null | undefined;
  return !!candidate
    && typeof candidate.ruleId === 'string'
    && TRIGGERS.includes(candidate.trigger as ReplyTrigger)
    && typeof candidate.at === 'number';
}

function isWaiting(entry: unknown): entry is Waiting {
  const candidate = entry as Partial<Waiting> | null | undefined;
  return !!candidate && typeof candidate.since === 'number';
}

function count(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : 0;
}

export function parse(value: unknown): State {
  if (!value || typeof value !== 'string') {
    return empty();
  }
  try {
    const stored: unknown = JSON.parse(value);
    if (!stored || typeof stored !== 'object') {
      return empty();
    }
    const source = stored as Record<string, unknown>;
    return {
      pending: isPending(source.pending)
        ? {ruleId: source.pending.ruleId, trigger: source.pending.trigger, at: source.pending.at}
        : null,
      waiting: isWaiting(source.waiting) ? {since: source.waiting.since} : null,
      lastSentAt: typeof source.lastSentAt === 'number' ? source.lastSentAt : null,
      sent: count(source.sent),
      followUps: count(source.followUps)
    };
  } catch {
    return empty();
  }
}

export function serialize(state: State): string | null {
  return state.pending || state.waiting || state.lastSentAt !== null || state.sent > 0 ? JSON.stringify(state) : null;
}

export function canEnqueue(state: State, trigger: ReplyTrigger, now: number, cooldownHours: number): boolean {
  if (state.pending) {
    return false;
  }
  if (trigger === 'created') {
    return state.sent === 0;
  }
  return state.lastSentAt === null || now - state.lastSentAt >= cooldownHours * HOUR;
}

export function enqueue(state: State, ruleId: string, trigger: ReplyTrigger, now: number): State {
  return {...state, pending: {ruleId, trigger, at: now}};
}

export function markSent(state: State, now: number): State {
  return {...state, pending: null, lastSentAt: now, sent: state.sent + 1};
}

export function drop(state: State): State {
  return {...state, pending: null};
}

export function canFollowUp(state: State): boolean {
  return state.followUps < MAX_FOLLOW_UPS;
}

export function startWaiting(state: State, now: number): State {
  return state.waiting ? state : {...state, waiting: {since: now}};
}

export function stopWaiting(state: State): State {
  return state.waiting ? {...state, waiting: null} : state;
}

export function isExpired(waiting: Waiting, now: number): boolean {
  return now - waiting.since > MAX_WAITING;
}

export function dueAt(waiting: Waiting, wait: Wait, deadline?: number | null): number | null {
  if (wait.type === 'sla') {
    return typeof deadline === 'number' ? deadline - wait.before * MINUTE : null;
  }
  return waiting.since + wait.hours * HOUR;
}

export function markFollowedUp(state: State, now: number): State {
  return {...state, waiting: null, lastSentAt: now, sent: state.sent + 1, followUps: state.followUps + 1};
}

export function parseRecent(value: unknown, now: number): number[] {
  let stored: unknown = null;
  try {
    stored = JSON.parse(typeof value === 'string' && value ? value : 'null');
  } catch {
    stored = null;
  }
  if (!Array.isArray(stored)) {
    return [];
  }
  return stored
    .filter((entry: unknown): entry is number => typeof entry === 'number' && entry <= now && now - entry < CUSTOMER_WINDOW)
    .slice(-MAX_PER_CUSTOMER);
}

export function canReplyTo(recent: number[]): boolean {
  return recent.length < MAX_PER_CUSTOMER;
}

export function addRecent(recent: number[], now: number): string {
  return JSON.stringify(recent.concat(now).slice(-MAX_PER_CUSTOMER));
}
