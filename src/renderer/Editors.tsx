// Full Mode editors: songs, presentations and services.

import { useEffect, useMemo, useState } from 'react';
import { parseSongText, toChordPro } from '../core/chordpro';
import { newId, nowIso } from '../core/ids';
import type { Library, Presentation, PresentationSlide, Service, ServiceItem, Song } from '../core/types';
import { api } from './api';
import { MacroPicker } from './Macros';

export function ReviewBar({ doc, onApprove }: { doc: { review?: { pending: boolean; by: string; summary: string } }; onApprove: () => void }) {
  if (!doc.review?.pending) return null;
  return (
    <div className="review">
      <span className="badge">REVIEW</span>
      <span style={{ flex: 1 }}>
        {doc.review.summary} <span className="muted">({doc.review.by})</span>
      </span>
      <button className="primary" onClick={onApprove}>
        Looks good
      </button>
    </div>
  );
}

function ListPane<T extends { id: string; title: string; review?: { pending: boolean } }>({ items, selected, onSelect, onNew, sub }: { items: T[]; selected?: string; onSelect: (id: string) => void; onNew: () => void; sub?: (t: T) => string | undefined }) {
  const [q, setQ] = useState('');
  const shown = items.filter((i) => i.title.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="list">
      <div className="search">
        <input placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
        <button onClick={onNew}>New</button>
      </div>
      <ul>
        {shown.map((i) => (
          <li key={i.id} className={i.id === selected ? 'selected' : ''} onClick={() => onSelect(i.id)}>
            <span style={{ flex: 1 }}>{i.title}</span>
            {sub?.(i) && <span className="muted">{sub(i)}</span>}
            {i.review?.pending && <span className="badge">REVIEW</span>}
          </li>
        ))}
        {!shown.length && <li className="muted">Nothing here yet.</li>}
      </ul>
    </div>
  );
}

// ------------------------------------------------------------------ songs

export function SongsPage({ lib }: { lib: Library }) {
  const [id, setId] = useState<string | undefined>(lib.songs[0]?.id);
  const song = lib.songs.find((s) => s.id === id);
  return (
    <div className="split">
      <ListPane
        items={lib.songs}
        selected={id}
        onSelect={setId}
        sub={(s) => s.key}
        onNew={async () => {
          const s = parseSongText('{title: New Song}\n\nVerse 1\nFirst line\n\nChorus\nChorus line');
          s.source = { kind: 'manual' };
          await api.save('songs', s);
          setId(s.id);
        }}
      />
      <div className="page">{song ? <SongEditor key={song.id + song.updatedAt} song={song} lib={lib} /> : <div className="empty">Choose or create a song.</div>}</div>
    </div>
  );
}

function SongEditor({ song, lib }: { song: Song; lib: Library }) {
  const [text, setText] = useState(() => toChordPro(song));
  const [background, setBackground] = useState(song.background);
  const [sectionMacros, setSectionMacros] = useState(song.sectionMacros ?? {});
  const preview = useMemo(() => {
    try {
      return parseSongText(text);
    } catch {
      return null;
    }
  }, [text]);
  const save = async (approve = false) => {
    if (!preview) return;
    const next: Song = { ...song, ...preview, id: song.id, pco: song.pco, source: song.source, background, sectionMacros: Object.keys(sectionMacros).length ? sectionMacros : undefined, review: approve ? undefined : song.review, updatedAt: nowIso() };
    await api.save('songs', next);
  };
  return (
    <div className="form">
      <ReviewBar doc={song} onApprove={() => void save(true)} />
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2 style={{ flex: 'none' }}>{preview?.title || song.title}</h2>
        <div className="row" style={{ flex: 'none' }}>
          <button onClick={async () => setBackground((await api.pickMedia()) ?? background)}>Background: {background ? background.split('/').pop() : 'none'}</button>
          {background && <button onClick={() => setBackground(undefined)}>Remove</button>}
          <button className="primary" onClick={() => void save()}>
            Save
          </button>
          <button className="danger" onClick={() => confirm(`Delete "${song.title}"?`) && void api.remove('songs', song.id)}>
            Delete
          </button>
        </div>
      </div>
      <p className="muted" style={{ margin: 0 }}>
        ChordPro: put chords in brackets before the syllable (<code>[G]Amazing [C]grace</code>). A blank line starts a new slide. Sections start with <code>{'{start_of_verse: Verse 1}'}</code> or a line like <code>Chorus</code>. The
        order is <code>{'{arrangement: Default: Verse 1, Chorus, Verse 2, Chorus}'}</code>.
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 360px', gap: 14 }}>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={34} spellCheck={false} />
        <div className="card" style={{ maxHeight: 720, overflow: 'auto' }}>
          <h2>Slides</h2>
          {preview?.sections.map((s) => (
            <div key={s.name}>
              <h3>{s.name}</h3>
              {!!lib.show?.macros.length && (
                <MacroPicker
                  lib={lib}
                  label="On start"
                  ids={sectionMacros[s.name]}
                  onChange={(ids) => {
                    const next = { ...sectionMacros };
                    if (ids) next[s.name] = ids;
                    else delete next[s.name];
                    setSectionMacros(next);
                  }}
                />
              )}
              {s.slides.map((sl, i) => (
                <div key={i} style={{ background: '#0e1013', borderRadius: 6, padding: 8, marginBottom: 6, whiteSpace: 'pre-wrap' }}>
                  {sl.map((l) => l.replace(/\[[^\]]*\]/g, '')).join('\n')}
                </div>
              ))}
            </div>
          ))}
          <h3>Order</h3>
          <div className="muted">{preview?.arrangements[0]?.order.join(' → ')}</div>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------ presentations

export function PresentationsPage({ lib }: { lib: Library }) {
  const [id, setId] = useState<string | undefined>(lib.presentations[0]?.id);
  const p = lib.presentations.find((x) => x.id === id);
  return (
    <div className="split">
      <ListPane
        items={lib.presentations}
        selected={id}
        onSelect={setId}
        sub={(x) => x.kind}
        onNew={async () => {
          const np: Presentation = { id: newId(), title: 'New Presentation', kind: 'sermon', slides: [{ id: newId(), text: 'Title' }], updatedAt: nowIso() };
          await api.save('presentations', np);
          setId(np.id);
        }}
      />
      <div className="page">{p ? <PresentationEditor key={p.id + p.updatedAt} pres={p} lib={lib} /> : <div className="empty">Choose or create a presentation.</div>}</div>
    </div>
  );
}

function PresentationEditor({ pres, lib }: { pres: Presentation; lib: Library }) {
  const [p, setP] = useState(pres);
  const setSlide = (i: number, patch: Partial<PresentationSlide>) => setP({ ...p, slides: p.slides.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const move = (i: number, by: number) => {
    const s = [...p.slides];
    const [x] = s.splice(i, 1);
    s.splice(Math.max(0, Math.min(s.length, i + by)), 0, x);
    setP({ ...p, slides: s });
  };
  return (
    <div className="form">
      <ReviewBar doc={pres} onApprove={() => void api.save('presentations', { ...p, review: undefined })} />
      <div className="cols">
        <label style={{ gridColumn: 'span 2' }}>
          Title
          <input value={p.title} onChange={(e) => setP({ ...p, title: e.target.value })} />
        </label>
        <label>
          Kind
          <select value={p.kind} onChange={(e) => setP({ ...p, kind: e.target.value as Presentation['kind'] })}>
            {['sermon', 'announcement', 'countdown', 'scripture', 'other'].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <div className="row" style={{ alignItems: 'end' }}>
          <button className="primary" onClick={() => void api.save('presentations', p)}>
            Save
          </button>
          <button className="danger" onClick={() => confirm(`Delete "${p.title}"?`) && void api.remove('presentations', p.id)}>
            Delete
          </button>
        </div>
      </div>
      {p.slides.map((s, i) => (
        <div className="card" key={s.id} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <label>
            Slide {i + 1} text (audience)
            <textarea rows={4} value={s.text ?? ''} onChange={(e) => setSlide(i, { text: e.target.value || undefined })} />
          </label>
          <label>
            Notes (stage screen only)
            <textarea rows={4} value={s.notes ?? ''} onChange={(e) => setSlide(i, { notes: e.target.value || undefined })} />
          </label>
          <label>
            Lower third title (livestream)
            <input value={s.lowerThird?.title ?? ''} onChange={(e) => setSlide(i, { lowerThird: e.target.value ? { title: e.target.value, subtitle: s.lowerThird?.subtitle } : undefined })} />
          </label>
          <label>
            Lower third subtitle
            <input value={s.lowerThird?.subtitle ?? ''} disabled={!s.lowerThird} onChange={(e) => setSlide(i, { lowerThird: { title: s.lowerThird!.title, subtitle: e.target.value || undefined } })} />
          </label>
          <div style={{ gridColumn: 'span 2' }}>
            <MacroPicker lib={lib} label="Macros when this slide goes live" ids={s.macroIds} onChange={(ids) => setSlide(i, { macroIds: ids })} />
          </div>
          <div className="row" style={{ gridColumn: 'span 2' }}>
            <button onClick={async () => setSlide(i, { media: (await api.pickMedia()) ?? s.media })}>Media: {s.media ? s.media.split('/').pop() : 'none'}</button>
            {s.media && <button onClick={() => setSlide(i, { media: undefined })}>Remove media</button>}
            <button onClick={() => move(i, -1)}>Move up</button>
            <button onClick={() => move(i, 1)}>Move down</button>
            <button className="danger" onClick={() => setP({ ...p, slides: p.slides.filter((_, j) => j !== i) })}>
              Delete slide
            </button>
          </div>
        </div>
      ))}
      <button onClick={() => setP({ ...p, slides: [...p.slides, { id: newId() }] })}>Add slide</button>
    </div>
  );
}

// ---------------------------------------------------------------- services

export function ServicesPage({ lib, liveServiceId }: { lib: Library; liveServiceId?: string }) {
  const [id, setId] = useState<string | undefined>(liveServiceId ?? lib.services[0]?.id);
  const svc = lib.services.find((s) => s.id === id);
  return (
    <div className="split">
      <ListPane
        items={lib.services}
        selected={id}
        onSelect={setId}
        sub={(s) => s.date}
        onNew={async () => {
          const s: Service = { id: newId(), title: 'New Service', date: new Date().toISOString().slice(0, 10), items: [], updatedAt: nowIso() };
          await api.save('services', s);
          setId(s.id);
        }}
      />
      <div className="page">{svc ? <ServiceEditor key={svc.id + svc.updatedAt} svc={svc} lib={lib} isLive={svc.id === liveServiceId} /> : <div className="empty">Choose or create a service.</div>}</div>
    </div>
  );
}

function ServiceEditor({ svc, lib, isLive }: { svc: Service; lib: Library; isLive: boolean }) {
  const [s, setS] = useState(svc);
  const [add, setAdd] = useState('');
  useEffect(() => setS(svc), [svc]);
  const setItem = (i: number, patch: Partial<ServiceItem>) => setS({ ...s, items: s.items.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const move = (i: number, by: number) => {
    const items = [...s.items];
    const [x] = items.splice(i, 1);
    items.splice(Math.max(0, Math.min(items.length, i + by)), 0, x);
    setS({ ...s, items });
  };
  const addItem = async (value: string) => {
    const [kind, ref] = value.split(':');
    setAdd('');
    if (kind === 'media') {
      const file = await api.pickMedia();
      if (file) setS({ ...s, items: [...s.items, { id: newId(), type: 'media', title: file.split('/').pop()!.replace(/\.[^.]+$/, ''), media: file }] });
      return;
    }
    let item: ServiceItem | undefined;
    if (kind === 'song') {
      const song = lib.songs.find((x) => x.id === ref)!;
      item = { id: newId(), type: 'song', title: song.title, songId: song.id, key: song.key };
    } else if (kind === 'pres') {
      const p = lib.presentations.find((x) => x.id === ref)!;
      item = { id: newId(), type: 'presentation', title: p.title, presentationId: p.id };
    } else if (kind === 'header') item = { id: newId(), type: 'header', title: 'Section' };
    else if (kind === 'placeholder') item = { id: newId(), type: 'placeholder', title: 'Item' };
    if (item) setS({ ...s, items: [...s.items, item] });
  };
  return (
    <div className="form">
      <ReviewBar doc={svc} onApprove={() => void api.save('services', { ...s, review: undefined })} />
      {isLive && <div className="review">This service is loaded for the show. Changes appear on the operator screen when you save.</div>}
      <div className="cols">
        <label style={{ gridColumn: 'span 2' }}>
          Title
          <input value={s.title} onChange={(e) => setS({ ...s, title: e.target.value })} />
        </label>
        <label>
          Date
          <input type="date" value={s.date ?? ''} onChange={(e) => setS({ ...s, date: e.target.value })} />
        </label>
        <div className="row" style={{ alignItems: 'end' }}>
          <button className="primary" onClick={() => void api.save('services', s)}>
            Save
          </button>
          <button className="danger" disabled={isLive} onClick={() => confirm(`Delete "${s.title}"?`) && void api.remove('services', s.id)}>
            Delete
          </button>
        </div>
      </div>
      {s.pco && <div className="muted">Linked to Planning Center plan {s.pco.planId}. Last synced {new Date(s.pco.syncedAt).toLocaleString()}.</div>}
      <div className="card">
        {s.items.map((it, i) => (
          <div className="item-row" key={it.id}>
            <span className="muted">{i + 1}</span>
            <input value={it.title} onChange={(e) => setItem(i, { title: e.target.value })} style={it.type === 'header' ? { fontWeight: 700, color: 'var(--accent)' } : undefined} />
            <span className="muted">{it.type}</span>
            {it.type === 'song' ? (
              <div className="row">
                <select value={it.songId ?? ''} onChange={(e) => setItem(i, { songId: e.target.value || undefined })}>
                  <option value="">(not linked)</option>
                  {lib.songs.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.title}
                    </option>
                  ))}
                </select>
                <input placeholder="Key" value={it.key ?? ''} onChange={(e) => setItem(i, { key: e.target.value || undefined })} style={{ flex: '0 0 60px' }} />
              </div>
            ) : it.type === 'placeholder' || it.type === 'presentation' ? (
              <select value={it.presentationId ?? ''} onChange={(e) => setItem(i, e.target.value ? { type: 'presentation', presentationId: e.target.value } : { type: 'placeholder', presentationId: undefined })}>
                <option value="">(no slides)</option>
                {lib.presentations.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.title}
                  </option>
                ))}
              </select>
            ) : it.type === 'media' ? (
              <button onClick={async () => setItem(i, { media: (await api.pickMedia()) ?? it.media })}>Media: {it.media ? it.media.split('/').pop() : 'none'}</button>
            ) : (
              <span />
            )}
            <div className="row" style={{ flex: 'none' }}>
              <button onClick={() => move(i, -1)}>↑</button>
              <button onClick={() => move(i, 1)}>↓</button>
              <button className="danger" onClick={() => setS({ ...s, items: s.items.filter((_, j) => j !== i) })}>
                ✕
              </button>
            </div>
            {it.type === 'song' && (
              <label style={{ gridColumn: '2 / span 3' }}>
                Section order for this service (blank = song's default)
                <input value={(it.order ?? []).join(', ')} placeholder={lib.songs.find((x) => x.id === it.songId)?.arrangements[0]?.order.join(', ')} onChange={(e) => setItem(i, { order: e.target.value ? e.target.value.split(',').map((x) => x.trim()).filter(Boolean) : undefined })} />
              </label>
            )}
            {it.type !== 'header' && !!lib.show?.macros.length && (
              <div style={{ gridColumn: '2 / span 3' }}>
                <MacroPicker lib={lib} label="Macros on this item's first slide" ids={it.macroIds} onChange={(ids) => setItem(i, { macroIds: ids })} />
              </div>
            )}
          </div>
        ))}
        <div className="row" style={{ marginTop: 10 }}>
          <select value={add} onChange={(e) => void addItem(e.target.value)}>
            <option value="">Add an item…</option>
            <option value="header:">Section header</option>
            <option value="placeholder:">Blank item</option>
            <option value="media:">Video or image…</option>
            <optgroup label="Songs">
              {lib.songs.map((x) => (
                <option key={x.id} value={`song:${x.id}`}>
                  {x.title}
                </option>
              ))}
            </optgroup>
            <optgroup label="Presentations">
              {lib.presentations.map((x) => (
                <option key={x.id} value={`pres:${x.id}`}>
                  {x.title}
                </option>
              ))}
            </optgroup>
          </select>
        </div>
      </div>
    </div>
  );
}
