import { useId, type CSSProperties } from 'react';
import type { CharacterSkin } from '../../core/skins';

export type Pose = 'idle' | 'walk' | 'run' | 'cheer' | 'victory' | 'death' | 'respawn' | 'arrive' | 'depart';

const at = (x: number, y: number): CSSProperties => ({ transformOrigin: `${x}px ${y}px` });

/**
 * The hero: a jointed vector figure (hips and knees, shoulder, cape, weapon).
 * Each skin is a palette; each pose is a CSS animation on the joints.
 */
export function CharacterFigure({ skin, pose = 'idle', size = 160, animate = true }: { skin: CharacterSkin; pose?: Pose; size?: number; animate?: boolean }): React.ReactElement {
  const c = skin.palette;
  const uid = useId().replace(/[^a-z0-9]/gi, '');
  const g = (n: string): string => `url(#${n}${uid})`;
  const leg = (side: 'l' | 'r'): React.ReactElement => {
    const x = side === 'l' ? 49 : 71;
    return (
      <g className={`fig-leg fig-leg-${side}`} style={at(x, 103)}>
        <path d={`M${x - 7} 101h14l-2 22h-10Z`} fill={g('steelD')} />
        <g className={`fig-shin fig-shin-${side}`} style={at(x, 122)}>
          <path d={`M${x - 5.5} 121h11l-1 19h-9Z`} fill={g('steel')} />
          <path d={`M${x - 6.5} 137h13l${side === 'l' ? 1 : 4} 9H${x - (side === 'l' ? 10 : 7)}Z`} fill={c.armorShade} />
          <path d={`M${x} 124v13`} stroke={c.trim} strokeWidth="0.9" opacity="0.7" />
          <path d={`M${x - 6} 137h12`} stroke={c.trim} strokeWidth="1.6" />
        </g>
        <path d={`M${x - 6} 119l6-4 6 4-6 6Z`} fill={g('steel')} stroke={c.trim} strokeWidth="0.9" />
      </g>
    );
  };
  return (
    <svg className={`fig fig-${pose}${animate ? '' : ' is-still'}`} viewBox="0 0 120 160" width={size * 0.75} height={size} role="img" aria-label={`${skin.name} character`} data-pose={pose}>
      <defs>
        <linearGradient id={`steel${uid}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" stopOpacity="0.55" /><stop offset="0.3" stopColor={c.armor} /><stop offset="1" stopColor={c.armorShade} /></linearGradient>
        <linearGradient id={`steelD${uid}`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor={c.armor} /><stop offset="1" stopColor={c.armorShade} /></linearGradient>
        <linearGradient id={`cloth${uid}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={c.cape} /><stop offset="1" stopColor={c.capeShade} /></linearGradient>
        <radialGradient id={`glow${uid}`}><stop offset="0" stopColor={c.glow} stopOpacity="0.9" /><stop offset="1" stopColor={c.glow} stopOpacity="0" /></radialGradient>
      </defs>
      <ellipse className="fig-shadow" cx="60" cy="150" rx="30" ry="5" fill="rgba(0,0,0,0.45)" />
      <g className="fig-root" style={at(60, 148)}>
        <g className="fig-body">
          <g className="fig-cape" style={at(60, 62)}>
            <path d="M40 63Q60 55 80 63C88 88 92 112 96 137l-10-6-7 10-10-8-9 9-10-9-10 8-7-10-10 7C28 112 32 88 40 63Z" fill={g('cloth')} />
            <path d="M46 70C43 95 40 115 36 134M60 70v63M74 70c3 25 6 45 10 64" stroke={c.capeShade} strokeWidth="2.4" fill="none" opacity="0.8" />
          </g>
          {leg('l')}
          {leg('r')}
          <path d="M43 97h34l5 17-11-3-4 8-7-7-7 7-4-8-11 3Z" fill={g('cloth')} stroke={c.trim} strokeWidth="0.9" />
          <path d="M40 63Q60 54 80 63l-3 20-4 16H47l-4-16Z" fill={g('steel')} />
          <path d="M60 58v40M46 70q14 9 28 0M47 87q13 6 26 0M49 93q11 4 22 0" stroke={c.armorShade} strokeWidth="1.3" fill="none" />
          <path d="M43 65q17 10 34 0" stroke={c.trim} strokeWidth="1.4" fill="none" />
          <path d="M45 96h30v6H45Z" fill={c.capeShade} stroke={c.trim} strokeWidth="0.9" />
          <path d="M60 94l5 5-5 6-5-6Z" fill={c.trim} />
          <circle className="fig-gem" cx="60" cy="76" r="9" fill={g('glow')} />
          <path d="M60 70l4.5 6-4.5 7-4.5-7Z" fill={c.glow} stroke={c.trim} strokeWidth="1" />
          <g className="fig-arm fig-arm-l" style={at(41, 68)}>
            <path d="M36 68h10l-2 18h-8Z" fill={g('steelD')} />
            <path d="M35 85h10l-1 14h-8Z" fill={g('steel')} />
            <path d="M28 76q10-5 19 0v14q-3 12-10 16-7-5-9-16Z" fill={g('steelD')} stroke={c.trim} strokeWidth="1.6" />
            <path d="M37.5 80l5 8-5 10-5-10Z" fill={c.cape} stroke={c.trim} strokeWidth="0.8" />
          </g>
          <g className="fig-arm fig-arm-r" style={at(79, 68)}>
            <path d="M74 68h10v18h-8Z" fill={g('steelD')} />
            <path d="M76 85h10l-1 13h-8Z" fill={g('steel')} />
            <g className="fig-weapon" style={at(81, 99)}>
              <path d="M78.4 93 77.6 50 81 40l3.4 10-.8 43Z" fill={c.blade} />
              <path d="M81 40l3.4 10-.8 43H81Z" fill="rgba(0,0,0,0.22)" />
              <path d="M81 52v38" stroke={c.glow} strokeWidth="1" opacity="0.75" />
              <path d="M71 91q10 6 20 0l-2 6H73Z" fill={c.trim} />
              <path d="M79 96h4v11h-4Z" fill={c.capeShade} />
              <circle cx="81" cy="108" r="2.6" fill={c.trim} />
            </g>
            <circle cx="81" cy="99" r="5" fill={c.armorShade} stroke={c.trim} strokeWidth="1" />
          </g>
          {[[41, -1], [79, 1]].map(([x, s]) => (
            <g key={x}>
              <path d={`M${x - 11} 70q1-13 11-13t11 13l-5-2-6 6-6-6Z`} fill={g('steel')} stroke={c.trim} strokeWidth="1.3" />
              <path d={`M${x + s * 3} 59l${s * 9}-7-${s * 2} 12Z`} fill={c.armorShade} stroke={c.trim} strokeWidth="0.8" />
            </g>
          ))}
          <g className="fig-head" style={at(60, 58)}>
            <path d="M52 54h16l-2 10H54Z" fill={c.armorShade} />
            <path d="M44 46q0-20 16-21 16 1 16 21l-2 11-9 6h-10l-9-6Z" fill={g('steel')} />
            <path d="M60 25q16 1 16 21l-2 11-9 6h-5Z" fill={c.armorShade} opacity="0.5" />
            <path d="M47 42h26l-3 7-7-1-3 12-3-12-7 1Z" fill={c.visor} />
            <path className="fig-eye" d="M50 44.5l7 1.5-6 2ZM70 44.5l-7 1.5 6 2Z" fill={c.glow} />
            <path d="M45 39q15-8 30 0M60 26v14" stroke={c.trim} strokeWidth="1.5" fill="none" />
            <path d="M45 40 36 24l13 9M75 40l9-16-13 9" fill={c.armorShade} stroke={c.trim} strokeWidth="1" />
            <path className="fig-plume" style={at(60, 26)} d="M60 25q2-17 22-16-8 3-9 8 6-1 10 2-13 0-17 14Z" fill={g('cloth')} />
          </g>
        </g>
      </g>
    </svg>
  );
}
