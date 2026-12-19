// Draws one screen at 1920x1080 and scales it to fit its box. Used by the
// output windows (full size) and the operator previews (small).

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { segments } from '../core/chords';
import type { LiveView } from '../core/deck';
import type { ScreenId, TextStyle, Theme } from '../core/types';
import { isVideo, mediaUrl } from './api';

const W = 1920;
const H = 1080;

function textCss(s: TextStyle): CSSProperties {
  return {
    fontFamily: s.fontFamily,
    fontSize: s.fontSizePx,
    color: s.color,
    fontWeight: s.bold ? 700 : 400,
    textTransform: s.uppercase ? 'uppercase' : 'none',
    textAlign: s.align ?? 'center',
    textShadow: s.shadow ? '0 4px 18px rgba(0,0,0,.85), 0 2px 4px rgba(0,0,0,.9)' : 'none',
    lineHeight: 1.18,
  };
}

function Media({ path, muted = true }: { path?: string; muted?: boolean }) {
  if (!path) return null;
  const src = mediaUrl(path);
  const style: CSSProperties = { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' };
  return isVideo(path) ? <video key={path} src={src} style={style} autoPlay loop muted={muted} playsInline /> : <img key={path} src={src} style={style} alt="" />;
}

function useNow(ms = 500) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

function fmt(sec: number) {
  const s = Math.max(0, Math.round(Math.abs(sec)));
  const m = Math.floor(s / 60);
  return `${sec < 0 ? '-' : ''}${m}:${String(s % 60).padStart(2, '0')}`;
}

/** Shrinks text that doesn't fit, so long lines never run off the screen. */
function FitText({ children, style, box }: { children: React.ReactNode; style: CSSProperties; box: CSSProperties }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i) return;
    // Content size grows with font size, so measure relative to the current scale.
    const sx = o.clientWidth / Math.max(1, i.scrollWidth / scale);
    const sy = o.clientHeight / Math.max(1, i.scrollHeight / scale);
    const next = Math.min(1, sx, sy);
    if (Math.abs(next - scale) > 0.01) setScale(next);
  });
  return (
    <div ref={outer} style={{ ...box, overflow: 'hidden' }}>
      <div ref={inner} style={{ ...style, fontSize: (style.fontSize as number) * scale, width: '100%' }}>
        {children}
      </div>
    </div>
  );
}

function LowerThird({ lt, theme }: { lt: { title: string; subtitle?: string }; theme: Theme }) {
  const t = theme.livestream;
  return (
    <div style={{ position: 'absolute', left: 120, bottom: 90, padding: '20px 44px', background: hexA(t.barColor, t.barOpacity), borderLeft: '10px solid #e8b04a', fontFamily: t.fontFamily, color: t.color }}>
      <div style={{ fontSize: 56, fontWeight: 700 }}>{lt.title}</div>
      {lt.subtitle && <div style={{ fontSize: 34, opacity: 0.85 }}>{lt.subtitle}</div>}
    </div>
  );
}

function Audience({ v, theme, logo }: { v: LiveView['audience']; theme: Theme; logo?: string }) {
  const t = theme.audience;
  const justify = t.verticalAlign === 'top' ? 'flex-start' : t.verticalAlign === 'bottom' ? 'flex-end' : 'center';
  return (
    <div style={{ position: 'absolute', inset: 0, background: t.background, overflow: 'hidden' }}>
      <Media path={v.media} />
      {v.lines.length > 0 && (
        <FitText style={textCss(t)} box={{ position: 'absolute', inset: '90px 120px 110px', display: 'flex', flexDirection: 'column', justifyContent: justify }}>
          {v.lines.map((l, i) => (
            <div key={i}>{l}</div>
          ))}
        </FitText>
      )}
      {v.lowerThird && <LowerThird lt={v.lowerThird} theme={theme} />}
      {v.copyright && <div style={{ position: 'absolute', left: 60, right: 60, bottom: 26, textAlign: 'center', color: 'rgba(255,255,255,.75)', fontSize: 22, fontFamily: t.fontFamily, textShadow: '0 1px 3px #000' }}>{v.copyright}</div>}
      {v.logo && (
        <div style={{ position: 'absolute', inset: 0, background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {logo ? <img src={mediaUrl(logo)} style={{ maxWidth: '60%', maxHeight: '60%' }} alt="" /> : null}
        </div>
      )}
      {v.black && <div style={{ position: 'absolute', inset: 0, background: '#000' }} />}
    </div>
  );
}

function Livestream({ v, theme }: { v: LiveView['livestream']; theme: Theme }) {
  const t = theme.livestream;
  const hasLyrics = v.lines.length > 0;
  return (
    // Flat key color everywhere except the graphic, so the ATEM keys cleanly.
    <div style={{ position: 'absolute', inset: 0, background: t.keyColor }}>
      {!v.black && hasLyrics && (
        <div style={{ position: 'absolute', left: 160, right: 160, bottom: 70, padding: '22px 48px', background: hexA(t.barColor, t.barOpacity), borderRadius: 6 }}>
          <FitText style={{ ...textCss(t), textShadow: 'none' }} box={{ maxHeight: t.fontSizePx * 1.25 * t.maxLines, height: t.fontSizePx * 1.2 * v.lines.length }}>
            {v.lines.map((l, i) => (
              <div key={i}>{l}</div>
            ))}
          </FitText>
        </div>
      )}
      {!v.black && v.lowerThird && <LowerThird lt={v.lowerThird} theme={theme} />}
    </div>
  );
}

function ChordLine({ line, chordColor }: { line: string; chordColor: string }) {
  const segs = segments(line);
  const anyChord = segs.some((s) => s.chord);
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: anyChord ? 6 : 0 }}>
      {segs.map((s, i) => (
        <span key={i} style={{ display: 'inline-flex', flexDirection: 'column', whiteSpace: 'pre' }}>
          {anyChord && <span style={{ color: chordColor, fontSize: '0.72em', lineHeight: 1.05, minHeight: '1.05em' }}>{s.chord ?? ' '}</span>}
          <span>{s.text || (s.chord ? ' ' : '')}</span>
        </span>
      ))}
    </div>
  );
}

function Stage({ v, theme }: { v: LiveView['stage']; theme: Theme }) {
  const t = theme.stage;
  const now = useNow();
  const clock = new Date(now).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const remaining = v.timer.startedAt ? v.timer.durationSec - (now - v.timer.startedAt) / 1000 : undefined;
  if (v.off) return <div style={{ position: 'absolute', inset: 0, background: '#000' }} />;
  return (
    <div style={{ position: 'absolute', inset: 0, background: t.background, color: t.color, fontFamily: t.fontFamily }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 96, display: 'flex', alignItems: 'center', gap: 40, padding: '0 48px', background: '#15181d', fontSize: 40 }}>
        <div style={{ flex: 1, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis', fontWeight: 700 }}>
          {v.itemTitle}
          {v.key && <span style={{ color: t.chordColor, marginLeft: 24 }}>Key {v.key}</span>}
        </div>
        {remaining !== undefined && <div style={{ color: remaining < 0 ? '#ff5b5b' : remaining < 60 ? '#ffd24a' : '#7ee08a', fontVariantNumeric: 'tabular-nums' }}>{v.timer.label} {fmt(remaining)}</div>}
        <div style={{ fontVariantNumeric: 'tabular-nums' }}>{clock}</div>
      </div>
      {v.message && <div style={{ position: 'absolute', left: 0, right: 0, top: 96, padding: '14px 48px', background: '#c62828', color: '#fff', fontSize: 52, fontWeight: 700, textAlign: 'center' }}>{v.message}</div>}
      <div style={{ position: 'absolute', left: 48, right: v.notes ? 640 : 48, top: v.message ? 200 : 120, bottom: 300 }}>
        <div style={{ color: t.chordColor, fontSize: 34, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 10 }}>{v.label}</div>
        <FitText style={{ ...textCss(t), textShadow: 'none' }} box={{ position: 'absolute', inset: '56px 0 0 0' }}>
          {v.lines.map((l, i) => (
            <ChordLine key={i} line={l} chordColor={t.chordColor} />
          ))}
        </FitText>
      </div>
      {v.notes && <div style={{ position: 'absolute', right: 48, top: v.message ? 200 : 120, width: 560, bottom: 300, background: '#1d2127', borderRadius: 8, padding: 28, fontSize: 36, lineHeight: 1.3, whiteSpace: 'pre-wrap', overflow: 'hidden' }}>{v.notes}</div>}
      <div style={{ position: 'absolute', left: 48, right: 48, bottom: 24, height: 250, borderTop: '3px solid #2b3038', paddingTop: 16, color: t.nextColor, overflow: 'hidden' }}>
        <div style={{ fontSize: 30, fontWeight: 700, textTransform: 'uppercase', marginBottom: 6 }}>Next: {v.nextLabel || '—'}</div>
        <div style={{ fontSize: 42, lineHeight: 1.2 }}>
          {v.nextLines.slice(0, 3).map((l, i) => (
            <ChordLine key={i} line={l} chordColor={t.nextColor} />
          ))}
        </div>
      </div>
    </div>
  );
}

function hexA(hex: string, a: number) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}

export function ScreenView({ screen, view, theme, logo, fit = true }: { screen: ScreenId; view: LiveView; theme: Theme; logo?: string; fit?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    if (!fit || !box.current) return;
    const el = box.current;
    const update = () => setScale(Math.min(el.clientWidth / W, el.clientHeight / H));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fit]);
  return (
    <div ref={box} style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', background: '#000' }}>
      <div style={{ position: 'absolute', left: '50%', top: '50%', width: W, height: H, transform: `translate(-50%, -50%) scale(${scale})`, transformOrigin: 'center' }}>
        {screen === 'audience' && <Audience v={view.audience} theme={theme} logo={logo} />}
        {screen === 'livestream' && (view.livestream.mirror ? <Audience v={view.audience} theme={theme} logo={logo} /> : <Livestream v={view.livestream} theme={theme} />)}
        {screen === 'stage' && <Stage v={view.stage} theme={theme} />}
      </div>
    </div>
  );
}
