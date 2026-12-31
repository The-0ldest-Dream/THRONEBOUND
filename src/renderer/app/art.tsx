/** Built-in artwork, drawn as vectors so it is small, sharp and always available. */

export const ENVIRONMENTS = [
  { id: 'sunrise-temple', name: 'Sunrise temple', glow: '#f2b35d' },
  { id: 'ancient-library', name: 'Ancient library', glow: '#c9964a' },
  { id: 'training-grounds', name: 'Training grounds', glow: '#d9535d' },
  { id: 'quiet-sanctuary', name: 'Quiet sanctuary', glow: '#8fb4e8' },
] as const;

export const glowOf = (id: string): string => ENVIRONMENTS.find((e) => e.id === id)?.glow ?? '#d9535d';

export function Scene({ id }: { id: string }): React.ReactElement {
  const cols = [40, 110, 690, 760];
  return (
    <svg className="scene" viewBox="0 0 800 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      {id === 'ancient-library' ? (
        <>
          <rect width="800" height="360" fill="#17100c" />
          {[20, 640].map((x) => (
            <g key={x}>
              <rect x={x} y="20" width="140" height="280" fill="#2a1b12" />
              {[0, 1, 2, 3].map((s) => Array.from({ length: 11 }, (_, i) => <rect key={`${s}-${i}`} x={x + 8 + i * 12} y={36 + s * 68 + (i % 3) * 4} width="9" height={50 - (i % 3) * 4} fill={['#6b2a2a', '#7a5a2a', '#2f4a3a', '#3a3455'][(i + s) % 4]} />))}
              {[0, 1, 2, 3].map((s) => <rect key={s} x={x} y={86 + s * 68} width="140" height="6" fill="#4a3020" />)}
            </g>
          ))}
          <path d="M300 300V130a100 100 0 0 1 200 0v170Z" fill="#241a22" stroke="#6b5030" strokeWidth="5" />
          <circle cx="400" cy="120" r="34" fill="#f0c878" opacity="0.35" />
          {[240, 560].map((x) => <g key={x}><rect x={x - 3} y="240" width="6" height="60" fill="#5a4028" /><circle cx={x} cy="232" r="9" fill="#ffd27a" /><circle cx={x} cy="232" r="28" fill="#ffb347" opacity="0.18" /></g>)}
        </>
      ) : id === 'training-grounds' ? (
        <>
          <rect width="800" height="360" fill="#1d1418" />
          <circle cx="620" cy="80" r="38" fill="#a9444c" opacity="0.55" />
          <path d="M0 220 130 130l90 70 120-110 130 120 120-80 210 100V360H0Z" fill="#2a1d22" />
          {Array.from({ length: 20 }, (_, i) => <path key={i} d={`M${i * 42} 300V232l14-18 14 18v68Z`} fill="#3a2a22" />)}
          <rect y="262" width="800" height="10" fill="#4b362a" />
          {[140, 660].map((x) => <g key={x}><rect x={x - 5} y="170" width="10" height="135" fill="#5b4030" /><rect x={x - 32} y="190" width="64" height="9" fill="#5b4030" /><circle cx={x} cy="162" r="17" fill="#b39566" /><circle cx={x} cy="162" r="7" fill="#8a2a30" /></g>)}
        </>
      ) : id === 'quiet-sanctuary' ? (
        <>
          <rect width="800" height="360" fill="#0d1526" />
          {Array.from({ length: 34 }, (_, i) => <circle key={i} cx={(i * 137) % 800} cy={(i * 61) % 170} r={i % 5 === 0 ? 1.8 : 1} fill="#dce8ff" opacity="0.8" />)}
          <circle cx="160" cy="80" r="30" fill="#dbe6fb" />
          <circle cx="173" cy="72" r="28" fill="#0d1526" />
          <path d="M0 250Q200 170 420 240T800 220V360H0Z" fill="#16233c" />
          <ellipse cx="400" cy="318" rx="270" ry="30" fill="#24406a" opacity="0.7" />
          {[250, 550].map((x) => <g key={x}><rect x={x - 12} y="230" width="24" height="70" fill="#26334f" /><path d={`M${x - 20} 230h40l-20-24Z`} fill="#334468" /><circle cx={x} cy="246" r="6" fill="#ffd9a0" /></g>)}
        </>
      ) : (
        <>
          <defs><linearGradient id="dawn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#24182c" /><stop offset="0.65" stopColor="#8a3d3a" /><stop offset="1" stopColor="#e09a52" /></linearGradient></defs>
          <rect width="800" height="360" fill="url(#dawn)" />
          <circle cx="400" cy="250" r="70" fill="#ffd58a" opacity="0.85" />
          <path d="M0 270 180 200l120 60 100-40 130 50 150-75 120 60V360H0Z" fill="#2b1a22" />
          {cols.map((x) => <g key={x} fill="#1c1218"><rect x={x - 13} y="90" width="26" height="220" /><rect x={x - 22} y="80" width="44" height="14" /><rect x={x - 22} y="300" width="44" height="14" /></g>)}
          <rect y="310" width="800" height="50" fill="#1c1218" />
        </>
      )}
      <rect y="300" width="800" height="60" fill="#000" opacity="0.28" />
    </svg>
  );
}

/** The gate a routine is entered through. */
export function Portal({ glow, size = 190 }: { glow: string; size?: number }): React.ReactElement {
  return (
    <svg className="portal" viewBox="0 0 120 150" width={size * 0.8} height={size} aria-hidden="true">
      <ellipse cx="60" cy="88" rx="33" ry="52" fill={glow} opacity="0.22" />
      <g className="portal-swirl" style={{ transformOrigin: '60px 86px' }} fill="none" stroke={glow} strokeLinecap="round">
        {[8, 17, 26].map((r, i) => <path key={r} d={`M${60 - r} 86a${r} ${r * 1.5} 0 0 1 ${r * 2} 0`} strokeWidth={2.4 - i * 0.4} opacity={0.9 - i * 0.22} transform={`rotate(${i * 130} 60 86)`} />)}
      </g>
      <path d="M14 142V66a46 52 0 0 1 92 0v76H92V68a32 40 0 0 0-64 0v74Z" fill="#3a353c" stroke="#8b7a68" strokeWidth="2" />
      <path d="M60 10l8 10-8 9-8-9Z" fill={glow} />
      <path d="M6 142h108v7H6Z" fill="#2a262c" />
    </svg>
  );
}

export const FOES = [
  { id: 'shade', name: 'Restless Shade', category: 'enemy' },
  { id: 'gravewing', name: 'Gravewing', category: 'enemy' },
  { id: 'hollow-king', name: 'The Hollow King', category: 'boss' },
  { id: 'thornwall', name: 'Thornwall', category: 'obstacle' },
  { id: 'sealed-gate', name: 'Sealed Gate', category: 'obstacle' },
  { id: 'barrier', name: 'Wooden Barrier', category: 'obstacle' },
  { id: 'chest', name: 'Treasure Chest', category: 'obstacle' },
  { id: 'iron-brute', name: 'Iron Brute', category: 'enemy' },
] as const;

export function Foe({ id, size = 130 }: { id: string; size?: number }): React.ReactElement | null {
  const name = id === 'chest-open' ? 'Opened chest' : FOES.find((f) => f.id === id)?.name;
  if (!name) return null;
  return (
    <svg className="foe" viewBox="0 0 100 100" width={size} height={size} role="img" aria-label={name}>
      {id === 'shade' && <><path d="M50 8C28 8 22 30 24 50c1 16-8 28-12 40l16-8 8 12 14-12 14 12 8-12 16 8c-4-12-13-24-12-40 2-20-4-42-26-42Z" fill="#2b2038" stroke="#8d6fb8" strokeWidth="1.5" /><path d="M36 36l10 6-10 3ZM64 36l-10 6 10 3Z" fill="#d6b4ff" /></>}
      {id === 'gravewing' && <><path d="M50 40 8 18l6 26-10 6 20 6-6 14 22-12 10 24 10-24 22 12-6-14 20-6-10-6 6-26Z" fill="#33232a" stroke="#a05a62" strokeWidth="1.5" /><path d="M42 44l6 5-7 1ZM58 44l-6 5 7 1Z" fill="#ff7a70" /></>}
      {id === 'hollow-king' && <><path d="M22 96l8-52h40l8 52Z" fill="#241c20" stroke="#8a6a3a" strokeWidth="1.5" /><circle cx="50" cy="34" r="17" fill="#3a3238" /><path d="M30 22l-4-18 12 10 12-13 12 13 12-10-4 18Z" fill="#7a7078" stroke="#c9ad60" strokeWidth="1.2" /><circle cx="43" cy="34" r="3.4" fill="#ff5f5f" /><circle cx="57" cy="34" r="3.4" fill="#ff5f5f" /><path d="M50 52v36M38 62h24" stroke="#8a2a30" strokeWidth="4" /></>}
      {id === 'thornwall' && <g fill="none" stroke="#5d7a45" strokeWidth="5" strokeLinecap="round"><path d="M8 92C20 40 40 70 46 20M30 94c30-30 10-60 46-76M58 94c-8-40 34-30 34-64M6 60c30 20 60-10 90 14" /><path d="M26 56l-9-6M52 40l9-8M70 66l10 2M40 76l-8 8" stroke="#a9905c" strokeWidth="3" /></g>}
      {id === 'barrier' && <g stroke="#2a1a10" strokeWidth="2"><path d="M14 96 26 30l10-8 8 74Z" fill="#6b4628" /><path d="M58 96l6-76 12 8 10 68Z" fill="#6b4628" /><path d="M4 48l92 16-2 13L2 61Z" fill="#8a5c34" /><path d="M4 78l92-20 2 12-92 22Z" fill="#7a5030" /><path d="M20 54l4 4m52 8l4 4" stroke="#c9c9cf" strokeWidth="4" /></g>}
      {id === 'chest' && <><path d="M14 52q36-30 72 0v12H14Z" fill="#6b4023" stroke="#c9a45c" strokeWidth="3" /><path d="M14 62h72v34H14Z" fill="#54301a" stroke="#c9a45c" strokeWidth="3" /><path d="M30 42v54M70 42v54" stroke="#c9a45c" strokeWidth="4" /><rect x="43" y="56" width="14" height="17" rx="2" fill="#e3c27d" /></>}
      {id === 'chest-open' && <><ellipse cx="50" cy="56" rx="34" ry="24" fill="#ffd27a" opacity="0.35" /><path d="M14 42q36-34 72 0l-6 6q-30-22-60 0Z" fill="#6b4023" stroke="#c9a45c" strokeWidth="3" /><path d="M14 62h72v34H14Z" fill="#54301a" stroke="#c9a45c" strokeWidth="3" /><path d="M20 62q10-10 18-2 8-12 18-1 12-9 22 3Z" fill="#f0cb6a" /></>}
      {id === 'iron-brute' && <><path d="M26 96l-2-20-16-4 2-30 20-8h40l20 8 2 30-16 4-2 20H62l-6-18H44l-6 18Z" fill="#3d3a42" stroke="#8a8590" strokeWidth="2" /><path d="M36 14h28l4 24-18 8-18-8Z" fill="#55515c" stroke="#8a8590" strokeWidth="2" /><path d="M36 14 24 2l4 20M64 14 76 2l-4 20" fill="#a9905c" /><path d="M39 28h9M52 28h9" stroke="#ff7a50" strokeWidth="4" /><path d="M30 52h40M34 64h32" stroke="#22202a" strokeWidth="3" /></>}
      {id === 'sealed-gate' && <><path d="M14 96V40a36 34 0 0 1 72 0v56Z" fill="#3b2d24" stroke="#8b7a68" strokeWidth="3" /><path d="M50 8v88M30 18v78M70 18v78" stroke="#221a15" strokeWidth="2" /><circle cx="50" cy="56" r="11" fill="#77695a" /><path d="M50 50v12M44 56h12" stroke="#d9535d" strokeWidth="3" /></>}
    </svg>
  );
}
