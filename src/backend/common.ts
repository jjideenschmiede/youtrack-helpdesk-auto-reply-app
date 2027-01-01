import {ProjectType, User, UserType} from '@jetbrains/youtrack-scripting-api/entities';
import type {BaseEntity, Issue, Project} from '@jetbrains/youtrack-scripting-api/entities';
import {format} from '@jetbrains/youtrack-scripting-api/date-time';
import type {Config, Status, Update} from '../shared/types';
import * as config from './config';
import {describe, failure} from './errors';
import * as i18n from './i18n';
import type {Language} from './i18n';
import * as queue from './queue';
import type {State} from './queue';
import * as schedule from './schedule';

export const LOG_PREFIX = 'helpdesk-auto-reply: ';

const LOCAL_FORMAT = 'yyyy-MM-dd\'T\'HH:mm';
const MAX_ERROR = 500;
const MAX_PARSED = 20;

export const CONFIG = 'autoReplyConfig';
export const STATUS = 'autoReplyStatus';
export const STATE = 'autoReplyState';
export const PENDING = 'autoReplyPending';
export const WAITING = 'autoReplyWaiting';
export const RECENT = 'autoReplyRecent';

export interface RequestContext {
  request: {
    json(): unknown;
    getParameter(name: string): string | null | undefined;
  };
  response: {
    json(data: unknown): void;
  };
}

interface Typed {
  typeName?: unknown;
}

function text(entity: BaseEntity, name: string): string {
  const value = entity.extensionProperties[name];
  return typeof value === 'string' ? value : '';
}

export function respond(ctx: RequestContext, produce: (lang: Language) => unknown): void {
  const lang = i18n.language(ctx);
  try {
    ctx.response.json(produce(lang));
  } catch (e) {
    if (!i18n.isKnown(e)) {
      console.error(LOG_PREFIX + 'request failed: ' + describe(e));
    }
    ctx.response.json({error: i18n.errorMessage(lang, e)});
  }
}

export function requestBody(ctx: RequestContext): Record<string, unknown> {
  try {
    return (ctx.request.json() || {}) as Record<string, unknown>;
  } catch {
    throw failure('invalidBody');
  }
}

function typeNameOf(type: Typed | null | undefined): string {
  return String((type && type.typeName) || '').toLowerCase();
}

export function isHelpdesk(project: Project | null | undefined): boolean {
  const current = typeNameOf(project && project.projectType);
  return !!current && current === typeNameOf(ProjectType.HELPDESK);
}

export function isReporter(user: User): boolean {
  try {
    const current = typeNameOf(user.type);
    return !!current && current === typeNameOf(UserType.REPORTER);
  } catch {
    return false;
  }
}

export function isCustomer(user: User | null | undefined, project: Project, authorLogin: string): boolean {
  if (!user || user.isSystem || user.login === 'guest' || user.login === authorLogin) {
    return false;
  }
  return !project.isAgent(user);
}

export function localTime(timestamp: number, timeZone?: string): string {
  return timeZone ? format(timestamp, LOCAL_FORMAT, timeZone) : format(timestamp, LOCAL_FORMAT);
}

export function checkTimeZone(timeZone: string, expectedLocal?: unknown): void {
  let local: string | null = null;
  try {
    local = localTime(Date.now(), timeZone);
  } catch {
    local = null;
  }
  if (!schedule.parseLocal(local) || (schedule.parseLocal(expectedLocal) && !schedule.isSameMoment(local, expectedLocal))) {
    throw failure('timeZoneInvalid', {timeZone});
  }
}

export function resolveAuthor(login: string, project: Project): User {
  if (!login) {
    throw failure('authorRequired');
  }
  const author = User.findByLogin(login);
  if (!author) {
    throw failure('authorNotFound', {login});
  }
  if (author.isBanned) {
    throw failure('authorBanned', {login});
  }
  if (isReporter(author) || !project.isAgent(author) || !author.hasPermission('CREATE_COMMENT', project)) {
    throw failure('authorNotAllowed', {login});
  }
  return author;
}

const parsed = new Map<string, Config>();

function freeze(value: Config): Config {
  value.rules.forEach((rule) => {
    Object.freeze(rule.schedule.days);
    Object.freeze(rule.schedule);
    Object.freeze(rule.wait);
    Object.freeze(rule);
  });
  Object.freeze(value.rules);
  return Object.freeze(value);
}

export function readConfig(project: Project): Config {
  const raw = text(project, CONFIG);
  let value = parsed.get(raw);
  if (!value) {
    if (parsed.size >= MAX_PARSED) {
      parsed.clear();
    }
    value = freeze(config.parse(raw));
    parsed.set(raw, value);
  }
  return value;
}

export function readRecent(user: User, now: number): number[] {
  return queue.parseRecent(user.extensionProperties[RECENT], now);
}

export function writeRecent(user: User, recent: number[], now: number): void {
  user.extensionProperties[RECENT] = queue.addRecent(recent, now);
}

export function readUpdate(project: Project): Update | null {
  let stored: Record<string, unknown> | null = null;
  try {
    stored = JSON.parse(text(project, CONFIG) || 'null') as Record<string, unknown> | null;
  } catch {
    stored = null;
  }
  if (!stored || typeof stored.updatedBy !== 'string' || !stored.updatedBy) {
    return null;
  }
  const user = User.findByLogin(stored.updatedBy);
  return {
    login: stored.updatedBy,
    name: user ? user.visibleName || user.login : stored.updatedBy,
    at: Number(stored.updatedAt) || null,
    assisted: stored.updatedAssisted === true
  };
}

export function readStatus(project: Project): Status {
  const empty: Status = {sent: 0, lastSentAt: null, lastSentIssue: null, lastError: null, lastErrorAt: null, lastErrorIssue: null};
  try {
    const stored: unknown = JSON.parse(text(project, STATUS) || 'null');
    return stored && typeof stored === 'object' ? Object.assign(empty, stored) : empty;
  } catch {
    return empty;
  }
}

export function clearError(project: Project): void {
  const status = readStatus(project);
  if (status.lastError) {
    status.lastError = null;
    status.lastErrorAt = null;
    status.lastErrorIssue = null;
    project.extensionProperties[STATUS] = JSON.stringify(status);
  }
}

export function saveConfig(project: Project, value: Config, user: User | null | undefined, assisted: boolean): void {
  const stored = {
    ...value,
    updatedBy: user ? user.login : '',
    updatedAt: Date.now(),
    ...(assisted ? {updatedAssisted: true} : {})
  };
  project.extensionProperties[CONFIG] = JSON.stringify(stored);
  clearError(project);
}

export function canManage(user: User | null | undefined, project: Project): boolean {
  return !!user && user.login !== 'guest' && user.hasPermission('UPDATE_PROJECT', project);
}

export function readState(issue: Issue): State {
  return queue.parse(issue.extensionProperties[STATE]);
}

function writeFlag(issue: Issue, name: string, value: boolean): void {
  if (!!issue.extensionProperties[name] !== value) {
    issue.extensionProperties[name] = value;
  }
}

export function writeState(issue: Issue, state: State): void {
  issue.extensionProperties[STATE] = queue.serialize(state);
  writeFlag(issue, PENDING, !!state.pending);
  writeFlag(issue, WAITING, !!state.waiting);
}

export function recordSent(project: Project, issue: Issue, now: number): void {
  const status = readStatus(project);
  status.sent = (Number(status.sent) || 0) + 1;
  status.lastSentAt = now;
  status.lastSentIssue = issue.id;
  project.extensionProperties[STATUS] = JSON.stringify(status);
}

export function recordError(project: Project, issue: Issue, message: unknown, now: number): void {
  const status = readStatus(project);
  status.lastError = String(message || '').slice(0, MAX_ERROR);
  status.lastErrorAt = now;
  status.lastErrorIssue = issue.id;
  project.extensionProperties[STATUS] = JSON.stringify(status);
}
