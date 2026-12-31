import { useEffect, useRef, useState } from 'react';
import type { AppState } from '../../core/api';
import { EDITABLE_COLOURS, MAX_CUSTOM_THEMES, THEMES, parseCustomTheme, resolveTheme, setColour, toHex, validateTheme, type ColourKey, type ThemeDefinition } from '../../core/themes';
import { Banner, Button, Field, SectionTitle, useConfirm } from '../ui';
import { applyTheme } from '../ui/theme';

const newId = (): string => `custom-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;

/** Create, edit, import and export your own themes. The app previews changes live while you edit. */
export function ThemeStudio({ state }: { state: AppState }): React.ReactElement {
  const { themeId, customThemes } = state.settings.app;
  const confirm = useConfirm();
  const [draft, setDraft] = useState<ThemeDefinition | null>(null);
  const [base, setBase] = useState<ThemeDefinition>(THEMES[1]);
  const [msg, setMsg] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const save = (list: ThemeDefinition[], select?: string): void => void window.thronebound.settings.update({ app: { customThemes: list, ...(select ? { themeId: select } : {}) } });

  // Live preview; the saved theme comes back when editing stops or the page is left.
  useEffect(() => {
    if (!draft) return;
    applyTheme(draft.id, [draft]);
    return () => applyTheme(themeId, customThemes);
  }, [draft, themeId, customThemes]);

  const start = (from: ThemeDefinition, copy: boolean): void => {
    if (copy && customThemes.length >= MAX_CUSTOM_THEMES) return setMsg(`You can keep up to ${MAX_CUSTOM_THEMES} custom themes.`);
    const theme = copy ? { ...from, id: newId(), name: `${from.name} copy`.slice(0, 40), description: 'Custom theme' } : from;
    setBase(from);
    setDraft(theme);
  };
  const exportTheme = (t: ThemeDefinition): void => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(t, null, 2)], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `${t.name.replace(/[^\w -]+/g, '').trim() || 'theme'}.thronebound-theme.json` });
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const importTheme = async (f: File | undefined): Promise<void> => {
    if (!f) return;
    let parsed: ThemeDefinition | null = null;
    try {
      parsed = f.size < 100_000 ? parseCustomTheme(JSON.parse(await f.text())) : null;
    } catch {
      parsed = null;
    }
    if (!parsed) return setMsg('That file is not a valid Thronebound theme.');
    if (customThemes.length >= MAX_CUSTOM_THEMES) return setMsg(`You can keep up to ${MAX_CUSTOM_THEMES} custom themes.`);
    save([...customThemes, { ...parsed, id: newId() }]);
    setMsg(`Imported “${parsed.name}”.`);
  };

  const warnings = draft ? validateTheme(draft).filter((p) => /:1, needs/.test(p)) : [];

  return (
    <div className="studio">
      <SectionTitle hint="Start from the theme you are using, then change any colour.">Your themes</SectionTitle>
      {msg && <Banner onDismiss={() => setMsg(null)}>{msg}</Banner>}
      {customThemes.length > 0 && (
        <ul className="list">
          {customThemes.map((t) => (
            <li key={t.id} className="row-item">
              <span className="swatches">{(['bg', 'surface', 'accent', 'text'] as const).map((k) => <i key={k} style={{ background: t.tokens[k] }} />)}</span>
              <strong className="grow">{t.name}</strong>
              <Button size="sm" variant={themeId === t.id ? 'primary' : 'secondary'} onClick={() => save(customThemes, t.id)}>{themeId === t.id ? 'In use' : 'Apply'}</Button>
              <Button size="sm" variant="ghost" onClick={() => start(t, false)}>Edit</Button>
              <Button size="sm" variant="ghost" onClick={() => save([...customThemes, { ...t, id: newId(), name: `${t.name} copy`.slice(0, 40) }])}>Duplicate</Button>
              <Button size="sm" variant="ghost" onClick={() => exportTheme(t)}>Export</Button>
              <Button size="sm" variant="ghost" onClick={async () => {
                if (await confirm({ title: `Delete “${t.name}”?`, message: 'This custom theme is removed.', confirmLabel: 'Delete', tone: 'danger' })) save(customThemes.filter((x) => x.id !== t.id), themeId === t.id ? 'crimson-oath' : undefined);
              }}>Delete</Button>
            </li>
          ))}
        </ul>
      )}
      {!draft && (
        <div className="actions start wrap">
          <Button icon="plus" onClick={() => start(resolveTheme(themeId, customThemes), true)}>Create theme</Button>
          <Button variant="ghost" icon="upload" onClick={() => file.current?.click()}>Import theme…</Button>
          <input ref={file} type="file" accept=".json,application/json" className="visually-hidden" aria-label="Import theme file" onChange={(e) => { void importTheme(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
      )}
      {draft && (
        <div className="studio-editor">
          <Field label="Theme name"><input value={draft.name} maxLength={40} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
          <div className="colourgrid">
            {EDITABLE_COLOURS.map(({ key, label, tokens }) => (
              <ColourRow key={`${draft.id}-${key}`} label={label} value={toHex(draft.tokens[tokens[0]])} onChange={(hex) => setDraft((d) => d && setColour(d, key as ColourKey, hex))}
                changed={tokens.some((t) => draft.tokens[t] !== base.tokens[t])}
                onReset={() => setDraft({ ...draft, tokens: { ...draft.tokens, ...Object.fromEntries(tokens.map((t) => [t, base.tokens[t]])) } })} />
            ))}
          </div>
          {warnings.length > 0 && <Banner tone="info">Some text may be hard to read ({warnings.length} low-contrast pair{warnings.length === 1 ? '' : 's'}). You can still save.</Banner>}
          <div className="actions start wrap">
            <Button variant="primary" disabled={!draft.name.trim()} onClick={() => {
              const rest = customThemes.some((t) => t.id === draft.id) ? customThemes.map((t) => (t.id === draft.id ? draft : t)) : [...customThemes, draft];
              save(rest, draft.id);
              setDraft(null);
            }}>Save and apply</Button>
            <Button variant="ghost" onClick={() => setDraft({ ...base, id: draft.id, name: draft.name })}>Reset all colours</Button>
            <Button variant="ghost" onClick={() => setDraft(null)}>Cancel</Button>
          </div>
        </div>
      )}
    </div>
  );
}

function ColourRow({ label, value, changed, onChange, onReset }: { label: string; value: string; changed: boolean; onChange: (hex: string) => void; onReset: () => void }): React.ReactElement {
  const [text, setText] = useState<string | null>(null);
  return (
    <div className="colourrow">
      <input type="color" value={value} aria-label={`${label} colour`} onChange={(e) => onChange(e.target.value)} />
      <span className="grow">{label}</span>
      <input className="hex" value={text ?? value} aria-label={`${label} hex`} maxLength={7} spellCheck={false}
        onChange={(e) => { setText(e.target.value); const v = e.target.value.startsWith('#') ? e.target.value : `#${e.target.value}`; if (/^#[0-9a-f]{6}$/i.test(v)) onChange(v); }} onBlur={() => setText(null)} />
      <Button size="sm" variant="ghost" disabled={!changed} onClick={onReset}>Reset</Button>
    </div>
  );
}
