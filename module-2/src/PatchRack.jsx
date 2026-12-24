import React,{useEffect,useRef,useState} from 'react'
import {store} from './store.js'
import {initialCables,portKey} from './patch.js'

export function usePatch(){
 const [pending,setPending]=useState(null), [message,setMessage]=useState('Вынь штекер одним нажатием, затем вставь в свободное гнездо.')
 const find=(cables,end,name)=>cables.find(c=>c[end]===name)
 function reset(){store.set({cables:initialCables()});setPending(null);setMessage('Все пять выходов снова подключены к MAIN.')}
 function operate(end,name){
   const cables=store.get().cables, occupied=find(cables,end,name)
   if(pending){
     if(pending.end!==end){setMessage('Подключи свободный '+(pending.end==='from'?'выход OUT.':'вход IN.'));return}
     if(occupied){setMessage('Гнездо занято. Нажми «Отмена» и сначала вынь другой штекер.');return}
     store.set({cables:cables.map(c=>c.id===pending.id?{...c,[end]:name}:c)})
     setPending(null);setMessage('Соединение установлено.')
   }else if(occupied){
     store.set({cables:cables.map(c=>c.id===occupied.id?{...c,[end]:null}:c)})
     setPending({id:occupied.id,end,original:name});setMessage('Штекер вынут. Выбери свободный '+(end==='from'?'выход OUT.':'вход MAIN, ECHO или SAT.'))
   }else{
     const loose=cables.find(c=>!c[end])
     if(loose){store.set({cables:cables.map(c=>c.id===loose.id?{...c,[end]:name}:c)});setMessage('Штекер подключён.')}
     else setMessage('Сначала вынь один из подключённых штекеров.')
   }
 }
 function cancel(){setPending(null);setMessage('Штекер оставлен отключённым. Свободный вход можно подключить позднее.')}
 return {pending,message,operate,reset,cancel}
}
export function Port({end,name,label,cables,patch}){
 const plug=cables.find(c=>c[end]===name)
 return <button className={'patch-port '+(plug?'plugged':'')+(patch.pending?.end===end&&!plug?' available':'')} data-port={portKey(end,name)} aria-label={(end==='from'?'OUT ':'IN ')+label+(plug?' — подключён':' — свободен')} title={(plug?'Вынуть штекер: ':'Подключить: ')+label} onClick={()=>patch.operate(end,name)} style={{'--wire-color':plug?.color||'#82725b'}}>
   <span className="jack"><span/></span><b>{label}</b>
 </button>
}
export function PatchStrip({variant,cables,patch}){
 const jack=(end,name,label)=> <Port key={name} end={end} name={name} label={label} cables={cables} patch={patch}/>
 return <div className={'patch-strip '+variant}>
  {variant==='noise'&&<div className="jack-group"><span>ШУМ / OUT</span>{jack('from','D','D')}</div>}
  {variant==='core'&&<>
    <div className="jack-group"><span>ГОЛОСА / OUT</span>{['A','B','C'].map(n=>jack('from',n,n))}</div>
    <div className="jack-group"><span>MAIN / IN</span>{[1,2,3,4,5].map(n=>jack('to','m'+n,n))}</div>
    <div className="jack-group effect-jacks"><span>ECHO / IN</span>{[1,2].map(n=>jack('to','d'+n,n))}</div>
    <div className="jack-group effect-jacks"><span>SAT / IN</span>{[1,2].map(n=>jack('to','s'+n,n))}</div>
  </>}
  {variant==='drum'&&<div className="jack-group"><span>ДРАМ / OUT</span>{jack('from','E','E')}</div>}
 </div>
}
export function PatchWires({stage,cables,pending,zoom=100}){
 const canvas=useRef(null)
 useEffect(()=>{
   const root=stage.current,el=canvas.current
   if(!root||!el)return
   function draw(){
    const rect=root.getBoundingClientRect(),width=root.clientWidth, height=153,dpr=Math.min(2,window.devicePixelRatio||1),scale=rect.width/root.offsetWidth||1
    el.width=width*dpr;el.height=height*dpr;el.style.width=width+'px';el.style.height=height+'px'
    const ctx=el.getContext('2d');ctx.scale(dpr,dpr);ctx.lineCap='round';ctx.lineJoin='round'
    const point=(end,n)=>{const a=n&&root.querySelector('[data-port="'+portKey(end,n)+'"] .jack');if(!a)return null;const r=a.getBoundingClientRect();return {x:(r.left+r.width/2-rect.left)/scale,y:(r.top+r.height/2-rect.top)/scale}}
    cables.forEach((c,i)=>{
      let a=point('from',c.from),b=point('to',c.to)
      if(!a&&!b)return
      const connected=!!a&&!!b
      if(!a)a={x:b.x-70-i*8,y:25+i*5}
      if(!b)b={x:a.x+70+i*9,y:25+i*5}
      const lift=Math.min(95,40+Math.abs(a.x-b.x)*.06+i*5)
      const top=Math.max(9,Math.min(a.y,b.y)-lift)
      const path=()=>{ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.bezierCurveTo(a.x,top,b.x,top,b.x,b.y)}
      path();ctx.strokeStyle='#090704b8';ctx.lineWidth=11;ctx.stroke()
      path();ctx.strokeStyle='#2d2117';ctx.lineWidth=8;ctx.stroke()
      path();ctx.strokeStyle=c.color;ctx.lineWidth=5.5;ctx.stroke()
      path();ctx.strokeStyle='#18120b95';ctx.lineWidth=3;ctx.setLineDash([2,5]);ctx.stroke();ctx.setLineDash([])
      if(!connected){
       const p=c.from?b:a;ctx.fillStyle='#2a251e';ctx.fillRect(p.x-6,p.y-9,12,17);ctx.fillStyle='#a89b77';ctx.fillRect(p.x-3,p.y+6,6,9)
       if(pending?.id===c.id){ctx.strokeStyle='#e2bc66';ctx.lineWidth=2;ctx.strokeRect(p.x-7,p.y-10,14,26)}
      }
    })
   }
   draw();const resize=new ResizeObserver(draw);resize.observe(root);window.addEventListener('resize',draw)
   return()=>{resize.disconnect();window.removeEventListener('resize',draw)}
 },[stage,cables,pending,zoom])
 return <canvas aria-hidden="true" className="patch-wires" ref={canvas}/>
}
