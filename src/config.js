const errors = require('./errors');
const schedule = require('./schedule');

const MAX_RULES = 20;
const MAX_TEXT = 10000;
const MAX_NAME = 80;
const MIN_COOLDOWN = 1;
const MAX_COOLDOWN = 720;
const DEFAULT_COOLDOWN = 24;
const TRIGGERS = ['created', 'reply', 'both', 'unanswered'];
const FOLLOW_UP = 'unanswered';
const WAIT_TYPES = ['hours', 'sla'];
const MIN_WAIT = 1;
const MAX_WAIT = 720;
const DEFAULT_WAIT = 6;
const MAX_BEFORE = 1440;
const MAX_FIELD = 100;
const TIME_ZONE = /^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+)*$/;
const RULE_ID = /^[A-Za-z0-9_-]{1,40}$/;

function defaults() {
  return {enabled: false, author: '', timeZone: '', cooldownHours: DEFAULT_COOLDOWN, rules: []};
}

function newId(taken) {
  let id;
  do {
    id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  } while (taken.indexOf(id) !== -1);
  return id;
}

function numberOr(value, fallback) {
  return value === undefined || value === null || value === '' ? fallback : Number(value);
}

function isBetween(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max;
}

function normalizeWait(input, required, name) {
  const source = input || {};
  const wait = {
    type: source.type === undefined || source.type === null ? 'hours' : source.type,
    hours: numberOr(source.hours, DEFAULT_WAIT),
    field: typeof source.field === 'string' ? source.field.trim() : '',
    before: numberOr(source.before, 0)
  };
  const problem = waitProblem(wait, name);
  if (!problem) {
    return wait;
  }
  if (required) {
    throw problem;
  }
  return {type: 'hours', hours: DEFAULT_WAIT, field: '', before: 0};
}

function waitProblem(wait, name) {
  if (WAIT_TYPES.indexOf(wait.type) === -1 || wait.field.length > MAX_FIELD) {
    return errors.failure('waitInvalid', {name: name});
  }
  if (!isBetween(wait.hours, MIN_WAIT, MAX_WAIT)) {
    return errors.failure('waitHoursInvalid', {name: name, min: MIN_WAIT, max: MAX_WAIT});
  }
  if (!isBetween(wait.before, 0, MAX_BEFORE)) {
    return errors.failure('waitBeforeInvalid', {name: name, max: MAX_BEFORE});
  }
  if (wait.type === 'sla' && !wait.field) {
    return errors.failure('waitFieldRequired', {name: name});
  }
  return null;
}

function normalizeRule(input, index, taken) {
  const source = input || {};
  const name = typeof source.name === 'string' ? source.name.trim() : '';
  if (!name) {
    throw errors.failure('ruleNameRequired', {index: index + 1});
  }
  if (name.length > MAX_NAME) {
    throw errors.failure('ruleNameTooLong', {name: name.slice(0, MAX_NAME), max: MAX_NAME});
  }
  const text = typeof source.text === 'string' ? source.text.trim() : '';
  if (!text) {
    throw errors.failure('ruleTextRequired', {name: name});
  }
  if (text.length > MAX_TEXT) {
    throw errors.failure('ruleTextTooLong', {name: name, max: MAX_TEXT});
  }
  const trigger = source.trigger === undefined || source.trigger === null ? 'created' : source.trigger;
  if (TRIGGERS.indexOf(trigger) === -1) {
    throw errors.failure('triggerInvalid', {name: name});
  }
  const id = typeof source.id === 'string' && RULE_ID.test(source.id) && taken.indexOf(source.id) === -1
    ? source.id
    : newId(taken);
  taken.push(id);
  return {
    id: id,
    name: name,
    enabled: source.enabled !== false,
    trigger: trigger,
    wait: normalizeWait(source.wait, trigger === FOLLOW_UP, name),
    schedule: schedule.normalize(source.schedule, {name: name}),
    text: text
  };
}

function tryRule(input, index, taken) {
  try {
    return normalizeRule(input, index, taken);
  } catch {
    return null;
  }
}

function normalize(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw errors.failure('invalidBody');
  }
  const source = input;
  const enabled = source.enabled === true;
  const author = typeof source.author === 'string' ? source.author.trim() : '';
  const timeZone = typeof source.timeZone === 'string' ? source.timeZone.trim() : '';
  const cooldownHours = source.cooldownHours === undefined || source.cooldownHours === null || source.cooldownHours === ''
    ? DEFAULT_COOLDOWN
    : Number(source.cooldownHours);
  if (enabled && !author) {
    throw errors.failure('authorRequired');
  }
  if (timeZone && !TIME_ZONE.test(timeZone)) {
    throw errors.failure('timeZoneInvalid', {timeZone: timeZone});
  }
  if (enabled && !timeZone) {
    throw errors.failure('timeZoneRequired');
  }
  if (!isBetween(cooldownHours, MIN_COOLDOWN, MAX_COOLDOWN)) {
    throw errors.failure('cooldownInvalid', {min: MIN_COOLDOWN, max: MAX_COOLDOWN});
  }
  const rules = Array.isArray(source.rules) ? source.rules : [];
  if (rules.length > MAX_RULES) {
    throw errors.failure('tooManyRules', {max: MAX_RULES});
  }
  const taken = [];
  return {
    enabled: enabled,
    author: author,
    timeZone: timeZone,
    cooldownHours: cooldownHours,
    rules: rules.map((rule, index) => normalizeRule(rule, index, taken))
  };
}

function parse(value) {
  if (!value) {
    return defaults();
  }
  let stored;
  try {
    stored = JSON.parse(value);
  } catch {
    return defaults();
  }
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) {
    return defaults();
  }
  const base = defaults();
  const taken = [];
  const rules = (Array.isArray(stored.rules) ? stored.rules : []).slice(0, MAX_RULES)
    .map((rule, index) => tryRule(rule, index, taken))
    .filter((rule) => rule !== null);
  const cooldownHours = Number(stored.cooldownHours);
  return {
    enabled: stored.enabled === true,
    author: typeof stored.author === 'string' ? stored.author : base.author,
    timeZone: typeof stored.timeZone === 'string' && TIME_ZONE.test(stored.timeZone) ? stored.timeZone : base.timeZone,
    cooldownHours: isBetween(cooldownHours, MIN_COOLDOWN, MAX_COOLDOWN) ? cooldownHours : base.cooldownHours,
    rules: rules
  };
}

function matches(rule, trigger) {
  return rule.trigger === trigger || (rule.trigger === 'both' && trigger !== FOLLOW_UP);
}

function match(config, trigger, local) {
  return config.rules.find((rule) => rule.enabled && matches(rule, trigger) && schedule.isActive(rule.schedule, local)) || null;
}

function hasFollowUp(config) {
  return config.rules.some((rule) => rule.enabled && rule.trigger === FOLLOW_UP);
}

function matchFollowUp(config, local, isDue) {
  return config.rules.find((rule) => rule.enabled && rule.trigger === FOLLOW_UP && schedule.isActive(rule.schedule, local) && isDue(rule)) || null;
}

function findRule(config, id) {
  return config.rules.find((rule) => rule.id === id) || null;
}

function findRuleByReference(config, reference) {
  const text = String(reference === undefined || reference === null ? '' : reference).trim();
  if (!text) {
    return null;
  }
  const wanted = text.toLowerCase();
  return config.rules.find((rule) => rule.id === text) || config.rules.find((rule) => rule.name.toLowerCase() === wanted) || null;
}

function pick(value, fallback) {
  return value === undefined || value === null ? fallback : value;
}

function saveRule(config, existing, changes, position) {
  const current = existing || {};
  const rule = {
    id: current.id,
    name: pick(changes.name, current.name),
    enabled: pick(changes.enabled, existing ? current.enabled : true),
    trigger: pick(changes.trigger, current.trigger),
    wait: pick(changes.wait, current.wait),
    schedule: pick(changes.schedule, current.schedule),
    text: pick(changes.text, current.text)
  };
  let rules = config.rules.slice();
  const index = existing ? rules.findIndex((entry) => entry.id === existing.id) : -1;
  if (index === -1) {
    rules.push(rule);
  } else {
    rules[index] = rule;
  }
  if (position === 'first' || position === 'last') {
    rules = rules.filter((entry) => entry !== rule);
    if (position === 'first') {
      rules.unshift(rule);
    } else {
      rules.push(rule);
    }
  }
  const target = rules.indexOf(rule);
  const result = normalize(Object.assign({}, config, {rules: rules}));
  return {config: result, rule: result.rules[target]};
}

function setRuleEnabled(config, existing, enabled) {
  return saveRule(config, existing, {enabled: enabled === true}, null);
}

function describeSchedule(value) {
  if (value.type === 'period') {
    return {type: value.type, from: value.from || null, to: value.to || null};
  }
  if (value.type === 'outsideHours') {
    return {type: value.type, businessDays: value.days, businessHoursStart: value.start, businessHoursEnd: value.end};
  }
  return {type: value.type};
}

function describeWait(rule) {
  if (rule.trigger !== FOLLOW_UP) {
    return null;
  }
  return rule.wait.type === 'sla'
    ? {type: rule.wait.type, slaField: rule.wait.field, minutesBefore: rule.wait.before}
    : {type: rule.wait.type, hours: rule.wait.hours};
}

function describeRule(rule, position, local) {
  return {
    id: rule.id,
    name: rule.name,
    position: position,
    enabled: rule.enabled,
    trigger: rule.trigger,
    wait: describeWait(rule),
    schedule: describeSchedule(rule.schedule),
    scheduleActiveNow: local ? schedule.isActive(rule.schedule, local) : null,
    text: rule.text
  };
}

module.exports = {
  LIMITS: {
    maxRules: MAX_RULES,
    maxText: MAX_TEXT,
    maxName: MAX_NAME,
    minCooldown: MIN_COOLDOWN,
    maxCooldown: MAX_COOLDOWN,
    minWait: MIN_WAIT,
    maxWait: MAX_WAIT,
    maxBefore: MAX_BEFORE
  },
  defaults: defaults,
  describeRule: describeRule,
  findRule: findRule,
  findRuleByReference: findRuleByReference,
  hasFollowUp: hasFollowUp,
  match: match,
  matchFollowUp: matchFollowUp,
  normalize: normalize,
  parse: parse,
  saveRule: saveRule,
  setRuleEnabled: setRuleEnabled
};
