import {test, vi} from 'vitest';
import assert from 'node:assert/strict';
import * as errors from '../src/backend/errors';
import * as i18n from '../src/backend/i18n';
import type {Project} from '@jetbrains/youtrack-scripting-api/entities';
import type {State} from '../src/backend/queue';

const API = '@jetbrains/youtrack-scripting-api/';
const HOUR = 3600000;
const MINUTE = 60000;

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

type Found = (properties: Record<string, unknown>) => {values: () => Iterator<unknown>};

const LATE = {id: 'late', name: 'No reply yet', trigger: 'unanswered', wait: {type: 'hours', hours: 6}, text: 'We are on it, {reporter}.'};
const SLA = {id: 'sla', name: 'SLA at risk', trigger: 'unanswered', wait: {type: 'sla', field: 'First Reply', before: 30}, text: 'We are on it.'};
const AGENT: Account = {login: 'agent', type: {typeName: 'standard'}, hasPermission: () => true};
const BOT: Account = {login: 'support-bot', type: {typeName: 'standard'}, hasPermission: () => true};
const CUSTOMER: Account = {login: 'customer', visibleName: 'Chris Customer', type: {typeName: 'reporter'}, extensionProperties: {}};

const MODULES = {
  common: () => import('../src/backend/common'),
  dispatch: () => import('../src/backend/dispatch'),
  enqueue: () => import('../src/backend/enqueue')
};

async function load<Name extends keyof typeof MODULES>(name: Name, entities: object): Promise<Awaited<ReturnType<(typeof MODULES)[Name]>>> {
  vi.resetModules();
  vi.doMock(API + 'entities', () => entities);
  vi.doMock(API + 'date-time', () => ({format: () => '2026-12-28T12:00'}));
  return await MODULES[name]() as Awaited<ReturnType<(typeof MODULES)[Name]>>;
}

function iterable(items: unknown[], onRead: () => void) {
  return {
    *values() {
      for (const item of items) {
        onRead();
        yield item;
      }
    }
  };
}

async function loadRule(name: 'dispatch' | 'enqueue', found: Found): Promise<LoadedRule> {
  const loaded = await load(name, {
    Issue: {onSchedule: (rule: unknown) => rule, onChange: (rule: unknown) => rule, findByExtensionProperties: found},
    ProjectType: {HELPDESK: {typeName: 'helpdesk'}},
    UserType: {REPORTER: {typeName: 'reporter'}},
    User: {findByLogin: (login: string) => (login === BOT.login ? BOT : null)}
  });
  return loaded.rule as unknown as LoadedRule;
}

let desks = 0;

function helpdesk(rules: unknown[]): Desk {
  return {
    key: 'SUP' + ++desks,
    name: 'Support',
    projectType: {typeName: 'helpdesk'},
    isAgent: (user) => user.login !== CUSTOMER.login,
    extensionProperties: {
      autoReplyConfig: JSON.stringify({enabled: true, author: BOT.login, timeZone: 'Europe/Berlin', rules})
    }
  };
}

function added(comments: Comment[]): Added {
  return {forEach: (visit) => comments.forEach(visit), isNotEmpty: () => comments.length > 0};
}

function ticket(id: string, rules: unknown[], state: State | null, changes?: Partial<Ticket>): Ticket {
  const posted: Ticket['posted'] = [];
  return {
    id,
    summary: 'Printer is on fire',
    project: helpdesk(rules),
    reporter: CUSTOMER,
    isReported: true,
    isResolved: false,
    fields: {},
    posted,
    comments: {added: added([])},
    extensionProperties: {autoReplyState: state ? JSON.stringify(state) : null, autoReplyWaiting: !!(state && state.waiting)},
    addComment: (text, author) => {
      posted.push({text, author: author.login});
      return {permittedGroups: {clear: () => {}}, permittedUsers: {clear: () => {}}};
    },
    ...changes
  };
}

function comment(author: Account, created: number, isPublic: boolean): Comment {
  return {author, created, permittedGroups: {isEmpty: () => true}, permittedUsers: {isEmpty: () => isPublic}};
}

function stateOf(issue: Ticket): State {
  return JSON.parse(String(issue.extensionProperties.autoReplyState)) as State;
}

function waitingSince(hours: number): State {
  return {pending: null, waiting: {since: Date.now() - hours * HOUR}, lastSentAt: null, sent: 0, followUps: 0};
}

const nothing: Found = () => iterable([], () => {});

test('the dispatch rule reads at most 50 pending tickets per run', async () => {
  const issues = Array.from({length: 500}, (_item, index) => ({id: 'SUP-' + (index + 1)}));
  let reads = 0;
  const rule = await loadRule('dispatch', (properties) => iterable(properties.autoReplyPending ? issues : [], () => {
    reads++;
  }));
  assert.equal(rule.search(), 'issue id: ' + issues.slice(0, 50).map((issue) => issue.id).join(', '));
  assert.equal(reads, 50);
});

test('the dispatch rule finds nothing when no ticket is pending or waiting', async () => {
  const rule = await loadRule('dispatch', nothing);
  assert.equal(rule.search(), 'created: 1970-01-01');
});

test('the dispatch rule picks waiting tickets only when a follow-up is due', async () => {
  const early = ticket('SUP-1', [LATE], waitingSince(5));
  const due = ticket('SUP-2', [LATE], waitingSince(7));
  const atRisk = ticket('SUP-3', [SLA], waitingSince(1), {fields: {'First Reply': Date.now() + 20 * MINUTE}});
  const safe = ticket('SUP-4', [SLA], waitingSince(1), {fields: {'First Reply': Date.now() + 2 * HOUR}});
  const met = ticket('SUP-5', [SLA], waitingSince(1), {fields: {'First Reply': null}});
  const resolved = ticket('SUP-6', [LATE], waitingSince(1), {isResolved: true});
  const waiting = [early, due, atRisk, safe, met, resolved];
  const rule = await loadRule('dispatch', (properties) => iterable(properties.autoReplyWaiting ? waiting : [], () => {}));
  assert.equal(rule.search(), 'issue id: SUP-2, SUP-3, SUP-6');
});

test('the dispatch rule reads the settings of a project once per run', async () => {
  const project = helpdesk([LATE]);
  const raw = project.extensionProperties.autoReplyConfig;
  let reads = 0;
  Object.defineProperty(project.extensionProperties, 'autoReplyConfig', {
    get: () => {
      reads++;
      return raw;
    }
  });
  const waiting = [5, 7, 8].map((hours, index) => ticket('SUP-' + (index + 1), [], waitingSince(hours), {project}));
  const rule = await loadRule('dispatch', (properties) => iterable(properties.autoReplyWaiting ? waiting : [], () => {}));
  assert.equal(rule.search(), 'issue id: SUP-2, SUP-3');
  assert.equal(reads, 1);
});

test('projects without a key are not mixed up in one run', async () => {
  const due = ticket('SUP-1', [LATE], waitingSince(7));
  const off = ticket('SUP-2', [{...LATE, wait: {type: 'hours', hours: 48}}], waitingSince(7));
  Object.assign(due.project, {key: undefined});
  Object.assign(off.project, {key: undefined});
  const waiting = [off, due];
  const rule = await loadRule('dispatch', (properties) => iterable(properties.autoReplyWaiting ? waiting : [], () => {}));
  assert.equal(rule.search(), 'issue id: SUP-1');
});

test('stored settings cannot be changed by the code that reads them', async () => {
  const common = await load('common', {});
  const settings = common.readConfig(helpdesk([LATE]) as unknown as Project);
  assert.throws(() => {
    settings.rules[0].enabled = false;
  }, TypeError);
  assert.throws(() => {
    settings.rules.push(settings.rules[0]);
  }, TypeError);
});

test('a follow-up is sent once and ends the waiting', async () => {
  const issue = ticket('SUP-2', [LATE], waitingSince(7));
  const rule = await loadRule('dispatch', nothing);
  rule.action({issue});
  rule.action({issue});
  assert.deepEqual(issue.posted, [{text: 'We are on it, Chris Customer.', author: 'support-bot'}]);
  assert.equal(stateOf(issue).waiting, null);
  assert.equal(stateOf(issue).followUps, 1);
  assert.equal(issue.extensionProperties.autoReplyWaiting, false);
  assert.equal(JSON.parse(issue.project.extensionProperties.autoReplyStatus).sent, 1);
});

test('no follow-up is sent before it is due or in a resolved ticket', async () => {
  const state = waitingSince(5);
  const early = ticket('SUP-1', [LATE], state);
  const resolved = ticket('SUP-6', [LATE], waitingSince(7), {isResolved: true});
  const rule = await loadRule('dispatch', nothing);
  rule.action({issue: early});
  rule.action({issue: resolved});
  assert.deepEqual(early.posted.concat(resolved.posted), []);
  assert.deepEqual(stateOf(early), state);
  assert.equal(resolved.extensionProperties.autoReplyWaiting, false);
});

test('a ticket waits after a customer message until an agent replies in public', async () => {
  const rule = await loadRule('enqueue', nothing);
  const issue = ticket('SUP-7', [LATE], null, {becomesReported: true});
  assert.equal(rule.guard({issue}), true);
  rule.action({issue});
  assert.equal(issue.extensionProperties.autoReplyWaiting, true);
  const since = stateOf(issue).waiting?.since;

  Object.assign(issue, {becomesReported: false, comments: {added: added([comment(AGENT, Date.now(), false)])}});
  rule.action({issue});
  assert.equal(stateOf(issue).waiting?.since, since);

  issue.comments = {added: added([comment(AGENT, Date.now(), true)])};
  rule.action({issue});
  assert.equal(issue.extensionProperties.autoReplyWaiting, false);

  issue.comments = {added: added([comment(CUSTOMER, Date.now(), true)])};
  rule.action({issue});
  assert.equal(issue.extensionProperties.autoReplyWaiting, true);

  Object.assign(issue, {becomesResolved: true, comments: {added: added([])}});
  assert.equal(rule.guard({issue}), true);
  rule.action({issue});
  assert.equal(issue.extensionProperties.autoReplyWaiting, false);
});

test('the automatic reply itself does not end the waiting, a manual reply of the same account does', async () => {
  const rule = await loadRule('enqueue', nothing);
  const sentAt = Date.now() - 2 * HOUR;
  const state: State = {...waitingSince(3), lastSentAt: sentAt, sent: 1};
  const issue = ticket('SUP-8', [LATE], state, {comments: {added: added([comment(BOT, sentAt + 500, true)])}});
  rule.action({issue});
  assert.equal(issue.extensionProperties.autoReplyWaiting, true);
  issue.comments = {added: added([comment(BOT, Date.now(), true)])};
  rule.action({issue});
  assert.equal(issue.extensionProperties.autoReplyWaiting, false);
});

test('tickets do not wait in projects without a follow-up rule', async () => {
  const rule = await loadRule('enqueue', nothing);
  const always = {id: 'received', name: 'Received', trigger: 'created', text: 'We received {ticketId}.'};
  const issue = ticket('SUP-9', [always], null, {becomesReported: true});
  rule.action({issue});
  assert.equal(issue.extensionProperties.autoReplyWaiting, false);
  assert.equal(issue.extensionProperties.autoReplyPending, true);
  assert.equal(stateOf(issue).pending?.ruleId, 'received');
});

test('the account that replies must be an agent who may comment', async () => {
  let agent = true;
  let mayComment = true;
  const author = {hasPermission: () => mayComment};
  const project = {isAgent: () => agent} as unknown as Project;
  const common = await load('common', {User: {findByLogin: (login: string) => (login === 'support-bot' ? author : null)}});
  assert.equal(common.resolveAuthor('support-bot', project), author);
  agent = false;
  assert.throws(() => common.resolveAuthor('support-bot', project), {code: 'authorNotAllowed'});
  agent = true;
  mayComment = false;
  assert.throws(() => common.resolveAuthor('support-bot', project), {code: 'authorNotAllowed'});
  assert.throws(() => common.resolveAuthor('nobody', project), {code: 'authorNotFound'});
  assert.throws(() => common.resolveAuthor('', project), {code: 'authorRequired'});
});

test('unexpected errors are masked for the user and kept for the log', async () => {
  const internal = new Error('internal detail');
  assert.equal(i18n.errorMessage('en', internal), 'Unexpected error. The details are in the log of the app.');
  assert.equal(i18n.errorMessage('de', internal), 'Unerwarteter Fehler. Die Details stehen im Log der App.');
  assert.match(errors.describe(internal), /^internal detail\n/);
  assert.equal(errors.describe('plain'), 'plain');
});

test('only the error codes of the app are translated', async () => {
  assert.equal(i18n.isKnown({code: 'constructor'}), false);
  assert.equal(i18n.isKnown({code: 404}), false);
  assert.equal(i18n.errorMessage('de', errors.failure('authorBanned', {login: 'support-bot'})), 'Das Benutzerkonto support-bot ist gesperrt.');
});
