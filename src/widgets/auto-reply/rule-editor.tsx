import React, {memo} from 'react';
import Button from '@jetbrains/ring-ui-built/components/button/button';
import ButtonGroup from '@jetbrains/ring-ui-built/components/button-group/button-group';
import DatePicker from '@jetbrains/ring-ui-built/components/date-picker/date-picker';
import Input, {Size} from '@jetbrains/ring-ui-built/components/input/input';
import Select from '@jetbrains/ring-ui-built/components/select/select';
import type {SelectItem} from '@jetbrains/ring-ui-built/components/select/select';
import {Field} from '../common/field';
import {dateFnsLocale, t} from '../common/i18n';
import type {MessageKey} from '../common/i18n';
import {WEEK_DAYS, dayName, fromLocalString, toLocalString} from '../common/format';
import type {Limits, Rule, Schedule, ScheduleType, Trigger, Wait, WaitType} from '../common/types';

interface Props {
  rule: Rule;
  limits: Limits;
  placeholders: string[];
  timerFields: string[];
  disabled: boolean;
  onChange: (patch: Partial<Rule>) => void;
  onDone: () => void;
}

const TRIGGERS: {value: Trigger; label: MessageKey}[] = [
  {value: 'created', label: 'triggerCreated'},
  {value: 'reply', label: 'triggerReply'},
  {value: 'both', label: 'triggerBoth'},
  {value: 'unanswered', label: 'triggerUnanswered'}
];

const WAITS: {value: WaitType; label: MessageKey}[] = [
  {value: 'hours', label: 'waitHours'},
  {value: 'sla', label: 'waitSla'}
];

const SCHEDULES: {value: ScheduleType; label: MessageKey}[] = [
  {value: 'always', label: 'scheduleAlways'},
  {value: 'period', label: 'schedulePeriod'},
  {value: 'outsideHours', label: 'scheduleOutsideHours'}
];

const PLACEHOLDER_LABELS: Record<string, MessageKey> = {
  ticketId: 'placeholderTicketId',
  summary: 'placeholderSummary',
  reporter: 'placeholderReporter',
  project: 'placeholderProject'
};

const RuleEditorComponent: React.FC<Props> = ({rule, limits, placeholders, timerFields, disabled, onChange, onDone}) => {
  const schedule = rule.schedule;
  const wait = rule.wait;
  const setSchedule = (patch: Partial<Schedule>) => onChange({schedule: {...schedule, ...patch}});
  const setWait = (patch: Partial<Wait>) => onChange({wait: {...wait, ...patch}});
  const fieldItems = (timerFields.includes(wait.field) || !wait.field ? timerFields : [wait.field, ...timerFields])
    .map(name => ({key: name, label: name}));
  const toggleDay = (day: number) => setSchedule({
    days: schedule.days.includes(day) ? schedule.days.filter(entry => entry !== day) : [...schedule.days, day].sort((a, b) => a - b)
  });
  const pickDate = (key: 'from' | 'to') => (value: Date | null | undefined) => setSchedule({
    [key]: value instanceof Date ? toLocalString(value) : ''
  });

  return (
    <div className="rule-editor">
      <div className="settings-grid">
        <Field label={t('ruleName')}>
          <Input
            value={rule.name}
            placeholder={t('ruleNamePlaceholder')}
            maxLength={limits.maxName}
            size={Size.L}
            disabled={disabled}
            onChange={event => onChange({name: event.target.value})}
          />
        </Field>

        <Field label={t('trigger')}>
          <ButtonGroup>
            {TRIGGERS.map(entry => (
              <Button key={entry.value} active={rule.trigger === entry.value} disabled={disabled} onClick={() => onChange({trigger: entry.value})}>
                {t(entry.label)}
              </Button>
            ))}
          </ButtonGroup>
        </Field>

        {rule.trigger === 'unanswered' && (
          <>
            <Field label={t('wait')}>
              <ButtonGroup>
                {WAITS.map(entry => (
                  <Button key={entry.value} active={wait.type === entry.value} disabled={disabled} onClick={() => setWait({type: entry.value})}>
                    {t(entry.label)}
                  </Button>
                ))}
              </ButtonGroup>
            </Field>

            {wait.type === 'hours' && (
              <Field label={t('waitAfter')} help={t('waitAfterHint')}>
                <div className="ar-row">
                  <Input
                    type="number"
                    min={limits.minWait}
                    max={limits.maxWait}
                    step={1}
                    size={Size.S}
                    value={String(wait.hours)}
                    disabled={disabled}
                    onChange={event => setWait({hours: Number(event.target.value)})}
                  />
                  <span>{t('cooldownUnit')}</span>
                </div>
              </Field>
            )}

            {wait.type === 'sla' && (
              <>
                <Field label={t('waitField')} help={t('waitFieldHint')}>
                  <Select
                    data={fieldItems}
                    selected={wait.field ? {key: wait.field, label: wait.field} : null}
                    label={t('waitFieldPlaceholder')}
                    disabled={disabled}
                    onChange={(item: SelectItem | null) => setWait({field: item ? String(item.key) : ''})}
                  />
                </Field>
                <Field label={t('waitBefore')}>
                  <div className="ar-row">
                    <Input
                      type="number"
                      min={0}
                      max={limits.maxBefore}
                      step={5}
                      size={Size.S}
                      value={String(wait.before)}
                      disabled={disabled}
                      onChange={event => setWait({before: Number(event.target.value)})}
                    />
                    <span>{t('waitBeforeUnit')}</span>
                  </div>
                </Field>
              </>
            )}
          </>
        )}

        <Field label={t('schedule')}>
          <ButtonGroup>
            {SCHEDULES.map(entry => (
              <Button key={entry.value} active={schedule.type === entry.value} disabled={disabled} onClick={() => setSchedule({type: entry.value})}>
                {t(entry.label)}
              </Button>
            ))}
          </ButtonGroup>
        </Field>

        {schedule.type === 'period' && (
          <>
            <Field label={t('periodFrom')}>
              <DatePicker
                withTime
                clear
                locale={dateFnsLocale}
                date={fromLocalString(schedule.from)}
                disabled={disabled}
                onChange={pickDate('from') as never}
              />
            </Field>
            <Field label={t('periodTo')} help={t('periodHint')}>
              <DatePicker
                withTime
                clear
                locale={dateFnsLocale}
                date={fromLocalString(schedule.to)}
                disabled={disabled}
                onChange={pickDate('to') as never}
              />
            </Field>
          </>
        )}

        {schedule.type === 'outsideHours' && (
          <>
            <Field label={t('businessDays')}>
              <ButtonGroup>
                {WEEK_DAYS.map(day => (
                  <Button key={day} active={schedule.days.includes(day)} disabled={disabled} onClick={() => toggleDay(day)}>
                    {dayName(day)}
                  </Button>
                ))}
              </ButtonGroup>
            </Field>
            <Field label={t('businessHours')} help={t('businessHoursHint')}>
              <div className="ar-row">
                <Input
                  type="time"
                  size={Size.S}
                  value={schedule.start}
                  disabled={disabled}
                  onChange={event => setSchedule({start: event.target.value})}
                />
                <span>{t('hoursTo')}</span>
                <Input
                  type="time"
                  size={Size.S}
                  value={schedule.end}
                  disabled={disabled}
                  onChange={event => setSchedule({end: event.target.value})}
                />
              </div>
            </Field>
          </>
        )}

        <Field
          label={t('text')}
          help={(
            <span className="rule-placeholders">
              {t('textHint')}
              {placeholders.map(name => (
                <Button
                  key={name}
                  inline
                  disabled={disabled || rule.text.length + name.length + 2 > limits.maxText}
                  onClick={() => onChange({text: `${rule.text}{${name}}`})}
                >
                  {t(PLACEHOLDER_LABELS[name] ?? 'placeholderTicketId')}
                </Button>
              ))}
            </span>
          )}
        >
          <Input
            multiline
            value={rule.text}
            placeholder={t('textPlaceholder')}
            size={Size.FULL}
            disabled={disabled}
            className="rule-text"
            onChange={event => onChange({text: event.target.value})}
          />
        </Field>
      </div>

      <div className="settings-actions">
        <Button onClick={onDone} disabled={disabled}>{t('done')}</Button>
      </div>
    </div>
  );
};

export const RuleEditor = memo(RuleEditorComponent);
