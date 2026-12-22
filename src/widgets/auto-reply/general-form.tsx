import React, {memo, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import Input, {Size} from '@jetbrains/ring-ui-built/components/input/input';
import Select from '@jetbrains/ring-ui-built/components/select/select';
import type {SelectItem} from '@jetbrains/ring-ui-built/components/select/select';
import type {HostAPI} from '../../../@types/globals';
import {searchUsers} from '../common/api';
import type {UserOption} from '../common/api';
import {Field} from '../common/field';
import {t} from '../common/i18n';
import {timeZones} from '../common/format';
import type {Config, Limits} from '../common/types';

interface Props {
  host: HostAPI;
  config: Config;
  author: UserOption | null;
  authorProblem: string | null;
  limits: Limits;
  localTime: string;
  disabled: boolean;
  onChange: (patch: Partial<Config>) => void;
  onAuthor: (author: UserOption | null) => void;
}

type UserItem = SelectItem<{user: UserOption}>;

const FILTER_DELAY = 250;

function toItem(user: UserOption): UserItem {
  return {key: user.login, label: user.name, description: user.login, avatar: user.avatarUrl, user};
}

const GeneralFormComponent: React.FC<Props> = ({host, config, author, authorProblem, limits, localTime, disabled, onChange, onAuthor}) => {
  const [users, setUsers] = useState<UserOption[]>([]);
  const [loading, setLoading] = useState(false);
  const requestId = useRef(0);
  const timer = useRef<number | undefined>(undefined);

  const search = useCallback((query: string) => {
    const id = ++requestId.current;
    setLoading(true);
    searchUsers(host, query)
      .then(result => {
        if (id === requestId.current) {
          setUsers(result);
        }
      })
      .catch(() => {
        if (id === requestId.current) {
          setUsers([]);
        }
      })
      .finally(() => {
        if (id === requestId.current) {
          setLoading(false);
        }
      });
  }, [host]);

  const filter = useCallback((query: string) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => search(query), FILTER_DELAY);
  }, [search]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const zones = useMemo(() => {
    const all = timeZones();
    const list = config.timeZone && !all.includes(config.timeZone) ? [config.timeZone, ...all] : all;
    return list.map(zone => ({key: zone, label: zone}));
  }, [config.timeZone]);

  return (
    <>
      <Field label={t('author')} help={t('authorHint')} problem={authorProblem}>
        <Select<{user: UserOption}>
          filter={{placeholder: t('authorFilter')}}
          data={users.map(toItem)}
          selected={author ? toItem(author) : null}
          loading={loading}
          label={t('authorPlaceholder')}
          notFoundMessage={t('authorNotFound')}
          size={Size.L}
          disabled={disabled}
          onOpen={() => search('')}
          onFilter={filter}
          onChange={(item: UserItem | null) => onAuthor(item ? item.user : null)}
        />
      </Field>
      <Field label={t('timeZone')} help={t('timeZoneHint', {time: localTime || '–'})}>
        <Select
          filter={{placeholder: t('timeZoneFilter')}}
          data={zones}
          selected={config.timeZone ? {key: config.timeZone, label: config.timeZone} : null}
          label={t('timeZonePlaceholder')}
          size={Size.L}
          disabled={disabled}
          onChange={(item: SelectItem | null) => onChange({timeZone: item ? String(item.key) : ''})}
        />
      </Field>
      <Field label={t('cooldown')} help={t('cooldownHint')}>
        <div className="ar-row">
          <Input
            type="number"
            min={limits.minCooldown}
            max={limits.maxCooldown}
            step={1}
            size={Size.S}
            value={String(config.cooldownHours)}
            disabled={disabled}
            onChange={event => onChange({cooldownHours: Number(event.target.value)})}
          />
          <span>{t('cooldownUnit')}</span>
        </div>
      </Field>
    </>
  );
};

export const GeneralForm = memo(GeneralFormComponent);
