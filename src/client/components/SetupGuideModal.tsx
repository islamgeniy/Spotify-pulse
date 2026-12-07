import { useState } from 'react';
import { Check, Copy, ExternalLink, KeyRound, ShieldCheck, Unplug, X } from 'lucide-react';

export function SetupGuideModal({
  configured,
  connected,
  authenticated,
  userDisplayName,
  onDisconnect,
  onClose,
}: {
  configured: boolean;
  connected?: boolean;
  authenticated?: boolean;
  userDisplayName?: string;
  onDisconnect?: () => Promise<void>;
  onClose: () => void;
}) {
  const [copiedUri, setCopiedUri] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  const canonicalOrigin =
    window.location.hostname === 'localhost'
      ? window.location.origin.replace('localhost', '127.0.0.1')
      : window.location.origin;
  const redirectUri = `${canonicalOrigin}/api/auth/callback`;

  const copyUri = async () => {
    await navigator.clipboard.writeText(redirectUri);
    setCopiedUri(true);
    setTimeout(() => setCopiedUri(false), 2000);
  };

  const handleConfirmDisconnect = async () => {
    if (!onDisconnect) return;
    setDisconnecting(true);
    try {
      await onDisconnect();
      onClose();
    } finally {
      setDisconnecting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="title-with-icon">
            <KeyRound size={20} className="accent-icon" />
            <h2 className="card-title">Connect Your Spotify Account (2-Min Setup)</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <ol className="setup-steps">
          <li>
            <strong>Create a personal app in Spotify Developer Dashboard:</strong>{' '}
            Open{' '}
            <a
              href="https://developer.spotify.com/dashboard"
              target="_blank"
              rel="noreferrer"
              className="inline-link"
            >
              developer.spotify.com/dashboard <ExternalLink size={12} />
            </a>{' '}
            with your Spotify Premium account and click <strong>Create app</strong>.
          </li>

          <li>
            <strong>Paste this exact Redirect URI</strong> (Spotify banned{' '}
            <code>localhost</code>; use explicit <code>127.0.0.1</code> locally or HTTPS on
            Cloudflare):
            <div className="copy-code-row">
              <code>{redirectUri}</code>
              <button type="button" className="ghost-chip" onClick={copyUri}>
                {copiedUri ? <Check size={14} /> : <Copy size={14} />}
                {copiedUri ? 'Copied' : 'Copy URI'}
              </button>
            </div>
            <small className="step-hint">
              Check <strong>Web API</strong> under APIs used, then click Save.
            </small>
          </li>

          <li>
            <strong>Set your Client ID &amp; Client Secret:</strong>
            <div className="code-snippet">
              <div># Local development (in spotify-stats/.dev.vars):</div>
              <div>SPOTIFY_CLIENT_ID=your_client_id</div>
              <div>SPOTIFY_CLIENT_SECRET=your_client_secret</div>
              <div>SESSION_SECRET=any_long_random_secret</div>
              <div style={{ marginTop: 8 }}># Cloud 24/7 deployment (Cloudflare Workers):</div>
              <div>npx wrangler secret put SPOTIFY_CLIENT_ID</div>
              <div>npx wrangler secret put SPOTIFY_CLIENT_SECRET</div>
              <div>npx wrangler secret put SESSION_SECRET</div>
            </div>
          </li>

          <li>
            <strong>Click &ldquo;Connect Spotify&rdquo;:</strong>{' '}
            {configured ? (
              <span className="ok-inline">
                <ShieldCheck size={15} /> Credentials detected! Click{' '}
                <a href="/api/auth/login" className="inline-link">
                  Connect Spotify now
                </a>
                .
              </span>
            ) : (
              <span>
                Once saved, restart <code>npm run dev</code> (or deploy) and click{' '}
                <strong>Connect Spotify</strong> in the top-right bar.
              </span>
            )}
          </li>
        </ol>

        {connected && authenticated && onDisconnect && (
          <div className="disconnect-zone">
            {!confirmDisconnect ? (
              <button
                type="button"
                className="ghost-btn"
                onClick={() => setConfirmDisconnect(true)}
              >
                <Unplug size={14} />
                Disconnect {userDisplayName || 'Spotify account'}
              </button>
            ) : (
              <div className="disconnect-confirm">
                <span>
                  Stop background polling for <strong>{userDisplayName || 'this account'}</strong>?
                  (Your stored play history is preserved.)
                </span>
                <div className="disconnect-actions">
                  <button
                    type="button"
                    className="secondary-btn"
                    disabled={disconnecting}
                    onClick={handleConfirmDisconnect}
                  >
                    {disconnecting ? 'Disconnecting…' : 'Confirm Disconnect'}
                  </button>
                  <button
                    type="button"
                    className="ghost-btn"
                    disabled={disconnecting}
                    onClick={() => setConfirmDisconnect(false)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
