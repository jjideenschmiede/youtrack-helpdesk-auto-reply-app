import {test} from 'vitest';
import assert from 'node:assert/strict';
import * as config from '../src/backend/config';

const HOLIDAYS = {
  id: 'holidays',
  name: 'Company holidays',
  trigger: 'both',
  schedule: {type: 'period', from: '2026-12-24T00:00', to: '2027-01-02T00:00'},
  text: 'We are back on 2 January.'
};
const NIGHT = {
  id: 'night',
  name: 'Outside business hours',
  trigger: 'created',
  schedule: {type: 'outsideHours', days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00'},
  text: 'We reply on the next business day.'
};
const VALID = {enabled: true, author: 'support-bot', timeZone: 'Europe/Berlin', cooldownHours: 12, rules: [HOLIDAYS, NIGHT]};

test('normalizes a valid configuration and keeps rule ids', () => {
  const result = config.normalize(VALID);
  assert.equal(result.enabled, true);
  assert.equal(result.cooldownHours, 12);
  assert.deepEqual(result.rules.map((rule) => rule.id), ['holidays', 'night']);
  assert.equal(result.rules[0].enabled, true);
});

test('replaces missing, invalid and duplicate rule ids', () => {
  const result = config.normalize(Object.assign({}, VALID, {
    rules: [HOLIDAYS, Object.assign({}, NIGHT, {id: 'holidays'}), Object.assign({}, NIGHT, {id: 'not valid!'})]
  }));
  const ids = result.rules.map((rule) => rule.id);
  assert.equal(ids[0], 'holidays');
  assert.equal(new Set(ids).size, 3);
});

test('requires a sender and a time zone only when enabled', () => {
  assert.throws(() => config.normalize(Object.assign({}, VALID, {author: ' '})), {code: 'authorRequired'});
  assert.throws(() => config.normalize(Object.assign({}, VALID, {timeZone: ''})), {code: 'timeZoneRequired'});
  assert.equal(config.normalize({enabled: false}).cooldownHours, 24);
  assert.throws(() => config.normalize(Object.assign({}, VALID, {timeZone: 'Europe/Ber lin'})), {code: 'timeZoneInvalid'});
});

test('validates the cooldown and the rules', () => {
  assert.throws(() => config.normalize(Object.assign({}, VALID, {cooldownHours: 0})), {code: 'cooldownInvalid'});
  assert.throws(() => config.normalize(Object.assign({}, VALID, {cooldownHours: 1.5})), {code: 'cooldownInvalid'});
  assert.throws(() => config.normalize(Object.assign({}, VALID, {rules: [Object.assign({}, NIGHT, {name: ''})]})), {code: 'ruleNameRequired'});
  assert.throws(() => config.normalize(Object.assign({}, VALID, {rules: [Object.assign({}, NIGHT, {text: '  '})]})), {code: 'ruleTextRequired'});
  assert.throws(() => config.normalize(Object.assign({}, VALID, {
    rules: [Object.assign({}, NIGHT, {text: 'x'.repeat(config.LIMITS.maxText + 1)})]
  })), {code: 'ruleTextTooLong'});
  assert.throws(() => config.normalize(Object.assign({}, VALID, {
    rules: new Array(config.LIMITS.maxRules + 1).fill(NIGHT)
  })), {code: 'tooManyRules'});
});

test('rejects a missing configuration and unknown rule options', () => {
  assert.throws(() => config.normalize(undefined), {code: 'invalidBody'});
  assert.throws(() => config.normalize('text'), {code: 'invalidBody'});
  assert.throws(() => config.normalize([]), {code: 'invalidBody'});
  assert.throws(() => config.normalize(Object.assign({}, VALID, {rules: [Object.assign({}, NIGHT, {trigger: 'sometimes'})]})), {code: 'triggerInvalid'});
  assert.throws(() => config.normalize(Object.assign({}, VALID, {rules: [Object.assign({}, NIGHT, {schedule: {type: 'whenever'}})]})), {code: 'scheduleInvalid'});
});

test('the first enabled rule that fits the trigger and the time wins', () => {
  const settings = config.normalize(VALID);
  assert.equal(config.match(settings, 'created', '2026-12-25T12:00')?.id, 'holidays');
  assert.equal(config.match(settings, 'reply', '2026-12-25T12:00')?.id, 'holidays');
  assert.equal(config.match(settings, 'created', '2026-12-21T20:00')?.id, 'night');
  assert.equal(config.match(settings, 'reply', '2026-12-21T20:00'), null);
  assert.equal(config.match(settings, 'created', '2026-12-21T12:00'), null);
  settings.rules[0].enabled = false;
  assert.equal(config.match(settings, 'created', '2026-12-25T20:00')?.id, 'night');
});

test('parses stored values defensively', () => {
  assert.deepEqual(config.parse(''), config.defaults());
  assert.deepEqual(config.parse('not json'), config.defaults());
  assert.deepEqual(config.parse('[1]'), config.defaults());
  const stored = JSON.stringify(Object.assign({}, VALID, {cooldownHours: 9999, rules: [HOLIDAYS, {name: 'broken'}]}));
  const parsed = config.parse(stored);
  assert.equal(parsed.cooldownHours, 24);
  assert.deepEqual(parsed.rules.map((rule) => rule.id), ['holidays']);
  assert.deepEqual(config.parse(JSON.stringify(config.normalize(VALID))), config.normalize(VALID));
});

test('finds rules by id or name and saves changes to a rule', () => {
  const settings = config.normalize(VALID);
  assert.equal(config.findRuleByReference(settings, 'night')?.name, 'Outside business hours');
  assert.equal(config.findRuleByReference(settings, 'company HOLIDAYS')?.id, 'holidays');
  assert.equal(config.findRuleByReference(settings, ''), null);
  assert.equal(config.findRuleByReference(settings, 'missing'), null);

  const changed = config.saveRule(settings, settings.rules[1], {text: 'New text'}, null);
  assert.equal(changed.rule.id, 'night');
  assert.equal(changed.rule.text, 'New text');
  assert.equal(changed.rule.trigger, 'created');
  assert.deepEqual(changed.config.rules.map((rule) => rule.id), ['holidays', 'night']);
  assert.equal(settings.rules[1].text, NIGHT.text);
});

test('adds new rules at the bottom or at the requested position', () => {
  const settings = config.normalize(VALID);
  const added = config.saveRule(settings, null, {name: 'Receipt', text: 'We got it.'}, null);
  assert.equal(added.config.rules.length, 3);
  assert.equal(added.config.rules[2].name, 'Receipt');
  assert.equal(added.rule.enabled, true);
  assert.equal(added.rule.trigger, 'created');
  assert.equal(added.rule.schedule.type, 'always');

  const first = config.saveRule(settings, null, {name: 'Top', text: 'First.'}, 'first');
  assert.equal(first.config.rules[0].name, 'Top');
  assert.equal(first.rule.name, 'Top');
  const moved = config.saveRule(settings, settings.rules[0], {}, 'last');
  assert.deepEqual(moved.config.rules.map((rule) => rule.id), ['night', 'holidays']);

  assert.throws(() => config.saveRule(settings, null, {name: 'No text'}, null), {code: 'ruleTextRequired'});
  assert.throws(() => config.saveRule(settings, null, {name: 'Bad', text: 'x', schedule: {type: 'period'}}, null), {code: 'periodRequired'});
});

test('switches a rule on and off and describes it', () => {
  const settings = config.normalize(VALID);
  const off = config.setRuleEnabled(settings, settings.rules[0], false);
  assert.equal(off.config.rules[0].enabled, false);
  assert.equal(off.config.rules[1].enabled, true);
  assert.deepEqual(config.describeRule(settings.rules[0], 1, '2026-12-25T12:00'), {
    id: 'holidays',
    name: 'Company holidays',
    position: 1,
    enabled: true,
    trigger: 'both',
    wait: null,
    schedule: {type: 'period', from: '2026-12-24T00:00', to: '2027-01-02T00:00'},
    scheduleActiveNow: true,
    text: 'We are back on 2 January.'
  });
  assert.equal(config.describeRule(settings.rules[0], 1, null).scheduleActiveNow, null);
  assert.deepEqual(config.describeRule(settings.rules[1], 2, '2026-12-25T12:00').schedule, {
    type: 'outsideHours', businessDays: [1, 2, 3, 4, 5], businessHoursStart: '09:00', businessHoursEnd: '17:00'
  });
});

const FOLLOW_UP = {id: 'late', name: 'No reply yet', trigger: 'unanswered', wait: {type: 'hours', hours: 6}, text: 'We are on it.'};
const SLA = {id: 'sla', name: 'SLA at risk', trigger: 'unanswered', wait: {type: 'sla', field: ' First Reply ', before: 30}, text: 'We are on it.'};

function followUps(rules: unknown[]) {
  return config.normalize(Object.assign({}, VALID, {rules: rules}));
}

test('a follow-up rule needs a valid waiting time', () => {
  const settings = followUps([FOLLOW_UP, SLA]);
  assert.deepEqual(settings.rules[0].wait, {type: 'hours', hours: 6, field: '', before: 0});
  assert.deepEqual(settings.rules[1].wait, {type: 'sla', hours: 6, field: 'First Reply', before: 30});
  const broken = (wait: unknown) => () => followUps([Object.assign({}, FOLLOW_UP, {wait: wait})]);
  assert.throws(broken({type: 'days'}), {code: 'waitInvalid'});
  assert.throws(broken({type: 'hours', hours: 0}), {code: 'waitHoursInvalid'});
  assert.throws(broken({type: 'hours', hours: 721}), {code: 'waitHoursInvalid'});
  assert.throws(broken({type: 'sla', field: ''}), {code: 'waitFieldRequired'});
  assert.throws(broken({type: 'sla', field: 'First Reply', before: 1441}), {code: 'waitBeforeInvalid'});
  assert.deepEqual(followUps([Object.assign({}, NIGHT, {wait: {type: 'days'}})]).rules[0].wait, {type: 'hours', hours: 6, field: '', before: 0});
});

test('follow-up rules never answer new tickets or customer replies', () => {
  const settings = followUps([FOLLOW_UP, HOLIDAYS]);
  assert.equal(config.hasFollowUp(settings), true);
  assert.equal(config.hasFollowUp(followUps([HOLIDAYS])), false);
  assert.equal(config.hasFollowUp(followUps([Object.assign({}, FOLLOW_UP, {enabled: false})])), false);
  assert.equal(config.match(settings, 'created', '2026-12-25T12:00')?.id, 'holidays');
  assert.equal(config.match(settings, 'created', '2027-02-01T12:00'), null);
  assert.equal(config.match(settings, 'unanswered', '2026-12-25T12:00')?.id, 'late');
});

test('the first follow-up rule that is active and due answers', () => {
  const night = Object.assign({}, SLA, {schedule: NIGHT.schedule});
  const settings = followUps([night, FOLLOW_UP]);
  assert.equal(config.matchFollowUp(settings, '2026-12-28T12:00', () => true)?.id, 'late');
  assert.equal(config.matchFollowUp(settings, '2026-12-28T20:00', () => true)?.id, 'sla');
  assert.equal(config.matchFollowUp(settings, '2026-12-28T20:00', (rule) => rule.id === 'late')?.id, 'late');
  assert.equal(config.matchFollowUp(settings, '2026-12-28T20:00', () => false), null);
  assert.deepEqual(config.describeRule(settings.rules[0], 1, null).wait, {type: 'sla', slaField: 'First Reply', minutesBefore: 30});
  assert.deepEqual(config.describeRule(settings.rules[1], 2, null).wait, {type: 'hours', hours: 6});
});

test('an assistant changes the waiting time of a follow-up rule', () => {
  const settings = followUps([FOLLOW_UP]);
  const saved = config.saveRule(settings, settings.rules[0], {wait: {type: 'sla', field: 'Next Reply'}}, null);
  assert.deepEqual(saved.rule.wait, {type: 'sla', hours: 6, field: 'Next Reply', before: 0});
  assert.equal(saved.rule.text, 'We are on it.');
});
