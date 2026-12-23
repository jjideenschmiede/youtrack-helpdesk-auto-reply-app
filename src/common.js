const entities = require('@jetbrains/youtrack-scripting-api/entities');
const dateTime = require('@jetbrains/youtrack-scripting-api/date-time');
const config = require('./config');
const errors = require('./errors');
const i18n = require('./i18n');
const queue = require('./queue');
const schedule = require('./schedule');

const LOG_PREFIX = 'helpdesk-auto-reply: ';
const LOCAL_FORMAT = 'yyyy-MM-dd\'T\'HH:mm';
const MAX_ERROR = 500;

function respond(ctx, produce) {
  const lang = i18n.language(ctx);
  try {
    ctx.response.json(produce(lang));
  } catch (e) {
    if (!i18n.isKnown(e)) {
      console.error(LOG_PREFIX + 'request failed: ' + errors.describe(e));
    }
    ctx.response.json({error: i18n.errorMessage(lang, e)});
  }
}

function requestBody(ctx) {
  try {
    return ctx.request.json() || {};
  } catch {
    throw errors.failure('invalidBody');
  }
}

function typeNameOf(type) {
  return String((type && type.typeName) || '').toLowerCase();
}

function isHelpdesk(project) {
  const current = typeNameOf(project && project.projectType);
  return !!current && current === typeNameOf(entities.ProjectType.HELPDESK);
}

function isReporter(user) {
  try {
    const current = typeNameOf(user.type);
    return !!current && current === typeNameOf(entities.UserType.REPORTER);
  } catch {
    return false;
  }
}

function isCustomer(user, project, authorLogin) {
  if (!user || user.isSystem || user.login === 'guest' || user.login === authorLogin) {
    return false;
  }
  return !project.isAgent(user);
}

function localTime(timestamp, timeZone) {
  return timeZone ? dateTime.format(timestamp, LOCAL_FORMAT, timeZone) : dateTime.format(timestamp, LOCAL_FORMAT);
}

function checkTimeZone(timeZone, expectedLocal) {
  let local = null;
  try {
    local = localTime(Date.now(), timeZone);
  } catch {
    local = null;
  }
  if (!schedule.parseLocal(local) || (schedule.parseLocal(expectedLocal) && !schedule.isSameMoment(local, expectedLocal))) {
    throw errors.failure('timeZoneInvalid', {timeZone: timeZone});
  }
}

function resolveAuthor(login, project) {
  if (!login) {
    throw errors.failure('authorRequired');
  }
  const author = entities.User.findByLogin(login);
  if (!author) {
    throw errors.failure('authorNotFound', {login: login});
  }
  if (author.isBanned) {
    throw errors.failure('authorBanned', {login: login});
  }
  if (isReporter(author) || !project.isAgent(author) || !author.hasPermission('CREATE_COMMENT', project)) {
    throw errors.failure('authorNotAllowed', {login: login});
  }
  return author;
}

const parsed = {raw: null, value: null};

function readConfig(project) {
  const raw = project.extensionProperties.autoReplyConfig || '';
  if (parsed.raw !== raw) {
    parsed.raw = raw;
    parsed.value = JSON.stringify(config.parse(raw));
  }
  return JSON.parse(parsed.value);
}

function readRecent(user, now) {
  return queue.parseRecent(user.extensionProperties.autoReplyRecent, now);
}

function writeRecent(user, recent, now) {
  user.extensionProperties.autoReplyRecent = queue.addRecent(recent, now);
}

function readUpdate(project) {
  let stored = null;
  try {
    stored = JSON.parse(project.extensionProperties.autoReplyConfig || 'null');
  } catch {
    stored = null;
  }
  if (!stored || typeof stored.updatedBy !== 'string' || !stored.updatedBy) {
    return null;
  }
  const user = entities.User.findByLogin(stored.updatedBy);
  return {
    login: stored.updatedBy,
    name: user ? user.visibleName || user.login : stored.updatedBy,
    at: Number(stored.updatedAt) || null,
    assisted: stored.updatedAssisted === true
  };
}

function saveConfig(project, value, user, assisted) {
  const stored = Object.assign({}, value, {
    updatedBy: user ? user.login : '',
    updatedAt: Date.now()
  }, assisted ? {updatedAssisted: true} : {});
  project.extensionProperties.autoReplyConfig = JSON.stringify(stored);
  clearError(project);
}

function canManage(user, project) {
  return !!user && user.login !== 'guest' && user.hasPermission('UPDATE_PROJECT', project);
}

function readState(issue) {
  return queue.parse(issue.extensionProperties.autoReplyState);
}

function writeFlag(issue, name, value) {
  if (!!issue.extensionProperties[name] !== value) {
    issue.extensionProperties[name] = value;
  }
}

function writeState(issue, state) {
  issue.extensionProperties.autoReplyState = queue.serialize(state);
  writeFlag(issue, 'autoReplyPending', !!state.pending);
  writeFlag(issue, 'autoReplyWaiting', !!state.waiting);
}

function readStatus(project) {
  const empty = {sent: 0, lastSentAt: null, lastSentIssue: null, lastError: null, lastErrorAt: null, lastErrorIssue: null};
  try {
    const stored = JSON.parse(project.extensionProperties.autoReplyStatus || 'null');
    return stored && typeof stored === 'object' ? Object.assign(empty, stored) : empty;
  } catch {
    return empty;
  }
}

function recordSent(project, issue, now) {
  const status = readStatus(project);
  status.sent = (Number(status.sent) || 0) + 1;
  status.lastSentAt = now;
  status.lastSentIssue = issue.id;
  project.extensionProperties.autoReplyStatus = JSON.stringify(status);
}

function recordError(project, issue, message, now) {
  const status = readStatus(project);
  status.lastError = String(message || '').slice(0, MAX_ERROR);
  status.lastErrorAt = now;
  status.lastErrorIssue = issue.id;
  project.extensionProperties.autoReplyStatus = JSON.stringify(status);
}

function clearError(project) {
  const status = readStatus(project);
  if (status.lastError) {
    status.lastError = null;
    status.lastErrorAt = null;
    status.lastErrorIssue = null;
    project.extensionProperties.autoReplyStatus = JSON.stringify(status);
  }
}

module.exports = {
  LOG_PREFIX: LOG_PREFIX,
  canManage: canManage,
  checkTimeZone: checkTimeZone,
  clearError: clearError,
  isCustomer: isCustomer,
  isHelpdesk: isHelpdesk,
  isReporter: isReporter,
  localTime: localTime,
  readConfig: readConfig,
  readRecent: readRecent,
  readState: readState,
  readStatus: readStatus,
  readUpdate: readUpdate,
  recordError: recordError,
  recordSent: recordSent,
  requestBody: requestBody,
  resolveAuthor: resolveAuthor,
  respond: respond,
  saveConfig: saveConfig,
  writeRecent: writeRecent,
  writeState: writeState
};
