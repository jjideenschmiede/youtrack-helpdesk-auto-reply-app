import {User} from '@jetbrains/youtrack-scripting-api/entities';
import type {Project} from '@jetbrains/youtrack-scripting-api/entities';
import type {HttpEndpoint} from '@jetbrains/youtrack-scripting-api/apps';
import type {Author, SettingsView} from '../shared/types';
import * as common from './common';
import * as config from './config';
import {failure} from './errors';
import * as i18n from './i18n';
import type {Language} from './i18n';
import {PLACEHOLDERS} from './template';

const TIMER_TYPE = 'date and time';

type ProjectEndpoint = HttpEndpoint<'project'> & {permissions: string[]};

function describeAuthor(login: string, project: Project, lang: Language): Author | null {
  if (!login) {
    return null;
  }
  const user = User.findByLogin(login);
  let problem: string | null = null;
  try {
    common.resolveAuthor(login, project);
  } catch (e) {
    problem = i18n.errorMessage(lang, e);
  }
  return {
    login,
    name: user ? user.visibleName || user.login : login,
    avatarUrl: user ? user.avatarUrl || null : null,
    problem
  };
}

function timerFields(project: Project): string[] {
  const names: string[] = [];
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

function view(project: Project, lang: Language): SettingsView {
  const settings = common.readConfig(project);
  return {
    helpdesk: common.isHelpdesk(project),
    config: settings,
    author: describeAuthor(settings.author, project, lang),
    status: common.readStatus(project),
    updated: common.readUpdate(project),
    limits: config.LIMITS,
    placeholders: PLACEHOLDERS,
    timerFields: timerFields(project)
  };
}

function save(project: Project, user: User, input: unknown, expectedLocal: unknown): void {
  if (!common.isHelpdesk(project)) {
    throw failure('notHelpdesk');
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

const endpoints: ProjectEndpoint[] = [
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
];

export const httpHandler = {endpoints};
