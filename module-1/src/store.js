import { useSyncExternalStore } from 'react'
import { advanced } from './config.js'

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
export const midiToNote = midi => NOTE_NAMES[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1)
export const keys = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
export const initialTrack = (index, length = advanced ? 16 : 8) => ({
  id: index,
  name: index ? 'B / Радиодеталь' : 'A / Электромотор',
  wave: index ? 'triangle' : 'sawtooth',
  volume: index ? -10 : -11, pan: index ? 0.3 : -0.3,
  attack: index ? 0.025 : 0.015, decay: index ? 0.25 : 0.13,
  sustain: index ? 0.38 : 0.45, release: index ? 0.45 : 0.21,
  cutoff: index ? 2300 : 780, resonance: index ? 1.5 : 2.4,
  drive: index ? 0.075 : 0.15, delay: index ? 0.18 : 0.10,
  feedback: 0.27, tremoloRate: 4, tremoloDepth: 0, reverb: index ? 0.18 : 0.08,
  root: index ? 60 : 48, octave: 0, transpose: 0, probability: 1,
  length, mute: false,
  steps: Array.from({length}, (_,i) => ({
    active: index ? [0,3,6,9,12,14].includes(i) : [0,2,4,6,8,10,12,14].includes(i),
    pitch: index ? [0,3,7,10,7,3,12,10][i%8] : [0,0,3,0,7,0,10,7][i%8],
    velocity: index ? 0.62 : 0.71,
  })),
})
const makeState = () => ({
  power: false, playing: false, bpm: 112, master: -9, selected: 0, keyOctave: 4, tick: -1,
  tracks: [initialTrack(0), initialTrack(1)]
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
