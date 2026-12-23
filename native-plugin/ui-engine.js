// Alternate engine compiled only into the VST3 editor: no Web Audio output.
// The host renders audio; the front end merely exchanges state and commands.
import {store,keyboardGroups} from '../module-2/src/store.js'
const backend=window.__JUCE__?.backend
let suppress=false,loaded=false,lastSent='',samples=[],hostRunning=false
const ids=new Map();let serial=0
function send(name,payload){backend?.emitEvent(name,payload)}
function snapshot(){
 const {tick,...s}=store.get();return JSON.stringify(s)
}
function update(patch){
 suppress=true
 try{store.set(patch);lastSent=snapshot()}finally{suppress=false}
}
function sync(){
 if(suppress||!loaded)return
 const json=snapshot();if(json!==lastSent){lastSent=json;send('utilState',json)}
}
store.subscribe(sync)
const command=(type,props={})=>send('utilCommand',{type,...props})
export const engine={
 ready:false,
 async powerOn(){if(!backend)throw new Error('Этот интерфейс работает в VST3');store.set({power:true});this.ready=true},
 async play(){await this.powerOn();if(!store.get().playing){store.set({playing:true,tick:0});command(3)}},
 stop(){store.set({playing:false,tick:-1});command(4)},
 async press(keyId,midi,selected){
  if(ids.has(keyId))return
  const key=(++serial)%65000
  ids.set(keyId,key)
  try{await this.powerOn()}catch(e){ids.delete(keyId);throw e}
  if(ids.get(keyId)!==key)return
  const mask=(keyboardGroups[selected]?.ids||[0]).reduce((n,i)=>n|(1<<i),0)
  command(0,{key,midi,mask,velocity:.68})
 },
 release(keyId){const key=ids.get(keyId);ids.delete(keyId);if(key!==undefined)command(1,{key})},
 releaseAll(){ids.clear();command(5)},
 waveform(){return samples},
 async hitDrum(i){await this.powerOn();command(2,{midi:i,velocity:1})},
 deactivate(){this.stop();this.releaseAll();this.ready=false;store.set({power:false,tick:-1})},
}
if(backend){
 backend.addEventListener('utilRestore',payload=>{
  try{const state=typeof payload==='string'?JSON.parse(payload):payload
   if(state?.tracks?.length===4&&state?.drums?.tracks?.length===8){
    loaded=true;engine.ready=state.power!==false;update({...state,power:state.power!==false,tick:-1})
   }
  }catch(e){console.error('UTIL restore',e)}
 })
 backend.addEventListener('utilMonitor',m=>{
  if(!loaded)return
  samples=Array.isArray(m.wave)?m.wave:[]
  const s=store.get(),patch={}
  if(m.tick!==s.tick)patch.tick=m.tick
  if(typeof m.master==='number'&&Math.abs(m.master-s.master)>.001)patch.master=m.master
  if(Array.isArray(m.cutoff)&&m.cutoff.some((v,i)=>Math.abs(v-s.tracks[i].cutoff)>.1))patch.tracks=s.tracks.map((t,i)=>({...t,cutoff:m.cutoff[i]}))
  if(Math.abs(m.drumDrive-s.drums.saturation)>.0001||Math.abs(m.drumDelay-s.drums.delay)>.0001)patch.drums={...s.drums,saturation:m.drumDrive,delay:m.drumDelay}
  // Host tempo is authoritative during transport; the knob is free in preview.
  if((m.hostRunning||hostRunning)&&Math.abs(s.bpm-m.hostBpm)>.05)patch.bpm=Math.round(m.hostBpm*100)/100
  hostRunning=m.hostRunning
  if(Object.keys(patch).length)update(patch)
 })
 // Request after the WebView has mounted; host owns state even with the editor closed.
 const request=()=>{if(!loaded)send('utilRequest',null)}
 window.addEventListener('load',request,{once:true})
 const requestTimer=setInterval(()=>{if(loaded)clearInterval(requestTimer);else request()},400)
}
