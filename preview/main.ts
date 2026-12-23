import type {Config, SettingsView} from '../src/shared/types';

interface PreviewUser {
  login: string;
  fullName: string;
  avatarUrl: string | null;
}

interface RequestOptions {
  query?: {query?: string};
  body?: {config: Config};
}

const HOUR = 3600000;
const params = new URLSearchParams(location.search);
const defaults = {days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00'};
const hours = {type: 'hours' as const, hours: 6, field: '', before: 0};

const users: PreviewUser[] = [
  {login: 'support-bot', fullName: 'Support Bot', avatarUrl: null},
  {login: 'alex.example', fullName: 'Alex Example', avatarUrl: null},
  {login: 'kim.sample', fullName: 'Kim Sample', avatarUrl: null}
];

let config: Config = params.has('empty')
  ? {enabled: false, author: '', timeZone: '', cooldownHours: 24, rules: []}
  : {
    enabled: true,
    author: 'support-bot',
    timeZone: 'Europe/Berlin',
    cooldownHours: 24,
    rules: [
      {
        id: 'holidays',
        name: 'Company holidays',
        enabled: true,
        trigger: 'both',
        wait: hours,
        schedule: {type: 'period', from: '2026-12-24T00:00', to: '2027-01-02T00:00', ...defaults},
        text: 'Hello {reporter},\n\nthank you for your message. We are on company holidays until 1 January and will take care of {ticketId} right after.\n\nBest regards'
      },
      {
        id: 'night',
        name: 'Outside business hours',
        enabled: true,
        trigger: 'created',
        wait: hours,
        schedule: {type: 'outsideHours', from: '', to: '', ...defaults},
        text: 'Hello {reporter},\n\nwe received your request and reply on the next business day.'
      },
      {
        id: 'late',
        name: 'No reply yet',
        enabled: true,
        trigger: 'unanswered',
        wait: {type: 'sla', hours: 6, field: 'First Reply', before: 30},
        schedule: {type: 'always', from: '', to: '', ...defaults},
        text: 'Hello {reporter},\n\nwe have not answered {ticketId} yet, but we are on it. If it is urgent, please call us.'
      },
      {
        id: 'received',
        name: 'Confirmation of receipt',
        enabled: false,
        trigger: 'created',
        wait: hours,
        schedule: {type: 'always', from: '', to: '', ...defaults},
        text: 'We received your request {ticketId}.'
      }
    ]
  };

function view(): SettingsView {
  const user = users.find((entry) => entry.login === config.author);
  return {
    helpdesk: !params.has('standard'),
    config,
    author: config.author
      ? {
        login: config.author,
        name: user ? user.fullName : config.author,
        avatarUrl: null,
        problem: params.has('problem') ? 'The user account support-bot is banned.' : null
      }
      : null,
    status: params.has('empty')
      ? {sent: 0, lastSentAt: null, lastSentIssue: null, lastError: null, lastErrorAt: null, lastErrorIssue: null}
      : {
        sent: 42,
        lastSentAt: Date.now() - HOUR,
        lastSentIssue: 'SUP-128',
        lastError: params.has('error') ? 'The user account support-bot is banned.' : null,
        lastErrorAt: Date.now() - 2 * HOUR,
        lastErrorIssue: 'SUP-127'
      },
    updated: params.has('empty') ? null : {login: 'alex.example', name: 'Alex Example', at: Date.now() - 1.5 * HOUR, assisted: params.has('assisted')},
    limits: {maxRules: 20, maxText: 10000, maxName: 80, minCooldown: 1, maxCooldown: 720, minWait: 1, maxWait: 720, maxBefore: 1440},
    placeholders: ['ticketId', 'summary', 'reporter', 'project'],
    timerFields: ['First Reply', 'Next Reply', 'Resolution Time']
  };
}

const host = {
  alert: (message: string) => console.log('[alert]', message),
  fetchYouTrack: async (_path: string, options: RequestOptions = {}) => {
    const query = String((options.query && options.query.query) || '').toLowerCase();
    return users.filter((user) => user.login.includes(query) || user.fullName.toLowerCase().includes(query));
  },
  fetchApp: async (path: string, options: RequestOptions = {}) => {
    if (path === 'admin/save') {
      if (params.has('fail')) {
        return {error: 'The rule "Company holidays" needs a reply text.'};
      }
      if (options.body) {
        config = options.body.config;
      }
    }
    return view();
  }
};

Object.assign(window, {
  YTApp: {locale: params.get('lang') || 'en', entity: {id: '0-1', type: 'project'}, register: async () => host}
});

if (params.has('dark')) {
  document.body.classList.add('ring-ui-theme-dark');
  document.documentElement.style.colorScheme = 'dark';
}

await import('../src/widgets/auto-reply/index.tsx');
