import { DEFAULT_THEME_ID, resolveTheme, themeCssVars, type ThemeDefinition } from '../../core/themes';

/** Apply a theme to the whole document. Only the main window calls this; the desktop countdown keeps its own look. */
export function applyTheme(themeId: string, custom: ThemeDefinition[] = []): void {
  const theme = resolveTheme(themeId, custom);
  const root = document.documentElement;
  for (const [name, value] of Object.entries(themeCssVars(theme))) root.style.setProperty(name, value);
  root.dataset.theme = theme.id;
  root.dataset.texture = theme.style.texture;
  root.dataset.edge = theme.style.edge;
  root.dataset.headingCase = theme.style.headingCase;
  root.style.colorScheme = theme.mode;
}

applyTheme(DEFAULT_THEME_ID); // no flash of unstyled content while settings load
