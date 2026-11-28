import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, BookOpen, Search, Lightbulb } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { CATEGORIES, categoryInfo, useResource } from '../lib';
import { PageHeading, ErrorState, Empty, Loading, Icon, LinkButton, Tag } from '../components/UI';

export function Study() {
  const [params, setParams] = useSearchParams(), [category, setCategory] = useState('All topics');
  const search = params.get('q') || '', { data, loading, error, refresh } = useResource('/topics');
  const filtered = data?.filter(t => (category === 'All topics' || t.category === category) && `${t.title} ${t.category} ${t.notes}`.toLowerCase().includes(search.toLowerCase()));
  return <div className="animate-in"><PageHeading eyebrow="UNDERSTAND IT. THEN OWN IT." title="Good things start with the basics." description="Bite-sized notes, handy formulas, and a little clarity before you practice." /><div className="filter-bar"><div className="tabs wrap" aria-label="Filter by category">{['All topics', ...CATEGORIES].map(c => <button key={c} className={c === category ? 'selected' : ''} onClick={() => setCategory(c)}>{c}</button>)}</div><div className="search-input"><Search size={17} /><input aria-label="Search topics" value={search} onChange={e => setParams(e.target.value ? { q: e.target.value } : {})} placeholder="Find your topic…" /></div></div>
    {loading ? <Loading /> : error ? <ErrorState error={error} retry={refresh} /> : filtered.length ? <div className="study-grid">{filtered.map(t => { const c = categoryInfo[t.category]; return <Link key={t.id} to={`/study/${t.id}`} className="card study-card"><div className="section-top"><span className={`icon-tile large ${c.color}`}><Icon name={c.icon} size={26} /></span><Tag>{t._count.questions} questions</Tag></div><p className="eyebrow mt-6">{t.category}</p><h2>{t.title}</h2><p className="muted">{c.caption} Get familiar with the key ideas, then put them into practice.</p><span className="text-button">Let’s understand it <ArrowUpRight size={17} /></span></Link>; })}</div> : <Empty title="No topics found">Try another search or category.</Empty>}
  </div>;
}
export function Topic() {
  const { id } = useParams(), { data: topic, loading, error, refresh } = useResource(`/topics/${id}`);
  if (loading) return <Loading />; if (error) return <ErrorState error={error} retry={refresh} />;
  const c = categoryInfo[topic.category];
  return <div className="animate-in"><Link className="back-link" to="/study"><ArrowLeft size={16} /> All study topics</Link><PageHeading eyebrow={topic.category.toUpperCase()} title={topic.title} description="Take a breath. Get the idea. Then give it a go." /><div className="topic-detail-grid"><article className="card prose"><span className={`icon-tile large ${c.color}`}><BookOpen size={24} /></span><ReactMarkdown>{topic.notes}</ReactMarkdown></article><aside><section className="card formula-card"><span className="icon-tile sand"><Lightbulb size={21} /></span><h2>Keep these handy.</h2><p className="muted">A little reference for the road.</p><div className="formula-list">{topic.formulas.split('\n').map(f => <p key={f}>{f}</p>)}</div></section><section className="ready-card"><h3>Ready to try it yourself?</h3><p className="muted">Turn that understanding into confidence.</p><LinkButton to={`/practice?category=${encodeURIComponent(topic.category)}&topicId=${topic.id}`}>Practice now</LinkButton></section></aside></div></div>;
}
