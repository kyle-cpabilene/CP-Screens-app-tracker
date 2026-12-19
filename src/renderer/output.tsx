import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { ScreenId } from '../core/types';
import { api, type Snapshot } from './api';
import { ScreenView } from './Screen';

const screen = (new URLSearchParams(location.search).get('screen') ?? 'audience') as ScreenId;
document.body.style.margin = '0';
document.body.style.background = '#000';
document.body.style.overflow = 'hidden';
document.body.style.cursor = 'none';

function Output() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  useEffect(() => {
    void api.getLive().then(setSnap);
    return window.cps.on('live:update', setSnap);
  }, []);
  if (!snap) return null;
  return (
    <div style={{ position: 'fixed', inset: 0 }}>
      <ScreenView screen={screen} view={snap.view} theme={snap.theme} logo={snap.logo} />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Output />);
