const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const errors = require('../src/errors');
const i18n = require('../src/i18n');

const API = '@jetbrains/youtrack-scripting-api/';

const HOUR = 3600000;
const LATE = {id: 'late', name: 'No reply yet', trigger: 'unanswered', wait: {type: 'hours', hours: 6}, text: 'We are on it, {reporter}.'};
const SLA = {id: 'sla', name: 'SLA at risk', trigger: 'unanswered', wait: {type: 'sla', field: 'First Reply', before: 30}, text: 'We are on it.'};
const AGENT = {login: 'agent', type: {typeName: 'standard'}, hasPermission: () => true};
const BOT = {login: 'support-bot', type: {typeName: 'standard'}, hasPermission: () => true};
const CUSTOMER = {login: 'customer', visibleName: 'Chris Customer', type: {typeName: 'reporter'}, extensionProperties: {}};

function load(name, entities) {
  const filename = require.resolve('../src/' + name);
  const stubs = {[API + 'entities']: entities, [API + 'date-time']: {format: () => '2026-12-28T12:00'}};
  const loaded = {exports: {}};
  const run = vm.compileFunction(fs.readFileSync(filename, 'utf8'), ['require', 'module', 'exports'], {filename: filename});
  run((id) => stubs[id] || load(id.slice(2), entities), loaded, loaded.exports);
  return loaded.exports;
}

function iterable(items, onRead) {
  return {
    *values() {
      for (const item of items) {
        onRead();
        yield item;
      }
    }
  };
}

function loadRule(name, found) {
  return load(name, {
    Issue: {onSchedule: (rule) => rule, onChange: (rule) => rule, findByExtensionProperties: found},
    ProjectType: {HELPDESK: {typeName: 'helpdesk'}},
    UserType: {REPORTER: {typeName: 'reporter'}},
    User: {findByLogin: (login) => (login === BOT.login ? BOT : null)}
  }).rule;
}

function helpdesk(rules) {
  return {
    name: 'Support',
    projectType: {typeName: 'helpdesk'},
    isAgent: (user) => user.login !== CUSTOMER.login,
    extensionProperties: {
      autoReplyConfig: JSON.stringify({enabled: true, author: BOT.login, timeZone: 'Europe/Berlin', rules: rules})
    }
  };
}

function ticket(id, rules, state, changes) {
  const posted = [];
  return Object.assign({
    id: id,
    summary: 'Printer is on fire',
    project: helpdesk(rules),
    reporter: CUSTOMER,
    isReported: true,
    isResolved: false,
    fields: {},
    posted: posted,
    comments: {added: added([])},
    extensionProperties: {autoReplyState: state ? JSON.stringify(state) : null, autoReplyWaiting: !!(state && state.waiting)},
    addComment: (text, author) => {
      posted.push({text: text, author: author.login});
      return {permittedGroups: {clear: () => {}}, permittedUsers: {clear: () => {}}};
    }
  }, changes);
}

function added(comments) {
  return {forEach: (visit) => comments.forEach(visit), isNotEmpty: () => comments.length > 0};
}

function comment(author, created, isPublic) {
  return {author: author, created: created, permittedGroups: {isEmpty: () => true}, permittedUsers: {isEmpty: () => isPublic}};
}

function stateOf(issue) {
  return JSON.parse(issue.extensionProperties.autoReplyState);
}

function waitingSince(hours) {
  return {pending: null, waiting: {since: Date.now() - hours * HOUR}, lastSentAt: null, sent: 0, followUps: 0};
}

test('the dispatch rule reads at most 50 pending tickets per run', () => {
  const issues = Array.from({length: 500}, (item, index) => ({id: 'SUP-' + (index + 1)}));
  let reads = 0;
  const rule = loadRule('dispatch', (properties) => iterable(properties.autoReplyPending ? issues : [], () => {
    reads++;
  }));
  assert.equal(rule.search(), 'issue id: ' + issues.slice(0, 50).map((issue) => issue.id).join(', '));
  assert.equal(reads, 50);
});

test('the dispatch rule finds nothing when no ticket is pending or waiting', () => {
  const rule = loadRule('dispatch', () => iterable([], () => {}));
  assert.equal(rule.search(), 'created: 1970-01-01');
});

test('the dispatch rule picks waiting tickets only when a follow-up is due', () => {
  const early = ticket('SUP-1', [LATE], waitingSince(5));
  const due = ticket('SUP-2', [LATE], waitingSince(7));
  const atRisk = ticket('SUP-3', [SLA], waitingSince(1), {fields: {'First Reply': Date.now() + 20 * 60000}});
  const safe = ticket('SUP-4', [SLA], waitingSince(1), {fields: {'First Reply': Date.now() + 2 * HOUR}});
  const met = ticket('SUP-5', [SLA], waitingSince(1), {fields: {'First Reply': null}});
  const resolved = ticket('SUP-6', [LATE], waitingSince(1), {isResolved: true});
  const waiting = [early, due, atRisk, safe, met, resolved];
  const rule = loadRule('dispatch', (properties) => iterable(properties.autoReplyWaiting ? waiting : [], () => {}));
  assert.equal(rule.search(), 'issue id: SUP-2, SUP-3, SUP-6');
});

test('a follow-up is sent once and ends the waiting', () => {
  const issue = ticket('SUP-2', [LATE], waitingSince(7));
  const rule = loadRule('dispatch', () => iterable([], () => {}));
  rule.action({issue: issue});
  rule.action({issue: issue});
  assert.deepEqual(issue.posted, [{text: 'We are on it, Chris Customer.', author: 'support-bot'}]);
  assert.equal(stateOf(issue).waiting, null);
  assert.equal(stateOf(issue).followUps, 1);
  assert.equal(issue.extensionProperties.autoReplyWaiting, false);
  assert.equal(JSON.parse(issue.project.extensionProperties.autoReplyStatus).sent, 1);
});

test('no follow-up is sent before it is due or in a resolved ticket', () => {
  const state = waitingSince(5);
  const early = ticket('SUP-1', [LATE], state);
  const resolved = ticket('SUP-6', [LATE], waitingSince(7), {isResolved: true});
  const rule = loadRule('dispatch', () => iterable([], () => {}));
  rule.action({issue: early});
  rule.action({issue: resolved});
  assert.deepEqual(early.posted.concat(resolved.posted), []);
  assert.deepEqual(stateOf(early), state);
  assert.equal(resolved.extensionProperties.autoReplyWaiting, false);
});

test('a ticket waits after a customer message until an agent replies in public', () => {
  const rule = loadRule('enqueue', () => iterable([], () => {}));
  const issue = ticket('SUP-7', [LATE], null, {becomesReported: true});
  assert.equal(rule.guard({issue: issue}), true);
  rule.action({issue: issue});
  assert.equal(issue.extensionProperties.autoReplyWaiting, true);
  const since = stateOf(issue).waiting.since;

  Object.assign(issue, {becomesReported: false, comments: {added: added([comment(AGENT, Date.now(), false)])}});
  rule.action({issue: issue});
  assert.equal(stateOf(issue).waiting.since, since);

  issue.comments = {added: added([comment(AGENT, Date.now(), true)])};
  rule.action({issue: issue});
  assert.equal(issue.extensionProperties.autoReplyWaiting, false);

  issue.comments = {added: added([comment(CUSTOMER, Date.now(), true)])};
  rule.action({issue: issue});
  assert.equal(issue.extensionProperties.autoReplyWaiting, true);

  Object.assign(issue, {becomesResolved: true, comments: {added: added([])}});
  assert.equal(rule.guard({issue: issue}), true);
  rule.action({issue: issue});
  assert.equal(issue.extensionProperties.autoReplyWaiting, false);
});

test('the automatic reply itself does not end the waiting, a manual reply of the same account does', () => {
  const rule = loadRule('enqueue', () => iterable([], () => {}));
  const sentAt = Date.now() - 2 * HOUR;
  const state = Object.assign(waitingSince(3), {lastSentAt: sentAt, sent: 1});
  const issue = ticket('SUP-8', [LATE], state, {comments: {added: added([comment(BOT, sentAt + 500, true)])}});
  rule.action({issue: issue});
  assert.equal(issue.extensionProperties.autoReplyWaiting, true);
  issue.comments = {added: added([comment(BOT, Date.now(), true)])};
  rule.action({issue: issue});
  assert.equal(issue.extensionProperties.autoReplyWaiting, false);
});

test('tickets do not wait in projects without a follow-up rule', () => {
  const rule = loadRule('enqueue', () => iterable([], () => {}));
  const always = {id: 'received', name: 'Received', trigger: 'created', text: 'We received {ticketId}.'};
  const issue = ticket('SUP-9', [always], null, {becomesReported: true});
  rule.action({issue: issue});
  assert.equal(issue.extensionProperties.autoReplyWaiting, false);
  assert.equal(issue.extensionProperties.autoReplyPending, true);
  assert.equal(stateOf(issue).pending.ruleId, 'received');
});

test('the account that replies must be an agent who may comment', () => {
  let agent = true;
  let mayComment = true;
  const author = {hasPermission: () => mayComment};
  const project = {isAgent: () => agent};
  const common = load('common', {User: {findByLogin: (login) => (login === 'support-bot' ? author : null)}});
  assert.equal(common.resolveAuthor('support-bot', project), author);
  agent = false;
  assert.throws(() => common.resolveAuthor('support-bot', project), {code: 'authorNotAllowed'});
  agent = true;
  mayComment = false;
  assert.throws(() => common.resolveAuthor('support-bot', project), {code: 'authorNotAllowed'});
  assert.throws(() => common.resolveAuthor('nobody', project), {code: 'authorNotFound'});
  assert.throws(() => common.resolveAuthor('', project), {code: 'authorRequired'});
});

test('unexpected errors are masked for the user and kept for the log', () => {
  const internal = new Error('internal detail');
  assert.equal(i18n.errorMessage('en', internal), 'Unexpected error. The details are in the log of the app.');
  assert.equal(i18n.errorMessage('de', internal), 'Unerwarteter Fehler. Die Details stehen im Log der App.');
  assert.match(errors.describe(internal), /^internal detail\n/);
  assert.equal(errors.describe('plain'), 'plain');
});

test('only the error codes of the app are translated', () => {
  assert.equal(i18n.isKnown({code: 'constructor'}), false);
  assert.equal(i18n.isKnown({code: 404}), false);
  assert.equal(i18n.errorMessage('de', errors.failure('authorBanned', {login: 'support-bot'})), 'Das Benutzerkonto support-bot ist gesperrt.');
});
