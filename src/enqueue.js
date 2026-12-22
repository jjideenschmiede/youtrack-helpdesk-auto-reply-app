const entities = require('@jetbrains/youtrack-scripting-api/entities');
const common = require('./common');
const config = require('./config');
const queue = require('./queue');

function reportingCustomer(issue, authorLogin) {
  return common.isCustomer(issue.reporter, issue.project, authorLogin) ? issue.reporter : null;
}

function replyingCustomer(issue, authorLogin) {
  const reporterLogin = issue.reporter ? issue.reporter.login : null;
  let customer = null;
  issue.comments.added.forEach((comment) => {
    const author = comment.author;
    if (!customer && common.isCustomer(author, issue.project, authorLogin)
      && (common.isReporter(author) || author.login === reporterLogin)) {
      customer = author;
    }
  });
  return customer;
}

exports.rule = entities.Issue.onChange({
  title: 'Queue automatic replies for helpdesk tickets',
  guard: (ctx) => {
    const issue = ctx.issue;
    return issue.isReported
      && (issue.becomesReported || issue.comments.added.isNotEmpty())
      && common.isHelpdesk(issue.project);
  },
  action: (ctx) => {
    const issue = ctx.issue;
    const settings = common.readConfig(issue.project);
    if (!settings.enabled || settings.rules.length === 0) {
      return;
    }
    const trigger = issue.becomesReported ? 'created' : 'reply';
    const customer = trigger === 'created'
      ? reportingCustomer(issue, settings.author)
      : replyingCustomer(issue, settings.author);
    if (!customer) {
      return;
    }
    const now = Date.now();
    const state = common.readState(issue);
    if (!queue.canEnqueue(state, trigger, now, settings.cooldownHours)) {
      return;
    }
    const rule = config.match(settings, trigger, common.localTime(now, settings.timeZone));
    if (!rule) {
      return;
    }
    const recent = common.readRecent(customer, now);
    if (!queue.canReplyTo(recent)) {
      console.log(common.LOG_PREFIX + 'no automatic reply in ' + issue.id + ': the customer reached the hourly limit');
      return;
    }
    common.writeRecent(customer, recent, now);
    common.writeState(issue, queue.enqueue(state, rule.id, trigger, now));
  },
  requirements: {}
});
