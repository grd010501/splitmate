/* SplitMate prototype. Accounts and shared group data persist in this browser's localStorage. */
(function($){
'use strict';
const KEY='splitmate_data_v2', AUTH='splitmate_auth_v1', ACCOUNTS='splitmate_accounts_v1';
const today=new Date();
const seed=()=>({groups:[],activeGroup:null});
let db;
try{db=JSON.parse(localStorage.getItem(KEY))||seed()}catch(e){db=seed()}
function accounts(){
 try{
  const raw=JSON.parse(localStorage.getItem(ACCOUNTS))||[];
  return raw.map((a,i)=>({...a,
   username:String(a.username||a.userId||a.loginId||(a.email?String(a.email).split('@')[0]:'')||'').trim().toLowerCase(),
   name:a.name||a.displayName||a.fullName||'SplitMate member'
  }));
 }catch(e){return []}
}
function saveAccounts(list){localStorage.setItem(ACCOUNTS,JSON.stringify(list))}
function current(){try{return JSON.parse(localStorage.getItem(AUTH))}catch(e){return null}}
function setCurrent(u){localStorage.setItem(AUTH,JSON.stringify(u))}
function save(){localStorage.setItem(KEY,JSON.stringify(db))}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function money(n){return '$'+Number(n||0).toFixed(2)}
function uid(){return 'g_'+Date.now()+'_'+Math.random().toString(36).slice(2,6)}
function signedUser(){const u=current();return u?accounts().find(a=>a.id===u.id)||null:null}
function userId(){return signedUser()?.username||current()?.username||''}
function visibleGroups(){const u=signedUser();if(!u)return [];return (db.groups||[]).filter(g=>(g.members||[]).some(m=>m.accountId===u.id||m.id===u.username||m.id===u.id))}
function active(){const groups=visibleGroups();return groups.find(g=>g.id===db.activeGroup)||groups[0]||null}
function byId(g,id){return (g?.members||[]).find(m=>m.id===id)}
function nameOf(g,id){return byId(g,id)?.name||'Unknown member'}
function notify(msg){const $t=$('#toast');if(!$t.length)return;$t.text(msg).addClass('show');clearTimeout(window.splitmateToast);window.splitmateToast=setTimeout(()=>$t.removeClass('show'),1800)}
function normalize(){
 db.groups=(db.groups||[]).map(g=>{
  g.members=(g.members||[]).map(m=>typeof m==='string'?{id:'legacy_'+m.toLowerCase().replace(/[^a-z0-9]+/g,'_'),name:m}:m);
  g.availability=g.availability||{};g.expenses=g.expenses||[];
  Object.keys(g.availability).forEach(date=>{const old=g.availability[date],next={};Object.entries(old).forEach(([k,v])=>{const member=g.members.find(m=>m.name===k||m.id===k);if(member)next[member.id]=v});g.availability[date]=next});
  g.expenses.forEach(e=>{if(!e.payerId){const p=g.members.find(m=>m.name===e.payer);e.payerId=p?.id||g.members[0]?.id}if(!e.participantIds)e.participantIds=(e.participants||[]).map(n=>g.members.find(m=>m.name===n)?.id).filter(Boolean);if(!e.settlements){e.settlements={};e.participantIds.forEach(id=>e.settlements[id]=id===e.payerId||!!e.settled)}});
  return g;
 });
 // Migrate legacy email-style records to a unique username, preserving existing accounts.
 let list=accounts(),changed=false,seen=new Set();
 list=list.map((a,i)=>{
  let base=(a.username||(a.email?String(a.email).split('@')[0]:'')||('member'+(i+1)))
   .replace(/[^a-zA-Z0-9_.-]/g,'').toLowerCase().slice(0,24)||('member'+(i+1));
  let candidate=base,n=1;
  while(seen.has(candidate)){const suffix=String(++n);candidate=base.slice(0,24-suffix.length)+suffix}
  seen.add(candidate);
  if(a.username!==candidate){a.username=candidate;changed=true}
  return a;
 });
 if(changed)saveAccounts(list);
 const auth=current();if(auth&&!auth.username){const a=list.find(x=>x.id===auth.id);if(a){setCurrent({id:a.id,username:a.username,name:a.name});}}
 save();
}
normalize();
const page=location.pathname.split('/').pop()||'index.html';
const user=signedUser();
if(!['index.html','login.html',''].includes(page)&&!user){location.href='index.html';return}
if(user&&!['index.html','login.html',''].includes(page)){
 $('#signedInAs').text(user.name+' · @'+user.username);
 $('#logoutBtn').on('click',()=>{localStorage.removeItem(AUTH);location.href='index.html'});
}
function groupOptions($el){const groups=visibleGroups();$el.html(groups.map(g=>`<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('')).val(db.activeGroup)}
function dateKey(y,m,d){return `${y}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`}
function status(g,member,key){return g.availability?.[key]?.[member]||''}
function setStatus(g,member,key,value){g.availability[key]=g.availability[key]||{};if(value)g.availability[key][member]=value;else delete g.availability[key][member]}
function modal(id,open){$(id).toggleClass('open',open)}
$(document).on('click','[data-close]',function(){modal($(this).closest('.modal-backdrop'),false)});
$('.modal-backdrop').on('click',function(e){if(e.target===this)$(this).removeClass('open')});

// Public landing page: no authentication required.
if($('#loginForm').length){
 let mode=new URLSearchParams(location.search).get('mode')==='signup'?'signup':'signin';
 function setMode(next){mode=next;$('[data-login-tab]').removeClass('active');$(`[data-login-tab="${next}"]`).addClass('active');$('#loginSubmit').text(next==='signin'?'Log in':'Create account');$('#loginName').closest('label').toggle(next==='signup');$('#loginName').prop('required',next==='signup');$('#loginId').attr('placeholder',next==='signup'?'Choose a unique user ID':'Your user ID');$('#loginError').text('')}
 setMode(mode);
 $('[data-login-tab]').on('click',function(){setMode($(this).data('login-tab'))});
 $('#loginId').on('input',function(){
  $(this).removeClass('input-error');
  if(mode==='signup'){
   const id=$(this).val().trim().toLowerCase();
   if(id&&accounts().some(a=>String(a.username||'').toLowerCase()===id)){
    $('#loginError').text('This user ID is already registered. Please choose a different ID.');
    $(this).addClass('input-error');
   }else $('#loginError').text('');
  }else $('#loginError').text('');
 });
 $('#loginForm').on('submit',function(e){
  e.preventDefault();
  const username=$('#loginId').val().trim().toLowerCase(),password=$('#loginPassword').val(),name=$('#loginName').val().trim();
  if(!/^[a-z0-9._-]{3,24}$/.test(username)){$('#loginError').text('User ID must be 3–24 characters and use only letters, numbers, dots, underscores, or hyphens.');return}
  let list=accounts(),found=list.find(a=>String(a.username||'').trim().toLowerCase()===username);
  if(mode==='signup'){
   if(found){$('#loginError').text('This user ID is already registered. Please choose a different ID.');$('#loginId').addClass('input-error').trigger('focus');return}
   if(!name){$('#loginError').text('Please enter your name.');return}
   if(list.some(a=>String(a.username||'').trim().toLowerCase()===username)){$('#loginError').text('This user ID is already registered. Please choose a different ID.');return}
   const a={id:'user_'+Date.now()+'_'+Math.random().toString(36).slice(2,8),username,password,name};
   list.push(a);saveAccounts(list);setCurrent({id:a.id,username:a.username,name:a.name});
  }else{
   if(!found||found.password!==password){$('#loginError').text('User ID or password is incorrect.');return}
   setCurrent({id:found.id,username:found.username,name:found.name});
  }
  location.href='dashboard.html';
 });
}

// Home dashboard
if($('#groupGrid').length){
 const gs=visibleGroups();
 $('#groupGrid').html(gs.length?gs.map((g,i)=>`<article class="group-card"><div class="group-card-top"><span class="group-symbol">${['✦','⌂','◈'][i%3]}</span><span class="muted">${g.members.length} MEMBERS</span></div><h3>${esc(g.name)}</h3><p>${g.expenses.length} expense${g.expenses.length===1?'':'s'} recorded</p><div class="group-card-foot"><span>Shared planning space</span><a href="planner.html" data-group="${esc(g.id)}">Open planner ↗</a></div></article>`).join(''):'<div class="empty-state">No groups yet. Create your first group to get started.</div>');
 $(document).on('click','[data-group]',function(){db.activeGroup=$(this).data('group');save()});
}

// Group management
if($('#manageGroupList').length){
 let selectedId=active()?.id||null;
 function renderManage(){
  const groups=visibleGroups();
  $('#manageGroupList').html(groups.map(g=>`<div class="manage-group ${g.id===selectedId?'active':''}"><span><b>${esc(g.name)}</b><br><small class="muted">${g.members.length} members</small></span><button class="mini-btn" data-select-group="${esc(g.id)}">Manage →</button></div>`).join('')||'<p class="muted">You are not in a group yet. Create one or ask a group member to add your user ID.</p>');
  const g=groups.find(x=>x.id===selectedId);
  if(!g){$('#manageHeading').text('Select a group');$('#renameGroupName').val('');$('#manageMembers').html('');return}
  db.activeGroup=g.id;save();$('#manageHeading').text(g.name);$('#renameGroupName').val(g.name);
  $('#manageMembers').html(g.members.map(m=>`<div class="manage-member" data-member-row="${esc(m.id)}"><div class="member-display"><strong>${esc(m.name)}</strong><small>ID: ${esc(m.id)}${m.accountId===user?.id?' · You':''}</small></div><div class="member-edit"><button class="mini-btn" data-edit-member="${esc(m.id)}">Edit</button><button class="remove-member" data-remove-member="${esc(m.id)}">Remove</button></div></div>`).join('')||'<p class="muted">No members yet.</p>');
 }
 $('#createGroupForm').on('submit',function(e){e.preventDefault();const name=$('#createGroupName').val().trim();if(!name)return;const me=signedUser();const g={id:uid(),name,members:[{id:me.username,name:me.name,accountId:me.id}],availability:{},expenses:[]};db.groups.push(g);selectedId=g.id;db.activeGroup=g.id;save();this.reset();renderManage();notify('Group created. Add registered members!')});
 $(document).on('click','[data-select-group]',function(){selectedId=$(this).data('select-group');db.activeGroup=selectedId;save();renderManage()});
 $('#renameGroupForm').on('submit',function(e){e.preventDefault();const g=visibleGroups().find(x=>x.id===selectedId);if(!g)return;const n=$('#renameGroupName').val().trim();if(!n)return;g.name=n;save();renderManage();notify('Group name updated')});
 $('#memberId').on('input',function(){
  const id=$(this).val().trim().toLowerCase(),g=visibleGroups().find(x=>x.id===selectedId);
  $(this).removeClass('input-error');
  if(!id){$('#memberLookupMessage').hide().text('');return}
  const target=accounts().find(a=>String(a.username||'').toLowerCase()===id);
  if(!target){$('#memberLookupMessage').text('No registered user exists with this ID.').removeClass('success').addClass('error').show();return}
  if(g&&g.members.some(m=>m.accountId===target.id||String(m.id).toLowerCase()===id)){$('#memberLookupMessage').text('This user is already in this group.').removeClass('success').addClass('error').show();return}
  $('#memberLookupMessage').text(`Registered user found: ${target.name}`).removeClass('error').addClass('success').show();
 });
 $('#addMemberForm').on('submit',function(e){
  e.preventDefault();const g=visibleGroups().find(x=>x.id===selectedId);if(!g)return;
  const id=$('#memberId').val().trim().toLowerCase();if(!id)return;
  const registered=accounts();
  const target=registered.find(a=>String(a.username||'').trim().toLowerCase()===id);
  if(!target){
   $('#memberLookupMessage').text('No registered user exists with this ID. The member was not added.').removeClass('success').addClass('error').show();
   $('#memberId').addClass('input-error').trigger('focus');return;
  }
  if(g.members.some(m=>m.accountId===target.id||String(m.id).toLowerCase()===id)){
   $('#memberLookupMessage').text('This user is already a member of this group.').removeClass('success').addClass('error').show();return;
  }
  g.members.push({id:target.username,name:target.name,accountId:target.id});save();this.reset();$('#memberId').removeClass('input-error');$('#memberLookupMessage').text(`${target.name} was found and added successfully.`).removeClass('error').addClass('success').show();renderManage();
 });
 $(document).on('click','[data-edit-member]',function(){
  const $row=$(this).closest('.manage-member'),g=visibleGroups().find(x=>x.id===selectedId),m=byId(g,$(this).data('edit-member'));if(!m||$row.find('.member-edit-form').length)return;
  $row.find('.member-display').html(`<form class="member-edit-form"><label>Display name<input class="member-name-input" value="${esc(m.name)}" maxlength="50" required></label><div><button class="mini-btn" type="submit">Save</button> <button class="mini-btn" type="button" data-cancel-edit>Cancel</button></div></form>`);
  $row.find('.member-edit').hide();$row.find('.member-name-input').trigger('focus');
 });
 $(document).on('submit','.member-edit-form',function(e){e.preventDefault();const $row=$(this).closest('.manage-member'),g=visibleGroups().find(x=>x.id===selectedId),m=byId(g,$row.data('member-row')),name=$(this).find('input').val().trim();if(!m||!name)return;m.name=name;save();renderManage();notify('Member name updated')});
 $(document).on('click','[data-cancel-edit]',function(){renderManage()});
 $(document).on('click','[data-remove-member]',function(){
  const g=visibleGroups().find(x=>x.id===selectedId),id=$(this).data('remove-member');if(!g||g.members.length<=1){notify('A group must have at least one member');return}
  if(!confirm('Remove this member? Their availability and expense participation will also be removed.'))return;
  const member=byId(g,id);if(member?.accountId===user?.id){notify('You cannot remove your own account from this group');return}
  g.members=g.members.filter(m=>m.id!==id);Object.values(g.availability).forEach(day=>delete day[id]);g.expenses=g.expenses.filter(e=>e.payerId!==id);g.expenses.forEach(e=>{e.participantIds=e.participantIds.filter(x=>x!==id);delete e.settlements[id];e.settled=e.participantIds.length>0&&e.participantIds.every(x=>e.settlements[x])});save();renderManage();notify('Member removed')
 });
 renderManage();
}

// Calendar planner
if($('#calendar').length){
 let cursor=new Date(today.getFullYear(),today.getMonth(),1),selected=new Set(),chosenStatus='available',detailKey='';
 function sync(){const g=active();if(!g){location.href='manage.html';return}groupOptions($('#plannerGroup'));$('#currentMember').html(g.members.map(m=>`<option value="${esc(m.id)}">${esc(m.name)} (@${esc(m.id)})</option>`).join(''));$('#memberChips').html(g.members.map(m=>`<span class="member-chip">${esc(m.name)} · @${esc(m.id)}</span>`).join(''));renderCalendar()}
 function renderDetail(key){const g=active(),d=new Date(key+'T12:00:00');$('#dateDetail').html(`<p class="eyebrow">DATE DETAILS</p><h2 style="font-size:17px;margin-bottom:10px">${d.toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'})}</h2>`+g.members.map(m=>{const s=status(g,m.id,key)||'not set';return `<div class="detail-row"><span>${esc(m.name)}</span><span class="detail-status ${s}">${s==='not set'?'Not set':s[0].toUpperCase()+s.slice(1)}</span></div>`}).join(''))}
 function renderCalendar(){
  const g=active(),y=cursor.getFullYear(),m=cursor.getMonth();$('#monthLabel').text(cursor.toLocaleDateString('en-US',{month:'long',year:'numeric'}));const first=new Date(y,m,1).getDay(),days=new Date(y,m+1,0).getDate(),prevDays=new Date(y,m,0).getDate();let html='';
  for(let i=0;i<42;i++){let d=i-first+1,valid=d>0&&d<=days,day=valid?d:(d<=0?prevDays+d:d-days),key=valid?dateKey(y,m,d):'',statuses=valid?(g.availability[key]||{}):{},available=g.members.filter(x=>statuses[x.id]==='available').length,level=available?Math.min(5,Math.ceil(available/Math.max(1,g.members.length)*5)):0,isToday=valid&&y===today.getFullYear()&&m===today.getMonth()&&d===today.getDate();html+=`<button type="button" class="day ${valid?'':'muted-day'} ${selected.has(key)?'selected':''} ${isToday?'today':''} ${level?'heat-available-'+level:''}" data-date="${key}"><span class="day-number">${day}</span>${valid?`<span class="day-count">${available}/${g.members.length}</span>`:''}</button>`}
  $('#calendar .day').remove();$('#calendar').append(html);$('#selectedCount').text(`${selected.size} date${selected.size===1?'':'s'} selected`);if(detailKey)renderDetail(detailKey)
 }
 $('#calendar').on('click','.day:not(.muted-day)',function(){const key=$(this).data('date');detailKey=key;selected.has(key)?selected.delete(key):selected.add(key);renderCalendar()});
 $('.status-btn').on('click',function(){chosenStatus=$(this).data('status');$('.status-btn').removeClass('chosen');$(this).addClass('chosen')});
 $('#applyStatus').on('click',function(){if(!selected.size){notify('Select at least one date first');return}const g=active(),member=$('#currentMember').val(),count=selected.size;selected.forEach(k=>setStatus(g,member,k,chosenStatus));selected.clear();save();renderCalendar();notify(`${count} date${count===1?'':'s'} updated · selection cleared`)});
 $('#clearSelection').on('click',()=>{selected.clear();renderCalendar();notify('Selection cleared')});
 $('#prevMonth').on('click',()=>{cursor.setMonth(cursor.getMonth()-1);renderCalendar()});$('#nextMonth').on('click',()=>{cursor.setMonth(cursor.getMonth()+1);renderCalendar()});$('#todayBtn').on('click',()=>{cursor=new Date(today.getFullYear(),today.getMonth(),1);renderCalendar()});
 $('#plannerGroup').on('change',function(){db.activeGroup=this.value;save();selected.clear();detailKey='';sync()});
 sync();
}

// Expenses: equal or custom splits, editing, and live settlement suggestions
if($('#expenseList').length){
 // All split math is done in whole cents so every share adds up exactly to the total.
 const toCents=v=>{const n=Number(v);return Number.isFinite(n)?Math.round(n*100):0};
 const fromCents=c=>c/100;
 const signed=c=>(c<0?'-':'')+money(Math.abs(c)/100);
 const payerFirst=(ids,payerId)=>ids.includes(payerId)?[payerId,...ids.filter(x=>x!==payerId)]:ids.slice();
 // Spread a total evenly over people. Leftover cents go to the payer first, then in order.
 function spread(totalC,ids,payerId){
  const order=payerFirst(ids,payerId),out={};if(!order.length)return out;
  const t=Math.max(0,totalC),base=Math.floor(t/order.length),extra=t-base*order.length;
  order.forEach((id,i)=>{out[id]=base+(i<extra?1:0)});
  return out;
 }
 // Each participant's share of one expense, in cents. Older expenses have no splitMode and are split equally.
 function expenseShares(e){
  const ids=e.participantIds||[],total=toCents(e.amount);
  if(e.splitMode==='custom'&&e.shares){
   const out={};let sum=0;
   ids.forEach(id=>{out[id]=Math.max(0,toCents(e.shares[id]));sum+=out[id]});
   const gap=total-sum;
   // If someone was removed from the group, their share is spread evenly over the people who remain.
   if(gap>0&&ids.length){const extra=spread(gap,ids,e.payerId);ids.forEach(id=>{out[id]+=extra[id]})}
   return out;
  }
  return spread(total,ids,e.payerId);
 }
 function calc(g){
  const b=Object.fromEntries(g.members.map(m=>[m.id,0]));
  g.expenses.forEach(e=>{
   const parts=e.participantIds||[];if(!parts.length)return;const sh=expenseShares(e);
   // Only unpaid shares remain in the settlement balance. Checking "Settled"
   // immediately removes that share from both the debtor and payer balances.
   parts.forEach(id=>{if(!e.settlements?.[id]){const s=(sh[id]||0)/100;b[id]=(b[id]||0)-s;b[e.payerId]=(b[e.payerId]||0)+s}});
  });
  return b;
 }
 function suggestions(b){
  let debt=Object.entries(b).filter(x=>x[1]<-.005).map(([id,v])=>({id,amount:-v})).sort((a,b)=>b.amount-a.amount),credit=Object.entries(b).filter(x=>x[1]>.005).map(([id,v])=>({id,amount:v})).sort((a,b)=>b.amount-a.amount),out=[],i=0,j=0;
  while(i<debt.length&&j<credit.length){const amount=Math.min(debt[i].amount,credit[j].amount);out.push(`<div class="settlement"><b>${esc(nameOf(active(),debt[i].id))}</b> pays <b>${esc(nameOf(active(),credit[j].id))}</b><br>${money(amount)}</div>`);debt[i].amount-=amount;credit[j].amount-=amount;if(debt[i].amount<.01)i++;if(credit[j].amount<.01)j++}
  return out.join('')||'<p class="muted">Everyone is settled up. Nice work!</p>';
 }
 function render(){
  const g=active();if(!g){location.href='manage.html';return}
  const total=g.expenses.reduce((s,e)=>s+e.amount,0),balances=calc(g);
  $('#expenseGroup').val(g.id);$('#totalSpent').text(money(total));$('#peopleCount').text(g.members.length);$('#unsettled').text(money(Object.values(balances).filter(v=>v<0).reduce((s,v)=>s-v,0)));
  // Keep the chosen payer filter when the list re-renders (fall back to "All payers" if that person is gone).
  const prevFilter=$('#payerFilter').val()||'all';
  $('#payerFilter').html('<option value="all">All payers</option>'+g.members.map(m=>`<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('')).val(prevFilter);
  if($('#payerFilter').val()===null)$('#payerFilter').val('all');
  const filter=$('#payerFilter').val()||'all',items=g.expenses.filter(e=>filter==='all'||e.payerId===filter);
  $('#expenseList').html(items.length?items.slice().reverse().map(e=>{
   const sh=expenseShares(e),n=e.participantIds.length,allPaid=e.participantIds.every(id=>e.settlements?.[id]||!(sh[id]>0));e.settled=allPaid;
   const how=e.splitMode==='custom'?`Custom split · ${n} ${n===1?'person':'people'}`:`Split ${n} ${n===1?'way':'ways'}`;
   return `<article class="expense-record"><div class="expense-item" data-expand="${esc(e.id)}"><div class="expense-icon">↗</div><div><div class="expense-title">${esc(e.title)}</div><div class="expense-meta">Paid by ${esc(nameOf(g,e.payerId))} · ${how} · ${new Date(e.date).toLocaleDateString()}</div></div><div style="text-align:right"><strong class="expense-amount">${money(e.amount)}</strong><div class="expense-status ${allPaid?'done':''}">${allPaid?'✓ Settled':'▾ Expand'}</div></div><div class="expense-row-actions"><button type="button" class="mini-btn" data-edit="${esc(e.id)}" aria-label="Edit ${esc(e.title)}">Edit</button><button type="button" class="mini-btn danger" data-delete="${esc(e.id)}" aria-label="Delete ${esc(e.title)}">Delete</button></div></div><div class="expense-expand" id="expand-${esc(e.id)}" style="display:none"><div style="width:100%"><p class="eyebrow">WHO HAS PAID THEIR SHARE?</p>${e.participantIds.map(id=>`<div class="settlement-person"><span>${esc(nameOf(g,id))}${id===e.payerId?' (paid upfront)':''}<br><small class="muted">${money(fromCents(sh[id]||0))}</small></span><label><input type="checkbox" data-paid-expense="${esc(e.id)}" data-paid-member="${esc(id)}" ${e.settlements?.[id]?'checked':''} ${id===e.payerId?'disabled':''}><span class="${e.settlements?.[id]?'paid':''}">${e.settlements?.[id]?'Settled':'Mark settled'}</span></label></div>`).join('')}</div></div></article>`
  }).join(''):'<div class="empty-list">No expenses here yet. Add the first one above.</div>');
  $('#settlements').html(suggestions(balances));
 }

 // ---- Add / edit form ----
 let editingId=null;
 const modeOf=()=>$('#splitMode .active').attr('data-split-mode')||'equal';
 function memberRow(m){
  return `<div class="split-row" data-member="${esc(m.id)}"><label class="split-check"><input type="checkbox" class="split-cb"><span class="split-name">${esc(m.name)}</span><em class="split-tag">Payer</em></label><span class="split-fixed"></span><div class="split-amount"><span class="split-cur">$</span><input type="number" class="share-input" min="0" step="0.01" inputmode="decimal" placeholder="0.00" aria-label="Amount for ${esc(m.name)}"></div></div>`;
 }
 // Reads the form and works out everyone's share. In custom mode, people whose box is empty
 // split whatever is left after the typed amounts, evenly.
 function readSplit(){
  const payerId=$('#expensePayer').val(),mode=modeOf(),totalC=Math.max(0,toCents($('#expenseAmount').val()));
  const rows=$('#participantChecks .split-row').map(function(){const $r=$(this);return{id:$r.attr('data-member'),on:$r.find('.split-cb').prop('checked'),raw:String($r.find('.share-input').val()).trim()}}).get().filter(r=>r.on);
  const out={mode,payerId,totalC,ids:rows.map(r=>r.id),shares:{},entered:[],auto:[],enteredC:0,remainC:totalC,state:'ok'};
  if(mode==='equal'){out.auto=out.ids.slice();out.shares=spread(totalC,out.ids,payerId);return out}
  rows.forEach(r=>{
   if(r.raw!==''&&Number.isFinite(Number(r.raw))){const c=Math.max(0,toCents(r.raw));out.shares[r.id]=c;out.entered.push(r.id);out.enteredC+=c}
   else out.auto.push(r.id);
  });
  out.remainC=totalC-out.enteredC;
  Object.assign(out.shares,spread(out.remainC,out.auto,payerId));
  if(out.remainC<0)out.state='over';else if(!out.auto.length&&out.remainC>0)out.state='under';
  return out;
 }
 function renderSummary(s){
  const $s=$('#splitSummary');
  if(s.mode!=='custom'){$s.hide();return}
  const g=active(),n=s.auto.length,vals=s.auto.map(id=>s.shares[id]);let note='',bad=false;
  if(!s.totalC)note='Enter the total amount to see how the rest is split.';
  else if(s.state==='over'){bad=true;note=`Entered amounts are ${money(fromCents(-s.remainC))} over the total. Lower an amount to continue.`}
  else if(s.state==='under'){bad=true;note=`${money(fromCents(s.remainC))} is still unassigned. Clear one amount to split the rest automatically.`}
  else if(n===1)note=`The remaining ${money(fromCents(s.remainC))} goes to ${nameOf(g,s.auto[0])}.`;
  else if(n>1){const lo=Math.min(...vals),hi=Math.max(...vals);note=`The remaining ${money(fromCents(s.remainC))} is split evenly between ${n} people without an amount (${lo===hi?money(fromCents(lo)):money(fromCents(lo))+'–'+money(fromCents(hi))} each).`}
  else note='All amounts are assigned.';
  $s.toggleClass('error',bad).html(`<div class="sum-line"><span>Total</span><b>${money(fromCents(s.totalC))}</b></div><div class="sum-line"><span>Entered</span><b>${money(fromCents(s.enteredC))}</b></div><div class="sum-line total"><span>Remaining</span><b>${signed(s.remainC)}</b></div><p class="sum-note">${note}</p>`).show();
 }
 function refreshSplit(){
  const mode=modeOf(),payerId=$('#expensePayer').val();
  $('#participantChecks').toggleClass('mode-equal',mode==='equal').toggleClass('mode-custom',mode==='custom');
  // The person who paid is always part of the split.
  $('#participantChecks .split-row').each(function(){
   const $r=$(this),isPayer=$r.attr('data-member')===payerId,$cb=$r.find('.split-cb');
   if(isPayer)$cb.prop('checked',true);
   $cb.prop('disabled',isPayer);$r.toggleClass('is-payer',isPayer);
  });
  const s=readSplit();
  $('#participantChecks .split-row').each(function(){
   const $r=$(this),id=$r.attr('data-member'),on=s.ids.includes(id),$in=$r.find('.share-input'),c=s.shares[id]||0;
   $r.toggleClass('off',!on);
   // Disabled inputs are skipped by browser validation, so hidden or unused boxes never block saving.
   $in.prop('disabled',mode!=='custom'||!on).toggleClass('entered',on&&String($in.val()).trim()!=='');
   $in.attr('placeholder',on?fromCents(c).toFixed(2):'0.00');
   $r.find('.split-fixed').text(on?money(fromCents(c)):'');
  });
  renderSummary(s);
 }
 function setMode(mode){
  $('#splitMode button').removeClass('active').attr('aria-pressed','false').filter(`[data-split-mode="${mode}"]`).addClass('active').attr('aria-pressed','true');
  $('#splitHint').toggle(mode==='custom');
  refreshSplit();
 }
 function openExpenseForm(e){
  const g=active();if(!g)return;
  editingId=e?e.id:null;
  const sh=e?expenseShares(e):{},custom=!!e&&e.splitMode==='custom',typed=custom?(e.enteredIds||e.participantIds):[];
  $('#expenseFormEyebrow').text(e?'UPDATE THE TAB':'ADD TO THE TAB');$('#expenseFormHeading').text(e?'Edit expense':'New expense');$('#expenseSubmit').text(e?'Save changes':'Save expense');
  $('#expenseTitle').val(e?e.title:'');$('#expenseAmount').val(e?Number(e.amount).toFixed(2):'');
  $('#expensePayer').html(g.members.map(m=>`<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('')).val(e?e.payerId:g.members[0].id);
  $('#participantChecks').html(g.members.map(memberRow).join(''));
  $('#participantChecks .split-row').each(function(){
   const $r=$(this),id=$r.attr('data-member'),on=e?e.participantIds.includes(id):true;
   $r.find('.split-cb').prop('checked',on);
   if(custom&&on&&typed.includes(id))$r.find('.share-input').val(fromCents(sh[id]||0).toFixed(2));
  });
  setMode(custom?'custom':'equal');
  modal('#expenseModal',true);
 }
 $('#splitMode').on('click','button',function(){setMode($(this).attr('data-split-mode'))});
 $('#expenseAmount').on('input',refreshSplit);
 $('#expensePayer').on('change',refreshSplit);
 $('#participantChecks').on('change','.split-cb',function(){if(!this.checked)$(this).closest('.split-row').find('.share-input').val('');refreshSplit()});
 $('#participantChecks').on('input','.share-input',refreshSplit);

 groupOptions($('#expenseGroup'));$('#expenseGroup').on('change',function(){db.activeGroup=this.value;save();render()});$('#payerFilter').on('change',render);
 $('#showExpenseForm').on('click',()=>openExpenseForm(null));
 $('#expenseForm').on('submit',function(ev){
  ev.preventDefault();
  const g=active(),title=$('#expenseTitle').val().trim(),amount=Number($('#expenseAmount').val()),payerId=$('#expensePayer').val();
  if(!title||!Number.isFinite(amount)||amount<=0){notify('Enter a description and positive amount');return}
  const s=readSplit();
  if(!s.ids.length){notify('Choose at least one participant');return}
  if(s.mode==='custom'){
   if(s.state==='over'){notify('Entered amounts exceed the total');return}
   if(s.state==='under'){notify('Assign the remaining amount before saving');return}
  }
  const participantIds=g.members.map(m=>m.id).filter(id=>s.ids.includes(id)),shares={};
  participantIds.forEach(id=>{shares[id]=fromCents(s.shares[id]||0)});
  const data={title,amount:fromCents(s.totalC),payerId,participantIds,splitMode:s.mode};
  if(s.mode==='custom'){data.shares=shares;data.enteredIds=participantIds.filter(id=>s.entered.includes(id))}
  // Anyone who owes $0 has nothing to settle, so they start out settled.
  const owesNothing=id=>(s.shares[id]||0)===0;
  if(editingId){
   const old=g.expenses.find(x=>x.id===editingId);
   if(!old){notify('This expense no longer exists');modal('#expenseModal',false);render();return}
   const oldShares=expenseShares(old),settlements={};let reset=false;
   participantIds.forEach(id=>{
    if(id===payerId){settlements[id]=true;return}
    // Keep "settled" only if the same person is still owed the same amount by the same payer.
    const was=!!old.settlements?.[id],keep=old.payerId===payerId&&was&&oldShares[id]===s.shares[id];
    settlements[id]=keep||owesNothing(id);
    if(was&&!keep&&!owesNothing(id))reset=true;
   });
   Object.assign(old,data,{settlements});
   if(s.mode!=='custom'){delete old.shares;delete old.enteredIds}
   old.settled=participantIds.every(id=>settlements[id]);
   save();modal('#expenseModal',false);render();notify(reset?'Expense updated · some settled marks were reset':'Expense updated');
   return;
  }
  const settlements={};participantIds.forEach(id=>{settlements[id]=id===payerId||owesNothing(id)});
  g.expenses.push({id:'e'+Date.now(),...data,settlements,date:new Date().toISOString()});
  save();modal('#expenseModal',false);render();notify('Expense added');
 });
 $('#expenseList').on('click','[data-expand]',function(){const id=$(this).attr('data-expand');$('#expand-'+id).slideToggle(160);$(this).toggleClass('expanded')});
 $('#expenseList').on('change','[data-paid-expense]',function(){const g=active(),e=g.expenses.find(x=>x.id===$(this).attr('data-paid-expense'));if(!e)return;const id=$(this).attr('data-paid-member');e.settlements[id]=this.checked;e.settled=e.participantIds.every(x=>e.settlements[x]);save();render();if(!e.settled)$('#expand-'+e.id).show()});
 $('#expenseList').on('click','[data-edit]',function(ev){ev.stopPropagation();const e=active().expenses.find(x=>x.id===$(this).attr('data-edit'));if(e)openExpenseForm(e)});
 $('#expenseList').on('click','[data-delete]',function(ev){
  ev.stopPropagation();
  const g=active(),id=$(this).attr('data-delete'),e=g.expenses.find(x=>x.id===id);if(!e)return;
  if(!confirm(`Delete "${e.title}" (${money(e.amount)})? This can't be undone.`))return;
  g.expenses=g.expenses.filter(x=>x.id!==id);save();render();notify('Expense deleted');
 });
 render();
}
})(jQuery);
