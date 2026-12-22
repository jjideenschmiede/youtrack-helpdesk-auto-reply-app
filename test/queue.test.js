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

test('limits the automatic replies to one customer per hour', () => {
  let stored = null;
  for (let index = 0; index < queue.LIMITS.maxPerCustomer; index++) {
    const recent = queue.parseRecent(stored, NOW + index);
    assert.equal(queue.canReplyTo(recent), true);
    stored = queue.addRecent(recent, NOW + index);
  }
  assert.equal(queue.canReplyTo(queue.parseRecent(stored, NOW + 10)), false);
  assert.equal(queue.canReplyTo(queue.parseRecent(stored, NOW + HOUR + 1)), true);
  assert.equal(queue.parseRecent(stored, NOW + HOUR + 2).length, 2);
  assert.deepEqual(queue.parseRecent('broken', NOW), []);
  assert.deepEqual(queue.parseRecent(JSON.stringify(['x', NOW + HOUR, NOW - 1]), NOW), [NOW - 1]);
});

test('customer values cannot inject Markdown, mentions or links', () => {
  const text = template.render('Hi {reporter}: **{summary}** in {project} ({ticketId})', {
    reporter: '@admin',
    summary: '[click](http://example.com) <b>\n# big www.example.com',
    project: 'Support',
    ticketId: 'SUP-1'
  });
  assert.equal(
    text,
    'Hi @\u200Badmin: **\\[click\\]\\(http:\u200B//example.com\\) \\<b\\> \\# big www\u200B.example.com** in Support (SUP-1)'
  );
  assert.equal(template.plain('a'.repeat(400)).length, 300);
  assert.equal(template.plain('12:30 a@\u200Bb'), '12:30 a@\u200Bb');
});
