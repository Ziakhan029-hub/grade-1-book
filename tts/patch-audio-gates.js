#!/usr/bin/env node
/*
 * Fix: "first tap replays the question instead of just the number".
 *
 * Root cause: narration is played through detached `new Audio()` elements,
 * whose 'play' events never propagate to document listeners — so every
 * first-gesture gate believed nothing had been narrated and re-spoke the
 * prompt on the child's first tap (queueing it right after the tapped
 * number word).
 *
 * Fix: the audio bus now records `window.__mlNarrated__ = 1` whenever a
 * clip actually starts (or TTS speaks), and every gate / listen-hint checks
 * that flag instead of relying on DOM 'play' events. Result: if the intro
 * was already heard, the first tap speaks only what the tap means (e.g.
 * "واحد"); if autoplay was blocked, the prompt still auto-plays on first
 * touch — unless that touch already triggered its own narration.
 * Also: ch2-L3's count display no longer shows the lone ٠ before counting.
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

const R = [
  /* bus v2 → also record that narration really started */
  ["try{ var r=op.apply(a,[]); if(r&&r.catch)r.catch(function(){}); }catch(e){}",
   "try{ var r=op.apply(a,[]); if(r&&r.then)r.then(function(){window.__mlNarrated__=1;}).catch(function(){}); }catch(e){}", 'busPend'],
  ["        try{if(window.speechSynthesis)speechSynthesis.cancel();}catch(e){}\n        return op.apply(this,arguments);",
   "        try{if(window.speechSynthesis)speechSynthesis.cancel();}catch(e){}\n        var rr=op.apply(this,arguments);\n        try{ if(rr&&rr.then)rr.then(function(){window.__mlNarrated__=1;}).catch(function(){}); }catch(e){}\n        return rr;", 'busMain'],
  ["ss.speak=function(u){ clearPend(); if(cur){try{cur.pause();}catch(e){}} try{return osp.call(ss,u);}catch(e){} };",
   "ss.speak=function(u){ clearPend(); if(cur){try{cur.pause();}catch(e){}} window.__mlNarrated__=1; try{return osp.call(ss,u);}catch(e){} };", 'busTts'],

  /* first-gesture gates (patch-kidux blocks, ch1–5 + ch6 games) */
  ["    if(heard)return; heard=true;",
   "    if(heard||window.__mlNarrated__)return; heard=true;", 'gateKidux'],

  /* ch8–13 native gate */
  ["document.addEventListener('pointerdown',function(){if(!heard){heard=true;mlSpeak(PROMPT);}rm();},{once:true,passive:true});",
   "document.addEventListener('pointerdown',function(){if(!heard&&!window.__mlNarrated__){heard=true;mlSpeak(PROMPT);}rm();},{once:true,passive:true});", 'gateShell'],

  /* listen-hint pulse: don't pulse if narration already happened */
  ["setTimeout(function(){if(heard||hint)return;",
   "setTimeout(function(){if(heard||window.__mlNarrated__||hint)return;", 'hintShell'],
  ["setTimeout(function(){\n      if(heard||hint) return;",
   "setTimeout(function(){\n      if(heard||window.__mlNarrated__||hint) return;", 'hintKidux'],

  /* ch7 games */
  ["g('app').addEventListener('pointerdown',function(){ if(!_fg){_fg=true; if(!locked) askQuestion();} },{passive:true});",
   "g('app').addEventListener('pointerdown',function(){ if(!_fg){_fg=true; if(!locked&&!window.__mlNarrated__) askQuestion();} },{passive:true});", 'gateCh7'],
  ["g('app').addEventListener('pointerdown',function(){ if(!_fg){_fg=true; sayCurrent();} },{passive:true});",
   "g('app').addEventListener('pointerdown',function(){ if(!_fg){_fg=true; if(!window.__mlNarrated__) sayCurrent();} },{passive:true});", 'gateWhack'],

  /* ch2-L3: no lone ٠ before counting starts */
  ["  el('countDisplay').textContent = '٠';",
   "  el('countDisplay').textContent = '';", 'ch2Zero'],
];

const stats = {};
for (const f of walk(ROOT)) {
  let t = fs.readFileSync(f, 'utf8');
  const orig = t;
  for (const [oldS, newS, key] of R) {
    if (t.includes(newS)) continue;           // idempotent
    if (t.includes(oldS)) { t = t.split(oldS).join(newS); stats[key] = (stats[key] || 0) + 1; }
  }
  if (t !== orig) fs.writeFileSync(f, t);
}
console.log(JSON.stringify(stats, null, 1));
