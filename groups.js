/* SplitMate group activity. Reads the data app.js keeps in localStorage and never
   changes it. It does two things:
   1. On every page, it records when each group was last edited. app.js stores no
      timestamps, so each time app.js saves, the groups whose data changed are
      stamped in a separate key.
   2. On the dashboard, it fills the archive, availability and upcoming cards. */
(function(){
'use strict';
const KEY='splitmate_data_v2', TOUCHED='splitmate_touched_v1';

function readJSON(k,fallback){try{return JSON.parse(localStorage.getItem(k))??fallback}catch(e){return fallback}}
function touched(){const t=readJSON(TOUCHED,{});return t&&typeof t==='object'?t:{}}

/* 1. Edit tracking. Selecting a group only changes activeGroup, so it is not an edit. */
const setItem=Storage.prototype.setItem;
Storage.prototype.setItem=function(k,v){
  if(this===localStorage&&k===KEY){
    try{
      const before=readJSON(KEY,{groups:[]}),after=JSON.parse(v),was=new Map((before.groups||[]).map(g=>[g.id,JSON.stringify(g)]));
      const t=touched(),now=Date.now(),ids=new Set();let changed=false;
      (after.groups||[]).forEach(g=>{ids.add(g.id);if(was.get(g.id)!==JSON.stringify(g)){t[g.id]=now;changed=true}});
      Object.keys(t).forEach(id=>{if(!ids.has(id)){delete t[id];changed=true}});
      if(changed)setItem.call(this,TOUCHED,JSON.stringify(t));
    }catch(e){/* never get in the way of app.js saving */}
  }
  return setItem.apply(this,arguments);
};

/* 2. Dashboard. */
if(!document.getElementById('recentGroup'))return;
// Same rule as visibleGroups() in app.js, so the dashboard lists exactly the groups the user can open.
const data=readJSON(KEY,{groups:[],activeGroup:null});
const auth=readJSON('splitmate_auth_v1',null);
const accounts=(()=>{const a=readJSON('splitmate_accounts_v1',[]);return Array.isArray(a)?a:[]})();
const acct=auth?accounts.find(a=>a.id===auth.id):null;
const user=acct?{id:acct.id,username:String(acct.username||auth.username||'').trim().toLowerCase()}:null;
const groups=user?(data.groups||[]).filter(g=>(g.members||[]).some(m=>m.accountId===user.id||m.id===user.username||m.id===user.id)):[];
const h=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>'$'+Number(n||0).toFixed(2);
const plural=(n,w)=>`${n} ${w}${n===1?'':'s'}`;
const IMAGES=['seoul.jpg','summer-house.jpg','dinner.jpg','tokyo.jpg'];
const imageOf=g=>'assets/'+IMAGES[Math.max(0,(data.groups||[]).findIndex(x=>x.id===g.id))%IMAGES.length];
const $=id=>document.getElementById(id);

// Most recently edited first. Groups with no record yet follow: the open group,
// then newer groups (app.js appends new groups at the end).
const t=touched(),order=new Map(groups.map((g,i)=>[g.id,i]));
const rank=g=>[t[g.id]||0,g.id===data.activeGroup?1:0,order.get(g.id)];
const sorted=[...groups].sort((a,b)=>{const x=rank(a),y=rank(b);return y[0]-x[0]||y[1]-x[1]||y[2]-x[2]});

function ago(ms){
  const s=Math.max(0,(Date.now()-ms)/1000);
  if(s<60)return 'just now';
  if(s<3600)return plural(Math.floor(s/60),'minute')+' ago';
  if(s<86400)return plural(Math.floor(s/3600),'hour')+' ago';
  if(s<86400*7)return plural(Math.floor(s/86400),'day')+' ago';
  return new Date(ms).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
}
const dateOf=k=>new Date(k+'T12:00:00');
const longDate=k=>dateOf(k).toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'}).toUpperCase();
const shortDate=k=>dateOf(k).toLocaleDateString('en-US',{month:'short',day:'numeric'}).toUpperCase();
function todayKey(){const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}

// The dates the most members marked as available. Upcoming dates win over past ones.
function bestDates(g){
  const ids=new Set((g.members||[]).map(m=>m.id)),days=Object.entries(g.availability||{})
    .map(([k,v])=>[k,Object.keys(v||{}).filter(id=>ids.has(id)&&v[id]==='available').length]).filter(([,n])=>n>0);
  const today=todayKey(),ahead=days.filter(([k])=>k>=today),pool=ahead.length?ahead:days;
  if(!pool.length)return null;
  const top=Math.max(...pool.map(([,n])=>n));
  const keys=pool.filter(([,n])=>n===top).map(([k])=>k).sort();
  if(!ahead.length)keys.reverse(); // past dates: the latest one first
  return {keys,count:top,past:!ahead.length};
}

const g=sorted[0];

// Archive card
if(g){
  const total=(g.expenses||[]).reduce((s,e)=>s+Number(e.amount||0),0);
  $('recentMeta').textContent=t[g.id]?'Edited '+ago(t[g.id]):(g.id===data.activeGroup?'Last opened':'Newest group');
  $('recentName').textContent=g.name;
  $('recentSub').textContent=`${plural((g.members||[]).length,'member')} · ${plural((g.expenses||[]).length,'expense')}`;
  $('recentImg').src=imageOf(g);
  $('recentSide').innerHTML=
    `<dl class="recent-facts"><div><dt>Total spent</dt><dd>${money(total)}</dd></div>`+
    `<div><dt>Last edited</dt><dd>${t[g.id]?h(ago(t[g.id])):'—'}</dd></div></dl>`+
    `<a class="btn btn-dark btn-block" href="planner.html" data-group="${h(g.id)}">Open planner</a>`+
    `<a class="btn btn-outline btn-block" href="expenses.html" data-group="${h(g.id)}">View expenses</a>`;
}

// Availability card
if(g){
  $('bestGroup').textContent=g.name;
  const best=bestDates(g),members=g.members||[];
  $('bestActions').innerHTML=`<a class="btn btn-outline" href="planner.html" data-group="${h(g.id)}">Open planner</a>`;
  if(best){
    const k=best.keys[0],day=g.availability[k]||{},LABEL={available:'Available',maybe:'Maybe',unavailable:'Unavailable'};
    const rankOf=s=>({available:0,maybe:1,unavailable:2}[s]??3);
    $('bestDate').innerHTML=`${h(longDate(k))}${best.past?' <span class="tag">Past date</span>':''}`;
    $('bestPeople').innerHTML=`<p class="avail-sum">${best.count} of ${members.length} can make it</p>`+
      [...members].sort((a,b)=>rankOf(day[a.id])-rankOf(day[b.id])).map(m=>{const s=day[m.id];
        return `<div class="avail-row"><span>${h(m.name)}</span><span><span class="tag${s==='available'?' tag-rose':''}">${s?LABEL[s]||h(s):'Not set'}</span></span></div>`}).join('');
    if(best.keys.length>1){
      const more=best.keys.slice(1,4).map(shortDate).join(', ')+(best.keys.length>4?` +${best.keys.length-4}`:'');
      $('bestActions').insertAdjacentHTML('beforeend',`<span>Also ${best.count} free: ${h(more)}</span>`);
    }
  }
}

// Upcoming card: every group the user is in
$('upCount').textContent=plural(groups.length,'group');
$('upMeta').textContent=groups.length?'Recent first':'Your groups';
$('upList').innerHTML=sorted.length?sorted.map(x=>
  `<li><a href="planner.html" data-group="${h(x.id)}"><img src="${imageOf(x)}" alt=""><span><b>${h(x.name)}</b>`+
  `<small>${plural((x.members||[]).length,'member')} · ${plural((x.expenses||[]).length,'expense')}${t[x.id]?' · '+h(ago(t[x.id])):''}</small></span></a></li>`).join('')
  :'<li class="up-empty">You are not in any groups yet. <a class="text-link" href="manage.html">Create one</a></li>';
})();
