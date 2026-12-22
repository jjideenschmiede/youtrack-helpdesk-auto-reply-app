const errors = require('./errors');

const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):([0-5]\d)$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const TYPES = ['always', 'period', 'outsideHours'];
const DEFAULT_DAYS = [1, 2, 3, 4, 5];
const DEFAULT_START = '09:00';
const DEFAULT_END = '17:00';
const CLOCK_TOLERANCE_MINUTES = 7;

function isTime(value) {
  return typeof value === 'string' && TIME.test(value);
}

function toMinutes(value) {
  const match = TIME.exec(value);
  return Number(match[1]) * 60 + Number(match[2]);
}

function parseLocal(value) {
  const match = typeof value === 'string' ? LOCAL.exec(value) : null;
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return {
    weekday: date.getUTCDay() || 7,
    minutes: Number(match[4]) * 60 + Number(match[5])
  };
}

function toEpochMinutes(value) {
  const match = LOCAL.exec(value);
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5])) / 60000;
}

function isSameMoment(local, other) {
  if (!parseLocal(local) || !parseLocal(other)) {
    return false;
  }
  return Math.abs(toEpochMinutes(local) - toEpochMinutes(other)) <= CLOCK_TOLERANCE_MINUTES;
}

function normalizeDays(value) {
  if (!Array.isArray(value)) {
    return DEFAULT_DAYS.slice();
  }
  const days = [];
  value.forEach((entry) => {
    const day = Number(entry);
    if (Number.isInteger(day) && day >= 1 && day <= 7 && days.indexOf(day) === -1) {
      days.push(day);
    }
  });
  return days.sort((a, b) => a - b);
}

function normalize(input, params) {
  const source = input || {};
  const type = source.type === undefined || source.type === null ? 'always' : source.type;
  if (TYPES.indexOf(type) === -1) {
    throw errors.failure('scheduleInvalid', params);
  }
  const result = {
    type: type,
    from: typeof source.from === 'string' ? source.from.trim() : '',
    to: typeof source.to === 'string' ? source.to.trim() : '',
    days: normalizeDays(source.days),
    start: isTime(source.start) ? source.start : DEFAULT_START,
    end: isTime(source.end) ? source.end : DEFAULT_END
  };
  if (type === 'period') {
    if (!result.from && !result.to) {
      throw errors.failure('periodRequired', params);
    }
    if ((result.from && !parseLocal(result.from)) || (result.to && !parseLocal(result.to))) {
      throw errors.failure('periodInvalid', params);
    }
    if (result.from && result.to && result.from >= result.to) {
      throw errors.failure('periodOrder', params);
    }
  } else {
    result.from = parseLocal(result.from) ? result.from : '';
    result.to = parseLocal(result.to) ? result.to : '';
  }
  if (type === 'outsideHours') {
    if (!isTime(source.start) || !isTime(source.end)) {
      throw errors.failure('hoursInvalid', params);
    }
    if (toMinutes(result.start) >= toMinutes(result.end)) {
      throw errors.failure('hoursOrder', params);
    }
    if (result.days.length === 0) {
      throw errors.failure('daysRequired', params);
    }
  } else if (toMinutes(result.start) >= toMinutes(result.end)) {
    result.start = DEFAULT_START;
    result.end = DEFAULT_END;
  }
  return result;
}

function isActive(schedule, local) {
  const now = parseLocal(local);
  if (!now || !schedule) {
    return false;
  }
  if (schedule.type === 'always') {
    return true;
  }
  if (schedule.type === 'period') {
    return (!schedule.from || local >= schedule.from) && (!schedule.to || local < schedule.to);
  }
  if (schedule.type === 'outsideHours') {
    const open = schedule.days.indexOf(now.weekday) !== -1
      && now.minutes >= toMinutes(schedule.start)
      && now.minutes < toMinutes(schedule.end);
    return !open;
  }
  return false;
}

module.exports = {
  TYPES: TYPES,
  isActive: isActive,
  isSameMoment: isSameMoment,
  isTime: isTime,
  normalize: normalize,
  parseLocal: parseLocal
};
