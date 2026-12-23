#include "../src/Dsp.h"
#include <cassert>
#include <iostream>
float measure(util::DSP& d,int n){float peak=0;for(int i=0;i<n;++i){auto s=d.render(112);assert(std::isfinite(s.l)&&std::isfinite(s.r));peak=std::max({peak,std::abs(s.l),std::abs(s.r)});assert(peak<.795f);}return peak;}
int main(){
 for(int sr:{44100,48000,96000}){
  util::DSP d;d.prepare(sr);
  for(int voice=0;voice<4;voice++){for(int wave=0;wave<(voice==3?5:8);wave++){
    d.c=util::defaults();d.c.tracks[voice].wave=wave;d.prepare(sr);d.noteOn(60,.85f,1<<voice,60,0);
    float p=measure(d,sr/8);assert(p>.0005f);d.noteOff(60,0);measure(d,sr/2);
  }}
  for(int j=0;j<8;j++){d.c=util::defaults();d.prepare(sr);d.hit(j);float p=measure(d,sr/8);assert(p>.001f);}
  // Electrical disconnection and actual alternate routing.
  for(int route:{-1,0,1,2}){d.c=util::defaults();d.c.routes[0]=route;d.prepare(sr);d.noteOn(48,.85f,1,48,0);float p=measure(d,sr/3);if(route<0)assert(p<.000001f);else assert(p>.002f);}
  d.c=util::defaults();d.prepare(sr);for(int step=0;step<16;step++){d.step(step,112);assert(measure(d,sr/12)>.0005f);}d.seqOff();measure(d,sr);
  std::cout<<"DSP "<<sr<<" Hz PASS\n";
 }
}
