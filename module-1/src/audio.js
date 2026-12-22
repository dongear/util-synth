import * as Tone from 'tone'
import { store, midiToNote } from './store.js'
import { advanced } from './config.js'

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
    this.nodes = [0,1].map(() => {
      const synth = new Tone.PolySynth({voice:Tone.Synth,maxPolyphony:8,options:{oscillator:{type:'sine'}}})
      const filter = new Tone.Filter(1000, 'lowpass', -24)
      const drive = new Tone.Distortion(0.1)
      const delay = new Tone.FeedbackDelay('8n', .25)
      const reverb = new Tone.JCReverb(.4)
      const channel = new Tone.Channel({volume: -12, pan: 0})
      const tremolo = advanced ? new Tone.Tremolo({frequency:4,depth:0,wet:1,spread:0}).start() : null
      if(tremolo) synth.chain(filter,drive,delay,reverb,tremolo,channel,this.master)
      else synth.chain(filter,drive,delay,reverb,channel,this.master)
      return {synth,filter,drive,delay,reverb,channel,...(tremolo?{tremolo}:{})}
    })
    this.ready=true
    this.previous=null
    this.sync()
    this.unsubscribe=store.subscribe(()=>this.sync())
    this.loop=new Tone.Loop(time=>this.onTick(time),'16n')
    store.set({power:true})
  }
  sync() {
    if (!this.ready) return
    const state=store.get(), prev=this.previous
    if (!prev || state.bpm!==prev.bpm) Tone.getTransport().bpm.value=state.bpm
    if (!prev || state.master!==prev.master) this.master.volume.rampTo(state.master, .04)
    state.tracks.forEach((t,i)=>{
      const p=prev?.tracks[i], n=this.nodes[i]
      if (p && settingsKeys.every(k=>p[k]===t[k])) return
      if (!p || ['wave','attack','decay','sustain','release'].some(k=>p[k]!==t[k])) {
        n.synth.set({ oscillator:{type:t.wave}, envelope:{attack:t.attack,decay:t.decay,sustain:t.sustain,release:t.release} })
      }
      n.filter.frequency.rampTo(t.cutoff,.06)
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
    this.previous=state
  }
  onTick(time) {
    const state=store.get(), i=this.tick++
    state.tracks.forEach((track,index)=>{
      const step=track.steps[i%track.length]
      if (!step?.active || track.mute || Math.random()>track.probability) return
      const note=midiToNote(track.root+track.octave*12+track.transpose+step.pitch)
      this.nodes[index].synth.triggerAttackRelease(note,'16n',time,step.velocity)
    })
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
    const ids=selected===2?[0,1]:[selected]
    record.voices=ids.filter(i=>!state.tracks[i].mute).map(i=>{
      const t=state.tracks[i], note=midiToNote(midi+t.octave*12+t.transpose)
      this.nodes[i].synth.triggerAttack(note,Tone.now(),.68)
      return {i,note}
    })
    record.pending=false
  }
  release(keyId) {
    const record=this.held.get(keyId)
    this.held.delete(keyId)
    if(record && this.ready) record.voices.forEach(({i,note})=>this.nodes[i].synth.triggerRelease(note,Tone.now()))
  }
  releaseAll() {
    this.held.clear()
    if(this.ready) this.nodes.forEach(n=>n.synth.releaseAll(Tone.now()))
  }
  waveform() { return this.ready ? this.analyser.getValue() : null }
  deactivate() {
    this.stop()
    if(this.ready) {
      this.unsubscribe?.()
      this.loop.dispose()
      this.nodes.forEach(n=>Object.values(n).forEach(x=>x.dispose()))
      ;[this.master,this.compressor,this.limiter,this.analyser].forEach(x=>x.dispose())
      this.nodes=[]; this.ready=false
      store.set({power:false})
    }
  }
}
export const engine=new AudioEngine()
