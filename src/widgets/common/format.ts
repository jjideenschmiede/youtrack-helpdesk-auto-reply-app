import {locale, t} from './i18n';
import type {Rule, Schedule} from './types';

const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const MONDAY = Date.UTC(2024, 0, 1);
const DAY = 86400000;

export const WEEK_DAYS = [1, 2, 3, 4, 5, 6, 7];

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

export function toLocalString(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function fromLocalString(value: string): Date | null {
  const match = LOCAL.exec(value);
  if (!match) {
    return null;
  }
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5]));
}

export function formatLocal(value: string): string {
  const date = fromLocalString(value);
  if (!date) {
    return value;
  }
  const sameYear = date.getFullYear() === new Date().getFullYear();
  const day = date.toLocaleDateString(locale, sameYear
    ? {day: 'numeric', month: 'short'}
    : {day: 'numeric', month: 'short', year: 'numeric'});
  const time = date.toLocaleTimeString(locale, {hour: '2-digit', minute: '2-digit'});
  return `${day}, ${time}`;
}

export function formatTimestamp(timestamp: number): string {
  return new Date(timestamp).toLocaleString(locale, {day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'});
}

export function dayName(day: number): string {
  return new Date(MONDAY + (day - 1) * DAY).toLocaleDateString(locale, {weekday: 'short', timeZone: 'UTC'}).replace(/\.$/, '');
}

function describeDays(days: number[]): string {
  const sorted = [...days].sort((a, b) => a - b);
  if (sorted.length === 0) {
    return '–';
  }
  const consecutive = sorted.every((day, index) => index === 0 || day === sorted[index - 1] + 1);
  if (consecutive && sorted.length > 2) {
    return `${dayName(sorted[0])}–${dayName(sorted[sorted.length - 1])}`;
  }
  return sorted.map(dayName).join(', ');
}

export function describeSchedule(schedule: Schedule): string {
  if (schedule.type === 'period') {
    if (schedule.from && schedule.to) {
      return t('summaryFromTo', {from: formatLocal(schedule.from), to: formatLocal(schedule.to)});
    }
    if (schedule.from) {
      return t('summaryFrom', {from: formatLocal(schedule.from)});
    }
    return schedule.to ? t('summaryTo', {to: formatLocal(schedule.to)}) : t('summaryPeriodOpen');
  }
  if (schedule.type === 'outsideHours') {
    return t('summaryOutside', {days: describeDays(schedule.days), start: schedule.start, end: schedule.end});
  }
  return t('summaryAlways');
}

export function describeTrigger(rule: Rule): string {
  if (rule.trigger === 'both') {
    return `${t('triggerCreated')}, ${t('triggerReply')}`;
  }
  if (rule.trigger !== 'unanswered') {
    return t(rule.trigger === 'created' ? 'triggerCreated' : 'triggerReply');
  }
  if (rule.wait.type === 'hours') {
    return t('summaryUnansweredHours', {hours: rule.wait.hours});
  }
  return rule.wait.before > 0
    ? t('summaryUnansweredSla', {minutes: rule.wait.before, field: rule.wait.field || '–'})
    : t('summaryUnansweredDeadline', {field: rule.wait.field || '–'});
}

export function localNow(timeZone: string, now: number): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || undefined,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(new Date(now));
    const pick = (type: string) => parts.find(part => part.type === type)?.value ?? '';
    return `${pick('year')}-${pick('month')}-${pick('day')}T${pick('hour')}:${pick('minute')}`;
  } catch {
    return '';
  }
}

function toMinutes(value: string): number {
  const match = TIME.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) : NaN;
}

export function isActive(schedule: Schedule, local: string): boolean {
  const match = LOCAL.exec(local);
  if (!match) {
    return false;
  }
  if (schedule.type === 'always') {
    return true;
  }
  if (schedule.type === 'period') {
    return (!!schedule.from || !!schedule.to)
      && (!schedule.from || local >= schedule.from)
      && (!schedule.to || local < schedule.to);
  }
  const weekday = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))).getUTCDay() || 7;
  const minutes = Number(match[4]) * 60 + Number(match[5]);
  const open = schedule.days.includes(weekday) && minutes >= toMinutes(schedule.start) && minutes < toMinutes(schedule.end);
  return !open;
}

export function timeZones(): string[] {
  const intl = Intl as unknown as {supportedValuesOf?: (key: string) => string[]};
  try {
    const zones = intl.supportedValuesOf ? intl.supportedValuesOf('timeZone') : [];
    return zones.includes('UTC') ? zones : ['UTC', ...zones];
  } catch {
    return ['UTC'];
  }
}

export function browserTimeZone(): string {
  try {
    return new Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}
