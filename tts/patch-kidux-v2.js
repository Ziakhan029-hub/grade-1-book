#!/usr/bin/env node
/*
 * Kid-UX v2 patch — applied to every page (idempotent, safe to re-run):
 *
 * 1. AUDIO BUS v2 (all html): long clips (instructions) still interrupt
 *    immediately, but short clips (number words / praise, ≤2.2s) are never
 *    cut mid-word — the newest request plays right after the current clip
 *    ends; intermediate requests are skipped (fast tap-counting stays in
 *    sync and always speaks the final count).
 * 2. FIRST-GESTURE NARRATION (ch1–5 lessons + ch6 games): if autoplay was
 *    blocked, the first tap anywhere speaks the current prompt.
 * 3. COUNTDOWN TAKEOVER FIX (ch1–5 Kid-UX block): also matches the
 *    `mlCdShrink` animation used by ch4/ch5 (was `mlCountdownShrink` only,
 *    so ch4/ch5 kept a forced 3s auto-advance), re-runs the bar with the
 *    animation name it caught, and clears the inline animation when done so
 *    the next round's class-toggled countdown restarts properly.
 * 4. final-screen: forced 3s countdown → tappable "التالي ›" bar + 4s fallback.
 * 5. "اسمع 🔊" text pill (pre-readers can't read it) → pulsing golden ring
 *    on the speaker button itself.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === '.git') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.html')) out.push(p);
  }
  return out;
}

const BUS_V2 = `<script>
/* Narration channel v2: long clips (instructions) still interrupt each other
   immediately, but short clips (number words, praise; <=2.2s) are never cut
   mid-word — the newest request plays right after the current clip ends and
   intermediate requests are skipped. Tap/win blips use WebAudio, unaffected. */
(function(){
  if(window.__mlAudioBusV2__)return; window.__mlAudioBusV2__=1; window.__mlAudioBus__=1;
  var cur=null, pending=null, pendT=null, SHORT=2.2, op=null;
  function clearPend(){ pending=null; if(pendT){clearTimeout(pendT);pendT=null;} }
  function playNow(a){
    if(cur&&cur!==a){try{cur.pause();}catch(e){}try{cur.currentTime=0;}catch(e){}}
    cur=a;
    try{if(window.speechSynthesis)speechSynthesis.cancel();}catch(e){}
    try{ var r=op.apply(a,[]); if(r&&r.catch)r.catch(function(){}); }catch(e){}
  }
  function firePending(c){
    if(!pending||cur!==c)return;
    var p=pending; clearPend(); playNow(p);
  }
  try{
    var P=window.HTMLAudioElement&&HTMLAudioElement.prototype;
    if(P&&P.play){
      op=P.play;
      P.play=function(){
        var a=this;
        if(cur&&cur!==a&&!cur.paused&&!cur.ended){
          var d=cur.duration;
          if(d&&isFinite(d)&&d<=SHORT){
            pending=a;
            if(pendT)clearTimeout(pendT);
            var c=cur, rem=Math.max(0,(d-(cur.currentTime||0)))*1000+400;
            var h=function(){ try{c.removeEventListener('ended',h);}catch(e){} firePending(c); };
            try{c.addEventListener('ended',h);}catch(e){}
            pendT=setTimeout(h, rem);
            return Promise.resolve();
          }
        }
        clearPend();
        if(cur&&cur!==a){try{cur.pause();}catch(e){}try{cur.currentTime=0;}catch(e){}}
        cur=a;
        try{if(window.speechSynthesis)speechSynthesis.cancel();}catch(e){}
        return op.apply(this,arguments);
      };
    }
  }catch(e){}
  try{
    var ss=window.speechSynthesis;
    if(ss&&ss.speak){
      var osp=ss.speak;
      ss.speak=function(u){ clearPend(); if(cur){try{cur.pause();}catch(e){}} try{return osp.call(ss,u);}catch(e){} };
    }
  }catch(e){}
})();
<\/script>`.replace('<\\/script>', '</script>');

// matches the v1 bus block (comment wording varies slightly between files)
const BUS_V1_RE = /<script>\s*\/\* Single narration channel:[\s\S]*?\}\)\(\);\s*<\/script>/;

const GATE_LESSON_NEW = `
<script>
/* Kid-UX: first-gesture narration — if autoplay was blocked, the first tap speaks the prompt */
(function(){
  if(window.__mlFirstGesture__)return; window.__mlFirstGesture__=1;
  var heard=false;
  document.addEventListener('play',function(){heard=true;},true);
  document.addEventListener('pointerdown',function(){
    if(heard)return; heard=true;
    try{
      var t=window.mlCurSay||((typeof ML_STEPS!=='undefined'&&ML_STEPS[(typeof mlStepIdx!=='undefined'?mlStepIdx:0)])||{}).say;
      if(t&&typeof mlSpeak==='function'){ mlSpeak(t); return; }
      var b=document.getElementById('mlSpeakerBtn'); if(b)b.click();
    }catch(e){}
  },{once:true,passive:true});
})();
</script>`;

const GATE_GAME_NEW = `
<script>
/* Kid-UX: first-gesture narration — if autoplay was blocked, the first tap asks the question */
(function(){
  if(window.__mlFirstGesture__)return; window.__mlFirstGesture__=1;
  var heard=false;
  document.addEventListener('play',function(){heard=true;},true);
  document.addEventListener('pointerdown',function(){
    if(heard)return; heard=true;
    try{
      var lk=false;
      if(typeof locked!=='undefined')lk=!!locked;
      else if(typeof state!=='undefined'&&state&&typeof state.locked!=='undefined')lk=!!state.locked;
      if(!lk&&typeof askQuestion==='function')askQuestion();
    }catch(e){}
  },{once:true,passive:true});
})();
</script>`;

const RING_CSS = `
<style id="ml-hear-pulse-css">
.ml-hear-pulse{animation:mlHearPulse 1s ease-in-out infinite !important;}
@keyframes mlHearPulse{0%,100%{box-shadow:0 0 0 0 rgba(250,204,21,0),0 4px 0 rgba(0,0,0,.25);transform:scale(1)}50%{box-shadow:0 0 0 10px rgba(250,204,21,.5),0 4px 0 rgba(0,0,0,.25);transform:scale(1.1)}}
</style>`;

const files = walk(ROOT);
const stats = { bus: 0, cdName: 0, cdRerun: 0, cdClear: 0, gateLesson: 0, gateGame: 0, ring: 0, final: 0 };

for (const f of files) {
  let t = fs.readFileSync(f, 'utf8');
  const orig = t;
  const rel = path.relative(ROOT, f).replace(/\\/g, '/');

  /* 1 ── bus v2 */
  if (!t.includes('__mlAudioBusV2__') && BUS_V1_RE.test(t)) {
    t = t.replace(BUS_V1_RE, BUS_V2);
    stats.bus++;
  }

  /* 3 ── countdown takeover: accept both animation names, re-run with the caught name, clear inline when done */
  const oldName = "if(!e || e.animationName!=='mlCountdownShrink') return;";
  const newName = "if(!e || (e.animationName!=='mlCountdownShrink' && e.animationName!=='mlCdShrink')) return;";
  if (t.includes(oldName)) { t = t.split(oldName).join(newName); stats.cdName++; }

  const oldRerun = "fill.style.animation='mlCountdownShrink '+(HOLD/1000)+'s linear forwards';";
  const newRerun = "fill.style.animation=e.animationName+' '+(HOLD/1000)+'s linear forwards';";
  if (t.includes(oldRerun)) { t = t.split(oldRerun).join(newRerun); stats.cdRerun++; }

  const oldGo = "function go(){ if(gone)return; gone=true; try{ if(ft)clearTimeout(ft); }catch(e){} if(bar.__goH){ bar.removeEventListener('click', bar.__goH); bar.__goH=null; } advance(); }";
  const newGo = "function go(){ if(gone)return; gone=true; try{ if(ft)clearTimeout(ft); }catch(e){} if(bar.__goH){ bar.removeEventListener('click', bar.__goH); bar.__goH=null; } try{ fill.style.animation=''; fill.classList.remove('run'); }catch(e){} advance(); }";
  if (t.includes(oldGo)) { t = t.split(oldGo).join(newGo); stats.cdClear++; }

  /* 5 ── hint pill → pulsing ring on the speaker button */
  const pillRe = /hint=document\.createElement\('div'\);\s*hint\.textContent='اسمع 🔊';\s*hint\.style\.cssText='[^']*';\s*\(document\.querySelector\('\.ml-widget'\)\|\|document\.body\)\.appendChild\(hint\);/g;
  if (pillRe.test(t)) {
    t = t.replace(pillRe, "hint=document.getElementById('mlSpeakerBtn')||document.querySelector('.say-btn');if(hint)hint.classList.add('ml-hear-pulse');");
    const rmRe = /function rm\(\)\{\s*if\(hint&&hint\.parentNode\)\{\s*hint\.parentNode\.removeChild\(hint\);\s*hint=null;\s*\}\s*\}/g;
    t = t.replace(rmRe, "function rm(){if(hint){try{hint.classList.remove('ml-hear-pulse');}catch(e){}hint=null;}}");
    if (!t.includes('ml-hear-pulse-css')) t += RING_CSS + '\n';
    stats.ring++;
  }

  /* 2 ── first-gesture gates */
  const isLesson15 = /^chapter-0[1-5]\/(classify|lesson)-\d+\.html$/.test(rel);
  const isCh6Game = /^chapter-06\/[a-z-]+\/index\.html$/.test(rel);
  if (!t.includes('__mlFirstGesture__')) {
    if (isLesson15) { t += GATE_LESSON_NEW + '\n'; stats.gateLesson++; }
    else if (isCh6Game) { t += GATE_GAME_NEW + '\n'; stats.gateGame++; }
  }

  /* 4 ── final-screen: tappable countdown */
  if (rel === 'chapter-06/final-screen/index.html') {
    const oldCd = "function startCountdown(){var s=3,bar=g('cdBar'),fill=g('cdFill'),txt=g('cdTxt');bar.classList.add('show');fill.classList.remove('run');void fill.offsetWidth;fill.classList.add('run');txt.textContent=toAr(s);clearInterval(cdT);cdT=setInterval(function(){s--;if(s<=0){clearInterval(cdT);bar.classList.remove('show');fill.classList.remove('run');nextQuestion();}else{txt.textContent=toAr(s);}},1000);}";
    const newCd = "function startCountdown(){var bar=g('cdBar'),fill=g('cdFill'),txt=g('cdTxt');bar.classList.add('show');fill.classList.remove('run');void fill.offsetWidth;fill.style.animationDuration='4s';fill.classList.add('run');txt.textContent='التالي ›';bar.style.cursor='pointer';var done=false;function go(){if(done)return;done=true;clearTimeout(cdT);if(bar.__go){bar.removeEventListener('click',bar.__go);bar.__go=null;}bar.classList.remove('show');fill.classList.remove('run');nextQuestion();}if(bar.__go)bar.removeEventListener('click',bar.__go);bar.__go=go;bar.addEventListener('click',go);clearTimeout(cdT);cdT=setTimeout(go,4000);}";
    if (t.includes(oldCd)) { t = t.replace(oldCd, newCd); stats.final++; }
    else if (!t.includes("txt.textContent='التالي ›'")) console.warn('final-screen countdown NOT matched');
  }

  if (t !== orig) fs.writeFileSync(f, t);
}
console.log(JSON.stringify(stats, null, 1));
