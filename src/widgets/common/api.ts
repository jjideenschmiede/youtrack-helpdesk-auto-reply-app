import type {HostAPI} from '../../../@types/globals';
import {localNow} from './format';
import {lang, t} from './i18n';
import type {MessageKey} from './i18n';
import type {Config, SettingsView} from './types';

type Result<T> = T & {error?: string};
type Params = {method?: string; body?: unknown};

export class ApiError extends Error {}

export interface UserOption {
  login: string;
  name: string;
  avatarUrl: string | null;
}

interface RestUser {
  login?: string;
  name?: string;
  fullName?: string;
  avatarUrl?: string;
  banned?: boolean;
}

const USER_FIELDS = 'login,name,fullName,avatarUrl,banned';
const USER_LIMIT = 20;

function describeFailure(error: unknown): string {
  const failure = error as {message?: string; status?: number; data?: {error?: string; error_description?: string; error_developer_message?: string}};
  const detail = failure?.data?.error_description || failure?.data?.error_developer_message || failure?.data?.error || failure?.message;
  const status = failure?.status ? ` (HTTP ${failure.status})` : '';
  return detail ? `${t('requestFailed')} ${detail}${status}` : `${t('requestFailed')}${status}`;
}

async function request<T>(host: HostAPI, path: string, params: Params = {}): Promise<T> {
  let response: Result<T>;
  try {
    response = await host.fetchApp<Result<T>>(path, {scope: true, ...params, query: {lang}});
  } catch (e) {
    throw new ApiError(describeFailure(e));
  }
  if (response && response.error) {
    throw new ApiError(response.error);
  }
  return response;
}

export function errorText(error: unknown, fallback: MessageKey): string {
  return error instanceof ApiError && error.message ? error.message : t(fallback);
}

export async function searchUsers(host: HostAPI, query: string): Promise<UserOption[]> {
  const users = await host.fetchYouTrack<RestUser[]>('users', {
    query: {query, fields: USER_FIELDS, $top: USER_LIMIT}
  });
  return (Array.isArray(users) ? users : [])
    .filter(user => !!user.login && !user.banned && user.login !== 'guest')
    .map(user => ({
      login: user.login as string,
      name: user.fullName || user.name || (user.login as string),
      avatarUrl: user.avatarUrl || null
    }));
}

export function createApi(host: HostAPI) {
  return {
    load: () => request<SettingsView>(host, 'admin/load'),
    save: (config: Config) => request<SettingsView>(host, 'admin/save', {
      method: 'POST',
      body: {config, localTime: config.timeZone ? localNow(config.timeZone, Date.now()) : ''}
    })
  };
}

export type Api = ReturnType<typeof createApi>;
