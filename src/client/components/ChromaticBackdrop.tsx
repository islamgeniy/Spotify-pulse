import type { ChromaticMotif } from '../../shared/wrapped';

/**
 * Renders the thin-film chromatic dispersion waves, cellular interference islands,
 * eclipse rings, and holographic foil edges in the 2025/2026 Wrapped editorial style.
 */
export function ChromaticBackdrop({
  motif,
  className = '',
}: {
  motif: ChromaticMotif;
  className?: string;
}) {
  return (
    <div className={`chromatic-backdrop motif-${motif} ${className}`} aria-hidden="true">
      {motif === 'cellular-top' && (
        <svg viewBox="0 0 300 300" preserveAspectRatio="none" className="chromatic-svg">
          <g className="chromatic-blur-md">
            {/* Sweeping top-left organic chromatic lobe */}
            <ellipse cx="95" cy="-4" rx="88" ry="38" fill="#8f291c" opacity="0.7" />
            <ellipse cx="95" cy="-4" rx="76" ry="30" fill="#ea4c32" />
            <ellipse cx="95" cy="-5" rx="63" ry="23" fill="#22e368" />
            <ellipse cx="95" cy="-6" rx="48" ry="16" fill="#25e2ff" />
            <ellipse cx="95" cy="-6" rx="33" ry="10" fill="#4650f7" />
            <ellipse cx="95" cy="-6" rx="18" ry="5" fill="#d9fcff" />

            {/* Cellular island 1 */}
            <ellipse
              cx="198"
              cy="20"
              rx="28"
              ry="22"
              transform="rotate(24 198 20)"
              fill="#ea4c32"
            />
            <ellipse
              cx="198"
              cy="20"
              rx="21"
              ry="16"
              transform="rotate(24 198 20)"
              fill="#22e368"
            />
            <ellipse
              cx="198"
              cy="20"
              rx="14"
              ry="10"
              transform="rotate(24 198 20)"
              fill="#28dfff"
            />
            <ellipse cx="198" cy="20" rx="7" ry="5" transform="rotate(24 198 20)" fill="#e4feff" />

            {/* Cellular island 2 */}
            <ellipse
              cx="256"
              cy="30"
              rx="34"
              ry="26"
              transform="rotate(32 256 30)"
              fill="#ea4c32"
            />
            <ellipse
              cx="256"
              cy="30"
              rx="26"
              ry="19"
              transform="rotate(32 256 30)"
              fill="#22e368"
            />
            <ellipse
              cx="256"
              cy="30"
              rx="18"
              ry="13"
              transform="rotate(32 256 30)"
              fill="#3d4ef6"
            />
            <ellipse cx="256" cy="30" rx="9" ry="6" transform="rotate(32 256 30)" fill="#d8fcff" />

            {/* Subtle warm lower-right ember drift */}
            <path
              d="M 150 310 C 205 255, 255 235, 315 205 L 315 315 Z"
              fill="#6e241b"
              opacity="0.48"
            />
          </g>
        </svg>
      )}

      {motif === 'dual-lobes' && (
        <svg viewBox="0 0 300 300" preserveAspectRatio="none" className="chromatic-svg">
          <g className="chromatic-blur-md">
            {/* Top-left twin violet-coral-lime petals */}
            <ellipse
              cx="24"
              cy="18"
              rx="38"
              ry="64"
              transform="rotate(-26 24 18)"
              fill="#208a3c"
              opacity="0.7"
            />
            <ellipse
              cx="24"
              cy="18"
              rx="30"
              ry="54"
              transform="rotate(-26 24 18)"
              fill="#ef5236"
            />
            <ellipse
              cx="22"
              cy="14"
              rx="21"
              ry="42"
              transform="rotate(-26 22 14)"
              fill="#7265fa"
            />
            <ellipse
              cx="18"
              cy="8"
              rx="10"
              ry="24"
              transform="rotate(-26 18 8)"
              fill="#d8f9ff"
            />

            <ellipse
              cx="88"
              cy="10"
              rx="34"
              ry="58"
              transform="rotate(-24 88 10)"
              fill="#22b84e"
              opacity="0.72"
            />
            <ellipse
              cx="88"
              cy="10"
              rx="26"
              ry="47"
              transform="rotate(-24 88 10)"
              fill="#f05538"
            />
            <ellipse
              cx="86"
              cy="6"
              rx="17"
              ry="35"
              transform="rotate(-24 86 6)"
              fill="#6f63f8"
            />

            {/* Bottom sweeping acid-green & coral horizon */}
            <ellipse cx="185" cy="304" rx="135" ry="44" fill="#1b7a34" opacity="0.85" />
            <ellipse cx="176" cy="306" rx="108" ry="29" fill="#25e066" />
            <ellipse cx="168" cy="308" rx="82" ry="20" fill="#ef5339" />
            <ellipse cx="164" cy="310" rx="56" ry="12" fill="#7c6dfa" />
          </g>
        </svg>
      )}

      {motif === 'indigo-emerald-orb' && (
        <svg viewBox="0 0 300 300" preserveAspectRatio="none" className="chromatic-svg">
          <defs>
            <radialGradient id="wr-indigo-glow" cx="50%" cy="85%" r="80%">
              <stop offset="0%" stopColor="#352b78" />
              <stop offset="58%" stopColor="#1b173c" />
              <stop offset="100%" stopColor="#131220" />
            </radialGradient>
            <linearGradient id="wr-orb-fill" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#19b377" />
              <stop offset="55%" stopColor="#48bd7c" />
              <stop offset="100%" stopColor="#89a87a" />
            </linearGradient>
          </defs>
          <rect width="300" height="300" fill="url(#wr-indigo-glow)" />
          {/* Sharp-rimmed double-lobed emerald heart/orb at bottom center */}
          <g className="chromatic-blur-xs">
            <path
              d="M 52 308 C 46 248, 108 228, 150 250 C 192 228, 254 248, 248 308 Z"
              fill="#ee4d5f"
            />
            <path
              d="M 56 309 C 51 253, 110 234, 150 255 C 190 234, 249 253, 244 309 Z"
              fill="#d8f05e"
            />
          </g>
          <path
            d="M 60 310 C 55 258, 112 240, 150 260 C 188 240, 245 258, 240 310 Z"
            fill="url(#wr-orb-fill)"
          />
        </svg>
      )}

      {motif === 'cascade-ovals' && (
        <svg viewBox="0 0 300 300" preserveAspectRatio="none" className="chromatic-svg">
          <g className="chromatic-blur-md">
            {/* Left ascending rainbow wave */}
            <ellipse
              cx="48"
              cy="14"
              rx="92"
              ry="34"
              transform="rotate(-18 48 14)"
              fill="#ea4a30"
            />
            <ellipse
              cx="46"
              cy="10"
              rx="78"
              ry="25"
              transform="rotate(-18 46 10)"
              fill="#25e366"
            />
            <ellipse
              cx="44"
              cy="6"
              rx="60"
              ry="16"
              transform="rotate(-18 44 6)"
              fill="#27d9ff"
            />

            {/* Cascading right thermal ovals */}
            {[
              { cx: 196, cy: 14, rx: 52, ry: 18 },
              { cx: 222, cy: 40, rx: 44, ry: 16 },
              { cx: 248, cy: 66, rx: 36, ry: 14 },
            ].map((o, idx) => (
              <g key={idx}>
                <ellipse
                  cx={o.cx}
                  cy={o.cy}
                  rx={o.rx}
                  ry={o.ry}
                  transform={`rotate(8 ${o.cx} ${o.cy})`}
                  fill="#ea4a30"
                />
                <ellipse
                  cx={o.cx}
                  cy={o.cy}
                  rx={o.rx * 0.76}
                  ry={o.ry * 0.74}
                  transform={`rotate(8 ${o.cx} ${o.cy})`}
                  fill="#25e366"
                />
                <ellipse
                  cx={o.cx}
                  cy={o.cy}
                  rx={o.rx * 0.48}
                  ry={o.ry * 0.48}
                  transform={`rotate(8 ${o.cx} ${o.cy})`}
                  fill="#29d5ff"
                />
              </g>
            ))}

            {/* Subtle warm lower vignette */}
            <ellipse cx="220" cy="305" rx="140" ry="50" fill="#682219" opacity="0.45" />
          </g>
        </svg>
      )}

      {motif === 'prism-sweep' && (
        <svg viewBox="0 0 300 300" preserveAspectRatio="none" className="chromatic-svg">
          <g className="chromatic-blur-md">
            {/* Large sweeping upper cyan-cobalt-emerald-coral arc */}
            <ellipse cx="118" cy="-16" rx="132" ry="74" fill="#9c2c1d" opacity="0.65" />
            <ellipse cx="118" cy="-18" rx="116" ry="62" fill="#eb4b31" />
            <ellipse cx="118" cy="-20" rx="102" ry="52" fill="#23e466" />
            <ellipse cx="118" cy="-22" rx="86" ry="41" fill="#24dcff" />
            <ellipse cx="118" cy="-24" rx="68" ry="29" fill="#3a4df5" />
            <ellipse cx="118" cy="-24" rx="44" ry="16" fill="#67b7ff" />

            {/* Lower-right diagonal prism streaks */}
            <polygon points="165,305 245,220 278,240 210,310" fill="#ea4b31" opacity="0.85" />
            <polygon points="195,308 264,232 296,252 235,312" fill="#24e368" opacity="0.9" />
            <polygon points="228,310 284,248 310,268 262,315" fill="#28d8ff" opacity="0.9" />
          </g>
        </svg>
      )}

      {motif === 'ribbon-corner' && (
        <svg viewBox="0 0 300 300" preserveAspectRatio="none" className="chromatic-svg">
          <g className="chromatic-blur-md">
            {/* Soft top olive-emerald & coral drift */}
            <ellipse cx="145" cy="-12" rx="128" ry="58" fill="#2d7a31" opacity="0.72" />
            <ellipse cx="155" cy="-18" rx="95" ry="38" fill="#ea5332" opacity="0.85" />
            <ellipse cx="165" cy="-22" rx="64" ry="22" fill="#24e065" />

            {/* Crisp bottom-left rainbow interference arc */}
            <ellipse cx="28" cy="332" rx="148" ry="68" fill="#24b84d" />
            <ellipse cx="24" cy="334" rx="134" ry="56" fill="#f05136" />
            <ellipse cx="20" cy="336" rx="120" ry="45" fill="#25e268" />
            <ellipse cx="18" cy="338" rx="106" ry="35" fill="#2ae4ff" />
            <ellipse cx="16" cy="340" rx="90" ry="25" fill="#4652f8" />
          </g>
        </svg>
      )}

      {motif === 'indigo-halo' && (
        <svg viewBox="0 0 300 300" preserveAspectRatio="none" className="chromatic-svg">
          <defs>
            <radialGradient id="wr-indigo-top" cx="25%" cy="15%" r="85%">
              <stop offset="0%" stopColor="#2e2768" />
              <stop offset="55%" stopColor="#191636" />
              <stop offset="100%" stopColor="#121218" />
            </radialGradient>
          </defs>
          <rect width="300" height="300" fill="url(#wr-indigo-top)" />
          <g className="chromatic-blur-md">
            {/* Luminous cyan-lime-indigo interference halo at bottom */}
            <ellipse
              cx="148"
              cy="302"
              rx="86"
              ry="42"
              transform="rotate(-14 148 302)"
              fill="#5d52f6"
            />
            <ellipse
              cx="145"
              cy="300"
              rx="64"
              ry="29"
              transform="rotate(-14 145 300)"
              fill="#8fe8ff"
            />
            <ellipse
              cx="144"
              cy="299"
              rx="46"
              ry="20"
              transform="rotate(-14 144 299)"
              fill="#82b836"
            />
            <ellipse
              cx="144"
              cy="299"
              rx="25"
              ry="10"
              transform="rotate(-14 144 299)"
              fill="#192a38"
            />
          </g>
        </svg>
      )}

      {motif === 'eclipse-ring' && (
        <svg viewBox="0 0 300 300" preserveAspectRatio="none" className="chromatic-svg">
          <g className="chromatic-blur-sm">
            {/* Full-bleed concentric chromatic eclipse ring */}
            <circle
              cx="154"
              cy="148"
              r="164"
              fill="none"
              stroke="#4d5bf7"
              strokeWidth="18"
              opacity="0.85"
            />
            <circle
              cx="154"
              cy="148"
              r="152"
              fill="none"
              stroke="#9ecbff"
              strokeWidth="9"
              opacity="0.9"
            />
            <circle
              cx="154"
              cy="148"
              r="141"
              fill="none"
              stroke="#ef5034"
              strokeWidth="17"
            />
            <circle
              cx="154"
              cy="148"
              r="126"
              fill="none"
              stroke="#2a7a34"
              strokeWidth="16"
              opacity="0.82"
            />
          </g>
        </svg>
      )}

      {motif === 'holo-foil' && (
        <svg viewBox="0 0 300 300" preserveAspectRatio="none" className="chromatic-svg">
          <defs>
            <radialGradient id="wr-holo-bg" cx="42%" cy="8%" r="85%">
              <stop offset="0%" stopColor="#3c3184" />
              <stop offset="55%" stopColor="#1b173a" />
              <stop offset="100%" stopColor="#13121c" />
            </radialGradient>
            <linearGradient id="wr-foil-grad" x1="0%" y1="0%" x2="100%" y2="18%">
              <stop offset="0%" stopColor="#d8f8ff" />
              <stop offset="28%" stopColor="#9bf2ea" />
              <stop offset="54%" stopColor="#e8f9ff" />
              <stop offset="78%" stopColor="#8be2f7" />
              <stop offset="100%" stopColor="#d7aff8" />
            </linearGradient>
          </defs>
          <rect width="300" height="300" fill="url(#wr-holo-bg)" />
          {/* Sharp holographic collector card top edge peeking from bottom */}
          <g>
            <rect x="24" y="266" width="252" height="40" fill="url(#wr-foil-grad)" />
            <rect x="24" y="271" width="252" height="3" fill="rgba(255,255,255,0.75)" />
            <rect x="24" y="279" width="252" height="4" fill="rgba(168,85,247,0.35)" />
            <rect x="24" y="287" width="252" height="3" fill="rgba(6,182,212,0.45)" />
            <rect x="24" y="294" width="252" height="3" fill="rgba(244,114,182,0.4)" />
          </g>
        </svg>
      )}

      {motif === 'summary-waves' && (
        <svg viewBox="0 0 300 300" preserveAspectRatio="none" className="chromatic-svg">
          <g className="chromatic-blur-md">
            {/* Swirling upper-half concentric chromatic ribbons matching Image 1 */}
            <path
              d="M -20 -20 L 320 -20 L 320 128 C 255 155, 165 118, 92 152 C 42 175, 10 172, -20 165 Z"
              fill="#8f291c"
              opacity="0.82"
            />
            {[
              { dy: 0, color: '#eb4d33' },
              { dy: -11, color: '#24e366' },
              { dy: -21, color: '#27ddff' },
              { dy: -30, color: '#3e4df4' },
              { dy: -40, color: '#17161a' },
              { dy: -56, color: '#eb4d33' },
              { dy: -66, color: '#24e366' },
              { dy: -75, color: '#27ddff' },
              { dy: -84, color: '#3e4df4' },
              { dy: -94, color: '#16161a' },
            ].map((band, i) => (
              <path
                key={i}
                d={`M -30 -30 L 330 -30 L 330 ${122 + band.dy} C 260 ${158 + band.dy}, 178 ${95 + band.dy}, 96 ${146 + band.dy} C 42 ${178 + band.dy}, 6 ${168 + band.dy}, -30 ${158 + band.dy} Z`}
                fill={band.color}
              />
            ))}
          </g>
        </svg>
      )}
    </div>
  );
}
