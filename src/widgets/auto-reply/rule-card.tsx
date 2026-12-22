import React, {memo} from 'react';
import Button from '@jetbrains/ring-ui-built/components/button/button';
import Toggle from '@jetbrains/ring-ui-built/components/toggle/toggle';
import Tooltip from '@jetbrains/ring-ui-built/components/tooltip/tooltip';
import arrowDownIcon from '@jetbrains/icons/arrow-down';
import arrowUpIcon from '@jetbrains/icons/arrow-up';
import pencilIcon from '@jetbrains/icons/pencil';
import trashIcon from '@jetbrains/icons/trash';
import {t} from '../common/i18n';
import type {MessageKey} from '../common/i18n';
import {describeSchedule} from '../common/format';
import type {Limits, Rule, Trigger} from '../common/types';
import {RuleEditor} from './rule-editor';

interface Props {
  rule: Rule;
  limits: Limits;
  placeholders: string[];
  active: boolean;
  expanded: boolean;
  first: boolean;
  last: boolean;
  disabled: boolean;
  onChange: (patch: Partial<Rule>) => void;
  onToggle: () => void;
  onMove: (offset: number) => void;
  onRemove: () => void;
}

const TRIGGER_LABELS: Record<Trigger, MessageKey> = {
  created: 'triggerCreated',
  reply: 'triggerReply',
  both: 'triggerBoth'
};

const RuleCardComponent: React.FC<Props> = props => {
  const {rule, limits, placeholders, active, expanded, first, last, disabled, onChange, onToggle, onMove, onRemove} = props;
  const triggerLabel = rule.trigger === 'both'
    ? `${t('triggerCreated')}, ${t('triggerReply')}`
    : t(TRIGGER_LABELS[rule.trigger]);

  return (
    <li className={`rule ${rule.enabled ? '' : 'rule--off'} ${expanded ? 'rule--expanded' : ''}`}>
      <div className="rule-header">
        <Toggle
          checked={rule.enabled}
          disabled={disabled}
          aria-label={rule.name}
          onChange={event => onChange({enabled: event.target.checked})}
        />
        <div className="rule-summary">
          <span className="rule-name ar-ellipsis">{rule.name || t('newRuleName')}</span>
          <span className="settings-help ar-ellipsis">{triggerLabel} · {describeSchedule(rule.schedule)}</span>
        </div>
        {active && <span className="rule-badge">{t('activeNow')}</span>}
        <div className="rule-actions">
          <Tooltip title={t('moveUp')}>
            <Button inline icon={arrowUpIcon} aria-label={t('moveUp')} disabled={disabled || first} onClick={() => onMove(-1)}/>
          </Tooltip>
          <Tooltip title={t('moveDown')}>
            <Button inline icon={arrowDownIcon} aria-label={t('moveDown')} disabled={disabled || last} onClick={() => onMove(1)}/>
          </Tooltip>
          <Tooltip title={t(expanded ? 'done' : 'edit')}>
            <Button inline icon={pencilIcon} aria-label={t(expanded ? 'done' : 'edit')} active={expanded} disabled={disabled} onClick={onToggle}/>
          </Tooltip>
          <Tooltip title={t('remove')}>
            <Button inline icon={trashIcon} aria-label={t('remove')} disabled={disabled} onClick={onRemove}/>
          </Tooltip>
        </div>
      </div>
      {expanded && (
        <RuleEditor
          rule={rule}
          limits={limits}
          placeholders={placeholders}
          disabled={disabled}
          onChange={onChange}
          onDone={onToggle}
        />
      )}
    </li>
  );
};

export const RuleCard = memo(RuleCardComponent);
