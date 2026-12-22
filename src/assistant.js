const entities = require('@jetbrains/youtrack-scripting-api/entities');
const common = require('./common');
const config = require('./config');
const errors = require('./errors');
const i18n = require('./i18n');

function language(ctx) {
  return i18n.normalizeLanguage(ctx.currentUser && ctx.currentUser.language);
}

function run(ctx, action) {
  const lang = language(ctx);
  try {
    return action(lang);
  } catch (e) {
    if (!i18n.isKnown(e)) {
      console.error(common.LOG_PREFIX + 'tool failed: ' + (e && e.message ? e.message : e));
    }
    throw new Error(i18n.errorMessage(lang, e));
  }
}

function findProject(value) {
  const text = String(value || '').trim();
  if (!text) {
    return null;
  }
  try {
    return entities.Project.findByKey(text) || entities.Project.findByKey(text.toUpperCase()) || entities.Project.findByName(text);
  } catch {
    return null;
  }
}

function requireProject(ctx, value) {
  const project = findProject(value);
  if (!project || !ctx.currentUser) {
    throw errors.failure('projectNotFound', {project: String(value || '')});
  }
  if (!common.canManage(ctx.currentUser, project)) {
    if (!ctx.currentUser || !ctx.currentUser.hasPermission('READ_ISSUE', project)) {
      throw errors.failure('projectNotFound', {project: String(value || '')});
    }
    throw errors.failure('manageDenied');
  }
  if (!common.isHelpdesk(project)) {
    throw errors.failure('notHelpdesk');
  }
  return project;
}

function requireRule(project, settings, value) {
  const rule = config.findRuleByReference(settings, value);
  if (!rule) {
    throw errors.failure('ruleNotFound', {rule: String(value || ''), project: project.key});
  }
  return rule;
}

function localNow(settings) {
  if (!settings.timeZone) {
    return null;
  }
  try {
    return common.localTime(Date.now(), settings.timeZone);
  } catch {
    return null;
  }
}

function describeRules(settings) {
  const local = localNow(settings);
  return settings.rules.map((rule, index) => config.describeRule(rule, index + 1, local));
}

function describeAnswer(settings, trigger) {
  const local = localNow(settings);
  const rule = settings.enabled && local ? config.match(settings, trigger, local) : null;
  return rule ? rule.name : null;
}

function describe(project) {
  const settings = common.readConfig(project);
  const status = common.readStatus(project);
  const updated = common.readUpdate(project);
  return {
    project: {key: project.key, name: project.name},
    enabled: settings.enabled,
    replyAs: settings.author || null,
    timeZone: settings.timeZone || null,
    localTime: localNow(settings),
    cooldownHours: settings.cooldownHours,
    rules: describeRules(settings),
    answersNow: {
      newTicket: describeAnswer(settings, 'created'),
      customerReply: describeAnswer(settings, 'reply')
    },
    sent: status.sent,
    lastError: status.lastError || null,
    lastErrorTicket: status.lastError ? status.lastErrorIssue : null,
    updatedBy: updated ? updated.login : null,
    aiAssisted: updated ? updated.assisted : false
  };
}

module.exports = {
  describe: describe,
  requireProject: requireProject,
  requireRule: requireRule,
  run: run
};
