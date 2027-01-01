import {Issue} from '@jetbrains/youtrack-scripting-api/entities';
import type {ExtensionPropertiesSearchQuery, Project} from '@jetbrains/youtrack-scripting-api/entities';
import type {Config, Rule} from '../shared/types';
import * as common from './common';
import * as config from './config';
import {describe, failure} from './errors';
import * as i18n from './i18n';
import * as queue from './queue';
import type {State, Waiting} from './queue';
import {render} from './template';

const NO_ISSUES = 'created: 1970-01-01';
const MAX_ISSUES_PER_RUN = 50;
const MAX_WAITING_PER_RUN = 500;

function collect(ids: string[], properties: ExtensionPropertiesSearchQuery, maxReads: number, accept: (issue: Issue) => boolean): void {
  const found = Issue.findByExtensionProperties(properties).values();
  let reads = 0;
  while (ids.length < MAX_ISSUES_PER_RUN && reads < maxReads) {
    const item = found.next();
    const issue = item.value;
    if (item.done || !issue) {
      break;
    }
    reads++;
    if (!ids.includes(issue.id) && accept(issue)) {
      ids.push(issue.id);
    }
  }
}

function deadline(issue: Issue, field: string): number | null {
  try {
    const value: unknown = (issue.fields as Record<string, unknown>)[field];
    return typeof value === 'number' ? value : null;
  } catch {
    return null;
  }
}

interface Desk {
  settings: Config;
  open: boolean;
  rules: Rule[] | null;
}

function isOpen(project: Project, settings: Config): boolean {
  return common.isHelpdesk(project) && settings.enabled;
}

function isDue(issue: Issue, rule: Rule, waiting: Waiting, now: number): boolean {
  const due = queue.dueAt(waiting, rule.wait, rule.wait.type === 'sla' ? deadline(issue, rule.wait.field) : null);
  return due !== null && now >= due;
}

function followUpRule(issue: Issue, settings: Config, waiting: Waiting, now: number): Rule | null {
  return config.matchFollowUp(settings, common.localTime(now, settings.timeZone), (rule) => isDue(issue, rule, waiting, now));
}

function canFollowUp(issue: Issue, open: boolean, state: State, waiting: Waiting, now: number): boolean {
  return open && !issue.isResolved && queue.canFollowUp(state) && !queue.isExpired(waiting, now);
}

function deskOf(desks: Map<string, Desk>, project: Project): Desk {
  const key: unknown = project.key;
  const known = typeof key === 'string' && key ? desks.get(key) : undefined;
  if (known) {
    return known;
  }
  const settings = common.readConfig(project);
  const desk: Desk = {settings, open: isOpen(project, settings), rules: null};
  if (typeof key === 'string' && key) {
    desks.set(key, desk);
  }
  return desk;
}

function needsRun(issue: Issue, desks: Map<string, Desk>, now: number): boolean {
  const state = common.readState(issue);
  const waiting = state.waiting;
  if (!waiting) {
    return true;
  }
  const desk = deskOf(desks, issue.project);
  if (!canFollowUp(issue, desk.open, state, waiting, now)) {
    return true;
  }
  if (!desk.rules) {
    desk.rules = config.followUps(desk.settings, common.localTime(now, desk.settings.timeZone));
  }
  return desk.rules.some((rule) => isDue(issue, rule, waiting, now));
}

function pendingQuery(): string {
  const ids: string[] = [];
  const desks = new Map<string, Desk>();
  const now = Date.now();
  collect(ids, {[common.PENDING]: true}, MAX_ISSUES_PER_RUN, () => true);
  collect(ids, {[common.WAITING]: true}, MAX_WAITING_PER_RUN, (issue) => needsRun(issue, desks, now));
  return ids.length > 0 ? 'issue id: ' + ids.join(', ') : NO_ISSUES;
}

function send(issue: Issue, settings: Config, rule: Rule | null): void {
  const project = issue.project;
  if (!rule || !rule.enabled) {
    throw failure('ruleUnavailable');
  }
  const author = common.resolveAuthor(settings.author, project);
  const reporter = issue.reporter;
  const comment = issue.addComment(render(rule.text, {
    ticketId: issue.id,
    summary: issue.summary,
    reporter: reporter ? reporter.visibleName : '',
    project: project.name
  }), author);
  if (!comment) {
    return;
  }
  try {
    comment.permittedGroups.clear();
    comment.permittedUsers.clear();
  } catch (e) {
    comment.delete();
    throw e;
  }
}

function deliver(issue: Issue, settings: Config, rule: Rule | null, sent: State, failed: State, now: number): void {
  const project = issue.project;
  try {
    send(issue, settings, rule);
    common.writeState(issue, sent);
    common.recordSent(project, issue, now);
  } catch (e) {
    const reason = i18n.errorMessage('en', e);
    console.error(common.LOG_PREFIX + 'automatic reply in ' + issue.id + ' failed: ' + (i18n.isKnown(e) ? reason : describe(e)));
    common.writeState(issue, failed);
    common.recordError(project, issue, reason, now);
  }
}

function reply(issue: Issue, state: State, ruleId: string, now: number): void {
  const project = issue.project;
  const settings = common.readConfig(project);
  if (!isOpen(project, settings)) {
    common.writeState(issue, queue.drop(state));
    return;
  }
  deliver(issue, settings, config.findRule(settings, ruleId), queue.markSent(state, now), queue.drop(state), now);
}

function followUp(issue: Issue, state: State, waiting: Waiting, now: number): void {
  const project = issue.project;
  const settings = common.readConfig(project);
  if (!canFollowUp(issue, isOpen(project, settings), state, waiting, now)) {
    common.writeState(issue, queue.stopWaiting(state));
    return;
  }
  const rule = followUpRule(issue, settings, waiting, now);
  if (rule) {
    deliver(issue, settings, rule, queue.markFollowedUp(state, now), queue.stopWaiting(state), now);
  }
}

function dispatch(issue: Issue, now: number): void {
  const state = common.readState(issue);
  if (state.pending) {
    reply(issue, state, state.pending.ruleId, now);
  } else if (state.waiting) {
    followUp(issue, state, state.waiting, now);
  } else {
    common.writeState(issue, state);
  }
}

export const rule = Issue.onSchedule({
  title: 'Send automatic replies in helpdesk tickets',
  cron: '0 * * * * ?',
  search: pendingQuery,
  action: (ctx) => {
    dispatch(ctx.issue, Date.now());
  },
  requirements: {}
});
