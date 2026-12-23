import * as Tone from 'tone'

// Original, procedurally synthesized percussion. No factory samples.
export const drumKit=[
 ['BD','Бочка', [0,4,8,12],-8],
 ['SD','Малый',[4,12],-13],
 ['CP','Хлопок',[12],-18],
 ['CH','Хэт закрытый',[2,6,10,14],-19],
 ['OH','Хэт открытый',[7,15],-23],
 ['TM','Том',[],-16],
 ['RS','Рим',[],-18],
 ['CB','Ковбелл',[],-23],
]
export const initialDrums=()=>({selected:0,volume:-6,saturation:.12,delay:0,feedback:.25,delayTime:'8n',tracks:drumKit.map(([id,name,steps,level])=>({id,name,level,tune:0,mute:false,steps:Array.from({length:16},(_,i)=>steps.includes(i))}))})
function sample(id) {
 const ctx=Tone.getContext().rawContext, sr=ctx.sampleRate
 const duration={BD:.82,SD:.35,CP:.4,CH:.12,OH:.72,TM:.48,RS:.16,CB:.38}[id]
 const buf=ctx.createBuffer(1,Math.ceil(duration*sr),sr), out=buf.getChannelData(0)
 let phase=0, last=0, low=0, seed=1987
 const noise=()=>{seed=(Math.imul(seed,1664525)+1013904223)|0;return seed/2147483648}
 const exp=(t,k)=>Math.exp(-t*k), sin=Math.sin, tau=Math.PI*2
 for(let i=0;i<out.length;i++){
   const t=i/sr,n=noise();low+=.17*(n-low);const hi=n-low, diff=n-last;last=n
   let y=0
   if(id==='BD'){phase+=tau*(46+104*exp(t,55))/sr;y=sin(phase)*exp(t,6.2)+.18*hi*exp(t,180)}
   if(id==='SD'){phase+=tau*(173+80*exp(t,39))/sr;y=.43*sin(phase)*exp(t,22)+.73*hi*exp(t,14)}
   if(id==='CP'){const bursts=[0,.012,.024,.036].reduce((a,b)=>a+(t>=b?exp(t-b,112):0),0);y=hi*(bursts*.42+.3*exp(t,13))}
   if(id==='CH'||id==='OH'){const metallic=[317,487,647,811,1031,1433].reduce((a,f)=>a+Math.sign(sin(t*tau*f)),0)/6;y=(metallic*.44+diff*.38)*exp(t,id==='CH'?49:9)}
   if(id==='TM'){phase+=tau*(105+90*exp(t,25))/sr;y=.78*sin(phase)*exp(t,10)+.17*hi*exp(t,85)}
   if(id==='RS')y=(.6*sin(t*tau*780)+.45*sin(t*tau*1670)+.16*hi)*exp(t,52)
   if(id==='CB')y=(.49*Math.sign(sin(t*tau*540))+.4*Math.sign(sin(t*tau*845)))*exp(t,14)
   out[i]=Math.tanh(y*1.25)*Math.min(1,t*900,(duration-t)*130)*.85
 }
 return buf
}
export class DrumEngine {
 constructor(){
  this.sat=new Tone.Distortion({distortion:.12,wet:.12})
  this.delay=new Tone.FeedbackDelay({delayTime:'8n',feedback:.25,wet:0})
  this.output=new Tone.Volume(-6)
  this.sat.chain(this.delay,this.output)
  this.voices=drumKit.map(([id])=>{
   const player=new Tone.Player(sample(id))
   const volume=new Tone.Volume(-18)
   player.chain(volume,this.sat)
   return {player,volume}
  })
 }
 sync(d,prev){
  if(prev===d)return
  this.sat.distortion=d.saturation
  this.sat.wet.rampTo(d.saturation===0?0:Math.min(1,d.saturation*1.4),.04)
  this.delay.wet.rampTo(d.delay,.05)
  this.delay.feedback.rampTo(d.feedback,.05)
  this.delay.delayTime.rampTo(Tone.Time(d.delayTime).toSeconds(),.05)
  this.output.volume.rampTo(d.volume,.04)
  d.tracks.forEach((t,i)=>{const v=this.voices[i];v.volume.volume.rampTo(t.mute?-100:t.level,.035);v.player.playbackRate=2**(t.tune/12)})
 }
 hit(i,time=Tone.now()){
  this.voices[i].player.start(time)
  if(i===3)this.voices[4].player.stop(time)
 }
 tick(i,time,d){d.tracks.forEach((t,j)=>{if(t.steps[i%16]&&!t.mute)this.hit(j,time)})}
 stop(){this.voices.forEach(v=>v.player.stop())}
 dispose(){this.voices.forEach(v=>{v.player.dispose();v.volume.dispose()});this.sat.dispose();this.delay.dispose();this.output.dispose()}
}
