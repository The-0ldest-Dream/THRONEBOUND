import { useEffect, useRef, useState } from 'react';
import type { AppState } from '../../core/api';
import { ENCOUNTERS, JOURNEY_LENGTHS, REGIONS, journeyState } from '../../core/journey';
import { resolveSkin } from '../../core/skins';
import { PageHeader } from '../ui';
import { EdgeScroller } from '../ui/EdgeScroller';
import { Foe, FOES } from './art';
import { AssetSprite, useAsset } from './AssetSprite';
import { CharacterFigure, type Pose } from './CharacterFigure';
import { Region, Throne } from './regions';

const REGION_W = 620;
const PAD = 90;
const WORLD = REGION_W * REGIONS.length;
const xOf = (fraction: number): number => PAD + fraction * (WORLD - PAD * 2 - 60);

const read = (): { fraction: number; crowns: number; deaths: number } | null => {
  try {
    return JSON.parse(localStorage.getItem('tb.journeySeen') ?? 'null');
  } catch {
    return null;
  }
};

export function JourneyPage({ state }: { state: AppState }): React.ReactElement {
  const { settings, character } = state;
  const j = journeyState(state.tasks, settings.app.journeyLength);
  const skin = resolveSkin(settings.app.characterSkinId);
  const custom = useAsset(settings.app.characterAssetId);
  const scroller = useRef<HTMLDivElement>(null);
  const start = useRef(read());
  const [shown, setShown] = useState(() => (start.current && start.current.crowns === j.crowns ? start.current.fraction : j.fraction));
  const [pose, setPose] = useState<Pose>('arrive');
  const still = document.documentElement.dataset.reduceMotion === 'true';

  // What happens on screen only replays real changes since the last visit; it never changes them.
  useEffect(() => {
    // Wait until the fall dialog has been dismissed, so the animation is not played behind it.
    if (character.pendingEvents.length > 0) return;
    const seen = start.current;
    start.current = { fraction: j.fraction, crowns: j.crowns, deaths: character.deathsTotal };
    const timers: number[] = [];
    const later = (ms: number, fn: () => void): void => void timers.push(window.setTimeout(fn, ms));
    const rest: Pose = j.fraction >= 1 ? 'victory' : 'idle';
    const fell = seen !== null && character.deathsTotal > seen.deaths;
    const delta = j.fraction - shown;
    let t = 0;
    if (!still && fell) {
      setPose('death');
      later(1700, () => setPose('respawn'));
      t = 3300;
    }
    if (still || Math.abs(delta) < 0.001) {
      setShown(j.fraction);
      later(t || 900, () => setPose(rest));
    } else {
      later(t + 50, () => {
        setPose(delta > 0.2 ? 'run' : 'walk');
        setShown(j.fraction);
      });
      later(t + 2500, () => setPose(delta > 0 ? 'cheer' : rest));
      later(t + 4000, () => setPose(rest));
    }
    try {
      localStorage.setItem('tb.journeySeen', JSON.stringify({ fraction: j.fraction, crowns: j.crowns, deaths: character.deathsTotal }));
    } catch {
      /* the walk then replays from the current spot next time */
    }
    return () => timers.forEach(clearTimeout);
  }, [j.fraction, j.crowns, character.deathsTotal, character.pendingEvents.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // The camera follows the character while it walks, then leaves the road free to browse.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let frame = 0;
    const until = performance.now() + (still ? 0 : 2700);
    const follow = (): void => {
      const walker = el.querySelector<HTMLElement>('.walker');
      if (walker) el.scrollLeft = Math.max(0, walker.offsetLeft + walker.offsetWidth / 2 - el.clientWidth * 0.4);
      if (performance.now() < until) frame = requestAnimationFrame(follow);
    };
    follow();
    const stop = (): void => cancelAnimationFrame(frame);
    el.addEventListener('pointerdown', stop);
    el.addEventListener('wheel', stop);
    return () => {
      stop();
      el.removeEventListener('pointerdown', stop);
      el.removeEventListener('wheel', stop);
    };
  }, [shown, still]);

  const next = ENCOUNTERS.find((e) => e.at > j.fraction + 1e-9);
  const nameOf = (id: string): string => FOES.find((f) => f.id === id)?.name ?? id;

  return (
    <div className="stack journeypage">
      <PageHeader
        title="Journey"
        subtitle={`${j.region.name} · ${Math.round(j.fraction * 100)}% of the road${j.crowns ? ` · ${j.crowns} crown${j.crowns === 1 ? '' : 's'} won` : ''}`}
        actions={
          <label className="roadlength">Road length
            <select value={settings.app.journeyLength} onChange={(e) => void window.thronebound.settings.update({ app: { journeyLength: Number(e.target.value) } })}>
              {JOURNEY_LENGTHS.map((n) => <option key={n} value={n}>{n} effort</option>)}
            </select>
          </label>
        }
      />
      <EdgeScroller label="the road" className="worldframe" scroller={scroller} wheel="always">
        <div className="world" style={{ width: WORLD }}>
          {REGIONS.map((r, i) => (
            <div key={r.id} className="region" data-region={r.id} style={{ left: i * REGION_W, width: REGION_W }}>
              <Region id={r.id} />
              <span className="region-name">{r.name}</span>
            </div>
          ))}
          <div className="road"><span style={{ width: xOf(shown) }} /></div>
          <div className="startstone" style={{ left: xOf(0) - 40 }}>Start</div>
          <div className="thronespot" style={{ left: xOf(1) - 20 }}><Throne lit={j.fraction >= 1} /></div>
          {j.checkpoints.slice(-24).map((c) => (
            <span key={c.taskId} className="flag" style={{ left: xOf(c.at) }} title={`Checkpoint: ${c.title}`}>
              <svg width="18" height="34" viewBox="0 0 18 34" aria-label={`Checkpoint: ${c.title}`}><path d="M3 33V2" stroke="#b9a27a" strokeWidth="2" /><path d="M4 3h13l-4 5 4 5H4Z" fill="#c23b47" /></svg>
            </span>
          ))}
          {ENCOUNTERS.map((e) => {
            const cleared = j.fraction >= e.at;
            if (cleared && e.foe !== 'chest') return null;
            return (
              <span key={e.at} className={`encounter${cleared ? ' is-opened' : ''}${e.foe === 'hollow-king' ? ' is-boss' : ''}`} style={{ left: xOf(e.at) + 40 }} data-foe={e.foe}>
                <Foe id={cleared ? 'chest-open' : e.foe} size={e.foe === 'hollow-king' ? 150 : e.foe === 'iron-brute' ? 110 : 78} />
              </span>
            );
          })}
          <div className="walker" style={{ left: xOf(shown) - 60 }} data-fraction={shown.toFixed(3)}>
            {custom ? <AssetSprite asset={custom.asset} src={custom.src} box={130} animate={!still} /> : <CharacterFigure skin={skin} pose={pose} size={160} />}
          </div>
        </div>
      </EdgeScroller>
      <p className="muted">
        {next ? `Ahead: ${nameOf(next.foe)} at ${Math.round(next.at * 100)}% — about ${Math.ceil((next.at - j.fraction) * j.length)} effort away.` : j.fraction >= 1 ? 'You stand before the throne. The next completed task opens a new road.' : 'Only the throne remains.'}
        {' '}Completing a task walks you its effort weight. Encounters are cleared by reaching them.
      </p>
    </div>
  );
}
