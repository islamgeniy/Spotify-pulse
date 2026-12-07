import { useState } from 'react';
import {
  Activity,
  ArrowRight,
  BarChart3,
  Check,
  Clock,
  Cloud,
  Copy,
  Database,
  Eye,
  FileJson,
  GitCompareArrows,
  KeyRound,
  Lock,
  LogIn,
  Share2,
  Shield,
  Sparkles,
  Terminal,
  UserCheck,
} from 'lucide-react';

function CopyCommandBlock({ label, code }: { label?: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="lp-code-block">
      <div className="lp-code-top">
        <span>{label || 'Terminal'}</span>
        <button type="button" className="lp-copy-btn" onClick={handleCopy}>
          {copied ? <Check size={13} /> : <Copy size={13} />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}

const PREVIEW_BARS = [24, 38, 31, 52, 68, 46, 74, 88, 63, 96, 81, 59];

export function LandingPage({
  isAuthenticatedOwner,
  isConnectedInstance,
  isConfigured,
  ownerName,
  onLaunchDemo,
  onReturnToDashboard,
  onOpenLocalSetup,
}: {
  isAuthenticatedOwner: boolean;
  isConnectedInstance: boolean;
  isConfigured: boolean;
  ownerName?: string;
  onLaunchDemo: () => void;
  onReturnToDashboard: () => void;
  onOpenLocalSetup: () => void;
}) {
  const [copiedShareUrl, setCopiedShareUrl] = useState(false);

  const handleCopyShareLink = async () => {
    const shareUrl = `${window.location.origin}/about`;
    await navigator.clipboard.writeText(shareUrl);
    setCopiedShareUrl(true);
    setTimeout(() => setCopiedShareUrl(false), 2200);
  };

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="lp-root">
      {/* Top Bar */}
      <header className="lp-nav">
        <div className="brand-group">
          <div className="brand-logo" aria-hidden="true">
            <Activity size={20} />
          </div>
          <div>
            <div className="brand-title-row">
              <span className="brand-name">Pulse</span>
              <span className="brand-pill">Self-Hosted</span>
            </div>
            <p className="brand-sub">24/7 Spotify Tracker &amp; Year-Round Wrapped</p>
          </div>
        </div>

        <nav className="lp-nav-links" aria-label="Landing sections">
          <button type="button" onClick={() => scrollToSection('features')}>
            Features
          </button>
          <button type="button" onClick={() => scrollToSection('architecture')}>
            How it works
          </button>
          <button type="button" onClick={() => scrollToSection('self-host')}>
            Self-host guide
          </button>
          <button type="button" onClick={() => scrollToSection('faq')}>
            FAQ
          </button>
        </nav>

        <div className="lp-nav-actions">
          <button type="button" className="ghost-btn" onClick={handleCopyShareLink}>
            {copiedShareUrl ? <Check size={15} className="accent-icon" /> : <Share2 size={15} />}
            {copiedShareUrl ? 'Link Copied' : 'Share Page'}
          </button>

          {isAuthenticatedOwner ? (
            <button type="button" className="primary-btn" onClick={onReturnToDashboard}>
              Back to Dashboard
              <ArrowRight size={15} />
            </button>
          ) : (
            <>
              <button type="button" className="secondary-btn" onClick={onLaunchDemo}>
                <Eye size={15} />
                Try Demo
              </button>
              {isConfigured ? (
                <a href="/api/auth/login" className="ghost-btn" title="Sign in as instance owner">
                  <LogIn size={15} />
                  {isConnectedInstance ? 'Owner Sign In' : 'Connect Spotify'}
                </a>
              ) : (
                <button type="button" className="ghost-btn" onClick={onOpenLocalSetup}>
                  <KeyRound size={15} />
                  Local Setup
                </button>
              )}
            </>
          )}
        </div>
      </header>

      {/* Hero Section */}
      <section className="lp-hero">
        <div className="lp-hero-copy">
          <div className="lp-eyebrow">
            <Cloud size={13} />
            <span>Cloudflare Workers + D1 SQLite · $0/month Free Tier</span>
          </div>

          <h1>Own your Spotify listening history, every day of the year.</h1>

          <p className="lp-lead">
            Spotify&apos;s API drops everything past your last 50 played tracks, and official
            Wrapped only shows up once in December. Pulse polls your account every 20 minutes in the
            cloud, saves every stream into your own SQLite database, and gives you interactive
            recaps for any day, week, month, or year.
          </p>

          <div className="lp-hero-ctas">
            <button type="button" className="primary-btn large" onClick={onLaunchDemo}>
              <Eye size={17} />
              Launch Interactive Demo
            </button>
            <button
              type="button"
              className="secondary-btn large"
              onClick={() => scrollToSection('self-host')}
            >
              <Terminal size={17} />
              Deploy Your Own Copy
            </button>
          </div>

          <div className="lp-specs-row">
            <span>
              <Clock size={14} className="accent-icon" /> Polls every 20 min (phone, desktop, car)
            </span>
            <span>
              <Lock size={14} className="accent-icon" /> Bring your own Cloudflare &amp; Spotify keys
            </span>
            <span>
              <FileJson size={14} className="accent-icon" /> Backfill lifetime Spotify Privacy JSON
            </span>
          </div>
        </div>

        {/* Interactive Dashboard Preview Card */}
        <div
          className="lp-preview-card"
          role="button"
          tabIndex={0}
          onClick={onLaunchDemo}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onLaunchDemo();
            }
          }}
          title="Click to launch interactive demo dashboard"
        >
          <div className="lp-prev-top">
            <div>
              <span className="lp-prev-tag">Sample Dashboard Preview</span>
              <h3>December Listening</h3>
            </div>
            <span className="delta-chip up">+18% vs prev</span>
          </div>

          <div className="lp-prev-kpis">
            <div className="lp-prev-kpi">
              <span>Listening Time</span>
              <strong>80.4 hrs</strong>
              <small>4,824 exact min</small>
            </div>
            <div className="lp-prev-kpi">
              <span>Current Streak</span>
              <strong>29 days</strong>
              <small>Peak 21:00 to 22:00</small>
            </div>
            <div className="lp-prev-kpi">
              <span>Discoveries</span>
              <strong>14 artists</strong>
              <small>23% fresh rotation</small>
            </div>
          </div>

          <div className="lp-prev-bars" aria-hidden="true">
            {PREVIEW_BARS.map((val, idx) => (
              <div key={idx} className="lp-prev-bar-track">
                <div
                  className={`lp-prev-bar-fill ${val >= 90 ? 'peak' : ''}`}
                  style={{ height: `${val}%` }}
                />
              </div>
            ))}
          </div>

          <div className="lp-prev-tracks">
            <div className="lp-prev-track">
              <span className="lp-prev-rank">1</span>
              <span className="lp-prev-dot green">L</span>
              <div className="lp-prev-info">
                <strong>
                  Luther <span className="new-badge">NEW</span>
                </strong>
                <small>Kendrick Lamar · GNX</small>
              </div>
              <span className="lp-prev-min">142 min</span>
            </div>
            <div className="lp-prev-track">
              <span className="lp-prev-rank">2</span>
              <span className="lp-prev-dot purple">T</span>
              <div className="lp-prev-info">
                <strong>Timeless</strong>
                <small>The Weeknd · Hurry Up Tomorrow</small>
              </div>
              <span className="lp-prev-min">128 min</span>
            </div>
            <div className="lp-prev-track">
              <span className="lp-prev-rank">3</span>
              <span className="lp-prev-dot cyan">BF</span>
              <div className="lp-prev-info">
                <strong>BIRDS OF A FEATHER</strong>
                <small>Billie Eilish · HIT ME HARD AND SOFT</small>
              </div>
              <span className="lp-prev-min">114 min</span>
            </div>
          </div>

          <div className="lp-prev-footer">
            <span>Click anywhere on this card to try the full interactive demo</span>
            <ArrowRight size={15} />
          </div>
        </div>
      </section>

      {/* Privacy & Self-Hosted Ownership Callout */}
      <section className="lp-ownership-banner">
        <div className="lp-own-icon">
          <Shield size={22} className="accent-icon" />
        </div>
        <div className="lp-own-text">
          <h2>Single-owner by design: bring your own keys</h2>
          <p>
            {isConnectedInstance && !isAuthenticatedOwner
              ? 'You are viewing a private deployment locked to its owner. Your own Spotify credentials are never entered here. '
              : isAuthenticatedOwner && ownerName
                ? `This deployment is locked to your Spotify account (${ownerName}). Anyone you share this link with sees this project page and the sample demo, while your database stays private. `
                : ''}
            Each person deploys their own copy on Cloudflare using their own Spotify Developer Client
            ID, Client Secret, and D1 database. On your first login, the database locks to row{' '}
            <code>id = 1</code> with your Spotify user ID so nobody else can view your stats or
            overwrite your poller.
          </p>
        </div>
      </section>

      {/* Feature Grid */}
      <section id="features" className="lp-section">
        <div className="lp-sec-head">
          <h2>What gets tracked and analyzed</h2>
          <p>
            Every chart runs directly against your D1 SQLite history in a single batched query, with
            zero third-party analytics services.
          </p>
        </div>

        <div className="lp-feature-grid">
          <article className="lp-feat-card">
            <div className="lp-feat-icon">
              <Clock size={19} />
            </div>
            <h3>24/7 background cloud logger</h3>
            <p>
              A Cloudflare Cron Trigger wakes up every 20 minutes, refreshes your OAuth token
              automatically, and records new plays from your iPhone, desktop, or speaker even while
              your laptop is asleep.
            </p>
          </article>

          <article className="lp-feat-card">
            <div className="lp-feat-icon">
              <BarChart3 size={19} />
            </div>
            <h3>Day, week, month, year &amp; all-time drill-downs</h3>
            <p>
              Click any month bar in Year view to inspect that month, or click any square on the
              365-day consistency heatmap to inspect that day&apos;s 24-hour listening timeline in
              your local timezone.
            </p>
          </article>

          <article className="lp-feat-card">
            <div className="lp-feat-icon">
              <Sparkles size={19} />
            </div>
            <h3>Chromatic Wrapped Hub &amp; PNG Studio</h3>
            <p>
              Open an editorial Wrapped showcase and 10-chapter story deck for any week, month, or
              year. Export 9:16 Story or 4:5 Card PNG posters with film grain and pastel ink themes.
            </p>
          </article>

          <article className="lp-feat-card">
            <div className="lp-feat-icon">
              <FileJson size={19} />
            </div>
            <h3>Spotify Privacy JSON backfill</h3>
            <p>
              Drag and drop both 1-year Account Data (<code>StreamingHistory_music_*.json</code>)
              and lifetime Extended Streaming History (<code>Streaming_History_Audio_*.json</code>).
              Fuzzy timestamp matching prevents duplicate streams across formats.
            </p>
          </article>

          <article className="lp-feat-card">
            <div className="lp-feat-icon">
              <UserCheck size={19} />
            </div>
            <h3>Artist, song &amp; album profiles</h3>
            <p>
              Click any artist, song, or album to see the exact date and track that first introduced
              you, your peak listening day, a monthly trajectory chart, and your replay completion
              rate.
            </p>
          </article>

          <article className="lp-feat-card">
            <div className="lp-feat-icon">
              <GitCompareArrows size={19} />
            </div>
            <h3>Period comparison, sessions &amp; forgotten gems</h3>
            <p>
              Compare any two months or years side by side for rank climbers and taste overlap, find
              multi-hour listening marathons, and surface old favorites you haven&apos;t spun in 45+
              days.
            </p>
          </article>
        </div>
      </section>

      {/* Architecture & Free-Tier Math */}
      <section id="architecture" className="lp-section">
        <div className="lp-sec-head">
          <h2>How the 24/7 tracker works</h2>
          <p>
            One Cloudflare Worker handles static frontend assets, OAuth session cookies, D1 SQLite
            queries, and the 20-minute cron trigger on a single domain.
          </p>
        </div>

        <div className="lp-arch-flow">
          <div className="lp-arch-step">
            <span className="lp-step-num">01</span>
            <h4>Spotify Web API + oEmbed</h4>
            <p>
              Polls <code>/v1/me/player/recently-played?limit=50</code> for plays and backfills
              imported cover art through Spotify&apos;s public oEmbed endpoint with 7-day caching.
            </p>
          </div>

          <div className="lp-arch-step">
            <span className="lp-step-num">02</span>
            <h4>Cloudflare Worker &amp; Cron</h4>
            <p>
              Executes on <code>*/20 * * * *</code>. Signs browser sessions using WebCrypto
              HMAC-SHA256 <code>HttpOnly</code> cookies with zero external backend npm packages.
            </p>
          </div>

          <div className="lp-arch-step">
            <span className="lp-step-num">03</span>
            <h4>Cloudflare D1 (SQLite)</h4>
            <p>
              Stores plays, token state, and cached artwork in three indexed tables. Dashboard loads
              execute in a single batched D1 round-trip.
            </p>
          </div>

          <div className="lp-arch-step">
            <span className="lp-step-num">04</span>
            <h4>React 19 + Vite Dashboard</h4>
            <p>
              Served from Cloudflare Workers Static Assets on the same origin, with desktop drawers,
              mobile bottom sheets, and offline Canvas poster generation.
            </p>
          </div>
        </div>

        <div className="lp-quota-card">
          <div className="lp-quota-head">
            <Database size={18} className="accent-icon" />
            <h3>Why it runs free on Cloudflare&apos;s Free Plan</h3>
          </div>
          <div className="lp-quota-grid">
            <div className="lp-quota-item">
              <span>Cron invocations</span>
              <strong>72 / day</strong>
              <small>Free limit: 100,000 requests/day</small>
            </div>
            <div className="lp-quota-item">
              <span>SQLite storage</span>
              <strong>~25 MB / 100k plays</strong>
              <small>Free D1 limit: 5 GB (never auto-pauses)</small>
            </div>
            <div className="lp-quota-item">
              <span>D1 writes</span>
              <strong>~50 to 150 / day</strong>
              <small>Free D1 limit: 100,000 rows written/day</small>
            </div>
            <div className="lp-quota-item">
              <span>Monthly bill</span>
              <strong className="accent-txt">$0.00 / mo</strong>
              <small>No credit card required for Workers Free</small>
            </div>
          </div>
        </div>
      </section>

      {/* Step-by-Step Self-Hosting Guide */}
      <section id="self-host" className="lp-section">
        <div className="lp-sec-head">
          <h2>Deploy your own instance in 5 steps</h2>
          <p>
            You will need Node.js 20+ (or Bun), a free Cloudflare account, and a Spotify Premium
            account (Individual, Student, Duo, or Family, required by Spotify for Development Mode
            Web API apps).
          </p>
        </div>

        <div className="lp-steps-list">
          <div className="lp-guide-step">
            <div className="lp-guide-badge">1</div>
            <div className="lp-guide-content">
              <h3>Clone the project and install packages</h3>
              <p>Download the repository to your machine and install dependencies:</p>
              <CopyCommandBlock
                label="Step 1 · Install"
                code={`git clone https://github.com/islamgeniy/Spotify-pulse.git\ncd Spotify-pulse\nnpm install`}
              />
            </div>
          </div>

          <div className="lp-guide-step">
            <div className="lp-guide-badge">2</div>
            <div className="lp-guide-content">
              <h3>Create your personal Spotify Developer App</h3>
              <p>
                Open{' '}
                <a
                  href="https://developer.spotify.com/dashboard"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-link"
                >
                  developer.spotify.com/dashboard
                </a>
                , click <strong>Create app</strong>, check <strong>Web API</strong>, and register
                your Redirect URIs. Spotify banned <code>http://localhost</code>, so use explicit{' '}
                <code>127.0.0.1</code> for local testing and your <code>workers.dev</code> HTTPS URL
                for Cloudflare:
              </p>
              <CopyCommandBlock
                label="Spotify Redirect URIs"
                code={`http://127.0.0.1:8787/api/auth/callback\nhttps://spotify-pulse.<your-cloudflare-subdomain>.workers.dev/api/auth/callback`}
              />
            </div>
          </div>

          <div className="lp-guide-step">
            <div className="lp-guide-badge">3</div>
            <div className="lp-guide-content">
              <h3>Create your Cloudflare D1 SQLite database</h3>
              <p>
                Sign in to Wrangler, create a D1 database in your own Cloudflare account, paste the
                printed <code>database_id</code> UUID into <code>wrangler.jsonc</code> (see{' '}
                <code>wrangler.example.jsonc</code>), and apply the SQL schema migrations:
              </p>
              <CopyCommandBlock
                label="Step 3 · Cloudflare D1 Setup"
                code={`npx wrangler login\nnpx wrangler d1 create spotify-pulse-db\n# Paste your new database_id into wrangler.jsonc, then run:\nnpm run db:migrate:remote`}
              />
            </div>
          </div>

          <div className="lp-guide-step">
            <div className="lp-guide-badge">4</div>
            <div className="lp-guide-content">
              <h3>Set your encrypted Cloudflare secrets</h3>
              <p>
                Upload your Spotify app&apos;s Client ID and Client Secret plus a random{' '}
                <code>SESSION_SECRET</code> (32+ characters) directly to your Cloudflare Worker.
                Secrets are encrypted on Cloudflare and never committed to code:
              </p>
              <CopyCommandBlock
                label="Step 4 · Worker Secrets"
                code={`npx wrangler secret put SPOTIFY_CLIENT_ID\nnpx wrangler secret put SPOTIFY_CLIENT_SECRET\nnpx wrangler secret put SESSION_SECRET`}
              />
            </div>
          </div>

          <div className="lp-guide-step">
            <div className="lp-guide-badge">5</div>
            <div className="lp-guide-content">
              <h3>Deploy and connect your Spotify account once</h3>
              <p>
                Build the React client and publish your Worker + 20-minute Cron Trigger. Open your
                deployed <code>https://spotify-pulse.&lt;your-subdomain&gt;.workers.dev</code> URL,
                click <strong>Connect Spotify</strong> once, and your dashboard locks to your
                account and begins logging 24/7:
              </p>
              <CopyCommandBlock label="Step 5 · Deploy" code={`npm run deploy`} />
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="lp-section">
        <div className="lp-sec-head">
          <h2>Common questions</h2>
        </div>

        <div className="lp-faq-grid">
          <div className="lp-faq-item">
            <h4>Does my computer or browser need to stay open?</h4>
            <p>
              No. Once deployed to Cloudflare Workers, Cloudflare&apos;s cron scheduler runs in the
              cloud every 20 minutes and saves songs played on any device.
            </p>
          </div>

          <div className="lp-faq-item">
            <h4>Can the 20-minute interval miss tracks?</h4>
            <p>
              Spotify&apos;s <code>recently-played</code> endpoint returns your last 50 tracks, and
              Spotify only records a play after 30 seconds of listening (at least 25 minutes of
              audio for 50 rapid skips, or ~2.5 hours of full songs). Polling every 20 minutes
              overlaps safely.
            </p>
          </div>

          <div className="lp-faq-item">
            <h4>What happens if I share my deployed URL with friends?</h4>
            <p>
              Visitors cannot see your listening history or connect their account over yours. The
              API verifies your signed <code>HttpOnly</code> owner cookie on every stats request,
              and unauthenticated visitors see this project page and the synthetic demo mode.
            </p>
          </div>

          <div className="lp-faq-item">
            <h4>How do I import my listening history from previous years?</h4>
            <p>
              Open{' '}
              <a
                href="https://www.spotify.com/account/privacy/"
                target="_blank"
                rel="noreferrer"
                className="inline-link"
              >
                spotify.com/account/privacy
              </a>{' '}
              and request your Account Data or Extended Streaming History. Unzip the archive and
              drop the <code>.json</code> files into Pulse&apos;s Import modal.
            </p>
          </div>
        </div>
      </section>

      {/* Bottom CTA Footer */}
      <footer className="lp-footer">
        <div className="lp-footer-card">
          <div>
            <h3>Test-drive every chart right now</h3>
            <p>
              Explore 390 days of sample listening data, including the Chromatic Wrapped Hub,
              10-chapter story player, 9:16 &amp; 4:5 PNG poster studio, artist profiles, and
              month-to-month comparisons.
            </p>
          </div>
          <div className="lp-footer-btns">
            <button type="button" className="primary-btn large" onClick={onLaunchDemo}>
              <Eye size={17} />
              Open Interactive Demo
            </button>
            {isAuthenticatedOwner && (
              <button type="button" className="secondary-btn large" onClick={onReturnToDashboard}>
                Return to My Dashboard
              </button>
            )}
          </div>
        </div>
        <p className="lp-footnote">
          Spotify Pulse · Self-hosted personal analytics built with React, TypeScript, Cloudflare
          Workers &amp; D1. Not affiliated with Spotify AB.
        </p>
      </footer>
    </div>
  );
}
