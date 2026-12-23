#include <juce_audio_processors/juce_audio_processors.h>
#include <juce_gui_extra/juce_gui_extra.h>
#include <BinaryData.h>
#include "Dsp.h"
#include <atomic>
#include <mutex>
#include <cstring>

namespace {
using juce::var;using juce::String;
var field(const var& v,const char* key){return v.getProperty(juce::Identifier(key),{});}
float num(const var& v,const char* key,float fallback,float lo,float hi){auto x=field(v,key);if(x.isVoid()||x.isUndefined())return fallback;auto n=float(x);return std::isfinite(n)?util::clamp(n,lo,hi):fallback;}
int integer(const var& v,const char* k,int d,int lo,int hi){return int(num(v,k,float(d),float(lo),float(hi)));}
bool flag(const var&v,const char*k,bool d=false){auto x=field(v,k);return x.isVoid()?d:bool(x);}
var at(const var& v,int i){if(auto* a=v.getArray();a&&i>=0&&i<a->size())return (*a)[i];return {};}
int choice(const String& name,std::initializer_list<const char*> names,int fallback){int i=0;for(auto* x:names){if(name==x)return i;++i;}return fallback;}
util::Config decode(const var& v){
 auto c=util::defaults();
 c.bpm=num(v,"bpm",112,45,180);c.master=num(v,"master",-9,-12,12);
 c.selected=integer(v,"selected",0,0,5);c.armed=flag(v,"playing");c.power=flag(v,"power",true);
 const auto ts=field(v,"tracks");
 for(int i=0;i<4;i++){const auto a=at(ts,i);if(!a.isObject())continue;auto&t=c.tracks[i];
 t.wave=i==3?choice(field(a,"wave").toString(),{"white","pink","brown","blue","violet"},1):choice(field(a,"wave").toString(),{"sine","triangle","sawtooth","square","fmsine","amsine","fatsawtooth","pwm"},t.wave);
 t.root=integer(a,"root",t.root,0,127);t.octave=integer(a,"octave",0,-2,2);t.transpose=integer(a,"transpose",0,-12,12);t.length=integer(a,"length",16,1,16);t.mute=flag(a,"mute");
 t.volume=num(a,"volume",t.volume,-36,0);t.pan=num(a,"pan",t.pan,-1,1);
 t.attack=num(a,"attack",t.attack,.005f,1);t.decay=num(a,"decay",t.decay,.01f,1);t.sustain=num(a,"sustain",t.sustain,0,1);t.release=num(a,"release",t.release,.015f,2);
 t.cutoff=num(a,"cutoff",t.cutoff,100,8000);t.resonance=num(a,"resonance",t.resonance,.1f,12);t.drive=num(a,"drive",t.drive,0,.8f);t.delay=num(a,"delay",t.delay,0,.65f);t.feedback=num(a,"feedback",t.feedback,0,.7f);t.reverb=num(a,"reverb",t.reverb,0,.65f);
 t.lfoRate=num(a,"tremoloRate",4,.1f,14);t.lfoDepth=num(a,"tremoloDepth",0,0,1);t.probability=num(a,"probability",1,0,1);
 for(int j=0;j<16;j++){auto s=at(field(a,"steps"),j);if(!s.isObject())continue;t.steps[j]={flag(s,"active"),integer(s,"pitch",0,-12,12),num(s,"velocity",.7f,.2f,1)};}
 }
 const auto d=field(v,"drums");c.drumVolume=num(d,"volume",-6,-36,0);c.drumDrive=num(d,"saturation",.12f,0,.8f);c.drumDelay=num(d,"delay",0,0,.65f);c.drumFeedback=num(d,"feedback",.25f,0,.7f);
 const int div=choice(field(d,"delayTime").toString(),{"4n","8n","8t","16n"},1);c.drumDivision=std::array<float,4>{1,.5f,1.f/3,.25f}[div];
 for(int i=0;i<8;i++){const auto a=at(field(d,"tracks"),i);if(!a.isObject())continue;auto&t=c.drums[i];t.level=num(a,"level",t.level,-36,0);t.tune=num(a,"tune",0,-12,12);t.mute=flag(a,"mute");for(int j=0;j<16;j++){auto s=at(field(a,"steps"),j);if(!s.isVoid())t.steps[j]=bool(s);}}
 if(auto* cables=field(v,"cables").getArray()){c.routes.fill(-1);for(const auto& cable:*cables){int from=choice(field(cable,"from").toString(),{"A","B","C","D","E"},-1);auto to=field(cable,"to").toString();if(from>=0&&to.length()>=2)c.routes[from]=to[0]=='m'?0:to[0]=='d'?1:to[0]=='s'?2:-1;}}
 return c;
}
struct Command{int type=0,key=0,midi=0,mask=0;float velocity=.7f;}; // on/off/hit/preview/stop/all
class Processor final:public juce::AudioProcessor{
 struct Mailbox{
   std::array<util::Config,3> slots{{util::defaults(),util::defaults(),util::defaults()}};std::atomic<int> ready{1};int back=2,front=0;
   void write(util::Config c){slots[size_t(back)]=c;back=ready.exchange(back|4,std::memory_order_acq_rel)&3;}
   bool read(util::Config& c){if(!(ready.load(std::memory_order_acquire)&4))return false;front=ready.exchange(front,std::memory_order_acq_rel)&3;c=slots[size_t(front)];return true;}
 } mailbox;
 util::DSP dsp;
 mutable std::mutex stateMutex;
 String saved;
 std::atomic<unsigned> revision{0};
 std::array<Command,512> queue{};std::atomic<unsigned> rd{0},wr{0};std::atomic<bool> panic{false};
 double sampleRate=48000,previewPosition=0;bool preview=false,hostWasPlaying=false,wasSequencing=false,powerWasOn=true;
 int lastSequence=-1;
 std::atomic<int> tick{-1};std::atomic<float> hostTempo{112};std::atomic<bool> hostRunning{false};
 std::array<std::atomic<float>,128> scope{};
 unsigned sampleCounter=0;
 juce::AudioParameterFloat *master=nullptr,*drumDrive=nullptr,*drumDelay=nullptr;
 std::array<juce::AudioParameterFloat*,4> cutoff{};
 juce::AudioParameterFloat* parameter(const char* id,const char* name,float lo,float hi,float def,float step,float skew=1){
  auto* p=new juce::AudioParameterFloat(juce::ParameterID{id,1},name,juce::NormalisableRange<float>(lo,hi,step,skew),def);addParameter(p);return p;
 }
 void setParam(juce::AudioParameterFloat* p,float x){if(std::abs(p->get()-x)>.0001f)p->setValueNotifyingHost(p->convertTo0to1(x));}
 void sendParameters(const util::Config& c){setParam(master,c.master);for(int i=0;i<4;i++)setParam(cutoff[i],c.tracks[i].cutoff);setParam(drumDrive,c.drumDrive);setParam(drumDelay,c.drumDelay);}
 void automated(util::Config& c)const{c.master=master->get();for(int i=0;i<4;i++)c.tracks[i].cutoff=cutoff[i]->get();c.drumDrive=drumDrive->get();c.drumDelay=drumDelay->get();}
 void command(Command q){
  if(q.type==0)dsp.noteOn(q.midi,q.velocity,q.mask,q.key,1);
  else if(q.type==1)dsp.noteOff(q.key,1);
  else if(q.type==2)dsp.hit(q.midi,q.velocity);
  else if(q.type==3){preview=true;previewPosition=0;lastSequence=-1;dsp.seqOff();}
  else if(q.type==4){preview=false;dsp.seqOff();lastSequence=-1;tick.store(-1);}
  else if(q.type==5)dsp.sourceOff(1);
 }
 void midi(const juce::MidiMessage&m){
  if(m.isNoteOn()){
    const int k=m.getNoteNumber(),key=(m.getChannel()-1)*128+k;
    if(m.getChannel()==10){int j=-1;switch(k){case 36:j=0;break;case 38:case 40:j=1;break;case 39:j=2;break;case 42:case 44:j=3;break;case 46:j=4;break;case 45:case 47:case 48:j=5;break;case 37:j=6;break;case 56:j=7;break;default:break;}if(j>=0)dsp.hit(j,m.getFloatVelocity());}
    else dsp.noteOn(k,m.getFloatVelocity(),util::groupMask(dsp.c.selected),key,0);
  }else if(m.isNoteOff())dsp.noteOff((m.getChannel()-1)*128+m.getNoteNumber(),0);else if(m.isAllNotesOff()||m.isAllSoundOff())dsp.allOff();
 }
 public:
 Processor():AudioProcessor(BusesProperties().withOutput("Output",juce::AudioChannelSet::stereo(),true)){
   const auto c=util::defaults();master=parameter("output","Output dB",-12,12,c.master,1);
   const char* ids[]={"cutoffA","cutoffB","cutoffC","cutoffD"};const char* labels[]={"Cutoff A","Cutoff B","Cutoff C","Cutoff D"};
   for(int i=0;i<4;i++)cutoff[i]=parameter(ids[i],labels[i],100,8000,c.tracks[i].cutoff,10,.4f);
   drumDrive=parameter("drumDrive","Drum Saturation",0,.8f,c.drumDrive,.01f);
   drumDelay=parameter("drumDelay","Drum Delay",0,.65f,c.drumDelay,.01f);
   auto v=juce::JSON::parse(String::fromUTF8(BinaryData::defaults_json,BinaryData::defaults_jsonSize));
   if(auto* o=v.getDynamicObject())o->setProperty("power",true);
   saved=juce::JSON::toString(v,true);mailbox.write(decode(v));for(auto& x:scope)x.store(0);
 }
 const String getName()const override{return "UTIL 02";}
 bool acceptsMidi()const override{return true;}bool producesMidi()const override{return false;}
 bool isMidiEffect()const override{return false;}
 double getTailLengthSeconds()const override{return 3.0;}
 int getNumPrograms()override{return 1;}int getCurrentProgram()override{return 0;}
 void setCurrentProgram(int)override{}const String getProgramName(int)override{return "Default";}void changeProgramName(int,const String&)override{}
 bool isBusesLayoutSupported(const BusesLayout& l)const override{return l.getMainInputChannelSet().isDisabled()&&(l.getMainOutputChannelSet()==juce::AudioChannelSet::stereo()||l.getMainOutputChannelSet()==juce::AudioChannelSet::mono());}
 void prepareToPlay(double rate,int)override{sampleRate=rate;mailbox.read(dsp.c);automated(dsp.c);dsp.prepare(rate);preview=false;previewPosition=0;hostWasPlaying=false;wasSequencing=false;lastSequence=-1;tick.store(-1);}
 void releaseResources()override{dsp.allOff();tick.store(-1);}
 void push(Command q){auto w=wr.load(std::memory_order_relaxed),r=rd.load(std::memory_order_acquire);if(w-r>=queue.size()){panic.store(true);return;}queue[w%queue.size()]=q;wr.store(w+1,std::memory_order_release);}
 void processBlock(juce::AudioBuffer<float>& buffer,juce::MidiBuffer& messages)override{
  juce::ScopedNoDenormals noDenormals;
  buffer.clear();mailbox.read(dsp.c);automated(dsp.c);
  if(powerWasOn&&!dsp.c.power)dsp.allOff();powerWasOn=dsp.c.power;
  if(panic.exchange(false)){dsp.allOff();rd.store(wr.load());}
  auto r=rd.load(std::memory_order_relaxed),w=wr.load(std::memory_order_acquire);while(r!=w){command(queue[r%queue.size()]);++r;}rd.store(r,std::memory_order_release);
  bool running=false;double bpm=dsp.c.bpm,ppq=0;bool havePPQ=false;
  if(auto* ph=getPlayHead())if(auto pos=ph->getPosition()){
    running=pos->getIsPlaying();
    if(auto b=pos->getBpm();running&&b&&*b>0)bpm=*b;
    if(auto p=pos->getPpqPosition()){ppq=*p;havePPQ=true;}
  }
  bpm=std::clamp(bpm,30.,300.);hostTempo.store(float(bpm));hostRunning.store(running);
  if(running&&!hostWasPlaying){preview=false;lastSequence=-1;dsp.seqOff();}
  if(!running&&hostWasPlaying){preview=false;lastSequence=-1;dsp.seqOff();tick.store(-1);}
  hostWasPlaying=running;
  bool sequencing=dsp.c.power&&dsp.c.armed&&(running||preview);
  if(!sequencing&&wasSequencing){dsp.seqOff();lastSequence=-1;tick.store(-1);}
  if(sequencing&&!wasSequencing){lastSequence=-1;dsp.seqOff();}
  wasSequencing=sequencing;
  auto it=messages.begin(),end=messages.end();auto* left=buffer.getWritePointer(0);auto* right=buffer.getNumChannels()>1?buffer.getWritePointer(1):nullptr;
  const double inc=bpm/(60*sampleRate);
  for(int n=0;n<buffer.getNumSamples();n++){
    while(it!=end&&(*it).samplePosition<=n){midi((*it).getMessage());++it;}
    if(sequencing){double p=running&&havePPQ?ppq+n*inc:previewPosition;int step=int(std::floor(p*4+1e-8));if(step!=lastSequence){dsp.step(step,float(bpm));lastSequence=step;tick.store(std::max(step,0));}previewPosition+=inc;}
    auto x=dsp.render(float(bpm));left[n]=right?x.l:(x.l+x.r)*.5f;if(right)right[n]=x.r;
    if((sampleCounter++%4)==0)scope[(sampleCounter/4)%scope.size()].store((x.l+x.r)*.5f,std::memory_order_relaxed);
  }
  messages.clear();
 }
 bool hasEditor()const override{return true;}
 juce::AudioProcessorEditor* createEditor()override;
 void receive(String json){
   auto v=juce::JSON::parse(json);if(!v.isObject()||!field(v,"tracks").isArray()||!field(v,"drums").isObject())return;
   auto c=decode(v);std::lock_guard<std::mutex> guard(stateMutex);saved=json;mailbox.write(c);sendParameters(c);
 }
 unsigned stateRevision()const{return revision.load();}
 String currentState()const{
   std::lock_guard<std::mutex> guard(stateMutex);auto v=juce::JSON::parse(saved);if(auto* o=v.getDynamicObject()){
    o->setProperty("master",master->get());auto ts=field(v,"tracks");for(int i=0;i<4;i++){auto tr=at(ts,i);if(auto* t=tr.getDynamicObject())t->setProperty("cutoff",cutoff[i]->get());}
    auto d=field(v,"drums");if(auto* a=d.getDynamicObject()){a->setProperty("saturation",drumDrive->get());a->setProperty("delay",drumDelay->get());}
   }return juce::JSON::toString(v,true);
 }
 void getStateInformation(juce::MemoryBlock& dest)override{auto s=currentState();dest.replaceAll(s.toRawUTF8(),size_t(s.getNumBytesAsUTF8()));}
 void setStateInformation(const void* data,int bytes)override{
   if(bytes<=0||bytes>500000)return;auto v=juce::JSON::parse(String::fromUTF8(static_cast<const char*>(data),bytes));if(!v.isObject())return;
   receive(juce::JSON::toString(v,true));revision.fetch_add(1);panic.store(true);
 }
 var monitor()const{
  auto* o=new juce::DynamicObject();o->setProperty("tick",tick.load());o->setProperty("hostBpm",hostTempo.load());o->setProperty("hostRunning",hostRunning.load());o->setProperty("master",master->get());o->setProperty("drumDrive",drumDrive->get());o->setProperty("drumDelay",drumDelay->get());
  juce::Array<var> a,b;for(auto* p:cutoff)a.add(p->get());for(const auto& v:scope)b.add(v.load(std::memory_order_relaxed));o->setProperty("cutoff",a);o->setProperty("wave",b);return var(o);
 }
};
class Editor final:public juce::AudioProcessorEditor,private juce::Timer{
 Processor& processor;
 unsigned seen=0;bool connected=false;
 struct Browser final:juce::WebBrowserComponent{
   explicit Browser(Options o):WebBrowserComponent(std::move(o)){}
   bool pageAboutToLoad(const String& url)override{return url.startsWith(getResourceProviderRoot())||url=="about:blank";}
   void newWindowAttemptingToLoad(const String&)override{}
 };
 Browser browser;
 juce::WebBrowserComponent::Options options(){
   using W=juce::WebBrowserComponent;
   return W::Options().withNativeIntegrationEnabled()
    .withResourceProvider([](const String& url)->std::optional<W::Resource>{
      if(url!="/"&&url!="/index.html")return std::nullopt;
      std::vector<std::byte> bytes(size_t(BinaryData::ui_htmlSize));std::memcpy(bytes.data(),BinaryData::ui_html,bytes.size());return W::Resource{std::move(bytes),"text/html"};
    })
    .withEventListener("utilState",[this](var v){processor.receive(v.toString());})
    .withEventListener("utilRequest",[this](var){connected=true;seen=processor.stateRevision();browser.emitEventIfBrowserIsVisible("utilRestore",processor.currentState());})
    .withEventListener("utilCommand",[this](var v){
      Command c;c.type=integer(v,"type",5,0,5);c.key=integer(v,"key",0,0,65535);c.midi=integer(v,"midi",0,0,127);c.mask=integer(v,"mask",1,0,15);c.velocity=num(v,"velocity",.7f,0,1);processor.push(c);
    });
 }
 public:
 explicit Editor(Processor& p):AudioProcessorEditor(&p),processor(p),seen(p.stateRevision()),browser(options()){
  addAndMakeVisible(browser);setResizable(true,true);setResizeLimits(720,520,1920,1400);setSize(1180,800);browser.goToURL(juce::WebBrowserComponent::getResourceProviderRoot());startTimerHz(30);
 }
 ~Editor()override{stopTimer();processor.push({5});}
 void resized()override{browser.setBounds(getLocalBounds());}
 void timerCallback()override{
  if(!connected||!browser.isShowing())return;
  if(seen!=processor.stateRevision()){seen=processor.stateRevision();browser.emitEventIfBrowserIsVisible("utilRestore",processor.currentState());}
  browser.emitEventIfBrowserIsVisible("utilMonitor",processor.monitor());
 }
};
juce::AudioProcessorEditor* Processor::createEditor(){return new Editor(*this);}
}
juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter(){return new Processor();}
