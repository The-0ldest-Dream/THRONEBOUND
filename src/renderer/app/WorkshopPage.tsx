import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppState } from '../../core/api';
import { ASSET_CATEGORIES, type Asset, type AssetCategory } from '../../core/assets';
import { Badge, Banner, Button, Card, Checkbox, EmptyState, Field, Icon, PageHeader, Segmented, Slider, useConfirm } from '../ui';
import { AssetSprite } from './AssetSprite';
import { SKINS } from '../../core/skins';
import { CharacterFigure } from './CharacterFigure';
import { ENVIRONMENTS, FOES, Foe, Portal, Scene } from './art';

const LABEL: Record<AssetCategory, string> = { character: 'Character', enemy: 'Enemy', obstacle: 'Obstacle', environment: 'Environment' };
const ACCEPT = 'image/png,image/jpeg,image/webp,image/gif';

export function WorkshopPage({ state }: { state: AppState }): React.ReactElement {
  const api = window.thronebound.assets;
  const confirm = useConfirm();
  const [assets, setAssets] = useState<Asset[]>([]);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [draft, setDraft] = useState<Asset | null>(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<AssetCategory | 'all'>('all');
  const [error, setError] = useState<string | null>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const replaceInput = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => setAssets(await api.list()), [api]);
  useEffect(() => void refresh(), [refresh]);

  // Pictures are fetched once each, the first time they are listed.
  useEffect(() => {
    for (const a of assets) if (!thumbs[a.id]) void api.data(a.id).then((src) => src && setThumbs((t) => ({ ...t, [a.id]: src })));
  }, [assets, api]); // eslint-disable-line react-hooks/exhaustive-deps

  const select = (a: Asset | null): void => {
    setSelected(a?.id ?? null);
    setDraft(a);
    setError(null);
  };
  const report = (errors: Record<string, string>): void => setError(Object.values(errors)[0] ?? 'That did not work.');

  const importFiles = async (files: FileList | null): Promise<void> => {
    setError(null);
    for (const file of Array.from(files ?? [])) {
      const r = await api.add(file.name.replace(/\.[^.]+$/, ''), category === 'all' ? 'character' : category, new Uint8Array(await file.arrayBuffer()));
      if (!r.ok) report(r.errors);
      else select(r.value);
    }
    await refresh();
  };
  const replace = async (file: File | undefined): Promise<void> => {
    if (!file || !draft) return;
    const r = await api.replace(draft.id, new Uint8Array(await file.arrayBuffer()));
    if (!r.ok) return report(r.errors);
    const src = await api.data(draft.id);
    if (src) setThumbs((t) => ({ ...t, [draft.id]: src }));
    setDraft({ ...draft, width: r.value.width, height: r.value.height, mime: r.value.mime, bytes: r.value.bytes });
    await refresh();
  };
  const save = async (): Promise<Asset | null> => {
    if (!draft) return null;
    const r = await api.update(draft.id, draft);
    if (!r.ok) {
      report(r.errors);
      return null;
    }
    setDraft(r.value);
    await refresh();
    return r.value;
  };
  const assign = async (key: 'characterAssetId' | 'backdropAssetId', id: string | null): Promise<void> => {
    if (id && !(await save())) return;
    await window.thronebound.settings.update({ app: { [key]: id } });
  };

  const shown = assets.filter((a) => (category === 'all' || a.category === category) && a.name.toLowerCase().includes(search.trim().toLowerCase()));
  const saved = assets.find((a) => a.id === selected);
  const dirty = draft !== null && saved !== undefined && JSON.stringify(draft) !== JSON.stringify(saved);
  const slot = draft?.category === 'character' ? 'characterAssetId' : draft?.category === 'environment' ? 'backdropAssetId' : null;
  const assigned = slot !== null && draft !== null && state.settings.app[slot] === draft.id;

  return (
    <div className="stack wide">
      <PageHeader title="Asset Workshop" subtitle="Bring in your own art, frame it, and put it to use. PNG, JPG, WebP or GIF, up to 5 MB." actions={<Button variant="primary" icon="upload" onClick={() => importInput.current?.click()}>Import image</Button>} />
      <input ref={importInput} className="visually-hidden" type="file" accept={ACCEPT} multiple aria-label="Import image file" onChange={(e) => { void importFiles(e.target.files); e.target.value = ''; }} />
      <input ref={replaceInput} className="visually-hidden" type="file" accept={ACCEPT} aria-label="Replacement image file" onChange={(e) => { void replace(e.target.files?.[0]); e.target.value = ''; }} />
      {error && <Banner tone="danger" onDismiss={() => setError(null)}>{error}</Banner>}

      <div className="toolbar-row">
        <label className="searchbox"><Icon name="search" size={16} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search assets" aria-label="Search assets" /></label>
        <Segmented label="Category" value={category} onChange={setCategory} options={[{ value: 'all', label: 'All' }, ...ASSET_CATEGORIES.map((c) => ({ value: c, label: LABEL[c] }))]} />
      </div>

      <details className="builtin">
        <summary>Built-in collection (always available)</summary>
        <ul className="builtin-grid">
          {SKINS.map((s) => <li key={s.id}><CharacterFigure skin={s} size={90} animate={false} /><span>{s.name}</span><small>Character</small></li>)}
          {FOES.map((f) => <li key={f.id}><Foe id={f.id} size={90} /><span>{f.name}</span><small>{f.category[0].toUpperCase() + f.category.slice(1)}</small></li>)}
          {ENVIRONMENTS.map((e) => <li key={e.id}><span className="thumb-scene"><Scene id={e.id} /></span><span>{e.name}</span><small>Environment</small></li>)}
          <li><Portal glow="#d9535d" size={90} /><span>Stone gate</span><small>Portal</small></li>
        </ul>
      </details>

      <div className={`workshop${draft ? ' has-editor' : ''}`}>
        {shown.length === 0 ? (
          <EmptyState icon="palette" title={assets.length ? 'Nothing matches' : 'No art yet'} action={assets.length ? undefined : <Button variant="primary" icon="upload" onClick={() => importInput.current?.click()}>Import your first image</Button>}>
            {assets.length ? 'Try another search or category.' : 'A single picture is enough. Sprite sheets can be animated after importing.'}
          </EmptyState>
        ) : (
          <ul className="assetgrid">
            {shown.map((a) => (
              <li key={a.id}>
                <button type="button" className={`assetcard${a.id === selected ? ' is-selected' : ''}`} aria-pressed={a.id === selected} onClick={() => select(a)}>
                  <span className="assetthumb">{thumbs[a.id] && <img src={thumbs[a.id]} alt="" />}</span>
                  <span className="assetname">{a.name}</span>
                  <small>{LABEL[a.category]} · {a.width}×{a.height}</small>
                  {(state.settings.app.characterAssetId === a.id || state.settings.app.backdropAssetId === a.id) && <Badge tone="accent" icon="check">In use</Badge>}
                </button>
              </li>
            ))}
          </ul>
        )}

        {draft && thumbs[draft.id] && (
          <Card className="asseteditor">
            <div className="stage"><AssetSprite asset={draft} src={thumbs[draft.id]} /><div className="stage-floor" /></div>
            <Field label="Name"><input value={draft.name} maxLength={80} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
            <Field label="Category"><select value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value as AssetCategory })}>{ASSET_CATEGORIES.map((c) => <option key={c} value={c}>{LABEL[c]}</option>)}</select></Field>
            <Slider label="Size" value={Math.round(draft.scale * 100)} min={25} max={250} onChange={(v) => setDraft({ ...draft, scale: v / 100 })} format={(v) => `${v}%`} />
            <div className="grid2">
              <Slider label="Left / right" value={draft.offsetX} min={-150} max={150} onChange={(v) => setDraft({ ...draft, offsetX: v })} />
              <Slider label="Up / down" value={draft.offsetY} min={-150} max={150} onChange={(v) => setDraft({ ...draft, offsetY: v })} />
            </div>
            <Checkbox checked={draft.sheet !== null} onChange={(on) => setDraft({ ...draft, sheet: on ? { rows: 1, cols: 4, frameMs: 120 } : null })} label="This is a sprite sheet" hint="Leave off for a still picture or an animated GIF." />
            {draft.sheet && (
              <div className="grid3">
                {([['Rows', 'rows', 1, 32], ['Columns', 'cols', 1, 32], ['ms per frame', 'frameMs', 30, 2000]] as const).map(([label, key, lo, hi]) => (
                  <Field key={key} label={label}><input type="number" min={lo} max={hi} value={draft.sheet![key]} onChange={(e) => setDraft({ ...draft, sheet: { ...draft.sheet!, [key]: Math.min(hi, Math.max(1, Number(e.target.value) || lo)) } })} /></Field>
                ))}
              </div>
            )}
            <div className="actions start wrap">
              <Button variant="primary" disabled={!dirty} onClick={() => void save()}>Save</Button>
              {slot && (assigned
                ? <Button onClick={() => void assign(slot, null)}>Stop using</Button>
                : <Button icon="check" onClick={() => void assign(slot, draft.id)}>{slot === 'characterAssetId' ? 'Use as my character' : 'Use as character backdrop'}</Button>)}
            </div>
            {!slot && <p className="muted small">{LABEL[draft.category]} art is saved in your library. Choose it as the foe of a routine.</p>}
            <div className="actions start wrap">
              <Button size="sm" variant="ghost" icon="upload" onClick={() => replaceInput.current?.click()}>Replace image</Button>
              <Button size="sm" variant="ghost" icon="plus" onClick={async () => { const r = await api.duplicate(draft.id); if (!r.ok) return report(r.errors); await refresh(); select(r.value); }}>Duplicate</Button>
              <Button size="sm" variant="danger" icon="trash" onClick={async () => {
                if (!(await confirm({ title: `Delete “${draft.name}”?`, message: 'The image is removed from the library for good.', confirmLabel: 'Delete permanently', tone: 'danger' }))) return;
                await api.remove(draft.id);
                select(null);
                await refresh();
              }}>Delete</Button>
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
