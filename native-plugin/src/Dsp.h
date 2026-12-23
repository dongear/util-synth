#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <vector>
#include <atomic>

namespace util {
constexpr float pi=3.14159265358979323846f;
inline float clamp(float x,float a,float b){return std::max(a,std::min(b,x));}
inline float db(float x){return std::pow(10.f,x/20.f);}
inline float hz(int midi){return 440.f*std::exp2((midi-69)/12.f);}
struct Stereo{float l=0,r=0; Stereo& operator+=(Stereo x){l+=x.l;r+=x.r;return *this;}};
inline Stereo operator*(Stereo x,float y){return{x.l*y,x.r*y};}
inline Stereo operator+(Stereo a,Stereo b){return{a.l+b.l,a.r+b.r};}
struct Step{bool on=false;int pitch=0;float velocity=.7f;};
struct Track{
 int wave=0,root=60,octave=0,transpose=0,length=16;
 float volume=-12,pan=0,attack=.015f,decay=.2f,sustain=.5f,release=.2f,cutoff=2000,resonance=2,drive=.1f,delay=.1f,feedback=.27f,reverb=.1f,lfoRate=4,lfoDepth=0,probability=1;
 bool mute=false;
 std::array<Step,16> steps{};
};
struct DrumTrack{float level=-16,tune=0;bool mute=false;std::array<bool,16> steps{};};
struct Config{
 std::array<Track,4> tracks{};
 std::array<DrumTrack,8> drums{};
 std::array<int,5> routes{{0,0,0,0,0}}; // -1 unplugged, 0 main, 1 echo, 2 saturation
 float bpm=112,master=-9,drumVolume=-6,drumDrive=.12f,drumDelay=0,drumFeedback=.25f,drumDivision=.5f;
 int selected=0;bool armed=false,power=true;
};
inline Config defaults(){
 Config c;
 const int waves[]={2,1,4,1},roots[]={48,60,60,60};
 const float volumes[]={-11,-10,-17,-9},pans[]={-.3f,.3f,.1f,0},cuts[]={780,2300,4200,5200};
 const float attacks[]={.015f,.025f,.04f,.005f},decays[]={.13f,.25f,.25f,.13f},sustains[]={.45f,.38f,.6f,.48f},releases[]={.21f,.45f,.55f,.12f};
 const float resonances[]={2.4f,1.5f,1.2f,2.3f},drives[]={.15f,.075f,.045f,.035f},delays[]={.1f,.18f,.24f,.065f},reverbs[]={.08f,.18f,.24f,.1f},vels[]={.71f,.62f,.56f,.76f};
 const uint16_t patterns[]={0x5555,0x5249,0x2222,0x4444};
 const int pitches[4][8]={{0,0,3,0,7,0,10,7},{0,3,7,10,7,3,12,10},{7,7,10,7,12,12,7,3},{0,0,0,7,0,0,0,12}};
 for(int j=0;j<4;j++){auto&t=c.tracks[j];t.wave=waves[j];t.root=roots[j];t.volume=volumes[j];t.pan=pans[j];t.cutoff=cuts[j];t.attack=attacks[j];t.decay=decays[j];t.sustain=sustains[j];t.release=releases[j];t.resonance=resonances[j];t.drive=drives[j];t.delay=delays[j];t.reverb=reverbs[j];for(int i=0;i<16;i++)t.steps[i]={bool(patterns[j]&(1<<i)),pitches[j][i%8],vels[j]};}
 const uint16_t dp[]={0x1111,0x1010,0x1000,0x4444,0x8080,0,0,0};const float dl[]={-8,-13,-18,-19,-23,-16,-18,-23};
 for(int j=0;j<8;j++){c.drums[j].level=dl[j];for(int i=0;i<16;i++)c.drums[j].steps[i]=bool(dp[j]&(1<<i));}return c;
}
inline int groupMask(int selected){return selected==5?15:selected==4?3:1<<std::clamp(selected,0,3);}
struct RNG{uint32_t s=1987;float white(){s=s*1664525u+1013904223u;return (float(s>>8)/8388608.f)-1.f;}};
struct Noise{
 RNG rng;float b[7]{},brown=0,prevPink=0,prevWhite=0;
 float next(int color){float w=rng.white();b[0]=.99886f*b[0]+.0555179f*w;b[1]=.99332f*b[1]+.0750759f*w;b[2]=.969f*b[2]+.153852f*w;b[3]=.8665f*b[3]+.3104856f*w;b[4]=.55f*b[4]+.5329522f*w;b[5]=-.7616f*b[5]-.016898f*w;float p=b[0]+b[1]+b[2]+b[3]+b[4]+b[5]+b[6]+.5362f*w;b[6]=.115926f*w;brown=(brown+.006f*w)/1.006f;float blue=p-prevPink,violet=w-prevWhite;prevPink=p;prevWhite=w;switch(color){case 1:return p*.18f;case 2:return brown*5.f;case 3:return blue*.27f;case 4:return violet*.3f;default:return w*.43f;}}
};
struct Filter{float a=0,b=0;float run(float x,float cutoff,float resonance,float sr){
 // Topology-preserving state-variable low-pass; stable at high Q.
 float g=std::tan(pi*clamp(cutoff,30,sr*.43f)/sr),k=1.f/clamp(resonance,.5f,12);
 float v1=(a+g*(x-b))/(1+g*(g+k)),v2=b+g*v1;a=2*v1-a;b=2*v2-b;return v2;
 }};
struct Delay{
 std::vector<Stereo> line;size_t pos=0;
 void prepare(float sr){line.assign(size_t(sr*3)+8,{});pos=0;}
 Stereo run(Stereo x,float samples,float feedback,float mix){if(line.empty())return x;float off=clamp(samples,1,float(line.size()-2));size_t n=size_t(off);float f=off-n;auto a=line[(pos+line.size()-n)%line.size()],b=line[(pos+line.size()-n-1)%line.size()];auto y=a*(1-f)+b*f;line[pos]=x+y*clamp(feedback,0,.7f);pos=(pos+1)%line.size();return x*(1-mix)+y*mix;}
};
struct Note{
 bool active=false,releasing=false;int midi=0,key=0,source=0,remaining=-1,stage=0;float phase=0,env=0,vel=0,releaseStep=0;uint64_t stamp=0;
 void start(int m,int id,int src,float v,int len,uint64_t serial){active=true;releasing=false;midi=m;key=id;source=src;remaining=len;stage=0;phase=0;env=0;vel=v;releaseStep=0;stamp=serial;}
 void release(const Track&t,float sr){if(!active||releasing)return;releasing=true;releaseStep=env/std::max(1.f,t.release*sr);}
 float envelope(const Track&t,float sr){if(!active)return 0;if(remaining==0)release(t,sr);if(remaining>0)--remaining;
 if(releasing){env-=releaseStep;if(env<=.00001f){active=false;env=0;}}
 else if(stage==0){env+=1.f/std::max(1.f,t.attack*sr);if(env>=1){env=1;stage=1;}}
 else if(stage==1){env-=std::max(.000001f,1-t.sustain)/std::max(1.f,t.decay*sr);if(env<=t.sustain){env=t.sustain;stage=2;}}
 else env+=(t.sustain-env)*.002f;
 return env*vel;}
};
inline float blep(float p,float dt){if(p<dt){p/=dt;return p+p-p*p-1;}if(p>1-dt){p=(p-1)/dt;return p*p+p+p+1;}return 0;}
inline float oscillator(int wave,float p,float dt){
 float sine=std::sin(2*pi*p);
 switch(wave){case 1:return 1-4*std::abs(p-.5f);case 2:return 2*p-1-blep(p,dt);case 3:{float q=p+.5f;if(q>=1)q-=1;return (p<.5f?1.f:-1.f)+blep(p,dt)-blep(q,dt);}case 4:return std::sin(2*pi*p+1.6f*std::sin(4*pi*p));case 5:return sine*(.55f+.45f*std::sin(4*pi*p));case 6:return .55f*(2*p-1-blep(p,dt))+.45f*std::sin(6*pi*p);case 7:{float q=p+.3f;if(q>=1)q-=1;return (p<.7f?1.f:-1.f)+blep(p,dt)-blep(q,dt);}default:return sine;}
}
struct Voice{
 std::array<Note,8> notes{}; Noise noise; Filter filt1,filt2; Delay echo,room1,room2;float lfo=0,noiseCut=60;uint64_t stamp=0;
 void prepare(float sr){echo.prepare(sr);room1.prepare(sr);room2.prepare(sr);notes={};filt1={};filt2={};lfo=0;}
 void on(int midi,int key,int src,float velocity,int gate,bool isNoise){auto* n=&notes[0];if(!isNoise){for(auto& x:notes){if(!x.active){n=&x;break;}if(x.stamp<n->stamp)n=&x;}}n->start(midi,key,src,velocity,gate,++stamp);if(isNoise)noiseCut=float(midi);}
 void off(int key,int src,const Track&t,float sr){for(auto&n:notes)if(n.active&&n.key==key&&n.source==src)n.release(t,sr);}
 void allOff(const Track&t,float sr){for(auto&n:notes)n.release(t,sr);}
 void seqOff(const Track&t,float sr){for(auto&n:notes)if(n.source==2)n.release(t,sr);}
 Stereo next(const Track&t,float sr,float bpm,bool isNoise){float x=0;for(auto&n:notes)if(n.active){float e=n.envelope(t,sr);if(isNoise)x+=noise.next(t.wave)*e;else {float dt=clamp(hz(n.midi)/sr,0,.43f);x+=oscillator(t.wave,n.phase,dt)*e*.24f;n.phase+=dt;n.phase-=std::floor(n.phase);}}
 float cut=t.cutoff*(isNoise?std::exp2((noiseCut-t.root)/12.f):1.f);x=filt2.run(filt1.run(x,cut,t.resonance,sr),cut,.707f,sr);
 if(t.drive>0)x=std::tanh(x*(1+7*t.drive))/(1.f+.6f*t.drive);
 lfo+=t.lfoRate/sr;if(lfo>=1)lfo-=1;x*=1-t.lfoDepth*(.5f+.5f*std::sin(2*pi*lfo));
 float pan=(t.pan+1)*pi*.25f;Stereo result={x*std::cos(pan),x*std::sin(pan)};
 result=echo.run(result,sr*30/bpm,t.feedback,t.delay);
 auto reverbed=room1.run(result,sr*.047f,.58f,t.reverb*.62f);result=room2.run(reverbed,sr*.071f,.53f,t.reverb*.6f);
 return result*(t.mute?0:db(t.volume));}
};
struct Drum{
 float t=10,phase=0,low=0,last=0,vel=1;RNG rng;
 void hit(float v){t=phase=low=last=0;vel=v;}
 float run(int id,float sr,float tune){
 static const float durations[]={.82f,.35f,.4f,.12f,.72f,.48f,.16f,.38f};
 if(t>=durations[id])return 0;float speed=std::exp2(tune/12),dt=speed/sr,n=rng.white();low+=.17f*(n-low);float hi=n-low,diff=n-last;last=n;
 auto ex=[&](float k){return std::exp(-t*k);};auto sn=[&](float f){return std::sin(2*pi*t*f);};float y=0;
 if(id==0){phase+=2*pi*(46+104*ex(55))*dt;y=std::sin(phase)*ex(6.2f)+.18f*hi*ex(180);}
 else if(id==1){phase+=2*pi*(173+80*ex(39))*dt;y=.43f*std::sin(phase)*ex(22)+.73f*hi*ex(14);}
 else if(id==2){float bursts=0;for(float b:{0.f,.012f,.024f,.036f})if(t>=b)bursts+=std::exp(-(t-b)*112);y=hi*(bursts*.42f+.3f*ex(13));}
 else if(id==3||id==4){float metal=0;for(float f:{317.f,487.f,647.f,811.f,1031.f,1433.f})metal+=sn(f)>=0?1.f:-1.f;y=(metal/6*.44f+diff*.38f)*ex(id==3?49:9);}
 else if(id==5){phase+=2*pi*(105+90*ex(25))*dt;y=.78f*std::sin(phase)*ex(10)+.17f*hi*ex(85);}
 else if(id==6)y=(.6f*sn(780)+.45f*sn(1670)+.16f*hi)*ex(52);
 else y=(.49f*(sn(540)>=0?1:-1)+.4f*(sn(845)>=0?1:-1))*ex(14);
 y=std::tanh(y*1.25f)*std::min({1.f,t*900,(durations[id]-t)*130})*.85f*vel;t+=dt;return y;
 }
};
class DSP {
 float sr=48000;std::array<Voice,4> voices;std::array<Drum,8> drums;Delay drumEcho,patchEcho;
 std::array<std::array<float,3>,5> routeGains{};RNG rng;int lastStep=-1;float masterGain=.35f;
 public:
 Config c=defaults();
 void prepare(double rate){sr=float(rate);for(auto&v:voices)v.prepare(sr);drumEcho.prepare(sr);patchEcho.prepare(sr);drums={};routeGains={};lastStep=-1;masterGain=db(c.master);}
 void noteOn(int midi,float velocity,int mask,int key,int source,int gate=-1){if(!c.power)return;for(int i=0;i<4;i++)if((mask&(1<<i))&&!c.tracks[i].mute){auto&t=c.tracks[i];voices[i].on(std::clamp(midi+t.octave*12+t.transpose,0,127),key,source,velocity,gate,i==3);}}
 void noteOff(int key,int source){for(int i=0;i<4;i++)voices[i].off(key,source,c.tracks[i],sr);}
 void sourceOff(int src){for(int i=0;i<4;i++)for(auto& n:voices[i].notes)if(n.source==src)n.release(c.tracks[i],sr);}
 void allOff(){for(int i=0;i<4;i++)voices[i].allOff(c.tracks[i],sr);for(auto&d:drums)d.t=10;}
 void seqOff(){for(int i=0;i<4;i++)voices[i].seqOff(c.tracks[i],sr);for(auto&d:drums)d.t=10;lastStep=-1;}
 void hit(int i,float v=1){if(i<0||i>=8||!c.power||c.drums[i].mute)return;drums[i].hit(v);if(i==3)drums[4].t=10;}
 void step(int index,float bpm){if(index==lastStep)return;lastStep=index;int gate=int(sr*15/bpm*.82f);for(int i=0;i<4;i++){const auto&t=c.tracks[i];const auto&s=t.steps[((index%t.length)+t.length)%t.length];if(s.on&&!t.mute&&(rng.white()+1)*.5f<=t.probability)noteOn(t.root+s.pitch,s.velocity,1<<i,128+i,2,gate);}for(int i=0;i<8;i++)if(c.drums[i].steps[((index%16)+16)%16])hit(i);}
 Stereo render(float bpm){bpm=clamp(bpm,30,300);std::array<Stereo,3> bus{};
 auto route=[&](int i,Stereo x){for(int j=0;j<3;j++){float target=c.routes[i]==j&&c.power?1.f:0.f;auto&g=routeGains[i][j];g+=(target-g)*.005f;bus[j]+=x*g;}};
 for(int i=0;i<4;i++)route(i,voices[i].next(c.tracks[i],sr,bpm,i==3));
 float d=0;for(int i=0;i<8;i++){float y=drums[i].run(i,sr,c.drums[i].tune);if(!c.drums[i].mute)d+=y*db(c.drums[i].level);}
 if(c.drumDrive>0)d=std::tanh(d*(1+7*c.drumDrive))/(1+.8f*c.drumDrive);
 Stereo drum=drumEcho.run({d,d},sr*60/bpm*c.drumDivision,c.drumFeedback,c.drumDelay)*db(c.drumVolume);route(4,drum);
 auto echo=patchEcho.run(bus[1],sr*30/bpm,.37f,.64f);auto sat=Stereo{std::tanh(bus[2].l*4.5f)*.7f,std::tanh(bus[2].r*4.5f)*.7f};
 auto out=bus[0]+echo+sat;masterGain+=(db(c.master)-masterGain)*.004f;out=out*masterGain;
 // Soft ceiling below digital clipping, no gain-dependent latency.
 return {std::tanh(out.l/.7943f)*.7943f,std::tanh(out.r/.7943f)*.7943f};}
};
}
