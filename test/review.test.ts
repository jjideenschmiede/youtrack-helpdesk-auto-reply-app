import {test, vi} from 'vitest';
import assert from 'node:assert/strict';
import type {Project} from '@jetbrains/youtrack-scripting-api/entities';
import type {State} from '../src/backend/queue';

const API = '@jetbrains/youtrack-scripting-api/';
const HOUR = 3600000;
const MINUTE = 60000;
const DAY = 24;
const NOON = '2026-12-28T12:00';
const NO_ISSUES = 'created: 1970-01-01';

interface Account {
  login: string;
  visibleName?: string;
  type?: {typeName: string};
  hasPermission?: () => boolean;
  extensionProperties?: Record<string, unknown>;
}

interface Comment {
  author: Account;
  created: number;
  permittedGroups: {isEmpty: () => boolean};
  permittedUsers: {isEmpty: () => boolean};
}

interface Added {
  forEach: (visit: (comment: Comment) => void) => void;
  isNotEmpty: () => boolean;
}

interface Desk {
  key: string;
  name: string;
  projectType: {typeName: string};
  isAgent: (user: Account) => boolean;
  extensionProperties: Record<string, string>;
}

interface Ticket {
  id: string;
  summary: string;
  project: Desk;
  reporter: Account;
  isReported: boolean;
  isResolved: boolean;
  becomesReported?: boolean;
  becomesResolved?: boolean;
  fields: Record<string, number | null>;
  posted: Array<{text: string; author: string}>;
  comments: {added: Added};
  extensionProperties: Record<string, string | boolean | null>;
  addComment: (text: string, author: Account) => unknown;
}

interface LoadedRule {
  search: () => string;
  guard: (ctx: {issue: Ticket}) => boolean;
  action: (ctx: {issue: Ticket}) => void;
}

interface Clock {
  zones: Record<string, string>;
  broken: string[];
  calls: Array<string | undefined>;
}

interface Loaded {
  rule: LoadedRule;
  common: typeof import('../src/backend/common');
  config: typeof import('../src/backend/config');
  clock: Clock;
  waiting: Ticket[];
  pending: Ticket[];
  reads: {waiting: number};
}

const BOT: Account = {login: 'support-bot', type: {typeName: 'standard'}, hasPermission: () => true};
const CUSTOMER: Account = {login: 'customer', visibleName: 'Chris Customer', type: {typeName: 'reporter'}, extensionProperties: {}};

function hoursRule(id: string, hours: number, changes?: object): object {
  return {id, name: 'Rule ' + id, trigger: 'unanswered', wait: {type: 'hours', hours}, text: 'Reply ' + id, ...changes};
}

function slaRule(id: string, before: number, changes?: object): object {
  return {id, name: 'Rule ' + id, trigger: 'unanswered', wait: {type: 'sla', field: 'First Reply', before}, text: 'Reply ' + id, ...changes};
}

function stored(rules: unknown[], changes?: object): string {
  return JSON.stringify({enabled: true, author: BOT.login, timeZone: 'Europe/Berlin', rules, ...changes});
}

function desk(key: string, rules: unknown[], changes?: object): Desk {
  return {
    key,
    name: 'Support ' + key,
    projectType: {typeName: 'helpdesk'},
    isAgent: (user) => user.login !== CUSTOMER.login,
    extensionProperties: {autoReplyConfig: stored(rules, changes)}
  };
}

function ticket(id: string, project: Desk, state: State | null, changes?: Partial<Ticket>): Ticket {
  const posted: Ticket['posted'] = [];
  return {
    id,
    summary: 'Printer is on fire',
    project,
    reporter: CUSTOMER,
    isReported: true,
    isResolved: false,
    fields: {},
    posted,
    comments: {added: {forEach: () => {}, isNotEmpty: () => false}},
    extensionProperties: {
      autoReplyState: state ? JSON.stringify(state) : null,
      autoReplyWaiting: !!(state && state.waiting),
      autoReplyPending: !!(state && state.pending)
    },
    addComment: (text, author) => {
      posted.push({text, author: author.login});
      return {permittedGroups: {clear: () => {}}, permittedUsers: {clear: () => {}}};
    },
    ...changes
  };
}

function waitingSince(hours: number, changes?: Partial<State>): State {
  return {pending: null, waiting: {since: Date.now() - hours * HOUR}, lastSentAt: null, sent: 0, followUps: 0, ...changes};
}

function stateOf(issue: Ticket): State {
  return JSON.parse(String(issue.extensionProperties.autoReplyState)) as State;
}

function countReads(project: Desk): {count: number} {
  const reads = {count: 0};
  let raw = project.extensionProperties.autoReplyConfig;
  Object.defineProperty(project.extensionProperties, 'autoReplyConfig', {
    get: () => {
      reads.count++;
      return raw;
    },
    set: (value: string) => {
      raw = value;
    }
  });
  return reads;
}

async function loadModules(name: 'dispatch' | 'enqueue'): Promise<Loaded> {
  const clock: Clock = {zones: {}, broken: [], calls: []};
  const waiting: Ticket[] = [];
  const pending: Ticket[] = [];
  const reads = {waiting: 0};
  function *values(items: Ticket[], onRead: () => void): Generator<Ticket> {
    for (const item of items) {
      onRead();
      yield item;
    }
  }
  vi.resetModules();
  vi.doMock(API + 'entities', () => ({
    Issue: {
      onSchedule: (rule: unknown) => rule,
      onChange: (rule: unknown) => rule,
      findByExtensionProperties: (properties: Record<string, unknown>) => ({
        values: () => (properties.autoReplyWaiting
          ? values(waiting.filter((issue) => issue.extensionProperties.autoReplyWaiting === true), () => {
            reads.waiting++;
          })
          : values(pending.filter((issue) => issue.extensionProperties.autoReplyPending === true), () => {}))
      })
    },
    ProjectType: {HELPDESK: {typeName: 'helpdesk'}},
    UserType: {REPORTER: {typeName: 'reporter'}},
    User: {findByLogin: (login: string) => (login === BOT.login ? BOT : null)}
  }));
  vi.doMock(API + 'date-time', () => ({
    format: (_timestamp: number, _pattern: string, timeZone?: string) => {
      clock.calls.push(timeZone);
      if (timeZone && clock.broken.includes(timeZone)) {
        throw new Error('Unknown time zone: ' + timeZone);
      }
      return (timeZone && clock.zones[timeZone]) || NOON;
    }
  }));
  const loaded = name === 'dispatch' ? await import('../src/backend/dispatch') : await import('../src/backend/enqueue');
  const common = await import('../src/backend/common');
  const config = await import('../src/backend/config');
  return {rule: loaded.rule as unknown as LoadedRule, common, config, clock, waiting, pending, reads};
}

function ids(issues: Ticket[]): string {
  return issues.length > 0 ? 'issue id: ' + issues.map((issue) => issue.id).join(', ') : NO_ISSUES;
}

test('tickets of several projects are judged by the settings of their own project when they come interleaved', async () => {
  const loaded = await loadModules('dispatch');
  const slow = desk('SLOW', [hoursRule('slow', 6)]);
  const fast = desk('FAST', [hoursRule('fast', 2)]);
  const silent = desk('SILENT', [{id: 'received', name: 'Received', trigger: 'created', text: 'Received.'}]);
  const paused = desk('PAUSED', [hoursRule('paused', 1, {enabled: false})]);
  const projects = [slow, fast, silent, paused];
  const reads = projects.map(countReads);
  for (let round = 0; round < 3; round++) {
    projects.forEach((project) => {
      loaded.waiting.push(ticket(project.key + '-' + (round + 1), project, waitingSince(1 + round * 3)));
    });
  }
  assert.equal(loaded.rule.search(), 'issue id: FAST-2, SLOW-3, FAST-3');
  assert.deepEqual(reads.map((entry) => entry.count), [1, 1, 1, 1]);
  assert.equal(loaded.clock.calls.length, 4);

  loaded.waiting.forEach((issue) => loaded.rule.action({issue}));
  const posted = loaded.waiting.filter((issue) => issue.posted.length > 0).map((issue) => issue.id + ': ' + issue.posted[0].text);
  assert.deepEqual(posted, ['FAST-2: Reply fast', 'SLOW-3: Reply slow', 'FAST-3: Reply fast']);
  const still = loaded.waiting.filter((issue) => issue.extensionProperties.autoReplyWaiting).map((issue) => issue.id);
  assert.deepEqual(still, ['SLOW-1', 'FAST-1', 'SILENT-1', 'PAUSED-1', 'SLOW-2', 'SILENT-2', 'PAUSED-2', 'SILENT-3', 'PAUSED-3']);
});

test('waiting tickets of a project that is switched off or not a helpdesk are returned and stop waiting', async () => {
  const loaded = await loadModules('dispatch');
  const open = desk('OPEN', [hoursRule('open', 6)]);
  const off = desk('OFF', [hoursRule('off', 6)], {enabled: false});
  const plain = {...desk('PLAIN', [hoursRule('plain', 6)]), projectType: {typeName: 'standard'}};
  const untyped = {...desk('NONE', [hoursRule('none', 6)]), projectType: null} as unknown as Desk;
  loaded.waiting.push(
    ticket('OPEN-1', open, waitingSince(1)),
    ticket('OFF-1', off, waitingSince(1)),
    ticket('PLAIN-1', plain, waitingSince(1)),
    ticket('OPEN-2', open, waitingSince(7)),
    ticket('NONE-1', untyped, waitingSince(7)),
    ticket('OFF-2', off, waitingSince(7))
  );
  assert.equal(loaded.rule.search(), 'issue id: OFF-1, PLAIN-1, OPEN-2, NONE-1, OFF-2');
  loaded.waiting.forEach((issue) => loaded.rule.action({issue}));
  assert.deepEqual(loaded.waiting.filter((issue) => issue.posted.length > 0).map((issue) => issue.id), ['OPEN-2']);
  assert.deepEqual(loaded.waiting.filter((issue) => issue.extensionProperties.autoReplyWaiting).map((issue) => issue.id), ['OPEN-1']);
  assert.equal(loaded.rule.search(), NO_ISSUES);
});

test('two projects with the same stored settings share the parsed settings but not the project type', async () => {
  const loaded = await loadModules('dispatch');
  const helpdesk = desk('HELP', [hoursRule('same', 6)]);
  const plain = {...desk('PLAIN', [hoursRule('same', 6)]), projectType: {typeName: 'standard'}};
  assert.equal(helpdesk.extensionProperties.autoReplyConfig, plain.extensionProperties.autoReplyConfig);
  loaded.waiting.push(
    ticket('PLAIN-1', plain, waitingSince(1)),
    ticket('HELP-1', helpdesk, waitingSince(1)),
    ticket('HELP-2', helpdesk, waitingSince(7)),
    ticket('PLAIN-2', plain, waitingSince(7))
  );
  assert.equal(loaded.rule.search(), 'issue id: PLAIN-1, HELP-2, PLAIN-2');
  assert.equal(
    loaded.common.readConfig(helpdesk as unknown as Project),
    loaded.common.readConfig(plain as unknown as Project)
  );
  loaded.waiting.forEach((issue) => loaded.rule.action({issue}));
  assert.deepEqual(loaded.waiting.filter((issue) => issue.posted.length > 0).map((issue) => issue.id), ['HELP-2']);
});

test('the search uses settings that changed between two runs in the same loaded module', async () => {
  const loaded = await loadModules('dispatch');
  const project = desk('SUP', [hoursRule('late', 6)]);
  const other = desk('OTHER', [hoursRule('other', 6)]);
  const reads = countReads(project);
  loaded.waiting.push(ticket('SUP-1', project, waitingSince(3)), ticket('OTHER-1', other, waitingSince(3)), ticket('SUP-2', project, waitingSince(4)));
  assert.equal(loaded.rule.search(), NO_ISSUES);

  project.extensionProperties.autoReplyConfig = stored([hoursRule('late', 2)]);
  assert.equal(loaded.rule.search(), 'issue id: SUP-1, SUP-2');

  project.extensionProperties.autoReplyConfig = stored([hoursRule('late', 2, {enabled: false})]);
  assert.equal(loaded.rule.search(), NO_ISSUES);

  project.extensionProperties.autoReplyConfig = stored([hoursRule('late', 2)], {enabled: false});
  assert.equal(loaded.rule.search(), 'issue id: SUP-1, SUP-2');

  project.extensionProperties.autoReplyConfig = stored([hoursRule('late', 6)]);
  assert.equal(loaded.rule.search(), NO_ISSUES);

  project.extensionProperties.autoReplyConfig = '';
  assert.equal(loaded.rule.search(), 'issue id: SUP-1, SUP-2');

  project.extensionProperties.autoReplyConfig = '{broken';
  assert.equal(loaded.rule.search(), 'issue id: SUP-1, SUP-2');
  assert.equal(reads.count, 7);
});

test('the action uses settings that changed between two calls in the same loaded module', async () => {
  const loaded = await loadModules('dispatch');
  const project = desk('SUP', [hoursRule('late', 6)]);
  const first = ticket('SUP-1', project, waitingSince(3));
  const second = ticket('SUP-2', project, waitingSince(3));
  const third = ticket('SUP-3', project, waitingSince(3));
  loaded.rule.action({issue: first});
  assert.deepEqual(first.posted, []);
  assert.equal(first.extensionProperties.autoReplyWaiting, true);

  project.extensionProperties.autoReplyConfig = stored([hoursRule('late', 2, {text: 'New text for {ticketId}.'})]);
  loaded.rule.action({issue: first});
  assert.deepEqual(first.posted, [{text: 'New text for SUP-1.', author: 'support-bot'}]);
  assert.equal(first.extensionProperties.autoReplyWaiting, false);

  project.extensionProperties.autoReplyConfig = stored([hoursRule('late', 6)]);
  loaded.rule.action({issue: second});
  assert.deepEqual(second.posted, []);
  assert.equal(second.extensionProperties.autoReplyWaiting, true);

  project.extensionProperties.autoReplyConfig = stored([hoursRule('late', 2)], {enabled: false});
  loaded.rule.action({issue: second});
  assert.deepEqual(second.posted, []);
  assert.equal(second.extensionProperties.autoReplyWaiting, false);

  project.extensionProperties.autoReplyConfig = stored([hoursRule('late', 2, {text: 'New text for {ticketId}.'})]);
  loaded.rule.action({issue: third});
  assert.deepEqual(third.posted, [{text: 'New text for SUP-3.', author: 'support-bot'}]);
});

test('a queued reply uses the rule text that is stored when it is sent', async () => {
  const loaded = await loadModules('dispatch');
  const received = {id: 'received', name: 'Received', trigger: 'created', text: 'Old text.'};
  const project = desk('SUP', [received]);
  const pendingState: State = {pending: {ruleId: 'received', trigger: 'created', at: Date.now()}, waiting: null, lastSentAt: null, sent: 0, followUps: 0};
  const first = ticket('SUP-1', project, pendingState);
  const second = ticket('SUP-2', project, pendingState);
  const third = ticket('SUP-3', project, pendingState);
  loaded.rule.action({issue: first});
  project.extensionProperties.autoReplyConfig = stored([{...received, text: 'New text.'}]);
  loaded.rule.action({issue: second});
  project.extensionProperties.autoReplyConfig = stored([{...received, text: 'New text.'}], {enabled: false});
  loaded.rule.action({issue: third});
  assert.deepEqual(first.posted.concat(second.posted, third.posted).map((entry) => entry.text), ['Old text.', 'New text.']);
  assert.equal(third.extensionProperties.autoReplyPending, false);
});

test('the queue rule uses settings that changed between two calls in the same loaded module', async () => {
  const loaded = await loadModules('enqueue');
  const project = desk('SUP', []);
  const first = ticket('SUP-1', project, null, {becomesReported: true});
  const second = ticket('SUP-2', project, null, {becomesReported: true});
  loaded.rule.action({issue: first});
  assert.equal(first.extensionProperties.autoReplyWaiting, false);
  project.extensionProperties.autoReplyConfig = stored([hoursRule('late', 6)]);
  loaded.rule.action({issue: second});
  assert.equal(second.extensionProperties.autoReplyWaiting, true);
  project.extensionProperties.autoReplyConfig = stored([]);
  loaded.rule.action({issue: first});
  assert.equal(first.extensionProperties.autoReplyWaiting, false);
});

test('a ticket is picked and answered with the second rule when only that one is due', async () => {
  const loaded = await loadModules('dispatch');
  const project = desk('SUP', [slaRule('sla', 30), hoursRule('late', 6)]);
  const far = Date.now() + 2 * HOUR;
  const near = Date.now() + 20 * MINUTE;
  const hoursOnly = ticket('SUP-1', project, waitingSince(7), {fields: {'First Reply': far}});
  const slaOnly = ticket('SUP-2', project, waitingSince(1), {fields: {'First Reply': near}});
  const both = ticket('SUP-3', project, waitingSince(7), {fields: {'First Reply': near}});
  const neither = ticket('SUP-4', project, waitingSince(1), {fields: {'First Reply': far}});
  const met = ticket('SUP-5', project, waitingSince(7), {fields: {'First Reply': null}});
  const unknown = ticket('SUP-6', project, waitingSince(1));
  const throwing = ticket('SUP-7', project, waitingSince(7));
  Object.defineProperty(throwing, 'fields', {
    get: () => {
      throw new Error('No such field');
    }
  });
  loaded.waiting.push(hoursOnly, slaOnly, both, neither, met, unknown, throwing);
  assert.equal(loaded.rule.search(), 'issue id: SUP-1, SUP-2, SUP-3, SUP-5, SUP-7');
  loaded.waiting.forEach((issue) => loaded.rule.action({issue}));
  assert.deepEqual(loaded.waiting.map((issue) => issue.posted.map((entry) => entry.text).join()), [
    'Reply late', 'Reply sla', 'Reply sla', '', 'Reply late', '', 'Reply late'
  ]);
});

test('a disabled rule or a rule for another event never makes a waiting ticket due', async () => {
  const loaded = await loadModules('dispatch');
  const project = desk('SUP', [
    hoursRule('off', 1, {enabled: false}),
    {id: 'reply', name: 'Reply', trigger: 'reply', wait: {type: 'hours', hours: 1}, text: 'Reply.'},
    {id: 'both', name: 'Both', trigger: 'both', wait: {type: 'hours', hours: 1}, text: 'Both.'},
    hoursRule('late', 6)
  ]);
  const early = ticket('SUP-1', project, waitingSince(3));
  const due = ticket('SUP-2', project, waitingSince(7));
  loaded.waiting.push(early, due);
  assert.equal(loaded.rule.search(), 'issue id: SUP-2');
  loaded.waiting.forEach((issue) => loaded.rule.action({issue}));
  assert.deepEqual(early.posted, []);
  assert.deepEqual(due.posted.map((entry) => entry.text), ['Reply late']);
});

test('resolved, expired and exhausted tickets are returned so that the action ends their waiting', async () => {
  const loaded = await loadModules('dispatch');
  const project = desk('SUP', [slaRule('sla', 30)]);
  const reads = countReads(project);
  const control = ticket('SUP-1', project, waitingSince(1));
  const resolved = ticket('SUP-2', project, waitingSince(1), {isResolved: true});
  const expired = ticket('SUP-3', project, waitingSince(31 * DAY + 1));
  const lastDay = ticket('SUP-4', project, waitingSince(31 * DAY - 1));
  const exhausted = ticket('SUP-5', project, waitingSince(1, {followUps: 5, sent: 5, lastSentAt: Date.now() - 2 * HOUR}));
  const almost = ticket('SUP-6', project, waitingSince(1, {followUps: 4, sent: 4, lastSentAt: Date.now() - 2 * HOUR}));
  const stale = ticket('SUP-7', project, null, {extensionProperties: {autoReplyState: null, autoReplyWaiting: true}});
  loaded.waiting.push(control, resolved, expired, lastDay, exhausted, almost, stale);
  assert.equal(loaded.rule.search(), 'issue id: SUP-2, SUP-3, SUP-5, SUP-7');
  assert.equal(reads.count, 1);
  assert.equal(loaded.clock.calls.length, 1);

  loaded.waiting.forEach((issue) => loaded.rule.action({issue}));
  assert.deepEqual(loaded.waiting.flatMap((issue) => issue.posted), []);
  assert.deepEqual(loaded.waiting.filter((issue) => issue.extensionProperties.autoReplyWaiting).map((issue) => issue.id), ['SUP-1', 'SUP-4', 'SUP-6']);
  assert.equal(stateOf(exhausted).followUps, 5);
  assert.equal(expired.extensionProperties.autoReplyState, null);
});

test('a project whose tickets all stop waiting does not need the local time', async () => {
  const loaded = await loadModules('dispatch');
  const project = desk('SUP', [hoursRule('late', 6)], {timeZone: 'Mars/Phobos'});
  loaded.clock.broken.push('Mars/Phobos');
  loaded.waiting.push(
    ticket('SUP-1', project, waitingSince(7), {isResolved: true}),
    ticket('SUP-2', project, waitingSince(32 * DAY)),
    ticket('SUP-3', project, waitingSince(7, {followUps: 5}))
  );
  assert.equal(loaded.rule.search(), 'issue id: SUP-1, SUP-2, SUP-3');
  assert.deepEqual(loaded.clock.calls, []);
});

test('the local time is taken once per project and run, in the time zone of that project', async () => {
  const loaded = await loadModules('dispatch');
  const today = {schedule: {type: 'period', from: '2026-12-28T00:00', to: '2026-12-29T00:00'}};
  const berlin = desk('BER', [hoursRule('today', 6, today)]);
  const auckland = desk('AKL', [hoursRule('today', 6, today)], {timeZone: 'Pacific/Auckland'});
  const nightShift = desk('NYC', [hoursRule('night', 6, {schedule: {type: 'outsideHours', days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00'}})], {timeZone: 'America/New_York'});
  loaded.clock.zones['Pacific/Auckland'] = '2026-12-29T00:00';
  loaded.clock.zones['America/New_York'] = '2026-12-28T06:00';
  for (let round = 1; round <= 3; round++) {
    [berlin, auckland, nightShift].forEach((project) => {
      loaded.waiting.push(ticket(project.key + '-' + round, project, waitingSince(7)));
    });
  }
  assert.equal(loaded.rule.search(), 'issue id: BER-1, NYC-1, BER-2, NYC-2, BER-3, NYC-3');
  assert.deepEqual(loaded.clock.calls, ['Europe/Berlin', 'Pacific/Auckland', 'America/New_York']);

  loaded.clock.zones['America/New_York'] = '2026-12-28T09:00';
  loaded.clock.zones['Pacific/Auckland'] = '2026-12-28T23:59';
  assert.equal(loaded.rule.search(), 'issue id: BER-1, AKL-1, BER-2, AKL-2, BER-3, AKL-3');

  loaded.waiting.forEach((issue) => loaded.rule.action({issue}));
  assert.deepEqual(loaded.waiting.filter((issue) => issue.posted.length === 0).map((issue) => issue.id), ['NYC-1', 'NYC-2', 'NYC-3']);
});

test('a project with an empty or unusable stored time zone falls back to the default zone', async () => {
  const loaded = await loadModules('dispatch');
  const empty = desk('EMPTY', [hoursRule('late', 6)], {timeZone: ''});
  const malformed = desk('BAD', [hoursRule('late', 6)], {timeZone: 'Europe/Ber lin'});
  const missing = desk('MISSING', [hoursRule('late', 6)], {timeZone: null});
  const weekend = desk('WEEKEND', [hoursRule('late', 6, {schedule: {type: 'period', from: '2026-12-29T00:00'}})], {timeZone: ''});
  loaded.waiting.push(
    ticket('EMPTY-1', empty, waitingSince(7)),
    ticket('BAD-1', malformed, waitingSince(7)),
    ticket('MISSING-1', missing, waitingSince(7)),
    ticket('WEEKEND-1', weekend, waitingSince(7)),
    ticket('EMPTY-2', empty, waitingSince(5))
  );
  assert.equal(loaded.rule.search(), 'issue id: EMPTY-1, BAD-1, MISSING-1');
  assert.deepEqual(loaded.clock.calls, [undefined, undefined, undefined, undefined]);
  loaded.waiting.forEach((issue) => loaded.rule.action({issue}));
  assert.deepEqual(loaded.waiting.filter((issue) => issue.posted.length > 0).map((issue) => issue.id), ['EMPTY-1', 'BAD-1', 'MISSING-1']);
});

test('more than 20 projects with different settings keep their own settings in one module', async () => {
  const loaded = await loadModules('dispatch');
  const projects = Array.from({length: 45}, (_item, index) => desk('P' + (index + 1), [hoursRule('r' + (index + 1), index + 1)]));
  const reads = projects.map(countReads);
  projects.forEach((project) => {
    loaded.waiting.push(ticket(project.key + '-1', project, waitingSince(10.5)));
  });
  projects.slice().reverse().forEach((project) => {
    loaded.waiting.push(ticket(project.key + '-2', project, waitingSince(20.5)));
  });
  const first = projects.slice(0, 10).map((project) => project.key + '-1');
  const second = projects.slice(0, 20).reverse().map((project) => project.key + '-2');
  const expected = 'issue id: ' + first.concat(second).join(', ');
  assert.equal(loaded.rule.search(), expected);
  assert.deepEqual(reads.map((entry) => entry.count), projects.map(() => 1));
  assert.equal(loaded.clock.calls.length, 45);
  assert.equal(loaded.rule.search(), expected);

  loaded.waiting.forEach((issue) => loaded.rule.action({issue}));
  const posted = loaded.waiting.filter((issue) => issue.posted.length > 0).map((issue) => issue.id + ': ' + issue.posted[0].text);
  assert.deepEqual(posted, first.concat(second).map((id) => id + ': Reply r' + id.slice(1, id.indexOf('-'))));
  assert.equal(loaded.rule.search(), NO_ISSUES);

  projects.forEach((project, index) => {
    const settings = loaded.common.readConfig(project as unknown as Project);
    assert.equal(settings.rules[0].wait.hours, index + 1);
    assert.equal(settings.rules[0].id, 'r' + (index + 1));
  });
});

test('the search reads at most 500 waiting tickets and returns at most 50', async () => {
  const loaded = await loadModules('dispatch');
  const project = desk('SUP', [hoursRule('late', 6)]);
  const reads = countReads(project);
  for (let index = 1; index <= 600; index++) {
    loaded.waiting.push(ticket('SUP-' + index, project, waitingSince(index > 480 ? 7 : 1)));
  }
  assert.equal(loaded.rule.search(), ids(loaded.waiting.slice(480, 500)));
  assert.equal(loaded.reads.waiting, 500);
  assert.equal(reads.count, 1);

  loaded.reads.waiting = 0;
  loaded.waiting.forEach((issue, index) => {
    issue.extensionProperties.autoReplyState = JSON.stringify(waitingSince(index % 2 === 0 ? 7 : 1));
  });
  assert.equal(loaded.rule.search(), ids(loaded.waiting.filter((_issue, index) => index % 2 === 0).slice(0, 50)));
  assert.equal(loaded.reads.waiting, 99);
});

test('queued replies come first and a ticket that is queued and waiting is listed once', async () => {
  const loaded = await loadModules('dispatch');
  const project = desk('SUP', [hoursRule('late', 6)]);
  const both = ticket('SUP-1', project, waitingSince(7, {pending: {ruleId: 'late', trigger: 'reply', at: Date.now()}}));
  const due = ticket('SUP-2', project, waitingSince(7));
  const queued = ticket('SUP-3', project, {pending: {ruleId: 'late', trigger: 'reply', at: Date.now()}, waiting: null, lastSentAt: null, sent: 0, followUps: 0});
  loaded.waiting.push(due, both);
  loaded.pending.push(queued, both);
  assert.equal(loaded.rule.search(), 'issue id: SUP-3, SUP-1, SUP-2');
});

test('parsed settings are frozen in depth and stay unchanged when a tool builds new settings from them', async () => {
  const loaded = await loadModules('dispatch');
  const rules = [
    hoursRule('first', 6, {schedule: {type: 'outsideHours', days: [5, 1, 3], start: '08:00', end: '16:00'}}),
    slaRule('second', 30)
  ];
  const project = desk('SUP', rules);
  const settings = loaded.common.readConfig(project as unknown as Project);
  const before = JSON.stringify(settings);
  assert.equal(Object.isFrozen(settings), true);
  assert.equal(Object.isFrozen(settings.rules), true);
  settings.rules.forEach((rule) => {
    assert.equal(Object.isFrozen(rule), true);
    assert.equal(Object.isFrozen(rule.wait), true);
    assert.equal(Object.isFrozen(rule.schedule), true);
    assert.equal(Object.isFrozen(rule.schedule.days), true);
  });
  assert.throws(() => {
    settings.enabled = false;
  }, TypeError);
  assert.throws(() => {
    settings.rules[0].wait.hours = 1;
  }, TypeError);
  assert.throws(() => {
    settings.rules[0].schedule.days.push(7);
  }, TypeError);

  const renamed = loaded.config.saveRule(settings, settings.rules[1], {name: 'Renamed', wait: {type: 'hours', hours: 3}}, 'first');
  assert.deepEqual(renamed.config.rules.map((rule) => rule.name), ['Renamed', 'Rule first']);
  const added = loaded.config.saveRule(settings, null, {name: 'Added', text: 'Hello.'}, 'last');
  assert.equal(added.config.rules.length, 3);
  const disabled = loaded.config.setRuleEnabled(settings, settings.rules[0], false);
  assert.equal(disabled.rule.enabled, false);
  const off = loaded.config.normalize({...settings, enabled: false});
  assert.equal(off.enabled, false);
  assert.equal(Object.isFrozen(off), false);
  assert.equal(Object.isFrozen(renamed.config.rules[1].schedule.days), false);
  assert.equal(JSON.stringify(settings), before);
  assert.equal(loaded.common.readConfig(project as unknown as Project), settings);

  loaded.common.saveConfig(project as unknown as Project, off, null, true);
  const saved = loaded.common.readConfig(project as unknown as Project);
  assert.notEqual(saved, settings);
  assert.equal(saved.enabled, false);
  assert.equal(settings.enabled, true);
});

test('settings are parsed again after more than 20 different stored texts and never mixed up', async () => {
  const loaded = await loadModules('dispatch');
  const project = desk('SUP', []);
  const read = (hours: number) => {
    project.extensionProperties.autoReplyConfig = stored([hoursRule('late', hours)]);
    return loaded.common.readConfig(project as unknown as Project);
  };
  const first = read(1);
  assert.equal(read(1), first);
  for (let hours = 2; hours <= 20; hours++) {
    assert.equal(read(hours).rules[0].wait.hours, hours);
  }
  assert.equal(read(1), first);
  assert.equal(read(21).rules[0].wait.hours, 21);
  const again = read(1);
  assert.notEqual(again, first);
  assert.deepEqual(again, first);
  for (let hours = 60; hours >= 1; hours--) {
    assert.equal(read(hours).rules[0].wait.hours, hours);
  }
  const unset = {...project, extensionProperties: {}} as unknown as Project;
  assert.deepEqual(loaded.common.readConfig(unset), loaded.config.defaults());
  assert.equal(loaded.common.readConfig(unset), loaded.common.readConfig(unset));
  assert.equal(Object.isFrozen(loaded.common.readConfig(unset).rules), true);
});

test('a time zone that the server rejects stops the search, as it did before the settings were cached', async () => {
  const loaded = await loadModules('dispatch');
  const fine = desk('FINE', [hoursRule('late', 6)]);
  const broken = desk('BROKEN', [hoursRule('late', 6)], {timeZone: 'Mars/Phobos'});
  loaded.clock.broken.push('Mars/Phobos');
  loaded.waiting.push(ticket('FINE-1', fine, waitingSince(7)), ticket('BROKEN-1', broken, waitingSince(7)));
  assert.throws(() => loaded.rule.search(), /Unknown time zone/);
  assert.throws(() => loaded.rule.action({issue: loaded.waiting[1]}), /Unknown time zone/);
  assert.equal(loaded.waiting[1].extensionProperties.autoReplyWaiting, true);
});
