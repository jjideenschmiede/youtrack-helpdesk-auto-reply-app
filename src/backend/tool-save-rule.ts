import * as assistant from './assistant';
import * as common from './common';
import * as config from './config';

function readSchedule(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object') {
    return undefined;
  }
  const input = value as Record<string, unknown>;
  return {
    type: input.type,
    from: input.from,
    to: input.to,
    days: input.businessDays,
    start: input.businessHoursStart,
    end: input.businessHoursEnd
  };
}

function readWait(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object') {
    return undefined;
  }
  const input = value as Record<string, unknown>;
  return {
    type: input.type,
    hours: input.hours,
    field: input.slaField,
    before: input.minutesBefore
  };
}

export const aiTool: assistant.Tool = {
  name: 'save_rule',
  description: 'Creates a rule for automatic replies in a YouTrack helpdesk project or changes an existing one in the Helpdesk Auto Reply app, ' +
    'for example an absence note for the company holidays. Pass rule to change an existing rule; values you leave out stay as they are. ' +
    'Without rule, a new rule is created and name and text are required. The text is sent to customers as a public comment, supports Markdown ' +
    'and can contain the placeholders {ticketId}, {summary}, {reporter} and {project}. Rules are checked from top to bottom and only the first ' +
    'enabled rule that fits answers, so put a rule for holidays first. With the trigger unanswered the rule sends a follow-up when no agent ' +
    'replied to the customer in time, after a fixed number of hours or before the deadline in an SLA field of the project. The rule only sends replies when the automatic replies of the project ' +
    'are switched on. The account that replies, the time zone and the cooldown cannot be changed with this tool. ' +
    'Requires the permission to update the project. Only save rules and texts the user explicitly asked for.',
  inputSchema: {
    type: 'object',
    properties: {
      project: {type: 'string', description: 'The short name (key) or the name of the helpdesk project, e.g. SUP.'},
      rule: {type: 'string', description: 'The name or the ID of an existing rule to change, as returned by helpdesk_auto_reply_get. Leave out to create a new rule.'},
      name: {type: 'string', description: 'The name of the rule in the settings, e.g. Company holidays.'},
      text: {type: 'string', description: 'The reply text that customers receive.'},
      trigger: {
        type: 'string',
        enum: ['created', 'reply', 'both', 'unanswered'],
        description: 'The event the rule answers: created for new tickets, reply for customer replies in existing tickets, both for both, ' +
          'unanswered for tickets in which no agent replied to the customer in time (needs wait). Default for new rules: created.'
      },
      wait: {
        type: 'object',
        description: 'For the trigger unanswered: how long the customer waits for a reply from an agent before the rule answers. Replaces the whole waiting time of the rule.',
        properties: {
          type: {
            type: 'string',
            enum: ['hours', 'sla'],
            description: 'hours for a fixed number of calendar hours after the message of the customer, sla for the deadline in an SLA field.'
          },
          hours: {type: 'integer', description: 'For hours: the number of hours from 1 to 720, e.g. 6.'},
          slaField: {type: 'string', description: 'For sla: the name of the date and time field in which the SLA policy keeps the deadline, e.g. First Reply or Next Reply.'},
          minutesBefore: {type: 'integer', description: 'For sla: how many minutes before the deadline the rule answers, from 0 to 1440. Default: 0, at the deadline.'}
        },
        required: ['type']
      },
      schedule: {
        type: 'object',
        description: 'When the rule answers. Replaces the whole schedule of the rule. Default for new rules: always.',
        properties: {
          type: {
            type: 'string',
            enum: ['always', 'period', 'outsideHours'],
            description: 'always, period (between from and to) or outsideHours (outside the business hours and on all other days).'
          },
          from: {type: 'string', description: 'For period: the local start in the time zone of the project as yyyy-MM-ddTHH:mm, e.g. 2026-12-24T00:00. Can be left out for an open start.'},
          to: {type: 'string', description: 'For period: the local end in the time zone of the project as yyyy-MM-ddTHH:mm. The rule answers until right before it. Can be left out for an open end.'},
          businessDays: {type: 'array', items: {type: 'integer'}, description: 'For outsideHours: the business days as numbers from 1 (Monday) to 7 (Sunday).'},
          businessHoursStart: {type: 'string', description: 'For outsideHours: the start of the business hours as HH:mm, e.g. 09:00.'},
          businessHoursEnd: {type: 'string', description: 'For outsideHours: the end of the business hours as HH:mm, e.g. 17:00.'}
        },
        required: ['type']
      },
      enabled: {type: 'boolean', description: 'Whether the rule is switched on. Default for new rules: true.'},
      position: {
        type: 'string',
        enum: ['first', 'last'],
        description: 'Moves the rule to the top or the bottom of the list. New rules are added at the bottom unless stated otherwise.'
      }
    },
    required: ['project']
  },
  annotations: {
    title: 'Save automatic reply rule',
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false
  },
  execute: (ctx) => assistant.run(ctx, () => {
    const args: Record<string, unknown> = ctx.arguments || {};
    const project = assistant.requireProject(ctx, args.project);
    const settings = common.readConfig(project);
    const existing = args.rule ? assistant.requireRule(project, settings, args.rule) : null;
    const saved = config.saveRule(settings, existing, {
      name: args.name,
      text: args.text,
      trigger: args.trigger,
      wait: readWait(args.wait),
      schedule: readSchedule(args.schedule),
      enabled: typeof args.enabled === 'boolean' ? args.enabled : undefined
    }, args.position);
    common.saveConfig(project, saved.config, ctx.currentUser, true);
    const result = assistant.describe(project);
    return {
      project: result.project,
      created: !existing,
      automaticRepliesEnabled: result.enabled,
      rule: result.rules.find((rule) => rule.id === saved.rule.id),
      answersNow: result.answersNow
    };
  })
};
