/* SplitMate group activity. Works on the data app.js keeps in localStorage, without
   changing app.js. It does three things:
   1. On every page, it records when each group was last edited. app.js stores no
      timestamps, so each time app.js saves, the groups whose data changed are
      stamped in a separate key.
   2. On Manage groups, it lets a member delete the selected group.
   3. On the dashboard, it fills the archive, availability and upcoming cards. */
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

// Same rule as visibleGroups() in app.js: the groups the signed-in user belongs to.
function signedUser(){
  const auth=readJSON('splitmate_auth_v1',null),list=readJSON('splitmate_accounts_v1',[]);
  const acct=auth&&Array.isArray(list)?list.find(a=>a.id===auth.id):null;
  return acct?{id:acct.id,username:String(acct.username||auth.username||'').trim().toLowerCase()}:null;
}
function visibleIn(data,user){
  return user?(data.groups||[]).filter(g=>(g.members||[]).some(m=>m.accountId===user.id||m.id===user.username||m.id===user.id)):[];
}
function flash(msg){
  const t=document.getElementById('toast');if(!t)return;
  t.textContent=msg;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),2200);
}

/* 2. Manage groups: delete the selected group. app.js stores the group it is showing
      as activeGroup, so that is the one deleted. The page then reloads so app.js
      starts again from the saved data and never writes its old copy back. */
const zone=document.getElementById('deleteGroupZone');
if(zone){
  const heading=document.getElementById('manageHeading'),btn=document.getElementById('deleteGroupBtn');
  const selected=()=>{
    const data=readJSON(KEY,{groups:[]}),g=visibleIn(data,signedUser()).find(x=>x.id===data.activeGroup);
    return g&&g.name===heading.textContent?g:null;
  };
  const sync=()=>{const g=selected();zone.hidden=!g;if(g)btn.textContent=`Delete “${g.name}”`};
  new MutationObserver(sync).observe(heading,{childList:true,characterData:true,subtree:true});
  sync();
  btn.addEventListener('click',()=>{
    const g=selected();if(!g)return;
    const n=(g.expenses||[]).length;
    if(!confirm(`Delete “${g.name}” for all ${(g.members||[]).length} member(s)?

Its calendar and ${n} expense${n===1?'':'s'} will be removed. This cannot be undone.`))return;
    const data=readJSON(KEY,{groups:[]});
    data.groups=(data.groups||[]).filter(x=>x.id!==g.id);
    data.activeGroup=visibleIn(data,signedUser())[0]?.id||null;
    localStorage.setItem(KEY,JSON.stringify(data));
    sessionStorage.setItem('splitmate_flash',`“${g.name}” was deleted`);
    location.reload();
  });
  const msg=sessionStorage.getItem('splitmate_flash');
  if(msg){sessionStorage.removeItem('splitmate_flash');flash(msg)}
}

/* 3. Dashboard. */
if(!document.getElementById('recentGroup'))return;
const data=readJSON(KEY,{groups:[],activeGroup:null});
const groups=visibleIn(data,signedUser());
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

// Balance card: what the user has to send in the most recently edited group.
// Same maths as the Expenses page in app.js: whole cents, only unpaid shares count,
// and debts are matched to creditors largest first, as its settlement list does.
function sharesOf(e){
  const cents=v=>{const n=Number(v);return Number.isFinite(n)?Math.round(n*100):0};
  const ids=e.participantIds||[],total=cents(e.amount);
  const spread=(c,list)=>{const order=list.includes(e.payerId)?[e.payerId,...list.filter(x=>x!==e.payerId)]:list.slice(),out={};
    if(!order.length)return out;const t=Math.max(0,c),base=Math.floor(t/order.length),extra=t-base*order.length;
    order.forEach((id,i)=>{out[id]=base+(i<extra?1:0)});return out};
  if(e.splitMode==='custom'&&e.shares){
    const out={};let sum=0;ids.forEach(id=>{out[id]=Math.max(0,cents(e.shares[id]));sum+=out[id]});
    const gap=total-sum;if(gap>0&&ids.length){const x=spread(gap,ids);ids.forEach(id=>{out[id]+=x[id]})}
    return out;
  }
  return spread(total,ids);
}
function payments(g){
  const b=Object.fromEntries((g.members||[]).map(m=>[m.id,0]));
  (g.expenses||[]).forEach(e=>{const parts=e.participantIds||[];if(!parts.length)return;const sh=sharesOf(e);
    parts.forEach(id=>{if(!e.settlements?.[id]){const v=(sh[id]||0)/100;b[id]=(b[id]||0)-v;b[e.payerId]=(b[e.payerId]||0)+v}})});
  const debt=Object.entries(b).filter(x=>x[1]<-.005).map(([id,v])=>({id,amount:-v})).sort((x,y)=>y.amount-x.amount);
  const credit=Object.entries(b).filter(x=>x[1]>.005).map(([id,v])=>({id,amount:v})).sort((x,y)=>y.amount-x.amount);
  const out=[];let i=0,j=0;
  while(i<debt.length&&j<credit.length){const a=Math.min(debt[i].amount,credit[j].amount);out.push({from:debt[i].id,to:credit[j].id,amount:a});
    debt[i].amount-=a;credit[j].amount-=a;if(debt[i].amount<.01)i++;if(credit[j].amount<.01)j++}
  return out;
}
if(g){
  const me=signedUser(),mine=(g.members||[]).find(m=>me&&(m.accountId===me.id||m.id===me.username||m.id===me.id));
  const nameOf=id=>(g.members||[]).find(m=>m.id===id)?.name||'Unknown member';
  const all=payments(g),send=mine?all.filter(p=>p.from===mine.id):[],get=mine?all.filter(p=>p.to===mine.id):[];
  const sum=list=>list.reduce((s,p)=>s+p.amount,0);
  const names=list=>{const n=[...new Set(list.map(p=>nameOf(p.from===mine.id?p.to:p.from)))];return n.length>2?`${n.slice(0,2).join(', ')} +${n.length-2}`:n.join(' and ')};
  const amount=$('balAmount'),note=$('balNote'),btn=$('balBtn');
  $('balGroup').textContent=g.name;
  btn.setAttribute('data-group',g.id);
  if(send.length){
    amount.textContent=`You owe ${money(sum(send))}`;amount.classList.add('is-owing');
    note.textContent=`To ${names(send)}`;
  }else if(get.length){
    amount.textContent='Nothing to send';
    note.textContent=`${names(get)} ${get.length===1&&new Set(get.map(p=>p.from)).size===1?'owes':'owe'} you ${money(sum(get))}`;
  }else{
    amount.textContent='All settled up';
    note.textContent=`${plural((g.expenses||[]).length,'expense')} in this group, nothing left to pay.`;
  }
}
})();
