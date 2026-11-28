import { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';

const tok = () => localStorage.getItem('t');
async function api(path, options = {}) {
  const form = options.body instanceof FormData;
  const response = await fetch('/api' + path, {
    method: options.method,
    headers: { ...(form || !options.body ? {} : { 'Content-Type': 'application/json' }), ...(tok() ? { Authorization: 'Bearer ' + tok() } : {}) },
    body: form || !options.body ? options.body : JSON.stringify(options.body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}
const fmt = seconds => seconds ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : '';
const navItems = [
  { id: 'home', icon: '⌂', label: 'Home' },
  { id: 'mine', icon: '▣', label: 'Your videos', auth: true },
  { id: 'later', icon: '◷', label: 'Watch later', auth: true },
];

export default function App() {
  const [page, setPage] = useState({ p: 'home' });
  const [user, setUser] = useState(localStorage.getItem('n'));
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [search, setSearch] = useState('');
  const go = (p, id) => { setPage({ p, id }); window.scrollTo(0, 0); };
  const logout = () => { localStorage.clear(); setUser(null); go('home'); };
  const home = ['home', 'mine', 'later'].includes(page.p);
  return <div className={`app-shell ${sidebarOpen ? '' : 'sidebar-collapsed'}`}>
    <header className="topbar">
      <div className="brand-group">
        <button className="icon-button menu-button" aria-label="Toggle sidebar" onClick={() => setSidebarOpen(!sidebarOpen)}>☰</button>
        <button className="brand" onClick={() => go('home')}><span className="brand-mark">▶</span><span>stream<span className="brand-light">tube</span></span></button>
      </div>
      <form className="search-bar" onSubmit={e => e.preventDefault()}><input aria-label="Search videos" placeholder="Search videos" value={search} onChange={e => setSearch(e.target.value)} /><button aria-label="Search">⌕</button></form>
      <div className="top-actions">{user ? <><button className="upload-button" onClick={() => go('upload')}><span>＋</span> Create</button><button className="avatar" title={user}>{user.slice(0, 1).toUpperCase()}</button></> : <button className="login-button" onClick={() => go('auth')}>Sign in</button>}</div>
    </header>
    <aside className="sidebar">
      <div className="side-section">{navItems.filter(item => !item.auth || user).map(item => <button key={item.id} className={`side-link ${page.p === item.id ? 'active' : ''}`} onClick={() => go(item.id)}><span className="side-icon">{item.icon}</span><span>{item.label}</span></button>)}</div>
      <div className="side-divider" />
      <div className="side-note"><strong>Your space</strong><p>Sign in to save videos, leave comments, and share your own.</p>{!user && <button onClick={() => go('auth')}>Sign in</button>}</div>
      {user && <><div className="side-divider" /><button className="side-link" onClick={logout}><span className="side-icon">↪</span><span>Sign out</span></button></>}
      <div className="sidebar-footer">A little something to watch.<br />© StreamTube</div>
    </aside>
    <main className="main-content">
      {home && <Grid key={page.p} path={page.p === 'mine' ? '/videos?mine=1' : page.p === 'later' ? '/watchlater' : '/videos'} open={id => go('watch', id)} showStatus={page.p === 'mine'} title={page.p === 'mine' ? 'Your videos' : page.p === 'later' ? 'Watch later' : 'Discover'} search={page.p === 'home' ? search : ''} />}
      {page.p === 'watch' && <Watch key={page.id} id={page.id} />}
      {page.p === 'upload' && <Upload done={() => go('mine')} />}
      {page.p === 'auth' && <Auth done={name => { setUser(name); go('home'); }} />}
    </main>
  </div>;
}

function Grid({ path, open, showStatus, title, search }) {
  const [videos, setVideos] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { let active = true; api(path).then(data => { if (active) setVideos(data); }).catch(err => { if (active) { setError(err.message); setVideos([]); } }); return () => { active = false; }; }, [path]);
  const filtered = videos?.filter(video => `${video.title} ${video.owner}`.toLowerCase().includes(search.toLowerCase()));
  return <section className="browse-page">
    <div className="page-heading"><div><span className="eyebrow">STREAMTUBE · VIDEO</span><h1>{title}</h1><p>{title === 'Discover' ? 'Find your next favorite video.' : title === 'Your videos' ? 'Everything you have shared, in one place.' : 'Pick up where you left off.'}</p></div></div>
    {!videos ? <div className="loading-state"><span className="loader" /> Loading videos…</div> : error ? <div className="empty-state"><span className="empty-icon">!</span><h2>We couldn't load these videos</h2><p>{error}</p></div> : !filtered.length ? <div className="empty-state"><span className="empty-icon">▷</span><h2>{search ? 'No matches found' : 'Nothing to watch yet'}</h2><p>{search ? 'Try another title or creator.' : title === 'Discover' ? 'Videos will show up here once they are ready.' : 'Videos you save or upload will appear here.'}</p></div> : <div className="video-grid">{filtered.map(video => <article className={`video-card ${video.status === 'ready' ? '' : 'unavailable'}`} key={video.id} onClick={() => video.status === 'ready' && open(video.id)}>
      <div className="thumbnail">{video.thumbnailUrl ? <img src={video.thumbnailUrl} alt="" /> : <div className="thumbnail-placeholder"><span>▶</span></div>}{video.durationSec > 0 && <span className="duration">{fmt(video.durationSec)}</span>}</div>
      <div className="video-info"><div className="channel-avatar">{(video.owner || 'S').slice(0, 1).toUpperCase()}</div><div className="video-copy"><h2>{video.title}</h2><p className="video-owner">{video.owner}</p><p className="video-meta">{video.viewCount} views{video.durationSec ? ` · ${fmt(video.durationSec)}` : ''}</p>{showStatus && <p className="status-label">{video.status === 'processing' ? `Processing · ${video.progress || 0}%` : `Status · ${video.status}`}</p>}</div><button className="card-more" aria-label="More options" onClick={e => e.stopPropagation()}>⋮</button></div>
    </article>)}</div>}
  </section>;
}

function Player({ src }) {
  const ref = useRef(null), hls = useRef(null), [levels, setLevels] = useState([]);
  useEffect(() => { const element = ref.current; if (!element) return; if (Hls.isSupported()) { const instance = hls.current = new Hls(); instance.loadSource(src); instance.attachMedia(element); instance.on(Hls.Events.MANIFEST_PARSED, () => setLevels(instance.levels.map(level => level.height))); return () => instance.destroy(); } element.src = src; }, [src]);
  return <><video ref={ref} controls autoPlay className="video-player" />{levels.length > 0 && <div className="quality-row"><span>Quality</span><select onChange={e => { hls.current.currentLevel = +e.target.value; }}><option value={-1}>Auto</option>{levels.map((height, index) => <option key={index} value={index}>{height}p</option>)}</select></div>}</>;
}

function Watch({ id }) {
  const [video, setVideo] = useState(null), [comments, setComments] = useState([]), [text, setText] = useState(''), [saved, setSaved] = useState(false), [error, setError] = useState('');
  useEffect(() => { let active = true; api('/videos/' + id).then(data => { if (active) setVideo(data); }).catch(err => setError(err.message)); api(`/videos/${id}/comments`).then(data => { if (active) setComments(data); }).catch(() => {}); api(`/videos/${id}/view`, { method: 'POST' }).catch(() => {}); if (tok()) api('/watchlater/ids').then(items => { if (active) setSaved(items.includes(id)); }).catch(() => {}); return () => { active = false; }; }, [id]);
  const needLogin = () => { if (tok()) return true; setError('Please sign in to do that.'); return false; };
  const like = async () => { if (!needLogin()) return; try { const result = await api(`/videos/${id}/like`, { method: 'POST' }); setVideo({ ...video, liked: result.liked, likeCount: result.likeCount }); } catch (err) { setError(err.message); } };
  const save = async () => { if (!needLogin()) return; try { setSaved((await api('/watchlater/' + id, { method: 'POST' })).saved); } catch (err) { setError(err.message); } };
  const send = async () => { if (!needLogin() || !text.trim()) return; try { const comment = await api(`/videos/${id}/comments`, { method: 'POST', body: { body: text } }); setComments([comment, ...comments]); setText(''); } catch (err) { setError(err.message); } };
  if (!video) return <div className="watch-page">{error ? <div className="empty-state"><h2>Video unavailable</h2><p>{error}</p></div> : <div className="loading-state"><span className="loader" /> Loading video…</div>}</div>;
  return <div className="watch-page"><Player src={video.hlsMasterUrl} /><h1 className="watch-title">{video.title}</h1><div className="watch-toolbar"><div className="channel-detail"><div className="channel-avatar large">{(video.owner || 'S').slice(0, 1).toUpperCase()}</div><div><strong>{video.owner}</strong><span>{video.viewCount} views</span></div></div><div className="watch-actions"><button className={video.liked ? 'selected' : ''} onClick={like}>♡ <span>{video.likeCount}</span></button><button className={saved ? 'selected' : ''} onClick={save}>{saved ? '✓ Saved' : '◷ Save'}</button></div></div>
    <div className="description-box"><span>{video.viewCount} views</span><p>{video.description || 'No description provided.'}</p></div>{error && <p className="inline-error">{error}</p>}
    <section className="comments-section"><h2>{comments.length} comments</h2><div className="comment-compose"><div className="channel-avatar">{(localStorage.getItem('n') || 'Y').slice(0, 1).toUpperCase()}</div><div className="comment-field"><input value={text} onChange={e => setText(e.target.value)} placeholder="Add a comment…" onKeyDown={e => e.key === 'Enter' && send()} /><button onClick={send}>Comment</button></div></div>{comments.map(comment => <article className="comment" key={comment._id}><div className="channel-avatar">{(comment.user?.name || '?').slice(0, 1).toUpperCase()}</div><div><strong>{comment.user?.name || 'Viewer'}</strong><span className="comment-date">{new Date(comment.createdAt).toLocaleString()}</span><p>{comment.body}</p></div></article>)}</section>
  </div>;
}

function Upload({ done }) {
  const [file, setFile] = useState(null), [title, setTitle] = useState(''), [description, setDescription] = useState(''), [message, setMessage] = useState(''), [id, setId] = useState(null);
  useEffect(() => { if (!id) return; const interval = setInterval(async () => { try { const status = await api(`/videos/${id}/status`); setMessage(status.status === 'processing' ? `Preparing your video… ${status.progress}%` : status.status === 'ready' ? 'Your video is ready!' : 'Upload processing failed.'); if (status.status !== 'processing') { clearInterval(interval); if (status.status === 'ready') setTimeout(done, 1000); } } catch (err) { setMessage(err.message); clearInterval(interval); } }, 1500); return () => clearInterval(interval); }, [id]);
  const submit = async event => { event.preventDefault(); try { const form = new FormData(); form.append('title', title); form.append('description', description); form.append('video', file); setMessage('Uploading your video…'); setId((await api('/videos', { method: 'POST', body: form })).id); } catch (err) { setMessage(err.message); } };
  return <div className="form-page"><div className="form-heading"><span className="eyebrow">CREATE ON STREAMTUBE</span><h1>Upload a video</h1><p>Share something worth watching.</p></div><form className="form-card" onSubmit={submit}><label className="file-drop"><span className="upload-icon">↑</span><strong>{file ? file.name : 'Choose a video to upload'}</strong><span>{file ? 'Ready to upload' : 'MP4, MOV, or another video format'}</span><input type="file" accept="video/*" onChange={e => setFile(e.target.files[0])} /></label><label className="field-label">Video title<input required placeholder="Give your video a title" value={title} onChange={e => setTitle(e.target.value)} /></label><label className="field-label">Description<textarea rows="5" placeholder="Tell viewers what your video is about" value={description} onChange={e => setDescription(e.target.value)} /></label><button className="primary-button" disabled={!file || !!id}>{id ? 'Uploading…' : 'Upload video'}</button>{message && <p className="form-message">{message}</p>}</form></div>;
}

function Auth({ done }) {
  const [register, setRegister] = useState(false), [values, setValues] = useState({}), [error, setError] = useState('');
  const update = key => event => setValues({ ...values, [key]: event.target.value });
  const submit = async event => { event.preventDefault(); try { const result = await api(register ? '/auth/register' : '/auth/login', { method: 'POST', body: values }); localStorage.setItem('t', result.token); localStorage.setItem('n', result.name); done(result.name); } catch (err) { setError(err.message); } };
  return <div className="auth-page"><form className="auth-card" onSubmit={submit}><div className="auth-mark">▶</div><span className="eyebrow">WELCOME TO STREAMTUBE</span><h1>{register ? 'Create your account' : 'Good to see you'}</h1><p>{register ? 'Join the community and start sharing.' : 'Sign in to continue to your account.'}</p>{register && <label className="field-label">Name<input required placeholder="Your name" onChange={update('name')} /></label>}<label className="field-label">Email<input required type="email" placeholder="you@example.com" onChange={update('email')} /></label><label className="field-label">Password<input required type="password" placeholder="Your password" onChange={update('password')} /></label><button className="primary-button">{register ? 'Create account' : 'Sign in'}</button>{error && <p className="inline-error">{error}</p>}<button type="button" className="text-button" onClick={() => { setRegister(!register); setError(''); }}>{register ? 'Already have an account? Sign in' : 'New to StreamTube? Create an account'}</button></form></div>;
}
