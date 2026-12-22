const HOUR = 3600000;
const TRIGGERS = ['created', 'reply'];

function empty() {
  return {pending: null, lastSentAt: null, sent: 0};
}

function isPending(entry) {
  return !!entry && typeof entry.ruleId === 'string' && TRIGGERS.indexOf(entry.trigger) !== -1 && typeof entry.at === 'number';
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
      lastSentAt: typeof stored.lastSentAt === 'number' ? stored.lastSentAt : null,
      sent: Number.isInteger(stored.sent) && stored.sent > 0 ? stored.sent : 0
    };
  } catch {
    return empty();
  }
}

function serialize(state) {
  return state.pending || state.lastSentAt !== null || state.sent > 0 ? JSON.stringify(state) : null;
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
  return {pending: {ruleId: ruleId, trigger: trigger, at: now}, lastSentAt: state.lastSentAt, sent: state.sent};
}

function markSent(state, now) {
  return {pending: null, lastSentAt: now, sent: state.sent + 1};
}

function drop(state) {
  return {pending: null, lastSentAt: state.lastSentAt, sent: state.sent};
}

module.exports = {
  canEnqueue: canEnqueue,
  drop: drop,
  empty: empty,
  enqueue: enqueue,
  markSent: markSent,
  parse: parse,
  serialize: serialize
};
