import {Project} from '@jetbrains/youtrack-scripting-api/entities';
import type {User} from '@jetbrains/youtrack-scripting-api/entities';
import type {AITool, AIToolAnnotations} from '@jetbrains/youtrack-scripting-api/ai-tools';
import type {Config, Rule} from '../shared/types';
import * as common from './common';
import * as config from './config';
import type {RuleDescription} from './config';
import {describe as describeError, failure} from './errors';
import * as i18n from './i18n';
import type {Language} from './i18n';
import type {ReplyTrigger} from './queue';

export type Tool = AITool & {
  annotations: AIToolAnnotations & {openWorldHint?: boolean};
};

export interface ToolContext {
  readonly currentUser?: User | null;
  readonly arguments?: Record<string, unknown> | null;
}

export interface Description {
  project: {key: string; name: string};
  enabled: boolean;
  replyAs: string | null;
  timeZone: string | null;
  localTime: string | null;
  cooldownHours: number;
  rules: RuleDescription[];
  answersNow: {newTicket: string | null; customerReply: string | null};
  sent: number;
  lastError: string | null;
  lastErrorTicket: string | null;
  updatedBy: string | null;
  aiAssisted: boolean;
}

function language(ctx: ToolContext): Language {
  return i18n.normalizeLanguage(ctx.currentUser && ctx.currentUser.language);
}

export function run<T>(ctx: ToolContext, action: (lang: Language) => T): T {
  const lang = language(ctx);
  try {
    return action(lang);
  } catch (e) {
    if (!i18n.isKnown(e)) {
      console.error(common.LOG_PREFIX + 'tool failed: ' + describeError(e));
    }
    throw new Error(i18n.errorMessage(lang, e));
  }
}

function findProject(value: unknown): Project | null {
  const text = String(value || '').trim();
  if (!text) {
    return null;
  }
  try {
    return Project.findByKey(text) || Project.findByKey(text.toUpperCase()) || Project.findByName(text);
  } catch {
    return null;
  }
}

export function requireProject(ctx: ToolContext, value: unknown): Project {
  const project = findProject(value);
  const user = ctx.currentUser;
  if (!project || !user) {
    throw failure('projectNotFound', {project: String(value || '')});
  }
  if (!common.canManage(user, project)) {
    if (!user.hasPermission('READ_ISSUE', project)) {
      throw failure('projectNotFound', {project: String(value || '')});
    }
    throw failure('manageDenied');
  }
  if (!common.isHelpdesk(project)) {
    throw failure('notHelpdesk');
  }
  return project;
}

export function requireRule(project: Project, settings: Config, value: unknown): Rule {
  const rule = config.findRuleByReference(settings, value);
  if (!rule) {
    throw failure('ruleNotFound', {rule: String(value || ''), project: project.key});
  }
  return rule;
}

function localNow(settings: Config): string | null {
  if (!settings.timeZone) {
    return null;
  }
  try {
    return common.localTime(Date.now(), settings.timeZone);
  } catch {
    return null;
  }
}

function describeRules(settings: Config): RuleDescription[] {
  const local = localNow(settings);
  return settings.rules.map((rule, index) => config.describeRule(rule, index + 1, local));
}

function describeAnswer(settings: Config, trigger: ReplyTrigger): string | null {
  const local = localNow(settings);
  const rule = settings.enabled && local ? config.match(settings, trigger, local) : null;
  return rule ? rule.name : null;
}

export function describe(project: Project): Description {
  const settings = common.readConfig(project);
  const status = common.readStatus(project);
  const updated = common.readUpdate(project);
  return {
    project: {key: project.key, name: project.name},
    enabled: settings.enabled,
    replyAs: settings.author || null,
    timeZone: settings.timeZone || null,
    localTime: localNow(settings),
    cooldownHours: settings.cooldownHours,
    rules: describeRules(settings),
    answersNow: {
      newTicket: describeAnswer(settings, 'created'),
      customerReply: describeAnswer(settings, 'reply')
    },
    sent: status.sent,
    lastError: status.lastError || null,
    lastErrorTicket: status.lastError ? status.lastErrorIssue : null,
    updatedBy: updated ? updated.login : null,
    aiAssisted: updated ? updated.assisted : false
  };
}
