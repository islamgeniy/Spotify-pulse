import { useState, type DragEvent } from 'react';
import { CheckCircle2, FileJson, Upload, X, AlertCircle } from 'lucide-react';
import { mergeAndSortImportRows } from '../../shared/dedupe';
import type { ImportPlayRow } from '../../shared/types';
import { parseSpotifyHistoryJson } from '../historyParser';

export function ImportModal({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [progressPct, setProgressPct] = useState(0);
  const [result, setResult] = useState<{
    parsed: number;
    inserted: number;
    skippedOverlap: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFiles = async (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    setBusy(true);
    setError(null);
    setResult(null);
    setProgressPct(5);

    try {
      const rawRows: ImportPlayRow[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        setProgressText(`Reading ${file.name} (${i + 1}/${files.length})…`);
        const raw = await file.text();
        const rows = parseSpotifyHistoryJson(raw);
        rawRows.push(...rows);
      }

      if (rawRows.length === 0) {
        throw new Error(
          'No music plays >= 5 seconds found in selected JSON file(s). Select StreamingHistory_music_*.json or Streaming_History_Audio_*.json.'
        );
      }

      // Sort chronologically and merge cross-file overlaps (e.g. Account Data + Extended History)
      const allRows = mergeAndSortImportRows(rawRows);
      const mergedInClient = rawRows.length - allRows.length;

      const BATCH = 300;
      let inserted = 0;
      let skippedOverlap = mergedInClient;

      for (let offset = 0; offset < allRows.length; offset += BATCH) {
        const chunk = allRows.slice(offset, offset + BATCH);
        const pct = Math.min(98, Math.round(((offset + chunk.length) / allRows.length) * 100));
        setProgressPct(pct);
        setProgressText(
          `Uploading plays ${offset + 1}–${offset + chunk.length} of ${allRows.length.toLocaleString()}…`
        );

        const res = await fetch('/api/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ rows: chunk }),
        });

        const data = (await res.json()) as {
          inserted?: number;
          skippedOverlap?: number;
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error || `Upload failed with status ${res.status}`);
        }
        inserted += data.inserted ?? 0;
        skippedOverlap += data.skippedOverlap ?? 0;
      }

      setProgressPct(100);
      setResult({
        parsed: rawRows.length,
        inserted,
        skippedOverlap,
      });
      onImported();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!busy) setDragActive(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setDragActive(false);
  };

  const handleDrop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (busy) return;
    const dropped = Array.from(e.dataTransfer.files || []).filter(
      (f) => f.name.toLowerCase().endsWith('.json') || f.type === 'application/json'
    );
    if (dropped.length === 0) {
      setError('Please drop one or more .json Spotify streaming history files.');
      return;
    }
    void handleFiles(dropped);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="title-with-icon">
            <FileJson size={20} className="accent-icon" />
            <h2 className="card-title">Import Past Spotify History</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <p className="modal-lead">
          Spotify&apos;s live API only exposes your last 50 songs. To backfill your past months and
          years immediately, upload the JSON files from{' '}
          <a
            href="https://www.spotify.com/account/privacy/"
            target="_blank"
            rel="noreferrer"
            className="inline-link"
          >
            spotify.com/account/privacy
          </a>
          :
        </p>

        <ul className="format-list">
          <li>
            <strong>Account Data</strong> (1-year history, arrives in ~1–5 days): select{' '}
            <code>StreamingHistory_music_*.json</code>
          </li>
          <li>
            <strong>Extended Streaming History</strong> (lifetime history): select{' '}
            <code>Streaming_History_Audio_*.json</code>
          </li>
        </ul>

        <label
          className={`dropzone ${busy ? 'disabled' : ''} ${dragActive ? 'drag-active' : ''}`}
          onDragEnter={handleDragOver}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          <Upload size={26} className="accent-icon" />
          <strong>
            {dragActive
              ? 'Drop your .json history files here'
              : 'Drag & drop or click to select .json history files'}
          </strong>
          <span>Duplicates and overlaps across exports and live sync are skipped automatically</span>
          <input
            type="file"
            accept=".json,application/json"
            multiple
            disabled={busy}
            onChange={(e) => {
              const selected = e.target.files ? Array.from(e.target.files) : null;
              e.target.value = '';
              void handleFiles(selected);
            }}
          />
        </label>

        {busy && (
          <div className="import-progress">
            <div className="progress-meta">
              <span>{progressText}</span>
              <strong>{progressPct}%</strong>
            </div>
            <div className="progress-bar-bg">
              <div className="progress-bar-fill" style={{ width: `${progressPct}%` }} />
            </div>
          </div>
        )}

        {error && (
          <div className="alert-box error">
            <AlertCircle size={17} />
            <span>{error}</span>
          </div>
        )}

        {result && (
          <div className="alert-box success">
            <CheckCircle2 size={18} />
            <div>
              <strong>Import complete!</strong> Parsed {result.parsed.toLocaleString()} plays — added{' '}
              <strong>{result.inserted.toLocaleString()}</strong> new plays to your database
              {result.skippedOverlap > 0
                ? ` (${result.skippedOverlap.toLocaleString()} duplicate/overlapping plays merged or skipped)`
                : ''}
              .
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
