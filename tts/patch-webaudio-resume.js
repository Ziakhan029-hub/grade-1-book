#!/usr/bin/env node
/*
 * Fix: sfx (correct-drop chime etc.) silent in some lessons.
 *
 * Root cause: many WebAudio factories create their AudioContext without
 * ever calling resume(). If the context comes to life 'suspended'
 * (autoplay policy, iOS interruptions), every later tone is scheduled
 * into a frozen clock and nothing is heard — while the Kid-UX gentle-
 * wrong helper (which does resume) keeps working, so lessons sounded
 * "half mute" (classify-2/4/5 drops, mlSnd engines, hub/splash pops).
 *
 * Fix (two layers, idempotent):
 * 1. Global: the audio-bus IIFE now wraps the AudioContext constructor
 *    and resumes every created context on any pointerdown (capture) —
 *    pointerdown always precedes the tap/drop handlers that play tones.
 * 2. Direct: the uniform mlSnd factory and the three ch1 engines that
 *    lacked resume() get it inline.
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

const WRAP_BODY = `  /* auto-resume any suspended AudioContext on the next tap (sfx can never go half-mute) */
  try{
    if(!window.__mlAcResume__){ window.__mlAcResume__=1;
      var AC0=window.AudioContext||window.webkitAudioContext;
      if(AC0){
        var __acs=[];
        var AC1=function(){ var c=new AC0(); __acs.push(c); return c; };
        AC1.prototype=AC0.prototype;
        window.AudioContext=AC1; if(window.webkitAudioContext)window.webkitAudioContext=AC1;
        document.addEventListener('pointerdown',function(){ for(var i=0;i<__acs.length;i++){ try{ if(__acs[i].state==='suspended')__acs[i].resume(); }catch(e){} } },{capture:true,passive:true});
      }
    }
  }catch(e){}`;

const R = [
  /* uniform mlSnd factory (ch4/5/8–13) */
  ["const c=()=>ctx||(ctx=new(window.AudioContext||window.webkitAudioContext)());",
   "const c=()=>{ctx=ctx||new(window.AudioContext||window.webkitAudioContext)();try{if(ctx.state==='suspended')ctx.resume();}catch(e){}return ctx;};", 'mlSnd'],
  /* classify-2 getCtx */
  ["  function getCtx() {\n    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();\n    return ctx;\n  }",
   "  function getCtx() {\n    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();\n    if (ctx.state==='suspended') try{ctx.resume();}catch(e){}\n    return ctx;\n  }", 'classify2'],
  /* classify-4/5 gc() */
  ["function gc(){ if(!ctx) ctx=new(window.AudioContext||window.webkitAudioContext)(); return ctx; }",
   "function gc(){ if(!ctx) ctx=new(window.AudioContext||window.webkitAudioContext)(); if(ctx.state==='suspended')try{ctx.resume();}catch(e){} return ctx; }", 'classify4'],
  ["function gc(){if(!ctx)ctx=new(window.AudioContext||window.webkitAudioContext)();return ctx;}",
   "function gc(){if(!ctx)ctx=new(window.AudioContext||window.webkitAudioContext)();if(ctx.state==='suspended')try{ctx.resume();}catch(e){}return ctx;}", 'classify5'],
];

const stats = {};
for (const f of walk(ROOT)) {
  let t = fs.readFileSync(f, 'utf8');
  const orig = t;

  /* 1 ── global wrapper appended inside the bus IIFE, right before its close */
  if (t.includes('__mlAudioBusV2__') && !t.includes('__mlAcResume__')) {
    const busIdx = t.indexOf('__mlAudioBusV2__');
    const speakIdx = t.indexOf('ss.speak=function(u){ clearPend();', busIdx);
    if (speakIdx !== -1) {
      const endIdx = t.indexOf('\n})();', speakIdx);
      if (endIdx !== -1) {
        t = t.slice(0, endIdx) + '\n' + WRAP_BODY + t.slice(endIdx);
        stats.wrap = (stats.wrap || 0) + 1;
      }
    }
  }

  for (const [oldS, newS, key] of R) {
    if (t.includes(newS)) continue;
    if (t.includes(oldS)) { t = t.split(oldS).join(newS); stats[key] = (stats[key] || 0) + 1; }
  }

  if (t !== orig) fs.writeFileSync(f, t);
}
console.log(JSON.stringify(stats, null, 1));
