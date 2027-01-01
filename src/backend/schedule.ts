import type {Schedule, ScheduleType} from '../shared/types';
import {failure} from './errors';
import type {Params} from './errors';

const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):([0-5]\d)$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DEFAULT_DAYS = [1, 2, 3, 4, 5];
const DEFAULT_START = '09:00';
const DEFAULT_END = '17:00';
const CLOCK_TOLERANCE_MINUTES = 7;
const MINUTES_PER_HOUR = 60;
const MILLISECONDS_PER_MINUTE = 60000;
const DAYS_PER_WEEK = 7;

export const TYPES: ScheduleType[] = ['always', 'period', 'outsideHours'];

export interface LocalTime {
  weekday: number;
  minutes: number;
}

function parts(pattern: RegExp, value: string): number[] {
  const match = pattern.exec(value);
  if (!match) {
    throw new TypeError('Unexpected time value: ' + value);
  }
  return match.slice(1).map(Number);
}

export function isTime(value: unknown): value is string {
  return typeof value === 'string' && TIME.test(value);
}

function toMinutes(value: string): number {
  const [hours, minutes] = parts(TIME, value);
  return hours * MINUTES_PER_HOUR + minutes;
}

export function parseLocal(value: unknown): LocalTime | null {
  const match = typeof value === 'string' ? LOCAL.exec(value) : null;
  if (!match) {
    return null;
  }
  const [year, month, day, hours, minutes] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return {
    weekday: date.getUTCDay() || DAYS_PER_WEEK,
    minutes: hours * MINUTES_PER_HOUR + minutes
  };
}

function toEpochMinutes(value: string): number {
  const [year, month, day, hours, minutes] = parts(LOCAL, value);
  return Date.UTC(year, month - 1, day, hours, minutes) / MILLISECONDS_PER_MINUTE;
}

export function isSameMoment(local: unknown, other: unknown): boolean {
  if (typeof local !== 'string' || typeof other !== 'string' || !parseLocal(local) || !parseLocal(other)) {
    return false;
  }
  return Math.abs(toEpochMinutes(local) - toEpochMinutes(other)) <= CLOCK_TOLERANCE_MINUTES;
}

function normalizeDays(value: unknown): number[] {
  if (!Array.isArray(value)) {
    return DEFAULT_DAYS.slice();
  }
  const days: number[] = [];
  value.forEach((entry: unknown) => {
    const day = Number(entry);
    if (Number.isInteger(day) && day >= 1 && day <= DAYS_PER_WEEK && !days.includes(day)) {
      days.push(day);
    }
  });
  return days.sort((a, b) => a - b);
}

function isType(value: unknown): value is ScheduleType {
  return TYPES.includes(value as ScheduleType);
}

export function normalize(input: unknown, params?: Params): Schedule {
  const source = (input || {}) as Record<string, unknown>;
  const type = source.type === undefined || source.type === null ? 'always' : source.type;
  if (!isType(type)) {
    throw failure('scheduleInvalid', params);
  }
  const result: Schedule = {
    type,
    from: typeof source.from === 'string' ? source.from.trim() : '',
    to: typeof source.to === 'string' ? source.to.trim() : '',
    days: normalizeDays(source.days),
    start: isTime(source.start) ? source.start : DEFAULT_START,
    end: isTime(source.end) ? source.end : DEFAULT_END
  };
  if (type === 'period') {
    if (!result.from && !result.to) {
      throw failure('periodRequired', params);
    }
    if ((result.from && !parseLocal(result.from)) || (result.to && !parseLocal(result.to))) {
      throw failure('periodInvalid', params);
    }
    if (result.from && result.to && result.from >= result.to) {
      throw failure('periodOrder', params);
    }
  } else {
    result.from = parseLocal(result.from) ? result.from : '';
    result.to = parseLocal(result.to) ? result.to : '';
  }
  if (type === 'outsideHours') {
    if (!isTime(source.start) || !isTime(source.end)) {
      throw failure('hoursInvalid', params);
    }
    if (toMinutes(result.start) >= toMinutes(result.end)) {
      throw failure('hoursOrder', params);
    }
    if (result.days.length === 0) {
      throw failure('daysRequired', params);
    }
  } else if (toMinutes(result.start) >= toMinutes(result.end)) {
    result.start = DEFAULT_START;
    result.end = DEFAULT_END;
  }
  return result;
}

export function isActive(schedule: Schedule | null | undefined, local: unknown): boolean {
  const now = parseLocal(local);
  if (!now || !schedule || typeof local !== 'string') {
    return false;
  }
  if (schedule.type === 'always') {
    return true;
  }
  if (schedule.type === 'period') {
    return (!schedule.from || local >= schedule.from) && (!schedule.to || local < schedule.to);
  }
  if (schedule.type === 'outsideHours') {
    const open = schedule.days.includes(now.weekday)
      && now.minutes >= toMinutes(schedule.start)
      && now.minutes < toMinutes(schedule.end);
    return !open;
  }
  return false;
}
