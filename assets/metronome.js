const $ = id => document.getElementById(id);
const nav = document.querySelector('nav');
const menu = nav.querySelector('.menu-btn');
menu.setAttribute('aria-label','導覽選單');
menu.setAttribute('aria-expanded','false');
menu.onclick = () => menu.setAttribute('aria-expanded',nav.classList.toggle('open'));
function trackEvent(name,params={}) {
  if(window.location.hostname==='tingyumusic.com' && typeof window.gtag==='function') window.gtag('event',name,params);
}
$('course-link').addEventListener('click',()=>trackEvent('metronome_course_click'));
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let ctx, master, running=false, lastVolume=65, count=4, accented=true;
let playbackId=0;
let next=0, serial=0, timer, frame, events=[], lastBeat, taps=[], tipTimer;
// 嵌在文章的浮動抽屜裡時，用訊息和外層頁面協調。
const embedded = !!window.parent && window.parent!==window;
function tellParent(type){
  if(embedded) window.parent.postMessage({type},window.location.origin);
}
window.addEventListener('message',e=>{
  if(e.origin===window.location.origin && e.data?.type==='tingyu-metronome-stop') stop();
});
const interval = () => 60 / Number($('bpm').value);
const mark = n => Array.from($('beats').children).forEach((b,i)=>{
  b.classList.toggle('on',i===n);
  b.classList.toggle('strong',accented && (i===0 || (count===6 && i===3)));
});
function draw() {
  $('beats').replaceChildren(...Array.from({length:count},(_,i)=>{
    const el=document.createElement('b'); el.textContent=i+1; return el;
  }));
  mark(0);
}
function notice(s) {
  clearTimeout(tipTimer); $('notice').textContent=s;
  tipTimer=setTimeout(()=>$('notice').textContent='',2800);
}
function track(input){
  input.style.setProperty('--fill',100*(input.value-input.min)/(input.max-input.min)+'%');
}
function tempo(n) {
  const range=$('bpm');
  range.value=Math.round(n);
  track(range);
  $('value').textContent=range.value;
  $('minus').disabled=range.value===range.min;
  $('plus').disabled=range.value===range.max;
}
function volume(n) {
  $('volume').value=n;
  track($('volume'));
  if(n>0) lastVolume=n;
  $('mute').setAttribute('aria-pressed',n===0);
  $('wave').setAttribute('d', n ? 'M15 8q4 4 0 8m3-11q7 7 0 14' : 'M16 9l6 6m0-6-6 6');
  if(audition) audition.gain.setTargetAtTime(n/100,ctx.currentTime,.005);
  if(master) master.gain.setTargetAtTime(n/100,ctx.currentTime,.005);
}
// Pre-render one short sample per timbre and accent. All beats use the same audio clock.
const samples = new Map();
function makeClick(kind,level,rate){
  const data=new Float32Array(Math.ceil(rate*.18));
  const pitch=[1,1.13,1.29][level];
  const peak=[.5,.63,.81][level];
  const tau=2*Math.PI;
  let seed=85731, high=0, low=0, max=0;
  for(let j=0;j<data.length;j++){
    const t=j/rate, phase=t*tau*pitch;
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const noise=seed/2147483648-1;
    high+=.55*(noise-high);
    low+=.13*(noise-low);
    const strike=(high-low)*Math.exp(-t*380);
    let x;
    switch(kind){
      case 'wood':
        x=(Math.sin(468*phase)+.46*Math.sin(1088*phase))*Math.exp(-t*59)
          +.34*Math.sin(1930*phase)*Math.exp(-t*153)+.73*strike;
        break;
      case 'drum':
        // A falling pitch with a short beater attack that survives small speakers.
        x=(Math.sin(165*phase+10*(1-Math.exp(-t*110)))+.3*Math.sin(334*phase))*Math.exp(-t*29)
          +.46*Math.sin(744*phase)*Math.exp(-t*99)+.85*strike;
        break;
      case 'clap':
        x=(high-low)*(.9*Math.exp(-t*45)
          +(t>.008?.7*Math.exp(-(t-.008)*72):0)+(t>.017?.82*Math.exp(-(t-.017)*55):0))
          +.13*Math.sin(590*phase)*Math.exp(-t*52);
        break;
      case 'bell':
        x=(Math.sin(1850*phase)+.38*Math.sin(2810*phase)+.17*Math.sin(4020*phase))*Math.exp(-t*32);
        break;
      default:
        x=Math.sin(tau*t*[850,1190,1520][level])*Math.exp(-Math.max(0,t-.001)*212);
    }
    data[j]=x*Math.min(1,t/.0008,(data.length-1-j)/(.005*rate));
    max=Math.max(max,Math.abs(data[j]));
  }
  const gain=(kind==='classic'?[.34,.49,.65][level]:peak)/max;
  for(let j=0;j<data.length;j++) data[j]*=gain;
  return data;
}
function clickAt(time,i,bus=master) {
  const level=!accented ? 0 : i===0 ? 2 : count===6 && i===3 ? 1 : 0;
  const kind=$('tone').value, key=kind+level;
  if(!samples.has(key)){
    const data=makeClick(kind,level,ctx.sampleRate);
    const buffer=ctx.createBuffer(1,data.length,ctx.sampleRate);
    buffer.getChannelData(0).set(data);
    samples.set(key,buffer);
  }
  const src=ctx.createBufferSource();
  src.buffer=samples.get(key);src.connect(bus);src.start(time);
}
let audition=null, auditionId=0;
function endAudition(){
  auditionId++;
  if(audition){audition.disconnect();audition=null;}
}
async function testTone(){
  endAudition();
  if(running) return;
  if(+$('volume').value===0){notice('目前已靜音，請先調整音量。');return;}
  const id=auditionId;
  tellParent('tingyu-metronome-start');
  try{
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    await ctx.resume();
    if(id!==auditionId || running) return;
    audition=ctx.createGain();
    audition.gain.value=+$('volume').value/100;
    audition.connect(ctx.destination);
    const now=ctx.currentTime+.025;
    clickAt(now,0,audition);
    clickAt(now+.42,1,audition);
    setTimeout(()=>{if(id===auditionId)endAudition();},800);
  }catch(err){endAudition();notice('請用瀏覽器開啟後再試聽。');}
}
$('listen').onclick=testTone;
$('tone').onchange=()=>{
  endAudition();
  try{localStorage.setItem('tingting.metronome.tone',$('tone').value);}catch{}
  if(running)notice('已換音色，速度不變。');
  trackEvent('metronome_tone_change',{sound_type:$('tone').value});
};
try{
  const saved=localStorage.getItem('tingting.metronome.tone');
  if(Array.from($('tone').options).some(o=>o.value===saved)) $('tone').value=saved;
}catch{}
function schedule(){
  const now=ctx.currentTime;
  if(next<now-.05) next=now+.01;
  while(next<now+.085){
    const beat={time:next,i:serial%count,duration:interval(),side:serial%2?1:-1};
    clickAt(next,beat.i); events.push(beat);
    next+=beat.duration;serial++;
  }
}
function animate(){
  if(!running) return;
  const now=ctx.currentTime;
  while(events.length && events[0].time<=now){
    lastBeat=events.shift();mark(lastBeat.i);
  }
  if(lastBeat && !reduced.matches){
    const phase=Math.min(1,(now-lastBeat.time)/lastBeat.duration);
    $('rod').setAttribute('transform','rotate('+(24*lastBeat.side*Math.cos(Math.PI*phase))+' 311 225)');
    $('paw').setAttribute('transform','rotate('+(9*Math.sin(Math.PI*phase))+' 183 178)');
  }
  frame=requestAnimationFrame(animate);
}
function stop(){
  playbackId++;
  endAudition();
  $('listen').disabled=false;
  $('listen').querySelector('span').textContent='試聽';
  $('listen').setAttribute('aria-label','試聽兩拍');
  running=false;
  clearInterval(timer);cancelAnimationFrame(frame);
  if(master) {master.disconnect();master=null;}
  events=[];lastBeat=null;
  $('rod').setAttribute('transform','rotate(-24 311 225)');
  $('paw').removeAttribute('transform');
  $('play').classList.remove('playing');
  $('play').querySelector('span').textContent='開始';
  $('symbol').setAttribute('d','M5 3Q5 1 7 2L21 11Q23 12 21 13L7 22Q5 23 5 21Z');
  mark(0);
}
async function start(){
  if(running) return;
  endAudition();
  $('listen').disabled=true;
  $('listen').querySelector('span').textContent='播放中';
  $('listen').setAttribute('aria-label','播放中，可直接換音色');
  running=true;
  tellParent('tingyu-metronome-start');
  const id=++playbackId;
  try{
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    await ctx.resume();
    if(!running || id!==playbackId || master) return;
    master=ctx.createGain();master.connect(ctx.destination);
    master.gain.value=Number($('volume').value)/100;
    serial=0;next=ctx.currentTime+.035;
    $('play').classList.add('playing');
    $('play').querySelector('span').textContent='停止';
    $('symbol').setAttribute('d','M4 4h16v16H4Z');
    schedule();timer=setInterval(schedule,25);animate();
    trackEvent('metronome_start',{bpm:Number($('bpm').value),time_signature:count===6?'6/8':count+'/4',sound_type:$('tone').value});
  }catch(err){if(id===playbackId){stop();notice('無法播放，請用瀏覽器直接開啟後再試。');}}
}
$('play').onclick=()=>running?stop():start();
$('bpm').oninput=e=>tempo(+e.target.value);
$('minus').onclick=()=>tempo(+$('bpm').value-1);
$('plus').onclick=()=>tempo(+$('bpm').value+1);
$('volume').oninput=e=>volume(+e.target.value);
$('mute').onclick=()=>volume(+$('volume').value?0:lastVolume);
$('accent').onclick=()=>{
  accented=!accented;
  $('accent').setAttribute('aria-checked',accented);
  mark(lastBeat?.i??0);
};
for(const el of $('meters').children){
  el.onclick=()=>{
    if(el.getAttribute('aria-pressed')==='true')return;
    const resume=running;stop();
    for(const b of $('meters').children)b.setAttribute('aria-pressed',b===el);
    count=Number(el.textContent[0]);draw();
    if(count===6)notice('每聲一個八分音符，三個一組。');
    if(resume)start();
  };
}
$('tap').onclick=()=>{
  const now=performance.now();
  if(!taps.length || now-taps.at(-1)>2200)taps=[];
  taps.push(now); if(taps.length>8)taps.shift();
  if(taps.length===1) return notice('跟著拍子再點幾下');
  tempo(60000*(taps.length-1)/(now-taps[0]));
  notice('已測得 '+$('bpm').value+' BPM');
};
$('slow').onclick=()=>{
  tempo(60); window.scrollTo({top:0,behavior:reduced.matches?'instant':'smooth'});
  $('play').focus({preventScroll:true});
};
document.addEventListener('keydown',e=>{
  if(e.code==='Space' && e.target===document.body && !e.repeat){e.preventDefault();$('play').click();}
  if(e.key==='Escape' && embedded){tellParent('tingyu-metronome-escape');return;}
  if(e.key==='Escape'){nav.classList.remove('open');menu.setAttribute('aria-expanded','false');stop();}
});
window.addEventListener('pagehide',stop);
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
draw();tempo(80);volume(65);

