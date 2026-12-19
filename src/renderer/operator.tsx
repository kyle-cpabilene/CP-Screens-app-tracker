import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Library, Settings } from '../core/types';
import { api, type MidiInfo, type Snapshot } from './api';
import { PresentationsPage, ServicesPage, SongsPage } from './Editors';
import { MacrosPage } from './Macros';
import { ImportPage, SettingsPage } from './Setup';
import { Show } from './Show';
import './styles.css';

type Tab = 'show' | 'services' | 'songs' | 'presentations' | 'macros' | 'import' | 'settings';
const TABS: [Tab, string][] = [
  ['show', 'Show'],
  ['services', 'Services'],
  ['songs', 'Songs'],
  ['presentations', 'Presentations'],
  ['macros', 'Macros & Looks'],
  ['import', 'Import'],
  ['settings', 'Settings'],
];

function PinPrompt({ onDone }: { onDone: (ok: boolean) => void }) {
  const [pin, setPin] = useState('');
  const [bad, setBad] = useState(false);
  const submit = async () => {
    if (await api.checkPin(pin)) onDone(true);
    else (setBad(true), setPin(''));
  };
  return (
    <div className="modal-bg" onClick={() => onDone(false)}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Enter PIN for Full Mode</h2>
        <input autoFocus type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void submit()} />
        {bad && <div style={{ color: 'var(--live)' }}>That PIN didn't match.</div>}
        <div className="row">
          <button onClick={() => onDone(false)}>Cancel</button>
          <button className="primary" onClick={() => void submit()}>
            Unlock
          </button>
        </div>
      </div>
    </div>
  );
}

function App() {
  const [lib, setLib] = useState<Library | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [libraryDir, setLibraryDir] = useState('');
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [tab, setTab] = useState<Tab>('show');
  const [simple, setSimple] = useState<boolean | null>(null);
  const [askPin, setAskPin] = useState(false);
  const [midi, setMidi] = useState<MidiInfo | null>(null);

  useEffect(() => {
    void api.getLibrary().then((r) => {
      setLib(r.lib);
      setSettings(r.settings);
      setLibraryDir(r.libraryDir);
      setSimple(r.settings.startInSimpleMode);
    });
    void api.getLive().then(setSnap);
    const off1 = window.cps.on('live:update', setSnap);
    const off2 = window.cps.on('lib:update', (p: { lib: Library; settings: Settings }) => {
      setLib(p.lib);
      setSettings(p.settings);
    });
    const off3 = window.cps.on('midi:update', setMidi);
    return () => (off1(), off2(), off3());
  }, []);

  if (!lib || !settings || !snap || simple === null) return <div className="empty">Starting…</div>;
  const toReview: Record<string, number> = {
    songs: lib.songs.filter((s) => s.review?.pending).length,
    services: lib.services.filter((s) => s.review?.pending).length,
    presentations: lib.presentations.filter((s) => s.review?.pending).length,
    macros: (lib.show?.macros.filter((m) => m.review?.pending).length ?? 0) + (lib.show?.looks.filter((l) => l.review?.pending).length ?? 0),
  };

  return (
    <div className="app">
      <div className="topbar">
        <span className="brand">CP Screens</span>
        {simple ? (
          <span className="mode">Simple Mode</span>
        ) : (
          <div className="tabs">
            {TABS.map(([id, label]) => (
              <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>
                {label}
                {toReview[id] ? ` · ${toReview[id]} to review` : ''}
              </button>
            ))}
          </div>
        )}
        <span className="spacer" />
        {simple ? (
          <button onClick={() => setAskPin(true)}>Full Mode 🔒</button>
        ) : (
          <button
            onClick={() => {
              setTab('show');
              setSimple(true);
            }}
          >
            Switch to Simple Mode
          </button>
        )}
      </div>
      <div style={{ minHeight: 0 }}>
        {(simple || tab === 'show') && <Show snap={snap} lib={lib} simple={simple} />}
        {!simple && tab === 'services' && <ServicesPage lib={lib} liveServiceId={snap.live.serviceId} />}
        {!simple && tab === 'songs' && <SongsPage lib={lib} />}
        {!simple && tab === 'presentations' && <PresentationsPage lib={lib} />}
        {!simple && tab === 'macros' && <MacrosPage lib={lib} midi={midi ?? snap.midi} liveLookId={snap.look.id} />}
        {!simple && tab === 'import' && <ImportPage lib={lib} settings={settings} onGoShow={(id) => (void api.dispatch({ type: 'load', serviceId: id }), setTab('show'))} />}
        {!simple && tab === 'settings' && <SettingsPage key={settings.themeId + (settings.pco?.appId ?? '')} settings={settings} libraryDir={libraryDir} />}
      </div>
      {askPin && (
        <PinPrompt
          onDone={(ok) => {
            setAskPin(false);
            if (ok) setSimple(false);
          }}
        />
      )}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
