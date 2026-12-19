// Full Mode: looks (which layers each screen shows), macros (buttons and
// slide cues that switch looks, send MIDI, clear layers) and MIDI setup.

import { useEffect, useState } from 'react';
import { newId } from '../core/ids';
import { describeAction, midiBytes } from '../core/macros';
import type { Library, Look, Macro, MacroAction, MidiKind, ShowSetup } from '../core/types';
import { api, type MidiInfo } from './api';
import { ReviewBar } from './Editors';

type Sel = { kind: 'macro' | 'look'; id: string } | { kind: 'midi' };

export function MacrosPage({ lib, midi, liveLookId }: { lib: Library; midi: MidiInfo; liveLookId: string }) {
  const show = lib.show!;
  const [sel, setSel] = useState<Sel>(show.macros[0] ? { kind: 'macro', id: show.macros[0].id } : { kind: 'midi' });
  const save = (next: ShowSetup) => api.saveShow(next);
  const macro = sel.kind === 'macro' ? show.macros.find((m) => m.id === sel.id) : undefined;
  const look = sel.kind === 'look' ? show.looks.find((l) => l.id === sel.id) : undefined;

  const addMacro = async () => {
    const m: Macro = { id: newId(), name: 'New macro', color: '#3b82f6', actions: [] };
    await save({ ...show, macros: [...show.macros, m] });
    setSel({ kind: 'macro', id: m.id });
  };
  const addLook = async () => {
    const base = show.looks[0];
    const l: Look = { ...structuredClone(base), id: newId(), name: 'New look' };
    await save({ ...show, looks: [...show.looks, l] });
    setSel({ kind: 'look', id: l.id });
  };

  const item = (key: string, active: boolean, onClick: () => void, label: string, color?: string, extra?: React.ReactNode) => (
    <li key={key} className={active ? 'selected' : ''} onClick={onClick}>
      <span className="swatch" style={{ background: color ?? '#64748b' }} />
      <span style={{ flex: 1 }}>{label}</span>
      {extra}
    </li>
  );

  return (
    <div className="split">
      <div className="list">
        <div className="search">
          <strong style={{ flex: 1 }}>Macros</strong>
          <button onClick={() => void addMacro()}>New</button>
        </div>
        <ul>
          {show.macros.map((m) =>
            item(m.id, sel.kind === 'macro' && sel.id === m.id, () => setSel({ kind: 'macro', id: m.id }), m.name, m.color, (
              <>
                {m.simple && <span className="muted small">Simple</span>}
                {m.review?.pending && <span className="badge">REVIEW</span>}
              </>
            )),
          )}
        </ul>
        <div className="search">
          <strong style={{ flex: 1 }}>Looks</strong>
          <button onClick={() => void addLook()}>New</button>
        </div>
        <ul>
          {show.looks.map((l) => item(l.id, sel.kind === 'look' && sel.id === l.id, () => setSel({ kind: 'look', id: l.id }), l.name, l.color, <>
              {l.review?.pending && <span className="badge">REVIEW</span>}
              {l.id === liveLookId && <span className="badge live-badge">LIVE</span>}
            </>))}
        </ul>
        <div className="search">
          <strong style={{ flex: 1 }}>MIDI</strong>
        </div>
        <ul>{item('midi', sel.kind === 'midi', () => setSel({ kind: 'midi' }), midi.ports.length ? `${midi.ports.length} output${midi.ports.length > 1 ? 's' : ''}` : 'No outputs', midi.ports.length ? '#22c55e' : '#ef4444')}</ul>
      </div>
      <div className="page">
        {macro && <MacroEditor key={macro.id} macro={macro} show={show} midi={midi} onSave={save} onDeleted={() => setSel({ kind: 'midi' })} />}
        {look && <LookEditor key={look.id} look={look} show={show} live={look.id === liveLookId} onSave={save} onDeleted={() => setSel({ kind: 'midi' })} />}
        {sel.kind === 'midi' && <MidiPanel show={show} midi={midi} onSave={save} />}
        {sel.kind !== 'midi' && !macro && !look && <div className="empty">Choose a macro or look.</div>}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ macros

const STEP_TYPES: [MacroAction['type'], string][] = [
  ['look', 'Switch look'],
  ['midi', 'Send MIDI'],
  ['clear', 'Clear'],
  ['logo', 'Logo'],
  ['black', 'Black'],
  ['stageMessage', 'Stage message'],
  ['timer', 'Stage timer'],
  ['wait', 'Wait'],
];

function newStep(type: MacroAction['type'], show: ShowSetup): MacroAction {
  switch (type) {
    case 'look':
      return { type, lookId: show.looks[0]?.id ?? '' };
    case 'midi':
      return { type, kind: 'noteOn', channel: 1, number: 0, value: 127 };
    case 'clear':
      return { type, target: 'text' };
    case 'logo':
    case 'black':
      return { type, on: true };
    case 'stageMessage':
      return { type, text: '' };
    case 'timer':
      return { type, durationSec: 300, label: 'Timer' };
    case 'wait':
      return { type, ms: 1000 };
  }
}

function MacroEditor({ macro, show, midi, onSave, onDeleted }: { macro: Macro; show: ShowSetup; midi: MidiInfo; onSave: (s: ShowSetup) => Promise<unknown>; onDeleted: () => void }) {
  const [m, setM] = useState(macro);
  useEffect(() => setM(macro), [macro]);
  const dirty = JSON.stringify(m) !== JSON.stringify(macro);
  const put = (next: Macro) => onSave({ ...show, macros: show.macros.map((x) => (x.id === next.id ? next : x)) });
  const setStep = (i: number, patch: Partial<MacroAction>) => setM({ ...m, actions: m.actions.map((a, j) => (j === i ? ({ ...a, ...patch } as MacroAction) : a)) });
  const move = (i: number, by: number) => {
    const actions = [...m.actions];
    const [x] = actions.splice(i, 1);
    actions.splice(Math.max(0, Math.min(actions.length, i + by)), 0, x);
    setM({ ...m, actions });
  };
  const lookName = (id: string) => show.looks.find((l) => l.id === id)?.name ?? '(deleted look)';
  return (
    <div className="form">
      <ReviewBar doc={m} onApprove={() => void put({ ...m, review: undefined })} />
      <div className="cols">
        <label style={{ gridColumn: 'span 2' }}>
          Name
          <input value={m.name} onChange={(e) => setM({ ...m, name: e.target.value })} />
        </label>
        <label>
          Color
          <input type="color" value={m.color ?? '#3b82f6'} onChange={(e) => setM({ ...m, color: e.target.value })} />
        </label>
        <label className="check">
          <input type="checkbox" checked={!!m.simple} onChange={(e) => setM({ ...m, simple: e.target.checked })} />
          Button in Simple Mode
        </label>
      </div>
      <div className="card">
        {m.actions.map((a, i) => (
          <div className="step-row" key={i}>
            <span className="muted">{i + 1}</span>
            <select value={a.type} onChange={(e) => setM({ ...m, actions: m.actions.map((x, j) => (j === i ? newStep(e.target.value as MacroAction['type'], show) : x)) })}>
              {STEP_TYPES.map(([t, label]) => (
                <option key={t} value={t}>
                  {label}
                </option>
              ))}
            </select>
            <div className="row wrap">
              <StepFields a={a} show={show} midi={midi} onChange={(p) => setStep(i, p)} />
            </div>
            <div className="row" style={{ flex: 'none' }}>
              <button onClick={() => move(i, -1)}>↑</button>
              <button onClick={() => move(i, 1)}>↓</button>
              <button className="danger" onClick={() => setM({ ...m, actions: m.actions.filter((_, j) => j !== i) })}>
                ✕
              </button>
            </div>
          </div>
        ))}
        {!m.actions.length && <div className="muted">No steps yet. A macro runs its steps from top to bottom.</div>}
        <div className="row" style={{ marginTop: 10 }}>
          <select value="" onChange={(e) => e.target.value && setM({ ...m, actions: [...m.actions, newStep(e.target.value as MacroAction['type'], show)] })}>
            <option value="">Add a step…</option>
            {STEP_TYPES.map(([t, label]) => (
              <option key={t} value={t}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="muted small">{m.actions.map((a) => describeAction(a, lookName)).join(' → ') || ' '}</div>
      <div className="row">
        <button className="primary" disabled={!dirty} onClick={() => void put(m)}>
          Save
        </button>
        <button disabled={dirty} title={dirty ? 'Save first' : 'Runs it live, on the real outputs'} onClick={() => void api.runMacro(m.id)}>
          Run now (live)
        </button>
        <button
          className="danger"
          onClick={() => confirm(`Delete "${m.name}"? Slides that use it will stop firing it.`) && void onSave({ ...show, macros: show.macros.filter((x) => x.id !== m.id) }).then(onDeleted)}
        >
          Delete
        </button>
      </div>
    </div>
  );
}

function StepFields({ a, show, midi, onChange }: { a: MacroAction; show: ShowSetup; midi: MidiInfo; onChange: (p: Partial<MacroAction>) => void }) {
  const num = (v: string) => Number(v) || 0;
  switch (a.type) {
    case 'look':
      return (
        <select value={a.lookId} onChange={(e) => onChange({ lookId: e.target.value })}>
          {show.looks.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      );
    case 'midi':
      return (
        <>
          <select value={a.kind} onChange={(e) => onChange({ kind: e.target.value as MidiKind })}>
            <option value="noteOn">Note on</option>
            <option value="noteOff">Note off</option>
            <option value="cc">Control change</option>
            <option value="program">Program change</option>
          </select>
          <label className="inline">
            Ch
            <input type="number" min={1} max={16} value={a.channel} onChange={(e) => onChange({ channel: num(e.target.value) })} />
          </label>
          <label className="inline">
            {a.kind === 'cc' ? 'CC' : a.kind === 'program' ? 'Program' : 'Note'}
            <input type="number" min={0} max={127} value={a.number} onChange={(e) => onChange({ number: num(e.target.value) })} />
          </label>
          {a.kind !== 'program' && (
            <label className="inline">
              {a.kind === 'cc' ? 'Value' : 'Velocity'}
              <input type="number" min={0} max={127} value={a.value ?? (a.kind === 'noteOff' ? 0 : 127)} onChange={(e) => onChange({ value: num(e.target.value) })} />
            </label>
          )}
          <select value={a.output ?? ''} onChange={(e) => onChange({ output: e.target.value || undefined })}>
            <option value="">Default output{show.midi.output ? ` (${show.midi.output})` : ''}</option>
            {[...new Set([...midi.ports, ...(a.output ? [a.output] : [])])].map((p) => (
              <option key={p} value={p}>
                {p}
                {midi.ports.includes(p) ? '' : ' (not connected)'}
              </option>
            ))}
          </select>
          <button onClick={() => void api.midiTest(midiBytes(a), a.output)}>Test</button>
        </>
      );
    case 'clear':
      return (
        <select value={a.target} onChange={(e) => onChange({ target: e.target.value as 'text' })}>
          <option value="text">Words</option>
          <option value="media">Background</option>
          <option value="all">Everything</option>
        </select>
      );
    case 'logo':
    case 'black':
      return (
        <select value={a.on ? 'on' : 'off'} onChange={(e) => onChange({ on: e.target.value === 'on' })}>
          <option value="on">On</option>
          <option value="off">Off</option>
        </select>
      );
    case 'stageMessage':
      return <input placeholder="Message (blank clears it)" value={a.text} onChange={(e) => onChange({ text: e.target.value })} />;
    case 'timer':
      return (
        <>
          <label className="inline">
            Minutes (0 stops)
            <input type="number" min={0} max={240} value={a.durationSec / 60} onChange={(e) => onChange({ durationSec: Math.round(num(e.target.value) * 60) })} />
          </label>
          <input placeholder="Label" value={a.label ?? ''} onChange={(e) => onChange({ label: e.target.value })} />
        </>
      );
    case 'wait':
      return (
        <label className="inline">
          Seconds
          <input type="number" min={0} step={0.1} value={a.ms / 1000} onChange={(e) => onChange({ ms: Math.round(Number(e.target.value) * 1000) })} />
        </label>
      );
  }
}

// ------------------------------------------------------------------ looks

const LAYERS: { screen: keyof Pick<Look, 'audience' | 'livestream' | 'stage'>; title: string; layers: [string, string][] }[] = [
  { screen: 'audience', title: 'Audience', layers: [['on', 'Screen on'], ['text', 'Words'], ['media', 'Backgrounds and video'], ['lowerThirds', 'Lower thirds']] },
  { screen: 'livestream', title: 'Livestream', layers: [['on', 'Graphics on'], ['lyrics', 'Lyric bar'], ['lowerThirds', 'Lower thirds'], ['mirrorAudience', 'Send the audience picture instead (no key)']] },
  { screen: 'stage', title: 'Stage', layers: [['on', 'Screen on'], ['lyrics', 'Lyrics and slide text'], ['chords', 'Chords'], ['next', 'Next slide'], ['notes', 'Speaker notes']] },
];

function LookEditor({ look, show, live, onSave, onDeleted }: { look: Look; show: ShowSetup; live: boolean; onSave: (s: ShowSetup) => Promise<unknown>; onDeleted: () => void }) {
  const [l, setL] = useState(look);
  useEffect(() => setL(look), [look]);
  const dirty = JSON.stringify(l) !== JSON.stringify(look);
  const used = show.macros.filter((m) => m.actions.some((a) => a.type === 'look' && a.lookId === l.id)).map((m) => m.name);
  return (
    <div className="form">
      <ReviewBar doc={l} onApprove={() => void onSave({ ...show, looks: show.looks.map((x) => (x.id === l.id ? { ...l, review: undefined } : x)) })} />
      <div className="cols">
        <label style={{ gridColumn: 'span 2' }}>
          Name
          <input value={l.name} onChange={(e) => setL({ ...l, name: e.target.value })} />
        </label>
        <label>
          Color
          <input type="color" value={l.color ?? '#3b82f6'} onChange={(e) => setL({ ...l, color: e.target.value })} />
        </label>
      </div>
      <div className="look-grid">
        {LAYERS.map((g) => (
          <div className="card" key={g.screen}>
            <h2>{g.title}</h2>
            {g.layers.map(([key, label]) => {
              const layers = l[g.screen] as unknown as Record<string, boolean>;
              const off = key !== 'on' && !layers.on;
              return (
                <label className={`check ${off ? 'muted' : ''}`} key={key}>
                  <input type="checkbox" checked={layers[key]} disabled={off} onChange={(e) => setL({ ...l, [g.screen]: { ...layers, [key]: e.target.checked } })} />
                  {label}
                </label>
              );
            })}
          </div>
        ))}
      </div>
      <div className="muted small">{used.length ? `Used by: ${used.join(', ')}.` : 'No macro switches to this look yet.'} The stage clock, timer and messages always show while the stage screen is on.</div>
      <div className="row">
        <button className="primary" disabled={!dirty} onClick={() => void onSave({ ...show, looks: show.looks.map((x) => (x.id === l.id ? l : x)) })}>
          Save
        </button>
        <button disabled={live || dirty} onClick={() => void api.dispatch({ type: 'look', lookId: l.id })}>
          {live ? 'This look is live' : 'Make live'}
        </button>
        <button className="danger" disabled={show.looks.length < 2} onClick={() => confirm(`Delete look "${l.name}"?`) && void onSave({ ...show, looks: show.looks.filter((x) => x.id !== l.id) }).then(onDeleted)}>
          Delete
        </button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ MIDI

function MidiPanel({ show, midi, onSave }: { show: ShowSetup; midi: MidiInfo; onSave: (s: ShowSetup) => Promise<unknown> }) {
  const [ch, setCh] = useState(1);
  const [note, setNote] = useState(60);
  return (
    <div className="form">
      <div className="card" style={{ display: 'grid', gap: 10 }}>
        <h2>MIDI output</h2>
        {midi.error && <div className="warn">{midi.error}</div>}
        {!midi.ports.length && !midi.error && (
          <div className="muted">
            No MIDI outputs found. To reach a lighting app on this Mac, open Audio MIDI Setup → Window → Show MIDI Studio → IAC Driver, and tick "Device is online". USB and network MIDI ports show up here too.
          </div>
        )}
        <label>
          Default output (used when a step doesn't name one)
          <select value={show.midi.output ?? ''} onChange={(e) => void onSave({ ...show, midi: { ...show.midi, output: e.target.value || undefined } })}>
            <option value="">First available port{midi.ports[0] ? ` (${midi.ports[0]})` : ''}</option>
            {[...new Set([...midi.ports, ...(show.midi.output ? [show.midi.output] : [])])].map((p) => (
              <option key={p} value={p}>
                {p}
                {midi.ports.includes(p) ? '' : ' (not connected)'}
              </option>
            ))}
          </select>
        </label>
        <div className="row">
          <label className="inline">
            Ch
            <input type="number" min={1} max={16} value={ch} onChange={(e) => setCh(Number(e.target.value))} />
          </label>
          <label className="inline">
            Note
            <input type="number" min={0} max={127} value={note} onChange={(e) => setNote(Number(e.target.value))} />
          </label>
          <button onClick={() => void api.midiTest(midiBytes({ kind: 'noteOn', channel: ch, number: note }))}>Send test note on</button>
          <button onClick={() => void api.midiTest(midiBytes({ kind: 'noteOff', channel: ch, number: note }))}>Note off</button>
        </div>
      </div>
      <div className="card">
        <h2>Recent MIDI</h2>
        <pre className="log">{midi.log.join('\n') || 'Nothing sent yet.'}</pre>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ picker for editors

/** Chips for the macros on a slide, section or item, with an add menu. */
export function MacroPicker({ lib, ids, onChange, label = 'Macros' }: { lib: Library; ids?: string[]; onChange: (ids: string[] | undefined) => void; label?: string }) {
  const macros = lib.show?.macros ?? [];
  const list = ids ?? [];
  return (
    <div className="row wrap macro-picker">
      <span className="muted small">{label}</span>
      {list.map((id) => {
        const m = macros.find((x) => x.id === id);
        return (
          <span key={id} className="pick" style={{ '--chip': m?.color ?? '#64748b' } as React.CSSProperties}>
            {m?.name ?? 'missing macro'}
            <button onClick={() => onChange(list.filter((x) => x !== id).length ? list.filter((x) => x !== id) : undefined)}>✕</button>
          </span>
        );
      })}
      <select value="" onChange={(e) => e.target.value && onChange([...list, e.target.value])}>
        <option value="">+ macro</option>
        {macros
          .filter((m) => !list.includes(m.id))
          .map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
      </select>
    </div>
  );
}
