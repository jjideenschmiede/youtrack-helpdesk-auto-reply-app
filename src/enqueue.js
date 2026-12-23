const entities = require('@jetbrains/youtrack-scripting-api/entities');
const common = require('./common');
const config = require('./config');
const queue = require('./queue');

const AUTOMATIC_WINDOW = 60000;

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

function isAutomatic(comment, authorLogin, state) {
  return comment.author.login === authorLogin
    && state.lastSentAt !== null
    && Math.abs(comment.created - state.lastSentAt) < AUTOMATIC_WINDOW;
}

function isPublic(comment) {
  return comment.permittedGroups.isEmpty() && comment.permittedUsers.isEmpty();
}

function agentReplied(issue, authorLogin, state) {
  let replied = false;
  issue.comments.added.forEach((comment) => {
    const author = comment.author;
    if (!replied && author && issue.project.isAgent(author) && isPublic(comment) && !isAutomatic(comment, authorLogin, state)) {
      replied = true;
    }
  });
  return replied;
}

function updateWaiting(issue, settings, state, customer, now) {
  if (issue.becomesResolved) {
    return queue.stopWaiting(state);
  }
  if (customer) {
    return config.hasFollowUp(settings) && queue.canFollowUp(state) ? queue.startWaiting(state, now) : state;
  }
  return agentReplied(issue, settings.author, state) ? queue.stopWaiting(state) : state;
}

function enqueueReply(issue, settings, state, trigger, customer, now) {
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

exports.rule = entities.Issue.onChange({
  title: 'Queue automatic replies for helpdesk tickets',
  guard: (ctx) => {
    const issue = ctx.issue;
    return issue.isReported
      && (issue.becomesReported || issue.becomesResolved || issue.comments.added.isNotEmpty())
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
