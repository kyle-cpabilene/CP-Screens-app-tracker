// The live operating view. Used by both Full Mode and Simple Mode; Simple
// Mode hides everything that changes content.

import { useEffect, useState } from 'react';
import { stripChords } from '../core/chords';
import type { Library } from '../core/types';
import { api, type Snapshot } from './api';
import { ScreenView } from './Screen';

export function Show({ snap, lib, simple }: { snap: Snapshot; lib: Library; simple: boolean }) {
  const { live, deck } = snap;
  const [selected, setSelected] = useState(Math.max(0, live.itemIndex));
  const [message, setMessage] = useState('');
  const [timerMin, setTimerMin] = useState(5);

  useEffect(() => {
    if (live.itemIndex >= 0) setSelected(live.itemIndex);
  }, [live.itemIndex]);

  // Keyboard: space / arrows / page keys / clicker step through slides.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      const k = e.key;
      if (k === ' ' || k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown') void api.dispatch({ type: 'next' });
      else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp') void api.dispatch({ type: 'prev' });
      else if (k === 'F1') void api.dispatch({ type: 'clearText' });
      else if (k === 'F2') void api.dispatch({ type: 'clearMedia' });
      else if (k === 'F3') void api.dispatch({ type: 'clearAll' });
      else if (k === 'F4') void api.dispatch({ type: 'logo' });
      else if (k === 'b' || k === 'B') void api.dispatch({ type: 'black' });
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const service = lib.services.find((s) => s.id === live.serviceId);
  const d = deck[selected];
  const show = lib.show;
  const macroName = (id: string) => show?.macros.find((m) => m.id === id);
  const buttons = (show?.macros ?? []).filter((m) => !simple || m.simple);

  return (
    <div className={`show ${simple ? 'simple' : ''}`}>
      <div className="col">
        <div style={{ padding: 10, display: 'grid', gap: 6 }}>
          <select value={live.serviceId ?? ''} onChange={(e) => void api.dispatch({ type: 'load', serviceId: e.target.value })}>
            <option value="" disabled>
              Choose a service…
            </option>
            {lib.services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.date ? `${s.date} · ` : ''}
                {s.title}
              </option>
            ))}
          </select>
          {service?.review?.pending && !simple && <div className="badge">Needs review: {service.review.summary}</div>}
        </div>
        <ul className="items">
          {deck.map((x, i) =>
            x.item.type === 'header' ? (
              <li key={x.item.id} className="header">
                {x.title}
              </li>
            ) : (
              <li key={x.item.id} className={`${i === selected ? 'selected' : ''} ${i === live.itemIndex ? 'live' : ''}`} onClick={() => setSelected(i)}>
                <div>
                  <div>{x.title}</div>
                  {x.missing && <div className="warn">{x.missing}</div>}
                </div>
                <span className="sub">{x.item.key ?? (x.cues.length ? `${x.cues.length}` : '')}</span>
              </li>
            ),
          )}
          {!deck.length && <div className="empty">No service loaded.</div>}
        </ul>
      </div>

      <div className="col">
        {show && (
          <div className="looks-bar">
            {!simple && (
              <div className="row wrap">
                <span className="muted small">Look</span>
                {show.looks.map((l) => (
                  <button key={l.id} className={`chip ${snap.look.id === l.id ? 'on' : ''}`} style={{ '--chip': l.color ?? '#3b82f6' } as React.CSSProperties} onClick={() => void api.dispatch({ type: 'look', lookId: l.id })}>
                    {l.name}
                  </button>
                ))}
              </div>
            )}
            {simple && <span className="muted small">Look: {snap.look.name}</span>}
            {buttons.length > 0 && (
              <div className="row wrap">
                <span className="muted small">Macros</span>
                {buttons.map((m) => (
                  <button key={m.id} className="macro" style={{ '--chip': m.color ?? '#64748b' } as React.CSSProperties} onClick={() => void api.runMacro(m.id)}>
                    {m.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {d ? (
          <>
            <div className="section-head">
              <span className="title">{d.title}</span>
              {d.item.key && <span className="muted">Key {d.item.key}</span>}
              {d.item.notes && <span className="muted">{d.item.notes}</span>}
            </div>
            <div className="grid">
              {d.cues.map((c, j) => {
                const isLive = selected === live.itemIndex && j === live.cueIndex;
                return (
                  <button key={c.id} className={`cue ${isLive ? 'live' : ''}`} onClick={() => void api.dispatch({ type: 'go', itemIndex: selected, cueIndex: j })}>
                    <div className="label">
                      <span>{c.label}</span>
                      <span>{j + 1}</span>
                    </div>
                    {!!c.macroIds?.length && (
                      <div className="cue-macros">
                        {c.macroIds.map((id) => {
                          const m = macroName(id);
                          return (
                            <span key={id} style={{ '--chip': m?.color ?? '#64748b' } as React.CSSProperties}>
                              {m?.name ?? 'missing macro'}
                            </span>
                          );
                        })}
                      </div>
                    )}
                    <div className="body">{c.kind === 'media' ? `▶ ${c.media?.split('/').pop()}` : c.kind === 'blank' ? <span className="muted">Clears the words{c.notes ? ` · ${c.notes}` : ''}</span> : c.lines.map(stripChords).join('\n')}</div>
                  </button>
                );
              })}
            </div>
            {!d.cues.length && <div className="empty">{d.missing ?? 'Nothing to show for this item.'}</div>}
          </>
        ) : (
          <div className="empty">Pick an item on the left.</div>
        )}
      </div>

      <div className="col right">
        <div className="preview">
          <span className="tag">AUDIENCE</span>
          <span className="status">{snap.outputs.audience}</span>
          <ScreenView screen="audience" view={snap.view} theme={snap.theme} logo={snap.logo} />
        </div>
        <div className="previews-small">
          <div className="preview">
            <span className="tag">STAGE</span>
            <span className="status">{snap.outputs.stage}</span>
            <ScreenView screen="stage" view={snap.view} theme={snap.theme} />
          </div>
          <div className="preview">
            <span className="tag">LIVESTREAM</span>
            <span className="status">{snap.outputs.livestream}</span>
            <ScreenView screen="livestream" view={snap.view} theme={snap.theme} logo={snap.logo} />
          </div>
        </div>
        <div className="row">
          <button className="big" onClick={() => void api.dispatch({ type: 'prev' })}>
            ◀ Back
          </button>
          <button className="big primary" onClick={() => void api.dispatch({ type: 'next' })}>
            Next ▶
          </button>
        </div>
        <div className="controls">
          <button className={live.textCleared ? '' : 'on'} onClick={() => void api.dispatch({ type: 'clearText' })}>
            Clear words (F1)
          </button>
          <button className={live.media ? 'on' : ''} onClick={() => void api.dispatch({ type: 'clearMedia' })}>
            Clear background (F2)
          </button>
          <button className={live.logo ? 'on' : ''} onClick={() => void api.dispatch({ type: 'logo' })}>
            Logo (F4)
          </button>
          <button className={live.black ? 'on' : ''} onClick={() => void api.dispatch({ type: 'black' })}>
            Black (B)
          </button>
          <button className="danger" style={{ gridColumn: 'span 2' }} onClick={() => void api.dispatch({ type: 'clearAll' })}>
            Clear all (F3)
          </button>
        </div>
        <div className="card" style={{ display: 'grid', gap: 8 }}>
          <h2>Stage message</h2>
          <div className="row">
            <input value={message} placeholder="2 minutes · Repeat chorus" onChange={(e) => setMessage(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void api.dispatch({ type: 'stageMessage', text: message })} />
            <button style={{ flex: 0 }} onClick={() => void api.dispatch({ type: 'stageMessage', text: message })}>
              Send
            </button>
            <button style={{ flex: 0 }} onClick={() => (setMessage(''), void api.dispatch({ type: 'stageMessage', text: '' }))}>
              Clear
            </button>
          </div>
          <div className="row">
            <input type="number" min={1} max={120} value={timerMin} onChange={(e) => setTimerMin(Number(e.target.value))} style={{ flex: '0 0 70px' }} />
            <button onClick={() => void api.dispatch({ type: 'timerStart', durationSec: timerMin * 60, label: d?.title?.slice(0, 20) || 'Timer' })}>Start {timerMin} min timer</button>
            <button style={{ flex: 0 }} onClick={() => void api.dispatch({ type: 'timerStop' })}>
              Stop
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
