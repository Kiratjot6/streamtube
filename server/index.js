require('dotenv').config();
const express=require('express'),cors=require('cors'),mongoose=require('mongoose'),jwt=require('jsonwebtoken'),bcrypt=require('bcryptjs'),multer=require('multer'),ffmpeg=require('fluent-ffmpeg'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const {Schema,model}=mongoose, ObjId=Schema.Types.ObjectId;
const SECRET=process.env.JWT_SECRET||'dev-secret', MEDIA=path.join(__dirname,'media'), AVATARS=path.join(MEDIA,'avatars');
fs.mkdirSync(MEDIA+'/raw',{recursive:true});
fs.mkdirSync(AVATARS,{recursive:true});

// ---------- Models ----------
// ---------- Models ----------

// USER MODEL
const User = model('User', new Schema({
  name: {
    type: String,
    required: [true, 'Name is required'],
    trim: true,
    minlength: [2, 'Name must contain at least 2 characters'],
    maxlength: [50, 'Name cannot exceed 50 characters']
  },

  email: {
    type: String,
    required: [true, 'Email is required'],
    unique: true,
    lowercase: true,
    trim: true,
    maxlength: [254, 'Email is too long'],
    match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Please enter a valid email']
  },

  bio: { type: String, trim: true, maxlength: [500, 'Bio cannot exceed 500 characters'], default: '' },
  avatarUrl: { type: String, default: '' },

  passwordHash: {
    type: String,
    required: [true, 'Password hash is required']
  },

  monthlyPriceCents: { type: Number, default: 0, min: 0, max: 99999 },
  watchLater: [{
    type: ObjId,
    ref: 'Video'
  }]
  }, {
    timestamps: true
}));


// VIDEO MODEL
const Video = model('Video', new Schema({
  owner: {
    type: ObjId,
    ref: 'User',
    required: [true, 'Video owner is required']
  },

  title: {
    type: String,
    required: [true, 'Video title is required'],
    trim: true,
    minlength: [1, 'Video title cannot be empty'],
    maxlength: [120, 'Video title cannot exceed 120 characters']
  },

  description: {
    type: String,
    trim: true,
    maxlength: [2000, 'Description cannot exceed 2000 characters'],
    default: ''
  },

  isPremium: { type: Boolean, default: false },

  status: {
    type: String,
    default: 'processing'
  },

  progress: {
    type: Number,
    default: 0
  },

  hlsMasterUrl: String,
  thumbnailUrl: String,
  captionsUrl: String,
  durationSec: Number,

  viewCount: {
    type: Number,
    default: 0
  },

  likes: [ObjId],

  publishedAt: {
    type: Date,
    default: Date.now,
    index: true
  }
  }, {
    timestamps: true
}));

const Subscription = model('Subscription', new Schema({
  subscriber: { type: ObjId, ref: 'User', required: true, index: true },
  creator: { type: ObjId, ref: 'User', required: true, index: true },
  stripeSubscriptionId: { type: String, required: true, unique: true },
  status: { type: String, default: 'incomplete' },
  currentPeriodEnd: Date
}, { timestamps: true }));


// COMMENT MODEL
const Comment = model('Comment', new Schema({
  videoId: {
    type: ObjId,
    ref: 'Video',
    required: [true, 'Video ID is required'],
    index: true
  },

  user: {
    type: ObjId,
    ref: 'User',
    required: [true, 'User ID is required']
  },

  body: {
    type: String,
    required: [true, 'Comment cannot be empty'],
    trim: true,
    minlength: [1, 'Comment cannot be empty'],
    maxlength: [1000, 'Comment cannot exceed 1000 characters']
  },

  parentComment: { type: ObjId, ref: 'Comment', default: null },
  likes: [ObjId]

}, { timestamps: true }));

const WatchProgress = model('WatchProgress', new Schema({
  user: { type: ObjId, ref: 'User', required: true, index: true },
  video: { type: ObjId, ref: 'Video', required: true, index: true },
  positionSec: { type: Number, required: true, min: 0 }
}, { timestamps: true }));
WatchProgress.schema.index({ user: 1, video: 1 }, { unique: true });

const Playlist = model('Playlist', new Schema({
  owner: { type: ObjId, ref: 'User', required: true, index: true },
  name: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
  videos: [{ type: ObjId, ref: 'Video' }]
}, { timestamps: true }));
Playlist.schema.index({ owner: 1, name: 1 }, { unique: true });

// ---------- Transcoding queue (in-process, concurrency 1; replace with BullMQ later) ----------
const RENDS=[{n:'360p',h:360,w:640,b:800},{n:'720p',h:720,w:1280,b:2500}];
const probe=f=>new Promise((ok,no)=>ffmpeg.ffprobe(f,(e,d)=>e?no(e):ok(d)));
const queue=[];let busy=false;
function enqueue(job){queue.push(job);run()}
async function run(){
  if(busy)return;busy=true;
  while(queue.length){const j=queue.shift();
    try{await transcode(j)}catch(e){console.error('transcode failed',e.message);await Video.findByIdAndUpdate(j.id,{status:'failed'})}}
  busy=false;
}
async function transcode({id,file}){
  const dir=path.join(MEDIA,id);fs.mkdirSync(dir,{recursive:true});
  const dur=(await probe(file)).format.duration;
  await Video.findByIdAndUpdate(id,{durationSec:Math.round(dur)});
  let master='#EXTM3U\n';
  for(const [i,r] of RENDS.entries()){
    await new Promise((ok,no)=>ffmpeg(file)
      .outputOptions(['-vf','scale=-2:'+r.h,'-c:v','libx264','-preset','veryfast','-b:v',r.b+'k','-c:a','aac','-hls_time','6','-hls_playlist_type','vod','-hls_segment_filename',`${dir}/${r.n}_%03d.ts`])
      .output(`${dir}/${r.n}.m3u8`)
      .on('progress',p=>Video.findByIdAndUpdate(id,{progress:Math.round((i+Math.min(p.percent||0,100)/100)/RENDS.length*100)}).exec())
      .on('end',ok).on('error',no).run());
    master+=`#EXT-X-STREAM-INF:BANDWIDTH=${r.b*1000},RESOLUTION=${r.w}x${r.h}\n${r.n}.m3u8\n`;
  }
  fs.writeFileSync(dir+'/master.m3u8',master);
  await new Promise((ok,no)=>ffmpeg(file).screenshots({timestamps:[Math.min(1,dur/2)],filename:'thumb.jpg',folder:dir,size:'640x?'}).on('end',ok).on('error',no));
  await Video.findByIdAndUpdate(id,{status:'ready',progress:100,hlsMasterUrl:`/media/${id}/master.m3u8`,thumbnailUrl:`/media/${id}/thumb.jpg`});
  fs.unlink(file,()=>{});
}

// ---------- App ----------
const app=express();app.use(cors());
const auth=(req,res,next)=>{try{req.uid=jwt.verify((req.headers.authorization||'').replace('Bearer ',''),SECRET).id;next()}catch{res.status(401).json({error:'Please log in'})}};
const wrap=fn=>(req,res)=>fn(req,res).catch(e=>res.status(400).json({error:e.message}));
const owns= (v, uid) => !!uid && String(v.owner?._id || v.owner) === String(uid);
const subscribed=async(uid,creator)=>!!uid && !!await Subscription.exists({subscriber:uid,creator,status:'active'});
const canWatch=async(v,uid)=>!v.isPremium || owns(v,uid) || await subscribed(uid,v.owner?._id || v.owner);
const dto=async(v,uid)=>{const allowed=await canWatch(v,uid);let playUrl=allowed?v.hlsMasterUrl:null;let captionsUrl=allowed?v.captionsUrl:null;if(v.isPremium&&allowed){const token=jwt.sign({id:uid||String(v.owner?._id||v.owner),videoId:String(v.id)},SECRET,{expiresIn:'2h'});if(playUrl)playUrl+=`?access=${token}`;if(captionsUrl)captionsUrl+=`?access=${token}`;}return {id:v._id,title:v.title,description:v.description,status:v.status,progress:v.progress,hlsMasterUrl:playUrl,captionsUrl,thumbnailUrl:v.thumbnailUrl,durationSec:v.durationSec,viewCount:v.viewCount,likeCount:v.likes.length,liked:!!uid&&v.likes.some(l=>String(l)===uid),owner:v.owner?.name,ownerId:v.owner?._id || v.owner,isPremium:v.isPremium,canWatch:allowed,monthlyPriceCents:v.owner?.monthlyPriceCents||0,publishedAt:v.publishedAt}};
const optUid=req=>{try{return jwt.verify((req.headers.authorization||'').replace('Bearer ',''),SECRET).id}catch{}};
async function syncStripeSubscription(subscription){
  const {subscriberId,creatorId}=subscription.metadata||{};
  if(!subscriberId||!creatorId)return;
  await Subscription.findOneAndUpdate({stripeSubscriptionId:subscription.id},{subscriber:subscriberId,creator:creatorId,stripeSubscriptionId:subscription.id,status:subscription.status,currentPeriodEnd:subscription.current_period_end?new Date(subscription.current_period_end*1000):null},{upsert:true,new:true,setDefaultsOnInsert:true});
}

// Private HLS files are checked on every request. A short lived token is carried
// through the playlist and segment URLs so both hls.js and native players work.
app.use('/media/:videoId/*', wrap(async(req,res)=>{
  const video=await Video.findById(req.params.videoId).populate('owner','name monthlyPriceCents');
  if(!video || video.status!=='ready')return res.sendStatus(404);
  const file=path.resolve(MEDIA,video.id,req.params[0]||'');
  if(!file.startsWith(path.resolve(MEDIA,video.id)+path.sep))return res.sendStatus(404);
  let uid=optUid(req), access=req.query.access;
  if(access){try{const token=jwt.verify(access,SECRET);if(String(token.videoId)===String(video.id))uid=token.id;}catch{}}
  if(!file.endsWith(`${path.sep}thumb.jpg`)&&!(await canWatch(video,uid)))return res.status(403).send('Subscribe to this creator to watch this video.');
  const accessToken=jwt.sign({id:uid||String(video.owner._id),videoId:String(video.id)},SECRET,{expiresIn:'2h'});
  fs.readFile(file,(err,data)=>{if(err)return res.sendStatus(404);if(file.endsWith('.m3u8')){const text=data.toString().split(/\r?\n/).map(line=>line&& !line.startsWith('#')?`${line}?access=${accessToken}`:line).join('\n');res.type('application/vnd.apple.mpegurl').send(text);}else res.type(file.endsWith('.ts')?'video/mp2t':file.endsWith('.vtt')?'text/vtt':'application/octet-stream').send(data);});
}));
app.use('/avatars',express.static(AVATARS,{index:false,fallthrough:false}));
app.use('/media',express.static(MEDIA,{index:false}));
app.post('/api/stripe/webhook',express.raw({type:'application/json'}),async(req,res)=>{
  const secret=process.env.STRIPE_WEBHOOK_SECRET, signature=req.headers['stripe-signature'];
  if(!secret||!signature)return res.status(400).send('Stripe webhook is not configured.');
  const fields=Object.fromEntries(signature.split(',').map(part=>part.split('=')));
  const expected=crypto.createHmac('sha256',secret).update(`${fields.t}.${req.body.toString()}`).digest('hex');
  const actual=Buffer.from(fields.v1||'','hex'), wanted=Buffer.from(expected,'hex');
  if(!actual.length||actual.length!==wanted.length||!crypto.timingSafeEqual(actual,wanted)||Math.abs(Date.now()/1000-Number(fields.t))>300)return res.sendStatus(400);
  try{
    const event=JSON.parse(req.body.toString()), object=event.data.object;
    if(event.type==='checkout.session.completed'&&object.subscription){
      const response=await fetch(`https://api.stripe.com/v1/subscriptions/${object.subscription}`,{headers:{Authorization:`Bearer ${process.env.STRIPE_SECRET_KEY}`}});
      if(!response.ok)throw new Error('Could not retrieve Stripe subscription');
      await syncStripeSubscription(await response.json());
    } else if(event.type==='customer.subscription.updated'||event.type==='customer.subscription.deleted') await syncStripeSubscription(object);
    res.json({received:true});
  }catch(error){console.error('Stripe webhook error:',error.message);res.sendStatus(500);}
});
app.use(express.json());

app.post('/api/auth/register',wrap(async(req,res)=>{const {name,email,password}=req.body;
  const u=await User.create({name,email,passwordHash:await bcrypt.hash(password,10)});
  res.json({token:jwt.sign({id:u.id},SECRET),name:u.name,userId:u.id})}));
app.post('/api/auth/login',wrap(async(req,res)=>{const u=await User.findOne({email:req.body.email});
  if(!u||!await bcrypt.compare(req.body.password,u.passwordHash))throw new Error('Invalid credentials');
  res.json({token:jwt.sign({id:u.id},SECRET),name:u.name,userId:u.id})}));

const upload=multer({dest:MEDIA+'/raw',limits:{fileSize:500*1024*1024,files:2}});
const avatarExtensions={'.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp'};
const avatarUpload=multer({dest:MEDIA+'/raw',limits:{fileSize:5*1024*1024,files:1},fileFilter:(req,file,done)=>{
  const extension=path.extname(file.originalname).toLowerCase();
  if(avatarExtensions[extension]!==file.mimetype)return done(new Error('Choose a JPG, PNG, or WebP image.'));
  done(null,true);
}});
const parseAvatar=(req,res,next)=>avatarUpload.single('avatar')(req,res,error=>{
  if(error)return res.status(400).json({error:error.message});
  next();
});
app.get('/api/account/profile',auth,wrap(async(req,res)=>{
  const user=await User.findById(req.uid).select('name email bio avatarUrl');
  if(!user)return res.status(404).json({error:'Account not found.'});
  res.json({name:user.name,email:user.email,bio:user.bio||'',avatarUrl:user.avatarUrl||''});
}));
app.patch('/api/account/profile',auth,parseAvatar,wrap(async(req,res)=>{
  const user=await User.findById(req.uid);
  if(!user)return res.status(404).json({error:'Account not found.'});
  user.name=String(req.body.name||'').trim();
  user.bio=String(req.body.bio||'').trim();
  if(req.file){
    const previousAvatarUrl=user.avatarUrl;
    const extension=path.extname(req.file.originalname).toLowerCase();
    const filename=crypto.randomBytes(16).toString('hex')+extension;
    await fs.promises.rename(req.file.path,path.join(AVATARS,filename));
    user.avatarUrl=`/avatars/${filename}`;
    await user.save();
    if(previousAvatarUrl&&previousAvatarUrl.startsWith('/avatars/')&&previousAvatarUrl!==user.avatarUrl){
      fs.unlink(path.join(AVATARS,path.basename(previousAvatarUrl)),error=>{if(error&&error.code!=='ENOENT')console.error('Could not remove previous profile image:',error.message);});
    }
  }else await user.save();
  res.json({name:user.name,email:user.email,bio:user.bio,avatarUrl:user.avatarUrl});
}));
app.post('/api/account/price',auth,wrap(async(req,res)=>{
  const price=Number(req.body.monthlyPriceCents);
  if(!Number.isInteger(price)||price<0||price>99999)throw new Error('Monthly price must be between $0.00 and $999.99.');
  const user=await User.findByIdAndUpdate(req.uid,{monthlyPriceCents:price},{new:true});res.json({monthlyPriceCents:user.monthlyPriceCents});
}));
app.post('/api/subscriptions/checkout',auth,wrap(async(req,res)=>{
  if(!process.env.STRIPE_SECRET_KEY||!process.env.STRIPE_SECRET_KEY.startsWith('sk_test_'))throw new Error('Add a Stripe test-mode secret key (sk_test_...) to server/.env. Live keys are not accepted here.');
  const creator=await User.findById(req.body.creatorId);
  if(!creator||String(creator.id)===String(req.uid)||!creator.monthlyPriceCents)throw new Error('This creator is not accepting subscriptions.');
  const current=await Subscription.findOne({subscriber:req.uid,creator:creator.id,status:'active'});if(current)throw new Error('You already subscribe to this creator.');
  const form=new URLSearchParams({mode:'subscription','success_url':`${process.env.CLIENT_URL||'http://localhost:5173'}?billing=success`,'cancel_url':`${process.env.CLIENT_URL||'http://localhost:5173'}?billing=cancelled`,'client_reference_id':String(req.uid),'line_items[0][quantity]':'1','line_items[0][price_data][currency]':'usd','line_items[0][price_data][unit_amount]':String(creator.monthlyPriceCents),'line_items[0][price_data][recurring][interval]':'month','line_items[0][price_data][product_data][name]':`${creator.name} channel membership`,'metadata[subscriberId]':String(req.uid),'metadata[creatorId]':String(creator.id),'subscription_data[metadata][subscriberId]':String(req.uid),'subscription_data[metadata][creatorId]':String(creator.id)});
  const response=await fetch('https://api.stripe.com/v1/checkout/sessions',{method:'POST',headers:{Authorization:`Bearer ${process.env.STRIPE_SECRET_KEY}`,'Content-Type':'application/x-www-form-urlencoded'},body:form});
  const checkout=await response.json();if(!response.ok)throw new Error(checkout.error?.message||'Could not start Stripe checkout.');res.json({url:checkout.url});
}));
app.get('/api/subscriptions',auth,wrap(async(req,res)=>{
  const list=await Subscription.find({subscriber:req.uid}).populate('creator','name monthlyPriceCents').sort('-createdAt');
  res.json(list.map(s=>({creatorId:s.creator.id,creator:s.creator.name,status:s.status,monthlyPriceCents:s.creator.monthlyPriceCents,currentPeriodEnd:s.currentPeriodEnd})));
}));

app.post('/api/videos',auth,upload.fields([{name:'video',maxCount:1},{name:'captions',maxCount:1}]),wrap(async(req,res)=>{
  const file=req.files?.video?.[0], captions=req.files?.captions?.[0];
  const discardUploads=()=>[file,captions].filter(Boolean).forEach(uploaded=>fs.unlink(uploaded.path,()=>{}));
  if(!file){discardUploads();throw new Error('No video file');}
  if(captions&&!captions.originalname.toLowerCase().endsWith('.vtt')){discardUploads();throw new Error('Captions must be a WebVTT (.vtt) file.');}
  if(captions){
    const fd=fs.openSync(captions.path,'r'),header=Buffer.alloc(9);
    let bytes;
    try{bytes=fs.readSync(fd,header,0,header.length,0);}finally{fs.closeSync(fd);}
    if(!header.toString('utf8',0,bytes).replace(/^\uFEFF/,'').startsWith('WEBVTT')){discardUploads();throw new Error('The captions file is not valid WebVTT.');}
  }
  if(req.body.isPremium==='true'&&!(await User.findById(req.uid)).monthlyPriceCents){discardUploads();throw new Error('Set a creator subscription price above $0.00 before uploading premium videos.');}
  const v=await Video.create({owner:req.uid,title:req.body.title||'Untitled',description:req.body.description,isPremium:req.body.isPremium==='true'});
  const dir=path.join(MEDIA,v.id);fs.mkdirSync(dir,{recursive:true});
  if(captions){const captionsPath=path.join(dir,'captions.vtt');fs.renameSync(captions.path,captionsPath);v.captionsUrl=`/media/${v.id}/captions.vtt`;await v.save();}
  enqueue({id:v.id,file:file.path});res.json({id:v.id});}));
app.get('/api/videos',wrap(async(req,res)=>{
  const q=req.query.mine?{owner:optUid(req)}:{status:'ready'};
  const vs=await Video.find(q).sort('-publishedAt').limit(50).populate('owner','name monthlyPriceCents');res.json(await Promise.all(vs.map(v=>dto(v,optUid(req)))))}));
app.get('/api/videos/:id',wrap(async(req,res)=>{const v=await Video.findById(req.params.id).populate('owner','name monthlyPriceCents');if(!v)return res.sendStatus(404);res.json(await dto(v,optUid(req)))}));
app.get('/api/channels/:id',wrap(async(req,res)=>{
  if(!mongoose.Types.ObjectId.isValid(req.params.id))return res.status(404).json({error:'Channel not found.'});
  const creator=await User.findById(req.params.id).select('name bio avatarUrl monthlyPriceCents createdAt');
  if(!creator)return res.status(404).json({error:'Channel not found.'});
  const uid=optUid(req);
  const videos=await Video.find({owner:creator.id,status:'ready'}).sort('-publishedAt').limit(100).populate('owner','name monthlyPriceCents');
  res.json({channel:{id:creator.id,name:creator.name,bio:creator.bio||'',avatarUrl:creator.avatarUrl||'',monthlyPriceCents:creator.monthlyPriceCents||0,joinedAt:creator.createdAt,videoCount:await Video.countDocuments({owner:creator.id,status:'ready'})},isOwner:!!uid&&String(uid)===String(creator.id),isSubscribed:await subscribed(uid,creator.id),videos:await Promise.all(videos.map(video=>dto(video,uid)))});
}));
app.get('/api/videos/:id/status',wrap(async(req,res)=>{const v=await Video.findById(req.params.id);res.json({status:v.status,progress:v.progress})}));

app.get('/api/videos/:id/progress',auth,wrap(async(req,res)=>{
  const progress=await WatchProgress.findOne({user:req.uid,video:req.params.id});
  res.json({positionSec:progress?.positionSec||0});
}));
app.put('/api/videos/:id/progress',auth,wrap(async(req,res)=>{
  const video=await Video.findById(req.params.id);
  if(!video||video.status!=='ready')return res.status(404).json({error:'Video not found.'});
  if(!(await canWatch(video,req.uid))){return res.status(403).json({error:'Subscribe to this creator to watch this video.'});}
  const positionSec=Number(req.body.positionSec);
  if(!Number.isFinite(positionSec)||positionSec<0)throw new Error('Playback position must be a non-negative number.');
  const position=Math.min(positionSec,video.durationSec||positionSec);
  await WatchProgress.findOneAndUpdate({user:req.uid,video:video.id},{positionSec:position},{upsert:true,new:true,setDefaultsOnInsert:true});
  res.json({positionSec:position});
}));
app.get('/api/history',auth,wrap(async(req,res)=>{
  const entries=await WatchProgress.find({user:req.uid}).sort('-updatedAt').limit(100).populate({path:'video',populate:{path:'owner',select:'name monthlyPriceCents'}});
  const history=await Promise.all(entries.filter(entry=>entry.video).map(async entry=>({video:await dto(entry.video,req.uid),positionSec:entry.positionSec,updatedAt:entry.updatedAt})));
  res.json(history);
}));
app.get('/api/continue-watching',auth,wrap(async(req,res)=>{
  const entries=await WatchProgress.find({user:req.uid,positionSec:{$gt:0}}).sort('-updatedAt').limit(100).populate({path:'video',populate:{path:'owner',select:'name monthlyPriceCents'}});
  const progress=entries.filter(entry=>entry.video&&(!entry.video.durationSec||entry.positionSec<entry.video.durationSec-5));
  res.json(await Promise.all(progress.map(async entry=>({video:await dto(entry.video,req.uid),positionSec:entry.positionSec,updatedAt:entry.updatedAt}))));
}));

const seen=new Set(); // naive view dedupe: one view per IP+video per 30 min
app.post('/api/videos/:id/view',wrap(async(req,res)=>{const k=req.ip+req.params.id;
  if(!seen.has(k)){seen.add(k);setTimeout(()=>seen.delete(k),30*60*1000);await Video.findByIdAndUpdate(req.params.id,{$inc:{viewCount:1}})}res.json({ok:true})}));
app.post('/api/videos/:id/like',auth,wrap(async(req,res)=>{const v=await Video.findById(req.params.id);
  const has=v.likes.some(l=>String(l)===req.uid);
  await Video.updateOne({_id:v.id},has?{$pull:{likes:req.uid}}:{$addToSet:{likes:req.uid}});
  res.json({liked:!has,likeCount:v.likes.length+(has?-1:1)})}));
const commentDto=(comment,uid)=>{const item=comment.toObject();return {...item,liked:!!uid&&comment.likes.some(id=>String(id)===String(uid)),likeCount:comment.likes.length,isOwner:!!uid&&String(comment.user?._id||comment.user)===String(uid)};};
app.get('/api/videos/:id/comments',wrap(async(req,res)=>{
  const comments=await Comment.find({videoId:req.params.id}).sort('createdAt').populate('user','name');
  res.json(comments.map(comment=>commentDto(comment,optUid(req))));
}));
app.post('/api/videos/:id/comments',auth,wrap(async(req,res)=>{
  const body=String(req.body.body||'').trim();
  if(!body)throw new Error('Comment cannot be empty.');
  const parentComment=req.body.parentCommentId||null;
  if(parentComment){const parent=await Comment.findOne({_id:parentComment,videoId:req.params.id,parentComment:null});if(!parent)return res.status(400).json({error:'Replies must belong to a top-level comment.'});}
  const c=await Comment.create({videoId:req.params.id,user:req.uid,body,parentComment});await c.populate('user','name');res.json(commentDto(c,req.uid))}));
app.post('/api/comments/:id/like',auth,wrap(async(req,res)=>{
  const comment=await Comment.findById(req.params.id);if(!comment)return res.status(404).json({error:'Comment not found.'});
  const liked=comment.likes.some(id=>String(id)===String(req.uid));
  await Comment.updateOne({_id:comment.id},liked?{$pull:{likes:req.uid}}:{$addToSet:{likes:req.uid}});
  res.json({liked:!liked,likeCount:comment.likes.length+(liked?-1:1)});
}));
app.patch('/api/comments/:id',auth,wrap(async(req,res)=>{
  const comment=await Comment.findById(req.params.id);if(!comment)return res.status(404).json({error:'Comment not found.'});
  if(String(comment.user)!==String(req.uid))return res.status(403).json({error:'You can only edit your own comments.'});
  const body=String(req.body.body||'').trim();if(!body)throw new Error('Comment cannot be empty.');
  comment.body=body;await comment.save();await comment.populate('user','name');res.json(commentDto(comment,req.uid));
}));
app.delete('/api/comments/:id',auth,wrap(async(req,res)=>{
  const comment=await Comment.findById(req.params.id);if(!comment)return res.status(404).json({error:'Comment not found.'});
  if(String(comment.user)!==String(req.uid))return res.status(403).json({error:'You can only delete your own comments.'});
  await Comment.deleteMany({$or:[{_id:comment.id},{parentComment:comment.id}]});res.json({deleted:true});
}));

app.get('/api/watchlater',auth,wrap(async(req,res)=>{const u=await User.findById(req.uid).populate({path:'watchLater',populate:{path:'owner',select:'name'}});res.json(u.watchLater.map(v=>dto(v)))}));
app.get('/api/watchlater/ids',auth,wrap(async(req,res)=>res.json((await User.findById(req.uid)).watchLater)));
app.post('/api/watchlater/:id',auth,wrap(async(req,res)=>{const u=await User.findById(req.uid);
  const has=u.watchLater.some(x=>String(x)===req.params.id);
  await User.updateOne({_id:u.id},has?{$pull:{watchLater:req.params.id}}:{$addToSet:{watchLater:req.params.id}});res.json({saved:!has})}));

app.get('/api/playlists',auth,wrap(async(req,res)=>{
  const playlists=await Playlist.find({owner:req.uid}).sort('name').populate({path:'videos',populate:{path:'owner',select:'name monthlyPriceCents'}});
  res.json(await Promise.all(playlists.map(async playlist=>({id:playlist.id,name:playlist.name,videos:await Promise.all(playlist.videos.filter(video=>video.status==='ready').map(video=>dto(video,req.uid)))}))));
}));
app.post('/api/playlists',auth,wrap(async(req,res)=>{
  const name=String(req.body.name||'').trim();if(!name)throw new Error('Playlist name cannot be empty.');
  const playlist=await Playlist.create({owner:req.uid,name});res.json({id:playlist.id,name:playlist.name,videos:[]});
}));
app.post('/api/playlists/:id/videos',auth,wrap(async(req,res)=>{
  const playlist=await Playlist.findOne({_id:req.params.id,owner:req.uid});if(!playlist)return res.status(404).json({error:'Playlist not found.'});
  const video=await Video.findOne({_id:req.body.videoId,status:'ready'});if(!video)return res.status(404).json({error:'Video not found.'});
  await Playlist.updateOne({_id:playlist.id},{$addToSet:{videos:video.id}});res.json({added:true});
}));
app.delete('/api/playlists/:id/videos/:videoId',auth,wrap(async(req,res)=>{
  const playlist=await Playlist.findOneAndUpdate({_id:req.params.id,owner:req.uid},{$pull:{videos:req.params.videoId}},{new:true});
  if(!playlist)return res.status(404).json({error:'Playlist not found.'});res.json({removed:true});
}));
app.delete('/api/playlists/:id',auth,wrap(async(req,res)=>{
  const playlist=await Playlist.findOneAndDelete({_id:req.params.id,owner:req.uid});if(!playlist)return res.status(404).json({error:'Playlist not found.'});res.json({deleted:true});
}));

app.get('/api/health',(req,res)=>res.json({status:'ok'}));
app.use('/api',(req,res)=>res.status(404).json({error:'Not found.'}));
const CLIENT_DIST=path.resolve(__dirname,'../client/dist');
app.use(express.static(CLIENT_DIST));
app.get('*',(req,res,next)=>{
  res.sendFile(path.join(CLIENT_DIST,'index.html'),error=>{if(error)next(error);});
});

mongoose.connect(process.env.MONGO_URI||'mongodb://127.0.0.1:27017/streamtube')
  .then(()=>app.listen(Number(process.env.PORT)||5000,()=>console.log(`API on :${process.env.PORT||5000}`)))
  .catch(error=>{console.error('MongoDB connection failed:',error);process.exit(1);});
