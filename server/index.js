require('dotenv').config();
const express=require('express'),cors=require('cors'),mongoose=require('mongoose'),jwt=require('jsonwebtoken'),bcrypt=require('bcryptjs'),multer=require('multer'),ffmpeg=require('fluent-ffmpeg'),fs=require('fs'),path=require('path');
const {Schema,model}=mongoose, ObjId=Schema.Types.ObjectId;
const SECRET=process.env.JWT_SECRET||'dev-secret', MEDIA=path.join(__dirname,'media');
fs.mkdirSync(MEDIA+'/raw',{recursive:true});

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

  passwordHash: {
    type: String,
    required: [true, 'Password hash is required']
  },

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
  }

}, { timestamps: true }));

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
const app=express();app.use(cors(),express.json());
app.use('/media',express.static(MEDIA,{index:false}));
const auth=(req,res,next)=>{try{req.uid=jwt.verify((req.headers.authorization||'').replace('Bearer ',''),SECRET).id;next()}catch{res.status(401).json({error:'Please log in'})}};
const wrap=fn=>(req,res)=>fn(req,res).catch(e=>res.status(400).json({error:e.message}));
const dto=(v,uid)=>({id:v._id,title:v.title,description:v.description,status:v.status,progress:v.progress,hlsMasterUrl:v.hlsMasterUrl,thumbnailUrl:v.thumbnailUrl,durationSec:v.durationSec,viewCount:v.viewCount,likeCount:v.likes.length,liked:!!uid&&v.likes.some(l=>String(l)===uid),owner:v.owner?.name,publishedAt:v.publishedAt});
const optUid=req=>{try{return jwt.verify((req.headers.authorization||'').replace('Bearer ',''),SECRET).id}catch{}};

app.post('/api/auth/register',wrap(async(req,res)=>{const {name,email,password}=req.body;
  const u=await User.create({name,email,passwordHash:await bcrypt.hash(password,10)});
  res.json({token:jwt.sign({id:u.id},SECRET),name:u.name})}));
app.post('/api/auth/login',wrap(async(req,res)=>{const u=await User.findOne({email:req.body.email});
  if(!u||!await bcrypt.compare(req.body.password,u.passwordHash))throw new Error('Invalid credentials');
  res.json({token:jwt.sign({id:u.id},SECRET),name:u.name})}));

const upload=multer({dest:MEDIA+'/raw',limits:{fileSize:500*1024*1024}});
app.post('/api/videos',auth,upload.single('video'),wrap(async(req,res)=>{
  if(!req.file)throw new Error('No video file');
  const v=await Video.create({owner:req.uid,title:req.body.title||'Untitled',description:req.body.description});
  enqueue({id:v.id,file:req.file.path});res.json({id:v.id});}));
app.get('/api/videos',wrap(async(req,res)=>{
  const q=req.query.mine?{owner:optUid(req)}:{status:'ready'};
  const vs=await Video.find(q).sort('-publishedAt').limit(50).populate('owner','name');res.json(vs.map(v=>dto(v)))}));
app.get('/api/videos/:id',wrap(async(req,res)=>{const v=await Video.findById(req.params.id).populate('owner','name');res.json(dto(v,optUid(req)))}));
app.get('/api/videos/:id/status',wrap(async(req,res)=>{const v=await Video.findById(req.params.id);res.json({status:v.status,progress:v.progress})}));

const seen=new Set(); // naive view dedupe: one view per IP+video per 30 min
app.post('/api/videos/:id/view',wrap(async(req,res)=>{const k=req.ip+req.params.id;
  if(!seen.has(k)){seen.add(k);setTimeout(()=>seen.delete(k),30*60*1000);await Video.findByIdAndUpdate(req.params.id,{$inc:{viewCount:1}})}res.json({ok:true})}));
app.post('/api/videos/:id/like',auth,wrap(async(req,res)=>{const v=await Video.findById(req.params.id);
  const has=v.likes.some(l=>String(l)===req.uid);
  await Video.updateOne({_id:v.id},has?{$pull:{likes:req.uid}}:{$addToSet:{likes:req.uid}});
  res.json({liked:!has,likeCount:v.likes.length+(has?-1:1)})}));
app.get('/api/videos/:id/comments',wrap(async(req,res)=>res.json(await Comment.find({videoId:req.params.id}).sort('-createdAt').populate('user','name'))));
app.post('/api/videos/:id/comments',auth,wrap(async(req,res)=>{
  const c=await Comment.create({videoId:req.params.id,user:req.uid,body:req.body.body});res.json(await c.populate('user','name'))}));

app.get('/api/watchlater',auth,wrap(async(req,res)=>{const u=await User.findById(req.uid).populate({path:'watchLater',populate:{path:'owner',select:'name'}});res.json(u.watchLater.map(v=>dto(v)))}));
app.get('/api/watchlater/ids',auth,wrap(async(req,res)=>res.json((await User.findById(req.uid)).watchLater)));
app.post('/api/watchlater/:id',auth,wrap(async(req,res)=>{const u=await User.findById(req.uid);
  const has=u.watchLater.some(x=>String(x)===req.params.id);
  await User.updateOne({_id:u.id},has?{$pull:{watchLater:req.params.id}}:{$addToSet:{watchLater:req.params.id}});res.json({saved:!has})}));

mongoose.connect(process.env.MONGO_URI||'mongodb://127.0.0.1:27017/streamtube').then(()=>app.listen(5000,()=>console.log('API on :5000')));
