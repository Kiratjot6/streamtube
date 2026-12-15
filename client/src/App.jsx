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
  { id: 'home', icon: 'home', label: 'Home' },
  { id: 'mine', icon: 'library', label: 'Your videos', auth: true },
  { id: 'later', icon: 'clock', label: 'Watch later', auth: true },
  { id: 'history', icon: 'clock', label: 'Watch history', auth: true },
  { id: 'profile', icon: 'library', label: 'Profile', auth: true },
  { id: 'playlists', icon: 'library', label: 'Playlists', auth: true },
  { id: 'memberships', icon: 'library', label: 'Subscriptions', auth: true },
];

function Icon({ name, size = 20 }) {
  const paths = {
    menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
    search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
    home: <><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-6v-7h-4v7H4a1 1 0 0 1-1-1z"/></>,
    library: <><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 4v16M12 8h5M12 12h5M12 16h5"/></>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    plus: <><path d="M12 5v14M5 12h14"/></>,
    logout: <><path d="M10 17l5-5-5-5M15 12H3"/><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6"/></>,
    more: <><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
    upload: <><path d="M12 16V4m-5 5 5-5 5 5"/><path d="M4 16v4h16v-4"/></>,
  };
  return <svg className="ui-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

export default function App() {
  const [page, setPage] = useState({ p: 'home' });
  const [user, setUser] = useState(localStorage.getItem('n'));
  const [avatar, setAvatar] = useState(() => localStorage.getItem('a') || '');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [search, setSearch] = useState('');
  const billingNotice = new URLSearchParams(window.location.search).get('billing');
  const go = (p, id) => { setPage({ p, id }); window.scrollTo(0, 0); };
  const logout = () => { localStorage.clear(); setUser(null); go('home'); };
  const updateProfile = profile => { setUser(profile.name); setAvatar(profile.avatarUrl || ''); localStorage.setItem('n', profile.name); if(profile.avatarUrl)localStorage.setItem('a',profile.avatarUrl);else localStorage.removeItem('a'); };
  const home = ['home', 'mine', 'later'].includes(page.p);
  return <div className={`app-shell ${sidebarOpen ? '' : 'sidebar-collapsed'}`}>
    <header className="topbar">
      <div className="brand-group">
        <button className="icon-button menu-button" aria-label="Toggle sidebar" onClick={() => setSidebarOpen(!sidebarOpen)}><Icon name="menu" size={19} /></button>
        <button className="brand" onClick={() => go('home')} aria-label="StreamTube home"><span className="brand-mark"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 5.8c0-.8.9-1.3 1.6-.9l9.1 5.2a1.1 1.1 0 0 1 0 1.9l-9.1 5.2c-.7.4-1.6-.1-1.6-.9V5.8Z" fill="currentColor"/></svg></span><span className="brand-word">stream<span className="brand-light">tube</span></span></button>
      </div>
      <form className="search-bar" onSubmit={e => e.preventDefault()}><input aria-label="Search videos" placeholder="Search videos" value={search} onChange={e => setSearch(e.target.value)} /><button aria-label="Search"><Icon name="search" size={20} /></button></form>
      <div className="top-actions">{user ? <><button className="upload-button" onClick={() => go('upload')}><Icon name="plus" size={16} /> Create</button><button className="avatar" title={user} aria-label="Open profile" onClick={() => go('profile')}>{avatar?<img src={avatar} alt=""/>:user.slice(0, 1).toUpperCase()}</button></> : <button className="login-button" onClick={() => go('auth')}>Sign in</button>}</div>
    </header>
    <aside className="sidebar">
      <div className="side-section">{navItems.filter(item => !item.auth || user).map(item => <button key={item.id} className={`side-link ${page.p === item.id ? 'active' : ''}`} onClick={() => go(item.id)}><span className="side-icon"><Icon name={item.icon} /></span><span>{item.label}</span></button>)}</div>
      <div className="side-divider" />
      <div className="side-note"><strong>Your space</strong><p>Sign in to save videos, leave comments, and share your own.</p>{!user && <button onClick={() => go('auth')}>Sign in</button>}</div>
      {user && <><div className="side-divider" /><button className="side-link" onClick={logout}><span className="side-icon"><Icon name="logout" /></span><span>Sign out</span></button></>}
      <div className="sidebar-footer">A little something to watch.<br />&copy; StreamTube</div>
    </aside>
    <main className="main-content">
      {billingNotice === 'success' && <p className="billing-notice">Checkout completed. Stripe is confirming your test subscription now.</p>}
      {billingNotice === 'cancelled' && <p className="billing-notice">Checkout was cancelled. You have not been charged.</p>}
      {home && <Grid key={page.p} path={page.p === 'mine' ? '/videos?mine=1' : page.p === 'later' ? '/watchlater' : '/videos'} open={id => go('watch', id)} openChannel={id=>go('channel',id)} create={() => go('upload')} showStatus={page.p === 'mine'} title={page.p === 'mine' ? 'Your videos' : page.p === 'later' ? 'Watch later' : 'Discover'} search={page.p === 'home' ? search : ''} />}
      {page.p === 'watch' && <Watch key={page.id} id={page.id} onNext={id => go('watch', id)} onChannel={id=>go('channel',id)} />}
      {page.p === 'channel' && <ChannelPage key={page.id} id={page.id} openVideo={id => go('watch',id)} onEditProfile={() => go('profile')} />}
      {page.p === 'upload' && <Upload done={() => go('mine')} />}
      {page.p === 'history' && <WatchHistory open={id => go('watch', id)} />}
      {page.p === 'profile' && <Profile onUpdated={updateProfile} onVisitChannel={()=>go('channel',localStorage.getItem('uid'))} />}
      {page.p === 'playlists' && <Playlists open={id => go('watch', id)} />}
      {page.p === 'memberships' && <Memberships />}
      {page.p === 'auth' && <Auth done={name => { setUser(name); go('profile'); }} />}
    </main>
  </div>;
}

function Grid({ path, open, openChannel, create, showStatus, title, search }) {
  const [videos, setVideos] = useState(null);
  const [error, setError] = useState('');
  const [continueItems, setContinueItems] = useState([]);
  const [continueError, setContinueError] = useState('');
  const [sort, setSort] = useState('all');
  useEffect(() => { let active = true; api(path).then(data => { if (active) setVideos(data); }).catch(err => { if (active) { setError(err.message); setVideos([]); } }); return () => { active = false; }; }, [path]);
  useEffect(() => {
    let active = true;
    if (title !== 'Discover' || !tok()) return () => { active = false; };
    api('/continue-watching').then(data => { if (active) setContinueItems(data.filter(item => item.video.canWatch)); }).catch(err => { if (active) setContinueError(err.message); });
    return () => { active = false; };
  }, [title]);
  const matching = videos?.filter(video => `${video.title} ${video.owner}`.toLowerCase().includes(search.toLowerCase()));
  const filtered = matching && [...matching].sort((a, b) => sort === 'popular' ? (b.viewCount || 0) - (a.viewCount || 0) : sort === 'newest' ? new Date(b.publishedAt || 0) - new Date(a.publishedAt || 0) : 0);
  return <section className="browse-page">
    {title === 'Discover' ? <><div className="welcome-hero"><div className="hero-copy"><span className="eyebrow">YOUR NEXT FAVORITE STARTS HERE</span><h1>Good videos.<br/><span>Good vibes.</span></h1><p>Find something worth watching, or share a little something of your own.</p><button className="hero-button" onClick={create}>+&nbsp; Share a video</button></div><div className="hero-art" aria-hidden="true"><span className="hero-orbit orbit-one"/><span className="hero-orbit orbit-two"/><span className="hero-play">▶</span><span className="hero-spark spark-one">✦</span><span className="hero-spark spark-two">✦</span></div></div><div className="discover-heading"><div><span className="eyebrow">THE COMMUNITY FEED</span><h2>Explore videos</h2><p>{videos?.length ? `${videos.length} videos to explore` : 'Your feed is ready for its first video'}</p></div><div className="filter-chips" aria-label="Sort videos">{[['all','For you'],['popular','Popular'],['newest','Latest']].map(([id,label])=><button key={id} className={sort===id?'selected':''} onClick={()=>setSort(id)}>{label}</button>)}</div></div></> : <div className="page-heading"><div><span className="eyebrow">STREAMTUBE · VIDEO</span><h1>{title}</h1><p>{title === 'Your videos' ? 'Everything you have shared, in one place.' : 'Pick up where you left off.'}</p></div></div>}
    {title === 'Discover' && continueItems.length > 0 && <section className="continue-section"><div className="discover-heading"><div><span className="eyebrow">PICK UP WHERE YOU LEFT OFF</span><h2>Continue watching</h2></div></div><div className="continue-grid">{continueItems.map(item => <article key={item.video.id} className="continue-card" onClick={() => open(item.video.id)}><div className="thumbnail">{item.video.thumbnailUrl ? <img src={item.video.thumbnailUrl} alt="" /> : <div className="thumbnail-placeholder"><Icon name="upload" size={24} /></div>}<span className="duration">{fmt(item.positionSec)} / {fmt(item.video.durationSec)}</span></div><div className="continue-progress"><span style={{ width: `${item.video.durationSec ? Math.min(100, item.positionSec / item.video.durationSec * 100) : 0}%` }} /></div><h3>{item.video.title}</h3><p>{item.video.owner}</p></article>)}</div></section>}
    {continueError && <p className="inline-error">{continueError}</p>}
    {!videos ? <div className="loading-state"><span className="loader" /> Loading videos...</div> : error ? <div className="empty-state"><span className="empty-icon">!</span><h2>We couldn't load these videos</h2><p>{error}</p></div> : !filtered.length ? <div className="empty-state"><span className="empty-icon"><Icon name="library" size={24} /></span><h2>{search ? 'No matches found' : 'Nothing to watch yet'}</h2><p>{search ? 'Try another title or creator.' : title === 'Discover' ? 'Be the first to share a video and bring this feed to life.' : 'Videos you save or upload will appear here.'}</p>{title === 'Discover' && !search && <button className="primary-button empty-action" onClick={create}>Upload the first video</button>}</div> : <div className="video-grid">{filtered.map(video => <article className={`video-card ${video.status === 'ready' ? '' : 'unavailable'}`} key={video.id} onClick={() => video.status === 'ready' && open(video.id)}>
      <div className="thumbnail">{video.thumbnailUrl ? <img src={video.thumbnailUrl} alt="" /> : <div className="thumbnail-placeholder"><Icon name="upload" size={24} /></div>}{video.isPremium && <span className="duration premium-badge">PREMIUM</span>}{video.durationSec > 0 && <span className="duration">{fmt(video.durationSec)}</span>}</div>
      <div className="video-info"><button className="channel-avatar channel-avatar-button" aria-label={`Visit ${video.owner}'s channel`} onClick={event=>{event.stopPropagation();openChannel(video.ownerId);}}>{(video.owner || 'S').slice(0, 1).toUpperCase()}</button><div className="video-copy"><h2>{video.title}</h2><button className="video-owner channel-text-link" onClick={event=>{event.stopPropagation();openChannel(video.ownerId);}}>{video.owner}</button><p className="video-meta">{video.viewCount} views{video.durationSec ? ` · ${fmt(video.durationSec)}` : ''}</p>{showStatus && <p className="status-label">{video.status === 'processing' ? `Processing · ${video.progress || 0}%` : `Status · ${video.status}`}</p>}</div><button className="card-more" aria-label="More options" onClick={e => e.stopPropagation()}><Icon name="more" size={18} /></button></div>
    </article>)}</div>}
  </section>;
}

function ChannelPage({id,openVideo,onEditProfile}) {
  const [data,setData]=useState(null),[error,setError]=useState(''),[actionError,setActionError]=useState(''),[submitting,setSubmitting]=useState(false);
  useEffect(()=>{let active=true;api(`/channels/${id}`).then(result=>{if(active)setData(result);}).catch(err=>{if(active)setError(err.message);});return()=>{active=false;};},[id]);
  const subscribe=async()=>{if(!tok()){setActionError('Sign in to subscribe to this creator.');return;}setSubmitting(true);setActionError('');try{const result=await api('/subscriptions/checkout',{method:'POST',body:{creatorId:id}});window.location.assign(result.url);}catch(err){setActionError(err.message);setSubmitting(false);}};
  if(error)return <section className="browse-page"><div className="empty-state"><h2>Channel unavailable</h2><p>{error}</p></div></section>;
  if(!data)return <div className="loading-state"><span className="loader"/>Loading channel...</div>;
  const {channel,videos,isOwner}=data;
  return <section className="browse-page channel-page">
    <header className="channel-header">
      <div className="channel-profile-avatar">{channel.avatarUrl?<img src={channel.avatarUrl} alt=""/>:channel.name.slice(0,1).toUpperCase()}</div>
      <div className="channel-profile-copy"><span className="eyebrow">CREATOR CHANNEL</span><h1>{channel.name}</h1><p>{channel.bio||'Welcome to my StreamTube channel.'}</p><div className="channel-stats">{channel.videoCount} videos <span>·</span> Joined {new Date(channel.joinedAt).toLocaleDateString(undefined,{month:'long',year:'numeric'})}</div></div>
      <aside className="channel-membership"><span className="eyebrow">CHANNEL MEMBERSHIP</span>{channel.monthlyPriceCents>0?<><strong>${(channel.monthlyPriceCents/100).toFixed(2)}<small> / month</small></strong><p>Unlock this creator’s premium videos.</p>{data.isSubscribed?<div className="channel-subscribed">✓ You’re subscribed</div>:!isOwner&&<button className="primary-button" onClick={subscribe} disabled={submitting}>{submitting?'Opening checkout...':'Subscribe to channel'}</button>}</>:<><strong>Free channel</strong><p>Enjoy the creator’s public uploads.</p></>}{actionError&&<p className="inline-error">{actionError}</p>}{isOwner&&<button className="channel-edit-button" onClick={onEditProfile}>Edit channel profile</button>}</aside>
    </header>
    <div className="channel-videos-heading"><div><span className="eyebrow">FROM THIS CREATOR</span><h2>Videos</h2></div></div>
    {videos.length?<div className="video-grid">{videos.map(video=><article className="video-card" key={video.id} onClick={()=>openVideo(video.id)}><div className="thumbnail">{video.thumbnailUrl?<img src={video.thumbnailUrl} alt=""/>:<div className="thumbnail-placeholder"><Icon name="upload" size={24}/></div>}{video.isPremium&&<span className="duration premium-badge">PREMIUM</span>}{video.durationSec>0&&<span className="duration">{fmt(video.durationSec)}</span>}</div><div className="video-info"><div className="channel-avatar">{channel.name.slice(0,1).toUpperCase()}</div><div className="video-copy"><h2>{video.title}</h2><p className="video-meta">{video.viewCount} views</p>{video.isPremium&&!video.canWatch&&<p className="status-label">Subscribers only</p>}</div></div></article>)}</div>:<div className="empty-state"><h2>No videos yet</h2><p>Published videos from this creator will appear here.</p></div>}
  </section>;
}

function Player({ src, captionsUrl, startAt, onProgress, onNext, hasNext }) {
  const ref = useRef(null), hls = useRef(null), [levels, setLevels] = useState([]);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (Hls.isSupported()) {
      const instance = hls.current = new Hls();
      instance.loadSource(src);
      instance.attachMedia(element);
      instance.on(Hls.Events.MANIFEST_PARSED, () => setLevels(instance.levels.map(level => level.height)));
      return () => instance.destroy();
    }
    element.src = src;
  }, [src]);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const seek = () => { if (startAt > 0) element.currentTime = startAt; };
    element.addEventListener('loadedmetadata', seek, { once: true });
    if (element.readyState >= 1) seek();
    return () => element.removeEventListener('loadedmetadata', seek);
  }, [startAt, src]);
  return <><video ref={ref} controls autoPlay className="video-player" onPlay={event => onProgress(event.currentTarget.currentTime, true)} onTimeUpdate={event => onProgress(event.currentTarget.currentTime)} onPause={event => onProgress(event.currentTarget.currentTime, true)} onEnded={() => { onProgress(0, true); if (hasNext) onNext(); }}>
    {captionsUrl && <track kind="subtitles" src={captionsUrl} srcLang="en" label="Captions" />}
  </video><div className="quality-row"><label>Speed <select defaultValue="1" onChange={event => { if (ref.current) ref.current.playbackRate = Number(event.target.value); }}><option value="0.5">0.5×</option><option value="0.75">0.75×</option><option value="1">Normal</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="2">2×</option></select></label>{levels.length > 0 && <label>Quality <select onChange={e => { hls.current.currentLevel = +e.target.value; }}><option value={-1}>Auto</option>{levels.map((height, index) => <option key={index} value={index}>{height}p</option>)}</select></label>}{hasNext && <span>Next video plays automatically</span>}</div></>;
}

function Watch({ id, onNext, onChannel }) {
  const [video, setVideo] = useState(null), [comments, setComments] = useState([]), [text, setText] = useState(''), [saved, setSaved] = useState(false), [error, setError] = useState('');
  const [resumePosition, setResumePosition] = useState(0), [progressLoaded, setProgressLoaded] = useState(!tok()), [nextId, setNextId] = useState(null);
  const [replyId, setReplyId] = useState(null), [replyText, setReplyText] = useState(''), [editId, setEditId] = useState(null), [editText, setEditText] = useState('');
  const lastSavedPosition = useRef(0);
  useEffect(() => {
    let active = true;
    setVideo(null);setProgressLoaded(!tok());setResumePosition(0);lastSavedPosition.current=0;
    api('/videos/' + id).then(data => {
      if (!active) return;
      setVideo(data);
      if (!tok() || !data.canWatch) setProgressLoaded(true);
      else api(`/videos/${id}/progress`).then(progress => {
        if (active) { setResumePosition(progress.positionSec);lastSavedPosition.current=progress.positionSec;setProgressLoaded(true); }
      }).catch(err => { if (active) { setError(err.message);setProgressLoaded(true); } });
    }).catch(err => { if (active) setError(err.message); });
    api(`/videos/${id}/comments`).then(data => { if (active) setComments(data); }).catch(err => { if (active) setError(err.message); });
    api('/videos').then(items => {
      if (!active) return;
      const playable=items.filter(item=>item.canWatch&&item.id!==id);
      const currentIndex=items.findIndex(item=>item.id===id);
      setNextId(currentIndex>=0 ? items.slice(currentIndex+1).find(item=>item.canWatch)?.id||null : playable[0]?.id||null);
    }).catch(err => { if (active) setError(err.message); });
    api(`/videos/${id}/view`, { method: 'POST' }).catch(err => { if (active) setError(err.message); });
    if (tok()) api('/watchlater/ids').then(items => { if (active) setSaved(items.includes(id)); }).catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [id]);
  const needLogin = () => { if (tok()) return true; setError('Please sign in to do that.'); return false; };
  const savePlayback = async (position, force = false) => {
    if (!tok() || !video?.canWatch || (!force && Math.abs(position-lastSavedPosition.current)<10)) return;
    lastSavedPosition.current=position;
    try { await api(`/videos/${id}/progress`, { method: 'PUT', body: { positionSec: position } }); }
    catch (err) { setError(err.message); }
  };
  const like = async () => { if (!needLogin()) return; try { const result = await api(`/videos/${id}/like`, { method: 'POST' }); setVideo({ ...video, liked: result.liked, likeCount: result.likeCount }); } catch (err) { setError(err.message); } };
  const save = async () => { if (!needLogin()) return; try { setSaved((await api('/watchlater/' + id, { method: 'POST' })).saved); } catch (err) { setError(err.message); } };
  const send = async (body=text, parentCommentId=null) => {
    if (!needLogin() || !body.trim()) return;
    try { const comment = await api(`/videos/${id}/comments`, { method: 'POST', body: { body, parentCommentId } }); setComments(current => [...current, comment]); setText('');setReplyText('');setReplyId(null); }
    catch (err) { setError(err.message); }
  };
  const likeComment = async comment => {
    if (!needLogin()) return;
    try {
      const result=await api(`/comments/${comment._id}/like`,{method:'POST'});
      setComments(current=>current.map(item=>item._id===comment._id?{...item,liked:result.liked,likeCount:result.likeCount}:item));
    } catch(err) { setError(err.message); }
  };
  const editComment = async comment => {
    try {
      const updated=await api(`/comments/${comment._id}`,{method:'PATCH',body:{body:editText}});
      setComments(current=>current.map(item=>item._id===comment._id?{...item,...updated}:item));setEditId(null);setEditText('');
    } catch(err) { setError(err.message); }
  };
  const deleteComment = async comment => {
    try {
      await api(`/comments/${comment._id}`,{method:'DELETE'});
      setComments(current=>current.filter(item=>item._id!==comment._id&&item.parentComment!==comment._id));
    } catch(err) { setError(err.message); }
  };
  if (!video) return <div className="watch-page">{error ? <div className="empty-state"><h2>Video unavailable</h2><p>{error}</p></div> : <div className="loading-state"><span className="loader" /> Loading video...</div>}</div>;
  const subscribe = async () => { if (!tok()) { setError('Sign in to subscribe to this creator.'); return; } try { const result = await api('/subscriptions/checkout',{method:'POST',body:{creatorId:video.ownerId}}); window.location.assign(result.url); } catch(err) { setError(err.message); } };
  const commentsFor = parentId => comments.filter(comment => String(comment.parentComment||'')===String(parentId||''));
  const renderComment = comment => <article className="comment" key={comment._id}>
    <div className="channel-avatar">{(comment.user?.name || '?').slice(0, 1).toUpperCase()}</div><div className="comment-content">
      <strong>{comment.user?.name || 'Viewer'}</strong><span className="comment-date">{new Date(comment.createdAt).toLocaleString()}</span>
      {editId===comment._id?<div className="comment-field"><input value={editText} onChange={event=>setEditText(event.target.value)}/><button onClick={()=>editComment(comment)}>Save</button><button onClick={()=>setEditId(null)}>Cancel</button></div>:<p>{comment.body}</p>}
      <div className="comment-actions"><button className={comment.liked?'selected':''} onClick={()=>likeComment(comment)}>♥ {comment.likeCount||0}</button>{!comment.parentComment&&<button onClick={()=>{setReplyId(replyId===comment._id?null:comment._id);setReplyText('');}}>Reply</button>}{comment.isOwner&&<><button onClick={()=>{setEditId(comment._id);setEditText(comment.body);}}>Edit</button><button onClick={()=>deleteComment(comment)}>Delete</button></>}</div>
      {replyId===comment._id&&<div className="comment-field reply-compose"><input value={replyText} onChange={event=>setReplyText(event.target.value)} placeholder="Write a reply..." onKeyDown={event=>event.key==='Enter'&&send(replyText,comment._id)}/><button onClick={()=>send(replyText,comment._id)}>Reply</button></div>}
      {commentsFor(comment._id).map(renderComment)}
    </div>
  </article>;
  return <div className="watch-page">{video.canWatch ? progressLoaded ? <Player src={video.hlsMasterUrl} captionsUrl={video.captionsUrl} startAt={resumePosition} onProgress={savePlayback} onNext={()=>onNext(nextId)} hasNext={!!nextId}/> : <div className="loading-state"><span className="loader"/>Restoring playback...</div> : <div className="premium-gate"><span className="premium-crown">✦</span><h2>Members only</h2><p>Subscribe to {video.owner} to watch this video and their other premium videos.</p><button className="primary-button" onClick={subscribe}>Subscribe · ${(video.monthlyPriceCents/100).toFixed(2)}/month</button></div>}<h1 className="watch-title">{video.title}</h1><div className="watch-toolbar"><button className="channel-detail channel-detail-button" onClick={()=>onChannel(video.ownerId)}><div className="channel-avatar large">{(video.owner || 'S').slice(0, 1).toUpperCase()}</div><div><strong>{video.owner}</strong><span>{video.viewCount} views · View channel</span></div></button><div className="watch-actions"><button className={video.liked ? 'selected' : ''} onClick={like}><span aria-hidden="true">♥</span> <span>{video.likeCount}</span></button><button className={saved ? 'selected' : ''} onClick={save}>{saved ? '✓ Saved' : 'Save for later'}</button><PlaylistPicker videoId={id}/></div></div>
    <div className="description-box"><span>{video.viewCount} views</span><p>{video.description || 'No description provided.'}</p></div>{error && <p className="inline-error">{error}</p>}
    <section className="comments-section"><h2>{comments.length} comments</h2><div className="comment-compose"><div className="channel-avatar">{(localStorage.getItem('n') || 'Y').slice(0, 1).toUpperCase()}</div><div className="comment-field"><input value={text} onChange={e => setText(e.target.value)} placeholder="Add a comment..." onKeyDown={e => e.key === 'Enter' && send()} /><button onClick={()=>send()}>Comment</button></div></div>{commentsFor(null).map(renderComment)}</section>
  </div>;
}

function PlaylistPicker({ videoId }) {
  const [open,setOpen]=useState(false),[items,setItems]=useState([]),[message,setMessage]=useState('');
  const load=async()=>{if(!tok()){setMessage('Sign in to manage playlists.');return;}try{setItems(await api('/playlists'));setOpen(value=>!value);setMessage('');}catch(err){setMessage(err.message);}};
  const add=async playlist=>{try{await api(`/playlists/${playlist.id}/videos`,{method:'POST',body:{videoId}});setMessage(`Added to ${playlist.name}.`);}catch(err){setMessage(err.message);}};
  return <div className="playlist-picker"><button onClick={load}>Add to playlist</button>{open&&<div className="playlist-menu">{items.length?items.map(item=><button key={item.id} onClick={()=>add(item)}>{item.name}</button>):<span>Create a playlist in Playlists first.</span>}</div>}{message&&<span className="picker-message">{message}</span>}</div>;
}

function WatchHistory({ open }) {
  const [items,setItems]=useState(null),[error,setError]=useState('');
  useEffect(()=>{api('/history').then(setItems).catch(err=>setError(err.message));},[]);
  return <section className="browse-page"><div className="page-heading"><div><span className="eyebrow">YOUR RECENT VIDEOS</span><h1>Watch history</h1><p>Videos you have watched, with your saved playback position.</p></div></div>{error?<p className="inline-error">{error}</p>:!items?<div className="loading-state"><span className="loader"/>Loading history...</div>:items.length?<div className="video-grid">{items.map(item=><article className="video-card" key={item.video.id} onClick={()=>open(item.video.id)}><div className="thumbnail">{item.video.thumbnailUrl?<img src={item.video.thumbnailUrl} alt=""/>:<div className="thumbnail-placeholder"><Icon name="upload" size={24}/></div>}<span className="duration">{fmt(item.positionSec)||'0:00'}</span></div><div className="video-info"><div className="video-copy"><h2>{item.video.title}</h2><p className="video-owner">{item.video.owner}</p><p className="video-meta">Watched {new Date(item.updatedAt).toLocaleDateString()}</p></div></div></article>)}</div>:<div className="empty-state"><h2>Your history is empty</h2><p>Videos you watch while signed in will appear here.</p></div>}</section>;
}

function Playlists({ open }) {
  const [items,setItems]=useState(null),[name,setName]=useState(''),[error,setError]=useState('');
  const refresh=async()=>setItems(await api('/playlists'));
  useEffect(()=>{refresh().catch(err=>setError(err.message));},[]);
  const create=async event=>{event.preventDefault();try{await api('/playlists',{method:'POST',body:{name}});setName('');await refresh();}catch(err){setError(err.message);}};
  const removeVideo=async(playlist,videoId)=>{try{await api(`/playlists/${playlist.id}/videos/${videoId}`,{method:'DELETE'});await refresh();}catch(err){setError(err.message);}};
  const removePlaylist=async playlist=>{try{await api(`/playlists/${playlist.id}`,{method:'DELETE'});await refresh();}catch(err){setError(err.message);}};
  return <section className="browse-page"><div className="page-heading"><div><span className="eyebrow">YOUR COLLECTIONS</span><h1>Playlists</h1><p>Create named lists and add videos from their watch pages.</p></div></div><form className="playlist-create" onSubmit={create}><input aria-label="Playlist name" maxLength="80" required placeholder="New playlist name" value={name} onChange={event=>setName(event.target.value)}/><button className="primary-button">Create playlist</button></form>{error&&<p className="inline-error">{error}</p>}{!items?<div className="loading-state"><span className="loader"/>Loading playlists...</div>:items.length?items.map(playlist=><section className="playlist-section" key={playlist.id}><div className="playlist-title"><h2>{playlist.name}</h2><button onClick={()=>removePlaylist(playlist)}>Delete playlist</button></div>{playlist.videos.length?<div className="playlist-videos">{playlist.videos.map(video=><article className="playlist-video" key={video.id}><button className="playlist-video-title" onClick={()=>open(video.id)}>{video.title}<span>{video.owner}</span></button><button onClick={()=>removeVideo(playlist,video.id)}>Remove</button></article>)}</div>:<p className="playlist-empty">No videos in this playlist yet.</p>}</section>):<div className="empty-state"><h2>No playlists yet</h2><p>Create a playlist, then add videos from their watch pages.</p></div>}</section>;
}

function Profile({ onUpdated, onVisitChannel }) {
  const [profile,setProfile]=useState(null),[name,setName]=useState(''),[bio,setBio]=useState(''),[avatarFile,setAvatarFile]=useState(null),[preview,setPreview]=useState(''),[error,setError]=useState(''),[message,setMessage]=useState(''),[saving,setSaving]=useState(false);
  useEffect(()=>{
    let active=true;
    api('/account/profile').then(data=>{if(active){setProfile(data);setName(data.name);setBio(data.bio);onUpdated(data);}}).catch(err=>{if(active)setError(err.message);});
    return ()=>{active=false;};
  },[]);
  useEffect(()=>{
    if(!avatarFile){setPreview('');return;}
    const url=URL.createObjectURL(avatarFile);setPreview(url);
    return ()=>URL.revokeObjectURL(url);
  },[avatarFile]);
  const submit=async event=>{
    event.preventDefault();setError('');setMessage('');setSaving(true);
    try{
      const form=new FormData();form.append('name',name);form.append('bio',bio);if(avatarFile)form.append('avatar',avatarFile);
      const updated=await api('/account/profile',{method:'PATCH',body:form});
      setProfile(updated);setName(updated.name);setBio(updated.bio);setAvatarFile(null);onUpdated(updated);setMessage('Profile saved.');
    }catch(err){setError(err.message);}finally{setSaving(false);}
  };
  if(error&&!profile)return <div className="profile-page"><div className="empty-state"><h2>Couldn't load your profile</h2><p>{error}</p></div></div>;
  if(!profile)return <div className="loading-state"><span className="loader"/>Loading profile...</div>;
  const image=preview||profile.avatarUrl;
  return <section className="profile-page"><div className="page-heading"><div><span className="eyebrow">YOUR ACCOUNT</span><h1>Edit profile</h1><p>Update how you appear to other StreamTube viewers.</p></div><button type="button" className="channel-edit-button" onClick={onVisitChannel}>View my channel</button></div><form className="profile-card" onSubmit={submit}>
    <div className="profile-avatar-row"><div className="profile-avatar-preview">{image?<img src={image} alt="Profile"/>:name.slice(0,1).toUpperCase()}</div><label className="profile-image-button">Choose profile image<input type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" onChange={event=>setAvatarFile(event.target.files?.[0]||null)}/></label><span className="form-message">JPG, PNG, or WebP; maximum 5 MB.</span></div>
    <label className="field-label">Display name<input required minLength="2" maxLength="50" value={name} onChange={event=>setName(event.target.value)}/></label>
    <label className="field-label">Email<input type="email" value={profile.email} readOnly/><span className="form-message">Email changes are unavailable until verification is configured.</span></label>
    <label className="field-label">Bio<textarea rows="5" maxLength="500" placeholder="Tell viewers a little about yourself" value={bio} onChange={event=>setBio(event.target.value)}/><span className="form-message">{bio.length}/500 characters</span></label>
    {error&&<p className="inline-error">{error}</p>}{message&&<p className="profile-success">{message}</p>}<button className="primary-button" disabled={saving}>{saving?'Saving...':'Save profile'}</button>
  </form></section>;
}

function Upload({ done }) {
  const [file, setFile] = useState(null), [captions, setCaptions] = useState(null), [title, setTitle] = useState(''), [description, setDescription] = useState(''), [message, setMessage] = useState(''), [id, setId] = useState(null), [isPremium,setIsPremium]=useState(false),[monthlyPrice,setMonthlyPrice]=useState('');
  useEffect(() => { if (!id) return; const interval = setInterval(async () => { try { const status = await api(`/videos/${id}/status`); setMessage(status.status === 'processing' ? `Preparing your video... ${status.progress}%` : status.status === 'ready' ? 'Your video is ready!' : 'Upload processing failed.'); if (status.status !== 'processing') { clearInterval(interval); if (status.status === 'ready') setTimeout(done, 1000); } } catch (err) { setMessage(err.message); clearInterval(interval); } }, 1500); return () => clearInterval(interval); }, [id]);
  const submit = async event => { event.preventDefault(); try { const price=Math.round(Number(monthlyPrice)*100); if(!Number.isFinite(price)||price<0||price>99999)throw new Error('Monthly price must be between $0.00 and $999.99.'); await api('/account/price',{method:'POST',body:{monthlyPriceCents:price}}); const form = new FormData(); form.append('title', title); form.append('description', description); form.append('isPremium',String(isPremium)); form.append('video', file); if(captions)form.append('captions',captions); setMessage('Uploading your video...'); setId((await api('/videos', { method: 'POST', body: form })).id); } catch (err) { setMessage(err.message); } };
  return <div className="form-page"><div className="form-heading"><span className="eyebrow">CREATE ON STREAMTUBE</span><h1>Upload a video</h1><p>Share something worth watching.</p></div><form className="form-card" onSubmit={submit}><label className="file-drop"><span className="upload-icon"><Icon name="upload" size={22} /></span><strong>{file ? file.name : 'Choose a video to upload'}</strong><span>{file ? 'Ready to upload' : 'MP4, MOV, or another video format'}</span><input type="file" accept="video/*" onChange={e => setFile(e.target.files[0])} /></label><label className="file-drop caption-drop"><span className="upload-icon">CC</span><strong>{captions ? captions.name : 'Add captions (optional)'}</strong><span>Choose a WebVTT (.vtt) subtitles file</span><input type="file" accept=".vtt,text/vtt" onChange={e => setCaptions(e.target.files[0])} /></label><label className="field-label">Video title<input required placeholder="Give your video a title" value={title} onChange={e => setTitle(e.target.value)} /></label><label className="field-label">Description<textarea rows="5" placeholder="Tell viewers what your video is about" value={description} onChange={e => setDescription(e.target.value)} /></label><label className="field-label">Creator subscription price (USD/month)<input required type="number" min="0" max="999.99" step="0.01" placeholder="4.99" value={monthlyPrice} onChange={e=>setMonthlyPrice(e.target.value)} /><span className="form-message">Set this to 0 if you do not want to offer subscriptions.</span></label><label className="premium-toggle"><input type="checkbox" checked={isPremium} onChange={e=>setIsPremium(e.target.checked)} /> Make this a premium video (subscribers only)</label><button className="primary-button" disabled={!file || !!id}>{id ? 'Uploading...' : 'Upload video'}</button>{message && <p className="form-message">{message}</p>}</form></div>;
}

function Memberships(){const [items,setItems]=useState(null),[error,setError]=useState('');useEffect(()=>{api('/subscriptions').then(setItems).catch(e=>setError(e.message));},[]);return <section className="browse-page"><div className="page-heading"><div><span className="eyebrow">YOUR CHANNEL MEMBERSHIPS</span><h1>Subscriptions</h1><p>Creators you support and your membership status.</p></div></div>{error?<p className="inline-error">{error}</p>:!items?<div className="loading-state">Loading subscriptions…</div>:items.length?<div className="membership-list">{items.map((item,index)=><article className="membership-card" key={item.creatorId+index}><div className="channel-avatar">{item.creator.slice(0,1).toUpperCase()}</div><div><strong>{item.creator}</strong><p>${(item.monthlyPriceCents/100).toFixed(2)} / month · {item.status}</p></div></article>)}</div>:<div className="empty-state"><h2>No subscriptions yet</h2><p>Premium videos in Discover show the creator’s monthly membership price.</p></div>}</section>}

function Auth({ done }) {
  const [register, setRegister] = useState(false), [values, setValues] = useState({}), [error, setError] = useState('');
  const update = key => event => setValues({ ...values, [key]: event.target.value });
  const submit = async event => { event.preventDefault(); try { const result = await api(register ? '/auth/register' : '/auth/login', { method: 'POST', body: values }); localStorage.setItem('t', result.token); localStorage.setItem('n', result.name); localStorage.setItem('uid', result.userId); done(result.name); } catch (err) { setError(err.message); } };
  return <div className="auth-page"><form className="auth-card" onSubmit={submit}><div className="auth-mark"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 5.8c0-.8.9-1.3 1.6-.9l9.1 5.2a1.1 1.1 0 0 1 0 1.9l-9.1 5.2c-.7.4-1.6-.1-1.6-.9V5.8Z" fill="currentColor"/></svg></div><span className="eyebrow">WELCOME TO STREAMTUBE</span><h1>{register ? 'Create your account' : 'Good to see you'}</h1><p>{register ? 'Join the community and start sharing.' : 'Sign in to continue to your account.'}</p>{register && <label className="field-label">Name<input required placeholder="Your name" onChange={update('name')} /></label>}<label className="field-label">Email<input required type="email" placeholder="you@example.com" onChange={update('email')} /></label><label className="field-label">Password<input required type="password" placeholder="Your password" onChange={update('password')} /></label><button className="primary-button">{register ? 'Create account' : 'Sign in'}</button>{error && <p className="inline-error">{error}</p>}<button type="button" className="text-button" onClick={() => { setRegister(!register); setError(''); }}>{register ? 'Already have an account? Sign in' : 'New to StreamTube? Create an account'}</button></form></div>;
}
