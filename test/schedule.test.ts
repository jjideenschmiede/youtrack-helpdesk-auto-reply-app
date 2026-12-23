import {test} from 'vitest';
import assert from 'node:assert/strict';
import type {Schedule} from '../src/shared/types';
import * as schedule from '../src/backend/schedule';

const full = (value: Pick<Schedule, 'type'> & Partial<Schedule>): Schedule => ({from: '', to: '', days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00', ...value});

const HOURS = {type: 'outsideHours' as const, days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00'};

test('parses local date times and rejects invalid ones', () => {
  assert.deepEqual(schedule.parseLocal('2026-12-21T15:49'), {weekday: 1, minutes: 949});
  assert.deepEqual(schedule.parseLocal('2026-12-27T00:00'), {weekday: 7, minutes: 0});
  assert.equal(schedule.parseLocal('2026-02-30T10:00'), null);
  assert.equal(schedule.parseLocal('2026-12-21 15:49'), null);
  assert.equal(schedule.parseLocal(null), null);
});

test('an always schedule is active at any valid time', () => {
  assert.equal(schedule.isActive(full({type: 'always'}), '2026-12-21T03:00'), true);
  assert.equal(schedule.isActive(full({type: 'always'}), 'broken'), false);
});

test('a period is active from its start until right before its end', () => {
  const period = {type: 'period' as const, from: '2026-12-24T00:00', to: '2027-01-02T00:00'};
  assert.equal(schedule.isActive(full(period), '2026-12-23T23:59'), false);
  assert.equal(schedule.isActive(full(period), '2026-12-24T00:00'), true);
  assert.equal(schedule.isActive(full(period), '2027-01-01T23:59'), true);
  assert.equal(schedule.isActive(full(period), '2027-01-02T00:00'), false);
  assert.equal(schedule.isActive(full({type: 'period', from: '', to: '2027-01-02T00:00'}), '2020-01-01T00:00'), true);
  assert.equal(schedule.isActive(full({type: 'period', from: '2026-12-24T00:00', to: ''}), '2030-01-01T00:00'), true);
});

test('outside business hours is active at night, on closed days and at closing time', () => {
  assert.equal(schedule.isActive(full(HOURS), '2026-12-21T08:59'), true);
  assert.equal(schedule.isActive(full(HOURS), '2026-12-21T09:00'), false);
  assert.equal(schedule.isActive(full(HOURS), '2026-12-21T16:59'), false);
  assert.equal(schedule.isActive(full(HOURS), '2026-12-21T17:00'), true);
  assert.equal(schedule.isActive(full(HOURS), '2026-12-26T12:00'), true);
});

test('normalizes schedules and reports what is wrong', () => {
  const params = {name: 'Rule'};
  assert.throws(() => schedule.normalize({type: 'unknown'}, params), {code: 'scheduleInvalid'});
  assert.equal(schedule.normalize(undefined, params).type, 'always');
  assert.deepEqual(schedule.normalize({type: 'always', days: [5, 5, 9, 1], start: '18:00', end: '08:00'}, params), {
    type: 'always', from: '', to: '', days: [1, 5], start: '09:00', end: '17:00'
  });
  assert.throws(() => schedule.normalize({type: 'period'}, params), {code: 'periodRequired'});
  assert.throws(() => schedule.normalize({type: 'period', from: 'tomorrow'}, params), {code: 'periodInvalid'});
  assert.throws(() => schedule.normalize({type: 'period', from: '2027-01-02T00:00', to: '2026-12-24T00:00'}, params), {code: 'periodOrder'});
  assert.throws(() => schedule.normalize({type: 'outsideHours', start: '9', end: '17:00'}, params), {code: 'hoursInvalid'});
  assert.throws(() => schedule.normalize({type: 'outsideHours', start: '17:00', end: '09:00'}, params), {code: 'hoursOrder'});
  assert.throws(() => schedule.normalize({type: 'outsideHours', start: '09:00', end: '17:00', days: []}, params), {code: 'daysRequired'});
  assert.deepEqual(schedule.normalize(HOURS, params).days, [1, 2, 3, 4, 5]);
});

test('compares two local times with a tolerance for clock differences', () => {
  assert.equal(schedule.isSameMoment('2026-12-22T10:30', '2026-12-22T10:30'), true);
  assert.equal(schedule.isSameMoment('2026-12-22T23:58', '2026-12-23T00:03'), true);
  assert.equal(schedule.isSameMoment('2026-12-22T10:30', '2026-12-22T10:45'), false);
  assert.equal(schedule.isSameMoment('2026-12-22T10:30', '2026-12-22T18:30'), false);
  assert.equal(schedule.isSameMoment('2026-12-22T10:30', 'broken'), false);
});
