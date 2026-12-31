import { useState } from 'react';
import type { AppState } from '../../core/api';
import { SKINS, resolveSkin } from '../../core/skins';
import { journeyState } from '../../core/journey';
import { Button, Card, Icon, Segmented } from '../ui';
import { CharacterFigure, type Pose } from './CharacterFigure';
import { fmtDateTime } from './taskLabels';
import { AssetSprite, useAsset } from './AssetSprite';

/** The right-hand panel of Home: the hero, its skin, where it stands, and how far the journey has come. */
export function CharacterPanel({ state }: { state: AppState }): React.ReactElement {
  const skin = resolveSkin(state.settings.app.characterSkinId);
  const [pose, setPose] = useState<Pose>('idle');
  const [picking, setPicking] = useState(false);
  const j = journeyState(state.tasks, state.settings.app.journeyLength);
  const pct = Math.round(j.fraction * 100);
  const hour = new Date().getHours();
  const mood = hour < 6 ? 'Keeping the night watch' : hour < 12 ? 'Ready for the morning' : hour < 18 ? 'On duty at your side' : 'Resting by the fire';
  const ch = state.character;
  const game = state.settings.app.gameMode;
  const reduce = !game || state.settings.app.reducedMotion === 'on';
  const custom = useAsset(state.settings.app.characterAssetId);
  const backdrop = useAsset(state.settings.app.backdropAssetId);
  // Choosing a drawn skin switches back from imported art.
  const choose = (id: string): void => void window.thronebound.settings.update({ app: { characterSkinId: id, characterAssetId: null } });

  return (
    <Card className="charpanel" as="section" aria-label="Your character">
      <header className="charhead">
        <div>
          <span className="tag">Your character</span>
          <h3>{custom ? custom.asset.name : skin.name}</h3>
        </div>
        <Button size="sm" icon="palette" aria-expanded={picking} onClick={() => setPicking((v) => !v)}>{picking ? 'Done' : 'Customize'}</Button>
      </header>

      <div className="stage" style={{ ['--skin-glow' as string]: skin.palette.glow, ...(game && backdrop ? { backgroundImage: `url(${backdrop.src})`, backgroundSize: 'cover', backgroundPosition: 'center' } : {}) }}>
        <div className="stage-aura" />
        {custom ? <AssetSprite asset={custom.asset} src={custom.src} animate={!reduce} /> : <CharacterFigure skin={skin} pose={game ? pose : 'idle'} size={230} animate={!reduce} />}
        <div className="stage-floor" />
      </div>

      {game && !custom && <Segmented<Pose> label="Pose preview" value={pose} onChange={setPose} options={[{ value: 'idle', label: 'Idle' }, { value: 'walk', label: 'Walking' }, { value: 'cheer', label: 'Cheering' }]} />}

      {picking && (
        <div className="skinpicker" role="radiogroup" aria-label="Character skin">
          {SKINS.map((k) => (
            <button key={k.id} type="button" role="radio" aria-checked={k.id === skin.id} className={`skincard${k.id === skin.id ? ' is-selected' : ''}`} onClick={() => choose(k.id)} title={k.description}>
              <CharacterFigure skin={k} size={72} animate={false} />
              <span>{k.name}</span>
            </button>
          ))}
          <p className="muted small skinhint">{skin.description} Skins are cosmetic. Your choice is saved.</p>
        </div>
      )}

      {!game && (
        <div className="companion">
          <span className="label">Companion</span>
          <strong>{skin.title}</strong>
          <blockquote>“{skin.motto}”</blockquote>
          <p className="companion-status"><span className="status-dot" />{mood}</p>
        </div>
      )}
      {game && <>
      <div className="journey">
        <div className="journey-head">
          <span className="label">Journey</span>
          <strong className="digits">{pct}%</strong>
        </div>
        <div className="journey-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Journey progress">
          <span style={{ width: `${pct}%` }} />
        </div>
        <p className="muted small">{j.region.name} · {j.walked} of {j.length} effort to the throne.</p>
      </div>

      <dl className="charfacts">
        <div>
          <dt><Icon name="flag" size={13} /> Current checkpoint</dt>
          <dd>{ch.location ? <>{ch.location.title}<small>{fmtDateTime(ch.location.createdAt)}</small></> : 'Start of the journey'}</dd>
        </div>
        <div><dt>Checkpoints</dt><dd className="digits">{ch.checkpointCount}</dd></div>
        <div><dt><Icon name="skull" size={13} /> Falls</dt><dd className="digits">{ch.deathsTotal}</dd></div>
      </dl>
      </>}
    </Card>
  );
}
