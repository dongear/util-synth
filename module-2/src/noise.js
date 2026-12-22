import * as Tone from 'tone'

// Independent colored noise signals. The blue and violet colors are the
// differentiated pink and white signals, respectively (approximate spectra).
export const NOISE_TYPES = [
  ['white','Белый'],['pink','Розовый'],['brown','Коричневый'],['blue','Синий'],['violet','Фиолетовый'],
]
export function generateNoise(sampleRate, seconds=4, random=Math.random) {
  const length=Math.floor(sampleRate*seconds), warmup=Math.floor(sampleRate*.5)
  const data=Object.fromEntries(NOISE_TYPES.map(([name])=>[name,new Float32Array(length)]))
  let b0=0,b1=0,b2=0,b3=0,b4=0,b5=0,b6=0,brown=0,previousPink=0,previousWhite=0
  for(let i=-warmup;i<length;i++){
    const white=random()*2-1
    b0=.99886*b0+.0555179*white; b1=.99332*b1+.0750759*white
    b2=.969*b2+.153852*white; b3=.8665*b3+.3104856*white
    b4=.55*b4+.5329522*white; b5=-.7616*b5-.016898*white
    const pink=b0+b1+b2+b3+b4+b5+b6+.5362*white
    b6=.115926*white
    brown=(brown+.006*white)/1.006
    if(i>=0){data.white[i]=white;data.pink[i]=pink;data.brown[i]=brown;data.blue[i]=pink-previousPink;data.violet[i]=white-previousWhite}
    previousPink=pink;previousWhite=white
  }
  // RMS matching prevents a large output leap when switching noise colors.
  for(const samples of Object.values(data)){
    let mean=0;for(const value of samples)mean+=value;mean/=samples.length
    let sum=0,peak=0;for(let i=0;i<samples.length;i++){samples[i]-=mean;sum+=samples[i]**2;peak=Math.max(peak,Math.abs(samples[i]))}
    const scale=Math.min(.25/Math.sqrt(sum/samples.length),.95/peak)
    for(let i=0;i<samples.length;i++)samples[i]*=scale
  }
  return data
}
export class NoiseBank {
  constructor(destination,type){
    const data=generateNoise(Tone.getContext().sampleRate)
    this.type=type
    this.sources=NOISE_TYPES.map(([name])=>{
      const buffer=Tone.ToneAudioBuffer.fromArray(data[name])
      const player=new Tone.Player({url:buffer,loop:true})
      const gain=new Tone.Gain(name===type?1:0)
      player.chain(gain,destination);player.start()
      return {name,buffer,player,gain}
    })
  }
  setType(type){
    if(type===this.type)return
    this.type=type
    for(const {name,gain} of this.sources)gain.gain.rampTo(name===type?1:0,.03)
  }
  dispose(){for(const {player,gain,buffer} of this.sources){player.dispose();gain.dispose();buffer.dispose()}}
}
