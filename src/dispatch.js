const entities = require('@jetbrains/youtrack-scripting-api/entities');
const common = require('./common');
const config = require('./config');
const errors = require('./errors');
const i18n = require('./i18n');
const queue = require('./queue');
const template = require('./template');

const NO_ISSUES = 'created: 1970-01-01';
const MAX_ISSUES_PER_RUN = 50;
const MAX_WAITING_PER_RUN = 500;

function collect(ids, properties, maxReads, accept) {
  const found = entities.Issue.findByExtensionProperties(properties).values();
  let reads = 0;
  while (ids.length < MAX_ISSUES_PER_RUN && reads < maxReads) {
    const item = found.next();
    if (item.done) {
      break;
    }
    reads++;
    if (ids.indexOf(item.value.id) === -1 && accept(item.value)) {
      ids.push(item.value.id);
    }
  }
}

function deadline(issue, field) {
  try {
    const value = issue.fields[field];
    return typeof value === 'number' ? value : null;
  } catch {
    return null;
  }
}

function followUpRule(issue, settings, waiting, now) {
  return config.matchFollowUp(settings, common.localTime(now, settings.timeZone), (rule) => {
    const due = queue.dueAt(waiting, rule.wait, rule.wait.type === 'sla' ? deadline(issue, rule.wait.field) : null);
    return due !== null && now >= due;
  });
}

function canFollowUp(issue, settings, state, now) {
  return common.isHelpdesk(issue.project) && settings.enabled && !issue.isResolved
    && queue.canFollowUp(state) && !queue.isExpired(state.waiting, now);
}

function needsRun(issue, now) {
  const state = common.readState(issue);
  if (!state.waiting) {
    return true;
  }
  const settings = common.readConfig(issue.project);
  return !canFollowUp(issue, settings, state, now) || !!followUpRule(issue, settings, state.waiting, now);
}

function pendingQuery() {
  const ids = [];
  const now = Date.now();
  collect(ids, {autoReplyPending: true}, MAX_ISSUES_PER_RUN, () => true);
  collect(ids, {autoReplyWaiting: true}, MAX_WAITING_PER_RUN, (issue) => needsRun(issue, now));
  return ids.length > 0 ? 'issue id: ' + ids.join(', ') : NO_ISSUES;
}

function send(issue, settings, rule) {
  const project = issue.project;
  if (!rule || !rule.enabled) {
    throw errors.failure('ruleUnavailable');
  }
  const author = common.resolveAuthor(settings.author, project);
  const reporter = issue.reporter;
  const comment = issue.addComment(template.render(rule.text, {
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

function deliver(issue, settings, rule, sent, failed, now) {
  const project = issue.project;
  try {
    send(issue, settings, rule);
    common.writeState(issue, sent);
    common.recordSent(project, issue, now);
  } catch (e) {
    const reason = i18n.errorMessage('en', e);
    console.error(common.LOG_PREFIX + 'automatic reply in ' + issue.id + ' failed: ' + (i18n.isKnown(e) ? reason : errors.describe(e)));
    common.writeState(issue, failed);
    common.recordError(project, issue, reason, now);
  }
}

function reply(issue, state, now) {
  const project = issue.project;
  const settings = common.readConfig(project);
  if (!common.isHelpdesk(project) || !settings.enabled) {
    common.writeState(issue, queue.drop(state));
    return;
  }
  deliver(issue, settings, config.findRule(settings, state.pending.ruleId), queue.markSent(state, now), queue.drop(state), now);
}

function followUp(issue, state, now) {
  const settings = common.readConfig(issue.project);
  if (!canFollowUp(issue, settings, state, now)) {
    common.writeState(issue, queue.stopWaiting(state));
    return;
  }
  const rule = followUpRule(issue, settings, state.waiting, now);
  if (rule) {
    deliver(issue, settings, rule, queue.markFollowedUp(state, now), queue.stopWaiting(state), now);
  }
}

function dispatch(issue, now) {
  const state = common.readState(issue);
  if (state.pending) {
    reply(issue, state, now);
  } else if (state.waiting) {
    followUp(issue, state, now);
  } else {
    common.writeState(issue, state);
  }
}

exports.rule = entities.Issue.onSchedule({
  title: 'Send automatic replies in helpdesk tickets',
  cron: '0 * * * * ?',
  search: pendingQuery,
  action: (ctx) => {
    dispatch(ctx.issue, Date.now());
  },
  requirements: {}
});
