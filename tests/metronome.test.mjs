import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = path => readFileSync(new URL('../'+path, import.meta.url), 'utf8');
const html = read('tools/metronome/index.html');
const script = read('assets/metronome.js');
const kinds = ['classic','wood','drum','clap','bell'];

test('metronome is discoverable from homepage, article and sitemap',()=>{
  assert.match(read('index.html'),/href="tools\/metronome\/"[^>]*>.*線上節拍器/);
  assert.match(read('blog/busy-adult-practice.html'),/href="..\/tools\/metronome\/">免費線上節拍器/);
  assert.match(read('sitemap.xml'),/<loc>https:\/\/tingyumusic.com\/tools\/metronome\/<\/loc>/);
  assert.match(html,/<link rel="canonical" href="https:\/\/tingyumusic.com\/tools\/metronome\/">/);
  assert.doesNotMatch(html,/noindex|home\.html|href="index\.html"/);
  const schema = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]+?)<\/script>/)[1]);
  assert.equal(schema['@type'],'WebApplication');
  assert.equal(schema.offers.price,0);
  assert.match(html,/src="\/assets\/metronome\.js"/);
});

function browser() {
  const audio=[], tracking=[], attributes=new Map(), callbacks={};
  const element = () => {
    const flags=new Set(), attrs=new Map(), span={textContent:''};
    return {style:{setProperty(){}},children:[],classList:{
      toggle(k,on=!flags.has(k)){on?flags.add(k):flags.delete(k);return on;},
      add(k){flags.add(k)},remove(k){flags.delete(k)},contains(k){return flags.has(k)}
    },setAttribute(k,v){attrs.set(k,String(v))},getAttribute:k=>attrs.get(k),removeAttribute:k=>attrs.delete(k),
      replaceChildren(...els){this.children=els},querySelector(){return span},focus(){},addEventListener(k,fn){this[k]=fn}};
  };
  const ids=Object.fromEntries([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],element()]));
  for (const [id,min,max,initial] of [['bpm',30,240,80],['volume',0,100,65]]) {
    let value=String(initial);
    Object.assign(ids[id],{min:String(min),max:String(max)});
    Object.defineProperty(ids[id],'value',{get(){return value;},set(v){value=String(Math.min(max,Math.max(min,Number(v))))}});
  }
  ids.meters.children=['2/4','3/4','4/4','6/8'].map(textContent=>{
    const el=Object.assign(element(),{textContent});el.setAttribute('aria-pressed',textContent==='4/4');return el;
  });
  Object.assign(ids.tone,{options:kinds.map(value=>({value})),value:'classic'});
  let now=100, resume;
  const window={location:{hostname:'tingyumusic.com'},gtag(...args){tracking.push(args)},addEventListener(k,fn){callbacks[k]=fn},scrollTo(){},AudioContext:class {
    sampleRate=48000;currentTime=0;destination={};
    resume(){return resume ? resume() : Promise.resolve()}
    createGain(){return {gain:{value:0,setTargetAtTime(v){this.value=v}},connect(){},disconnect(){this.disconnected=true}}}
    createBuffer(channels,len){const buffer=new Float32Array(len);return {getChannelData(){return buffer}}}
    createBufferSource(){return {connect(bus){this.bus=bus},start(t){audio.push({buffer:this.buffer,t,bus:this.bus})}}}
  }};
  const nav=element();nav.querySelector=element;
  const document={getElementById:i=>ids[i],createElement:element,querySelector:()=>nav,addEventListener(k,fn){callbacks[k]=fn}};
  const storage=new Map();
  const globals=vm.createContext({window,document,matchMedia:()=>({matches:false}),requestAnimationFrame:()=>1,cancelAnimationFrame(){},setInterval:()=>1,clearInterval(){},setTimeout:()=>1,clearTimeout(){},performance:{now:()=>now},localStorage:{setItem:(k,v)=>storage.set(k,v),getItem:k=>storage.get(k)}});
  vm.runInContext(script,globals);
  window.location.origin='https://tingyumusic.com';
  return {ids,audio,tracking,storage,callbacks,document,setTime:t=>now=t,setResume:fn=>resume=fn,eval:code=>vm.runInContext(code,globals)};
}
test('controls clamp BPM, tap tempo, switch meters and mute/restore',()=>{
  const b=browser(),{ids}=b;
  assert.equal(ids.bpm.value,'80');
  assert.equal(b.audio.length,0);
  ids.bpm.oninput({target:{value:240}});
  ids.plus.onclick();
  assert.equal(ids.bpm.value,'240');assert.equal(ids.plus.disabled,true);
  ids.bpm.oninput({target:{value:30}});
  ids.minus.onclick();assert.equal(ids.bpm.value,'30');
  ids.tap.onclick();b.setTime(600);ids.tap.onclick();assert.equal(ids.bpm.value,'120');
  for(const meter of ids.meters.children){meter.onclick();assert.equal(ids.beats.children.length,Number(meter.textContent[0]));}
  assert.equal(ids.beats.children[3].classList.contains('strong'),true);
  ids.accent.onclick();assert.equal(ids.beats.children[3].classList.contains('strong'),false);
  ids.mute.onclick();assert.equal(ids.volume.value,'0');
  ids.mute.onclick();assert.equal(ids.volume.value,'65');
});
test('five sound types produce distinct finite samples with louder accents',()=>{
  const b=browser();
  const peaks=[], fingerprints=[];
  for(const kind of kinds){
    const normal=b.eval(`makeClick('${kind}',0,48000)`);
    const accent=b.eval(`makeClick('${kind}',2,48000)`);
    assert.ok(normal.every(Number.isFinite));
    assert.ok(accent.every(Number.isFinite));
    const peak = a=>a.reduce((p,v)=>Math.max(p,Math.abs(v)),0);
    assert.ok(peak(normal)>0 && peak(accent)>peak(normal) && peak(accent)<1);
    peaks.push(peak(normal));fingerprints.push(Array.from(normal.slice(40,80)).join(','));
  }
  assert.equal(new Set(fingerprints).size,5);
});
test('audition, playback, tone persistence, analytics and visibility stop work',async()=>{
  const b=browser(),{ids,audio}=b;
  ids.tone.value='drum';ids.tone.onchange();
  assert.equal(b.storage.get('tingting.metronome.tone'),'drum');
  await ids.listen.onclick();assert.equal(audio.length,2);
  assert.ok(Math.abs(audio[1].t-audio[0].t-.42)<1e-9);
  await ids.play.onclick();assert.equal(audio.length,3);
  assert.equal(audio[0].bus.disconnected,true);
  assert.equal(ids.play.classList.contains('playing'),true);
  assert.ok(b.tracking.some(e=>e[1]==='metronome_start'));
  b.document.hidden=true;b.callbacks.visibilitychange();
  assert.equal(audio[2].bus.disconnected,true);
  assert.equal(ids.play.classList.contains('playing'),false);
});
test('rapid start-stop-start ignores stale audio resume',async()=>{
  const b=browser(), resolve=[];
  b.setResume(()=>new Promise(r=>resolve.push(r)));
  const stale=b.ids.play.onclick();b.ids.play.onclick();
  const current=b.ids.play.onclick();
  resolve[0]();await stale;assert.equal(b.audio.length,0);
  resolve[1]();await current;assert.equal(b.audio.length,1);
});
test('embed mode hides page chrome only when ?embed=1',()=>{
  const inline=html.match(/<script>(if\(new URLSearchParams[\s\S]+?)<\/script>/)[1];
  for(const [search,expected] of [['?embed=1',['is-embed']],['',[]],['?embed=0',[]]]){
    const added=[];
    vm.runInNewContext(inline,{URLSearchParams,location:{search},document:{documentElement:{classList:{add:c=>added.push(c)}}}});
    assert.deepEqual(added,expected);
  }
  assert.match(html,/\.is-embed nav,\.is-embed \.crumbs,\.is-embed \.story,\.is-embed \.tips/);
});
test('a same-origin stop message stops playback, other origins are ignored',async()=>{
  const b=browser(),{ids}=b;
  await ids.play.onclick();
  const data={type:'tingyu-metronome-stop'};
  b.callbacks.message({origin:'https://example.com',data});
  assert.equal(ids.play.classList.contains('playing'),true);
  b.callbacks.message({origin:'https://tingyumusic.com',data});
  assert.equal(ids.play.classList.contains('playing'),false);
});
test('tool page links the three practice guides inside the section embed mode hides',()=>{
  const tips=html.match(/<section class="tips">[\s\S]+?<\/section>/)[0];
  for(const slug of ['how-to-use-metronome','metronome-speeding-up','flute-long-tones-metronome']){
    assert.ok(tips.includes(`href="../../blog/${slug}.html"`),slug);
    assert.ok(read(`blog/${slug}.html`).length>0);
  }
});
