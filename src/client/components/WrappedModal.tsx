import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  LayoutGrid,
  Pause,
  Play,
  RotateCcw,
  Share2,
  X,
} from 'lucide-react';
import type { EntityRef, PeriodGranularity, StatsResponse } from '../../shared/types';
import {
  WRAPPED_THEMES,
  buildWrappedShareText,
  buildWrappedStory,
  formatSpacedNumber,
  type PosterAspect,
  type WrappedSlideId,
  type WrappedThemeId,
} from '../../shared/wrapped';
import { canvasToPngBlob, renderWrappedPosterCanvas } from '../wrappedPoster';
import { ArtworkThumb } from './ArtworkThumb';
import { ChromaticBackdrop } from './ChromaticBackdrop';

const STORY_DURATION_MS = 7000;

const PERIOD_PILLS: Array<{ id: PeriodGranularity; label: string }> = [
  { id: 'day', label: 'Day' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'year', label: 'Year' },
  { id: 'all', label: 'All' },
];

const THEME_LIST = Object.values(WRAPPED_THEMES);

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function useCountUp(target: number, active: boolean, durationMs = 850): number {
  const [value, setValue] = useState(target);

  useEffect(() => {
    if (!active || prefersReducedMotion() || target <= 0) {
      setValue(target);
      return;
    }
    let rafId = 0;
    const start = performance.now();
    setValue(0);

    const tick = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(Math.round(target * eased));
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target, active, durationMs]);

  return value;
}

function canNativeShareFiles(): boolean {
  if (
    typeof navigator === 'undefined' ||
    typeof navigator.share !== 'function' ||
    typeof navigator.canShare !== 'function' ||
    typeof File === 'undefined'
  ) {
    return false;
  }
  try {
    const probe = new File([new Uint8Array([1])], 'wrapped.png', { type: 'image/png' });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

function canCopyClipboardImage(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.clipboard?.write) &&
    typeof ClipboardItem !== 'undefined'
  );
}

function formatFirstPlayMoment(ms: number): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toISOString().slice(0, 10);
  }
}

function PulseWaveMark({ size = 34, fill = '#ffffff', cut = '#0b0b0c' }: { size?: number; fill?: string; cut?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" className="wr-wave-mark">
      <circle cx="20" cy="20" r="19" fill={fill} />
      <path
        d="M 10.5 16.2 Q 20 12.2 29.8 16.8"
        fill="none"
        stroke={cut}
        strokeWidth="2.9"
        strokeLinecap="round"
      />
      <path
        d="M 12.2 21.4 Q 20 18.2 28 22"
        fill="none"
        stroke={cut}
        strokeWidth="2.55"
        strokeLinecap="round"
      />
      <path
        d="M 14.1 26.2 Q 20 23.8 26.1 26.7"
        fill="none"
        stroke={cut}
        strokeWidth="2.25"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function WrappedModal({
  stats,
  period,
  loading = false,
  pausedExternally = false,
  userName,
  onPeriodChange,
  onSelectEntity,
  onClose,
}: {
  stats: StatsResponse;
  period?: PeriodGranularity;
  loading?: boolean;
  pausedExternally?: boolean;
  userName?: string;
  onPeriodChange?: (next: PeriodGranularity) => void;
  onSelectEntity?: (ref: EntityRef) => void;
  onClose: () => void;
}) {
  const activePeriod = period ?? stats.period;
  const story = useMemo(() => buildWrappedStory(stats), [stats]);
  const slides = story.slides;
  const totalSlides = slides.length;

  // 'hub' renders the horizontal Wrapped Showcase (Summary Card + 2-row Chromatic Chapter Grid)
  // 'story' renders the full-screen interactive Chromatic Story Player
  const [viewMode, setViewMode] = useState<'hub' | 'story'>('hub');
  const [slideIdx, setSlideIdx] = useState(0);
  const [navDir, setNavDir] = useState<'next' | 'prev'>('next');
  const [autoPlay, setAutoPlay] = useState<boolean>(() => !prefersReducedMotion());
  const [progressPct, setProgressPct] = useState(0);
  const [isHolding, setIsHolding] = useState(false);
  const [viewedIds, setViewedIds] = useState<Set<WrappedSlideId>>(
    () => new Set(story.hubChapters.map((c) => c.id))
  );

  // Poster & Ink Theme state (defaults to 'coral' matching Image 1)
  const [themeId, setThemeId] = useState<WrappedThemeId>('coral');
  const [aspect, setAspect] = useState<PosterAspect>('story');
  const [posterPreviewUrl, setPosterPreviewUrl] = useState<string | null>(null);
  const [renderingPoster, setRenderingPoster] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [copiedImage, setCopiedImage] = useState(false);
  const [exportNote, setExportNote] = useState<string | null>(null);

  const posterCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const hubRailRef = useRef<HTMLDivElement | null>(null);
  const holdStartRef = useRef<number>(0);
  const suppressNextTapRef = useRef<boolean>(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const safeSlideIdx = Math.min(slideIdx, Math.max(0, totalSlides - 1));
  const currentSlide = slides[safeSlideIdx] || slides[0];
  const isShareSlide = currentSlide.id === 'share';

  const supportsFileShare = useMemo(() => canNativeShareFiles(), []);
  const supportsImageCopy = useMemo(() => canCopyClipboardImage(), []);

  // Mark slide viewed whenever active in story mode
  useEffect(() => {
    if (viewMode === 'story' && currentSlide) {
      setViewedIds((prev) => {
        if (prev.has(currentSlide.id)) return prev;
        const next = new Set(prev);
        next.add(currentSlide.id);
        return next;
      });
    }
  }, [viewMode, currentSlide]);

  // Keep hub chapters synced when period changes
  const prevPeriodKeyRef = useRef(`${stats.period}:${stats.rangeLabel}`);
  useEffect(() => {
    const key = `${stats.period}:${stats.rangeLabel}`;
    if (prevPeriodKeyRef.current !== key) {
      prevPeriodKeyRef.current = key;
      setSlideIdx(0);
      setNavDir('next');
      setProgressPct(0);
      setViewedIds(new Set(story.hubChapters.map((c) => c.id)));
    }
  }, [stats.period, stats.rangeLabel, story.hubChapters]);

  const openStoryAt = useCallback(
    (targetIdx: number, startAuto = true) => {
      const clamped = Math.max(0, Math.min(totalSlides - 1, targetIdx));
      setSlideIdx(clamped);
      setNavDir('next');
      setProgressPct(0);
      if (startAuto && !prefersReducedMotion()) {
        setAutoPlay(true);
      }
      setViewMode('story');
    },
    [totalSlides]
  );

  const openChapterById = useCallback(
    (id: WrappedSlideId) => {
      const idx = slides.findIndex((s) => s.id === id);
      openStoryAt(idx >= 0 ? idx : 0, true);
    },
    [slides, openStoryAt]
  );

  const goToSlide = useCallback(
    (nextIdx: number) => {
      const clamped = Math.max(0, Math.min(totalSlides - 1, nextIdx));
      setNavDir(clamped >= safeSlideIdx ? 'next' : 'prev');
      setSlideIdx(clamped);
      setProgressPct(0);
    },
    [safeSlideIdx, totalSlides]
  );

  const stepSlide = useCallback(
    (delta: -1 | 1) => {
      const next = safeSlideIdx + delta;
      if (next < 0) return;
      if (next >= totalSlides) {
        setViewMode('hub');
        return;
      }
      setNavDir(delta > 0 ? 'next' : 'prev');
      setSlideIdx(next);
      setProgressPct(0);
    },
    [safeSlideIdx, totalSlides]
  );

  // Story auto-advance timer
  const isStoryPaused =
    viewMode !== 'story' || !autoPlay || isHolding || isShareSlide || loading || pausedExternally;

  useEffect(() => {
    if (viewMode !== 'story') return;
    if (isShareSlide) {
      setProgressPct(100);
      return;
    }
    if (isStoryPaused) return;

    let rafId = 0;
    let lastTs = performance.now();

    const loop = (now: number) => {
      const dt = Math.min(100, Math.max(0, now - lastTs));
      lastTs = now;
      setProgressPct((prev) => Math.min(100, prev + (dt / STORY_DURATION_MS) * 100));
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [viewMode, isStoryPaused, isShareSlide, safeSlideIdx]);

  useEffect(() => {
    if (viewMode === 'story' && !isShareSlide && !isStoryPaused && progressPct >= 100) {
      if (safeSlideIdx < totalSlides - 1) {
        stepSlide(1);
      } else {
        setViewMode('hub');
      }
    }
  }, [viewMode, progressPct, isShareSlide, isStoryPaused, safeSlideIdx, totalSlides, stepSlide]);

  // Keyboard navigation
  useEffect(() => {
    if (pausedExternally) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (viewMode === 'story') {
          setViewMode('hub');
        } else {
          onClose();
        }
        return;
      }
      if (viewMode === 'story') {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          stepSlide(1);
          return;
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          stepSlide(-1);
          return;
        }
        if (
          e.key === ' ' &&
          !(e.target instanceof HTMLButtonElement) &&
          !(e.target instanceof HTMLAnchorElement) &&
          !(e.target instanceof HTMLInputElement)
        ) {
          e.preventDefault();
          setAutoPlay((p) => !p);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, stepSlide, pausedExternally, viewMode]);

  // Render live editorial poster whenever in Hub mode OR on/near Share slide
  useEffect(() => {
    const shouldRender =
      viewMode === 'hub' ||
      currentSlide.id === 'share' ||
      safeSlideIdx >= Math.max(0, totalSlides - 2);
    if (!shouldRender) return;

    let cancelled = false;
    setRenderingPoster(true);
    posterCanvasRef.current = null;

    renderWrappedPosterCanvas({
      stats,
      userName,
      themeId,
      aspect,
    })
      .then((canvas) => {
        if (cancelled) return;
        posterCanvasRef.current = canvas;
        try {
          setPosterPreviewUrl(canvas.toDataURL('image/png'));
        } catch {
          setPosterPreviewUrl(null);
        }
      })
      .finally(() => {
        if (!cancelled) setRenderingPoster(false);
      });

    return () => {
      cancelled = true;
    };
  }, [viewMode, currentSlide.id, safeSlideIdx, totalSlides, stats, userName, themeId, aspect]);

  const ensurePosterCanvas = async (): Promise<HTMLCanvasElement> => {
    if (posterCanvasRef.current) {
      return posterCanvasRef.current;
    }
    const canvas = await renderWrappedPosterCanvas({
      stats,
      userName,
      themeId,
      aspect,
    });
    posterCanvasRef.current = canvas;
    return canvas;
  };

  const posterSlug = `spotify-pulse-wrapped-${stats.rangeLabel
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')}-${aspect}`;

  const handleDownloadPoster = async () => {
    setExportNote(null);
    const canvas = await ensurePosterCanvas();
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${posterSlug}.png`;
    a.click();
  };

  const handleCopyImage = async () => {
    setExportNote(null);
    try {
      const canvas = await ensurePosterCanvas();
      const blob = await canvasToPngBlob(canvas);
      if (!blob || !navigator.clipboard?.write) {
        throw new Error('Clipboard image copy unavailable');
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setCopiedImage(true);
      setTimeout(() => setCopiedImage(false), 2200);
    } catch {
      setExportNote('Clipboard image copy blocked — use Download PNG.');
    }
  };

  const handleNativeShare = async () => {
    setExportNote(null);
    try {
      const canvas = await ensurePosterCanvas();
      const blob = await canvasToPngBlob(canvas);
      if (!blob) return;
      const file = new File([blob], `${posterSlug}.png`, { type: 'image/png' });
      await navigator.share({
        title: `Spotify Pulse Wrapped (${stats.rangeLabel})`,
        text: buildWrappedShareText(stats, userName),
        files: [file],
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setExportNote('Share sheet unavailable — try Download PNG.');
    }
  };

  const handleCopyText = async () => {
    setExportNote(null);
    await navigator.clipboard.writeText(buildWrappedShareText(stats, userName));
    setCopiedText(true);
    setTimeout(() => setCopiedText(false), 2200);
  };

  // Smooth horizontal wheel translation for desktop mice on the Hub carousel
  const handleHubWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const rail = hubRailRef.current;
    if (!rail) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && rail.scrollWidth > rail.clientWidth) {
      rail.scrollLeft += e.deltaY;
    }
  };

  // Story Player gestures (hold-to-pause, touch swipe, edge tap)
  const handlePointerDown = () => {
    holdStartRef.current = performance.now();
    setIsHolding(true);
  };

  const handlePointerEnd = () => {
    if (isHolding && performance.now() - holdStartRef.current > 260) {
      suppressNextTapRef.current = true;
    }
    setIsHolding(false);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    if (t) touchStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    const t = e.changedTouches[0];
    if (!start || !t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.25) {
      suppressNextTapRef.current = true;
      if (dx < 0) stepSlide(1);
      else stepSlide(-1);
    }
  };

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (suppressNextTapRef.current) {
      suppressNextTapRef.current = false;
      return;
    }
    if (isShareSlide) return;
    const target = e.target as HTMLElement | null;
    if (
      target?.closest(
        'button, a, input, select, textarea, [role="button"], [data-no-story-tap="true"]'
      )
    ) {
      return;
    }
    if (typeof window !== 'undefined' && window.getSelection()?.toString()) return;

    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relX = (e.clientX - rect.left) / rect.width;
    if (relX <= 0.24) stepSlide(-1);
    else if (relX >= 0.76) stepSlide(1);
  };

  const animatedMinutes = useCountUp(
    stats.summary.totalMinutes,
    viewMode === 'story' && currentSlide.id === 'minutes'
  );

  const topArtist = stats.topArtists[0];
  const topTrack = stats.topTracks[0];
  const topAlbum = stats.topAlbums[0];
  const { discoveries, sessions } = stats.insights;

  const sparkBuckets = useMemo(() => {
    const src = stats.timeline;
    return src.length <= 36 ? src : src.slice(-36);
  }, [stats.timeline]);

  const maxSparkMinutes = useMemo(
    () => Math.max(1, ...sparkBuckets.map((b) => b.minutes)),
    [sparkBuckets]
  );

  const maxHourMinutes = useMemo(
    () => Math.max(1, ...stats.hourly.map((h) => h.minutes)),
    [stats.hourly]
  );

  const peakHourNum = useMemo(
    () =>
      stats.hourly.reduce(
        (best, cur) => (cur.minutes > best.minutes ? cur : best),
        stats.hourly[0]
      )?.hour ?? -1,
    [stats.hourly]
  );

  const activePosterTheme = WRAPPED_THEMES[themeId] || WRAPPED_THEMES.coral;
  const slideInk = isShareSlide ? activePosterTheme.ink : currentSlide.inkHex;
  const slideSurface = isShareSlide ? activePosterTheme.surface : currentSlide.surface;

  return (
    <div className="modal-backdrop wr-chromatic-backdrop" onClick={onClose}>
      {/* ====================================================================
          MODE 1: WRAPPED HUB SHOWCASE (Matches Images 1–7)
          ==================================================================== */}
      {viewMode === 'hub' ? (
        <div
          className={`wr-hub-shell ${loading ? 'is-loading' : ''}`}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Top Bar: Circular Back (<) · Center White Emblem · Circular Download/Close */}
          <header className="wr-chrome-bar">
            <button
              type="button"
              className="wr-circle-btn"
              onClick={onClose}
              aria-label="Back to dashboard"
              title="Back to dashboard (Esc)"
            >
              <ChevronLeft size={22} />
            </button>

            <PulseWaveMark size={38} fill="#ffffff" cut="#0b0b0c" />

            <div className="wr-chrome-right">
              <button
                type="button"
                className="wr-circle-btn"
                onClick={handleDownloadPoster}
                aria-label="Download Wrapped Summary PNG"
                title="Download Summary PNG"
              >
                <Download size={18} />
              </button>
            </div>
          </header>

          {/* Section Title + Period & Ink Controls */}
          <div className="wr-hub-title-bar">
            <div>
              <h2 className="wr-hub-heading">Watch your Wrapped again</h2>
              <p className="wr-hub-sub">{story.periodTitle}</p>
            </div>

            <div className="wr-hub-controls">
              {onPeriodChange && (
                <div className="wr-dark-pills" role="tablist" aria-label="Wrapped time range">
                  {PERIOD_PILLS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      role="tab"
                      aria-selected={activePeriod === p.id}
                      className={`wr-dark-pill ${activePeriod === p.id ? 'active' : ''}`}
                      onClick={() => {
                        if (activePeriod !== p.id) onPeriodChange(p.id);
                      }}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              )}

              <div className="wr-ink-dots" role="radiogroup" aria-label="Summary ink palette">
                {THEME_LIST.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="radio"
                    aria-checked={themeId === t.id}
                    className={`wr-ink-dot-btn ${themeId === t.id ? 'active' : ''}`}
                    onClick={() => setThemeId(t.id)}
                    title={`Poster ink: ${t.label}`}
                  >
                    <span style={{ background: t.ink }} />
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Horizontal Showcase Rail: Tall Summary Card (Left) + 2-Row Square Chapter Grid (Right) */}
          <div className="wr-hub-rail" ref={hubRailRef} onWheel={handleHubWheel}>
            {/* Left Column: Framed Summary Poster */}
            <div className="wr-hub-summary-col">
              <div className="wr-summary-frame">
                <button
                  type="button"
                  className="wr-summary-poster-trigger"
                  onClick={() => openChapterById('share')}
                  title="Open Summary Studio to customize & share"
                >
                  {posterPreviewUrl ? (
                    <img
                      src={posterPreviewUrl}
                      alt={`${stats.rangeLabel} Wrapped Summary`}
                      className={`wr-hub-poster-img ${renderingPoster ? 'updating' : ''}`}
                    />
                  ) : (
                    <div className="wr-hub-poster-skeleton">
                      <ChromaticBackdrop motif="summary-waves" />
                    </div>
                  )}
                </button>

                <div className="wr-summary-quick-actions">
                  <button type="button" onClick={handleDownloadPoster} title="Download PNG">
                    <Download size={14} />
                    <span>PNG</span>
                  </button>
                  {supportsImageCopy && (
                    <button type="button" onClick={handleCopyImage} title="Copy image to clipboard">
                      {copiedImage ? <Check size={14} /> : <ImageIcon size={14} />}
                      <span>{copiedImage ? 'Copied' : 'Copy'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openChapterById('share')}
                    title="Customize aspect ratio & ink"
                  >
                    <Share2 size={14} />
                    <span>Studio</span>
                  </button>
                </div>
              </div>
              <span className="wr-hub-col-caption">Your brief summary</span>
            </div>

            {/* Right Column: 2-Row Horizontal Grid of Square Chromatic Story Tiles */}
            <div className="wr-hub-stories-col">
              <div className="wr-stories-2row-grid">
                {story.hubChapters.map((ch) => {
                  const isViewed = viewedIds.has(ch.id);
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      className={`wr-chapter-tile surface-${ch.surface} wr-grain-surface`}
                      style={{ '--tile-ink': ch.inkHex } as React.CSSProperties}
                      onClick={() => openChapterById(ch.id)}
                    >
                      <ChromaticBackdrop motif={ch.motif} />
                      <div className="wr-chapter-tile-inner">
                        <h3 className="wr-chapter-tile-title">{ch.hubTitle}</h3>
                        <span className="wr-chapter-tile-status">
                          {isViewed ? (
                            <>
                              <Check size={14} strokeWidth={2.5} />
                              <span>Story viewed</span>
                            </>
                          ) : (
                            <span>{ch.teaser}</span>
                          )}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
              <span className="wr-hub-col-caption">Your other stories</span>
            </div>
          </div>

          {/* Bottom Floating White Pill CTA ("Watch again") */}
          <div className="wr-hub-footer">
            <button
              type="button"
              className="wr-watch-again-pill"
              onClick={() => openStoryAt(0, true)}
            >
              <RotateCcw size={17} strokeWidth={2.4} />
              <span>Watch again</span>
            </button>
          </div>
        </div>
      ) : (
        /* ====================================================================
           MODE 2: CHROMATIC EDITORIAL FULL-SCREEN STORY PLAYER
           ==================================================================== */
        <div
          className={`wr-story-deck surface-${slideSurface} wr-grain-surface ${
            loading ? 'is-loading' : ''
          }`}
          style={{ '--slide-ink': slideInk } as React.CSSProperties}
          onClick={(e) => e.stopPropagation()}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          <ChromaticBackdrop motif={isShareSlide ? 'summary-waves' : currentSlide.motif} />

          {/* Top Progress Bars + Chrome */}
          <div className="wr-story-top-stack">
            <div
              className="wr-progress-row"
              style={{ gridTemplateColumns: `repeat(${totalSlides}, minmax(0, 1fr))` }}
            >
              {slides.map((s, idx) => {
                const fillPct = idx < safeSlideIdx ? 100 : idx === safeSlideIdx ? progressPct : 0;
                return (
                  <button
                    key={s.id}
                    type="button"
                    className="wr-progress-seg"
                    onClick={() => goToSlide(idx)}
                    title={`${idx + 1}. ${s.hubTitle}`}
                    aria-label={`Chapter ${idx + 1}: ${s.hubTitle}`}
                  >
                    <span className="wr-progress-fill" style={{ width: `${fillPct}%` }} />
                  </button>
                );
              })}
            </div>

            <div className="wr-story-topbar">
              <button
                type="button"
                className="wr-circle-btn sm"
                onClick={() => setViewMode('hub')}
                aria-label="Back to Wrapped overview"
                title="All Wrapped stories"
              >
                <LayoutGrid size={16} />
              </button>

              <div className="wr-story-brand">
                <PulseWaveMark size={26} fill={slideInk} cut="#121214" />
                <span>{stats.rangeLabel.toUpperCase()}</span>
              </div>

              <div className="wr-story-top-actions">
                {!isShareSlide && (
                  <button
                    type="button"
                    className="wr-circle-btn sm"
                    onClick={() => setAutoPlay((p) => !p)}
                    aria-label={autoPlay ? 'Pause auto-play' : 'Resume auto-play'}
                    title={autoPlay ? 'Pause (Space)' : 'Play (Space)'}
                  >
                    {autoPlay && !isHolding ? <Pause size={15} /> : <Play size={15} />}
                  </button>
                )}
                <button
                  type="button"
                  className="wr-circle-btn sm"
                  onClick={onClose}
                  aria-label="Close Wrapped"
                  title="Close Wrapped"
                >
                  <X size={17} />
                </button>
              </div>
            </div>
          </div>

          {/* Story Chapter Body */}
          <div
            className="wr-story-stage"
            onPointerDown={handlePointerDown}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
            onPointerLeave={handlePointerEnd}
            onClick={handleStageClick}
          >
            {/* 1. FIRST TRACK OF THE PERIOD */}
            {currentSlide.id === 'firstTrack' && story.firstTrackPlay && (
              <div key={`first-${stats.rangeLabel}`} className={`wr-editorial-slide dir-${navDir}`}>
                <p className="wr-ed-kicker">{currentSlide.kicker}</p>

                <div className="wr-sharp-art-frame">
                  <ArtworkThumb
                    url={story.firstTrackPlay.albumImageUrl}
                    title={story.firstTrackPlay.trackName}
                    subtitle={story.firstTrackPlay.artistName}
                    size={176}
                    rounded={0}
                    className="wr-sharp-art mono-grade"
                  />
                </div>

                <h2 className="wr-ed-title">{story.firstTrackPlay.trackName}</h2>
                <p className="wr-ed-sub">{story.firstTrackPlay.artistName}</p>

                <div className="wr-ed-meta-grid">
                  <div>
                    <span>First Spun</span>
                    <strong>{formatFirstPlayMoment(story.firstTrackPlay.playedAtMs)}</strong>
                  </div>
                  {story.firstTrackPlay.albumName && (
                    <div>
                      <span>From Album</span>
                      <strong>{story.firstTrackPlay.albumName}</strong>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 2. MINUTES LISTENED */}
            {currentSlide.id === 'minutes' && (
              <div key={`min-${stats.rangeLabel}`} className={`wr-editorial-slide dir-${navDir}`}>
                <p className="wr-ed-kicker">{currentSlide.kicker}</p>
                <h2 className="wr-ed-mega">{formatSpacedNumber(animatedMinutes)}</h2>
                <p className="wr-ed-sub">{story.funEquivalent}</p>

                {stats.summary.deltaPct !== null && (
                  <span className="wr-ed-tag">
                    {stats.summary.deltaPct >= 0 ? (
                      <ArrowUpRight size={14} />
                    ) : (
                      <ArrowDownRight size={14} />
                    )}
                    {Math.abs(stats.summary.deltaPct)}% vs previous period
                  </span>
                )}

                <div className="wr-ed-two-col-stats">
                  <div>
                    <span>Total Hours</span>
                    <strong>{formatSpacedNumber(stats.summary.totalHours)}</strong>
                  </div>
                  <div>
                    <span>Non-Stop Days</span>
                    <strong>{story.fullDaysEquivalent}</strong>
                  </div>
                  <div>
                    <span>Total Streams</span>
                    <strong>{formatSpacedNumber(stats.summary.totalStreams)}</strong>
                  </div>
                  <div>
                    <span>Unique Artists</span>
                    <strong>{formatSpacedNumber(stats.summary.uniqueArtists)}</strong>
                  </div>
                </div>
              </div>
            )}

            {/* 3. LISTENING STATUS */}
            {currentSlide.id === 'status' && (
              <div
                key={`status-${stats.rangeLabel}`}
                className={`wr-editorial-slide dir-${navDir}`}
              >
                <p className="wr-ed-kicker">{currentSlide.kicker}</p>
                <span className="wr-ed-tag">{stats.persona.badge}</span>
                <h2 className="wr-ed-title lg">{stats.persona.title}</h2>
                <p className="wr-ed-sub">{stats.persona.description}</p>

                <div className="wr-ed-two-col-stats">
                  <div>
                    <span>Explorer Profile</span>
                    <strong>{story.explorerBadge}</strong>
                  </div>
                  <div>
                    <span>No-Skip Loyalty</span>
                    <strong>{story.completionRatePct}%</strong>
                  </div>
                  <div>
                    <span>Active Days</span>
                    <strong>{formatSpacedNumber(stats.summary.activeDays)}</strong>
                  </div>
                  <div>
                    <span>Best Streak</span>
                    <strong>{stats.summary.longestStreakDays} days</strong>
                  </div>
                </div>
              </div>
            )}

            {/* 4. PATH TO #1 / PEAK MOMENTUM */}
            {currentSlide.id === 'momentum' && (
              <div
                key={`mom-${stats.rangeLabel}`}
                className={`wr-editorial-slide dir-${navDir}`}
              >
                <p className="wr-ed-kicker">{currentSlide.kicker}</p>
                <h2 className="wr-ed-title lg">
                  {stats.summary.peakBucketLabel || stats.rangeLabel}
                </h2>
                <p className="wr-ed-sub">
                  Your loudest stretch hit{' '}
                  <strong>{formatSpacedNumber(stats.summary.peakBucketMinutes)} minutes</strong>
                  {topArtist
                    ? ` — led by ${topArtist.artistName} (${topArtist.sharePct}% of your streams).`
                    : '.'}
                </p>

                <div className="wr-ed-bars-box" data-no-story-tap="true">
                  <div
                    className="wr-ed-bars"
                    style={{
                      gridTemplateColumns: `repeat(${sparkBuckets.length}, minmax(0, 1fr))`,
                    }}
                  >
                    {sparkBuckets.map((b) => {
                      const isPeak =
                        b.minutes > 0 && b.minutes === stats.summary.peakBucketMinutes;
                      const hPct =
                        b.minutes > 0
                          ? Math.max(12, Math.round((b.minutes / maxSparkMinutes) * 100))
                          : 5;
                      return (
                        <div
                          key={b.key}
                          className="wr-ed-bar-col"
                          title={`${b.sublabel || b.label}: ${b.minutes} min`}
                        >
                          <div
                            className={`wr-ed-bar-fill ${isPeak ? 'peak' : ''}`}
                            style={{ height: `${hPct}%` }}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="wr-ed-two-col-stats compact">
                  <div>
                    <span>Daily Pace</span>
                    <strong>{stats.summary.avgDailyMinutes} min/day</strong>
                  </div>
                  <div>
                    <span>Catalog Depth</span>
                    <strong>{formatSpacedNumber(stats.summary.uniqueTracks)} songs</strong>
                  </div>
                </div>
              </div>
            )}

            {/* 5. TOP SONGS */}
            {currentSlide.id === 'tracks' && topTrack && (
              <div
                key={`tracks-${stats.rangeLabel}`}
                className={`wr-editorial-slide dir-${navDir}`}
              >
                <p className="wr-ed-kicker">{currentSlide.kicker}</p>

                <div className="wr-sharp-art-frame">
                  <ArtworkThumb
                    url={topTrack.albumImageUrl}
                    title={topTrack.trackName}
                    subtitle={topTrack.artistName}
                    size={150}
                    rounded={0}
                    className="wr-sharp-art mono-grade"
                  />
                </div>

                <h2 className="wr-ed-title">{topTrack.trackName}</h2>
                <p className="wr-ed-sub">
                  {topTrack.artistName} · {topTrack.streams} spins ({formatSpacedNumber(topTrack.minutes)} min)
                </p>

                {topTrack.spotifyTrackId && (
                  <a
                    href={`https://open.spotify.com/track/${topTrack.spotifyTrackId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="wr-ed-link-pill"
                  >
                    <ExternalLink size={13} />
                    Open in Spotify
                  </a>
                )}

                <div className="wr-ed-rank-list" data-no-story-tap="true">
                  {stats.topTracks.slice(0, 5).map((t) => (
                    <div
                      key={`${t.trackName}:::${t.artistName}`}
                      className={`wr-ed-rank-row ${onSelectEntity ? 'clickable' : ''}`}
                      onClick={
                        onSelectEntity
                          ? () =>
                              onSelectEntity({
                                kind: 'track',
                                name: t.trackName,
                                artistName: t.artistName,
                              })
                          : undefined
                      }
                    >
                      <span className="wr-ed-num">{t.rank}</span>
                      <div className="wr-ed-row-text">
                        <strong>{t.trackName}</strong>
                        <small>{t.artistName}</small>
                      </div>
                      <span className="wr-ed-metric">{t.streams}x</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 6. FRESH OBSESSIONS */}
            {currentSlide.id === 'discoveries' && (
              <div
                key={`disc-${stats.rangeLabel}`}
                className={`wr-editorial-slide dir-${navDir}`}
              >
                <p className="wr-ed-kicker">{currentSlide.kicker}</p>
                <h2 className="wr-ed-mega">
                  +
                  {formatSpacedNumber(
                    discoveries.newArtistsCount > 0
                      ? discoveries.newArtistsCount
                      : discoveries.newTracksCount
                  )}
                </h2>
                <p className="wr-ed-sub">
                  {discoveries.newArtistsCount > 0
                    ? `brand-new ${discoveries.newArtistsCount === 1 ? 'artist' : 'artists'} & ${discoveries.newTracksCount} first-time songs`
                    : `first-time ${discoveries.newTracksCount === 1 ? 'song' : 'songs'} added to your rotation`}
                </p>

                <div className="wr-ed-rank-list" data-no-story-tap="true">
                  {(discoveries.topNewArtists.length > 0
                    ? discoveries.topNewArtists.slice(0, 5).map((a, idx) => ({
                        key: a.artistName,
                        rank: idx + 1,
                        title: a.artistName,
                        sub: a.firstTrackName ? `Started with ${a.firstTrackName}` : `${a.streams} plays`,
                        metric: `${a.minutes}m`,
                        ref: { kind: 'artist' as const, name: a.artistName },
                      }))
                    : discoveries.topNewTracks.slice(0, 5).map((t, idx) => ({
                        key: `${t.trackName}:::${t.artistName}`,
                        rank: idx + 1,
                        title: t.trackName,
                        sub: t.artistName,
                        metric: `${t.streams}x`,
                        ref: { kind: 'track' as const, name: t.trackName, artistName: t.artistName },
                      }))
                  ).map((item) => (
                    <div
                      key={item.key}
                      className={`wr-ed-rank-row ${onSelectEntity ? 'clickable' : ''}`}
                      onClick={onSelectEntity ? () => onSelectEntity(item.ref) : undefined}
                    >
                      <span className="wr-ed-num">{item.rank}</span>
                      <div className="wr-ed-row-text">
                        <strong>{item.title}</strong>
                        <small>{item.sub}</small>
                      </div>
                      <span className="wr-ed-metric">{item.metric}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 7. TOP ALBUMS */}
            {currentSlide.id === 'albums' && topAlbum && (
              <div
                key={`alb-${stats.rangeLabel}`}
                className={`wr-editorial-slide dir-${navDir}`}
              >
                <p className="wr-ed-kicker">{currentSlide.kicker}</p>

                <div className="wr-sharp-art-frame">
                  <ArtworkThumb
                    url={topAlbum.albumImageUrl}
                    title={topAlbum.albumName}
                    subtitle={topAlbum.artistName}
                    size={150}
                    rounded={0}
                    className="wr-sharp-art mono-grade"
                  />
                </div>

                <h2 className="wr-ed-title">{topAlbum.albumName}</h2>
                <p className="wr-ed-sub">
                  {topAlbum.artistName} · {formatSpacedNumber(topAlbum.minutes)} min ({topAlbum.streams} plays)
                </p>

                <div className="wr-ed-rank-list" data-no-story-tap="true">
                  {stats.topAlbums.slice(0, 5).map((al) => (
                    <div
                      key={`${al.albumName}:::${al.artistName}`}
                      className={`wr-ed-rank-row ${onSelectEntity ? 'clickable' : ''}`}
                      onClick={
                        onSelectEntity
                          ? () =>
                              onSelectEntity({
                                kind: 'album',
                                name: al.albumName,
                                artistName: al.artistName,
                              })
                          : undefined
                      }
                    >
                      <span className="wr-ed-num">{al.rank}</span>
                      <div className="wr-ed-row-text">
                        <strong>{al.albumName}</strong>
                        <small>{al.artistName}</small>
                      </div>
                      <span className="wr-ed-metric">{formatSpacedNumber(al.minutes)}m</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 8. IDEAL LISTENING ZONE (INSIDE ECLIPSE RING) */}
            {currentSlide.id === 'zone' && (
              <div
                key={`zone-${stats.rangeLabel}`}
                className={`wr-editorial-slide dir-${navDir}`}
              >
                <p className="wr-ed-kicker">{currentSlide.kicker}</p>
                <h2 className="wr-ed-title lg">{stats.persona.peakWindow}</h2>
                <p className="wr-ed-sub">
                  {story.dominantDaypart.label} ({story.dominantDaypart.pct}% of listening)
                  {story.peakWeekday ? ` · Loudest on ${story.peakWeekday.fullName}` : ''}
                </p>

                <div className="wr-ed-bars-box" data-no-story-tap="true">
                  <div
                    className="wr-ed-bars"
                    style={{ gridTemplateColumns: 'repeat(24, minmax(0, 1fr))' }}
                  >
                    {stats.hourly.map((h) => {
                      const isPeak = h.hour === peakHourNum && h.minutes > 0;
                      const pct =
                        h.minutes > 0
                          ? Math.max(14, Math.round((h.minutes / maxHourMinutes) * 100))
                          : 7;
                      return (
                        <div
                          key={h.hour}
                          className="wr-ed-bar-col"
                          title={`${h.hour}:00 — ${h.minutes} min`}
                        >
                          <div
                            className={`wr-ed-bar-fill ${isPeak ? 'peak' : ''}`}
                            style={{ height: `${pct}%` }}
                          />
                        </div>
                      );
                    })}
                  </div>
                  <div className="wr-ed-axis">
                    <span>00:00</span>
                    <span>12:00</span>
                    <span>23:00</span>
                  </div>
                </div>

                {sessions.marathons[0] && (
                  <div className="wr-ed-meta-grid">
                    <div>
                      <span>Longest Marathon</span>
                      <strong>
                        {sessions.marathons[0].minutes} min ({sessions.marathons[0].streams} tracks)
                      </strong>
                    </div>
                    <div>
                      <span>Opened With</span>
                      <strong>{sessions.marathons[0].openerTrack}</strong>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 9. FAVORITE ARTIST COLLECTOR CARDS */}
            {currentSlide.id === 'artists' && topArtist && (
              <div
                key={`art-${stats.rangeLabel}`}
                className={`wr-editorial-slide dir-${navDir}`}
              >
                <p className="wr-ed-kicker">{currentSlide.kicker}</p>

                {/* Holographic Collector Card for #1 Artist */}
                <div
                  className={`wr-collector-card ${onSelectEntity ? 'clickable' : ''}`}
                  data-no-story-tap="true"
                  onClick={
                    onSelectEntity
                      ? () => onSelectEntity({ kind: 'artist', name: topArtist.artistName })
                      : undefined
                  }
                >
                  <div className="wr-collector-top">
                    <ArtworkThumb
                      url={topArtist.sampleImageUrl}
                      title={topArtist.artistName}
                      size={112}
                      rounded={0}
                      className="wr-sharp-art mono-grade"
                    />
                    <div className="wr-collector-info">
                      <span className="wr-collector-rank">#1 HEADLINER</span>
                      <h3>{topArtist.artistName}</h3>
                      <p>
                        {formatSpacedNumber(topArtist.minutes)} min · {topArtist.sharePct}% share
                      </p>
                      <small>
                        {topArtist.streams} plays across {topArtist.uniqueTracks} songs
                      </small>
                    </div>
                  </div>
                  <div className="wr-collector-holo-bar">
                    <span>COLLECTOR EDITION</span>
                    <span>{stats.rangeLabel.toUpperCase()}</span>
                  </div>
                </div>

                <div className="wr-ed-rank-list" data-no-story-tap="true">
                  {stats.topArtists.slice(0, 5).map((a) => (
                    <div
                      key={a.artistName}
                      className={`wr-ed-rank-row ${onSelectEntity ? 'clickable' : ''}`}
                      onClick={
                        onSelectEntity
                          ? () => onSelectEntity({ kind: 'artist', name: a.artistName })
                          : undefined
                      }
                    >
                      <span className="wr-ed-num">{a.rank}</span>
                      <div className="wr-ed-row-text">
                        <strong>{a.artistName}</strong>
                        <small>{a.uniqueTracks} songs</small>
                      </div>
                      <span className="wr-ed-metric">{formatSpacedNumber(a.minutes)}m</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 10. SUMMARY POSTER STUDIO */}
            {currentSlide.id === 'share' && (
              <div
                key={`share-${stats.rangeLabel}`}
                className={`wr-editorial-slide summary-studio dir-${navDir}`}
              >
                <div className="wr-studio-bar" data-no-story-tap="true">
                  <div className="wr-ink-dots">
                    {THEME_LIST.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        className={`wr-ink-dot-btn ${themeId === t.id ? 'active' : ''}`}
                        onClick={() => setThemeId(t.id)}
                        title={t.label}
                      >
                        <span style={{ background: t.ink }} />
                      </button>
                    ))}
                  </div>

                  <div className="wr-dark-pills">
                    <button
                      type="button"
                      className={`wr-dark-pill ${aspect === 'story' ? 'active' : ''}`}
                      onClick={() => setAspect('story')}
                    >
                      9:16
                    </button>
                    <button
                      type="button"
                      className={`wr-dark-pill ${aspect === 'card' ? 'active' : ''}`}
                      onClick={() => setAspect('card')}
                    >
                      4:5
                    </button>
                  </div>
                </div>

                <div className="wr-studio-poster-frame" data-no-story-tap="true">
                  {posterPreviewUrl ? (
                    <img
                      src={posterPreviewUrl}
                      alt={`${stats.rangeLabel} Wrapped Summary Poster`}
                      className={`wr-studio-poster-img ${renderingPoster ? 'updating' : ''}`}
                    />
                  ) : (
                    <div className="wr-poster-loading">Rendering poster…</div>
                  )}
                </div>

                {exportNote && <p className="wr-export-msg">{exportNote}</p>}

                <div className="wr-studio-actions" data-no-story-tap="true">
                  <button
                    type="button"
                    className="wr-white-pill-btn"
                    onClick={handleDownloadPoster}
                  >
                    <Download size={15} />
                    <span>Download PNG</span>
                  </button>

                  {supportsImageCopy && (
                    <button type="button" className="wr-dark-action-btn" onClick={handleCopyImage}>
                      {copiedImage ? <Check size={15} /> : <ImageIcon size={15} />}
                      <span>{copiedImage ? 'Copied!' : 'Copy Image'}</span>
                    </button>
                  )}

                  {supportsFileShare && (
                    <button
                      type="button"
                      className="wr-dark-action-btn"
                      onClick={handleNativeShare}
                    >
                      <Share2 size={15} />
                      <span>Share</span>
                    </button>
                  )}

                  <button type="button" className="wr-dark-action-btn" onClick={handleCopyText}>
                    {copiedText ? <Check size={15} /> : <Copy size={15} />}
                    <span>{copiedText ? 'Copied!' : 'Copy Text'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Story Bottom Nav */}
          <div className="wr-story-footer">
            <button
              type="button"
              className="wr-circle-btn sm"
              disabled={safeSlideIdx === 0}
              onClick={() => stepSlide(-1)}
              aria-label="Previous chapter"
            >
              <ChevronLeft size={18} />
            </button>

            <button
              type="button"
              className="wr-hub-return-chip"
              onClick={() => setViewMode('hub')}
              title="View all Wrapped stories"
            >
              {safeSlideIdx + 1} / {totalSlides} · {currentSlide.shortTitle}
            </button>

            <button
              type="button"
              className="wr-circle-btn sm"
              onClick={() => stepSlide(1)}
              aria-label={safeSlideIdx === totalSlides - 1 ? 'Return to hub' : 'Next chapter'}
            >
              <ChevronRight size={18} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
