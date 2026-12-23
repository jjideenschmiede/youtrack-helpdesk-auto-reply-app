import type {Config} from '../shared/types';
import * as assistant from './assistant';
import * as common from './common';
import * as config from './config';
import {failure} from './errors';

export const aiTool: assistant.Tool = {
  name: 'set_enabled',
  description: 'Switches the automatic replies of a YouTrack helpdesk project on or off in the Helpdesk Auto Reply app, or one rule of the project ' +
    'when rule is passed. Rules and texts are kept. Switching the project on requires that the account that replies and the time zone are ' +
    'set in the project settings. While the project is switched on, customers get the text of the first enabled rule that fits. ' +
    'Requires the permission to update the project. Only switch on or off when the user explicitly asked for it.',
  inputSchema: {
    type: 'object',
    properties: {
      project: {type: 'string', description: 'The short name (key) or the name of the helpdesk project, e.g. SUP.'},
      enabled: {type: 'boolean', description: 'true to switch on, false to switch off.'},
      rule: {type: 'string', description: 'The name or the ID of one rule to switch on or off. Leave out to switch all automatic replies of the project.'}
    },
    required: ['project', 'enabled']
  },
  annotations: {
    title: 'Switch automatic replies on or off',
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false
  },
  execute: (ctx) => assistant.run(ctx, () => {
    const args: Record<string, unknown> = ctx.arguments || {};
    if (typeof args.enabled !== 'boolean') {
      throw failure('enabledRequired');
    }
    const project = assistant.requireProject(ctx, args.project);
    const settings = common.readConfig(project);
    let next: Config;
    if (args.rule) {
      next = config.setRuleEnabled(settings, assistant.requireRule(project, settings, args.rule), args.enabled).config;
    } else {
      next = config.normalize({...settings, enabled: args.enabled});
      if (next.enabled) {
        common.checkTimeZone(next.timeZone);
        common.resolveAuthor(next.author, project);
      }
    }
    common.saveConfig(project, next, ctx.currentUser, true);
    return assistant.describe(project);
  })
};
