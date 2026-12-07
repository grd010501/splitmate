/* SplitMate motion layer. Watches the DOM that app.js renders and animates it.
   It never calls into app.js and never blocks its handlers: everything here is
   additive, uses transform/opacity, and switches off under prefers-reduced-motion. */
(function(){
'use strict';
const mq=window.matchMedia('(prefers-reduced-motion: reduce)');
const calm=()=>mq.matches;
const EASE='cubic-bezier(0.16, 1, 0.3, 1)';
const root=document.documentElement;

/* 1. Page entry: cards settle onto the board in reading order. CSS runs the
      keyframes; this only hands each card its place in the sequence. */
function stagger(){
  const cards=document.querySelectorAll('.board .card, .board .group-card, .board .create-card, .board .foil-card, .board .section-title, .collage > figure, .collage > .note');
  cards.forEach((el,i)=>el.style.setProperty('--i',Math.min(i,5)));
  root.classList.add('motion-ready');
}
stagger();

/* 2. Link transitions. Only plain same-site links to another page; forms,
      buttons, logins, in-page anchors and modified clicks are left alone. */
document.addEventListener('click',function(e){
  if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||calm())return;
  const a=e.target.closest('a[href]');
  if(!a||(a.target&&a.target!=='_self')||a.hasAttribute('download'))return;
  const url=new URL(a.getAttribute('href'),location.href);
  if(url.origin!==location.origin||!/(\.html|\/)$/.test(url.pathname))return;
  if(url.pathname===location.pathname&&url.search===location.search)return;
  e.preventDefault();
  if(a.closest('.mainnav'))a.classList.add('is-target');
  root.classList.add('is-leaving');
  setTimeout(()=>{location.href=a.href},190);
});
// Coming back through the back/forward cache must not leave the page faded out.
window.addEventListener('pageshow',()=>{
  root.classList.remove('is-leaving');
  document.querySelectorAll('.mainnav .is-target').forEach(a=>a.classList.remove('is-target'));
});

/* 3. Number count-up for totals. app.js writes the final text; we replay the
      change from the value that was on screen. */
function countUp(el){
  if(!el)return;
  const isMoney=()=>/^\s*-?\$/.test(el.textContent);
  const parse=t=>Number(String(t).replace(/[^0-9.-]/g,''))||0;
  const fmt=(v,money)=>money?(v<0?'-':'')+'$'+Math.abs(v).toFixed(2):String(Math.round(v));
  let shown=parse(el.textContent),written=null,raf=0;
  function run(from,to,money){
    cancelAnimationFrame(raf);
    if(calm()||from===to){shown=to;return}
    el.textContent=written=fmt(from,money);
    const start=performance.now(),dur=420;
    const step=()=>{
      // Clamp: a frame timestamp can sit slightly before `start`, which would overshoot.
      const t=Math.max(0,Math.min(1,(performance.now()-start)/dur)),k=1-Math.pow(1-t,3);
      shown=from+(to-from)*k;
      el.textContent=written=fmt(t<1?shown:to,money);
      if(t<1)raf=requestAnimationFrame(step);else shown=to;
    };
    raf=requestAnimationFrame(step);
  }
  new MutationObserver(()=>{
    if(el.textContent===written)return; // our own frame
    const money=isMoney();
    run(shown,parse(el.textContent),money);
  }).observe(el,{childList:true,characterData:true,subtree:true});
}
['totalSpent','unsettled','peopleCount'].forEach(id=>countUp(document.getElementById(id)));

/* 4. Expense list: items enter, leave, and the rest slide into place (FLIP). */
const list=document.getElementById('expenseList');
if(list){
  const keyOf=r=>r.querySelector('[data-expand]')?.getAttribute('data-expand');
  const rows=()=>[...list.children].filter(n=>n.classList.contains('expense-record'));
  const foot=document.querySelector('.ledger-foot');
  let snap=new Map(),footTop=0;
  function takeSnap(){
    snap=new Map();
    footTop=foot?foot.offsetTop:0;
    rows().forEach(r=>{const k=keyOf(r);if(!k)return;const ic=r.querySelector('.expense-icon'),cs=ic&&getComputedStyle(ic);snap.set(k,{node:r,top:r.offsetTop,left:r.offsetLeft,width:r.offsetWidth,iconBg:cs?cs.backgroundColor:'',iconFg:cs?cs.color:''})});
  }
  takeSnap();
  // Measure right before anything app.js might re-render from (capture phase runs first).
  ['pointerdown','keydown','change','submit'].forEach(t=>document.addEventListener(t,takeSnap,true));

  new MutationObserver(muts=>{
    if(muts.every(m=>[...m.addedNodes].every(n=>n.classList?.contains('is-ghost'))&&[...m.removedNodes].every(n=>n.classList?.contains('is-ghost'))))return;
    const now=rows(),before=snap,footWas=footTop;
    takeSnap();
    if(calm())return;
    const keys=new Set(now.map(keyOf));
    const shared=now.filter(r=>before.has(keyOf(r)));
    // A whole new set (group switch, filter): one quiet fade, no choreography.
    if(before.size&&now.length&&!shared.length){
      list.animate([{opacity:0},{opacity:1}],{duration:200,easing:'ease-out'});
      return;
    }
    const gone=[...before].filter(([k])=>!keys.has(k));
    const wait=gone.length?120:0; // let a removed row clear before the others close the gap
    now.forEach(r=>{
      const old=before.get(keyOf(r));
      if(!old){
        if(!before.size&&!now.length)return;
        r.classList.add('is-new');
        // Starts once the rows below have mostly made room, so the two never overlap.
        r.animate([{opacity:0,transform:'translateY(-8px)'},{opacity:1,transform:'none'}],{duration:300,delay:120,easing:EASE,fill:'backwards'});
        setTimeout(()=>r.classList.remove('is-new'),1500);
        return;
      }
      const dy=old.top-r.offsetTop;
      if(dy)r.animate([{transform:`translateY(${dy}px)`},{transform:'none'}],{duration:300,delay:wait,easing:EASE,fill:'backwards'});
    });
    // The total line under the list follows the rows, so they never ride over it.
    const fdy=foot?footWas-foot.offsetTop:0;
    if(fdy)foot.animate([{transform:`translateY(${fdy}px)`},{transform:'none'}],{duration:300,delay:wait,easing:EASE,fill:'backwards'});
    if(gone.length&&gone.length<=3){
      gone.forEach(([,o])=>{
        const g=o.node;
        g.classList.add('is-ghost');
        g.setAttribute('aria-hidden','true');
        Object.assign(g.style,{position:'absolute',top:o.top+'px',left:o.left+'px',width:o.width+'px',margin:'0',pointerEvents:'none'});
        // Moving the ghost to the end would change its nth-child tint; pin the colours measured while it was still in place.
        const ic=g.querySelector('.expense-icon');
        if(ic&&o.iconBg){ic.style.backgroundColor=o.iconBg;ic.style.color=o.iconFg}
        list.appendChild(g);
        // A short visible fade-and-slide; the rows below start rising as it disappears.
        g.animate([{opacity:1,transform:'none'},{opacity:0,transform:'translateX(16px)'}],{duration:140,easing:'ease-out',fill:'forwards'}).finished.then(()=>g.remove(),()=>g.remove());
      });
    }
    const empty=list.querySelector('.empty-list');
    if(empty&&before.size)empty.animate([{opacity:0},{opacity:1}],{duration:260,delay:120,easing:'ease-out',fill:'backwards'});
  }).observe(list,{childList:true});
}

/* 5. Planner: the month grid slides a step in the direction you paged. */
const label=document.getElementById('monthLabel');
if(label){
  let dir=0;
  document.getElementById('prevMonth')?.addEventListener('click',()=>{dir=-1},true);
  document.getElementById('nextMonth')?.addEventListener('click',()=>{dir=1},true);
  document.getElementById('todayBtn')?.addEventListener('click',()=>{dir=0},true);
  let last=label.textContent;
  new MutationObserver(()=>{
    if(label.textContent===last)return;
    last=label.textContent;
    if(calm())return;
    const grid=document.getElementById('calendar');
    grid.querySelectorAll('.day').forEach(d=>d.animate([{opacity:0,transform:`translateX(${dir*10}px)`},{opacity:1,transform:'none'}],{duration:240,easing:EASE}));
    dir=0;
  }).observe(label,{childList:true,characterData:true,subtree:true});
}
})();
