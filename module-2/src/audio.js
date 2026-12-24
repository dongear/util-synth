import * as Tone from 'tone'
import { store, midiToNote, keyboardGroups } from './store.js'
import { NoiseBank } from './noise.js'
import { advanced } from './config.js'
import { DrumEngine } from './drums.js'
import { sources,routeFor } from './patch.js'

const noiseCutoff=(track,midi)=>Math.min(8000,Math.max(100,track.cutoff*2**((midi-track.root)/12)))
const settingsKeys = ['wave','attack','decay','sustain','release','cutoff','resonance','drive','delay','feedback','reverb','volume','pan','mute','tremoloRate','tremoloDepth']
export class AudioEngine {
  constructor() { this.ready=false; this.startPromise=null; this.nodes=[]; this.tick=0; this.held=new Map(); this.previous=null }
  async powerOn() {
    if (this.ready) { await Tone.start(); return }
    if (this.startPromise) return this.startPromise
    this.startPromise = this.init()
    try { await this.startPromise } finally { this.startPromise = null }
  }
  async init() {
    await Tone.start()
    this.master = new Tone.Volume(-13)
    this.compressor = new Tone.Compressor(-22, 3)
    this.limiter = new Tone.Limiter(-2)
    this.analyser = new Tone.Analyser('waveform', 256)
    this.master.chain(this.compressor, this.limiter, Tone.getDestination())
    this.limiter.connect(this.analyser)
    const fx=store.get().patchFx
    this.patchEcho=new Tone.FeedbackDelay({delayTime:fx.echoTime/1000,maxDelay:2,feedback:fx.echoFeedback/100,wet:fx.echoMix/100}).connect(this.master)
    this.patchSat=new Tone.Distortion({distortion:fx.satDrive/100,wet:fx.satDrive===0?0:fx.satMix/100}).connect(this.master)
    this.patchSends=[]
    this.nodes = store.get().tracks.map(track => {
      const isNoise=track.kind==='noise'
      const synth = isNoise ? new Tone.AmplitudeEnvelope() : new Tone.PolySynth({voice:Tone.Synth,maxPolyphony:8,options:{oscillator:{type:'sine'}}})
      const noiseBank=isNoise?new NoiseBank(synth,track.wave):null
      const filter = new Tone.Filter(1000, 'lowpass', -24)
      const drive = new Tone.Distortion(0.1)
      const delay = new Tone.FeedbackDelay('8n', .25)
      const reverb = new Tone.JCReverb(.4)
      const channel = new Tone.Channel({volume: -12, pan: 0})
      const tremolo = advanced ? new Tone.Tremolo({frequency:4,depth:0,wet:1,spread:0}).start() : null
      if(tremolo) synth.chain(filter,drive,delay,reverb,tremolo,channel)
      else synth.chain(filter,drive,delay,reverb,channel)
      this.addPatchSends(channel)
      return {synth,filter,drive,delay,reverb,channel,...(tremolo?{tremolo}:{}),...(noiseBank?{noiseBank}:{})}
    })
    this.drums=new DrumEngine()
    this.addPatchSends(this.drums.output)
    this.ready=true
    this.previous=null
    this.sync()
    this.unsubscribe=store.subscribe(()=>this.sync())
    this.loop=new Tone.Loop(time=>this.onTick(time),'16n')
    store.set({power:true})
  }
  addPatchSends(node){
    const routes={m:new Tone.Gain(0),d:new Tone.Gain(0),s:new Tone.Gain(0)}
    routes.m.connect(this.master);routes.d.connect(this.patchEcho);routes.s.connect(this.patchSat)
    Object.values(routes).forEach(send=>node.connect(send))
    this.patchSends.push(routes)
  }
  async hitDrum(i){await this.powerOn();if(!store.get().drums.tracks[i].mute)this.drums.hit(i)}
  sync() {
    if (!this.ready) return
    const state=store.get(), prev=this.previous
    if (!prev || state.bpm!==prev.bpm) Tone.getTransport().bpm.value=state.bpm
    if (!prev || state.master!==prev.master) this.master.volume.rampTo(state.master, .04)
    state.tracks.forEach((t,i)=>{
      const p=prev?.tracks[i], n=this.nodes[i]
      if (p && settingsKeys.every(k=>p[k]===t[k])) return
      if (!p || ['wave','attack','decay','sustain','release'].some(k=>p[k]!==t[k])) {
        const envelope={attack:t.attack,decay:t.decay,sustain:t.sustain,release:t.release}
        if(n.noiseBank){n.noiseBank.setType(t.wave);n.synth.set(envelope)}
        else n.synth.set({oscillator:{type:t.wave},envelope})
      }
      if(!p||t.cutoff!==p.cutoff) {
        const heldVoice=this.heldNoiseVoice(i)
        n.filter.frequency.rampTo(n.noiseBank&&heldVoice?noiseCutoff(t,heldVoice.midi):t.cutoff,.06)
      }
      n.filter.Q.rampTo(t.resonance,.05)
      n.drive.distortion=t.drive
      n.drive.wet.rampTo(t.drive===0?0:0.62,.05)
      n.delay.wet.rampTo(t.delay,.05)
      n.delay.feedback.rampTo(t.feedback,.05)
      n.reverb.wet.rampTo(t.reverb,.05)
      n.channel.volume.rampTo(t.volume,.05)
      n.channel.pan.rampTo(t.pan,.05)
      n.channel.mute=t.mute
      if(n.tremolo){n.tremolo.frequency.rampTo(t.tremoloRate,.05);n.tremolo.depth.rampTo(t.tremoloDepth,.07)}
    })
    if(!prev||state.cables!==prev.cables)this.patchSends.forEach((s,i)=>{
      const dest=routeFor(sources[i],state.cables)
      Object.entries(s).forEach(([key,send])=>send.gain.rampTo(key===dest?1:0,.04))
    })
    const fx=state.patchFx, pfx=prev?.patchFx
    if(!pfx||fx.echoTime!==pfx.echoTime)this.patchEcho.delayTime.rampTo(fx.echoTime/1000,.05)
    if(!pfx||fx.echoFeedback!==pfx.echoFeedback)this.patchEcho.feedback.rampTo(fx.echoFeedback/100,.05)
    if(!pfx||fx.echoMix!==pfx.echoMix)this.patchEcho.wet.rampTo(fx.echoMix/100,.05)
    if(!pfx||fx.satDrive!==pfx.satDrive)this.patchSat.distortion=fx.satDrive/100
    if(!pfx||fx.satMix!==pfx.satMix||fx.satDrive!==pfx.satDrive)this.patchSat.wet.rampTo(fx.satDrive===0?0:fx.satMix/100,.05)
    this.drums.sync(state.drums,prev?.drums)
    if(prev&&state.bpm!==prev.bpm){
      this.drums.delay.delayTime.rampTo(Tone.Time(state.drums.delayTime).toSeconds(),.05)
    }
    this.previous=state
  }
  onTick(time) {
    const state=store.get(), i=this.tick++
    state.tracks.forEach((track,index)=>{
      const step=track.steps[i%track.length]
      if (!step?.active || track.mute || Math.random()>track.probability) return
      const midi=track.root+track.octave*12+track.transpose+step.pitch, n=this.nodes[index]
      if(n.noiseBank){
        // Noise has no definite pitch: a step's note shifts the resonant cutoff.
        if(this.heldNoiseVoice(index))return
        n.filter.frequency.setValueAtTime(noiseCutoff(track,midi),time)
        n.synth.triggerAttackRelease('16n',time,step.velocity)
      } else n.synth.triggerAttackRelease(midiToNote(midi),'16n',time,step.velocity)
    })
    this.drums.tick(i,time,state.drums)
    Tone.getDraw().schedule(()=>{ if(store.get().playing) store.set({tick:i}) },time)
  }
  async play() {
    await this.powerOn()
    if(store.get().playing) return
    const transport=Tone.getTransport()
    transport.stop()
    transport.position=0
    this.tick=0
    store.set({playing:true,tick:0})
    this.loop.start(0)
    transport.start('+0.04')
  }
  stop() {
    if(!this.ready) return
    this.loop.stop(0)
    Tone.getTransport().stop()
    this.tick=0
    this.releaseAll()
    this.drums.stop()
    store.set({playing:false,tick:-1})
  }
  async press(keyId, midi, selected) {
    // Store pending keys before async audio initialization to avoid stuck notes.
    if(this.held.has(keyId)) return
    const record = {midi,voices:[],pending:true}
    this.held.set(keyId,record)
    try { await this.powerOn() } catch(error) { this.held.delete(keyId); throw error }
    if(this.held.get(keyId)!==record) return
    const state=store.get()
    const ids=keyboardGroups[selected]?.ids??[0]
    record.voices=ids.filter(i=>!state.tracks[i].mute).map(i=>{
      const t=state.tracks[i], shifted=midi+t.octave*12+t.transpose, note=midiToNote(shifted), n=this.nodes[i], now=Tone.now()
      if(n.noiseBank){
        n.filter.frequency.cancelScheduledValues(now)
        n.filter.frequency.setValueAtTime(noiseCutoff(t,shifted),now)
        n.synth.cancel(now).triggerAttack(now,.68)
      } else n.synth.triggerAttack(note,now,.68)
      return {i,note,midi:shifted}
    })
    record.pending=false
  }
  heldNoiseVoice(index) {
    return [...this.held.values()].reverse().flatMap(record=>record.voices).find(v=>v.i===index)
  }
  release(keyId) {
    const record=this.held.get(keyId)
    this.held.delete(keyId)
    if(record && this.ready) record.voices.forEach(({i,note})=>{
      const n=this.nodes[i], now=Tone.now()
      if(n.noiseBank){
        const remaining=this.heldNoiseVoice(i)
        if(remaining)n.filter.frequency.setValueAtTime(noiseCutoff(store.get().tracks[i],remaining.midi),now)
        else n.synth.cancel(now).triggerRelease(now)
      } else n.synth.triggerRelease(note,now)
    })
  }
  releaseAll() {
    this.held.clear()
    if(this.ready) this.nodes.forEach(n=>{const now=Tone.now(); if(n.noiseBank)n.synth.cancel(now).triggerRelease(now); else n.synth.releaseAll(now)})
  }
  waveform() { return this.ready ? this.analyser.getValue() : null }
  deactivate() {
    this.stop()
    if(this.ready) {
      this.unsubscribe?.()
      this.loop.dispose()
      this.nodes.forEach(n=>Object.values(n).forEach(x=>x.dispose()))
      this.drums.dispose()
      this.patchSends.forEach(s=>Object.values(s).forEach(x=>x.dispose()))
      ;[this.patchEcho,this.patchSat,this.master,this.compressor,this.limiter,this.analyser].forEach(x=>x.dispose())
      this.nodes=[]; this.ready=false
      store.set({power:false})
    }
  }
}
export const engine=new AudioEngine()
