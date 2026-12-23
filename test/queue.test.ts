import {test} from 'vitest';
import assert from 'node:assert/strict';
import * as queue from '../src/backend/queue';
import * as template from '../src/backend/template';

const NOW = 1800000000000;
const HOUR = 3600000;

test('a new ticket gets exactly one automatic reply', () => {
  let state = queue.empty();
  assert.equal(queue.canEnqueue(state, 'created', NOW, 24), true);
  state = queue.enqueue(state, 'night', 'created', NOW);
  assert.equal(queue.canEnqueue(state, 'created', NOW, 24), false);
  assert.equal(queue.canEnqueue(state, 'reply', NOW, 24), false);
  state = queue.markSent(state, NOW);
  assert.deepEqual(state, {pending: null, waiting: null, lastSentAt: NOW, sent: 1, followUps: 0});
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

test('a ticket waits from the first unanswered message until an agent replies', () => {
  const waiting = queue.startWaiting(queue.empty(), NOW);
  assert.deepEqual(waiting.waiting, {since: NOW});
  assert.equal(queue.startWaiting(waiting, NOW + HOUR), waiting);
  assert.deepEqual(queue.parse(queue.serialize(waiting)), waiting);
  assert.equal(queue.stopWaiting(waiting).waiting, null);
  assert.equal(queue.stopWaiting(queue.empty()).waiting, null);
  assert.equal(queue.isExpired(waiting.waiting, NOW + 31 * 24 * HOUR), false);
  assert.equal(queue.isExpired(waiting.waiting, NOW + 31 * 24 * HOUR + 1), true);
});

test('a follow-up is due after the hours or before the SLA deadline', () => {
  const waiting = {since: NOW};
  assert.equal(queue.dueAt(waiting, {type: 'hours', hours: 6, field: '', before: 0}, null), NOW + 6 * HOUR);
  assert.equal(queue.dueAt(waiting, {type: 'sla', hours: 6, field: 'First Reply', before: 30}, NOW + 2 * HOUR), NOW + 1.5 * HOUR);
  assert.equal(queue.dueAt(waiting, {type: 'sla', hours: 6, field: 'First Reply', before: 0}, null), null);
});

test('a ticket gets at most 5 follow-ups and immediate replies keep it waiting', () => {
  let state = queue.startWaiting(queue.empty(), NOW);
  state = queue.markSent(queue.enqueue(state, 'night', 'created', NOW), NOW);
  assert.deepEqual(state.waiting, {since: NOW});
  for (let index = 1; index <= 5; index++) {
    assert.equal(queue.canFollowUp(state), true);
    state = queue.markFollowedUp(queue.startWaiting(state, NOW), NOW + index * HOUR);
    assert.equal(state.waiting, null);
  }
  assert.equal(queue.canFollowUp(state), false);
  assert.deepEqual(state, {pending: null, waiting: null, lastSentAt: NOW + 5 * HOUR, sent: 6, followUps: 5});
});
