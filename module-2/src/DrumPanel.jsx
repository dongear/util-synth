import React from 'react'
import {store} from './store.js'
import {engine} from './audio.js'
import led from './assets/led-square.webp?inline'

export function DrumPanel({state,Range,run,busy}){
 const d=state.drums,t=d.tracks[d.selected]
 const knob=(label,key,min,max,step,unit)=> <Range key={key} label={label} value={d[key]} min={min} max={max} step={step} unit={unit} onChange={v=>store.drums({[key]:v})} testid={'drum-'+key}/>
 const voiceKnob=(label,key,min,max,step,unit)=> <Range key={key} label={label} value={t[key]} min={min} max={max} step={step} unit={unit} onChange={v=>store.drum(d.selected,{[key]:v})} testid={'drum-'+key}/>
 return <section className="drum-machine panel" style={{'--led-photo':'url("'+led+'")'}}>
  <header className="panel-title drum-header"><div><h2>УТИЛЬ / БИТ</h2><p>808-style • 8 ударных голосов / 16 шагов</p></div><div className="seq-counter">{state.playing?String(state.tick%16+1).padStart(2,'0'):'--'}</div></header>
  <div className="drum-deck">
   <div className="drum-display"><span>PART {t.id}</span><strong>{t.name}</strong><span>{state.bpm} BPM · {state.playing?'RUN':'STOP'}</span></div>
   <div className="drum-transport"><button className={state.playing?'lit':''} disabled={busy} onClick={()=>run(()=>engine.play())}>PLAY</button><button onClick={()=>engine.stop()}>STOP</button><button onClick={()=>store.drum(d.selected,{mute:!t.mute})} className={t.mute?'lit':''} aria-pressed={t.mute}>MUTE</button></div>
  </div>
  <div className="drum-pads">{d.tracks.map((v,i)=><button key={v.id} className={'drum-pad '+(d.selected===i?'chosen':'')+(v.mute?' muted-pad':'')} aria-label={'Ударить '+v.name} data-testid={'pad-'+i} onClick={()=>{store.drums({selected:i});run(()=>engine.hitDrum(i))}}><span>{v.id}</span><small>{v.name}</small></button>)}</div>
  <div className="drum-knobs">
   {voiceKnob('Тон','tune',-12,12,1,' st')}{voiceKnob('Уровень','level',-36,0,1,' dB')}{knob('Сатурация','saturation',0,.8,.01,'')}{knob('Delay','delay',0,.65,.01,'')}{knob('Feedback','feedback',0,.7,.01,'')}{knob('Громкость','volume',-36,0,1,' dB')}
  </div>
  <div className="drum-time"><label>Время эха <select value={d.delayTime} onChange={e=>store.drums({delayTime:e.target.value})}><option>4n</option><option>8n</option><option>8t</option><option>16n</option></select></label><span>Общий темп с синтезатором</span></div>
  <section className="drum-pattern">
   <header><h2>Паттерн</h2><div><button onClick={()=>store.drum(d.selected,{steps:Array.from({length:16},()=>Math.random()<.3)})}>Случайно</button><button onClick={()=>store.drum(d.selected,{steps:Array(16).fill(false)})}>Очистить {t.id}</button><button onClick={()=>store.drums({tracks:d.tracks.map(v=>({...v,steps:Array(16).fill(false)}))})}>Очистить всё</button></div></header>
   <div className="drum-matrix">
    <i/>{Array.from({length:16},(_,i)=><span className={'step-number '+(state.playing&&state.tick%16===i?'beat-playing':'')} key={i}>{i+1}</span>)}
    {d.tracks.map((v,i)=><React.Fragment key={v.id}><button className={'drum-row-label '+(d.selected===i?'chosen':'')} aria-label={'Выбрать '+v.name} onClick={()=>store.drums({selected:i})}>{v.id}</button>{v.steps.map((on,j)=><button key={j} className={'drum-step '+(on?'led-on':'')+(state.playing&&state.tick%16===j?' playing-step':'')+(j%4===0?' group-start':'')} data-testid={'drum-step-'+i+'-'+j} aria-label={v.name+' шаг '+(j+1)} aria-pressed={on} title={v.name+' / '+(j+1)} onClick={()=>store.drumStep(i,j)}><span className="smd-led"/></button>)}</React.Fragment>)}
   </div>
  </section>
  <p className="signal">808-STYLE / СИНТЕЗ → SAT → DELAY → OUT E</p>
 </section>
}
