import React from 'react';
import ReactDOM from 'react-dom/client';
import {ControlsHeight, ControlsHeightContext} from '@jetbrains/ring-ui-built/components/global/controls-height';
import '@jetbrains/ring-ui-built/components/style.css';

export function mount(element: React.ReactElement) {
  ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
    <React.StrictMode>
      <ControlsHeightContext.Provider value={ControlsHeight.S}>
        {element}
      </ControlsHeightContext.Provider>
    </React.StrictMode>
  );
}
