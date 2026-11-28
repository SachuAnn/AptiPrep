import { useState } from 'react';
import { Trophy, Medal, ArrowUpRight, Users, Sparkles } from 'lucide-react';
import { useResource } from '../lib';
import { useApp } from '../context';
import { Empty, ErrorState, LinkButton, Loading, PageHeading, Tag } from '../components/UI';

export default function Leaderboard() {
  const [period, setPeriod] = useState('weekly'), { user } = useApp();
  const { data, loading, error, refresh } = useResource(`/leaderboard?period=${period}`);
  return <div className="animate-in"><PageHeading eyebrow="GROW BETTER, TOGETHER" title="A little friendly momentum." description="Celebrate the people showing up. Find a little inspiration for your next step." />
    <section className="leader-hero"><div><span className="tiny-pill"><Sparkles size={13} /> THE SHOWING-UP CLUB</span><h2>There’s room for<br />everyone to rise.</h2><p>Every point starts with an attempt.<br />Every attempt starts with you.</p></div><div className="trophy-graphic" aria-hidden="true"><span>✦</span><Trophy size={94} strokeWidth={1.2} /><i>✧</i></div></section>
    <div className="section-heading"><div className="tabs"><button className={period === 'weekly' ? 'selected' : ''} onClick={() => setPeriod('weekly')}>This week</button><button className={period === 'alltime' ? 'selected' : ''} onClick={() => setPeriod('alltime')}>All time</button></div><span className="muted text-sm">{period === 'weekly' ? 'Week begins Monday, 00:00 UTC' : 'Every session, since the beginning'}</span></div>
    <section className="card leaderboard-card">{loading ? <Loading /> : error ? <ErrorState error={error} retry={refresh} /> : data.length ? <div className="table-scroll"><table><thead><tr><th>Rank</th><th>The person behind the progress</th><th>Sessions</th><th>Accuracy</th><th>Total points</th></tr></thead><tbody>{data.map(row => <tr key={row.user.id} className={row.user.id === user.id ? 'your-row' : ''}><td><span className={`rank rank-${row.rank}`}>{row.rank <= 3 ? <Medal size={21} /> : String(row.rank).padStart(2, '0')}{row.rank <= 3 && <small>{row.rank}</small>}</span></td><td><div className="leader-person"><span className={`avatar ${row.rank % 2 ? '' : 'peach'}`}>{row.user.name[0].toUpperCase()}</span><div><strong>{row.user.name}</strong>{row.user.id === user.id && <Tag tone="sage">You</Tag>}<small>{row.user.college || 'Making their own way'}</small></div></div></td><td>{row.tests}</td><td>{row.accuracy}%</td><td><strong className="points">{row.score}</strong><span className="muted text-xs"> pts</span></td></tr>)}</tbody></table></div> : <Empty title="A fresh start for everyone." action={<LinkButton to="/practice">Make your first move</LinkButton>}>Complete a practice session to put your name on the board.</Empty>}</section><div className="info-note mt-5"><Users size={18} /><p>Ranked by total points: +1 for correct, −0.25 for incorrect. The top 50 learners appear here. Ties use a stable user ID ordering.</p></div>
  </div>;
}
