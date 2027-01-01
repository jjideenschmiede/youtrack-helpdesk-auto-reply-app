import type {Config, Limits, Rule, Schedule, Trigger, Wait, WaitType} from '../shared/types';
import {failure} from './errors';
import type {Failure} from './errors';
import * as schedule from './schedule';

const MAX_RULES = 20;
const MAX_TEXT = 10000;
const MAX_NAME = 80;
const MIN_COOLDOWN = 1;
const MAX_COOLDOWN = 720;
const DEFAULT_COOLDOWN = 24;
const TRIGGERS: Trigger[] = ['created', 'reply', 'both', 'unanswered'];
const FOLLOW_UP: Trigger = 'unanswered';
const WAIT_TYPES: WaitType[] = ['hours', 'sla'];
const MIN_WAIT = 1;
const MAX_WAIT = 720;
const DEFAULT_WAIT = 6;
const MAX_BEFORE = 1440;
const MAX_FIELD = 100;
const TIME_ZONE = /^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+)*$/;
const RULE_ID = /^[A-Za-z0-9_-]{1,40}$/;
const ID_RADIX = 36;
const ID_SUFFIX_START = 2;
const ID_SUFFIX_END = 8;

type Loose = Record<string, unknown>;

export interface RuleChanges {
  name?: unknown;
  enabled?: unknown;
  trigger?: unknown;
  wait?: unknown;
  schedule?: unknown;
  text?: unknown;
}

export interface SavedRule {
  config: Config;
  rule: Rule;
}

export type ScheduleDescription =
  | {type: 'always'}
  | {type: 'period'; from: string | null; to: string | null}
  | {type: 'outsideHours'; businessDays: number[]; businessHoursStart: string; businessHoursEnd: string};

export type WaitDescription =
  | {type: 'hours'; hours: number}
  | {type: 'sla'; slaField: string; minutesBefore: number};

export interface RuleDescription {
  id: string;
  name: string;
  position: number;
  enabled: boolean;
  trigger: Trigger;
  wait: WaitDescription | null;
  schedule: ScheduleDescription;
  scheduleActiveNow: boolean | null;
  text: string;
}

export const LIMITS: Limits = {
  maxRules: MAX_RULES,
  maxText: MAX_TEXT,
  maxName: MAX_NAME,
  minCooldown: MIN_COOLDOWN,
  maxCooldown: MAX_COOLDOWN,
  minWait: MIN_WAIT,
  maxWait: MAX_WAIT,
  maxBefore: MAX_BEFORE
};

export function defaults(): Config {
  return {enabled: false, author: '', timeZone: '', cooldownHours: DEFAULT_COOLDOWN, rules: []};
}

function isMissing(value: unknown): value is undefined | null {
  return value === undefined || value === null;
}

function isObject(value: unknown): value is Loose {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function newId(taken: string[]): string {
  let id: string;
  do {
    id = Date.now().toString(ID_RADIX) + Math.random().toString(ID_RADIX).slice(ID_SUFFIX_START, ID_SUFFIX_END);
  } while (taken.includes(id));
  return id;
}

function numberOr(value: unknown, fallback: number): number {
  return isMissing(value) || value === '' ? fallback : Number(value);
}

function isBetween(value: number, min: number, max: number): boolean {
  return Number.isInteger(value) && value >= min && value <= max;
}

function waitProblem(wait: Wait, name: string): Failure | null {
  if (!WAIT_TYPES.includes(wait.type) || wait.field.length > MAX_FIELD) {
    return failure('waitInvalid', {name});
  }
  if (!isBetween(wait.hours, MIN_WAIT, MAX_WAIT)) {
    return failure('waitHoursInvalid', {name, min: MIN_WAIT, max: MAX_WAIT});
  }
  if (!isBetween(wait.before, 0, MAX_BEFORE)) {
    return failure('waitBeforeInvalid', {name, max: MAX_BEFORE});
  }
  if (wait.type === 'sla' && !wait.field) {
    return failure('waitFieldRequired', {name});
  }
  return null;
}

function normalizeWait(input: unknown, required: boolean, name: string): Wait {
  const source = (input || {}) as Loose;
  const wait: Wait = {
    type: (isMissing(source.type) ? 'hours' : source.type) as WaitType,
    hours: numberOr(source.hours, DEFAULT_WAIT),
    field: typeof source.field === 'string' ? source.field.trim() : '',
    before: numberOr(source.before, 0)
  };
  const problem = waitProblem(wait, name);
  if (!problem) {
    return wait;
  }
  if (required) {
    throw problem;
  }
  return {type: 'hours', hours: DEFAULT_WAIT, field: '', before: 0};
}

function normalizeRule(input: unknown, index: number, taken: string[]): Rule {
  const source = (input || {}) as Loose;
  const name = typeof source.name === 'string' ? source.name.trim() : '';
  if (!name) {
    throw failure('ruleNameRequired', {index: index + 1});
  }
  if (name.length > MAX_NAME) {
    throw failure('ruleNameTooLong', {name: name.slice(0, MAX_NAME), max: MAX_NAME});
  }
  const text = typeof source.text === 'string' ? source.text.trim() : '';
  if (!text) {
    throw failure('ruleTextRequired', {name});
  }
  if (text.length > MAX_TEXT) {
    throw failure('ruleTextTooLong', {name, max: MAX_TEXT});
  }
  const trigger = isMissing(source.trigger) ? 'created' : source.trigger;
  if (!TRIGGERS.includes(trigger as Trigger)) {
    throw failure('triggerInvalid', {name});
  }
  const id = typeof source.id === 'string' && RULE_ID.test(source.id) && !taken.includes(source.id)
    ? source.id
    : newId(taken);
  taken.push(id);
  return {
    id,
    name,
    enabled: source.enabled !== false,
    trigger: trigger as Trigger,
    wait: normalizeWait(source.wait, trigger === FOLLOW_UP, name),
    schedule: schedule.normalize(source.schedule, {name}),
    text
  };
}

function tryRule(input: unknown, index: number, taken: string[]): Rule | null {
  try {
    return normalizeRule(input, index, taken);
  } catch {
    return null;
  }
}

export function normalize(input: unknown): Config {
  if (!isObject(input)) {
    throw failure('invalidBody');
  }
  const source = input;
  const enabled = source.enabled === true;
  const author = typeof source.author === 'string' ? source.author.trim() : '';
  const timeZone = typeof source.timeZone === 'string' ? source.timeZone.trim() : '';
  const cooldownHours = numberOr(source.cooldownHours, DEFAULT_COOLDOWN);
  if (enabled && !author) {
    throw failure('authorRequired');
  }
  if (timeZone && !TIME_ZONE.test(timeZone)) {
    throw failure('timeZoneInvalid', {timeZone});
  }
  if (enabled && !timeZone) {
    throw failure('timeZoneRequired');
  }
  if (!isBetween(cooldownHours, MIN_COOLDOWN, MAX_COOLDOWN)) {
    throw failure('cooldownInvalid', {min: MIN_COOLDOWN, max: MAX_COOLDOWN});
  }
  const rules: unknown[] = Array.isArray(source.rules) ? source.rules : [];
  if (rules.length > MAX_RULES) {
    throw failure('tooManyRules', {max: MAX_RULES});
  }
  const taken: string[] = [];
  return {
    enabled,
    author,
    timeZone,
    cooldownHours,
    rules: rules.map((rule, index) => normalizeRule(rule, index, taken))
  };
}

export function parse(value: unknown): Config {
  if (!value || typeof value !== 'string') {
    return defaults();
  }
  let stored: unknown;
  try {
    stored = JSON.parse(value);
  } catch {
    return defaults();
  }
  if (!isObject(stored)) {
    return defaults();
  }
  const base = defaults();
  const taken: string[] = [];
  const candidates: unknown[] = Array.isArray(stored.rules) ? stored.rules : [];
  const rules = candidates.slice(0, MAX_RULES)
    .map((rule, index) => tryRule(rule, index, taken))
    .filter((rule): rule is Rule => rule !== null);
  const cooldownHours = Number(stored.cooldownHours);
  return {
    enabled: stored.enabled === true,
    author: typeof stored.author === 'string' ? stored.author : base.author,
    timeZone: typeof stored.timeZone === 'string' && TIME_ZONE.test(stored.timeZone) ? stored.timeZone : base.timeZone,
    cooldownHours: isBetween(cooldownHours, MIN_COOLDOWN, MAX_COOLDOWN) ? cooldownHours : base.cooldownHours,
    rules
  };
}

function matches(rule: Rule, trigger: Trigger): boolean {
  return rule.trigger === trigger || (rule.trigger === 'both' && trigger !== FOLLOW_UP);
}

export function match(config: Config, trigger: Trigger, local: unknown): Rule | null {
  return config.rules.find((rule) => rule.enabled && matches(rule, trigger) && schedule.isActive(rule.schedule, local)) ?? null;
}

export function hasFollowUp(config: Config): boolean {
  return config.rules.some((rule) => rule.enabled && rule.trigger === FOLLOW_UP);
}

export function followUps(config: Config, local: unknown): Rule[] {
  return config.rules.filter((rule) => rule.enabled && rule.trigger === FOLLOW_UP && schedule.isActive(rule.schedule, local));
}

export function matchFollowUp(config: Config, local: unknown, isDue: (rule: Rule) => boolean): Rule | null {
  return followUps(config, local).find(isDue) ?? null;
}

export function findRule(config: Config, id: string): Rule | null {
  return config.rules.find((rule) => rule.id === id) ?? null;
}

export function findRuleByReference(config: Config, reference: unknown): Rule | null {
  const text = String(isMissing(reference) ? '' : reference).trim();
  if (!text) {
    return null;
  }
  const wanted = text.toLowerCase();
  return config.rules.find((rule) => rule.id === text) ?? config.rules.find((rule) => rule.name.toLowerCase() === wanted) ?? null;
}

function pick(value: unknown, fallback: unknown): unknown {
  return isMissing(value) ? fallback : value;
}

export function saveRule(config: Config, existing: Rule | null, changes: RuleChanges, position?: unknown): SavedRule {
  const current: Partial<Rule> = existing ?? {};
  const rule: Loose = {
    id: current.id,
    name: pick(changes.name, current.name),
    enabled: pick(changes.enabled, existing ? current.enabled : true),
    trigger: pick(changes.trigger, current.trigger),
    wait: pick(changes.wait, current.wait),
    schedule: pick(changes.schedule, current.schedule),
    text: pick(changes.text, current.text)
  };
  let rules: Array<Rule | Loose> = config.rules.slice();
  const index = existing ? rules.findIndex((entry) => entry.id === existing.id) : -1;
  if (index === -1) {
    rules.push(rule);
  } else {
    rules[index] = rule;
  }
  if (position === 'first' || position === 'last') {
    rules = rules.filter((entry) => entry !== rule);
    if (position === 'first') {
      rules.unshift(rule);
    } else {
      rules.push(rule);
    }
  }
  const target = rules.indexOf(rule);
  const result = normalize({...config, rules});
  return {config: result, rule: result.rules[target]};
}

export function setRuleEnabled(config: Config, existing: Rule, enabled: unknown): SavedRule {
  return saveRule(config, existing, {enabled: enabled === true}, null);
}

function describeSchedule(value: Schedule): ScheduleDescription {
  if (value.type === 'period') {
    return {type: value.type, from: value.from || null, to: value.to || null};
  }
  if (value.type === 'outsideHours') {
    return {type: value.type, businessDays: value.days, businessHoursStart: value.start, businessHoursEnd: value.end};
  }
  return {type: value.type};
}

function describeWait(rule: Rule): WaitDescription | null {
  if (rule.trigger !== FOLLOW_UP) {
    return null;
  }
  return rule.wait.type === 'sla'
    ? {type: rule.wait.type, slaField: rule.wait.field, minutesBefore: rule.wait.before}
    : {type: rule.wait.type, hours: rule.wait.hours};
}

export function describeRule(rule: Rule, position: number, local?: unknown): RuleDescription {
  return {
    id: rule.id,
    name: rule.name,
    position,
    enabled: rule.enabled,
    trigger: rule.trigger,
    wait: describeWait(rule),
    schedule: describeSchedule(rule.schedule),
    scheduleActiveNow: local ? schedule.isActive(rule.schedule, local) : null,
    text: rule.text
  };
}
