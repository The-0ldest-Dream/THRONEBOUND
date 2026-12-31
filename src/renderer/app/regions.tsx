/** Backdrops for the six stretches of the road, and the throne at its end. */
const SKY: Record<string, [string, string, string]> = {
  ruins: ['#1b1a26', '#4a3a48', '#2b2630'],
  forest: ['#07120f', '#1d3a2c', '#0e1f18'],
  bridge: ['#0d1a2a', '#3a5a72', '#15283a'],
  battlefield: ['#1e0a0e', '#7a2a2c', '#2a1214'],
  fortress: ['#101014', '#3a3a46', '#1c1c22'],
  throne: ['#140a12', '#4a2030', '#1c0e16'],
};

export function Region({ id }: { id: string }): React.ReactElement {
  const [top, mid, low] = SKY[id];
  return (
    <svg viewBox="0 0 620 340" preserveAspectRatio="xMidYMid slice" width="100%" height="100%" aria-hidden="true">
      <defs><linearGradient id={`sky-${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={top} /><stop offset="0.8" stopColor={mid} /></linearGradient></defs>
      <rect width="620" height="340" fill={`url(#sky-${id})`} />
      <path d="M0 230 90 170l80 46 110-84 100 90 90-62 150 70V340H0Z" fill={low} opacity="0.8" />
      {id === 'ruins' && [60, 210, 430, 540].map((x, i) => <g key={x} fill="#1a161d"><path d={`M${x} 285V${150 + i * 22}l10-12 8 8 8-4v${135 - i * 22 + 8}Z`} /><rect x={x - 6} y="278" width="40" height="10" /></g>)}
      {id === 'forest' && Array.from({ length: 16 }, (_, i) => <g key={i} fill={i % 2 ? '#06100c' : '#0b1a13'}><path d={`M${i * 40 - 10} 290l30-${130 + (i % 3) * 30} 30 ${130 + (i % 3) * 30}Z`} /></g>)}
      {id === 'bridge' && <><rect y="290" width="620" height="50" fill="#1b3a52" />{[20, 175, 330, 485].map((x) => <path key={x} d={`M${x} 340v-60a55 55 0 0 1 110 0v60h25v-78H${x - 20}v78Z`} fill="#26252c" />)}{[0, 155, 310, 465, 600].map((x) => <rect key={x} x={x} y="200" width="14" height="66" fill="#2f2d35" />)}<path d="M0 214h620" stroke="#3b3841" strokeWidth="5" /></>}
      {id === 'battlefield' && <>{[70, 150, 260, 390, 470, 560].map((x, i) => <g key={x} transform={`rotate(${i % 2 ? 14 : -11} ${x} 270)`}><path d={`M${x} 285v-${70 + (i % 3) * 20}`} stroke="#140709" strokeWidth="5" />{i % 2 === 0 ? <path d={`M${x} ${215 - (i % 3) * 20}l40 8-12 12 12 14-40 2Z`} fill="#4a0f15" /> : <path d={`M${x - 14} 240h28`} stroke="#140709" strokeWidth="5" />}</g>)}<circle cx="500" cy="80" r="36" fill="#d4545a" opacity="0.5" /></>}
      {id === 'fortress' && <><path d="M60 290V150h24v-20h22v20h24v-20h22v20h24v140M400 290V110h26V88h24v22h28V88h24v22h26v180" fill="#17171d" />{[100, 140, 440, 490].map((x) => <path key={x} d={`M${x} 210v-22a9 9 0 0 1 18 0v22Z`} fill="#6a4a2a" opacity="0.6" />)}<path d="M176 290v-70h224v70" fill="#1f1f26" /></>}
      {id === 'throne' && <>{[40, 150, 260, 480, 580].map((x) => <rect key={x} x={x} y="50" width="28" height="240" fill="#1a0d14" />)}{[96, 206, 530].map((x) => <path key={x} d={`M${x} 60h34v120l-17-16-17 16Z`} fill="#6a1822" stroke="#c9a45c" strokeWidth="1.5" />)}</>}
      <rect y="282" width="620" height="58" fill="#0b090c" opacity="0.72" />
    </svg>
  );
}

export function Throne({ lit }: { lit: boolean }): React.ReactElement {
  return (
    <svg width="150" height="200" viewBox="0 0 150 200" role="img" aria-label="The throne" className={lit ? 'throne is-lit' : 'throne'}>
      <ellipse cx="75" cy="100" rx="70" ry="90" fill="#ffd27a" opacity={lit ? 0.28 : 0.08} />
      <path d="M30 170V60l12 14 6-42 15 26 12-52 12 52 15-26 6 42 12-14v110Z" fill="#2a1d24" stroke="#c9a45c" strokeWidth="2.5" />
      <path d="M46 150V82l29-20 29 20v68Z" fill="#7a1f2c" />
      <path d="M75 76l8 12-8 13-8-13Z" fill="#ffd27a" />
      <path d="M18 126h24v62H30v-44H18ZM132 126h-24v62h12v-44h12Z" fill="#3a2a30" stroke="#c9a45c" strokeWidth="1.5" />
      <path d="M38 146h74v18H38Z" fill="#8a2a36" stroke="#c9a45c" strokeWidth="1.5" />
      <path d="M8 188h134v10H8Z" fill="#1a1216" />
    </svg>
  );
}
