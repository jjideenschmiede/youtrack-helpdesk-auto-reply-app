const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const errors = require('../src/errors');
const i18n = require('../src/i18n');

const API = '@jetbrains/youtrack-scripting-api/';

function load(name, entities) {
  const filename = require.resolve('../src/' + name);
  const stubs = {[API + 'entities']: entities, [API + 'date-time']: {}};
  const loaded = {exports: {}};
  const run = vm.compileFunction(fs.readFileSync(filename, 'utf8'), ['require', 'module', 'exports'], {filename: filename});
  run((id) => stubs[id] || load(id.slice(2), entities), loaded, loaded.exports);
  return loaded.exports;
}

function loadDispatch(issues, onRead) {
  const pending = {
    *values() {
      for (const issue of issues) {
        onRead();
        yield issue;
      }
    }
  };
  return load('dispatch', {Issue: {onSchedule: (rule) => rule, findByExtensionProperties: () => pending}});
}

test('the dispatch rule reads at most 50 pending tickets per run', () => {
  const issues = Array.from({length: 500}, (item, index) => ({id: 'SUP-' + (index + 1)}));
  let reads = 0;
  const {rule} = loadDispatch(issues, () => {
    reads++;
  });
  assert.equal(rule.search(), 'issue id: ' + issues.slice(0, 50).map((issue) => issue.id).join(', '));
  assert.equal(reads, 50);
});

test('the dispatch rule finds nothing when no ticket is pending', () => {
  const {rule} = loadDispatch([], () => {});
  assert.equal(rule.search(), 'created: 1970-01-01');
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
