import { useCallback, useEffect, useState } from 'react';
import { Activity, ArrowDown, ArrowUp, ExternalLink, GitFork, Github, RefreshCw, Search, Star, Users, Code2, CircleDot, Zap } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Cell } from 'recharts';
import type { DashboardData } from './types';

const COLORS = ['#8b7cff', '#32c7a0', '#f5b84b', '#4aa3ff', '#ff7e9d', '#a5b4fc', '#fb923c'];
const number = (value: number) => new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(value);
const date = (value: string) => new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

async function publicDashboard(username: string, page: number): Promise<DashboardData> {
  if (!/^[a-zA-Z0-9-]{1,39}$/.test(username)) throw new Error('Enter a valid GitHub username.');
  const headers = { Accept: 'application/vnd.github+json' };
  const userPath = 'https://api.github.com/users/' + encodeURIComponent(username);
  const [u, r] = await Promise.all([
    fetch(userPath, { headers, signal: AbortSignal.timeout(12000) }),
    fetch(userPath + '/repos?sort=updated&direction=desc&per_page=10&page=' + page, { headers, signal: AbortSignal.timeout(12000) })
  ]);
  if (u.status === 404 || r.status === 404) throw new Error('GitHub user not found.');
  if ([u.status,r.status].some(s=>s===403||s===429)) throw new Error('Public GitHub request limit reached. Try again after the limit resets.');
  if (!u.ok || !r.ok) throw new Error('GitHub public API is temporarily unavailable.');
  const user = await u.json();
  const rows = await r.json() as Array<{id:number;name:string;full_name:string;description:string|null;language:string|null;stargazers_count:number;forks_count:number;open_issues_count:number;updated_at:string;html_url:string;private:boolean}>;
  const repos = rows.map(x=>({id:x.id,name:x.name,fullName:x.full_name,description:x.description,language:x.language,stars:x.stargazers_count,forks:x.forks_count,openIssues:x.open_issues_count,updatedAt:x.updated_at,htmlUrl:x.html_url,isPrivate:x.private}));
  const languages: Record<string,number> = {}, months: Record<string,number> = {};
  for (const repo of repos) {
    if(repo.language) languages[repo.language]=(languages[repo.language]||0)+1;
    const month=repo.updatedAt.slice(0,7); months[month]=(months[month]||0)+1;
  }
  return { profile:{login:user.login,name:user.name,avatarUrl:user.avatar_url,bio:user.bio,followers:user.followers,following:user.following,publicRepos:user.public_repos,htmlUrl:user.html_url},
  summary:{publicRepos:user.public_repos,followers:user.followers,following:user.following,starsOnPage:repos.reduce((a,x)=>a+x.stars,0),forksOnPage:repos.reduce((a,x)=>a+x.forks,0)},repos,
  charts:{languageBreakdown:Object.entries(languages).map(([language,count])=>({language,count})).sort((a,b)=>b.count-a.count),activityTrend:Object.entries(months).sort(([a],[b])=>a.localeCompare(b)).map(([month,updated])=>({month,updated}))},
  pagination:{page,perPage:10,totalPages:Math.max(1,Math.ceil(user.public_repos/10)),hasNextPage:page*10<user.public_repos},fetchedAt:new Date().toISOString() };
}

export default function App() {
  const [username, setUsername] = useState('torvalds');
  const [draft, setDraft] = useState('torvalds');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [cacheState, setCacheState] = useState('');
  const [lastLoaded, setLastLoaded] = useState('');

  const load = useCallback(async (target = username, targetPage = page, force = false) => {
    if (!target.trim()) return;
    setLoading(true);
    setError('');
    try {
      const url = `/api/dashboard?username=${encodeURIComponent(target.trim())}&page=${targetPage}&perPage=10${force ? '&refresh=' + Date.now() : ''}`;
      const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
      let payload = await response.json();
      let source = response.headers.get('X-Cache') || 'API';
      if (response.status === 429 || response.status === 502) { payload = await publicDashboard(target.trim(), targetPage); source = 'BROWSER'; }
      else if (!response.ok) throw new Error(payload.error || 'Could not load GitHub data.');
      setData(payload);
      setUsername(target.trim());
      setCacheState(source);
      setLastLoaded(new Date(payload.fetchedAt).toLocaleString());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unexpected error while loading data.');
    } finally {
      setLoading(false);
    }
  }, [username, page]);

  useEffect(() => { void load('torvalds', 1); }, []);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setPage(1);
    void load(draft, 1);
  };

  const changePage = (next: number) => {
    setPage(next);
    void load(username, next);
  };

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><Activity size={21}/></div><span>orbit<span className="brand-dot">.</span></span></div>
      <div className="side-label">WORKSPACE</div>
      <div className="nav-item active"><Github size={18}/> GitHub overview</div>
      <div className="side-label source-label">DATA SOURCE</div>
      <div className="source-chip"><span className="status-dot"/> GitHub REST API</div>
      <div className="sidebar-bottom"><div className="live-indicator"><span/> Live API connection</div><p>Built to explore real developer activity with thoughtful caching and pagination.</p></div>
    </aside>

    <main className="main-content">
      <header className="topbar">
        <div><div className="eyebrow">DEVELOPER INTELLIGENCE / OVERVIEW</div><h1>GitHub analytics</h1></div>
        <div className="top-actions"><span className="api-pill"><span/> API connected</span><button className="icon-button" onClick={() => void load(username, page, true)} disabled={loading} aria-label="Refresh data"><RefreshCw size={17} className={loading ? 'spin' : ''}/></button></div>
      </header>

      <section className="search-panel">
        <div><div className="panel-title">Explore a GitHub profile</div><p>Search any public GitHub username to inspect repositories and activity.</p></div>
        <form onSubmit={submit} className="search-form"><div className="search-input"><Search size={17}/><input value={draft} onChange={e => setDraft(e.target.value)} placeholder="Enter GitHub username" aria-label="GitHub username"/></div><button className="primary-button" disabled={loading}>{loading ? 'Loading…' : 'Analyze profile'}</button></form>
      </section>

      {error && <div className="error-banner" role="alert">{error}<button onClick={() => void load(draft, page)}>Retry</button></div>}
      {loading && !data && <div className="loading-state"><div className="loader"/><span>Fetching live GitHub data…</span></div>}

      {data && <>
        <section className="profile-row">
          <div className="profile-info"><img src={data.profile.avatarUrl} alt="" className="avatar"/><div><div className="profile-name">{data.profile.name || data.profile.login}<a href={data.profile.htmlUrl} target="_blank" rel="noreferrer"><ExternalLink size={14}/></a></div><div className="handle">@{data.profile.login}</div><p>{data.profile.bio || 'No public bio provided.'}</p></div></div>
          <div className="updated-label">FETCHED {lastLoaded || '—'} <span className={cacheState === 'HIT' ? 'cache-hit' : ''}>{cacheState === 'HIT' ? 'CACHE HIT' : cacheState === 'COALESCED' ? 'REQUEST SHARED' : cacheState === 'BROWSER' ? 'PUBLIC BROWSER API' : cacheState === 'STALE' ? 'CACHED · UPSTREAM UNAVAILABLE' : 'FRESH DATA'}</span></div>
        </section>

        <section className="metric-grid">
          <Metric icon={<Code2/>} label="Public repositories" value={number(data.summary.publicRepos)} note="Total on profile"/>
          <Metric icon={<Users/>} label="Followers" value={number(data.summary.followers)} note={`${number(data.summary.following)} following`}/>
          <Metric icon={<Star/>} label="Stars on this page" value={number(data.summary.starsOnPage)} note="Current repository page"/>
          <Metric icon={<GitFork/>} label="Forks on this page" value={number(data.summary.forksOnPage)} note="Current repository page"/>
        </section>

        <section className="chart-grid">
          <div className="panel chart-panel"><div className="panel-heading"><div><div className="panel-title">Repository update activity</div><p>Updated repositories grouped by month on this page</p></div><span className="chart-tag">ACTIVITY</span></div>
            <div className="chart-area">{data.charts.activityTrend.length ? <ResponsiveContainer width="100%" height="100%"><AreaChart data={data.charts.activityTrend}><defs><linearGradient id="activityFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#8b7cff" stopOpacity={0.32}/><stop offset="95%" stopColor="#8b7cff" stopOpacity={0}/></linearGradient></defs><CartesianGrid stroke="#252d43" vertical={false}/><XAxis dataKey="month" tick={{fill:'#8490a9',fontSize:11}} axisLine={false} tickLine={false}/><YAxis allowDecimals={false} tick={{fill:'#8490a9',fontSize:11}} axisLine={false} tickLine={false}/><Tooltip contentStyle={{background:'#151c30',border:'1px solid #303a54',borderRadius:12,color:'#fff'}}/><Area type="monotone" dataKey="updated" stroke="#9a8cff" strokeWidth={2.5} fill="url(#activityFill)"/></AreaChart></ResponsiveContainer> : <EmptyChart/>}</div>
          </div>
          <div className="panel chart-panel"><div className="panel-heading"><div><div className="panel-title">Languages</div><p>Repository count by primary language</p></div><span className="chart-tag">STACK</span></div>
            <div className="language-layout">{data.charts.languageBreakdown.length ? <><div className="donut"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={data.charts.languageBreakdown} dataKey="count" nameKey="language" innerRadius={57} outerRadius={82} paddingAngle={3}>{data.charts.languageBreakdown.map((entry, index) => <Cell key={entry.language} fill={COLORS[index % COLORS.length]}/>)}</Pie><Tooltip contentStyle={{background:'#151c30',border:'1px solid #303a54',borderRadius:12,color:'#fff'}}/></PieChart></ResponsiveContainer></div><div className="legend">{data.charts.languageBreakdown.slice(0,6).map((item,index)=><div className="legend-row" key={item.language}><span style={{background:COLORS[index%COLORS.length]}}/><span>{item.language}</span><b>{item.count}</b></div>)}</div></> : <EmptyChart/>}</div>
          </div>
        </section>

        <section className="panel repositories-panel"><div className="panel-heading repo-heading"><div><div className="panel-title">Repositories</div><p>Sorted by recently updated · {data.pagination.perPage} per page</p></div><span className="result-count">PAGE {data.pagination.page}{data.pagination.totalPages ? ` OF ${data.pagination.totalPages}` : ''}</span></div>
          <div className="repo-list">{data.repos.map(repo=><article className="repo-row" key={repo.id}><div className="repo-main"><a href={repo.htmlUrl} target="_blank" rel="noreferrer" className="repo-name">{repo.name}<ExternalLink size={13}/></a><p>{repo.description || 'No description provided.'}</p><div className="repo-meta">{repo.language && <span><i style={{background:COLORS[data.charts.languageBreakdown.findIndex(x=>x.language===repo.language)%COLORS.length] || '#8490a9'}}/>{repo.language}</span>}<span><Star size={13}/>{number(repo.stars)}</span><span><GitFork size={13}/>{number(repo.forks)}</span><span><CircleDot size={13}/>{number(repo.openIssues)} issues</span></div></div><div className="repo-updated">Updated {date(repo.updatedAt)}</div></article>)}</div>
          <div className="pagination"><span>Showing {data.repos.length} repositories</span><div><button disabled={page<=1 || loading} onClick={()=>changePage(page-1)}><ArrowDown size={14}/> Previous</button><span>{page}</span><button disabled={!data.pagination.hasNextPage || loading} onClick={()=>changePage(page+1)}>Next <ArrowUp size={14}/></button></div></div>
        </section>
      </>}
      <footer className="footer"><span>ORBIT ANALYTICS</span><span>Data from GitHub REST API · Cache TTL 60s · fallback up to 15 min · {lastLoaded ? `Last fetched ${lastLoaded}` : 'Awaiting query'}</span></footer>
    </main>
  </div>;
}

function Metric({icon,label,value,note}:{icon:React.ReactNode;label:string;value:string;note:string}) {
  return <div className="metric-card"><div className="metric-top"><span>{label}</span><div>{icon}</div></div><strong>{value}</strong><small>{note}</small></div>;
}
function EmptyChart(){return <div className="empty-chart"><Zap size={20}/>No language or activity data on this page yet.</div>}
