import { useSyncExternalStore } from 'react'
import { initialDrums } from './drums.js'
import { initialCables } from './patch.js'

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
export const midiToNote = midi => NOTE_NAMES[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1)
export const keys = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
export const CHANNELS = ['A','B','C','D']
export const keyboardGroups = [
  {label:'A',ids:[0]}, {label:'B',ids:[1]}, {label:'C',ids:[2]}, {label:'D',ids:[3]},
  {label:'A+B',ids:[0,1]}, {label:'ВСЕ',ids:[0,1,2,3]},
]
const presets = [
  {name:'A / Электромотор',kind:'tone',wave:'sawtooth',volume:-11,pan:-.3,attack:.015,decay:.13,sustain:.45,release:.21,cutoff:780,resonance:2.4,drive:.15,delay:.1,reverb:.08,root:48,active:[0,2,4,6,8,10,12,14],pitch:[0,0,3,0,7,0,10,7],velocity:.71},
  {name:'B / Радиодеталь',kind:'tone',wave:'triangle',volume:-10,pan:.3,attack:.025,decay:.25,sustain:.38,release:.45,cutoff:2300,resonance:1.5,drive:.075,delay:.18,reverb:.18,root:60,active:[0,3,6,9,12,14],pitch:[0,3,7,10,7,3,12,10],velocity:.62},
  {name:'C / Катушка',kind:'tone',wave:'fmsine',volume:-17,pan:.1,attack:.04,decay:.25,sustain:.6,release:.55,cutoff:4200,resonance:1.2,drive:.045,delay:.24,reverb:.24,root:60,active:[1,5,9,13],pitch:[7,7,10,7,12,12,7,3],velocity:.56},
  {name:'D / Шумогенератор',kind:'noise',wave:'pink',volume:-9,pan:0,attack:.005,decay:.13,sustain:.48,release:.12,cutoff:5200,resonance:2.3,drive:.035,delay:.065,reverb:.1,root:60,active:[2,6,10,14],pitch:[0,0,0,7,0,0,0,12],velocity:.76},
]
export const initialTrack = (index, length = 16) => {
  const {active,pitch,velocity,...preset}=presets[index]
  return {
    id:index,...preset,feedback:.27,tremoloRate:4,tremoloDepth:0,
    octave:0,transpose:0,probability:1,length,mute:false,
    steps:Array.from({length},(_,i)=>({active:active.includes(i),pitch:pitch[i%8],velocity})),
  }
}
const makeState = () => ({
  power: false, playing: false, bpm: 112, master: -9, selected: 0, keyOctave: 4, tick: -1,
  tracks: presets.map((_,i)=>initialTrack(i)),
  drums: initialDrums(), cables: initialCables(),
  patchFx: {echoTime:270,echoFeedback:37,echoMix:64,satDrive:47,satMix:85},
})
let current = makeState()
const listeners = new Set()
function set(patch) {
  current = { ...current, ...(typeof patch === 'function' ? patch(current) : patch) }
  listeners.forEach(listener => listener())
}
export const store = {
  get: () => current,
  subscribe: listener => { listeners.add(listener); return () => listeners.delete(listener) },
  set,
  patchFx: patch => set(s=>({patchFx:{...s.patchFx,...patch}})),
  drums: patch => set(s=>({drums:{...s.drums,...patch}})),
  drum: (id,patch)=>set(s=>({drums:{...s.drums,tracks:s.drums.tracks.map((t,i)=>i===id?{...t,...patch}:t)}})),
  drumStep: (id,step)=>set(s=>({drums:{...s.drums,tracks:s.drums.tracks.map((t,i)=>i===id?{...t,steps:t.steps.map((v,j)=>j===step?!v:v)}:t)}})),
  track: (id, patch) => set(s => ({ tracks: s.tracks.map((t,i) => i === id ? {...t, ...patch} : t) })),
  step: (id, i, patch) => set(s => ({tracks: s.tracks.map((t,j) => j === id ? {...t, steps: t.steps.map((k,n) => n === i ? {...k,...patch} : k)} : t)})),
  randomize: id => {
    const scale = [0, 2, 3, 5, 7, 10, 12]
    set(s => ({ tracks: s.tracks.map((t,i) => i !== id ? t : {...t, steps: t.steps.map((step,n) => ({
      active: n === 0 || Math.random() > 0.36, pitch: scale[Math.floor(Math.random()*scale.length)], velocity: .48+Math.random()*.37
    }))})}))
  },
  clear: id => set(s=>({tracks:s.tracks.map((t,i)=>i===id ? {...t,steps:t.steps.map(x=>({...x,active:false}))}:t)})),
  reset: id => set(s=>({tracks:s.tracks.map((t,i)=>i===id?initialTrack(id):t)})),
}
export const useStore = () => useSyncExternalStore(store.subscribe, store.get)
