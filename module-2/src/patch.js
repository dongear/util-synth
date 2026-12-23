export const sources=['A','B','C','D','E']
export const destinations=['m1','m2','m3','m4','m5','d1','d2','s1','s2']
export const cableColors=['#b36d45','#998c5d','#646e51','#806353','#9a903f']
export const initialCables=()=>sources.map((from,i)=>({id:i,from,to:'m'+(i+1),color:cableColors[i]}))
export const portKey=(end,id)=>end+'-'+id
export const routeFor=(source,cables)=>{
 const cable=cables.find(c=>c.from===source&&c.to)
 return cable?cable.to[0]:null
}
