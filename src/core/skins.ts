/**
 * Character skins are plain data, like themes: a colour palette for one shared
 * figure. Add a skin by adding an object here; the settings validator and the
 * picker read this list, so nothing else needs to change.
 */
export interface SkinPalette {
  armor: string;
  armorShade: string;
  trim: string;
  cape: string;
  capeShade: string;
  glow: string;
  visor: string;
  blade: string;
}

export interface CharacterSkin {
  id: string;
  name: string;
  description: string;
  /** Shown in the companion profile. */
  title: string;
  motto: string;
  palette: SkinPalette;
}

export const DEFAULT_SKIN_ID = 'ember-knight';

export const SKINS: CharacterSkin[] = [
  { id: 'wayfarer', title: 'Road Warden', motto: 'One step, then the next.', name: 'Wayfarer', description: 'Steel and gold, ready for the road.', palette: { armor: '#8f98a8', armorShade: '#5f6878', trim: '#d1ac62', cape: '#7a2430', capeShade: '#561820', glow: '#f2d48a', visor: '#15121a', blade: '#e6e9ef' } },
  { id: 'ember-knight', title: 'Keeper of the Last Ember', motto: 'What is kept burning is not lost.', name: 'Ember Knight', description: 'Blackened plate lit from within.', palette: { armor: '#3b3440', armorShade: '#262029', trim: '#e0603a', cape: '#2a1418', capeShade: '#1a0b0e', glow: '#ff8a55', visor: '#0b0809', blade: '#f0b090' } },
  { id: 'frost-warden', title: 'Sentinel of the North Pass', motto: 'Stay calm. Stay exact.', name: 'Frost Warden', description: 'Pale silver from the northern passes.', palette: { armor: '#b8cde0', armorShade: '#7f98b0', trim: '#e8f4ff', cape: '#2e4a6e', capeShade: '#1f3550', glow: '#9fd8ff', visor: '#14202e', blade: '#eaf6ff' } },
  { id: 'shadow-cloak', title: 'Watcher in the Dusk', motto: 'Quiet work, done well.', name: 'Shadow Cloak', description: 'Dark leathers and a violet edge.', palette: { armor: '#4a4358', armorShade: '#2f2a3a', trim: '#a98be0', cape: '#1d1727', capeShade: '#120e1a', glow: '#c9aaff', visor: '#0c0a12', blade: '#d6c9f0' } },
  { id: 'verdant-ranger', title: 'Warden of the Greenway', motto: 'Grow a little every day.', name: 'Verdant Ranger', description: 'Forest bronze and living green.', palette: { armor: '#7a8c63', armorShade: '#566545', trim: '#c9a85a', cape: '#2f5238', capeShade: '#1f3a28', glow: '#b9e08a', visor: '#141c12', blade: '#e4ead6' } },
  { id: 'royal-guard', title: 'Shield of the Throne', motto: 'Keep your word.', name: 'Royal Guard', description: 'Polished gold with a crimson mantle.', palette: { armor: '#c9a65a', armorShade: '#94763a', trim: '#f3e2b0', cape: '#8a1f2e', capeShade: '#611520', glow: '#ffe7a3', visor: '#1a1410', blade: '#f6f1e4' } },
];

export const isSkinId = (id: unknown): id is string => typeof id === 'string' && SKINS.some((s) => s.id === id);
export const resolveSkin = (id: string): CharacterSkin => SKINS.find((s) => s.id === id) ?? SKINS[0];
