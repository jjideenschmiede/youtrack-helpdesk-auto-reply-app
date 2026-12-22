import React from 'react';

interface Props {
  label: string;
  help?: React.ReactNode;
  problem?: string | null;
  children: React.ReactNode;
}

export const Field: React.FC<Props> = ({label, help, problem, children}) => (
  <>
    <span className="settings-label">{label}</span>
    <div className="settings-control">
      {children}
      {problem && <div className="settings-help settings-help--error">{problem}</div>}
      {!problem && help && <div className="settings-help">{help}</div>}
    </div>
  </>
);
