import React, {memo, useCallback, useEffect, useMemo, useState} from 'react';
import Banner from '@jetbrains/ring-ui-built/components/banner/banner';
import Button from '@jetbrains/ring-ui-built/components/button/button';
import LoaderInline from '@jetbrains/ring-ui-built/components/loader-inline/loader-inline';
import Toggle from '@jetbrains/ring-ui-built/components/toggle/toggle';
import addIcon from '@jetbrains/icons/add';
import type {HostAPI} from '../../../@types/globals';
import {createApi, errorText} from '../common/api';
import type {UserOption} from '../common/api';
import {Field} from '../common/field';
import {t} from '../common/i18n';
import {browserTimeZone, formatTimestamp, isActive, localNow} from '../common/format';
import type {Config, Rule, SettingsView} from '../common/types';
import {GeneralForm} from './general-form';
import {RuleCard} from './rule-card';

interface Props {
  host: HostAPI;
}

const TICK = 30000;

function newRule(): Rule {
  return {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    name: '',
    enabled: true,
    trigger: 'created',
    wait: {type: 'hours', hours: 6, field: '', before: 0},
    schedule: {type: 'always', from: '', to: '', days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00'},
    text: ''
  };
}

function withDefaults(config: Config): Config {
  return config.timeZone ? config : {...config, timeZone: browserTimeZone()};
}

const AppComponent: React.FC<Props> = ({host}) => {
  const api = useMemo(() => createApi(host), [host]);
  const [view, setView] = useState<SettingsView | null>(null);
  const [baseline, setBaseline] = useState<Config | null>(null);
  const [draft, setDraft] = useState<Config | null>(null);
  const [author, setAuthor] = useState<UserOption | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const apply = useCallback((next: SettingsView) => {
    const config = withDefaults(next.config);
    setView(next);
    setBaseline(config);
    setDraft(config);
    setAuthor(next.author ? {login: next.author.login, name: next.author.name, avatarUrl: next.author.avatarUrl} : null);
  }, []);

  useEffect(() => {
    api.load().then(apply).catch(e => setLoadError(errorText(e, 'loadFailed')));
  }, [api, apply]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), TICK);
    return () => window.clearInterval(timer);
  }, []);

  const patch = useCallback((change: Partial<Config>) => {
    setDraft(current => (current ? {...current, ...change} : current));
  }, []);

  const pickAuthor = useCallback((next: UserOption | null) => {
    setAuthor(next);
    patch({author: next ? next.login : ''});
  }, [patch]);

  const setRules = useCallback((update: (rules: Rule[]) => Rule[]) => {
    setDraft(current => (current ? {...current, rules: update(current.rules)} : current));
  }, []);

  if (!view || !draft || !baseline) {
    return (
      <div className="settings">
        {loadError ? <Banner mode="error" withIcon inline>{loadError}</Banner> : <div className="ar-centered"><LoaderInline/></div>}
      </div>
    );
  }

  if (!view.helpdesk) {
    return (
      <div className="settings">
        <Banner mode="warning" withIcon inline>{t('notHelpdesk')}</Banner>
      </div>
    );
  }

  const dirty = JSON.stringify(draft) !== JSON.stringify(baseline);
  const local = localNow(draft.timeZone, now);
  const full = draft.rules.length >= view.limits.maxRules;
  const status = view.status;
  const updated = view.updated ?? null;
  const authorProblem = view.author && author && view.author.login === author.login ? view.author.problem : null;

  const save = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      apply(await api.save(draft));
      setExpanded(null);
      host.alert(t('saved'));
    } catch (e) {
      setSaveError(errorText(e, 'saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const discard = () => {
    setDraft(baseline);
    setAuthor(view.author ? {login: view.author.login, name: view.author.name, avatarUrl: view.author.avatarUrl} : null);
    setExpanded(null);
    setSaveError(null);
  };

  const addRule = () => {
    const rule = newRule();
    setRules(rules => [...rules, rule]);
    setExpanded(rule.id);
  };

  const moveRule = (index: number, offset: number) => setRules(rules => {
    const target = index + offset;
    if (target < 0 || target >= rules.length) {
      return rules;
    }
    const next = [...rules];
    [next[index], next[target]] = [next[target], next[index]];
    return next;
  });

  return (
    <div className="settings">
      <p className="settings-intro">{t('intro')}</p>

      {status.lastError && (
        <Banner mode="error" withIcon inline>
          {t('statusError', {
            issue: status.lastErrorIssue ?? '–',
            date: status.lastErrorAt ? formatTimestamp(status.lastErrorAt) : '',
            error: status.lastError
          })}
        </Banner>
      )}

      <div className="settings-grid">
        <Field label={t('enabledLabel')} help={draft.enabled ? undefined : t('disabledHint')}>
          <Toggle checked={draft.enabled} disabled={saving} onChange={event => patch({enabled: event.target.checked})}>
            {t('enabled')}
          </Toggle>
        </Field>
        <GeneralForm
          host={host}
          config={draft}
          author={author}
          authorProblem={authorProblem}
          limits={view.limits}
          localTime={local.slice(11)}
          disabled={saving}
          onChange={patch}
          onAuthor={pickAuthor}
        />
      </div>

      <section className="settings-section">
        <h3 className="settings-section-title">{t('rules')}</h3>
        <p className="settings-section-text">{draft.rules.length > 0 ? t('rulesHint') : t('noRules')}</p>
        {draft.rules.length > 0 && (
          <ul className="rules">
            {draft.rules.map((rule, index) => (
              <RuleCard
                key={rule.id}
                rule={rule}
                limits={view.limits}
                placeholders={view.placeholders}
                timerFields={view.timerFields ?? []}
                active={draft.enabled && rule.enabled && isActive(rule.schedule, local)}
                expanded={expanded === rule.id}
                first={index === 0}
                last={index === draft.rules.length - 1}
                disabled={saving}
                onChange={change => setRules(rules => rules.map(entry => (entry.id === rule.id ? {...entry, ...change} : entry)))}
                onToggle={() => setExpanded(current => (current === rule.id ? null : rule.id))}
                onMove={offset => moveRule(index, offset)}
                onRemove={() => setRules(rules => rules.filter(entry => entry.id !== rule.id))}
              />
            ))}
          </ul>
        )}
        <div className="settings-actions">
          <Button icon={addIcon} disabled={saving || full} onClick={addRule}>{t('addRule')}</Button>
          {full && <span className="settings-help">{t('ruleLimit', {max: view.limits.maxRules})}</span>}
        </div>
      </section>

      <section className="settings-section">
        {saveError && <Banner mode="error" withIcon inline>{saveError}</Banner>}
        <div className="settings-actions">
          <Button primary loader={saving} disabled={saving || !dirty} onClick={save}>{t('save')}</Button>
          <Button disabled={saving || !dirty} onClick={discard}>{t('discard')}</Button>
          {dirty && <span className="settings-help">{t('unsaved')}</span>}
        </div>
        {(status.sent > 0 || updated) && (
          <div className="settings-meta">
            {updated && (
              <div className="ar-row">
                <span className="settings-help">
                  {t('updatedBy', {name: updated.name})}
                  {updated.at ? ` ${t('updatedAt', {date: formatTimestamp(updated.at)})}` : ''}
                </span>
                {updated.assisted && <span className="settings-ai-badge" title={t('aiAssistedHint')}>{t('aiAssisted')}</span>}
              </div>
            )}
            {status.sent > 0 && (
              <span className="settings-help">
                {t('statusSent', {count: status.sent})}
                {status.lastSentAt && status.lastSentIssue
                  ? ` · ${t('statusLast', {date: formatTimestamp(status.lastSentAt), issue: status.lastSentIssue})}`
                  : ''}
              </span>
            )}
          </div>
        )}
      </section>
    </div>
  );
};

export const App = memo(AppComponent);
