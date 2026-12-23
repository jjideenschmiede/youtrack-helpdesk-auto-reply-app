const MINUTE = 60000;
const HOUR = 3600000;
const TRIGGERS = ['created', 'reply'];
const MAX_PER_CUSTOMER = 5;
const CUSTOMER_WINDOW = HOUR;
const MAX_FOLLOW_UPS = 5;
const MAX_WAITING = 31 * 24 * HOUR;

function empty() {
  return {pending: null, waiting: null, lastSentAt: null, sent: 0, followUps: 0};
}

function isPending(entry) {
  return !!entry && typeof entry.ruleId === 'string' && TRIGGERS.indexOf(entry.trigger) !== -1 && typeof entry.at === 'number';
}

function count(value) {
  return Number.isInteger(value) && value > 0 ? value : 0;
}

function parse(value) {
  if (!value) {
    return empty();
  }
  try {
    const stored = JSON.parse(value);
    if (!stored || typeof stored !== 'object') {
      return empty();
    }
    return {
      pending: isPending(stored.pending) ? {ruleId: stored.pending.ruleId, trigger: stored.pending.trigger, at: stored.pending.at} : null,
      waiting: stored.waiting && typeof stored.waiting.since === 'number' ? {since: stored.waiting.since} : null,
      lastSentAt: typeof stored.lastSentAt === 'number' ? stored.lastSentAt : null,
      sent: count(stored.sent),
      followUps: count(stored.followUps)
    };
  } catch {
    return empty();
  }
}

function serialize(state) {
  return state.pending || state.waiting || state.lastSentAt !== null || state.sent > 0 ? JSON.stringify(state) : null;
}

function canEnqueue(state, trigger, now, cooldownHours) {
  if (state.pending) {
    return false;
  }
  if (trigger === 'created') {
    return state.sent === 0;
  }
  return state.lastSentAt === null || now - state.lastSentAt >= cooldownHours * HOUR;
}

function enqueue(state, ruleId, trigger, now) {
  return Object.assign({}, state, {pending: {ruleId: ruleId, trigger: trigger, at: now}});
}

function markSent(state, now) {
  return Object.assign({}, state, {pending: null, lastSentAt: now, sent: state.sent + 1});
}

function drop(state) {
  return Object.assign({}, state, {pending: null});
}

function canFollowUp(state) {
  return state.followUps < MAX_FOLLOW_UPS;
}

function startWaiting(state, now) {
  return state.waiting ? state : Object.assign({}, state, {waiting: {since: now}});
}

function stopWaiting(state) {
  return state.waiting ? Object.assign({}, state, {waiting: null}) : state;
}

function isExpired(waiting, now) {
  return now - waiting.since > MAX_WAITING;
}

function dueAt(waiting, wait, deadline) {
  if (wait.type === 'sla') {
    return typeof deadline === 'number' ? deadline - wait.before * MINUTE : null;
  }
  return waiting.since + wait.hours * HOUR;
}

function markFollowedUp(state, now) {
  return Object.assign({}, state, {waiting: null, lastSentAt: now, sent: state.sent + 1, followUps: state.followUps + 1});
}

function parseRecent(value, now) {
  let stored = null;
  try {
    stored = JSON.parse(value || 'null');
  } catch {
    stored = null;
  }
  if (!Array.isArray(stored)) {
    return [];
  }
  return stored
    .filter((entry) => typeof entry === 'number' && entry <= now && now - entry < CUSTOMER_WINDOW)
    .slice(-MAX_PER_CUSTOMER);
}

function canReplyTo(recent) {
  return recent.length < MAX_PER_CUSTOMER;
}

function addRecent(recent, now) {
  return JSON.stringify(recent.concat(now).slice(-MAX_PER_CUSTOMER));
}

module.exports = {
  LIMITS: {maxPerCustomer: MAX_PER_CUSTOMER, customerWindow: CUSTOMER_WINDOW, maxFollowUps: MAX_FOLLOW_UPS, maxWaiting: MAX_WAITING},
  addRecent: addRecent,
  canEnqueue: canEnqueue,
  canFollowUp: canFollowUp,
  canReplyTo: canReplyTo,
  drop: drop,
  dueAt: dueAt,
  empty: empty,
  enqueue: enqueue,
  isExpired: isExpired,
  markFollowedUp: markFollowedUp,
  markSent: markSent,
  parse: parse,
  parseRecent: parseRecent,
  serialize: serialize,
  startWaiting: startWaiting,
  stopWaiting: stopWaiting
};
