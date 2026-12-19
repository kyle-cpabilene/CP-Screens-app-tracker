// Full Mode: Import (Planning Center, ProPresenter, pasted lyrics) and Settings.

import { useEffect, useState } from 'react';
import { parseSongText } from '../core/chordpro';
import { SCREENS, type Library, type OutputConfig, type ScreenId, type Settings, type Theme } from '../core/types';
import { api } from './api';

export function ImportPage({ lib, settings, onGoShow }: { lib: Library; settings: Settings; onGoShow: (serviceId: string) => void }) {
  const [types, setTypes] = useState<{ id: string; name: string }[]>([]);
  const [typeId, setTypeId] = useState('');
  const [plans, setPlans] = useState<{ id: string; title: string; dates: string }[]>([]);
  const [busy, setBusy] = useState('');
  const [log, setLog] = useState('');
  const [paste, setPaste] = useState('');
  const hasPco = !!settings.pco?.appId;

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setLog('');
    try {
      await fn();
    } catch (e) {
      setLog(`Problem: ${(e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`);
    } finally {
      setBusy('');
    }
  };

  useEffect(() => {
    if (hasPco) void run('Loading service types', async () => setTypes(await api.pcoServiceTypes()));
  }, [hasPco]);
  useEffect(() => {
    if (typeId) void run('Loading plans', async () => setPlans(await api.pcoPlans(typeId)));
  }, [typeId]);

  return (
    <div className="page">
      <div className="form">
        <div className="card">
          <h2>Planning Center</h2>
          {!hasPco ? (
            <p className="muted">Add your Planning Center Application ID and Secret in Settings to import plans.</p>
          ) : (
            <div style={{ display: 'grid', gap: 10 }}>
              <div className="row">
                <select value={typeId} onChange={(e) => setTypeId(e.target.value)}>
                  <option value="">Choose a service type…</option>
                  {types.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
              {plans.map((p) => {
                const existing = lib.services.find((s) => s.pco?.planId === p.id);
                return (
                  <div key={p.id} className="row">
                    <span style={{ flex: 1 }}>{p.title !== p.dates ? `${p.dates} · ${p.title}` : p.dates}</span>
                    <button
                      className="primary"
                      style={{ flex: 'none' }}
                      disabled={!!busy}
                      onClick={() =>
                        void run('Importing', async () => {
                          const r = await api.pcoImport(typeId, p.id);
                          setLog([`Imported. ${r.changes.length ? '' : 'No changes.'}`, ...r.changes].join('\n'));
                          if (confirm('Open this service in the show now?')) onGoShow(r.serviceId);
                        })
                      }
                    >
                      {existing ? 'Update from Planning Center' : 'Import'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="card">
          <h2>ProPresenter library</h2>
          <p className="muted">
            Reads your ProPresenter folder (it never changes it) and brings in songs with chords and arrangements, presentations, playlists as services, and a catalog of the media bin. Running it again updates what was imported before.
            ProPresenter 7 usually keeps its library in <code>~/Library/Application Support/RenewedVision/ProPresenter</code>.
          </p>
          <button
            className="primary"
            disabled={!!busy}
            onClick={() =>
              void run('Importing ProPresenter', async () => {
                const r = await api.ppImport();
                if (r) setLog(r.markdown);
              })
            }
          >
            Choose ProPresenter folder…
          </button>
        </div>

        <div className="card">
          <h2>Paste lyrics or a chord chart</h2>
          <p className="muted">Paste ChordPro, plain lyrics with section names, or chords above lyrics (from Planning Center, SongSelect or a PDF).</p>
          <textarea rows={12} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'{title: Song name}\n\nVerse 1\n[G]Words with [C]chords\n\nChorus\n...'} />
          <div className="row" style={{ marginTop: 8 }}>
            <button
              className="primary"
              style={{ flex: 'none' }}
              disabled={!paste.trim()}
              onClick={() =>
                void run('Saving', async () => {
                  const song = parseSongText(paste, { maxLinesPerSlide: 4 });
                  song.source = { kind: 'text' };
                  if (song.title === 'Untitled song') song.title = prompt('Song title?', '') || 'Untitled song';
                  await api.save('songs', song);
                  setPaste('');
                  setLog(`Saved "${song.title}" with ${song.sections.length} sections. Find it under Songs.`);
                })
              }
            >
              Save as new song
            </button>
          </div>
        </div>
        {busy && <div className="muted">{busy}…</div>}
        {log && <pre className="report">{log}</pre>}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ settings

export function SettingsPage({ settings, libraryDir }: { settings: Settings; libraryDir: string }) {
  const [s, setS] = useState(settings);
  const [info, setInfo] = useState<Awaited<ReturnType<typeof api.outputsInfo>> | null>(null);
  const [pin, setPin] = useState('');
  const [saved, setSaved] = useState('');
  useEffect(() => void api.outputsInfo().then(setInfo), []);
  const theme = s.themes.find((t) => t.id === s.themeId) ?? s.themes[0];
  const setTheme = (patch: (t: Theme) => Theme) => setS({ ...s, themes: s.themes.map((t) => (t.id === theme.id ? patch(t) : t)) });
  const setOut = (id: ScreenId, patch: Partial<OutputConfig>) => setS({ ...s, outputs: { ...s.outputs, [id]: { ...s.outputs[id], ...patch } } });
  const save = async () => {
    await api.saveSettings(s);
    setSaved('Saved.');
    setTimeout(() => setSaved(''), 2000);
    setInfo(await api.outputsInfo());
  };

  return (
    <div className="page">
      <div className="form">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ flex: 'none' }}>Settings</h2>
          <div className="row" style={{ flex: 'none' }}>
            <span className="muted">{saved}</span>
            <button className="primary" onClick={() => void save()}>
              Save settings
            </button>
          </div>
        </div>

        <div className="card">
          <h2>Outputs</h2>
          <p className="muted">
            DeckLink: {info?.deckLink.ok ? `${info.deckLink.devices.length} connector(s) found` : info?.deckLink.reason ?? 'checking…'} · Window outputs go full screen on the chosen display.
          </p>
          <div className="cols" style={{ gridTemplateColumns: '140px 160px 1fr 1fr' }}>
            {SCREENS.map((id) => (
              <div key={id} style={{ display: 'contents' }}>
                <strong style={{ alignSelf: 'center', textTransform: 'capitalize' }}>{id}</strong>
                <select value={s.outputs[id].kind} onChange={(e) => setOut(id, { kind: e.target.value as OutputConfig['kind'] })}>
                  <option value="decklink">DeckLink SDI</option>
                  <option value="window">Window / display</option>
                  <option value="off">Off</option>
                </select>
                {s.outputs[id].kind === 'decklink' ? (
                  <select value={s.outputs[id].deckLinkDevice ?? 0} onChange={(e) => setOut(id, { deckLinkDevice: Number(e.target.value) })}>
                    {(info?.deckLink.devices.length ? info.deckLink.devices : [0, 1, 2, 3].map((i) => ({ index: i, name: `DeckLink connector ${i + 1}` }))).map((d) => (
                      <option key={d.index} value={d.index}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <select value={s.outputs[id].display ?? 1} onChange={(e) => setOut(id, { display: Number(e.target.value) })} disabled={s.outputs[id].kind === 'off'}>
                    {(info?.displays ?? []).map((d) => (
                      <option key={d.index} value={d.index}>
                        {d.label}
                      </option>
                    ))}
                    {[1, 2, 3].filter((i) => !(info?.displays ?? []).some((d) => d.index === i)).map((i) => (
                      <option key={i} value={i}>
                        Display {i + 1} (not connected)
                      </option>
                    ))}
                  </select>
                )}
                <span className="muted" style={{ alignSelf: 'center' }}>
                  {info?.statuses[id]}
                </span>
              </div>
            ))}
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <label>
              Video format (DeckLink)
              <select value={s.videoMode} onChange={(e) => setS({ ...s, videoMode: e.target.value as Settings['videoMode'] })}>
                {['1080p2997', '1080p5994', '1080i5994', '1080p30', '1080p60', '720p5994'].map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
            <button style={{ flex: 'none', alignSelf: 'end' }} onClick={() => void api.restartOutputs().then(() => api.outputsInfo().then(setInfo))}>
              Restart outputs
            </button>
          </div>
        </div>

        <div className="card">
          <h2>Look</h2>
          <div className="cols">
            <label>
              Lyric font
              <input value={theme.audience.fontFamily} onChange={(e) => setTheme((t) => ({ ...t, audience: { ...t.audience, fontFamily: e.target.value }, livestream: { ...t.livestream, fontFamily: e.target.value } }))} />
            </label>
            <label>
              Audience size (px)
              <input type="number" value={theme.audience.fontSizePx} onChange={(e) => setTheme((t) => ({ ...t, audience: { ...t.audience, fontSizePx: Number(e.target.value) } }))} />
            </label>
            <label>
              Audience text color
              <input type="color" value={theme.audience.color} onChange={(e) => setTheme((t) => ({ ...t, audience: { ...t.audience, color: e.target.value } }))} />
            </label>
            <label>
              Lines per slide (new songs)
              <input type="number" min={1} max={8} value={theme.audience.maxLinesPerSlide} onChange={(e) => setTheme((t) => ({ ...t, audience: { ...t.audience, maxLinesPerSlide: Number(e.target.value) } }))} />
            </label>
            <label>
              Livestream key color
              <input type="color" value={theme.livestream.keyColor} onChange={(e) => setTheme((t) => ({ ...t, livestream: { ...t.livestream, keyColor: e.target.value } }))} />
            </label>
            <label>
              Lower-third bar color
              <input type="color" value={theme.livestream.barColor} onChange={(e) => setTheme((t) => ({ ...t, livestream: { ...t.livestream, barColor: e.target.value } }))} />
            </label>
            <label>
              Livestream size (px)
              <input type="number" value={theme.livestream.fontSizePx} onChange={(e) => setTheme((t) => ({ ...t, livestream: { ...t.livestream, fontSizePx: Number(e.target.value) } }))} />
            </label>
            <label>
              Livestream lines
              <input type="number" min={1} max={3} value={theme.livestream.maxLines} onChange={(e) => setTheme((t) => ({ ...t, livestream: { ...t.livestream, maxLines: Number(e.target.value) } }))} />
            </label>
            <label>
              Stage size (px)
              <input type="number" value={theme.stage.fontSizePx} onChange={(e) => setTheme((t) => ({ ...t, stage: { ...t.stage, fontSizePx: Number(e.target.value) } }))} />
            </label>
            <label>
              Stage chord color
              <input type="color" value={theme.stage.chordColor} onChange={(e) => setTheme((t) => ({ ...t, stage: { ...t.stage, chordColor: e.target.value } }))} />
            </label>
            <label>
              Uppercase lyrics
              <select value={theme.audience.uppercase ? 'yes' : 'no'} onChange={(e) => setTheme((t) => ({ ...t, audience: { ...t.audience, uppercase: e.target.value === 'yes' } }))}>
                <option value="no">No</option>
                <option value="yes">Yes</option>
              </select>
            </label>
            <div className="row" style={{ alignItems: 'end' }}>
              <button onClick={async () => setS({ ...s, logo: (await api.pickMedia()) ?? s.logo })}>Logo: {s.logo ? s.logo.split('/').pop() : 'none'}</button>
            </div>
          </div>
        </div>

        <div className="card">
          <h2>Church and licensing</h2>
          <div className="cols">
            <label style={{ gridColumn: 'span 2' }}>
              Church name
              <input value={s.churchName} onChange={(e) => setS({ ...s, churchName: e.target.value })} />
            </label>
            <label>
              CCLI license number
              <input value={s.ccliLicense ?? ''} onChange={(e) => setS({ ...s, ccliLicense: e.target.value || undefined })} />
            </label>
          </div>
        </div>

        <div className="card">
          <h2>Planning Center</h2>
          <p className="muted">Create a Personal Access Token at api.planningcenteronline.com/oauth/applications and paste the Application ID and Secret here.</p>
          <div className="cols">
            <label style={{ gridColumn: 'span 2' }}>
              Application ID
              <input value={s.pco?.appId ?? ''} onChange={(e) => setS({ ...s, pco: { appId: e.target.value, secret: s.pco?.secret ?? '' } })} />
            </label>
            <label style={{ gridColumn: 'span 2' }}>
              Secret
              <input type="password" value={s.pco?.secret ?? ''} onChange={(e) => setS({ ...s, pco: { appId: s.pco?.appId ?? '', secret: e.target.value } })} />
            </label>
          </div>
        </div>

        <div className="card">
          <h2>Simple Mode</h2>
          <div className="cols">
            <label>
              Open in Simple Mode
              <select value={s.startInSimpleMode ? 'yes' : 'no'} onChange={(e) => setS({ ...s, startInSimpleMode: e.target.value === 'yes' })}>
                <option value="no">No</option>
                <option value="yes">Yes</option>
              </select>
            </label>
            <label>
              New Full Mode PIN
              <input type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} placeholder={s.pinHash ? 'PIN is set' : 'No PIN'} />
            </label>
            <div className="row" style={{ alignItems: 'end' }}>
              <button onClick={() => void api.setPin(pin).then(() => (setPin(''), setSaved(pin ? 'PIN set.' : 'PIN removed.')))}>{pin ? 'Set PIN' : 'Remove PIN'}</button>
            </div>
          </div>
        </div>

        <div className="card">
          <h2>Library folder</h2>
          <div className="row">
            <code style={{ flex: 1 }}>{libraryDir}</code>
            <button style={{ flex: 'none' }} onClick={() => void api.revealLibrary()}>
              Open in Finder
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
