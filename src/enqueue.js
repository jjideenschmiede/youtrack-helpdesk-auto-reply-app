const entities = require('@jetbrains/youtrack-scripting-api/entities');
const common = require('./common');
const config = require('./config');
const queue = require('./queue');

function hasCustomerReply(issue, authorLogin) {
  const reporterLogin = issue.reporter ? issue.reporter.login : null;
  let found = false;
  issue.comments.added.forEach((comment) => {
    const author = comment.author;
    if (!found && common.isCustomer(author, issue.project, authorLogin)) {
      found = common.isReporter(author) || author.login === reporterLogin;
    }
  });
  return found;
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
    const relevant = trigger === 'created'
      ? common.isCustomer(issue.reporter, issue.project, settings.author)
      : hasCustomerReply(issue, settings.author);
    if (!relevant) {
      return;
    }
    const now = Date.now();
    const state = common.readState(issue);
    if (!queue.canEnqueue(state, trigger, now, settings.cooldownHours)) {
      return;
    }
    const rule = config.match(settings, trigger, common.localTime(now, settings.timeZone));
    if (rule) {
      common.writeState(issue, queue.enqueue(state, rule.id, trigger, now));
    }
  },
  requirements: {}
});
