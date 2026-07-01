#!/usr/bin/env node
/*
 * Kid-design pass (Apple-feel audit, July 2026). Idempotent.
 *
 * 1. KID TOP BAR — hide lesson-number tabs + score pill everywhere:
 *    the top bar keeps only 🏠 + step dots. (Three competing progress
 *    systems confused pre-readers; score is meaningless to them.)
 * 2. WIN CARD — hide the score row (the ٠ rendered as a lone dot);
 *    التالي becomes the big green primary, إعادة a quiet secondary.
 *    Win overlay now sits above the floating speaker button.
 * 3. SPEAKER — one position for the floating speaker: bottom-right.
 * 4. SINGLE PROMPT — lessons that render a big functional mid question
 *    (.q-line/.hc-target/.est-q) hide the duplicated small top prompt.
 * 5. STAGED HINTS — first idle hint re-narrates the prompt and pulses
 *    the speaker; the answer-pointing hand only appears ~6s later
 *    (ch4/ch5 armHand + ch8–13 scheduleHand).
 * 6. PROGRESS BAR — step counts > 8 render as a slim fill bar instead
 *    of a wall of micro-dots.
 * 7. Assorted per-file: ch1 rule-row hidden, ch2-L1 question pill
 *    restyle + item icon inside it + 3 answer choices, ch9-L1/11-L1/
 *    13-L2 zero-counters hidden until first tap, ch9-L5 rows fit,
 *    ch12-L3 pattern gap stays inline, ch13-L3 trash de-emphasised.
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

const read = f => fs.readFileSync(f, 'utf8');
const write = (f, t) => fs.writeFileSync(f, t);
const lessons = [];
for (const ch of ['01','02','03','04','05','08','09','10','11','12','13']) {
  const d = path.join(ROOT, 'chapter-' + ch);
  for (const f of fs.readdirSync(d)) if (f.endsWith('.html')) lessons.push(path.join(d, f));
}
const stats = {};
const bump = k => stats[k] = (stats[k] || 0) + 1;

/* ── shared CSS block (appended once per lesson file) ── */
const KID_CSS_ID = 'kid-design-css';
function kidCss(extra) {
  return `
<style id="${KID_CSS_ID}">
/* kid top bar: home + step dots only */
.top-bar .tb-top{display:none!important}
.top-bar .lsn-btn{display:none!important}
.top-bar .tb-score,.top-bar .score-label,.top-bar .score-val{display:none!important}
.ml-widget .top-bar{min-height:54px!important;padding:8px 14px!important}
/* win card: stars are the reward; no numeric score */
.win-score-row{display:none!important}
.win-overlay{z-index:10000!important}
/* one speaker position everywhere */
.ml-widget .say-btn,#mlSpeakerBtn{position:absolute!important;left:auto!important;right:16px!important;bottom:18px!important}
/* win buttons: primary التالي, secondary إعادة */
.win-btns{align-items:center!important;gap:12px!important}
.btn-win-next,.win-btns .btn-win:first-child{flex:0 1 auto!important;background:linear-gradient(135deg,#4ade80 0%,#22c55e 55%,#16a34a 100%)!important;box-shadow:0 6px 0 #15803d,0 8px 20px rgba(22,163,74,.3)!important;font-size:21px!important;padding:15px 36px!important}
.btn-win-repeat,.win-btns .btn-win:nth-child(2){flex:0 1 auto!important;background:rgba(255,255,255,.12)!important;border:3px solid rgba(255,255,255,.65)!important;box-shadow:none!important;font-size:15px!important;padding:10px 20px!important}
/* slim progress bar (used when steps > 8) */
.ml-widget .qbar{display:inline-block;width:132px;height:10px;border-radius:999px;background:rgba(255,255,255,.35);overflow:hidden;vertical-align:middle}
.ml-widget .qbar-fill{display:block;height:100%;border-radius:999px;background:#fff;transition:width .35s}
${extra}</style>`;
}

/* qdot render line → bar-mode variant (two historical spellings) */
const DOT_RENDERS = [
  "c.innerHTML='';\n    for(var i=0;i<total;i++){var d=document.createElement('span');d.className='qdot'+(i===idx?' active':i<idx?' done':'');c.appendChild(d);}",
  "c.innerHTML='';for(var i=0;i<total;i++){var d=document.createElement('span');d.className='qdot'+(i===idx?' active':i<idx?' done':'');c.appendChild(d);}"
];
const DOT_BAR = "c.innerHTML='';if(total>8){var w=document.createElement('span');w.className='qbar';var fl=document.createElement('i');fl.className='qbar-fill';fl.style.width=Math.max(8,Math.round(idx/(total-1)*100))+'%';w.appendChild(fl);c.appendChild(w);}else{for(var i=0;i<total;i++){var d=document.createElement('span');d.className='qdot'+(i===idx?' active':i<idx?' done':'');c.appendChild(d);}}";

/* staged hints: ch8–13 scheduleHand */
const SH_OLD_HEAD = "function scheduleHand(getTarget,delay){clearTimeout(mlHandTimer);mlHandTimer=setTimeout(function(){";
const SH_NEW_HEAD = "function scheduleHand(getTarget,delay){clearTimeout(mlHandTimer);clearTimeout(window.__mlHandT2__);window.__mlHandT2__=setTimeout(function(){try{if(typeof mlSolved!=='undefined'&&mlSolved)return;if(typeof PROMPT!=='undefined')mlSpeak(PROMPT);var _s=document.querySelector('.say-btn');if(_s){_s.classList.add('ml-hear-pulse');setTimeout(function(){_s.classList.remove('ml-hear-pulse');},2600);}}catch(e){}},delay||2600);mlHandTimer=setTimeout(function(){";
const SH_OLD_TAIL = "mlEl('mlScreen').appendChild(h);},delay||2600);}";
const SH_NEW_TAIL = "mlEl('mlScreen').appendChild(h);},(delay||2600)+6000);}";
const DH_OLD = "function dismissHand(){clearTimeout(mlHandTimer);";
const DH_NEW = "function dismissHand(){clearTimeout(mlHandTimer);clearTimeout(window.__mlHandT2__);";

/* staged hints: ch4/ch5 armHand */
const AH_OLD_HEAD = "function armHand(delay){\n  clearTimeout(mlHandTimer);\n  mlHandTimer=setTimeout(()=>{";
const AH_NEW_HEAD = "function armHand(delay){\n  clearTimeout(mlHandTimer);\n  clearTimeout(window.__mlHandT2__);\n  window.__mlHandT2__=setTimeout(()=>{ try{ if(!mlLocked){ if(window.mlCurSay)mlSpeak(window.mlCurSay); var _s=document.querySelector('.say-btn')||document.getElementById('mlSayBtn'); if(_s){ _s.classList.add('ml-hear-pulse'); setTimeout(()=>_s.classList.remove('ml-hear-pulse'),2600); } } }catch(e){} }, delay);\n  mlHandTimer=setTimeout(()=>{";
const AH_OLD_TAIL = "  },delay);\n}\nfunction dismissHand(){";
const AH_NEW_TAIL = "  },delay+6000);\n}\nfunction dismissHand(){";
const DH2_OLD = "function dismissHand(){\n  clearTimeout(mlHandTimer);";
const DH2_NEW = "function dismissHand(){\n  clearTimeout(mlHandTimer);\n  clearTimeout(window.__mlHandT2__);";

for (const f of lessons) {
  let t = read(f);
  const rel = path.relative(ROOT, f).replace(/\\/g, '/');
  if (t.includes(KID_CSS_ID)) continue;   // already patched
  const orig = t;

  /* 4 ── single prompt: hide the small top prompt when a big functional mid exists */
  let extra = '';
  if (/class="(q-line|hc-target|est-q)"/.test(t)) {
    extra += '.ml-widget .screen > .prompt{display:none!important}\n';
    bump('singlePrompt');
  }
  /* 7a ── ch1 rule-row */
  if (/class="rule-row"/.test(t) || t.includes("class='rule-row'") || t.includes('rule-row')) {
    if (rel.startsWith('chapter-01/')) { extra += '.ml-widget .rule-row{display:none!important}\n'; bump('ruleRow'); }
  }

  /* 6 ── dots → bar when many steps */
  for (const old of DOT_RENDERS) {
    if (t.includes(old)) { t = t.split(old).join(DOT_BAR); bump('dotBar'); }
  }

  /* 5 ── staged hints */
  if (t.includes(SH_OLD_HEAD) && t.includes(SH_OLD_TAIL)) {
    t = t.replace(SH_OLD_HEAD, SH_NEW_HEAD).replace(SH_OLD_TAIL, SH_NEW_TAIL).replace(DH_OLD, DH_NEW);
    bump('stagedHintsShell');
  } else if (t.includes(AH_OLD_HEAD)) {
    t = t.replace(AH_OLD_HEAD, AH_NEW_HEAD);
    if (t.includes(AH_OLD_TAIL)) t = t.replace(AH_OLD_TAIL, AH_NEW_TAIL);
    t = t.replace(DH2_OLD, DH2_NEW);
    bump('stagedHintsArm');
  }

  /* 7b ── zero counters hidden until first tap */
  if (/id="mlBig">٠</.test(t)) {
    t = t.replace(/id="mlBig">٠</g, 'id="mlBig" style="visibility:hidden">٠<');
    // reveal on first real update (all shells set textContent on the element)
    t = t.replace(/(mlEl\('mlBig'\)\.textContent=|big\.textContent=)/g, m => `__showBig();${m}`);
    t = t.replace('renderStep();\n</script>',
      "function __showBig(){try{var b=document.getElementById('mlBig');if(b)b.style.visibility='visible';}catch(e){}}\nrenderStep();\n</script>");
    bump('zeroHide');
  }

  /* 7c ── per-file specials */
  if (rel === 'chapter-09/lesson-5.html') {
    t = t.split('width:clamp(26px,7.6vw,34px);height:clamp(26px,7.6vw,34px)').join('width:clamp(20px,6.8vw,34px);height:clamp(20px,6.8vw,34px)');
    t = t.split('.est-ten{display:flex;gap:9px;padding:10px 14px;').join('.est-ten{display:flex;gap:7px;padding:8px 10px;');
    bump('estFit');
  }
  if (rel === 'chapter-12/lesson-3.html') {
    t = t.split("shapeSVG(k,60)").join("shapeSVG(k,50)");
    t = t.split('.pat-gap{min-width:64px;height:70px;').join('.pat-gap{min-width:56px;height:60px;');
    bump('patFit');
  }
  if (rel === 'chapter-13/lesson-3.html') {
    extra += '.addbtn.clear{background:#e7e5e4!important;color:#78716c!important;box-shadow:0 4px 0 #a8a29e!important;transform:scale(.82);font-size:20px!important}\n';
    bump('trashQuiet');
  }
  if (rel === 'chapter-02/lesson-1.html') {
    // question pill → app language (paper/ink) + the item-to-count lives inside the pill
    const bOld = `  const qBanner = document.createElement('div');
  qBanner.className = 'q-banner';
  const qBannerText = document.createElement('div');
  qBannerText.className = 'q-banner-text';
  qBannerText.textContent = q.questionText;
  qBanner.appendChild(qBannerText);`;
    const bNew = `  const qBanner = document.createElement('div');
  qBanner.className = 'q-banner';
  const qIcon = mkImg(q.itemKey, 34);
  qIcon.className = 'q-banner-icon';
  qBanner.appendChild(qIcon);
  const qBannerText = document.createElement('div');
  qBannerText.className = 'q-banner-text';
  qBannerText.textContent = q.questionText;
  qBanner.appendChild(qBannerText);`;
    if (t.includes(bOld)) { t = t.replace(bOld, bNew); bump('ch2Banner'); }
    const cOld = 'const shuffled = q.choices.slice().sort(() => Math.random() - .5);';
    const cNew = "let _opts=[q.answer-1,q.answer,q.answer+1].filter(n=>n>=1&&n<=5);let _n=1;while(_opts.length<3){if(_opts.indexOf(_n)===-1)_opts.push(_n);_n++;}const shuffled=_opts.sort(()=>Math.random()-.5);";
    if (t.includes(cOld)) { t = t.replace(cOld, cNew); bump('ch2Choices'); }
    extra += `.q-banner{background:#FFFDF6!important;border:3px solid rgba(196,172,126,.55)!important;display:flex!important;align-items:center;justify-content:center;gap:10px}
.q-banner .q-banner-text{color:#1C1917!important}
.q-banner-icon{width:34px;height:34px;object-fit:contain;flex-shrink:0}
.choices-label{display:none!important}
.item-showcase{display:none!important}
.feedback-msg{display:none!important}
.scene-lbl{display:none!important}
.btn-explore::after{content:' ▶'}
`;
  }

  t += kidCss(extra) + '\n';
  if (t !== orig) { write(f, t); bump('files'); }
}
console.log(JSON.stringify(stats, null, 1));
