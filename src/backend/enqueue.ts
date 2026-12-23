import {Issue} from '@jetbrains/youtrack-scripting-api/entities';
import type {IssueComment, User} from '@jetbrains/youtrack-scripting-api/entities';
import type {Config} from '../shared/types';
import * as common from './common';
import * as config from './config';
import * as queue from './queue';
import type {ReplyTrigger, State} from './queue';

const AUTOMATIC_WINDOW = 60000;

function addedComments(issue: Issue): IssueComment[] {
  const comments: IssueComment[] = [];
  const added = issue.comments.added;
  if (added) {
    added.forEach((comment) => {
      comments.push(comment);
    });
  }
  return comments;
}

function reportingCustomer(issue: Issue, authorLogin: string): User | null {
  const reporter = issue.reporter;
  return reporter && common.isCustomer(reporter, issue.project, authorLogin) ? reporter : null;
}

function replyingCustomer(issue: Issue, authorLogin: string): User | null {
  const reporterLogin = issue.reporter ? issue.reporter.login : null;
  const comment = addedComments(issue).find((entry) => {
    const author = entry.author;
    return common.isCustomer(author, issue.project, authorLogin)
      && (common.isReporter(author) || author.login === reporterLogin);
  });
  return comment ? comment.author : null;
}

function isAutomatic(comment: IssueComment, authorLogin: string, state: State): boolean {
  return comment.author.login === authorLogin
    && state.lastSentAt !== null
    && Math.abs(comment.created - state.lastSentAt) < AUTOMATIC_WINDOW;
}

function isPublic(comment: IssueComment): boolean {
  return comment.permittedGroups.isEmpty() && comment.permittedUsers.isEmpty();
}

function agentReplied(issue: Issue, authorLogin: string, state: State): boolean {
  return addedComments(issue).some((comment) => {
    const author = comment.author;
    return !!author && issue.project.isAgent(author) && isPublic(comment) && !isAutomatic(comment, authorLogin, state);
  });
}

function updateWaiting(issue: Issue, settings: Config, state: State, customer: User | null, now: number): State {
  if (issue.becomesResolved) {
    return queue.stopWaiting(state);
  }
  if (customer) {
    return config.hasFollowUp(settings) && queue.canFollowUp(state) ? queue.startWaiting(state, now) : state;
  }
  return agentReplied(issue, settings.author, state) ? queue.stopWaiting(state) : state;
}

function enqueueReply(issue: Issue, settings: Config, state: State, trigger: ReplyTrigger, customer: User, now: number): State {
  if (!queue.canEnqueue(state, trigger, now, settings.cooldownHours)) {
    return state;
  }
  const rule = config.match(settings, trigger, common.localTime(now, settings.timeZone));
  if (!rule) {
    return state;
  }
  const recent = common.readRecent(customer, now);
  if (!queue.canReplyTo(recent)) {
    console.log(common.LOG_PREFIX + 'no automatic reply in ' + issue.id + ': the customer reached the hourly limit');
    return state;
  }
  common.writeRecent(customer, recent, now);
  return queue.enqueue(state, rule.id, trigger, now);
}

function hasAddedComments(issue: Issue): boolean {
  const added = issue.comments.added;
  return !!added && added.isNotEmpty();
}

export const rule = Issue.onChange({
  title: 'Queue automatic replies for helpdesk tickets',
  guard: (ctx) => {
    const issue = ctx.issue;
    return issue.isReported
      && (issue.becomesReported || issue.becomesResolved || hasAddedComments(issue))
      && common.isHelpdesk(issue.project);
  },
  action: (ctx) => {
    const issue = ctx.issue;
    const settings = common.readConfig(issue.project);
    if (!settings.enabled || settings.rules.length === 0) {
      return;
    }
    const trigger: ReplyTrigger = issue.becomesReported ? 'created' : 'reply';
    const customer = trigger === 'created'
      ? reportingCustomer(issue, settings.author)
      : replyingCustomer(issue, settings.author);
    const now = Date.now();
    const state = common.readState(issue);
    const waited = updateWaiting(issue, settings, state, customer, now);
    const next = customer ? enqueueReply(issue, settings, waited, trigger, customer, now) : waited;
    if (next !== state) {
      common.writeState(issue, next);
    }
  },
  requirements: {}
});
