const entities = require('@jetbrains/youtrack-scripting-api/entities');
const common = require('./common');
const config = require('./config');
const errors = require('./errors');
const i18n = require('./i18n');
const template = require('./template');

function describeAuthor(login, project, lang) {
  if (!login) {
    return null;
  }
  const user = entities.User.findByLogin(login);
  let problem = null;
  try {
    common.resolveAuthor(login, project);
  } catch (e) {
    problem = i18n.errorMessage(lang, e);
  }
  return {
    login: login,
    name: user ? user.visibleName || user.login : login,
    avatarUrl: user ? user.avatarUrl || null : null,
    problem: problem
  };
}

const TIMER_TYPE = 'date and time';

function timerFields(project) {
  const names = [];
  try {
    project.fields.forEach((field) => {
      if (field.typeName === TIMER_TYPE) {
        names.push(field.name);
      }
    });
  } catch {
    return [];
  }
  return names;
}

function view(project, lang) {
  const settings = common.readConfig(project);
  return {
    helpdesk: common.isHelpdesk(project),
    config: settings,
    author: describeAuthor(settings.author, project, lang),
    status: common.readStatus(project),
    updated: common.readUpdate(project),
    limits: config.LIMITS,
    placeholders: template.PLACEHOLDERS,
    timerFields: timerFields(project)
  };
}

function save(project, user, input, expectedLocal) {
  if (!common.isHelpdesk(project)) {
    throw errors.failure('notHelpdesk');
  }
  const settings = config.normalize(input);
  if (settings.timeZone) {
    common.checkTimeZone(settings.timeZone, expectedLocal);
  }
  if (settings.author) {
    common.resolveAuthor(settings.author, project);
  }
  common.saveConfig(project, settings, user, false);
}

exports.httpHandler = {
  endpoints: [
    {
      scope: 'project',
      method: 'GET',
      path: 'load',
      permissions: ['UPDATE_PROJECT'],
      handle: (ctx) => {
        common.respond(ctx, (lang) => view(ctx.project, lang));
      }
    },
    {
      scope: 'project',
      method: 'POST',
      path: 'save',
      permissions: ['UPDATE_PROJECT'],
      handle: (ctx) => {
        common.respond(ctx, (lang) => {
          const body = common.requestBody(ctx);
          save(ctx.project, ctx.currentUser, body.config, body.localTime);
          return view(ctx.project, lang);
        });
      }
    }
  ]
};
