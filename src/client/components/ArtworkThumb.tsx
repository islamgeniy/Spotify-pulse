import { useState } from 'react';

const PALETTES = [
  ['#1db954', '#0d4f28'],
  ['#8b5cf6', '#3b0764'],
  ['#f97316', '#7c2d12'],
  ['#06b6d4', '#164e63'],
  ['#ec4899', '#831843'],
  ['#eab308', '#713f12'],
  ['#3b82f6', '#1e3a8a'],
];

function hashStr(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

export function ArtworkThumb({
  url,
  title,
  subtitle,
  size = 44,
  rounded = 10,
  className,
}: {
  url: string | null | undefined;
  title: string;
  subtitle?: string;
  size?: number;
  rounded?: number;
  className?: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  if (url && failedUrl !== url) {
    return (
      <img
        src={url}
        alt={title}
        width={size}
        height={size}
        loading="lazy"
        className={className}
        onError={() => setFailedUrl(url)}
        style={{
          width: size,
          height: size,
          borderRadius: rounded,
          objectFit: 'cover',
          flexShrink: 0,
        }}
      />
    );
  }

  const [c1, c2] = PALETTES[hashStr(`${title}-${subtitle || ''}`) % PALETTES.length];
  const initials =
    title
      .replace(/[^a-zA-Z0-9 ]/g, '')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('') || '♪';

  return (
    <div
      className={className}
      style={{
        width: size,
        height: size,
        borderRadius: rounded,
        background: `linear-gradient(135deg, ${c1}, ${c2})`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontWeight: 700,
        fontSize: Math.max(11, Math.round(size * 0.34)),
        color: '#fff',
        flexShrink: 0,
        letterSpacing: '-0.02em',
        boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.12)',
      }}
      aria-hidden="true"
    >
      {initials}
    </div>
  );
}
