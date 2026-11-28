'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import { authSession } from '../../client/src/authSession';

type Ranking = { rank: number; user: { id: string; name: string }; score: number };
type Preview = { status: 'loading' | 'signed-out' | 'failed' } | { status: 'ready'; rows: Ranking[]; userId?: string };

export default function LeaderboardPreview() {
  const [preview, setPreview] = useState<Preview>({ status: 'loading' });
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const session = authSession.get();
    if (!session?.token) { setPreview({ status: 'signed-out' }); return; }
    const { token, user } = session;
    const controller = new AbortController();
    setPreview({ status: 'loading' });
    async function load() {
      try {
        const response = await fetch('/api/leaderboard?period=alltime', {
          headers: { Authorization: `Bearer ${token}` }, signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (response.status === 401) { setPreview({ status: 'signed-out' }); return; }
        if (!response.ok) throw new Error('Rankings could not be loaded.');
        const rows: Ranking[] = await response.json();
        if (!controller.signal.aborted) setPreview({ status: 'ready', rows: rows.slice(0, 4), userId: user?.id });
      } catch {
        if (!controller.signal.aborted) setPreview({ status: 'failed' });
      }
    }
    void load();
    return () => controller.abort();
  }, [revision]);

  return <div className="leader-demo">
    <p className="panel-kicker mb-3">All-time practice rankings</p>
    {preview.status === 'loading' && <p className="leader-preview-note" role="status">Loading rankings…</p>}
    {preview.status === 'signed-out' && <p className="leader-preview-note"><a href="/leaderboard">Sign in to view the leaderboard</a></p>}
    {preview.status === 'failed' && <div className="leader-preview-note"><p role="status">Rankings couldn’t load.</p><button className="mini-button" type="button" onClick={() => setRevision(value => value + 1)}>Retry</button></div>}
    {preview.status === 'ready' && (preview.rows.length ? <>
      <ol>{preview.rows.map((row, index) => <li key={row.user.id} className={row.user.id === preview.userId ? 'leader-you' : ''}
        style={{ '--delay': `${index * .06}s` } as CSSProperties}><span>{row.rank}</span><strong>{row.user.name}</strong><b>{row.score} pts</b></li>)}</ol>
      <p className="leader-preview-note"><a href="/leaderboard">View full leaderboard</a></p>
    </> : <p className="leader-preview-note">Rankings appear after the first completed practice session.</p>)}
  </div>;
}
