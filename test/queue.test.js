const test = require('node:test');
const assert = require('node:assert/strict');
const queue = require('../src/queue');
const template = require('../src/template');

const NOW = 1800000000000;
const HOUR = 3600000;

test('a new ticket gets exactly one automatic reply', () => {
  let state = queue.empty();
  assert.equal(queue.canEnqueue(state, 'created', NOW, 24), true);
  state = queue.enqueue(state, 'night', 'created', NOW);
  assert.equal(queue.canEnqueue(state, 'created', NOW, 24), false);
  assert.equal(queue.canEnqueue(state, 'reply', NOW, 24), false);
  state = queue.markSent(state, NOW);
  assert.deepEqual(state, {pending: null, lastSentAt: NOW, sent: 1});
  assert.equal(queue.canEnqueue(state, 'created', NOW + 48 * HOUR, 24), false);
});

test('customer replies are answered again only after the cooldown', () => {
  const state = queue.markSent(queue.empty(), NOW);
  assert.equal(queue.canEnqueue(state, 'reply', NOW + 23 * HOUR, 24), false);
  assert.equal(queue.canEnqueue(state, 'reply', NOW + 24 * HOUR, 24), true);
  assert.equal(queue.canEnqueue(queue.empty(), 'reply', NOW, 24), true);
});

test('dropping keeps the history and serializing round-trips', () => {
  const sent = queue.markSent(queue.empty(), NOW);
  const dropped = queue.drop(queue.enqueue(sent, 'night', 'reply', NOW + HOUR));
  assert.deepEqual(dropped, sent);
  assert.equal(queue.serialize(queue.empty()), null);
  const pending = queue.enqueue(sent, 'night', 'reply', NOW + HOUR);
  assert.deepEqual(queue.parse(queue.serialize(pending)), pending);
  assert.deepEqual(queue.parse('not json'), queue.empty());
  assert.deepEqual(queue.parse('{"pending":{"ruleId":1}}'), queue.empty());
});

test('renders known placeholders and leaves everything else alone', () => {
  const values = {ticketId: 'SUP-1', summary: 'Import fails', reporter: 'Alex Example', project: 'Support'};
  assert.equal(
    template.render('Hello {reporter}, we received {ticketId} "{summary}" in {project}. {unknown} {}', values),
    'Hello Alex Example, we received SUP-1 "Import fails" in Support. {unknown} {}'
  );
  assert.equal(template.render('Hello {reporter}!', {}), 'Hello !');
});
