import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointer } from 'react';
import { formatText, LanguageSwitch, t, useLanguage } from '../locale';
import { readSave, writeSave, type Settings } from '../save';
import { CLINICS } from '../clinic-stories';
import { COLORS, medal, MEDALS, readGarage, writeGarage, type Garage, type Ghost } from './garage';
import { trackById, TRACKS } from './tracks';
import { cleanName, FIELD, MAX, nameAllowed, normalCode, Room, RoomError, type RoomView } from './net/room';
import type { Store } from './net/store';
import type { Hud, Mode, RaceSession } from './session';
import type { Skill } from './rivals';
import './race.css';

const base = import.meta.env.BASE_URL, MEDAL = ['Gold', 'Silver', 'Bronze'];
const clock = (s: number) => { const m = Math.floor(s / 60), r = s - m * 60; return `${m}:${r.toFixed(2).padStart(5, '0')}`; };
const ordinal = (n: number, lang: string) => (lang === 'fr' ? (n === 1 ? 'er' : 'e') : n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');
const ERRORS: Record<string, string> = { 'not-found': 'No race with that code. Check it and try again.', full: 'That race is full.', name: 'Please choose a different name.', backend: 'Online racing is not switched on yet. You can race rivals or the clock.', offline: 'Could not reach the race server. Check your connection and try again.', removed: 'The host closed this race.' };
const online = async (): Promise<Store> => (new URLSearchParams(location.search).has('mock') && import.meta.env.DEV ? import('./net/store').then(async (m) => { const hub = ((window as any).__raceHub ??= new m.TabHub()); await new Promise((r) => setTimeout(r, 250)); return m.hubStore(hub); }) : import('./net/firebase').then((m) => m.liveStore()));
type Screen = 'menu' | 'lobby' | 'race';

function Map({ track, rows }: { track: string; rows: Hud['rows'] }) {
  const { line, at } = useMemo(() => {
    let min = [1e9, 1e9], max = [-1e9, -1e9]; const pts: number[][] = []; const sample = shapes.get(track) ?? [];
    for (const p of sample) { pts.push(p); min = [Math.min(min[0], p[0]), Math.min(min[1], p[1])]; max = [Math.max(max[0], p[0]), Math.max(max[1], p[1])]; }
    // The road is a long ribbon: its bends are drawn wider than life so they can be read.
    const s = Math.min(78 / Math.max(1, max[0] - min[0]), 172 / Math.max(1, max[1] - min[1])), wide = Math.min(s * 3, 70 / Math.max(1, max[0] - min[0])), q = pts.map(([x, z]) => [50 - (x - (min[0] + max[0]) / 2) * wide, 180 - (z - min[1]) * s]);
    return { line: q.map((p) => p.map((n) => n.toFixed(1)).join(',')).join(' '), at: (d: number) => q[Math.max(0, Math.min(q.length - 1, Math.round(d * (q.length - 1))))] ?? [50, 100] };
  }, [track, shapes.get(track)?.length]);
  return <svg className="race-map" viewBox="0 0 100 190" aria-hidden="true"><polyline points={line} />{[...rows].reverse().map((r) => { const [x, y] = at(r.d01); return <circle key={r.id} cx={x} cy={y} r={r.you ? 6.4 : 4.6} fill={r.you ? '#fff3d6' : r.color} stroke={r.you ? '#e8a93a' : '#0b1520'} strokeWidth={r.you ? 2.4 : 1} />; })}</svg>;
}
/** Track outlines, filled in from the real road once a race has loaded. */
const shapes = new globalThis.Map<string, number[][]>();

function Touch({ session }: { session: RaceSession }) {
  const pointer = useRef<number | null>(null), knob = useRef<HTMLSpanElement>(null), input = () => session.controls?.touch;
  const steer = (e: ReactPointer<HTMLDivElement>) => { const r = e.currentTarget.getBoundingClientRect(), v = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - 0.5) * 2.5)), i = input(); if (i) { i.steer = Math.sign(v) * Math.pow(Math.abs(v), 1.25); i.used = true; } if (knob.current) knob.current.style.transform = `translateX(${v * 58}px)`; };
  const end = () => { pointer.current = null; const i = input(); if (i) i.steer = 0; if (knob.current) knob.current.style.transform = ''; };
  const hold = (key: 'brake' | 'drift' | 'boost', label: string) => { const set = (on: boolean) => { const i = input(); if (i) { i[key] = on; i.used = true; } }; return <button className={`race-pad ${key}`} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); session.wake(); set(true); }} onPointerUp={() => set(false)} onPointerCancel={() => set(false)} onContextMenu={(e) => e.preventDefault()}>{t(label)}</button>; };
  useEffect(() => { const i = input(); if (i) i.used = true; }, []);
  return <div className="race-touch"><div className="race-wheel" onPointerDown={(e) => { pointer.current = e.pointerId; e.currentTarget.setPointerCapture(e.pointerId); session.wake(); steer(e); }} onPointerMove={(e) => { if (pointer.current === e.pointerId) steer(e); }} onPointerUp={end} onPointerCancel={end}><i>‹</i><span ref={knob} /><i>›</i></div><div className="race-pads">{hold('brake', 'Brake')}{hold('drift', 'Drift')}{hold('boost', 'Boost')}</div></div>;
}

export default function RaceApp({ code, onExit }: { code?: string; onExit: () => void }) {
  const lang = useLanguage(), [garage, setGarage] = useState<Garage>(readGarage), [settings, setSettings] = useState<Settings>(() => readSave().settings), [screen, setScreen] = useState<Screen>('menu'), [mode, setMode] = useState<Mode>('rivals'), [joinCode, setJoinCode] = useState(normalCode(code || '')), [busy, setBusy] = useState(''), [error, setError] = useState(''), [view, setView] = useState<RoomView | null>(null), [hud, setHud] = useState<Hud | null>(null), [heat, setHeat] = useState(0), [paused, setPaused] = useState(false), [copied, setCopied] = useState(false), [record, setRecord] = useState<{ time: number; before: number | null } | null>(null), [, tick] = useState(0);
  const room = useRef<Room | null>(null), session = useRef<RaceSession | null>(null), canvas = useRef<HTMLCanvasElement>(null), stage = useRef<HTMLDivElement>(null), store = useRef<Garage>(garage), touch = useMemo(() => matchMedia('(pointer:coarse)').matches, []);
  store.current = garage; const change = (g: Partial<Garage>) => setGarage((old) => { const next = { ...old, ...g }; writeGarage(next); return next; });
  const online_ = mode === 'online', track = trackById(online_ && view?.state ? view.state.track : garage.track), me = garage.me.pid, who = () => ({ name: cleanName(garage.name) || 'Driver', color: (online_ && room.current?.view.players[me]?.color) || garage.color });
  // While someone chooses, fetch what the race needs and compile nothing twice.
  useEffect(() => { const id = setTimeout(() => void import('./session').then((m) => m.loadRaceAssets()).catch(() => {}), 400); return () => clearTimeout(id); }, []);
  useEffect(() => () => { void room.current?.leave(); session.current?.dispose(); }, []);
  useEffect(() => { const bye = () => void room.current?.leave(); addEventListener('pagehide', bye); return () => removeEventListener('pagehide', bye); }, []);
  useEffect(() => { scrollTo(0, 0); }, [screen]);
  useEffect(() => { if (screen !== 'lobby') return; const id = setInterval(() => tick((n) => n + 1), 250); return () => clearInterval(id); }, [screen]);

  const connect = async (what: 'quick' | 'create' | 'join') => {
    if (busy) return; setError(''); if (!nameAllowed(garage.name)) return setError(ERRORS.name); setBusy(what);
    try {
      const s = await online(), cfg = { track: garage.track, skill: garage.skill }, r = what === 'quick' ? await Room.quick(s, garage.me, who(), cfg) : what === 'create' ? await Room.create(s, garage.me, who(), cfg) : await Room.join(s, garage.me, who(), joinCode);
      room.current = r; setMode('online'); let running = 0;
      const seen = (v: RoomView) => { setView({ ...v }); if (v.players[me]?.left) { leave('removed'); return; } if (v.state?.phase === 'race' && v.state.heat !== running && r.gridOf(v.state).includes(me)) { running = v.state.heat; setRecord(null); setPaused(false); setHeat((h) => h + 1); setScreen('race'); } else if (v.state?.phase === 'lobby' && running) { running = 0; setScreen('lobby'); } };
      r.onChange = seen; setScreen('lobby'); seen(r.view); history.replaceState(null, '', `${location.pathname}?race=${r.code}${location.search.includes('mock') ? '&mock' : ''}`);
    } catch (e) { setError(ERRORS[e instanceof RoomError ? e.code : 'offline'] ?? ERRORS.offline); } finally { setBusy(''); }
  };
  useEffect(() => { if (code && normalCode(code).length === 4 && garage.hinted) void connect('join'); }, []);
  const leave = (why = '') => { const r = room.current; room.current = null; void r?.leave(); setView(null); setScreen('menu'); setPaused(false); setHud(null); setError(why ? ERRORS[why] : ''); history.replaceState(null, '', `${location.pathname}?race`); };
  const solo = (m: Mode, id = garage.track) => { setError(''); change({ track: id }); setMode(m); setRecord(null); setPaused(false); setHeat((h) => h + 1); setScreen('race'); };
  const again = () => { setRecord(null); setPaused(false); setHeat((h) => h + 1); };

  useEffect(() => {
    if (screen !== 'race' || !canvas.current) return; let live: RaceSession | null = null, gone = false; setHud(null);
    void import('./session').then(({ RaceSession }) => {
      if (gone) return; const id = track.id, best = store.current.best[id], r = room.current;
      live = new RaceSession({ canvas: canvas.current!, settings: { ...settings, voice: false }, mode, track, skill: garage.skill, ...who(), id: me, best, room: online_ ? r ?? undefined : undefined, state: online_ ? r?.view.state ?? undefined : undefined,
        onHud: (h) => { if (live?.path && !shapes.has(id)) { const p = live.path; shapes.set(id, Array.from({ length: 160 }, (_, i) => { const q = p.pose(p.start + (p.total * i) / 159, 0); return [q.x, q.z]; })); } setHud(h); },
        onFinish: (time: number, ghost: Ghost) => { const old = store.current.best[id]?.time ?? null; setRecord({ time, before: old }); if (old === null || time < old) change({ best: { ...store.current.best, [id]: { time, ghost } } }); if (!store.current.hinted) change({ hinted: true }); },
        onPause: () => setPaused((p) => !p), onError: (e) => { console.error('Race interrupted', e); setError('The race stopped unexpectedly. Your best times are saved.'); } });
      session.current = live; if (import.meta.env.DEV) (window as any).__race = live; live.start().catch((e) => { console.error(e); setError('The 3D scene could not start on this device.'); });
    });
    return () => { gone = true; live?.dispose(); session.current = null; };
  }, [screen, heat]);
  useEffect(() => { session.current?.pause(paused); if (!paused) canvas.current?.focus({ preventScroll: true }); }, [paused]);
  const sound = () => { const next = { ...settings, sound: !settings.sound }; setSettings(next); writeSave({ ...readSave(), settings: next }); Object.assign(session.current?.controls?.settings ?? {}, next); };
  const share = useCallback(async () => { const r = room.current, url = `${location.origin}${location.pathname}?race=${r?.code ?? ''}`, text = formatText('Race me to the light. Code {0}', r?.code ?? ''); if (touch && navigator.share) { try { await navigator.share({ text, url }); return; } catch { /* closed: copy instead */ } } try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* the code on screen still works */ } }, [touch]);

  const swatches = <div className="race-colors" role="group" aria-label={t('Truck colour')}>{COLORS.map((c) => <button key={c} style={{ '--c': c } as CSSProperties} aria-pressed={(screen === 'lobby' ? view?.players[me]?.color ?? garage.color : garage.color) === c} aria-label={c} onClick={() => { change({ color: c }); void room.current?.paint(c); }} />)}</div>;
  const tracks = (value: string, pick?: (id: string) => void) => <div className="race-tracks">{TRACKS.map((x) => { const b = garage.best[x.id]; const m = b ? medal(x.id, b.time) : -1; return <button key={x.id} className="race-track" aria-pressed={value === x.id} disabled={!pick} onClick={() => pick?.(x.id)}><img src={`${base}race/${x.id}.webp`} alt="" width={640} height={360} loading="lazy" /><span><strong>{x.name}</strong><small>{t(x.line)}</small><em>{b ? <>{clock(b.time)}{m >= 0 && <i className={`medal m${m}`}>{t(MEDAL[m])}</i>}</> : t('Not raced yet')}</em></span></button>; })}</div>;

  if (screen === 'race') {
    const h = hud, rows = h?.rows ?? [], finished = h?.stage === 'finished', count = h && h.stage === 'grid' ? Math.ceil(-h.clock) : 0, fact = CLINICS[track.mission.id]?.fact, better = record && (record.before === null || record.time < record.before), next = TRACKS[(TRACKS.findIndex((x) => x.id === track.id) + 1) % TRACKS.length];
    return <main className="race-stage" ref={stage} onPointerDown={() => session.current?.wake()}>
      <canvas ref={canvas} key={heat} className="race-canvas" tabIndex={-1} aria-label={`${t('Race')}: ${track.name}`} />
      {!h && !error && <div className="race-loading"><img src={`${base}race/${track.id}.webp`} alt="" /><div><p>{t(track.place)}</p><h2>{track.name}</h2><span className="race-bar"><i /></span><small>{t(touch ? 'Your truck drives itself forward. Steer on the left; drift and boost on the right.' : 'Hold Space through a corner to drift. A good slide fills your boost; Shift spends it.')}</small></div></div>}
      {h && <>
        <header className="race-top">
          <div className="race-place" hidden={finished && h.clock - (h.time ?? 0) > 1.6}>{mode === 'trial' ? <><b>{clock(Math.max(0, h.time ?? h.clock))}</b><span>{h.delta !== null ? <em className={h.delta <= 0 ? 'up' : 'down'}>{h.delta <= 0 ? '−' : '+'}{Math.abs(h.delta).toFixed(2)}</em> : garage.best[track.id] ? `${t('Best')} ${clock(garage.best[track.id].time)}` : t('First run sets the time to beat')}</span></> : <><b>{h.place}<sup>{ordinal(h.place, lang)}</sup><i>/{h.of}</i></b><span>{clock(Math.max(0, h.time ?? h.clock))}</span></>}</div>
          <div className="race-tools"><button onClick={sound} aria-label={t(settings.sound ? 'Mute sound' : 'Enable sound')}>{settings.sound ? '♪' : '×'}</button><button onClick={() => setPaused(true)} aria-label={t('Pause game')}>II</button></div>
        </header>
        {mode !== 'trial' && !finished && <ol className="race-order">{rows.slice(0, 8).map((r) => <li key={r.id} className={`${r.you ? 'you' : ''} ${r.away ? 'away' : ''}`}><i style={{ background: r.color }} />{r.place} <span>{r.name}</span>{r.place > 1 && h.stage === 'racing' && <small>+{r.gap.toFixed(1)}</small>}</li>)}</ol>}
        {!finished && <Map track={track.id} rows={rows} />}
        {h.stage === 'racing' && !paused && <div className="race-dash"><div className="race-speed"><b>{Math.round(h.speed)}</b><span>{t('KM/H')}</span><em className={h.boosting || h.draft || h.drift > 0.3 ? 'on' : ''}>{t(h.boosting ? 'Boost' : h.draft ? 'Slipstream' : h.drift > 0.3 ? 'Drift' : 'Sunlight')}</em></div><div className={`race-boost ${h.boosting ? 'on' : ''} ${h.boost > 0.98 ? 'full' : ''}`}><i style={{ transform: `scaleX(${h.boost})` }} /></div></div>}
        {h.stage === 'grid' && h.clock > -4.4 && <div className="race-lights" aria-live="assertive">{[3, 2, 1].map((n) => <i key={n} className={count <= n && h.clock > -3.05 ? 'lit' : ''} />)}</div>}
        {h.stage === 'grid' && h.clock <= -3.05 && <div className="race-card"><p>{t(track.place)}</p><h2>{track.name}</h2></div>}
        {h.stage === 'racing' && h.clock < 1.1 && <div className="race-go">{t('GO')}</div>}
        {h.message && !finished && !paused && <div className="race-note" key={h.message}>{t(h.message)}</div>}
        {h.stage === 'grid' && !touch && !paused && <div className="race-keys"><span><kbd>↑</kbd><kbd>←</kbd><kbd>→</kbd>{t('Drive')}</span><span><kbd>{t('Space')}</kbd>{t('Drift')}</span><span><kbd>Shift</kbd>{t('Boost')}</span><span><kbd>R</kbd>{t('Reset')}</span></div>}
        {!garage.hinted && h.stage === 'racing' && !paused && h.clock > 3 && h.clock < 24 && <p className="race-hint">{t(h.boost > 0.42 && !h.boosting ? (touch ? 'Boost now: your sunlight is charged' : 'Press Shift: your sunlight is charged') : touch ? 'Hold Drift through the corners, then let go' : 'Hold Space through the corners, then let go')}</p>}
        {touch && session.current && !finished && !paused && <Touch session={session.current} />}
        {h.offline && <div className="race-note warn">{t('Reconnecting…')}</div>}
      </>}
      {finished && h && h.clock - (h.time ?? 0) > 1.6 && <section className="race-results" aria-live="polite">
        <div className="race-headline">{mode === 'trial' ? <><p>{t(better ? 'New best' : 'Finished')}</p><h2>{clock(h.time!)}</h2>{(() => { const m = medal(track.id, h.time!), goal = m === 0 ? null : MEDALS[track.id][m < 0 ? 2 : m - 1]; return <span>{m >= 0 && <i className={`medal m${m}`}>{t(MEDAL[m])}</i>} {goal ? formatText('{0} for {1}', clock(goal), t(MEDAL[m < 0 ? 2 : m - 1]).toLowerCase()) : t('Nothing left to prove here.')}</span>; })()}</> : <><p>{t(h.place === 1 ? 'You brought the light first' : h.place <= 3 ? 'On the podium' : 'You made it to the clinic')}</p><h2>{h.place}<sup>{ordinal(h.place, lang)}</sup></h2><span>{clock(h.time!)}{better && ` · ${t('New best')}`}</span></>}</div>
        {mode !== 'trial' && <ol className="race-table">{rows.map((r) => <li key={r.id} className={r.you ? 'you' : ''}><b>{r.place}</b><i style={{ background: r.color }} /><span>{r.name}</span><small>{r.time !== null ? (r.place === 1 ? clock(r.time) : `+${r.gap.toFixed(2)}`) : t(r.away ? 'Left' : 'Racing')}</small></li>)}</ol>}
        {fact && <aside className="race-fact"><strong>{t(fact.figure)}</strong><p>{t(fact.body)} <a href={fact.href} target="_blank" rel="noreferrer">{t(fact.source)}</a></p></aside>}
        <div className="race-actions">{online_ ? <><p>{h.done ? view?.cfg?.open ? t('Next race starts in a moment. Stay to race again.') : room.current?.isHost ? t('Everyone is in.') : t('Waiting for the host.') : t('Waiting for the others to finish.')}</p>{room.current?.isHost && !view?.cfg?.open && <button className="race-primary" onClick={() => void room.current?.again()}>{t('Back to the lobby')}</button>}<button onClick={() => leave()}>{t('Leave race')}</button></> : <><button className="race-primary" onClick={again} autoFocus>{t('Race again')}</button><button onClick={() => solo(mode, next.id)}>{formatText('Next: {0}', next.name)}</button><button onClick={() => leave()}>{t('Menu')}</button></>}</div>
      </section>}
      {paused && !finished && <section className="race-pause" role="dialog" aria-modal="true"><h2>{t(online_ ? 'The race goes on' : 'Paused')}</h2><button className="race-primary" autoFocus onClick={() => setPaused(false)}>{t('Back to the race')}</button>{!online_ && <button onClick={again}>{t('Restart')}</button>}<button onClick={() => leave()}>{t('Leave race')}</button><dl><dt>{t('Drift')}</dt><dd>{t('Space, or B on a controller. Hold through a corner, let go for a kick of speed.')}</dd><dt>{t('Boost')}</dt><dd>{t('Shift or X, or A on a controller. Filled by drifts, big air, slipstreams and sun cells.')}</dd><dt>{t('Launch')}</dt><dd>{t('Press drive just as the last light comes on.')}</dd><dt>{t('Reset · Look back · Horn')}</dt><dd>R · C · H</dd></dl></section>}
      {error && <section className="race-pause" role="alert"><h2>{t(error)}</h2><button className="race-primary" onClick={() => leave()}>{t('Menu')}</button></section>}
          </main>;
  }

  if (screen === 'lobby' && view) {
    const r = room.current, here = r?.present ?? [], open = !!view.cfg?.open, host = !!r?.isHost, wait = view.state?.at && r ? Math.max(0, Math.ceil((view.state.at - r.store.now()) / 1000)) : 0, racing = view.state?.phase === 'race';
    return <main className="race-home lobby"><div className="race-backdrop" style={{ backgroundImage: `url(${base}race/${track.id}.webp)` }} />
      <header className="race-head"><button onClick={() => leave()}>← {t('Leave')}</button><LanguageSwitch /></header>
      <section className="race-lobby">
        <div>
          {open ? <><h1>{racing ? t('A race is under way') : wait > 0 ? formatText('Starting in {0}', wait) : t('Starting')}</h1><p>{t('Anyone can join until the lights come on. Computer drivers fill the empty places.')}</p></> : <><p className="race-label">{t('Race code')}</p><h1 className="race-code">{view.code}</h1><button className="race-primary" onClick={() => void share()}>{t(copied ? 'Link copied' : 'Invite friends')}</button><p>{t('Share the link, or have friends type the code.')}</p></>}
          {swatches}
        </div>
        <div>
          <ol className="race-table">{here.map(([id, p], i) => <li key={id} className={id === me ? 'you' : ''}><b>{i + 1}</b><i style={{ background: p.color }} /><span>{p.name}{id === view.host && !open && <em>{t('Host')}</em>}</span><small>{p.wins ? formatText(p.wins === 1 ? '{0} win' : '{0} wins', p.wins) : ''}{host && !open && id !== me && <button onClick={() => void r?.remove(id)} aria-label={`${t('Remove')} ${p.name}`}>×</button>}</small></li>)}{view.cfg?.ai && here.length < FIELD && <li className="bots"><b>+</b><span>{formatText(FIELD - here.length === 1 ? '{0} computer driver' : '{0} computer drivers', FIELD - here.length)}</span></li>}</ol>
          {!open && host && <><button className="race-primary wide" disabled={racing} onClick={() => void r?.start()}>{t('Start the race')}</button><div className="race-options"><label><input type="checkbox" checked={!!view.cfg?.ai} onChange={(e) => void r?.configure({ ai: e.target.checked })} />{t('Computer drivers')}</label><SkillPick value={view.cfg?.skill ?? 'normal'} pick={(skill) => void r?.configure({ skill })} /></div></>}
          {!open && !host && <p>{t(racing ? 'A race is under way' : 'Waiting for the host to start.')}</p>}{!view.connected && <p className="race-error">{t('Reconnecting…')}</p>}
        </div>
      </section>
      {tracks(view.cfg?.track ?? track.id, host && !open ? (id) => void r?.configure({ track: id }) : undefined)}
    </main>;
  }
  return <main className="race-home"><div className="race-backdrop" style={{ backgroundImage: `url(${base}race/hero.webp)` }} />
    <header className="race-head"><button onClick={onExit}>← {t('Deliveries')}</button><LanguageSwitch /></header>
    <section className="race-intro"><h1>{t('Race to the light')}</h1><p>{t('Six trucks, one clinic. Slide the corners, catch the sun, get there first.')}</p>
      <div className="race-you"><label>{t('Your name')}<input value={garage.name} maxLength={16} autoComplete="off" spellCheck={false} onChange={(e) => change({ name: e.target.value.slice(0, 16) })} /></label>{swatches}</div>
      <div className="race-modes">
        <button className="race-primary" disabled={!!busy} onClick={() => void connect('quick')}><strong>{t(busy === 'quick' ? 'Finding a race…' : 'Race online')}</strong><span>{t('Join whoever is on the road now')}</span></button>
        <button disabled={!!busy} onClick={() => void connect('create')}><strong>{t(busy === 'create' ? 'Opening a room…' : 'Race friends')}</strong><span>{formatText('Private room, up to {0}', MAX)}</span></button>
        <button disabled={!!busy} onClick={() => solo('rivals')}><strong>{t('Race rivals')}</strong><span>{t('Five computer drivers')}</span></button>
        <button disabled={!!busy} onClick={() => solo('trial')}><strong>{t('Time trial')}</strong><span>{t('You against your best run')}</span></button>
      </div>
      <form className="race-join" onSubmit={(e) => { e.preventDefault(); void connect('join'); }}><label>{t('Have a code?')}<input value={joinCode} placeholder="ABCD" maxLength={4} autoCapitalize="characters" autoComplete="off" spellCheck={false} onChange={(e) => setJoinCode(normalCode(e.target.value))} /></label><button disabled={joinCode.length !== 4 || !!busy}>{t(busy === 'join' ? 'Joining…' : 'Join')}</button><div className="race-pick"><span>{t('Rival skill')}</span><SkillPick value={garage.skill} pick={(skill) => change({ skill })} /></div></form>
      {error && <p className="race-error" role="alert">{t(error)}</p>}
    </section>
    {tracks(garage.track, (id) => change({ track: id }))}
  </main>;
}
function SkillPick({ value, pick }: { value: Skill; pick: (s: Skill) => void }) { return <div className="race-skill" role="group" aria-label={t('Rival skill')}>{(['easy', 'normal', 'hard'] as const).map((s) => <button type="button" key={s} aria-pressed={value === s} onClick={() => pick(s)}>{t({ easy: 'Easy', normal: 'Quick', hard: 'Fierce' }[s])}</button>)}</div>; }
