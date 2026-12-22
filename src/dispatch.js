const entities = require('@jetbrains/youtrack-scripting-api/entities');
const common = require('./common');
const config = require('./config');
const errors = require('./errors');
const i18n = require('./i18n');
const queue = require('./queue');
const template = require('./template');

const NO_ISSUES = 'created: 1970-01-01';
const MAX_ISSUES_PER_RUN = 50;

function pendingQuery() {
  const ids = [];
  const pending = entities.Issue.findByExtensionProperties({autoReplyPending: true}).values();
  for (let item = pending.next(); !item.done; item = pending.next()) {
    ids.push(item.value.id);
    if (ids.length === MAX_ISSUES_PER_RUN) {
      break;
    }
  }
  return ids.length > 0 ? 'issue id: ' + ids.join(', ') : NO_ISSUES;
}

function send(issue, settings, pending) {
  const project = issue.project;
  const rule = config.findRule(settings, pending.ruleId);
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

function dispatch(issue, now) {
  const state = common.readState(issue);
  if (!state.pending) {
    common.writeState(issue, state);
    return;
  }
  const project = issue.project;
  const settings = common.readConfig(project);
  if (!common.isHelpdesk(project) || !settings.enabled) {
    common.writeState(issue, queue.drop(state));
    return;
  }
  try {
    send(issue, settings, state.pending);
    common.writeState(issue, queue.markSent(state, now));
    common.recordSent(project, issue, now);
  } catch (e) {
    const reason = i18n.errorMessage('en', e);
    console.error(common.LOG_PREFIX + 'automatic reply in ' + issue.id + ' failed: ' + (i18n.isKnown(e) ? reason : errors.describe(e)));
    common.writeState(issue, queue.drop(state));
    common.recordError(project, issue, reason, now);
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
