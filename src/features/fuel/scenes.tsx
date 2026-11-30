/** Original illustrated "poster" backgrounds (drawn in code, no external images). Deterministic — same art every time. */
export const SCENE_COUNT = 6

function rng(seed: number) { let s = seed * 9301 + 49297; return () => { s = (s * 9301 + 49297) % 233280; return s / 233280 } }
function stars(seed: number, n: number, maxY: number) {
  const r = rng(seed)
  return Array.from({ length: n }, (_, i) => <circle key={i} cx={r() * 400} cy={r() * maxY} r={0.5 + r() * 1.3} fill="#fff" opacity={0.35 + r() * 0.65} />)
}

const SCENES: Array<(id: string) => React.ReactNode> = [
  // 0 — Sunrise over mountains
  (id) => (<>
    <defs>
      <linearGradient id={`${id}a`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1d3557" /><stop offset=".55" stopColor="#b5546b" /><stop offset="1" stopColor="#f6c026" /></linearGradient>
      <radialGradient id={`${id}b`}><stop offset="0" stopColor="#fff3c4" stopOpacity=".95" /><stop offset="1" stopColor="#f6c026" stopOpacity="0" /></radialGradient>
    </defs>
    <rect width="400" height="225" fill={`url(#${id}a)`} />
    <circle cx="270" cy="150" r="70" fill={`url(#${id}b)`} /><circle cx="270" cy="150" r="22" fill="#fff3c4" />
    <path d="M0 170 L60 115 L105 150 L170 90 L240 165 L300 120 L360 160 L400 135 V225 H0Z" fill="#26466f" opacity=".85" />
    <path d="M0 195 L70 150 L130 185 L210 135 L290 190 L350 165 L400 185 V225 H0Z" fill="#142845" />
    <path d="M0 215 L90 190 L180 210 L270 195 L400 212 V225 H0Z" fill="#0b1a2e" />
  </>),
  // 1 — Rocket launch
  (id) => (<>
    <defs><linearGradient id={`${id}a`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0b1a2e" /><stop offset="1" stopColor="#26466f" /></linearGradient></defs>
    <rect width="400" height="225" fill={`url(#${id}a)`} />{stars(11, 70, 170)}
    <g transform="translate(222 38) rotate(18)">
      <path d="M0 0 C16 22 18 60 14 92 H-14 C-18 60 -16 22 0 0Z" fill="#f3f1ea" /><path d="M0 0 C8 10 12 20 13 30 H-13 C-12 20 -8 10 0 0Z" fill="#f6c026" />
      <circle cx="0" cy="48" r="8" fill="#1d3557" /><circle cx="0" cy="48" r="5" fill="#8fb4e3" />
      <path d="M-14 70 L-30 100 L-14 92Z M14 70 L30 100 L14 92Z" fill="#f6c026" />
      <path d="M-9 92 H9 L0 150 Z" fill="#f6a526" /><path d="M-5 92 H5 L0 125 Z" fill="#fff3c4" />
    </g>
    <ellipse cx="150" cy="212" rx="120" ry="22" fill="#f3f1ea" opacity=".16" /><ellipse cx="290" cy="216" rx="130" ry="20" fill="#f3f1ea" opacity=".12" />
  </>),
  // 2 — City at night
  (id) => {
    const r = rng(5)
    const bldgs = Array.from({ length: 13 }, (_, i) => ({ x: i * 32 - 4, w: 28 + r() * 8, h: 60 + r() * 90 }))
    return (<>
      <defs><linearGradient id={`${id}a`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0b1a2e" /><stop offset="1" stopColor="#3b4a7a" /></linearGradient></defs>
      <rect width="400" height="225" fill={`url(#${id}a)`} />{stars(2, 40, 110)}
      <circle cx="320" cy="50" r="20" fill="#fff3c4" /><circle cx="328" cy="46" r="18" fill="#0b1a2e" opacity=".0" />
      {bldgs.map((b, i) => (<g key={i}><rect x={b.x} y={225 - b.h} width={b.w} height={b.h} fill={i % 2 ? '#142845' : '#1d3557'} />
        {Array.from({ length: Math.floor(b.h / 14) }, (_, j) => Array.from({ length: 3 }, (_, k) => (r() > 0.55 ? <rect key={`${j}${k}`} x={b.x + 4 + k * 8} y={225 - b.h + 6 + j * 14} width="4" height="6" fill="#f6c026" opacity=".9" /> : null)))}</g>))}
    </>)
  },
  // 3 — Climb to the summit
  (id) => (<>
    <defs><linearGradient id={`${id}a`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#1d3557" /><stop offset=".6" stopColor="#3a7ca5" /><stop offset="1" stopColor="#f6c026" /></linearGradient></defs>
    <rect width="400" height="225" fill={`url(#${id}a)`} />
    <circle cx="90" cy="60" r="26" fill="#fff3c4" opacity=".9" />
    <path d="M0 225 V190 H60 V165 H120 V140 H180 V115 H240 V90 H300 V65 H360 V225Z" fill="#142845" />
    <path d="M0 225 V200 H60 V175 H120 V150 H180 V125 H240 V100 H300 V75 H360 V65 H400 V225Z" fill="#0b1a2e" opacity=".55" />
    <line x1="372" y1="65" x2="372" y2="22" stroke="#f3f1ea" strokeWidth="2" /><path d="M372 22 L398 31 L372 40Z" fill="#f6c026" />
    <circle cx="150" cy="130" r="5" fill="#f3f1ea" /><path d="M150 135 V148 M145 140 L155 140" stroke="#f3f1ea" strokeWidth="2" />
  </>),
  // 4 — Golden waves
  (id) => (<>
    <defs><linearGradient id={`${id}a`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1d3557" /><stop offset=".7" stopColor="#e07a5f" /><stop offset="1" stopColor="#f6c026" /></linearGradient></defs>
    <rect width="400" height="225" fill={`url(#${id}a)`} /><circle cx="200" cy="120" r="34" fill="#fff3c4" />
    {[0, 1, 2, 3].map((i) => (
      <path key={i} d={`M0 ${130 + i * 26} Q50 ${112 + i * 26} 100 ${130 + i * 26} T200 ${130 + i * 26} T300 ${130 + i * 26} T400 ${130 + i * 26} V225 H0Z`} fill={['#26466f', '#1d3557', '#142845', '#0b1a2e'][i]} opacity={0.9} />
    ))}
  </>),
  // 5 — Galaxy
  (id) => (<>
    <defs>
      <radialGradient id={`${id}a`} cx=".7" cy=".35" r="1"><stop offset="0" stopColor="#5b3f8c" /><stop offset=".5" stopColor="#1d3557" /><stop offset="1" stopColor="#0b1a2e" /></radialGradient>
      <linearGradient id={`${id}b`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f6c026" /><stop offset="1" stopColor="#e07a5f" /></linearGradient>
    </defs>
    <rect width="400" height="225" fill={`url(#${id}a)`} />{stars(21, 110, 225)}
    <circle cx="290" cy="82" r="30" fill={`url(#${id}b)`} /><ellipse cx="290" cy="82" rx="58" ry="11" fill="none" stroke="#f3f1ea" strokeOpacity=".7" strokeWidth="3" transform="rotate(-18 290 82)" />
    <path d="M0 225 Q120 160 400 190 V225Z" fill="#0b1a2e" opacity=".7" />
  </>),
]

export function Scene({ variant, className = '' }: { variant: number; className?: string }) {
  const v = ((variant % SCENE_COUNT) + SCENE_COUNT) % SCENE_COUNT
  return (
    <svg viewBox="0 0 400 225" preserveAspectRatio="xMidYMid slice" className={className} aria-hidden="true" focusable="false">
      {SCENES[v]!(`sc${v}`)}
    </svg>
  )
}
