import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { advanced, model, title } from './config.js'
import { store, useStore, midiToNote, CHANNELS, keyboardGroups } from './store.js'
import { NOISE_TYPES } from './noise.js'
import { engine } from './audio.js'
import {usePatch,PatchStrip,PatchWires} from './PatchRack.jsx'
import {DrumPanel} from './DrumPanel.jsx'
import keyboardPhoto from './assets/keyboard.webp?inline'

const fmt = (v, suffix) => typeof v === 'number' ? (Math.abs(v) < 1 && v !== 0 ? v.toFixed(2) : Number(v.toFixed(2))) + (suffix || '') : v
const controls = [
  ['attack','Атака',.005,1,.005,' s'],['decay','Спад',.01,1,.01,' s'],
  ['sustain','Сустейн',0,1,.01,''],['release','Затухание',.015,2,.005,' s'],
  ['cutoff','Частота среза',100,8000,10,' Hz'],['resonance','Резонанс',.1,12,.1,''],
  ['drive','Искажение',0,.8,.01,''],['delay','Delay',0,.65,.01,''],
  ['feedback','Обратная связь',0,.7,.01,''],['reverb','Reverb',0,.65,.01,''],
  ['volume','Громкость',-36,-5,1,' dB'],['pan','Панорама',-1,1,.05,''],
]
const keyboardKeys='awsedftgyhujk'
// Photos of the 13 original keycaps, sampled without altering the source photograph.
const keyPositions=[[339,889],[406,816],[411,887],[475,815],[485,882],[559,882],[623,810],[636,880],[698,810],[710,878],[774,807],[784,875],[859,873]]
const keySlots=[1,2,3,4,5,7,8,9,10,11,12,13,15]
const accidentals=new Set([1,3,6,8,10])

function Range({label, value, min, max, step, unit, onChange, testid, showSign=false}) {
  const ratio=(value-min)/(max-min)
  const drag=useRef(null)
  function move(e){if(!drag.current)return;const d=drag.current;const raw=d.value+(d.y-e.clientY+e.clientX-d.x)/(140*d.scale)*(max-min);onChange(Math.max(min,Math.min(max,Number((Math.round(raw/step)*step).toFixed(4)))))}
  return <label className="control">
    <span className="control-label">{label}</span>
    <div className="knob-mount" style={{'--progress':ratio*270+'deg'}}><div className="knob" aria-hidden="true" style={{'--turn': (ratio*270-135)+'deg'}}
      onPointerDown={e=>{e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);drag.current={x:e.clientX,y:e.clientY,value,scale:e.currentTarget.getBoundingClientRect().width/e.currentTarget.offsetWidth||1}}}
      onPointerMove={move} onPointerUp={()=>{drag.current=null}} onPointerCancel={()=>{drag.current=null}}><span/></div></div>
    <input type="range" min={min} max={max} step={step} value={value}
      onChange={e=>onChange(Number(e.target.value))} aria-label={label} data-testid={testid}/>
    <output>{showSign&&value>0?'+':''}{fmt(value,unit)}</output>
  </label>
}
function PatchEffects({fx}) {
  const groups=[
    ['ECHO', 'echo', [['echoTime','Время',25,1500,5,' ms','time'],['echoFeedback','Feedback',0,80,1,' %','feedback'],['echoMix','Mix',0,100,1,' %','mix']]],
    ['SAT / САТУРАЦИЯ', 'sat', [['satDrive','Drive',0,100,1,' %','drive'],['satMix','Mix',0,100,1,' %','mix']]],
  ]
  return <section className="patch-fx-panel" aria-label="Общие эффекты коммутации">
    {groups.map(([name,group,params])=><section className={'patch-effect '+group} key={group} aria-label={name}>
      <h2>{name}</h2><div className="patch-fx-knobs">
      {params.map(([key,label,min,max,step,unit,id])=><Range key={key} label={label} value={fx[key]} min={min} max={max} step={step} unit={unit} onChange={v=>store.patchFx({[key]:v})} testid={'patch-'+group+'-'+id}/>)}
      </div>
    </section>)}
  </section>
}
function Scope({power}) {
  const canvas=useRef(null)
  useEffect(()=>{
    let request
    function draw() {
      const el=canvas.current
      if(!el)return
      const ctx=el.getContext('2d'), w=el.width,h=el.height
      ctx.fillStyle=power?'#95a849':'#68784a'; ctx.fillRect(0,0,w,h)
      ctx.strokeStyle=power?'#768944':'#5f6e45';ctx.lineWidth=1
      for(let x=0;x<w;x+=w/12){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,h);ctx.stroke()}
      for(let y=0;y<h;y+=h/6){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke()}
      const samples=power?engine.waveform():null
      ctx.strokeStyle=power?'#1f3115':'#4c6037';ctx.lineWidth=3;ctx.beginPath()
      for(let i=0;i<w;i++){
        const s=samples? samples[Math.min(samples.length-1,Math.floor(i/w*samples.length))]:0
        const y=h/2-Math.max(-1,Math.min(1,(s||0)*3))*h*.44
        i?ctx.lineTo(i,y):ctx.moveTo(i,y)
      }
      ctx.stroke()
      request=requestAnimationFrame(draw)
    }
    draw();return()=>cancelAnimationFrame(request)
  },[power])
  return <canvas aria-label="Осциллограмма звука" ref={canvas} width="720" height="130" className="scope"/>
}
function Voice({track,id,selected}) {
  const update=(k,v)=>store.track(id,{[k]:v})
  const noise=track.kind==='noise'
  return <section className={'voice panel '+(noise?'noise-voice ':'')+(keyboardGroups[selected].ids.includes(id)?'selected':'')} data-testid={'voice-'+id}>
    <header className="panel-title"><span className="channel-letter">{CHANNELS[id]}</span><div><h2>{track.name.split(' / ')[1]}</h2><p>Голос {id+1} · {noise?'генератор шума':'полифонический'}</p></div><button className={track.mute?'lit':''} onClick={()=>update('mute',!track.mute)} aria-pressed={track.mute}>MUTE</button></header>
    <div className="wave-row">
      <label>{noise?'Тип шума':'Осциллятор'}<select aria-label={noise?'Тип шума':'Осциллятор '+(id+1)} value={track.wave} onChange={e=>update('wave',e.target.value)}>{noise?NOISE_TYPES.map(([w,label])=><option key={w} value={w}>{label}</option>):['sine','triangle','sawtooth','square','fmsine','amsine','fatsawtooth','pwm'].map(w=><option key={w} value={w}>{w}</option>)}</select></label>
      <label>{noise?'Октава фильтра':'Октава'}<select value={track.octave} onChange={e=>update('octave',Number(e.target.value))} aria-label={'Октава голоса '+(id+1)}>{[-2,-1,0,1,2].map(n=><option key={n} value={n}>{n>0?'+'+n:n}</option>)}</select></label>
    </div>
    <div className="knob-grid">{(advanced?[...controls,['tremoloRate','LFO частота',.1,14,.1,' Hz'],['tremoloDepth','LFO глубина',0,1,.05,'']]:controls).map(([k,label,min,max,step,unit])=><Range key={k} label={label} min={min} max={max} step={step} unit={unit} value={track[k]} onChange={v=>update(k,v)} testid={'voice-'+id+'-'+k}/>)}</div>
    <p className="signal">{noise?'NOISE':'OSC'} → ADSR → LPF → DRIVE → DELAY → REVERB → LFO → PAN / LEVEL</p>
  </section>
}
function Sequencer({state,ids=[0,1,2,3]}) {
  return <section className="panel sequencer" data-testid="sequencer">
    <header className="panel-title"><div><h2>{advanced?'Секвенсор / работа на ходу':'Секвенсор / 8 шагов'}</h2><p>{ids.length===1?"Паттерн шумового голоса":"Три независимых паттерна"}</p></div><div className="seq-counter"><span>{state.tick<0?'--':String(state.tick%(advanced?16:8)+1).padStart(2,'0')}</span></div></header>
    {state.tracks.map((t,idx)=>ids.includes(idx)&&<div className="track" key={idx}>
      <div className="track-head">
        <b>{CHANNELS[idx]} · {t.name.split(' / ')[1]}{t.kind==='noise'&&<small className="noise-note"> · нота меняет частоту фильтра</small>}</b>
        <div className="track-actions">
          {advanced&&<><label>Длина <select aria-label={'Длина паттерна '+idx} value={t.length} onChange={e=>store.track(idx,{length:Number(e.target.value)})}>{Array.from({length:16},(_,i)=><option key={i+1}>{i+1}</option>)}</select></label>
          <label>Трансп. <select aria-label={'Транспозиция '+idx} value={t.transpose} onChange={e=>store.track(idx,{transpose:Number(e.target.value)})}>{Array.from({length:25},(_,i)=>i-12).map(n=><option key={n}>{n}</option>)}</select></label>
          <label className="probability">Вероятность <input type="range" min="0" max="1" step=".05" value={t.probability} onChange={e=>store.track(idx,{probability:Number(e.target.value)})}/><output>{Math.round(t.probability*100)}%</output></label>
          <button onClick={()=>store.randomize(idx)}>Случайно</button></>}
          <button onClick={()=>store.clear(idx)}>Очистить</button><button onClick={()=>store.reset(idx)}>Сброс</button>
        </div>
      </div>
      <div className={'step-grid '+(advanced?'sixteen':'eight')}>
        {t.steps.map((s,i)=><div key={i} className={'step '+(i>=t.length?'excluded':'')+' '+(state.playing&&state.tick%t.length===i?'current':'')}>
          <button aria-pressed={s.active} aria-label={'Голос '+(idx+1)+' шаг '+(i+1)} className={s.active?'on':''} onClick={()=>store.step(idx,i,{active:!s.active})}>{String(i+1).padStart(2,'0')}</button>
          <select aria-label={(t.kind==='noise'?'Тон фильтра ':'Нота ')+idx+' '+i} value={s.pitch} onChange={e=>store.step(idx,i,{pitch:Number(e.target.value)})}>
            {Array.from({length:25},(_,k)=>k-12).map(p=><option key={p} value={p}>{midiToNote(t.root+t.octave*12+t.transpose+p)}</option>)}
          </select>
          {advanced&&<input type="range" min=".2" max="1" step=".05" value={s.velocity} aria-label={'Акцент '+idx+' '+i} onChange={e=>store.step(idx,i,{velocity:Number(e.target.value)})}/>}
        </div>)}
      </div>
    </div>)}
  </section>
}
function Keyboard({state, report}) {
  const [pressed,setPressed]=useState([])
  const held=useRef(new Set())
  function press(id,offset) {
    if(held.current.has(id))return
    held.current.add(id);setPressed([...held.current])
    const current=store.get()
    engine.press(id,12*(current.keyOctave+1)+offset,current.selected).catch(err=>{
      release(id);report(err.message)
    })
  }
  function release(id) {
    if(!held.current.delete(id))return
    setPressed([...held.current]);engine.release(id)
  }
  function releaseHeld() {
    // Release the exact notes originally attacked, including pending presses.
    for(const id of held.current)engine.release(id)
    held.current.clear();setPressed([])
  }
  function changeOctave(e) {
    releaseHeld()
    store.set({keyOctave:Number(e.currentTarget.value)})
    // The committed octave selector must not consume the next musical key.
    e.currentTarget.blur()
  }
  useEffect(()=>{
    const keyIndex=e=>{
      const key=e.code?.startsWith('Key')?e.code.slice(3).toLowerCase():e.key?.toLowerCase()
      return key?.length===1?keyboardKeys.indexOf(key):-1
    }
    const isTextEntry=target=>Boolean(target?.isContentEditable||target?.closest?.('textarea,input:not([type="range"]):not([type="checkbox"]):not([type="radio"])'))
    const down=e=>{
      // Range sliders and closed dropdowns are instrument controls, not text
      // fields. Musical shortcuts must still work when one retains focus.
      if(e.defaultPrevented||isTextEntry(e.target)||e.ctrlKey||e.metaKey||e.altKey||e.isComposing||e.repeat)return
      const i=keyIndex(e);if(i<0)return
      e.preventDefault();press('key-'+i,i)
    }
    const up=e=>{
      const i=keyIndex(e);if(i>=0&&held.current.has('key-'+i)){e.preventDefault();release('key-'+i)}
    }
    const blur=()=>{releaseHeld();engine.releaseAll()}
    const visibility=()=>{if(document.hidden)blur()}
    window.addEventListener('keydown',down);window.addEventListener('keyup',up);window.addEventListener('blur',blur)
    document.addEventListener('visibilitychange',visibility)
    return()=>{window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);window.removeEventListener('blur',blur);document.removeEventListener('visibilitychange',visibility);engine.releaseAll()}
  },[])
  return <section className="panel keyboard key-module">
    <header className="panel-title"><div><h2>Клавиатура</h2><p>Мышь или клавиши A W S E D F T G Y H U J K</p></div><div className="key-options">
      <div className="switch-group">{keyboardGroups.map(({label:s},i)=><button key={s} onClick={()=>store.set({selected:i})} aria-pressed={state.selected===i} className={state.selected===i?'lit':''}>{s}</button>)}</div>
      <label>Октава <select aria-label="Октава клавиатуры" value={state.keyOctave} onChange={changeOctave}>{[2,3,4,5,6].map(n=><option key={n}>{n}</option>)}</select></label>
    </div></header>
    <div className="salvaged-keybed" style={{'--keyboard-photo': 'url("'+keyboardPhoto+'")'}}>
      <div className="keybed-wiring" aria-hidden="true"><i/><i/><i/></div>
      {Array.from({length:13},(_,i)=>{
        const [x,y]=keyPositions[i], w=70,h=70
        const active=pressed.includes('key-'+i)||pressed.includes('pointer-'+i)||pressed.includes('button-'+i), sharp=accidentals.has(i)
        const note=midiToNote(12*(state.keyOctave+1)+i)
        const capStyle={'--photo-sx':2048/w*100+'%','--photo-sy':1536/h*100+'%','--photo-x':(x-w/2)/(2048-w)*100+'%','--photo-y':(y-h/2)/(1536-h)*100+'%'}
        return <button key={i} className={'salvaged-key photo-key'+(sharp?' accidental':' natural')+(active?' held':'')} style={{gridColumn:keySlots[i]+' / span 2',gridRow:sharp?1:2,...capStyle}} data-testid={'key-'+i} aria-label={note+' ('+keyboardKeys[i].toUpperCase()+')'} aria-pressed={active}
          onPointerDown={e=>{e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);press('pointer-'+i,i)}}
          onPointerUp={()=>release('pointer-'+i)} onPointerCancel={()=>release('pointer-'+i)} onLostPointerCapture={()=>release('pointer-'+i)}
          onKeyDown={e=>{if((e.key===' '||e.key==='Enter')&&!e.repeat){e.preventDefault();press('button-'+i,i)}}}
          onKeyUp={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();release('button-'+i)}}} onBlur={()=>release('button-'+i)}>
          <span className="key-socket"><span className="keycap" aria-hidden="true"/></span><span className="key-note">{note}<small>{keyboardKeys[i].toUpperCase()}</small></span>
        </button>
      })}
    </div>
  </section>
}
export default function App(){
  const state=useStore(),[error,setError]=useState(''),[busy,setBusy]=useState(false),[zoom,setZoom]=useState(100)
  const run=async fn=>{setError('');setBusy(true);try{await fn()}catch(err){console.error(err);setError('Ошибка аудио: '+err.message)}finally{setBusy(false)}}
  const patch=usePatch(),stage=useRef(null),scroller=useRef(null),core=useRef(null),noise=useRef(null),drum=useRef(null)
  const zoomAnchor=useRef(null)
  const jump=(ref,smooth=true)=>{
    if(scroller.current&&ref.current&&stage.current){
      const scroll=scroller.current
      scroll.scrollTo({left:scroll.scrollLeft+ref.current.getBoundingClientRect().left-scroll.getBoundingClientRect().left-18*zoom/100,behavior:smooth?'smooth':'instant'})
    }
  }
  function changeZoom(next){
    const value=Math.min(120,Math.max(30,next)), scroll=scroller.current
    if(value===zoom)return
    if(scroll)zoomAnchor.current=(scroll.scrollLeft+scroll.clientWidth/2)/(zoom/100)
    setZoom(value)
  }
  useLayoutEffect(()=>{jump(core,false)},[])
  useLayoutEffect(()=>{
    const scroll=scroller.current
    if(scroll&&zoomAnchor.current!==null){
      scroll.scrollLeft=zoomAnchor.current*zoom/100-scroll.clientWidth/2
      zoomAnchor.current=null
    }
  },[zoom])
  const strip=variant=><PatchStrip variant={variant} cables={state.cables} patch={patch}/>
  return <main className="model-02 rack-app">
    <nav className="rack-nav"><div className="rack-nav-buttons"><button onClick={()=>jump(noise)}>← ШУМ</button><button onClick={()=>jump(core)}>СИНТЕЗАТОР</button><button onClick={()=>jump(drum)}>ДРАМЫ →</button></div><div className="rack-zoom" role="group" aria-label="Масштаб стойки"><button aria-label="Отдалить" title="Отдалить" data-testid="zoom-out" disabled={zoom<=30} onClick={()=>changeZoom(zoom-10)}>−</button><button aria-label="Вернуть масштаб 100%" title="Вернуть 100%" data-testid="zoom-reset" onClick={()=>changeZoom(100)}>{zoom}%</button><button aria-label="Приблизить" title="Приблизить" data-testid="zoom-in" disabled={zoom>=120} onClick={()=>changeZoom(zoom+10)}>+</button></div><div className="patch-status" role="status">{patch.message}</div><div className="patch-actions">{patch.pending&&<button onClick={patch.cancel}>Оставить вынутым</button>}<button onClick={patch.reset}>Сброс проводов</button></div></nav>
    <div className="rack-scroll" ref={scroller}><div className="rack-stage" ref={stage} style={{zoom:zoom/100}}>
     <PatchWires stage={stage} cables={state.cables} pending={patch.pending} zoom={zoom}/>
     <section className="rack-unit noise-unit" ref={noise}>{strip('noise')}<div className="housing"><div className="chassis-side"/><div className="chassis-foot"/><div className="machine side-machine">
       <header className="side-heading"><h2>ШУМОВОЙ МОДУЛЬ</h2><span>D / OUT</span></header>
       <Voice track={state.tracks[3]} id={3} selected={state.selected}/><Sequencer state={state} ids={[3]}/>
     </div></div></section>
     <section className="rack-unit core-unit" ref={core}>{strip('core')}
    <PatchEffects fx={state.patchFx}/>
    <div className="housing"><div className="chassis-side" aria-hidden="true"/><div className="chassis-foot" aria-hidden="true"><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/></div><div className="machine">
    <div className="scraps" aria-hidden="true"><i className="bracket bracket-a"/><i className="bracket bracket-b"/><i className="coil"/><i className="cable cable-a"/><i className="cable cable-b"/><i className="cable cable-c"/><i className="tape tape-a"/><i className="tape tape-b"/></div>
    <header className="top"><div className="brand"><div className="model-label">САМОСБОРНЫЙ СИНТЕЗАТОР</div><h1>{title}<span>_{model}</span></h1><p>{advanced?'Модуль II / четырёхголосный, полиметрический':'Модуль I / двухголосный'}</p></div>
      <div className="transport">
        <button aria-pressed={state.power} data-testid="power" className={'power '+(state.power?'powered':'')} disabled={busy} onClick={()=>run(async()=>state.power?engine.deactivate():engine.powerOn())}>{state.power?'ПИТАНИЕ ВКЛ':'ВКЛЮЧИТЬ ЗВУК'}</button>
        <button aria-pressed={state.playing} data-testid="play" disabled={busy} className={state.playing?'lit':''} onClick={()=>run(()=>engine.play())}>PLAY</button><button data-testid="stop" onClick={()=>engine.stop()}>STOP</button>
      </div></header>
    <section className="master panel">
      <div className="master-controls"><Range label="Темп" value={state.bpm} min={45} max={180} step={1} unit=" BPM" onChange={v=>store.set({bpm:v})} testid="bpm"/>
      <Range label="Выход" value={state.master} min={-12} max={12} step={1} unit=" dB" showSign onChange={v=>store.set({master:v})} testid="master"/></div>
      <div className="display"><div className="lcd-window"><div className="lcd-info"><span>{state.power?'AUDIO ON':'AUDIO OFF'}</span><span>{state.playing?'RUN':'MANUAL / READY'}</span></div><Scope power={state.power}/><div className="lcd-info"><span>{state.bpm} BPM</span><span>{state.playing?'STEP '+String(state.tick%(advanced?16:8)+1).padStart(2,'0'):'CH '+keyboardGroups[state.selected].label}</span></div></div></div>
    </section>
    <div className="voices">{state.tracks.slice(0,3).map((t,i)=><Voice key={i} track={t} id={i} selected={state.selected}/>)}</div>
    <Sequencer state={state} ids={[0,1,2]}/>
    <Keyboard state={state} report={setError}/>
    </div></div>
    </section>
    <section className="rack-unit drum-unit" ref={drum}>{strip('drum')}<div className="housing"><div className="chassis-side"/><div className="chassis-foot"/><div className="machine side-machine"><DrumPanel state={state} Range={Range} run={run} busy={busy}/></div></div></section>
    </div></div>
    {error&&<p role="alert" className="error rack-error">{error}</p>}
    <footer><span>React / Tone.js</span><span>УТИЛЬ / {model}</span></footer>
  </main>
}
