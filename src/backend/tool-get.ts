import * as assistant from './assistant';

export const aiTool: assistant.Tool = {
  name: 'get',
  description: 'Returns the automatic replies of a YouTrack helpdesk project from the Helpdesk Auto Reply app: whether they are switched on, ' +
    'the account that replies, the time zone, the cooldown and all rules in their order with trigger, schedule and reply text. ' +
    'Rules with the trigger unanswered send a follow-up when no agent replied in time; wait tells after how many hours or before which SLA deadline. ' +
    'Rules are checked from top to bottom and only the first enabled rule that fits the event and the time answers; answersNow names the rule ' +
    'that would answer a new ticket or a customer reply right now. Periods and business hours are local times in the time zone of the project. ' +
    'Requires the permission to update the project.',
  inputSchema: {
    type: 'object',
    properties: {
      project: {type: 'string', description: 'The short name (key) or the name of the helpdesk project, e.g. SUP.'}
    },
    required: ['project']
  },
  annotations: {
    title: 'Get automatic replies',
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false
  },
  execute: (ctx) => assistant.run(ctx, () => {
    const args: Record<string, unknown> = ctx.arguments || {};
    return assistant.describe(assistant.requireProject(ctx, args.project));
  })
};
