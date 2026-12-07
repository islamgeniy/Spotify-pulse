import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Eye,
  Flame,
  HelpCircle,
  Headphones,
  Info,
  LogIn,
  LogOut,
  RefreshCw,
  Upload,
  Users,
  Disc3,
  AlertTriangle,
} from 'lucide-react';
import type {
  AccountStatus,
  EntityRef,
  PeriodGranularity,
  StatsResponse,
  TimelineBucket,
} from '../shared/types';
import { buildDemoStats } from './demoData';
import { ActivityHeatmap } from './components/ActivityHeatmap';
import { ClockBreakdown } from './components/ClockBreakdown';
import { DeepInsightsPanel } from './components/DeepInsightsPanel';
import { EntityDetailModal } from './components/EntityDetailModal';
import { ImportModal } from './components/ImportModal';
import { LandingPage } from './components/LandingPage';
import { PeriodCompareModal } from './components/PeriodCompareModal';
import { PeriodNavigator, stepAnchorDate } from './components/PeriodNavigator';
import { SetupGuideModal } from './components/SetupGuideModal';
import { TimelineChart } from './components/TimelineChart';
import { TopLists } from './components/TopLists';
import { WrappedModal } from './components/WrappedModal';

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

function getTodayLocalYMD(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

function getAnchorTzOffsetMinutes(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  if (y && m && d) {
    return -new Date(y, m - 1, d, 12, 0, 0).getTimezoneOffset();
  }
  return -new Date().getTimezoneOffset();
}

function getLocalTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    return '';
  }
}

function formatSyncAge(ms: number | null | undefined): string {
  if (!ms) return 'Never synced';
  const sec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (sec < 60) return 'Synced just now';
  if (sec < 3600) return `Synced ${Math.floor(sec / 60)}m ago`;
  if (sec < 86400) return `Synced ${Math.floor(sec / 3600)}h ago`;
  return `Synced ${Math.floor(sec / 86400)}d ago`;
}

function isLandingLocation(): boolean {
  if (typeof window === 'undefined') return false;
  const cleanPath = window.location.pathname.replace(/\/+$/, '');
  const params = new URLSearchParams(window.location.search);
  return cleanPath === '/about' || params.get('view') === 'about';
}

function isWrappedLocation(): boolean {
  if (typeof window === 'undefined') return false;
  const cleanPath = window.location.pathname.replace(/\/+$/, '');
  const params = new URLSearchParams(window.location.search);
  return cleanPath === '/wrapped' || params.get('wrapped') === '1';
}

export function App() {
  // Redirect localhost -> 127.0.0.1 on the client before API calls so cookies & OAuth match
  if (typeof window !== 'undefined' && window.location.hostname === 'localhost') {
    const nextUrl = new URL(window.location.href);
    nextUrl.hostname = '127.0.0.1';
    window.location.replace(nextUrl.toString());
  }

  const todayStr = useMemo(() => getTodayLocalYMD(), []);
  const timeZone = useMemo(() => getLocalTimeZone(), []);

  const [period, setPeriod] = useState<PeriodGranularity>('month');
  const [anchorDate, setAnchorDate] = useState<string>(todayStr);

  const [status, setStatus] = useState<AccountStatus | null>(null);
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [showLanding, setShowLanding] = useState<boolean>(() => isLandingLocation());
  const [bannerMsg, setBannerMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [showWrapped, setShowWrapped] = useState<boolean>(() => isWrappedLocation());
  const [showCompare, setShowCompare] = useState(false);
  const [selectedEntity, setSelectedEntity] = useState<EntityRef | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [showSetup, setShowSetup] = useState(false);

  const statsAbortRef = useRef<AbortController | null>(null);

  // Check OAuth query feedback once on mount & sync /about browser navigation
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const authErr = params.get('auth_error');
    const connected = params.get('connected');
    if (authErr) {
      setShowLanding(false);
      setBannerMsg({ type: 'err', text: `Spotify login error: ${authErr}` });
      window.history.replaceState({}, '', '/');
    } else if (connected === '1') {
      setShowLanding(false);
      setBannerMsg({
        type: 'ok',
        text: 'Spotify connected! Your 24/7 poller is active and your last 50 plays were synced.',
      });
      window.history.replaceState({}, '', '/');
    }

    const onPopState = () => {
      setShowLanding(isLandingLocation());
      setShowWrapped(isWrappedLocation());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const openLandingPage = useCallback(() => {
    setShowLanding(true);
    if (window.location.pathname !== '/about') {
      window.history.pushState({}, '', '/about');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const closeLandingToDashboard = useCallback(() => {
    setShowLanding(false);
    if (window.location.pathname === '/about' || window.location.search.includes('view=about')) {
      window.history.pushState({}, '', '/');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const launchDemoFromLanding = useCallback(() => {
    setDemoMode(true);
    setShowLanding(false);
    if (window.location.pathname === '/about' || window.location.search.includes('view=about')) {
      window.history.pushState({}, '', '/');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const openWrappedModal = useCallback(() => {
    setShowWrapped(true);
    if (window.location.pathname.replace(/\/+$/, '') !== '/wrapped') {
      window.history.pushState({}, '', '/wrapped');
    }
  }, []);

  const closeWrappedModal = useCallback(() => {
    setShowWrapped(false);
    if (
      window.location.pathname.replace(/\/+$/, '') === '/wrapped' ||
      window.location.search.includes('wrapped=1')
    ) {
      window.history.pushState({}, '', '/');
    }
  }, []);

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/status');
      if (res.ok) {
        const data = (await res.json()) as AccountStatus;
        setStatus(data);
        return data;
      }
    } catch {
      // Ignore transient network hiccup
    }
    return null;
  }, []);

  const loadStats = useCallback(
    async (p: PeriodGranularity, anchor: string, isDemo: boolean) => {
      statsAbortRef.current?.abort();

      if (isDemo) {
        statsAbortRef.current = null;
        setStats(buildDemoStats(p, anchor));
        setLoading(false);
        return;
      }

      const controller = new AbortController();
      statsAbortRef.current = controller;
      setLoading(true);

      try {
        const tzOffset = getAnchorTzOffsetMinutes(anchor);
        const qs = new URLSearchParams({
          period: p,
          anchor,
          tzOffset: String(tzOffset),
        });
        if (timeZone) {
          qs.set('tz', timeZone);
        }

        const res = await fetch(`/api/stats?${qs.toString()}`, {
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        if (res.ok) {
          const data = (await res.json()) as StatsResponse;
          if (!controller.signal.aborted) {
            setStats(data);
          }
        } else if (res.status === 401) {
          setStats(null);
        } else {
          const errData = (await res.json().catch(() => ({}))) as { error?: string };
          setBannerMsg({
            type: 'err',
            text: errData.error || `Failed to load analytics (HTTP ${res.status}).`,
          });
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        if (!controller.signal.aborted) {
          setBannerMsg({
            type: 'err',
            text: err instanceof Error ? err.message : 'Unable to reach analytics server.',
          });
        }
      } finally {
        if (statsAbortRef.current === controller) {
          setLoading(false);
        }
      }
    },
    [timeZone]
  );

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (showLanding && !demoMode) return;
    void loadStats(period, anchorDate, demoMode);
    return () => {
      statsAbortRef.current?.abort();
    };
  }, [period, anchorDate, demoMode, showLanding, loadStats]);

  const handleSyncNow = async () => {
    setSyncing(true);
    setBannerMsg(null);
    try {
      const res = await fetch('/api/sync', { method: 'POST' });
      const data = (await res.json()) as { added?: number; fetched?: number; error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Sync failed');
      }
      setBannerMsg({
        type: 'ok',
        text: `Synced ${data.fetched ?? 0} recent tracks from Spotify (${data.added ?? 0} new added).`,
      });
      await Promise.all([loadStatus(), loadStats(period, anchorDate, false)]);
    } catch (err) {
      setBannerMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to sync with Spotify',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    await loadStatus();
    setStats(null);
  };

  const handleDisconnect = async () => {
    const res = await fetch('/api/auth/disconnect', { method: 'POST' });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setBannerMsg({ type: 'err', text: data.error || 'Failed to disconnect Spotify account.' });
      return;
    }
    setBannerMsg({
      type: 'ok',
      text: 'Spotify account disconnected. Your stored listening history remains intact.',
    });
    const nextStatus = await loadStatus();
    if (!nextStatus?.authenticated) {
      setStats(null);
    }
  };

  const handleDrillDown = (bucket: TimelineBucket) => {
    if ((period === 'year' || period === 'all') && /^\d{4}-\d{2}$/.test(bucket.key)) {
      setPeriod('month');
      setAnchorDate(`${bucket.key}-01`);
    } else if ((period === 'month' || period === 'week') && /^\d{4}-\d{2}-\d{2}$/.test(bucket.key)) {
      setPeriod('day');
      setAnchorDate(bucket.key);
    }
  };

  const handleSelectHeatmapDate = (ymd: string) => {
    setPeriod('day');
    setAnchorDate(ymd);
  };

  const fallbackYear = Number(anchorDate.slice(0, 4)) || new Date().getFullYear();
  const hasRealPlays = (status?.totalStoredPlays ?? 0) > 0;
  const needsOwnerSignIn = Boolean(status?.connected && !status.authenticated && !demoMode);
  const isShowingLanding = showLanding || needsOwnerSignIn;

  if (isShowingLanding) {
    return (
      <div className="app-shell landing-shell">
        {bannerMsg && (
          <div className={`toast-banner ${bannerMsg.type}`} style={{ marginBottom: 16 }}>
            {bannerMsg.type === 'ok' ? <CheckCircle2 size={17} /> : <AlertTriangle size={17} />}
            <span>{bannerMsg.text}</span>
            <button type="button" onClick={() => setBannerMsg(null)} aria-label="Dismiss">
              ×
            </button>
          </div>
        )}
        <LandingPage
          isAuthenticatedOwner={Boolean(status?.authenticated)}
          isConnectedInstance={Boolean(status?.connected)}
          isConfigured={Boolean(status?.configured)}
          ownerName={status?.user?.displayName}
          onLaunchDemo={launchDemoFromLanding}
          onReturnToDashboard={closeLandingToDashboard}
          onOpenLocalSetup={() => setShowSetup(true)}
        />
        {showSetup && (
          <SetupGuideModal
            configured={Boolean(status?.configured)}
            connected={Boolean(status?.connected)}
            authenticated={Boolean(status?.authenticated)}
            userDisplayName={status?.user?.displayName}
            onDisconnect={handleDisconnect}
            onClose={() => setShowSetup(false)}
          />
        )}
      </div>
    );
  }

  return (
    <div className="app-shell">
      {/* Top Navigation Header */}
      <header className="topbar">
        <div className="brand-group">
          <div className="brand-logo" aria-hidden="true">
            <Activity size={20} />
          </div>
          <div>
            <div className="brand-title-row">
              <span className="brand-name">Pulse</span>
              <span className="brand-pill">24/7 Wrapped</span>
              {demoMode && <span className="demo-pill">Demo Preview</span>}
            </div>
            <p className="brand-sub">Personal Spotify Listening Analytics</p>
          </div>
        </div>

        <div className="topbar-actions">
          {demoMode ? (
            <button
              type="button"
              className="secondary-btn"
              onClick={() => setDemoMode(false)}
            >
              Exit Demo Mode
            </button>
          ) : (
            !hasRealPlays && (
              <button
                type="button"
                className="ghost-btn"
                onClick={() => setDemoMode(true)}
              >
                <Eye size={15} />
                Preview Demo
              </button>
            )
          )}

          {status?.authenticated && (
            <button
              type="button"
              className="ghost-btn"
              onClick={() => setShowImport(true)}
            >
              <Upload size={15} />
              Import JSON
            </button>
          )}

          <button
            type="button"
            className="ghost-btn"
            onClick={openLandingPage}
            title="About Spotify Pulse & Self-Hosting Guide"
          >
            <Info size={15} />
            About
          </button>

          <button
            type="button"
            className="ghost-btn"
            onClick={() => setShowSetup(true)}
            title="Spotify Setup & Redirect URI Guide"
          >
            <HelpCircle size={15} />
            Setup
          </button>

          {status?.connected && status.authenticated ? (
            <div className="connected-cluster">
              <button
                type="button"
                className="secondary-btn"
                onClick={handleSyncNow}
                disabled={syncing}
                title={formatSyncAge(status.sync?.lastSyncedAtMs)}
              >
                <RefreshCw size={15} className={syncing ? 'spin' : ''} />
                <span>{syncing ? 'Syncing…' : 'Sync Now'}</span>
              </button>

              <div className="user-badge" title={`${status.user?.displayName} (${status.user?.product || 'Spotify'})`}>
                {status.user?.avatarUrl ? (
                  <img src={status.user.avatarUrl} alt="" className="user-avatar" />
                ) : (
                  <span className="user-dot" />
                )}
                <div className="user-meta">
                  <strong>{status.user?.displayName}</strong>
                  <small>{formatSyncAge(status.sync?.lastSyncedAtMs)}</small>
                </div>
                <button
                  type="button"
                  className="icon-btn tiny"
                  onClick={handleLogout}
                  title="Sign out of this browser (background poller stays active)"
                >
                  <LogOut size={14} />
                </button>
              </div>
            </div>
          ) : status?.configured ? (
            <a href="/api/auth/login" className="primary-btn">
              <LogIn size={15} />
              {status.connected ? 'Sign In with Spotify' : 'Connect Spotify'}
            </a>
          ) : (
            <button
              type="button"
              className="primary-btn"
              onClick={() => setShowSetup(true)}
            >
              <LogIn size={15} />
              Connect Spotify
            </button>
          )}
        </div>
      </header>

      {/* Feedback Toast Banner */}
      {bannerMsg && (
        <div className={`toast-banner ${bannerMsg.type}`}>
          {bannerMsg.type === 'ok' ? <CheckCircle2 size={17} /> : <AlertTriangle size={17} />}
          <span>{bannerMsg.text}</span>
          <button type="button" onClick={() => setBannerMsg(null)} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}

      {status?.sync?.lastSyncError && !demoMode && (
        <div className="toast-banner err">
          <AlertTriangle size={17} />
          <span>Last sync error: {status.sync.lastSyncError}</span>
        </div>
      )}

      {/* Onboarding Callout when DB has 0 plays and not in Demo Mode */}
      {!demoMode && status && status.totalStoredPlays === 0 && (
        <section className="onboarding-card">
          <div>
            <span className="hero-badge">Ready to Track 24/7</span>
            <h2>Start capturing every stream, or backfill your past years</h2>
            <p>
              Connect your Spotify Premium account for automatic 20-minute background tracking,
              import your Spotify Privacy JSON files to view past-year Wrapped stats immediately, or
              test-drive the charts with Demo Mode.
            </p>
          </div>
              <div className="onboarding-btns">
                {status.configured ? (
                  <a href="/api/auth/login" className="primary-btn">
                    <LogIn size={16} />
                    Connect Spotify
                  </a>
                ) : (
                  <button
                    type="button"
                    className="primary-btn"
                    onClick={() => setShowSetup(true)}
                  >
                    <HelpCircle size={16} />
                    2-Min Spotify Setup
                  </button>
                )}
                {status.authenticated && (
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => setShowImport(true)}
                  >
                    <Upload size={16} />
                    Import History JSON
                  </button>
                )}
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={() => setDemoMode(true)}
                >
                  <Eye size={16} />
                  Try Demo Mode
                </button>
              </div>
            </section>
          )}

          {/* Period Switcher + Date Navigator + Wrapped Launcher */}
          <PeriodNavigator
            period={period}
            onPeriodChange={(nextPeriod) => setPeriod(nextPeriod)}
            anchorDate={anchorDate}
            todayStr={todayStr}
            rangeLabel={stats?.rangeLabel || anchorDate}
            onStep={(dir) =>
              setAnchorDate((prev) => stepAnchorDate(prev, period, dir, todayStr))
            }
            onJumpToday={() => setAnchorDate(todayStr)}
            onDatePick={(ymd) => setAnchorDate(ymd)}
            onOpenCompare={() => setShowCompare(true)}
            onOpenWrapped={openWrappedModal}
            hasPlays={Boolean(stats && stats.summary.totalMs > 0)}
          />

          {loading && !stats ? (
            <div className="loading-state">Loading listening analytics…</div>
          ) : stats ? (
            <main className="dashboard-body">
              {/* KPI Hero Strip */}
              <section className="kpi-grid">
                <div className="kpi-card highlight">
                  <div className="kpi-top">
                    <span>Listening Time</span>
                    <Headphones size={17} className="accent-icon" />
                  </div>
                  <div className="kpi-main">
                    {stats.summary.totalMinutes >= 120
                      ? `${stats.summary.totalHours.toLocaleString()} hrs`
                      : `${stats.summary.totalMinutes.toLocaleString()} min`}
                  </div>
                  <div className="kpi-foot">
                    <span>{stats.summary.totalMinutes.toLocaleString()} exact minutes</span>
                    {stats.summary.deltaPct !== null && (
                      <span
                        className={`delta-chip ${stats.summary.deltaPct >= 0 ? 'up' : 'down'}`}
                      >
                        {stats.summary.deltaPct >= 0 ? (
                          <ArrowUpRight size={13} />
                        ) : (
                          <ArrowDownRight size={13} />
                        )}
                        {Math.abs(stats.summary.deltaPct)}% vs prev
                      </span>
                    )}
                  </div>
                </div>

                <div className="kpi-card">
                  <div className="kpi-top">
                    <span>Total Streams</span>
                    <Disc3 size={17} className="muted-icon" />
                  </div>
                  <div className="kpi-main">
                    {stats.summary.totalStreams.toLocaleString()}
                  </div>
                  <div className="kpi-foot">
                    <span>
                      {stats.summary.activeDays} active{' '}
                      {stats.summary.activeDays === 1 ? 'day' : 'days'} · ~
                      {stats.summary.avgDailyMinutes}m/active day
                    </span>
                  </div>
                </div>

                <div className="kpi-card">
                  <div className="kpi-top">
                    <span>Discovery Variety</span>
                    <Users size={17} className="muted-icon" />
                  </div>
                  <div className="kpi-main">
                    {stats.summary.uniqueArtists.toLocaleString()}{' '}
                    <small className="kpi-unit">artists</small>
                  </div>
                  <div className="kpi-foot">
                    <span>
                      {stats.summary.uniqueTracks.toLocaleString()} unique songs ·{' '}
                      {stats.summary.uniqueAlbums.toLocaleString()} albums
                    </span>
                  </div>
                </div>

                <div className="kpi-card">
                  <div className="kpi-top">
                    <span>Listening Streak</span>
                    <Flame size={17} className="accent-icon" />
                  </div>
                  <div className="kpi-main">
                    {stats.summary.currentStreakDays}{' '}
                    <small className="kpi-unit">
                      {stats.summary.currentStreakDays === 1 ? 'day' : 'days'}
                    </small>
                  </div>
                  <div className="kpi-foot">
                    <span>
                      Longest streak: {stats.summary.longestStreakDays}d
                      {stats.summary.peakBucketLabel
                        ? ` · Peak: ${stats.summary.peakBucketLabel}`
                        : ''}
                    </span>
                  </div>
                </div>
              </section>

              {/* Main Interactive Bar Timeline */}
              <TimelineChart
                period={period}
                buckets={stats.timeline}
                onDrillDown={handleDrillDown}
              />

              {/* Top Tracks, Top Artists, Recent / Top Albums */}
              <TopLists
                topTracks={stats.topTracks}
                topArtists={stats.topArtists}
                topAlbums={stats.topAlbums}
                recentPlays={stats.recentPlays}
                onSelectEntity={(ref) => setSelectedEntity(ref)}
              />

              {/* Deep Personal Analytics: Discoveries, Gems, Sessions & Loyalty */}
              <DeepInsightsPanel
                period={period}
                insights={stats.insights}
                onSelectEntity={(ref) => setSelectedEntity(ref)}
                onSelectDate={handleSelectHeatmapDate}
              />

              {/* Persona + 24h Rhythm + Weekday Pulse */}
              <ClockBreakdown
                persona={stats.persona}
                hourly={stats.hourly}
                weekdays={stats.weekdays}
              />

              {/* Full-Year Consistency Heatmap */}
              <ActivityHeatmap
                year={stats.heatmapYear || fallbackYear}
                days={stats.heatmap}
                onSelectDate={handleSelectHeatmapDate}
              />
            </main>
          ) : null}

      {/* Modals */}
      {showWrapped && stats && (
        <WrappedModal
          stats={stats}
          period={period}
          loading={loading}
          pausedExternally={Boolean(selectedEntity)}
          userName={demoMode ? 'Demo Student' : status?.user?.displayName}
          onPeriodChange={(nextPeriod) => setPeriod(nextPeriod)}
          onSelectEntity={(ref) => setSelectedEntity(ref)}
          onClose={closeWrappedModal}
        />
      )}

      {showCompare && (
        <PeriodCompareModal
          initialPeriod={period}
          initialAnchorB={anchorDate}
          todayStr={todayStr}
          demoMode={demoMode}
          tzOffsetMinutes={getAnchorTzOffsetMinutes(anchorDate)}
          timeZone={timeZone}
          onSelectEntity={(ref) => setSelectedEntity(ref)}
          onClose={() => setShowCompare(false)}
        />
      )}

      {selectedEntity && (
        <EntityDetailModal
          initialEntity={selectedEntity}
          demoMode={demoMode}
          tzOffsetMinutes={getAnchorTzOffsetMinutes(anchorDate)}
          timeZone={timeZone}
          onJumpToDate={handleSelectHeatmapDate}
          onJumpToMonth={(ym) => {
            setPeriod('month');
            setAnchorDate(`${ym}-01`);
          }}
          onClose={() => setSelectedEntity(null)}
        />
      )}

      {showImport && (
        <ImportModal
          onClose={() => setShowImport(false)}
          onImported={() => {
            setDemoMode(false);
            void loadStatus();
            void loadStats(period, anchorDate, false);
          }}
        />
      )}

      {showSetup && (
        <SetupGuideModal
          configured={Boolean(status?.configured)}
          connected={Boolean(status?.connected)}
          authenticated={Boolean(status?.authenticated)}
          userDisplayName={status?.user?.displayName}
          onDisconnect={handleDisconnect}
          onClose={() => setShowSetup(false)}
        />
      )}
    </div>
  );
}
