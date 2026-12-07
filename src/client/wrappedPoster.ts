import type { StatsResponse } from '../shared/types';
import {
  WRAPPED_THEMES,
  formatSpacedNumber,
  type PosterAspect,
  type WrappedThemeId,
  type WrappedThemePalette,
} from '../shared/wrapped';

const imageCache = new Map<string, Promise<HTMLImageElement | null>>();
let cachedGrainTile: HTMLCanvasElement | null = null;

function getInitials(title: string): string {
  return (
    title
      .replace(/[^a-zA-Z0-9 ]/g, '')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('') || '♪'
  );
}

function loadCorsImage(
  url: string | null | undefined,
  timeoutMs = 2400
): Promise<HTMLImageElement | null> {
  if (!url || typeof Image === 'undefined') {
    return Promise.resolve(null);
  }
  const existing = imageCache.get(url);
  if (existing) return existing;

  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    let settled = false;
    const finish = (res: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(res);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);

    img.crossOrigin = 'anonymous';
    img.onload = () => finish(img.naturalWidth > 0 ? img : null);
    img.onerror = () => finish(null);
    img.src = url;
  });

  imageCache.set(url, promise);
  return promise;
}

export function fitCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidthPx: number
): string {
  if (ctx.measureText(text).width <= maxWidthPx) {
    return text;
  }
  const chars = Array.from(text);
  let lo = 0;
  let hi = chars.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const candidate = `${chars.slice(0, mid).join('')}…`;
    if (ctx.measureText(candidate).width <= maxWidthPx) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo > 0 ? `${chars.slice(0, lo).join('')}…` : '…';
}

function getFilmGrainTile(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (cachedGrainTile) return cachedGrainTile;

  const size = 220;
  const tile = document.createElement('canvas');
  tile.width = size;
  tile.height = size;
  const gctx = tile.getContext('2d');
  if (!gctx) return null;

  const imgData = gctx.createImageData(size, size);
  const data = imgData.data;
  // Deterministic PRNG so grain texture is crisp and consistent
  let seed = 918273645;
  for (let i = 0; i < data.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const v = (seed >>> 24) & 0xff;
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 32;
  }
  gctx.putImageData(imgData, 0, 0);
  cachedGrainTile = tile;
  return tile;
}

function drawChromaticHeaderWaves(
  ctx: CanvasRenderingContext2D,
  W: number,
  waveZoneH: number,
  theme: WrappedThemePalette
): void {
  const off = document.createElement('canvas');
  off.width = W;
  off.height = waveZoneH + 140;
  const octx = off.getContext('2d')!;

  octx.fillStyle = theme.bgBase;
  octx.fillRect(0, 0, off.width, off.height);

  // Soft warm ember wash behind the contour waves
  const ember = octx.createRadialGradient(
    W * 0.72,
    waveZoneH * 0.62,
    40,
    W * 0.62,
    waveZoneH * 0.52,
    W * 0.72
  );
  ember.addColorStop(0, 'rgba(158, 48, 34, 0.72)');
  ember.addColorStop(0.6, 'rgba(110, 32, 24, 0.36)');
  ember.addColorStop(1, 'rgba(18, 18, 20, 0)');
  octx.fillStyle = ember;
  octx.fillRect(0, 0, off.width, off.height);

  // Apply chromatic dispersion Gaussian blur on the contour bands
  octx.save();
  try {
    octx.filter = 'blur(22px)';
  } catch {
    // Fallback if filter unsupported
  }

  // Sweeping concentric thin-film interference bands curving diagonally like Image 1
  const bands: Array<{ dy: number; color: string }> = [
    { dy: 44, color: 'rgba(165, 44, 28, 0.85)' },
    { dy: 14, color: theme.waveOuter },
    { dy: -16, color: theme.waveMidA },
    { dy: -44, color: theme.waveMidB },
    { dy: -70, color: theme.waveCore },
    { dy: -98, color: theme.bgBase },
    { dy: -146, color: theme.waveOuter },
    { dy: -176, color: theme.waveMidA },
    { dy: -204, color: theme.waveMidB },
    { dy: -230, color: theme.waveCore },
    { dy: -262, color: theme.bgBase },
    { dy: -312, color: theme.waveOuter },
    { dy: -340, color: theme.waveMidA },
    { dy: -366, color: theme.waveMidB },
    { dy: -392, color: theme.bgBase },
  ];

  for (const b of bands) {
    const base = waveZoneH * 0.88 + b.dy;
    octx.beginPath();
    octx.moveTo(-120, -120);
    octx.lineTo(W + 120, -120);
    octx.lineTo(W + 120, base - 210);
    octx.bezierCurveTo(
      W * 0.86,
      base - 40,
      W * 0.64,
      base - 230,
      W * 0.42,
      base - 35
    );
    octx.bezierCurveTo(
      W * 0.24,
      base + 115,
      W * 0.06,
      base + 82,
      -120,
      base + 48
    );
    octx.closePath();
    octx.fillStyle = b.color;
    octx.fill();
  }

  // Secondary upper-left interference lobe for organic oil-slick depth
  const lobeRings: Array<{ rx: number; ry: number; color: string }> = [
    { rx: 320, ry: 175, color: theme.waveOuter },
    { rx: 274, ry: 144, color: theme.waveMidA },
    { rx: 226, ry: 114, color: theme.waveMidB },
    { rx: 178, ry: 84, color: theme.waveCore },
    { rx: 126, ry: 52, color: theme.bgBase },
  ];
  for (const r of lobeRings) {
    octx.save();
    octx.translate(165, 110);
    octx.rotate(-0.42);
    octx.beginPath();
    octx.ellipse(0, 0, r.rx, r.ry, 0, 0, Math.PI * 2);
    octx.fillStyle = r.color;
    octx.fill();
    octx.restore();
  }

  octx.restore();

  ctx.drawImage(off, 0, 0);

  // Smooth matte transition into the lower editorial typography zone
  const fadeStart = waveZoneH - 90;
  const fade = ctx.createLinearGradient(0, fadeStart, 0, waveZoneH + 120);
  fade.addColorStop(0, 'rgba(18, 18, 19, 0)');
  fade.addColorStop(0.75, theme.bgBase);
  fade.addColorStop(1, theme.bgBase);
  ctx.fillStyle = fade;
  ctx.fillRect(0, fadeStart, W, 220);
}

function drawEditorialSquarePortrait(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  fallbackTitle: string,
  x: number,
  y: number,
  size: number,
  theme: WrappedThemePalette
): void {
  const sq = document.createElement('canvas');
  sq.width = size;
  sq.height = size;
  const sctx = sq.getContext('2d')!;

  let drewPhoto = false;
  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    try {
      const iw = img.naturalWidth;
      const ih = img.naturalHeight;
      const side = Math.min(iw, ih);
      const sx = (iw - side) / 2;
      const sy = (ih - side) / 2;
      sctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);

      // Cool slate-monochrome editorial grade matching Image 1's portrait treatment
      const pixels = sctx.getImageData(0, 0, size, size);
      const d = pixels.data;
      for (let i = 0; i < d.length; i += 4) {
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        // S-curve contrast lift into moody slate-charcoal shadows & soft silver highlights
        const norm = lum / 255;
        const curved = norm < 0.5 ? 2 * norm * norm * 0.88 + 0.08 : 1 - Math.pow(-2 * norm + 2, 2) / 2 * 0.82;
        const c = Math.max(0, Math.min(255, curved * 230));
        d[i] = Math.min(255, Math.round(c * 0.87 + 16));
        d[i + 1] = Math.min(255, Math.round(c * 0.91 + 20));
        d[i + 2] = Math.min(255, Math.round(c * 0.98 + 28));
      }
      sctx.putImageData(pixels, 0, 0);
      drewPhoto = true;
    } catch {
      drewPhoto = false;
    }
  }

  if (!drewPhoto) {
    // Editorial slate-monochrome studio plate when offline or in Demo Mode
    const plateGrad = sctx.createLinearGradient(0, 0, size, size);
    plateGrad.addColorStop(0, '#303642');
    plateGrad.addColorStop(0.55, '#222630');
    plateGrad.addColorStop(1, '#181b22');
    sctx.fillStyle = plateGrad;
    sctx.fillRect(0, 0, size, size);

    // Subtle concentric vinyl/editorial rings
    sctx.strokeStyle = 'rgba(205, 214, 228, 0.1)';
    sctx.lineWidth = 2;
    for (let r = size * 0.18; r < size * 0.48; r += size * 0.075) {
      sctx.beginPath();
      sctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
      sctx.stroke();
    }

    sctx.fillStyle = 'rgba(218, 226, 238, 0.86)';
    sctx.font = `800 ${Math.round(size * 0.3)}px "Plus Jakarta Sans", Inter, system-ui, sans-serif`;
    sctx.textAlign = 'center';
    sctx.textBaseline = 'middle';
    sctx.fillText(getInitials(fallbackTitle), size / 2, size / 2 - size * 0.02);

    sctx.fillStyle = 'rgba(200, 210, 224, 0.52)';
    sctx.font = `700 ${Math.round(size * 0.045)}px Inter, system-ui, sans-serif`;
    sctx.fillText(
      fitCanvasText(sctx, fallbackTitle.toUpperCase(), size * 0.78),
      size / 2,
      size * 0.84
    );
  }

  // Crisp sharp-cornered drop shadow & placement (0px border-radius like Image 1)
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 36;
  ctx.shadowOffsetY = 14;
  ctx.drawImage(sq, x, y);
  ctx.restore();

  // Subtle dark editorial hairline edge
  ctx.strokeStyle =
    theme.surface === 'indigo' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(255, 255, 255, 0.05)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x, y, size, size);
}

function drawPulseWaveEmblem(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  inkColor: string,
  cutoutColor: string
): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = inkColor;
  ctx.fill();

  // Three curved acoustic arcs inside the pastel circle matching theWrapped mark
  ctx.strokeStyle = cutoutColor;
  ctx.lineCap = 'round';

  const arcs = [
    { dy: -radius * 0.24, w: radius * 1.06, bend: radius * 0.22, lw: radius * 0.145 },
    { dy: radius * 0.05, w: radius * 0.88, bend: radius * 0.18, lw: radius * 0.13 },
    { dy: radius * 0.32, w: radius * 0.68, bend: radius * 0.14, lw: radius * 0.115 },
  ];

  for (const a of arcs) {
    const x1 = cx - a.w / 2;
    const x2 = cx + a.w / 2;
    const y1 = cy + a.dy + a.bend * 0.18;
    const y2 = cy + a.dy + a.bend * 0.42;
    ctx.beginPath();
    ctx.lineWidth = a.lw;
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo(cx, cy + a.dy - a.bend, x2, y2);
    ctx.stroke();
  }
  ctx.restore();
}

export interface RenderPosterOptions {
  stats: StatsResponse;
  userName?: string;
  themeId: WrappedThemeId;
  aspect: PosterAspect;
}

export async function renderWrappedPosterCanvas(
  options: RenderPosterOptions
): Promise<HTMLCanvasElement> {
  const { stats, themeId, aspect } = options;
  const theme = WRAPPED_THEMES[themeId] || WRAPPED_THEMES.coral;
  const isStory = aspect === 'story';

  const W = 1080;
  const H = isStory ? 1920 : 1350;

  const topArtist = stats.topArtists[0];
  const topTrack = stats.topTracks[0];
  const heroUrl = topArtist?.sampleImageUrl || topTrack?.albumImageUrl || null;
  const heroImg = await loadCorsImage(heroUrl);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // 1. Matte Obsidian / Deep Indigo Base
  if (theme.surface === 'indigo') {
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, theme.bgSecondary);
    bg.addColorStop(0.55, theme.bgBase);
    bg.addColorStop(1, '#101018');
    ctx.fillStyle = bg;
  } else {
    ctx.fillStyle = theme.bgBase;
  }
  ctx.fillRect(0, 0, W, H);

  // 2. Swirling Chromatic Dispersion Header Field
  const waveZoneH = isStory ? 850 : 575;
  drawChromaticHeaderWaves(ctx, W, waveZoneH, theme);

  // 3. Sharp-Cornered Editorial Square Portrait
  const photoSize = isStory ? 596 : 428;
  const photoX = Math.round((W - photoSize) / 2);
  const photoY = isStory ? 136 : 82;
  drawEditorialSquarePortrait(
    ctx,
    heroImg,
    topArtist?.artistName || topTrack?.trackName || 'Spotify Pulse',
    photoX,
    photoY,
    photoSize,
    theme
  );

  // 4. Two-Column Editorial Top Lists (Top Artists & Top Songs)
  const leftX = 86;
  const rightX = 562;
  const colW = 432;

  const listsLabelY = isStory ? 964 : 644;
  const rowStartY = isStory ? 1026 : 696;
  const rowLineH = isStory ? 55 : 44;
  const rowFontPx = isStory ? 39 : 32;
  const labelFontPx = isStory ? 27 : 23;

  ctx.fillStyle = theme.ink;
  ctx.font = `600 ${labelFontPx}px "Plus Jakarta Sans", Inter, system-ui, sans-serif`;
  ctx.fillText('Top Artists', leftX, listsLabelY);
  ctx.fillText('Top Songs', rightX, listsLabelY);

  ctx.font = `700 ${rowFontPx}px "Plus Jakarta Sans", Inter, system-ui, sans-serif`;
  stats.topArtists.slice(0, 5).forEach((a, idx) => {
    const y = rowStartY + idx * rowLineH;
    ctx.fillText(fitCanvasText(ctx, `${idx + 1} ${a.artistName}`, colW), leftX, y);
  });

  stats.topTracks.slice(0, 5).forEach((t, idx) => {
    const y = rowStartY + idx * rowLineH;
    ctx.fillText(fitCanvasText(ctx, `${idx + 1} ${t.trackName}`, colW), rightX, y);
  });

  // 5. Lower Two-Column Hero Metrics (Minutes Listened & Listening Aura)
  const metricLabelY = isStory ? 1408 : 980;
  const metricValY = isStory ? 1506 : 1062;
  const metricFontPx = isStory ? 84 : 66;

  ctx.fillStyle = theme.ink;
  ctx.font = `600 ${labelFontPx}px "Plus Jakarta Sans", Inter, system-ui, sans-serif`;
  ctx.fillText('Minutes Listened', leftX, metricLabelY);
  ctx.fillText('Listening Aura', rightX, metricLabelY);

  ctx.font = `800 ${metricFontPx}px "Plus Jakarta Sans", Inter, system-ui, sans-serif`;
  ctx.fillText(
    fitCanvasText(ctx, formatSpacedNumber(stats.summary.totalMinutes), colW),
    leftX,
    metricValY
  );
  ctx.fillText(
    fitCanvasText(ctx, stats.persona.badge, colW),
    rightX,
    metricValY
  );

  // 6. Bottom Signature Row: Tinted Emblem Circle + Uppercase Brand/Range Stamp
  const footCenterY = isStory ? 1764 : 1236;
  const emblemR = isStory ? 40 : 34;
  drawPulseWaveEmblem(
    ctx,
    leftX + emblemR,
    footCenterY,
    emblemR,
    theme.ink,
    theme.bgBase
  );

  ctx.fillStyle = theme.ink;
  ctx.font = `700 ${isStory ? 31 : 27}px "Plus Jakarta Sans", Inter, system-ui, sans-serif`;
  const stamp = `PULSE · ${stats.rangeLabel.toUpperCase()}`;
  const fittedStamp = fitCanvasText(ctx, stamp, W - (leftX + emblemR * 2 + 120));
  const stampW = ctx.measureText(fittedStamp).width;
  ctx.fillText(fittedStamp, W - leftX - stampW, footCenterY + 11);

  // 7. Full-Bleed Analog Film Grain Overlay
  const grain = getFilmGrainTile();
  if (grain) {
    const pattern = ctx.createPattern(grain, 'repeat');
    if (pattern) {
      ctx.save();
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, W, H);

      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.22;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  }

  return canvas;
}

export async function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), 'image/png');
    } catch {
      resolve(null);
    }
  });
}
