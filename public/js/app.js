import { get, passKey, post } from './api.js';
import { loadCalendars } from './calendar.js';

// ---------- Konstanter og små hjælpere ----------
const C={skole:{n:'Skole',c:'var(--k-skole)'},fritid:{n:'Fritidsinteresser',s:'Fritid',c:'var(--k-fritid)'},familie:{n:'Familie',c:'var(--k-familie)'},lokal:{n:'Lokalområdet',s:'Lokalt',c:'var(--k-lokal)'}};
const CK=Object.keys(C);
const DAYS=['søn','man','tir','ons','tor','fre','lør'];
const DAYL=['søndag','mandag','tirsdag','onsdag','torsdag','fredag','lørdag'];
const MON=['jan','feb','mar','apr','maj','jun','jul','aug','sep','okt','nov','dec'];
const pad=n=>String(n).padStart(2,'0');
const key=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const MONL=['januar','februar','marts','april','maj','juni','juli','august','september','oktober','november','december'];
const N=14; // dage frem i kalenderen
const gen=n=>/[sxz]$/i.test(n||'')?n+"'":(n||'Værten')+'s';
const about=f=>esc([f.age==null?'':f.age+' år',f.tag].filter(Boolean).join(' · '));

// Kun små valg gemmes på telefonen. Familiens data ligger på serveren.
const LS={get:k=>{try{return localStorage.getItem('lg-'+k)}catch{return null}},set:(k,v)=>{try{localStorage.setItem('lg-'+k,v)}catch{}},drop:k=>{try{localStorage.removeItem('lg-'+k)}catch{}}};
let T0=new Date(),DK=[],GATE='start',EVENTS=[],CALFAIL=[];
const PUSH={state:'no',on:false};
const S={tab:'hjem',filter:'alle',age:'alle',picked:[],kid:LS.get('kid'),sel:null};
const save=()=>{if(S.kid)LS.set('kid',S.kid)};
const kAt=i=>{const d=new Date(T0);d.setDate(d.getDate()+i);return key(d)};
const parse=k=>{const p=k.split('-').map(Number);return new Date(p[0],p[1]-1,p[2],12)};
const off=k=>Math.round((parse(k)-T0)/864e5);
const isWe=k=>{const g=parse(k).getDay();return g===0||g===6};
const cap=s=>s.charAt(0).toUpperCase()+s.slice(1);
const dayName=k=>{const i=off(k);if(i===0)return 'I dag';if(i===1)return 'I morgen';if(i===-1)return 'I går';const d=parse(k);return cap(DAYL[d.getDay()])+' '+d.getDate()+'. '+MON[d.getMonth()]};
const dayLow=k=>{const i=off(k);return i===0?'i dag':i===1?'i morgen':'på '+DAYL[parse(k).getDay()]};
const fmt=h=>pad(Math.floor(h))+':'+(h%1?'30':'00');
const span=w=>fmt(w[0])+'–'+fmt(w[1]);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const hash=s=>{let h=7;for(const c of s)h=(h*31+c.charCodeAt(0))%2147483647;return h};
const rng=seed=>{let s=seed%2147483646+1;return()=>(s=s*16807%2147483647)/2147483647};
const pick=(r,a)=>a[Math.floor(r()*a.length)];
const ov=(a,b)=>{if(!a||!b)return null;const s=Math.max(a[0],b[0]),e=Math.min(a[1],b[1]);return e-s>=1?[s,e]:null};
const lenFor=a=>a<=4?2:a<=6?2.5:a<=9?3:3.5;
const listN=a=>a.length>1?a.slice(0,-1).join(', ')+' og '+a[a.length-1]:a[0]||'';
const I={
  clock:'<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  pin:'<svg class="i" viewBox="0 0 24 24"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
  car:'<svg class="i" viewBox="0 0 24 24"><path d="M5 16V11l2-5h10l2 5v5M3 16h18v3h-3M6 19H3v-3"/><circle cx="7.5" cy="16" r="1.5"/><circle cx="16.5" cy="16" r="1.5"/></svg>',
  plus:'<svg class="i" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  search:'<svg class="i" viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/></svg>',
  check:'<svg class="i" viewBox="0 0 24 24" style="stroke-width:3.2"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  users:'<svg class="i" viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M16 4.6a3.4 3.4 0 0 1 0 6.6M17 14.6c2.6.4 4.2 2.1 4.6 5.1"/></svg>',
  bell:'<svg class="i" viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>',
  repeat:'<svg class="i" viewBox="0 0 24 24"><path d="M4 11V9a3 3 0 0 1 3-3h12l-3-3M20 13v2a3 3 0 0 1-3 3H5l3 3"/></svg>',
  star:'<svg class="i" viewBox="0 0 24 24" style="fill:currentColor;stroke:none"><path d="M12 2.8l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3L2.9 9.5l6.3-.9z"/></svg>',
  up:'<svg class="i" viewBox="0 0 24 24"><path d="M7 11v9H4v-9zM7 11l4-8c1.6 0 2.6 1.2 2.3 2.8L12.7 9H19a2 2 0 0 1 2 2.3l-1.2 6.8A2 2 0 0 1 17.8 20H7"/></svg>',
  down:'<svg class="i" viewBox="0 0 24 24"><path d="M7 13V4H4v9zM7 13l4 8c1.6 0 2.6-1.2 2.3-2.8L12.7 15H19a2 2 0 0 0 2-2.3l-1.2-6.8A2 2 0 0 0 17.8 4H7"/></svg>',
  warn:'<svg class="i" viewBox="0 0 24 24"><path d="M12 3l9.5 17h-19z"/><path d="M12 10v4M12 17.5v.5"/></svg>',
  eyeOff:'<svg class="i" viewBox="0 0 24 24"><path d="M3 3l18 18M10.6 6.1A9.8 9.8 0 0 1 12 6c5 0 9 4.5 10 6-.5.8-1.6 2.2-3.2 3.5M6.4 7.6C4.4 8.9 2.8 10.9 2 12c1 1.5 5 6 10 6 1.5 0 2.9-.4 4.1-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>',
  shield:'<svg class="i" viewBox="0 0 24 24"><path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/></svg>',
  copy:'<svg class="i" viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>',
  bolt:'<svg class="i" viewBox="0 0 24 24"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg>',
  spark:'<svg class="i" viewBox="0 0 24 24"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/></svg>',
  edit:'<svg class="i" viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/></svg>'
};
const ic=(n,st)=>I[n].replace('class="i"',`class="i" style="${st}"`);
const SKIN=['#f9d6b8','#f1c29c','#e3a878','#c88a58','#8f5b3c','#f6cfa9'];
const HAIR=['#2b1d14','#5a3a22','#a8642a','#e6b24c','#22222e','#c4452b','#7a4a2a'];
const BGS=['#ffd9cf','#cfe6ff','#d4f4e2','#fff0b5','#e6dcff','#ffdcee','#d8f1f6'];
const SHIRT=['#ff5b45','#2f73f0','#14a66b','#ffb020','#8a5cf6','#e0457b','#0b93b5'];
function face(p){
  const r=rng(hash(p.id+'f'));r();
  const sk=pick(r,SKIN),hr=pick(r,HAIR),bg=pick(r,BGS),sh=pick(r,SHIRT),st=Math.floor(r()*5),cid='c'+p.id;
  const back=st===1?`<path d="M8.5 21c0-9 5-13.5 11.5-13.5S31.5 12 31.5 21v13h-23z" fill="${hr}"/>`:st===3?`<circle cx="8.5" cy="21" r="4.5" fill="${hr}"/><circle cx="31.5" cy="21" r="4.5" fill="${hr}"/>`:'';
  const front=st===4?[12,16,20,24,28].map((x,i)=>`<circle cx="${x}" cy="${i%2?11:12.5}" r="4.6" fill="${hr}"/>`).join('')+`<circle cx="10.5" cy="16.5" r="3.4" fill="${hr}"/><circle cx="29.5" cy="16.5" r="3.4" fill="${hr}"/>`
    :`<path d="M9.4 21c0-7.4 4.6-11 10.6-11s10.6 3.6 10.6 11c-2.2-3.4-5.6-5.6-9.6-5.8-1.4 1.7-4.4 3.4-8 3.6-1.6.6-2.8 1.2-3.6 2.2z" fill="${hr}"/>`+(st===2?`<circle cx="20" cy="7.5" r="4.3" fill="${hr}"/>`:'');
  return `<svg viewBox="0 0 40 40" aria-hidden="true"><defs><clipPath id="${cid}"><circle cx="20" cy="20" r="20"/></clipPath></defs><g clip-path="url(#${cid})"><rect width="40" height="40" fill="${bg}"/>${back}<path d="M7 42c1-7 6.5-9.5 13-9.5s12 2.5 13 9.5z" fill="${sh}"/><rect x="16.8" y="28" width="6.4" height="6" rx="2" fill="${sk}"/><circle cx="20" cy="21.5" r="10.2" fill="${sk}"/>${front}<circle cx="16.2" cy="22.4" r="1.45" fill="#1d1b3a"/><circle cx="23.8" cy="22.4" r="1.45" fill="#1d1b3a"/><circle cx="14" cy="25.6" r="1.9" fill="#ff7b7b" opacity=".45"/><circle cx="26" cy="25.6" r="1.9" fill="#ff7b7b" opacity=".45"/><path d="M17.2 26.4q2.8 2.5 5.6 0" stroke="#1d1b3a" stroke-width="1.4" fill="none" stroke-linecap="round"/></g></svg>`;
}
const av=(f,cls,badge,star)=>`<span class="av ${cls||''}">${face(f)}${badge?`<em style="background:${badge}"></em>`:''}${star?`<span class="star">${I.star}</span>`:''}</span>`;
const tagH=c=>`<span class="tag" style="background:color-mix(in srgb,${C[c].c} 15%,transparent);color:${C[c].c}">${C[c].s||C[c].n}</span>`;
const pill=(t,col,icn)=>`<span class="tag" style="background:color-mix(in srgb,${col} 14%,transparent);color:${col}">${icn||''}${t}</span>`;
const mapLink=a=>'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(a);
const SUN='<svg class="sunpic" viewBox="0 0 100 100" aria-hidden="true"><g stroke="currentColor" stroke-width="5" stroke-linecap="round" opacity=".8"><path d="M50 6v12M50 82v12M6 50h12M82 50h12M19 19l8 8M73 73l8 8M81 19l-8 8M27 73l-8 8"/></g><circle cx="50" cy="50" r="22" fill="currentColor" opacity=".85"/></svg>';
const EMPTYPIC='<svg class="pic" viewBox="0 0 84 84" aria-hidden="true"><circle cx="42" cy="42" r="40" fill="var(--surf)"/><path d="M20 66h44" stroke="var(--line)" stroke-width="4" stroke-linecap="round"/><path d="M26 66L36 24h12l10 42" stroke="var(--mut)" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity=".6"/><path d="M38 24v22M46 24v22" stroke="var(--mut)" stroke-width="2" opacity=".6"/><rect x="34" y="46" width="16" height="4" rx="2" fill="var(--pri)"/></svg>';
const KIDS=()=>Object.values(S.kids);
const K=()=>S.kids[S.kid];
const myFriends=()=>S.friends.filter(f=>f.kid===S.kid&&f.status==='ven');
// Et barn kan være ven med flere søskende. Vælg venskabet for det barn, der vises.
const F=id=>S.friends.find(f=>f.id===id&&f.kid===S.kid)||S.friends.find(f=>f.id===id)||S.people[id];

const ageOk=f=>S.age==='alle'||Math.abs(f.age-K().age)<=+S.age;
const $=id=>document.getElementById(id);
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;

const evFor=(kid,k)=>EVENTS.filter(e=>e.kid===kid&&e.d===k);
function freeWin(kid,k){
  const base=isWe(k)?[10,17]:[14,18],evs=evFor(kid,k).sort((a,b)=>a.s-b.s);let best=null,cur=base[0];
  for(const e of evs.concat([{s:base[1],e:base[1]}])){const g=[cur,Math.min(e.s,base[1])];if(g[1]-g[0]>=1&&(!best||g[1]-g[0]>best[1]-best[0]))best=g;cur=Math.max(cur,e.e)}
  return best;
}

function toast(t){const el=$('toast');$('toastt').textContent=t;el.classList.add('on');clearTimeout(toast.t);toast.t=setTimeout(()=>el.classList.remove('on'),3400)}
function notify(title,text){const n=$('notif');n.innerHTML=`<span class="ai"><svg viewBox="0 0 28 28" width="26" height="26"><circle cx="14" cy="14" r="11" fill="var(--act)"/><circle cx="10.5" cy="12.5" r="1.5" fill="var(--on-act)"/><circle cx="17.5" cy="12.5" r="1.5" fill="var(--on-act)"/><path d="M10 16.5q4 3.6 8 0" stroke="var(--on-act)" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg></span><div><small>Legeaftale, nu</small><b>${esc(title)}</b><span>${esc(text)}</span></div>`;n.classList.add('on');clearTimeout(notify.t);notify.t=setTimeout(()=>n.classList.remove('on'),5200)}
function confetti(){
  if(reduce)return;const app=$('app'),cols=['var(--loud)','var(--act)','var(--blue)','var(--mint)','var(--k-fritid)','var(--sugar)'];
  for(let i=0;i<30;i++){const s=document.createElement('span');s.className='cf';const a=Math.random()*Math.PI*2,d=90+Math.random()*130;s.style.cssText=`background:${cols[i%cols.length]};--x:${Math.cos(a)*d}px;--y:${Math.sin(a)*d+120}px;--r:${Math.random()*720-360}deg;animation-delay:${Math.random()*80}ms`;app.appendChild(s);setTimeout(()=>s.remove(),1300)}
}
function renderHead(){
  $('kids').innerHTML=KIDS().map(k=>`<button class="kid" data-act="kid" data-id="${k.id}" aria-pressed="${k.id===S.kid}">${av(k,'xs')}${esc(k.name)}</button>`).join('');
  const m=S.mine[S.kid];
  $('days').innerHTML=DK.map((k,i)=>{const d=parse(k);return `<button class="day" data-act="day" data-k="${k}" aria-pressed="${k===S.sel}"><small>${i===0?'i dag':DAYS[d.getDay()]}</small><b>${d.getDate()}</b><i class="${m[k]?'on':''}"></i></button>`}).join('');
  $('days').style.display=(S.tab==='hjem')?'':'none';
}
const L=h=>((h-8)/12*100).toFixed(2)+'%',W=w=>((w[1]-w[0])/12*100).toFixed(2)+'%';
function nowMark(k){if(k!==DK[0])return '';const d=new Date(),h=d.getHours()+d.getMinutes()/60;return h>8&&h<20?`<span class="now" style="left:${L(h)}"></span>`:''}
function track(my,fw,o,c,k,evs){
  return `<div class="trk">${(evs||[]).map(e=>`<span class="ev" style="left:${L(e.s)};width:${W([e.s,Math.min(e.e,20)])}"></span>`).join('')}${my?`<span class="me" style="left:${L(my[0])};width:${W(my)}"></span>`:''}${fw?`<span class="fw" style="left:${L(fw[0])};width:${W(fw)};background:${c}"></span>`:''}${o?`<span class="ov" style="left:${L(o[0])};width:${W(o)}"></span>`:''}${nowMark(k)}</div>`;
}

function suggestions(){
  // Foreslå ikke en leg i dag, når den fælles tid næsten er gået.
  const kid=K(),out=[],hour=new Date().getHours()+new Date().getMinutes()/60;
  myFriends().forEach(f=>{
    const k=DK.slice(0,7).find(k=>ov(S.mine[kid.id][k],f.avail[k])&&(k!==DK[0]||ov(S.mine[kid.id][k],f.avail[k])[1]>=hour+1)&&!S.plays.some(p=>p.kid===kid.id&&p.d===k&&pIds(p).includes(f.id)));
    if(!k)return;
    const wish=kid.wish.includes(f.id),gap=Math.abs(f.age-kid.age);
    const score=Math.min(f.last??42,42)/7*2+(wish?3:0)+f.rating*1.5-gap*1.2-off(k)*.15;
    const tags=[];
    if(f.last===null)tags.push(pill('Første leg sammen','var(--k-familie)',I.spark));else if(f.last>=14)tags.push(pill(`${Math.round(f.last/7)} uger siden`,'var(--k-familie)',I.clock));
    if(wish)tags.push(pill('Ønskeliste','var(--wait)',I.star));
    if(f.rating>0)tags.push(pill('Tommel op sidst','var(--ok)',I.up));
    if(gap===0)tags.push(pill('Samme alder','var(--link)'));else if(gap===1)tags.push(pill('Næsten samme alder','var(--link)'));
    out.push({f,k,score,o:ov(S.mine[kid.id][k],f.avail[k]),long:f.last>=14,tags});
  });
  return out.sort((a,b)=>b.score-a.score).slice(0,4);
}

function home(){
  const k=S.sel,kid=K(),my=S.mine[kid.id][k];
  const avail=myFriends().filter(f=>f.avail[k]&&ageOk(f));
  const rows=avail.map(f=>({f,o:my?ov(my,f.avail[k]):f.avail[k]}));
  const base=rows.filter(x=>x.o);
  const cnt=c=>base.filter(x=>c==='alle'||x.f.circles.includes(c)).length;
  const inF=x=>S.filter==='alle'||x.f.circles.includes(S.filter);
  const match=base.filter(inF).sort((a,b)=>(b.o[1]-b.o[0])-(a.o[1]-a.o[0]));
  const other=rows.filter(x=>!x.o&&inF(x));
  const openPlays=S.plays.filter(p=>p.kid===kid.id&&p.d===k&&p.open&&p.host!=='os'&&!p.me);
  const booked=S.plays.filter(p=>p.kid===kid.id&&p.d===k&&!p.st&&(p.host==='os'||p.me==='ja'));
  const evs=evFor(kid.id,k);
  let h=(myFriends().length?'':welcomeCard())+`<h1 class="rise">${match.length?`${match.length} ${match.length===1?'ven':'venner'} kan lege med ${esc(kid.name)}`:`Hvem kan lege med ${esc(kid.name)}?`}</h1><p class="sub rise">${dayName(k)}${evs.length?' · '+evs.map(e=>`${esc(e.t)} ${span([e.s,e.e])}`).join(', '):''}</p>`;
  h+=my?`<div class="status rise" style="--i:1">${SUN}<div style="position:relative"><span class="lbl">${esc(kid.name)} er meldt ledig</span><b>${span(my)}</b></div><button class="btn sm" data-act="editday" data-k="${k}">Ændr</button></div>`
       :`<div class="status off rise" style="--i:1"><b>${esc(kid.name)} er ikke meldt ledig ${off(k)===0?'i dag':'denne dag'}</b><p class="mut small" style="margin:4px 0 12px">Meld ledig, så kan vennerne se det, og du ser hvem der passer.</p><div class="row">${(isWe(k)?[[10,13],[13,17],[10,16]]:[[14,17],[13,18],[15,17]]).map(w=>`<button class="btn sm" data-act="quick" data-k="${k}" data-w="${w}">${span(w)}</button>`).join('')}<button class="btn sm ghost" data-act="editday" data-k="${k}">Anden tid</button></div></div>`;
  if(rows.length)h+=`<div class="ask rise" style="--i:2"><span class="ic">${I.bolt}</span><div><b>Er I frie ${dayLow(k)}?</b><div class="mut small">Spørg alle ledige i en kreds. Første ja får legen.</div></div><button class="btn sm" data-act="askall">Spørg</button></div>`;
  if(booked.length)h+=`<div class="card small rise" style="--i:2;margin-top:12px;display:flex;gap:10px;align-items:center"><span class="stack">${booked.flatMap(p=>pIds(p)).slice(0,3).map(id=>F(id)).filter(Boolean).map(f=>av(f,'xs')).join('')}</span><span><b>Allerede aftalt:</b> ${booked.map(p=>`${span([p.s,p.e])}${names(p)?` med ${names(p)}`:''}`).join(' · ')}</span></div>`;
  const sg=suggestions();
  if(sg.length)h+=`<h2 class="rise" style="--i:3">${ic('spark','color:var(--pri)')} Forslag til ${esc(kid.name)}</h2><div class="sugs rise" style="--i:3">${sg.map(s=>`<div class="sug"><div class="row" style="gap:10px;flex-wrap:nowrap"><span class="stack">${av(kid,'s')}${av(s.f,'s')}</span><h3 style="font-size:17px">${esc(kid.name)} og ${esc(s.f.name)}</h3></div><p>${s.long?`De har ikke leget i ${Math.round(s.f.last/7)} uger og er begge ledige`:'Begge er ledige'} ${dayLow(s.k)} ${span(s.o)}.</p><div class="why">${s.tags.join('')}</div><button class="btn sm" data-act="sugbook" data-id="${s.f.id}" data-k="${s.k}">Aftal leg</button></div>`).join('')}</div>`;
  if(openPlays.length)h+=`<h2 class="rise" style="--i:3">Åben leg ${off(k)===0?'i dag':'denne dag'}</h2>`+openPlays.map(p=>playCard(p,3)).join('');
  h+=`<h2 class="rise" style="--i:4">${my?'Ledige samtidig med '+esc(kid.name):'Ledige venner'}</h2><div class="chips rise" style="--i:4" role="group" aria-label="Filtrér efter kreds"><button class="chip" data-act="filter" data-c="alle" aria-pressed="${S.filter==='alle'}">Alle <span class="n">${cnt('alle')}</span></button>${CK.map(c=>`<button class="chip" data-act="filter" data-c="${c}" aria-pressed="${S.filter===c}"><span class="dot" style="background:${C[c].c}"></span>${C[c].s||C[c].n} <span class="n">${cnt(c)}</span></button>`).join('')}</div><div class="chips rise" style="--i:4" role="group" aria-label="Filtrér efter alder">${[['alle','Alle aldre'],['1','±1 år'],['0',`Kun ${kid.age} år`]].map(a=>`<button class="chip sm" data-act="agef" data-a="${a[0]}" aria-pressed="${S.age===a[0]}">${a[1]}</button>`).join('')}</div>`;
  if(match.length){
    h+=`<p class="mut small rise" style="--i:5;margin:4px 0 10px">Tryk på en eller flere venner for at aftale en leg.</p><div class="list rise" style="--i:5"><div class="scale"><span>8</span><span>10</span><span>12</span><span>14</span><span>16</span><span>18</span></div>${match.map(x=>friendRow(x.f,my,x.o,k)).join('')}</div>`;
    h+=`<div class="legend"><span><span class="dot" style="background:color-mix(in oklab,var(--sun) 70%,transparent)"></span>${esc(kid.name)} ledig</span><span><span class="dot" style="background:var(--loud)"></span>Fælles tid</span><span>${ic('star','width:14px;height:14px;color:#ffb400')}Ønskeliste</span></div>`;
  }else h+=`<div class="list rise" style="--i:5"><div class="empty">${EMPTYPIC}<b style="color:var(--ink)">${avail.length?'Ingen med dette filter er ledige samtidig':'Ingen venner er meldt ledige endnu'}</b><br><button class="btn sm ghost" style="margin-top:12px" data-act="nextfree">Find næste dag med ledige venner</button></div></div>`;
  if(other.length)h+=`<h2 class="rise" style="--i:6;font-size:17px;color:var(--mut)">Ledige på andre tidspunkter</h2><div class="list rise" style="--i:6">${other.map(x=>friendRow(x.f,my,null,k)).join('')}</div>`;
  return h;
}
function friendRow(f,my,o,k){
  const fw=f.avail[k],on=S.picked.includes(f.id),wish=K().wish.includes(f.id);
  return `<button class="fr" data-act="pickf" data-id="${f.id}" aria-pressed="${on}">${av(f,'',null,wish)}<span><span class="nm">${esc(f.name)} <small>${about(f)}</small></span>${track(my,fw,o,C[f.circles[0]].c,k)}<span class="when">${o?`Fælles tid <b>${span(o)}</b>`:`Ledig <b>${span(fw)}</b>`}</span></span><span class="tick">${I.check}</span></button>`;
}
const pIds=p=>(p.host&&p.host!=='os'?[p.host]:[]).concat(p.guests.filter(g=>g.st!=='nej').map(g=>g.id));
function names(p){return listN(pIds(p).map(id=>F(id)).filter(Boolean).map(f=>esc(f.name)))}
const stc={ja:'var(--ok)',afventer:'var(--wait)',nej:'var(--no)'};
const real=v=>!!v&&!/^(ingen|nej|intet|-)\.?$/i.test(v.trim());
function allergyNote(p){
  const kid=S.kids[p.kid],al=[],pets=[];
  pIds(p).forEach(id=>{const f=F(id);if(real(f?.kort?.allergy))al.push(`${esc(f.kort.allergy)} (${esc(f.name)})`)});
  if(real(kid.allergy))al.push(`${esc(kid.allergy)} (${esc(kid.name)})`);
  if(p.home){if(real(kid.pets))pets.push(`${esc(kid.pets)} hjemme hos jer`)}
  else{const v=p.venue&&F(p.venue);if(real(v?.kort?.pets))pets.push(`${esc(v.kort.pets)} hos ${esc(v.name)}`)}
  return al.length||pets.length?`<div class="alert">${I.warn}<span>${al.length?'<b>Allergi:</b> '+al.join(', '):''}${al.length&&pets.length?'<br>':''}${pets.length?'<b>Dyr:</b> '+pets.join(', '):''}</span></div>`:'';
}
/** Hvem afleverer eller henter, set fra den familie der kigger. */
function whoText(w,p){
  if(w==='hver')return 'Hver familie selv';
  if(w==='selv')return 'Børnene går eller cykler selv';
  if(w==='vært')return p.host==='os'?'Vi står for det':gen(F(p.host)?.name)+' forælder';
  return w===p.kid?'I står for det':gen(F(w)?.name)+' forælder';
}
function playCard(p,i){
  const d=parse(p.d),kid=S.kids[p.kid];
  const host=p.host==='os'?null:F(p.host);
  const meSt=p.host==='os'?'ja':p.me;
  const kind=p.st==='forslag'?'sug':p.host==='os'?'own':p.me==='afventer'?'inv':p.me==='ja'?'in':'open';
  const kindL={sug:'Fast leg · foreslået igen',own:p.st==='spørger'?'Spørger lige nu':'Din aftale',inv:`${p.st==='spørger'?'Forespørgsel':'Invitation'} fra ${host?esc(host.parent?`${host.parent} (${gen(host.name)} forælder)`:host.name):''}`,in:`${esc(kid.name)} er med`,open:`Åben leg fra ${host?esc(gen(host.name))+' familie':''}`}[kind];
  const title=p.st==='spørger'?'Er I frie? Første ja får legen':p.host==='os'?(p.guests.length>1?'Gruppeleg':'Leg')+(p.venue?' '+esc(p.place.charAt(0).toLowerCase()+p.place.slice(1)):': '+esc(p.place)):p.venue?'Leg '+esc(p.place.charAt(0).toLowerCase()+p.place.slice(1)):'Leg: '+esc(p.place);
  const ppl=[`<span class="pp">${av(kid,'xs',meSt?stc[meSt]:null)}${esc(kid.name)}${p.host==='os'?' · inviterer':''}</span>`];
  if(host)ppl.push(`<span class="pp">${av(host,'xs',stc.ja)}${esc(host.name)} · inviterer</span>`);
  p.guests.forEach(g=>{const f=F(g.id);if(f)ppl.push(`<span class="pp">${av(f,'xs',stc[g.st])}${esc(f.name)}</span>`)});
  const joined=p.taken;
  let act='';
  if(p.st==='forslag')act=`<div class="row"><button class="btn ok sm" data-act="confser" data-id="${p.id}">${I.check} Bekræft og send</button><button class="btn soft sm" data-act="cancel" data-id="${p.id}">Spring over</button></div>`;
  else if(p.st==='spørger'&&p.host==='os')act=`<div class="row"><span class="small mut pulse" style="font-weight:600">Venter på første ja</span><button class="btn soft sm" data-act="cancel" data-id="${p.id}">Træk tilbage</button></div>`;
  else if(p.host!=='os'&&p.me==='afventer')act=`<div class="row"><button class="btn ok sm" data-act="ans" data-id="${p.id}" data-v="ja">${I.check} Ja tak</button><button class="btn soft sm" data-act="ans" data-id="${p.id}" data-v="nej">Kan ikke</button></div>`;
  else if(p.host!=='os'&&!p.me&&p.open)act=joined<p.max?`<button class="btn sm" data-act="ans" data-id="${p.id}" data-v="ja">${I.plus} Meld ${esc(kid.name)} til</button>`:`<span class="mut small">Fuldt booket</span>`;
  else if(p.host==='os')act=`<div class="row"><button class="btn soft sm" data-act="cancel" data-id="${p.id}">Aflys</button>${p.series?`<button class="btn soft sm" data-act="stopser" data-id="${p.id}">Stop fast leg</button>`:''}${p.open?'':`<button class="btn ghost sm" data-act="mkopen" data-id="${p.id}">${I.users} Åbn for flere</button>`}</div>`;
  else if(p.me==='ja')act=`<button class="btn soft sm" data-act="ans" data-id="${p.id}" data-v="nej">Meld fra</button>`;
  const rem=(S.remind.day||S.remind.min)&&(p.host==='os'||p.me==='ja')&&!p.st?`<div class="remind">${I.bell}<span>Påmindelse ${[S.remind.day?'dagen før kl. 19':'',S.remind.min?'30 min før':''].filter(Boolean).join(' og ')}</span></div>`:'';
  return `<article class="play rise" style="--i:${i||0}"><div class="ph"><div class="date t-${kind}"><small>${DAYS[d.getDay()]}</small><b>${d.getDate()}</b><small>${MON[d.getMonth()]}</small></div><div><div class="kind">${kindL}</div><h3>${title}</h3>${p.series?`<div style="margin-top:4px">${pill('Fast leg hver '+DAYL[d.getDay()],'#8a5cf6',I.repeat)}</div>`:''}</div></div><ul class="meta"><li>${I.clock}<b>${dayName(p.d)}, ${span([p.s,p.e])}</b></li>${p.drop?`<li>${I.car}<span>Aflevering <b>${fmt(p.drop.t)}</b> · ${esc(whoText(p.drop.who,p))}<br>Afhentning <b>${fmt(p.pick.t)}</b> · ${esc(whoText(p.pick.who,p))}</span></li>`:''}</ul>${placeLine(p)}${p.open?`<div class="openbox"><div class="t"><span>Åben for flere · ${joined} af ${p.max} pladser er taget</span>${p.circles?'<span class="row" style="gap:4px">'+p.circles.map(tagH).join('')+'</span>':''}</div><div class="seats">${[...Array(p.max)].map((_,j)=>`<i class="${j<joined?'f':''}"></i>`).join('')}</div></div>`:''}${allergyNote(p)}${p.note?`<div class="bubble">${esc(p.note)}</div>`:''}<div class="people">${ppl.join('')}</div>${act}${rem}</article>`;
}
const placeLine=p=>`<ul class="meta"><li>${I.pin}<span>${esc(p.place)}${p.addr?`<br>${esc(p.addr)} · <a href="${mapLink(p.addr)}" target="_blank" rel="noopener">Åbn kort</a>`:p.venue&&!p.home?'<br><span class="mut small">Adressen vises kun, når I er venner med familien og er med i legen.</span>':''}</span></li></ul>`;
function pastCard(p){
  const ids=pIds(p).map(F).filter(Boolean);
  return `<div class="card rise" style="margin-bottom:10px;display:grid;grid-template-columns:auto minmax(0,1fr) auto auto;gap:10px;align-items:center"><span class="stack">${ids.slice(0,3).map(f=>av(f,'s')).join('')}</span><span><b>${names(p)}</b><br><span class="mut small">${dayName(p.d)} · ${esc(p.place)}</span></span><button class="icb" data-act="rate" data-id="${p.id}" data-v="1" aria-pressed="${p.rating===1}" aria-label="Tommel op">${I.up}</button><button class="icb down" data-act="rate" data-id="${p.id}" data-v="-1" aria-pressed="${p.rating===-1}" aria-label="Tommel ned">${I.down}</button></div>`;
}
function aftaler(){
  const ps=S.plays.filter(p=>p.kid===S.kid).sort((a,b)=>a.d<b.d?-1:a.d>b.d?1:a.s-b.s);
  const inv=ps.filter(p=>p.host!=='os'&&p.me==='afventer');
  const opn=ps.filter(p=>p.host!=='os'&&!p.me&&p.open);
  const sug=ps.filter(p=>p.st==='forslag');
  const up=ps.filter(p=>p.st!=='forslag'&&(p.host==='os'||p.me==='ja'));
  const pastR=S.past.filter(p=>p.kid===S.kid&&p.rating==null),pastD=S.past.filter(p=>p.kid===S.kid&&p.rating!=null);
  let i=0,h=`<h1 class="rise">Legeaftaler for ${esc(K().name)}</h1><p class="sub rise">${up.length} kommende · ${inv.length} ${inv.length===1?'invitation':'invitationer'}</p>`;
  if(pastR.length)h+=`<h2 class="rise">Hvordan gik det?</h2><p class="mut small" style="margin:-4px 0 10px">Jeres svar bruges kun til jeres egne forslag.</p>`+pastR.map(pastCard).join('');
  if(inv.length)h+=`<h2 class="rise">Invitationer <span class="n">${inv.length}</span></h2>`+inv.map(p=>playCard(p,++i)).join('');
  if(sug.length)h+=`<h2 class="rise">${I.repeat} Faste lege til bekræftelse</h2>`+sug.map(p=>playCard(p,++i)).join('');
  if(opn.length)h+=`<h2 class="rise">Åben leg du kan melde til</h2>`+opn.map(p=>playCard(p,++i)).join('');
  h+=`<h2 class="rise">Kommende</h2>`+(up.length?up.map(p=>playCard(p,++i)).join(''):`<div class="list"><div class="empty">${EMPTYPIC}<b style="color:var(--ink)">Ingen aftaler endnu</b><br><a class="btn sm" style="margin-top:12px" href="#hjem">Find ledige venner</a></div></div>`);
  if(pastD.length)h+=`<details class="card" style="margin-top:16px"><summary>Tidligere lege <span class="mut small">${pastD.length}</span></summary><div style="margin-top:10px">${pastD.map(pastCard).join('')}</div></details>`;
  h+=`<div class="legend"><span><span class="dot" style="background:var(--ok)"></span>Ja</span><span><span class="dot" style="background:var(--wait)"></span>Afventer svar</span><span><span class="dot" style="background:var(--no)"></span>Kan ikke</span></div>`;
  return h;
}
function ledig(){
  const kid=K(),m=S.mine[kid.id],sh=kid.share,anyCal=S.calendars.some(c=>!c.kid||c.kid===kid.id);
  let h=`<h1 class="rise">Hvornår kan ${esc(kid.name)} lege?</h1><p class="sub rise">Venner i de valgte kredse kan se, når ${esc(kid.name)} er ledig.</p>`;
  h+=`<div class="row rise" style="--i:1;margin-bottom:14px"><button class="btn" data-act="weekfill">${I.plus} Efter skole hele ugen</button>${anyCal?`<button class="btn ghost" data-act="autofill">${I.spark} Udfyld fra kalender</button>`:`<button class="btn ghost" data-act="tab" data-t="familie">Tilføj kalender</button>`}</div>`;
  h+=`<div class="list rise" style="--i:2">`+DK.map(k=>{const w=m[k],evs=evFor(kid.id,k),b=S.plays.filter(p=>p.kid===kid.id&&p.d===k&&!p.st&&(p.host==='os'||p.me==='ja')).length;return `<button class="dl" data-act="editday" data-k="${k}"><span><b>${dayName(k)}</b>${b?` <span class="tag" style="background:var(--pri2);color:var(--pri)">${b} aftale${b>1?'r':''}</span>`:''}</span><span class="v ${w?'free':'mut'}">${w?span(w):'Ikke ledig'}</span>${w||evs.length?track(w,null,null,null,k,evs):''}${evs.length?`<span class="evs">${evs.map(e=>`${esc(e.t)} ${span([e.s,e.e])} · ${esc(e.src)}`).join(' · ')}</span>`:''}</button>`}).join('')+`</div>`;
  h+=`<h2 class="rise" style="--i:3">Hvem kan se ${esc(gen(kid.name))} ledige tid</h2><div class="card rise" style="--i:3"><div class="share">${CK.map(c=>`<button class="chip" data-act="share" data-c="${c}" aria-pressed="${!!sh[c]}"><span class="dot" style="background:${C[c].c}"></span>${C[c].n}</button>`).join('')}</div>`;
  h+=`<p class="small" style="margin:14px 0 6px;font-weight:600">${ic('eyeOff','vertical-align:-3px')} Skjult for bestemte venner</p>${kid.hidden.length?`<div class="row">${kid.hidden.map(id=>F(id)).filter(Boolean).map(f=>`<button class="chip sm" data-act="unhide" data-id="${f.id}">${esc(f.name)} ✕</button>`).join('')}</div>`:`<p class="mut small" style="margin:0">Ingen. Åbn en ven under Venner for at skjule ${esc(gen(kid.name))} ledige tid for netop dem.</p>`}</div>`;
  return h;
}
function venner(){
  const kid=K(),q=(S.q||'').toLowerCase(),fs=myFriends().filter(f=>!q||f.name.toLowerCase().includes(q)||f.tag.toLowerCase().includes(q));
  const reqs=S.friends.filter(f=>f.kid===kid.id&&f.status==='anmodning'),pend=S.friends.filter(f=>f.kid===kid.id&&f.status==='afventer');
  let h=`<div class="row rise" style="justify-content:space-between"><h1 style="margin:0">${esc(gen(kid.name))} vennekreds</h1><button class="btn sm" data-act="addf">${I.plus} Inviter ven</button></div><div class="search rise">${I.search}<input type="search" id="q" placeholder="Søg navn, klasse eller hold" value="${esc(S.q||'')}"></div>`;
  if(reqs.length)h+=`<h2 class="rise">Venneanmodninger</h2>`+reqs.map(f=>`<div class="card rise" style="margin-bottom:10px"><div class="row" style="gap:12px;flex-wrap:nowrap">${av(f)}<div style="flex:1"><b>${esc(f.parent)} vil gerne forbinde ${esc(f.name)} (${f.age} år) med ${esc(kid.name)}</b><div class="mut small">${esc([f.tag,C[f.circles[0]].n].filter(Boolean).join(' · '))}</div></div></div><p class="mut small" style="margin:10px 0">Godkend kun, hvis du kender familien. Derefter deler I ledig tid og kontaktkort med hinanden.</p><div class="row"><button class="btn ok sm" data-act="approve" data-id="${f.id}">${I.check} Godkend</button><button class="btn soft sm" data-act="reject" data-id="${f.id}">Afvis</button></div></div>`).join('');
  if(pend.length)h+=`<h2 class="rise">Afventer godkendelse</h2><div class="list rise">`+pend.map(f=>`<div class="fl" style="cursor:default">${av(f)}<span><b>${esc(f.name)}</b> <span class="mut small">${f.age} år</span><div class="steps">${pill('Du har godkendt','#14a66b',I.check)}${pill(`Venter på ${esc(f.parent)}`,'#d98f00')}</div></span><button class="btn soft sm" data-act="reject" data-id="${f.id}">Fortryd</button></div>`).join('')+`</div>`;
  if(!myFriends().length&&!reqs.length&&!pend.length)return h+`<div class="list rise"><div class="empty">${EMPTYPIC}<b style="color:var(--ink)">Ingen venner endnu</b><br>Send et link til de familier, ${esc(kid.name)} leger med.<br><button class="btn sm" style="margin-top:12px" data-act="addf">${I.plus} Inviter ven</button></div></div>`;
  CK.forEach((c,i)=>{const g=fs.filter(f=>f.circles.includes(c));h+=`<h2 class="rise" style="--i:${i+1}"><span class="dot" style="background:${C[c].c};width:12px;height:12px"></span>${C[c].n} <span class="n">${g.length}</span></h2><div class="list rise" style="--i:${i+1}">`;h+=g.length?g.map(f=>{const nx=DK.find(k=>f.avail[k]),hid=kid.hidden.includes(f.id),wish=kid.wish.includes(f.id);return `<button class="fl" data-act="friend" data-id="${f.id}">${av(f,'',null,wish)}<span><b>${esc(f.name)}</b> <span class="mut small">${f.age} år</span><br><span class="mut small">${esc([f.tag,f.parent].filter(Boolean).join(' · '))}</span></span><span class="free ${nx===DK[0]?'today':'mut'}">${hid?I.eyeOff:''}${nx?(nx===DK[0]?'Ledig i dag':dayName(nx).split(' ')[0]):''}</span></button>`}).join(''):`<p class="mut small" style="padding:10px 0;margin:0">Ingen endnu.</p>`;h+='</div>'});
  h+=`<div class="card rise" style="margin-top:18px;display:flex;gap:10px;align-items:flex-start"><span style="color:var(--ok);flex:none">${I.shield}</span><span class="small">Venner tilføjes kun via invitation, og begge familier skal godkende. Først derefter deles ledig tid og kontaktkort.</span></div>`;
  return h;
}
function famCardHTML(c){
  const ps=c.parents;
  return `<dl class="kv">${ps.map(p=>`<dt>Forælder</dt><dd>${esc(p[0])||'Ikke udfyldt'}</dd><dt>Telefon</dt><dd>${p[1]?`<a href="tel:${esc(p[1].replace(/\s/g,''))}">${esc(p[1])}</a>`:'<span style="opacity:.7">Ikke udfyldt</span>'}</dd>${p[2]?`<dt>E-mail</dt><dd>${esc(p[2])}</dd>`:''}`).join('')}<dt>Adresse</dt><dd>${esc(c.addr)||'<span style="opacity:.7">Ikke udfyldt</span>'}</dd>${c.note?`<dt>Note</dt><dd>${esc(c.note)}</dd>`:''}</dl>`;
}
function kortHTML(k,age){
  return `<dl class="kv"><dt>Alder</dt><dd>${age} år</dd><dt>Allergier</dt><dd>${esc(k.allergy)||'Ikke udfyldt'}</dd><dt>Dyr i hjemmet</dt><dd>${esc(k.pets)||'Ikke udfyldt'}</dd><dt>Må hentes af</dt><dd>${esc(k.pickup)||'Ikke udfyldt'}</dd>${k.phone?`<dt>Barnets tlf.</dt><dd>${esc(k.phone)}</dd>`:''}${k.note?`<dt>Godt at vide</dt><dd>${esc(k.note)}</dd>`:''}<dt>Transport</dt><dd>${age>=9?'Må gå eller cykle selv':'Afleveres og hentes af en voksen'}</dd></dl>`;
}
function familie(){
  const kid=K(),nf=new Set(S.friends.filter(f=>f.status==='ven').map(f=>f.id)).size,two=S.fam.parents.length>1;
  let h=`<h1 class="rise">Familie og indstillinger</h1><p class="sub rise">Barnekort, kontaktkort, ønskeliste og kalendere.</p>`;
  h+=`<h2 class="rise" style="--i:1">Barnekort for ${esc(kid.name)}</h2><div class="idcard blue rise" style="--i:1"><div class="row" style="gap:12px;margin-bottom:12px;position:relative;z-index:1;flex-wrap:nowrap">${av(kid,'l')}<div style="flex:1"><h3 style="font-size:24px">${esc(kid.name)}</h3><span style="opacity:.85;font-weight:600;font-size:14px">Deles kun med familier, I har en aftale med</span></div><button class="btn sm" data-act="editkort">${I.edit} Ret</button></div><div style="position:relative;z-index:1">${kortHTML(kid,kid.age)}</div></div><button class="btn ghost sm" style="margin-top:14px" data-act="addkid">${I.plus} Tilføj et barn</button>`;
  h+=`<h2 class="rise" style="--i:2">Vores kontaktkort</h2><div class="idcard rise" style="--i:2"><div class="row" style="justify-content:space-between;margin-bottom:10px;position:relative;z-index:1"><span style="font-weight:600;font-size:14px">${ic('shield','vertical-align:-3px')} ${nf?`Delt med ${nf} ${nf===1?'godkendt ven':'godkendte venner'}`:'Deles kun med godkendte venner'}</span><button class="btn sm" data-act="editfam">${I.edit} Ret</button></div><div style="position:relative;z-index:1">${famCardHTML(S.fam)}</div></div><button class="btn ghost sm" style="margin-top:14px" data-act="addparent">${I.plus} ${two?'Tilføj en voksen mere':'Tilføj den anden forælder'}</button>${S.adults.length?`<div class="list" style="margin-top:14px">${S.adults.map(a=>`<div class="cal"><span class="lg" style="background:var(--blue)">${esc(a.name[0].toUpperCase())}</span><span><b>${esc(a.name)}</b><br><span class="mut small">Voksen i familien</span></span><button class="btn soft sm" data-act="deladult" data-id="${a.id}">Fjern</button></div>`).join('')}</div>`:''}`;
  const wl=kid.wish.map(F).filter(Boolean),rest=myFriends().filter(f=>!kid.wish.includes(f.id));
  if(wl.length||rest.length)h+=`<h2 class="rise" style="--i:3">${ic('star','color:var(--sun-deep)')} ${esc(gen(kid.name))} ønskeliste</h2><div class="card rise" style="--i:3"><p class="mut small" style="margin:0 0 10px">Hvem vil ${esc(kid.name)} gerne lege med? Ønskerne vægter højt i forslagene og ses kun af jer.</p>${wl.length?`<div class="row" style="margin-bottom:12px">${wl.map(f=>`<button class="pp" style="border:0" data-act="wish" data-id="${f.id}" aria-label="Fjern ${esc(f.name)}">${av(f,'xs')}${esc(f.name)} ✕</button>`).join('')}</div>`:''}<div class="chips">${rest.map(f=>`<button class="chip sm" data-act="wish" data-id="${f.id}">${I.plus} ${esc(f.name)}</button>`).join('')}</div></div>`;
  h+=`<h2 class="rise" style="--i:4">${I.bell} Beskeder og påmindelser</h2><div class="card rise" style="--i:4">${pushRow()}<button class="sw" data-act="rem" data-r="day" aria-pressed="${S.remind.day}"><span><b>Dagen før kl. 19</b><br><span class="mut small">Hvem, hvor og hvornår</span></span><span class="k"></span></button><button class="sw" data-act="rem" data-r="min" aria-pressed="${S.remind.min}"><span><b>30 minutter før</b><br><span class="mut small">Så I når ud ad døren</span></span><span class="k"></span></button></div>`;
  h+=`<h2 class="rise" style="--i:5">Kalendere</h2><div class="list rise" style="--i:5">${S.calendars.map(c=>`<div class="cal"><span class="lg" style="background:var(--blue)">${esc(c.name[0].toUpperCase())}</span><span><b>${esc(c.name)}</b><br><span class="mut small">${CALFAIL.includes(c.name)?'Kunne ikke hentes lige nu':`Optaget tid for ${c.kid?esc(S.kids[c.kid]?.name):'alle børn'}`}</span></span><button class="btn soft sm" data-act="calx" data-id="${c.id}">Fjern</button></div>`).join('')}<div class="cal"><span class="lg" style="background:var(--mint-deep)">${I.plus}</span><span><b>Hent optaget tid</b><br><span class="mut small">Fra Google, Apple eller Outlook</span></span><button class="btn sm" data-act="caladd">Tilføj</button></div><div class="cal"><span class="lg" style="background:var(--loud)">${I.repeat}</span><span><b>Vis legene i jeres kalender</b><br><span class="mut small">Opdateres af sig selv</span></span><button class="btn sm" data-act="feed">Vis hvordan</button></div></div>`;
  const bal=myFriends().filter(f=>f.host.us+f.host.them>0).sort((a,b)=>(b.host.us-b.host.them)-(a.host.us-a.host.them));
  if(bal.length)h+=`<details class="card rise" style="--i:6;margin-top:24px"><summary>Værtsbalance <span class="mut small">Kun synlig for jer</span></summary><p class="mut small" style="margin:8px 0 4px">Hvem har været vært hvor mange gange. <span style="color:var(--loud)">●</span> jer <span style="color:var(--blue)">●</span> dem</p>${bal.map(f=>`<div class="bal">${av(f,'s')}<span><b class="small">${esc(f.name)}</b><span class="balbar"><i style="width:${f.host.us/(f.host.us+f.host.them)*100}%;background:var(--loud)"></i><i style="flex:1;background:var(--blue)"></i></span></span><span class="small mut" style="white-space:nowrap">${f.host.us} : ${f.host.them}</span></div>`).join('')}</details>`;
  h+=`<h2 class="rise" style="--i:7">${I.shield} Konto og privatliv</h2><div class="card rise" style="--i:7"><p class="small" style="margin:0 0 12px">Logget ind som <b>${esc(S.me.name)}</b>. <a href="/privatliv.html" target="_blank" rel="noopener">Sådan passer vi på jeres oplysninger</a></p><div class="row"><button class="btn soft sm" data-act="logout">Log ud</button><a class="btn soft sm" href="/api/export" download="legeaftale-data.json" style="text-decoration:none">Hent vores data</a><button class="btn soft sm" data-act="delacc">Slet konto</button></div></div>`;
  return h;
}
function pushRow(){
  const on=PUSH.on;
  if(PUSH.state==='ios')return `<p class="small" style="margin:0 0 6px"><b>Få besked på telefonen</b><br><span class="mut">Læg først appen på hjemmeskærmen: tryk på Del i Safari og vælg "Føj til hjemmeskærm". Åbn den derfra, og slå beskeder til her.</span></p>`;
  if(PUSH.state==='no')return `<p class="small mut" style="margin:0 0 6px">Denne browser kan ikke vise beskeder. I ser dem, når I åbner appen.</p>`;
  if(PUSH.state==='denied')return `<p class="small mut" style="margin:0 0 6px">Beskeder er blokeret for appen. Slå dem til i telefonens indstillinger.</p>`;
  return `<button class="sw" data-act="push" aria-pressed="${on}"><span><b>Beskeder på denne telefon</b><br><span class="mut small">Invitationer, svar og påmindelser</span></span><span class="k"></span></button>`;
}
/** De tre første skridt for en ny familie. Forsvinder, når barnet har fået sin første ven. */
function welcomeCard(){
  const kid=K(),free=Object.keys(S.mine[kid.id]).length,pend=S.friends.some(f=>f.kid===kid.id);
  const row=(n,done,t,s,btn)=>`<div class="todo"><i class="${done?'on':''}">${done?I.check:n}</i><span><b>${t}</b><br><span class="mut small">${s}</span></span>${btn}</div>`;
  return `<div class="card rise" style="margin-bottom:20px"><h2 style="margin:0 0 4px">Kom i gang</h2>${row(1,free,`Meld ${esc(kid.name)} ledig`,free?`${free} ${free===1?'dag':'dage'} meldt ledig`:'Hvilke dage passer en leg?',`<button class="btn sm ${free?'soft':''}" data-act="tab" data-t="ledig">${free?'Ret':'Vælg dage'}</button>`)}${row(2,pend,'Inviter de første venner',pend?'Venter på godkendelse':'Send et link på sms eller i klassens chat',`<button class="btn sm ${pend?'soft':''}" data-act="${pend?'tab':'addf'}" data-t="venner">${pend?'Se':'Inviter'}</button>`)}${row(3,PUSH.on,'Slå beskeder til','Så ser I, når nogen svarer',`<button class="btn sm soft" data-act="tab" data-t="familie">Åbn</button>`)}</div>`;
}
function renderCTA(){
  const el=$('cta');
  if(S.tab!=='hjem'||!S.picked.length){el.innerHTML='';return}
  const fs=S.picked.map(F).filter(Boolean);
  const had=!!el.firstChild;
  el.innerHTML=`<div class="cta"${had?' style="animation:none"':''}><div class="stack">${fs.slice(0,4).map(f=>av(f,'s')).join('')}</div><span class="small" style="font-weight:600;color:var(--bg)">${fs.length===1?esc(fs[0].name):fs.length+' venner · gruppeleg'}</span><button class="btn" data-act="book">Aftal leg</button></div>`;
}
let lastView='';
function render(keep){
  renderHead();
  document.querySelectorAll('nav a').forEach(a=>a.setAttribute('aria-current',a.dataset.t===S.tab?'page':'false'));
  const inv=S.plays.filter(p=>p.kid===S.kid&&((p.host!=='os'&&p.me==='afventer')||p.st==='forslag')).length+S.past.filter(p=>p.kid===S.kid&&p.rating==null).length;
  const na=document.querySelector('nav a[data-t=aftaler]');na.querySelector('.badge')?.remove();if(inv)na.insertAdjacentHTML('beforeend',`<span class="badge">${inv}</span>`);
  const rq=S.friends.filter(f=>f.kid===S.kid&&f.status==='anmodning').length;const nv=document.querySelector('nav a[data-t=venner]');nv.querySelector('.badge')?.remove();if(rq)nv.insertAdjacentHTML('beforeend',`<span class="badge">${rq}</span>`);
  const view=[S.tab,S.kid,S.tab==='hjem'?S.sel:'',S.tab==='hjem'?S.filter+S.age:''].join('|');
  const m=$('main'),y=m.scrollTop,same=view===lastView;m.classList.toggle('anim',!same&&!keep);lastView=view;
  m.innerHTML=({hjem:home,ledig,aftaler,venner,familie}[S.tab])();
  if(same||keep)m.scrollTop=y;
  renderCTA();
  const q=$('q');if(q)q.addEventListener('input',()=>{S.q=q.value;const pos=q.selectionStart;render(true);const n=$('q');n.focus();n.setSelectionRange(pos,pos)});
}
const TABS=['hjem','ledig','aftaler','venner','familie'];
function go(t){S.tab=t;S.picked=t==='hjem'?S.picked:[];if(location.hash!=='#'+t)history.replaceState(null,'','#'+t);$('main').scrollTop=0;render();save()}

function openSheet(html,mount){const old=$('sheet'),s=old.cloneNode(false);old.replaceWith(s);s.innerHTML='<div class="grab"></div>'+html;s.classList.add('on');$('scrim').classList.add('on');s.scrollTop=0;if(mount)mount(s)}
function closeSheet(){document.activeElement?.blur?.();$('sheet').classList.remove('on');$('scrim').classList.remove('on')}
const hours=(a,b,sel)=>{let o='';for(let h=a;h<=b;h+=.5)o+=`<option value="${h}"${h===sel?' selected':''}>${fmt(h)}</option>`;return o};
const swBtn=(id,t,s,on)=>`<button class="sw" id="${id}" aria-pressed="${!!on}"><span><b>${t}</b>${s?`<br><span class="mut small">${s}</span>`:''}</span><span class="k"></span></button>`;
const flip=b=>{const v=b.getAttribute('aria-pressed')!=='true';b.setAttribute('aria-pressed',v);return v};

function editDay(k){
  const kid=K(),evs=evFor(kid.id,k),w=S.mine[kid.id][k]||freeWin(kid.id,k)||(isWe(k)?[10,16]:[14,17]);
  const pre=isWe(k)?[['Formiddag',[9,12]],['Eftermiddag',[13,17]],['Hele dagen',[9,18]]]:[['Efter skole',[14,17]],['Lang eftermiddag',[13,18]],['Sen eftermiddag',[15.5,18]]];
  openSheet(`<div class="row" style="gap:12px">${av(kid,'l')}<div><h2 style="margin:0">${esc(kid.name)} ${dayLow(k).replace(/^på /,'')}</h2><span class="mut small">${dayName(k)}</span></div></div>${evs.length?`<div class="warn">${evs.map(e=>`<b>${esc(e.t)}</b> ${span([e.s,e.e])} (${esc(e.src)})`).join('<br>')}</div>`:''}<label class="l">Hurtigvalg</label><div class="row">${pre.map(p=>`<button class="chip" data-pre="${p[1]}">${p[0]} <span class="n">${span(p[1])}</span></button>`).join('')}</div><div class="two"><div><label class="l" for="ef">Fra</label><select id="ef">${hours(8,20,w[0])}</select></div><div><label class="l" for="et">Til</label><select id="et">${hours(8,20,w[1])}</select></div></div>${swBtn('rep','Gentag hver '+DAYL[parse(k).getDay()],'De næste to uger')}<div style="display:grid;gap:8px;margin-top:18px"><button class="btn wide" id="esave">${I.check} Meld ${esc(kid.name)} ledig</button>${S.mine[kid.id][k]?`<button class="btn soft wide" id="eclear">Ikke ledig alligevel</button>`:''}</div>`,s=>{
    s.querySelectorAll('[data-pre]').forEach(b=>b.onclick=()=>{const v=b.dataset.pre.split(',').map(Number);$('ef').value=v[0];$('et').value=v[1];s.querySelectorAll('[data-pre]').forEach(x=>x.setAttribute('aria-pressed',x===b))});
    $('rep').onclick=e=>flip(e.currentTarget);
    $('esave').onclick=()=>{let a=+$('ef').value,b=+$('et').value;if(b<=a){toast('Sluttid skal være efter starttid');return}
      const days=$('rep').getAttribute('aria-pressed')==='true'?DK.filter(x=>parse(x).getDay()===parse(k).getDay()&&x>=k):[k];
      act('avail.set',{kid:kid.id,days:Object.fromEntries(days.map(x=>[x,[a,b]]))},`${kid.name} er meldt ledig ${span([a,b])}${days.length>1?' ('+days.length+' dage)':''}`)};
    const c=$('eclear');if(c)c.onclick=()=>{act('avail.set',{kid:kid.id,days:{[k]:null}},`${kid.name} er ikke længere ledig`)};
  });
}
function book(){
  const k=S.sel,kid=K(),my=S.mine[kid.id][k],L0=lenFor(kid.age);
  let sel=[...S.picked];
  const cand=myFriends().filter(f=>f.avail[k]);
  const common=()=>sel.map(F).reduce((w,f)=>w&&ov(w,f.avail[k]),my||(sel.length?F(sel[0]).avail[k]:null));
  const deflt=()=>{const c=common()||my||[14,16];return [c[0],Math.min(c[1],c[0]+L0)]};
  const c0=deflt();
  const st={place:'os',other:'',oaddr:'',open:false,repeat:false,max:Math.max(4,sel.length+2),circles:[...new Set(sel.flatMap(id=>F(id).circles))]};
    const minAge=()=>Math.min(kid.age,...sel.map(id=>F(id).age));
  const whoOpts=cur=>{const o=[['hver','Hver familie selv'],['vært','Vi står for det']];sel.slice(0,5).forEach(id=>o.push([id,gen(F(id).name)+' forælder']));if(minAge()>=9)o.push(['selv','Børnene går eller cykler selv']);return o.map(x=>`<option value="${x[0]}"${x[0]===cur?' selected':''}>${esc(x[1])}</option>`).join('')};
  const recent=[...new Map([...S.plays,...S.past].filter(p=>!p.venue&&p.place).map(p=>[p.place,p.addr])).entries()].slice(0,5);
  openSheet(`<h2>Ny legeaftale</h2><p class="mut small" style="margin:-6px 0 0;font-weight:600">${dayName(k)} · ${esc(kid.name)}${my?' er ledig '+span(my):''}</p><div id="bstack" style="margin-top:14px"></div><label class="l">Hvem skal lege?</label><div class="row" id="bk"></div><div id="bw"></div><div class="two"><div><label class="l" for="bf">Fra</label><select id="bf">${hours(8,20,c0[0])}</select></div><div><label class="l" for="bt">Til</label><select id="bt">${hours(8,20,c0[1])}</select></div></div><div class="hint">Anbefalet længde for ${kid.age}-årige: ${String(L0).replace('.',',')} timer</div><label class="l">Hvor?</label><div class="row" id="bp"></div><div id="bpx"></div><label class="l">Aflevering og afhentning</label><div class="two"><select id="bdw" aria-label="Hvem afleverer">${whoOpts('hver')}</select><select id="bdt" aria-label="Afleveringstid">${hours(8,20,c0[0])}</select></div><div class="two" style="margin-top:8px"><select id="bpw" aria-label="Hvem henter">${whoOpts('hver')}</select><select id="bpt" aria-label="Afhentningstid">${hours(8,20,c0[1])}</select></div><div class="hint" id="bage"></div>${swBtn('brep','Gentag hver '+DAYL[parse(k).getDay()],'I får et forslag hver uge, som I bekræfter')}${swBtn('bo','Åben for flere','Andre ledige venner i kredsen kan melde sig til')}<div id="bob" style="display:none"><label class="l">Hvem må se den åbne leg?</label><div class="row" id="boc"></div><label class="l">Højst antal børn (inkl. ${esc(kid.name)})</label><div class="step"><button id="bm" aria-label="Færre">−</button><b id="bmx"></b><button id="bpl" aria-label="Flere">+</button></div></div><label class="l" for="bn">Besked til forældrene</label><textarea id="bn" maxlength="500"></textarea><button class="btn wide" id="bs" style="margin-top:18px;min-height:52px;font-size:17px">Send invitation</button>`,s=>{
    const drawPlace=()=>{
      const f=F(sel[0]);
      if(st.place==='dem'&&!f)st.place='os';
      $('bp').innerHTML=[['os','Hjemme hos os'],...(f?[['dem',`Hos ${esc(f.name)}`]]:[]),['andet','Et andet sted']].map(p=>`<button class="chip" data-p="${p[0]}" aria-pressed="${p[0]===st.place}">${p[1]}</button>`).join('');
      $('bpx').innerHTML=st.place==='andet'?`<input type="text" id="bpo" maxlength="100" placeholder="Fx legepladsen i parken" aria-label="Sted" style="margin-top:8px" value="${esc(st.other)}"><input type="text" id="bpa" maxlength="200" placeholder="Adresse (valgfrit)" aria-label="Adresse" autocomplete="off" style="margin-top:8px" value="${esc(st.oaddr)}">${recent.length?`<div class="row" style="margin-top:8px">${recent.map((x,i)=>`<button class="chip sm" data-rp="${i}">${esc(x[0])}</button>`).join('')}</div>`:''}`
        :st.place==='os'&&!S.fam.addr?'<div class="hint">I har ikke skrevet jeres adresse endnu. Det gør I under Familie.</div>':st.place==='dem'?`<div class="hint">Spørg gerne først, om ${esc(gen(f.name))} familie kan være vært.</div>`:'';
      const po=$('bpo'),pa=$('bpa');if(po){po.oninput=()=>{st.other=po.value};pa.oninput=()=>{st.oaddr=pa.value}}
    };
    const draw=()=>{
      $('bstack').innerHTML=sel.length?`<div class="row" style="gap:10px"><span class="stack" style="--ring:var(--card)">${[kid].concat(sel.map(F)).slice(0,6).map(f=>av(f)).join('')}</span><span class="small" style="font-weight:600">${sel.length+1} børn${sel.length>1?' · gruppeleg':''}</span></div>`:'';
      $('bk').innerHTML=cand.map(f=>`<button class="chip" data-f="${f.id}" aria-pressed="${sel.includes(f.id)}">${esc(f.name)} <span class="n">${f.age} år · ${span(f.avail[k])}</span></button>`).join('')||'<span class="mut small">Ingen ledige denne dag</span>';
      const cw=common();
      $('bw').innerHTML=sel.length&&!cw?`<div class="warn">Der er ikke en fælles time for alle. Vælg en tid, og lad forældrene svare.</div>`:sel.length>1?`<div class="hint">Fælles tid for alle: ${span(cw)}</div>`:'';
      $('boc').innerHTML=CK.map(c=>`<button class="chip" data-c="${c}" aria-pressed="${st.circles.includes(c)}"><span class="dot" style="background:${C[c].c}"></span>${C[c].s||C[c].n}</button>`).join('');
      $('bmx').textContent=st.max;
      const dw=$('bdw').value,pw=$('bpw').value;$('bdw').innerHTML=whoOpts(dw);$('bpw').innerHTML=whoOpts(pw);
      $('bage').textContent=minAge()>=9?'Alle er 9 år eller ældre, så de må gerne gå eller cykle selv.':'Børn under 9 år afleveres og hentes af en voksen. Se på barnekortet, hvem der må hente.';
      if(!$('bn').dataset.edited)$('bn').value=sel.length?`Hej! Har ${listN(sel.map(id=>F(id).name))} lyst til at lege med ${kid.name} ${dayLow(k)}?`:'';
      $('bs').textContent=sel.length?`Send invitation til ${sel.length===1?gen(F(sel[0]).name)+' forælder':sel.length+' familier'}`:'Vælg mindst én ven';
      $('bs').disabled=!sel.length;
      drawPlace();
    };
    const syncTimes=()=>{$('bdt').value=$('bf').value;$('bpt').value=$('bt').value};
    $('bf').onchange=syncTimes;$('bt').onchange=syncTimes;
    s.addEventListener('click',e=>{
      const b=e.target.closest('button');if(!b)return;
      if(b.dataset.f){const id=b.dataset.f;sel=sel.includes(id)?sel.filter(x=>x!==id):sel.concat(id);const d=deflt();$('bf').value=d[0];$('bt').value=d[1];syncTimes();st.max=Math.max(st.max,sel.length+1);draw()}
      else if(b.dataset.p){st.place=b.dataset.p;drawPlace()}
      else if(b.dataset.rp){[st.other,st.oaddr]=recent[+b.dataset.rp];drawPlace()}
      else if(b.dataset.c){const c=b.dataset.c;st.circles=st.circles.includes(c)?st.circles.filter(x=>x!==c):st.circles.concat(c);draw()}
      else if(b.id==='bo'){st.open=flip(b);$('bob').style.display=st.open?'':'none'}
      else if(b.id==='brep'){st.repeat=flip(b)}
      else if(b.id==='bm'){st.max=Math.max(sel.length+1,2,st.max-1);$('bmx').textContent=st.max}
      else if(b.id==='bpl'){st.max=Math.min(12,st.max+1);$('bmx').textContent=st.max}
      else if(b.id==='bs'){
        const a=+$('bf').value,z=+$('bt').value;if(z<=a){toast('Sluttid skal være efter starttid');return}
        if(st.place==='andet'&&!st.other.trim()){toast('Skriv, hvor I skal lege');$('bpo').focus();return}
        if(st.open&&!st.circles.length){toast('Vælg, hvem der må se den åbne leg');return}
        const to=listN(sel.map(id=>F(id).name));
        act('play.create',{kid:kid.id,d:k,s:a,e:z,guests:sel,venue:st.place==='os'?'os':st.place==='dem'?sel[0]:null,place:st.other,addr:st.oaddr,
          drop:{who:$('bdw').value,t:+$('bdt').value},pick:{who:$('bpw').value,t:+$('bpt').value},note:$('bn').value,open:st.open,max:st.max,circles:st.circles,repeat:st.repeat},
          `Invitation sendt til ${to}`,b).then(ok=>{if(ok){go('aftaler');confetti()}});
      }
    });
    $('bn').addEventListener('input',e=>e.target.dataset.edited=1);
    draw();
  });
}
function askAll(){
  const k=S.sel,kid=K(),my=S.mine[kid.id][k]||(isWe(k)?[10,16]:[14,17]);
  const st={circles:S.filter==='alle'?CK.slice():[S.filter],age:S.age};
  const who=()=>myFriends().filter(f=>f.avail[k]&&ov(my,f.avail[k])&&f.circles.some(c=>st.circles.includes(c))&&(st.age==='alle'||Math.abs(f.age-kid.age)<=+st.age));
  openSheet(`<h2>Er I frie ${dayLow(k)}?</h2><p class="mut small" style="margin:-6px 0 0;font-weight:600">Vi spørger alle ledige på én gang. Den første familie der siger ja, får legen, og de andre får automatisk besked.</p><label class="l">Hvilke kredse?</label><div class="row" id="ac"></div><label class="l">Alder</label><div class="row" id="aa"></div><div class="two"><div><label class="l" for="af">Fra</label><select id="af">${hours(8,20,my[0])}</select></div><div><label class="l" for="at">Til</label><select id="at">${hours(8,20,Math.min(my[1],my[0]+lenFor(kid.age)))}</select></div></div><div class="card" style="margin-top:16px;box-shadow:none;background:var(--surf)" id="aw"></div><button class="btn wide" id="as" style="margin-top:18px;min-height:52px;font-size:17px">${I.bolt} Spørg nu</button>`,s=>{
    const draw=()=>{
      $('ac').innerHTML=CK.map(c=>`<button class="chip" data-c="${c}" aria-pressed="${st.circles.includes(c)}"><span class="dot" style="background:${C[c].c}"></span>${C[c].s||C[c].n}</button>`).join('');
      $('aa').innerHTML=[['alle','Alle aldre'],['1','±1 år'],['0',`Kun ${kid.age} år`]].map(a=>`<button class="chip sm" data-a="${a[0]}" aria-pressed="${st.age===a[0]}">${a[1]}</button>`).join('');
      const w=who();$('aw').innerHTML=w.length?`<div class="row" style="gap:10px;flex-wrap:nowrap"><span class="stack" style="--ring:var(--surf)">${w.slice(0,6).map(f=>av(f,'s')).join('')}</span><span class="small"><b>Sendes til ${w.length} ${w.length===1?'familie':'familier'}</b><br>${listN(w.map(f=>esc(f.name)))}</span></div>`:`<span class="mut small">Ingen ledige matcher. Prøv flere kredse eller alle aldre.</span>`;
      $('as').disabled=!w.length;
    };
    s.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
      if(b.dataset.c){const c=b.dataset.c;st.circles=st.circles.includes(c)?st.circles.filter(x=>x!==c):st.circles.concat(c);draw()}
      else if(b.dataset.a){st.age=b.dataset.a;draw()}
      else if(b.id==='as'){const w=who(),a=+$('af').value,z=+$('at').value;if(z<=a){toast('Sluttid skal være efter starttid');return}
        act('play.create',{ask:true,kid:kid.id,d:k,s:a,e:z,venue:'os',guests:w.map(f=>f.id),drop:{who:'hver',t:a},pick:{who:'hver',t:z}},
          `Vi har spurgt ${w.length} ${w.length===1?'familie':'familier'}`,b).then(ok=>{if(ok)go('aftaler')});
      }});
    draw();
  });
}
function friendSheet(id){
  const f=F(id),kid=K(),hid=kid.hidden.includes(f.id),wish=kid.wish.includes(f.id);
  const nx=DK.filter(k=>f.avail[k]).slice(0,4);
  const tot=f.host.us+f.host.them,gap=f.age-kid.age;
  openSheet(`<div class="row" style="gap:14px;flex-wrap:nowrap">${av(f,'l',null,wish)}<div><h2 style="margin:0">${esc(f.name)}, ${f.age} år</h2><span class="mut small" style="font-weight:600">${f.tag?esc(f.tag)+' · ':''}${gap===0?'samme alder som '+esc(kid.name):gap>0?gap+' år ældre end '+esc(kid.name):(-gap)+' år yngre end '+esc(kid.name)}</span></div></div>
  <label class="l">Næste ledige dage</label><div>${nx.length?nx.map(k=>{const o=ov(S.mine[S.kid][k],f.avail[k]);return `<button class="dl" data-k="${k}"><span><b>${dayName(k)}</b><br><span class="mut small">${esc(f.name)} ${span(f.avail[k])}${o?' · fælles '+span(o):''}</span></span><span class="btn sm ${o?'':'soft'}">Aftal</span></button>`}).join(''):`<p class="mut small">${esc(f.name)} er ikke meldt ledig de næste to uger.</p>`}</div>
  <h2 style="font-size:20px;margin-top:22px">Kontaktkort</h2><div class="idcard blue"><div style="position:relative;z-index:1">${famCardHTML(f.card)}<div class="row" style="margin-top:12px"><button class="btn sm" id="fcopy">${I.copy} Kopiér</button>${f.card.addr?`<a class="btn sm" href="${mapLink(f.card.addr)}" target="_blank" rel="noopener">${I.pin} Kort</a>`:''}</div></div></div><p class="hint">${ic('shield','width:14px;height:14px;vertical-align:-2px')} Delt, fordi begge familier har godkendt venskabet.</p>
  <h2 style="font-size:20px;margin-top:22px">Barnekort</h2><div class="card" style="box-shadow:none;background:var(--surf)">${f.kort?kortHTML(f.kort,f.age):`<span class="small mut">Allergier og hvem der må hente vises her, når ${esc(kid.name)} og ${esc(f.name)} har en aftale.</span>`}</div>
  <label class="l">Kredse</label><div class="share" id="fc">${CK.map(c=>`<button class="chip" data-c="${c}" aria-pressed="${f.circles.includes(c)}"><span class="dot" style="background:${C[c].c}"></span>${C[c].n}</button>`).join('')}</div>
  ${swBtn('fwish',`På ${esc(gen(kid.name))} ønskeliste`,'Vægter højt i forslagene',wish)}${swBtn('fhide',`Skjul ${esc(gen(kid.name))} ledige tid for ${esc(f.name)}`,'De kan stadig invitere jer, men ser ikke hvornår I er ledige',hid)}
  ${tot?`<label class="l">Værtsbalance <span class="mut" style="font-weight:600">· kun synlig for jer</span></label><div class="balbar" style="height:10px"><i style="width:${f.host.us/tot*100}%;background:var(--loud)"></i><i style="flex:1;background:var(--blue)"></i></div><div class="hint">I har været vært ${f.host.us} ${f.host.us===1?'gang':'gange'}, ${esc(gen(f.name))} familie ${f.host.them} ${f.host.them===1?'gang':'gange'}.</div>`:''}
  <button class="btn soft wide" id="frm" style="margin-top:18px">Fjern fra vennekreds</button>`,s=>{
    const up=(x,msg)=>act('friend.update',{kid:kid.id,friend:f.id,...x},msg,null,true);
    let cs=f.circles;
    s.querySelectorAll('#fc .chip').forEach(b=>b.onclick=async()=>{const c=b.dataset.c,n=cs.includes(c)?cs.filter(x=>x!==c):cs.concat(c);if(!n.length){toast('En ven skal være i mindst én kreds');return}if(await up({circles:n})){cs=n;b.setAttribute('aria-pressed',n.includes(c))}});
    s.querySelectorAll('.dl').forEach(b=>b.onclick=()=>{S.sel=b.dataset.k;S.picked=[f.id];closeSheet();go('hjem');S.picked=[f.id];setTimeout(book,300)});
    const sw=(id,key,msg)=>{$(id).onclick=async e=>{const b=e.currentTarget,v=b.getAttribute('aria-pressed')!=='true';if(await up({[key]:v},msg&&msg(v)))b.setAttribute('aria-pressed',v)}};
    sw('fwish','wish');
    sw('fhide','hidden',v=>v?`${f.name} kan ikke længere se ${gen(kid.name)} ledige tid`:`${f.name} kan igen se ${gen(kid.name)} ledige tid`);
    $('fcopy').onclick=()=>copy(f.card.parents.map(p=>[p[0],p[1],p[2]].filter(Boolean).join(', ')).concat(f.card.addr||[]).join('\n'),'Kontaktkort kopieret');
    $('frm').onclick=()=>ask(`Fjern ${f.name}?`,`${f.name} og ${kid.name} er så ikke længere venner i appen, og I kan ikke se hinandens oplysninger. Kommende aftaler mellem dem forsvinder.`,'Fjern ven',b=>act('friend.remove',{kid:kid.id,friend:f.id},`${f.name} er fjernet`,b));
  });
}

// ---------- Venner, børn og familie ----------
const copy=(t,msg)=>navigator.clipboard?.writeText(t).then(()=>toast(msg),()=>toast('Kunne ikke kopiere'))??toast('Kunne ikke kopiere');
const circleChips=(id,on)=>`<div class="share" id="${id}">${CK.map(c=>`<button class="chip" data-c="${c}" aria-pressed="${on.includes(c)}"><span class="dot" style="background:${C[c].c}"></span>${C[c].n}</button>`).join('')}</div>`;
const chosen=id=>[...document.querySelectorAll(`#${id} [aria-pressed=true]`)].map(b=>b.dataset.c);
const wireChips=id=>document.querySelectorAll(`#${id} .chip`).forEach(b=>b.onclick=()=>flip(b));

/** Bekræft et skridt, der rammer andre eller ikke kan fortrydes. */
function ask(title,text,btn,fn){
  openSheet(`<h2>${esc(title)}</h2><p class="small">${esc(text)}</p><div style="display:grid;gap:8px;margin-top:18px"><button class="btn wide" id="qy">${esc(btn)}</button><button class="btn soft wide" id="qn">Fortryd</button></div>`,()=>{$('qn').onclick=closeSheet;$('qy').onclick=e=>fn(e.currentTarget)});
}
function shareLink(title,text,url,hint,extra=''){
  openSheet(`<h2>${esc(title)}</h2><p class="small">${hint}</p><div class="code" style="font-size:15px">${esc(url)}</div><div style="display:grid;gap:8px">${navigator.share?`<button class="btn wide" id="lshare">${I.users} Del linket</button>`:''}<button class="btn ${navigator.share?'soft':''} wide" id="lcopy">${I.copy} Kopiér link</button></div>${extra}`,()=>{
    if($('lshare'))$('lshare').onclick=()=>navigator.share({text,url}).catch(()=>{});
    $('lcopy').onclick=()=>copy(text+' '+url,'Linket er kopieret');
    if($('lrev'))$('lrev').onclick=e=>act('invite.revoke',{},'Alle jeres tidligere links er slået fra',e.currentTarget);
  });
}
function addFriend(){
  const kid=K();
  openSheet(`<h2>Inviter ${esc(gen(kid.name))} venner</h2><div class="card" style="box-shadow:none;background:var(--surf);display:flex;gap:10px"><span style="color:var(--ok);flex:none">${I.shield}</span><span class="small">Lav et link, og send det til én familie eller til hele klassen. Når en familie åbner det, skal du selv godkende dem, før I ser hinandens oplysninger.</span></div><label class="l">Hvor kender de hinanden fra?</label>${circleChips('ac',['skole'])}<label class="l" for="at2">Klasse, hold eller andet (valgfrit)</label><input type="text" id="at2" maxlength="60" placeholder="Fx 1.B, håndbold, nabo"><button class="btn wide" id="asave" style="margin-top:18px">Lav link</button>`,()=>{
    wireChips('ac');
    $('asave').onclick=async e=>{
      const c=chosen('ac');if(!c.length){toast('Vælg mindst én kreds');return}
      const r=await act('invite.create',{type:'ven',kid:kid.id,circles:c,tag:$('at2').value},null,e.currentTarget);
      if(r)shareLink('Linket er klar',`Skal ${kid.name} og dit barn lege? Vi bruger Legeaftale til at finde tid:`,`${location.origin}/#v=${r.code}`,'Linket virker i 30 dage. Det viser kun fornavne.',`<button class="lnk" id="lrev">Slå alle vores links fra</button>`);
    };
  });
}
async function addParent(b){
  const r=await act('invite.create',{type:'voksen'},null,b);
  if(r)shareLink('Tilføj en voksen til familien','Kom med i vores familie i Legeaftale:',`${location.origin}/#f=${r.code}`,'<b>Send kun linket til en voksen i jeres egen familie.</b> Den, der åbner det, kan se og ændre alt om jeres børn. Det virker én gang og i to dage.');
}
async function acceptInvite(code){
  let i;
  try{i=await get('invite/'+encodeURIComponent(code))}catch(e){LS.drop('invite');toast(e.message);return}
  if(i.type!=='ven'){LS.drop('invite');toast('I har allerede en konto. Log ud først, hvis du vil med i en anden familie.');return}
  const ks=KIDS();let kid=S.kid;
  openSheet(`<h2>${esc(i.by)} har inviteret jer</h2><p class="small" style="margin-top:-4px">Skal dit barn være ven med <b>${esc(i.kid)}</b>${i.tag?` fra ${esc(i.tag)}`:''}? ${esc(i.by)} skal godkende bagefter, og så kan I se hinandens ledige tid, telefonnummer og adresse.</p>${ks.length>1?`<label class="l">Hvilket barn?</label><div class="row" id="ik">${ks.map(k=>`<button class="chip" data-k="${k.id}" aria-pressed="${k.id===kid}">${esc(k.name)}</button>`).join('')}</div>`:''}<label class="l">Hvor kender de hinanden fra?</label>${circleChips('ic',i.circles)}<button class="btn ok wide" id="iy" style="margin-top:18px">${I.check} Ja, send til godkendelse</button><button class="btn soft wide" id="in" style="margin-top:8px">Nej tak</button>`,s=>{
    s.querySelectorAll('#ik .chip').forEach(b=>b.onclick=()=>{kid=b.dataset.k;s.querySelectorAll('#ik .chip').forEach(x=>x.setAttribute('aria-pressed',x===b))});
    wireChips('ic');
    $('in').onclick=()=>{LS.drop('invite');closeSheet()};
    $('iy').onclick=async e=>{const c=chosen('ic');if(!c.length){toast('Vælg mindst én kreds');return}
      if(await act('invite.accept',{code,kid,circles:c},`Sendt. Nu skal ${i.by} godkende.`,e.currentTarget)){LS.drop('invite');S.kid=kid;go('venner')}};
  });
}
const monthField=(id,v='')=>{
  const [y,m]=v.split('-').map(Number),Y=new Date().getFullYear();
  return `<div class="two"><select id="${id}m" aria-label="Fødselsmåned"><option value="">Måned</option>${MONL.map((n,i)=>`<option value="${pad(i+1)}"${i+1===m?' selected':''}>${n}</option>`).join('')}</select><select id="${id}y" aria-label="Fødselsår"><option value="">År</option>${[...Array(18)].map((_,i)=>`<option${Y-i===y?' selected':''}>${Y-i}</option>`).join('')}</select></div>`;
};
const monthVal=id=>$(id+'y').value&&$(id+'m').value?$(id+'y').value+'-'+$(id+'m').value:'';
function editKort(k){
  const n=!k;k=k||{name:'',birth:'',allergy:'',pets:K().pets,phone:'',pickup:K().pickup,note:''};
  openSheet(`<h2>${n?'Tilføj et barn':`Barnekort for ${esc(k.name)}`}</h2><label class="l" for="kn">Fornavn</label><input type="text" id="kn" maxlength="40" value="${esc(k.name)}"><label class="l">Født</label>${monthField('kb',k.birth)}<div class="hint">Alderen bruges til filtre, forslag, og om barnet må gå selv.</div><label class="l" for="kal">Allergier</label><input type="text" id="kal" maxlength="200" placeholder="Fx nødder, eller ingen" value="${esc(k.allergy)}"><div class="hint">Valgfrit. Allergier er helbredsoplysninger. Ved at udfylde feltet siger I ja til, at de familier, I har en aftale med, kan se dem.</div><label class="l" for="kp">Dyr i hjemmet</label><input type="text" id="kp" maxlength="200" placeholder="Fx kat, eller ingen" value="${esc(k.pets)}"><label class="l" for="kh">Må hentes af</label><input type="text" id="kh" maxlength="200" placeholder="Fx far og mormor" value="${esc(k.pickup)}"><label class="l" for="kt">Barnets telefon (valgfrit)</label><input type="tel" id="kt" maxlength="40" value="${esc(k.phone)}"><label class="l" for="kno">Godt at vide</label><textarea id="kno" maxlength="500">${esc(k.note)}</textarea><button class="btn wide" id="ksave" style="margin-top:18px">${I.check} Gem</button>${!n&&KIDS().length>1?`<button class="btn soft wide" id="kdel" style="margin-top:8px">Fjern ${esc(k.name)}</button>`:''}`,()=>{
    $('ksave').onclick=async e=>{
      if(!$('kn').value.trim()){toast('Skriv barnets navn');return}if(!monthVal('kb')){toast('Vælg måned og år');return}
      const old=Object.keys(S.kids);
      if(await act('kid.save',{id:k.id,name:$('kn').value,birth:monthVal('kb'),allergy:$('kal').value,pets:$('kp').value,phone:$('kt').value,pickup:$('kh').value,note:$('kno').value},n?'Barnet er tilføjet':'Barnekort gemt',e.currentTarget)&&n){S.kid=Object.keys(S.kids).find(x=>!old.includes(x))||S.kid;go('hjem')}};
    if($('kdel'))$('kdel').onclick=()=>ask(`Fjern ${k.name}?`,`Alt om ${k.name} slettes: venskaber, ledig tid og aftaler. Det kan ikke fortrydes.`,`Slet ${k.name}`,b=>act('kid.delete',{id:k.id},`${k.name} er fjernet`,b));
  });
}
function editFam(){
  const i=0,me=S.fam.parents.find(p=>p[0]===S.me.name)||S.fam.parents[i];
  openSheet(`<h2>Vores kontaktkort</h2><p class="mut small" style="margin:-6px 0 0">Vises for familier, I har godkendt som venner.</p><label class="l" for="fn">Dit navn</label><input type="text" id="fn" maxlength="60" autocomplete="name" value="${esc(S.me.name)}"><label class="l" for="ft">Din telefon</label><input type="tel" id="ft" maxlength="40" autocomplete="tel" value="${esc(me[1])}"><label class="l" for="fad">Familiens adresse</label><input type="text" id="fad" maxlength="200" autocomplete="street-address" placeholder="Vej 1, 1234 By" value="${esc(S.fam.addr)}"><label class="l" for="fno">Note til andre forældre</label><input type="text" id="fno" maxlength="300" placeholder="Fx ring hellere end sms" value="${esc(S.fam.note)}"><p class="hint">Den anden forælder retter selv sit navn og telefonnummer fra sin egen konto.</p><button class="btn wide" id="fsave" style="margin-top:18px">${I.check} Gem</button>`,()=>{
    $('fsave').onclick=e=>act('fam.save',{name:$('fn').value,phone:$('ft').value,addr:$('fad').value,note:$('fno').value},'Kontaktkort gemt',e.currentTarget);
  });
}

// ---------- Kalendere ----------
function addCalendar(){
  let kid=null;
  openSheet(`<h2>Hent optaget tid</h2><p class="small">Indsæt kalenderens hemmelige iCal-link. Så trækkes jeres aftaler fra, når I melder ledig. Kun I kan se dem, og de gemmes ikke hos os.</p><details class="card" style="box-shadow:none;background:var(--surf)"><summary>Hvor finder jeg linket?</summary><p class="small"><b>Google:</b> Åbn Google Kalender på en computer. Vælg Indstillinger, vælg kalenderen, og kopiér "Hemmelig adresse i iCal-format".</p><p class="small"><b>Apple:</b> I Kalender trykker du på i'et ud for kalenderen, slår Offentlig kalender til og kopierer linket.</p><p class="small"><b>Outlook:</b> Indstillinger, Delte kalendere, Udgiv en kalender. Kopiér ICS-linket.</p></details><label class="l" for="cu">Link</label><input type="url" id="cu" placeholder="https://…" autocomplete="off"><label class="l" for="cn">Navn</label><input type="text" id="cn" maxlength="40" placeholder="Fx familiekalender"><label class="l">Gælder for</label><div class="row" id="ck">${[['','Alle børn'],...KIDS().map(k=>[k.id,k.name])].map(k=>`<button class="chip" data-k="${k[0]}" aria-pressed="${!k[0]}">${esc(k[1])}</button>`).join('')}</div><button class="btn wide" id="cs" style="margin-top:18px">Tilføj kalender</button>`,s=>{
    s.querySelectorAll('#ck .chip').forEach(b=>b.onclick=()=>{kid=b.dataset.k||null;s.querySelectorAll('#ck .chip').forEach(x=>x.setAttribute('aria-pressed',x===b))});
    $('cs').onclick=async e=>{if(!$('cu').value.trim()){toast('Indsæt linket først');return}
      if(await act('cal.add',{url:$('cu').value,name:$('cn').value,kid},'Kalenderen er tilføjet',e.currentTarget))await calendars()};
  });
}
function showFeed(){
  const url=location.host+S.feed;
  openSheet(`<h2>Vis legene i jeres kalender</h2><p class="small">Når I abonnerer, dukker aftalte lege selv op i kalenderen. Linket er hemmeligt, så del det kun i familien.</p><div class="code" style="font-size:14px">https://${esc(url)}</div><div style="display:grid;gap:8px"><a class="btn wide" style="text-decoration:none" href="webcal://${esc(url)}">Åbn i Apple Kalender</a><a class="btn soft wide" style="text-decoration:none" href="https://calendar.google.com/calendar/r?cid=${encodeURIComponent('webcal://'+url)}" target="_blank" rel="noopener">Åbn i Google Kalender</a><button class="btn soft wide" id="fc2">${I.copy} Kopiér link</button><button class="btn ghost wide" id="fc3">${I.repeat} Skift link</button></div>`,()=>{$('fc2').onclick=()=>copy('https://'+url,'Linket er kopieret');
    $('fc3').onclick=()=>ask('Skift kalenderlinket?','Det gamle link holder op med at virke med det samme. Alle, der stadig skal se legene, skal tilføje det nye.','Skift link',async b=>{if(await act('feed.rotate',{},'Kalenderlinket er skiftet',b))showFeed()})});
}
async function calendars(){
  const r=await loadCalendars(S.calendars,Object.keys(S.kids),DK[0],N);
  EVENTS=r.events;CALFAIL=r.failed;if(!GATE)render(true);
}

// ---------- Push ----------
const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
async function pushState(){
  if(!('serviceWorker'in navigator&&'PushManager'in window&&'Notification'in window)){PUSH.state=ios?'ios':'no';return}
  if(Notification.permission==='denied'){PUSH.state='denied';PUSH.on=false;return}
  PUSH.state='ok';
  const sub=await (await navigator.serviceWorker.ready).pushManager.getSubscription();
  PUSH.on=!!sub&&Notification.permission==='granted';
  // Knyt telefonen til den, der er logget ind nu.
  if(PUSH.on)await post('push.on',{endpoint:sub.endpoint}).catch(()=>{});
}
async function togglePush(){
  try{
    const reg=await navigator.serviceWorker.ready,old=await reg.pushManager.getSubscription();
    if(PUSH.on&&old){await post('push.off',{endpoint:old.endpoint});await old.unsubscribe();PUSH.on=false}
    else{
      if(await Notification.requestPermission()!=='granted'){await pushState();render(true);return}
      const {key}=await get('push-key'),raw=Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
      const sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:raw});
      await post('push.on',{endpoint:sub.endpoint});PUSH.on=true;
    }
    render(true);toast(PUSH.on?'Beskeder er slået til':'Beskeder er slået fra');
  }catch(e){toast(e.status?e.message:'Beskeder kunne ikke slås til på denne telefon')}
}

// ---------- Forbindelse til serveren ----------
/** Tager imod ny tilstand fra serveren og beholder det, brugeren er i gang med at se på. */
function apply(st){
  const day=DK[0];
  Object.assign(S,st);
  T0=parse(st.today);DK=[...Array(N)].map((_,i)=>kAt(i));
  if(!S.kids[S.kid])S.kid=Object.keys(S.kids)[0];
  if(!DK.includes(S.sel))S.sel=DK[0];
  S.picked=S.picked.filter(id=>myFriends().some(f=>f.id===id&&f.avail[S.sel]));
  const top=st.notes.at(-1)?.id||0,seen=+LS.get('seen')||0,n=st.notes.filter(x=>x.id>seen).at(-1);
  if(n&&seen&&!GATE)notify(n.title,n.body);
  if(top!==seen)LS.set('seen',top||1);
  if(day&&day!==DK[0])calendars();
}
/** Udfører en handling på serveren. Returnerer svaret, eller null hvis den fejlede.
    Handlinger sendes én ad gangen; et dobbelttryk tæller kun én gang. */
let last=Promise.resolve(),lastKey=null,waiting=0;
function act(name,body,msg,btn,keep){
  const key=name+JSON.stringify(body);
  if(key===lastKey)return Promise.resolve(null);
  lastKey=key;waiting++;act.busy=true;btn?.setAttribute('aria-busy','true');
  const sheet=$('sheet');
  const run=async()=>{
    try{
      const r=await post(name,body);
      apply(r.state);if(!keep&&$('sheet')===sheet)closeSheet();render(true);if(msg)toast(msg);
      return r;
    }catch(e){
      if(e.status===401)gate('login');
      toast(e.message);
      if([404,409,410].includes(e.status))setTimeout(refresh);
      return null;
    }finally{act.busy=--waiting>0;if(!waiting)lastKey=null;btn?.removeAttribute('aria-busy')}
  };
  return last=last.then(run);
}
async function refresh(){
  if(GATE||act.busy)return;
  try{
    const st=await get('state');if(GATE||act.busy)return;
    apply(st);
    if(document.activeElement?.id!=='q')render(true);
  }catch(e){if(e.status===401)gate('login')}
}

// ---------- Login ----------
const field=(id,l,type,ac,ph='')=>`<label class="l" for="${id}">${l}</label><input type="${type}" id="${id}" autocomplete="${ac}" placeholder="${ph}"${type==='email'?' autocapitalize="none" spellcheck="false"':''}>`;
const pwOk=p=>p.length>=8?'':'Adgangskoden skal være på mindst 8 tegn';
function gate(view,info){
  GATE=view;closeSheet();$('app').classList.add('gate');EVENTS=[];
  const m=$('main'),err='<p class="err" id="ge" role="alert"></p>';
  const V={
    start:()=>`<h1>Find tid til at lege</h1><p>Meld, hvornår dit barn er ledigt, og se med det samme, hvilke venner der kan lege samtidig.</p><div class="card"><div class="todo"><i>1</i><span>Du ser kun familier, I begge har godkendt</span><span></span></div><div class="todo"><i>2</i><span>Inviter til leg med ét tryk, også flere børn ad gangen</span><span></span></div><div class="todo"><i>3</i><span>Få besked, når nogen svarer, og før legen går i gang</span><span></span></div></div><button class="btn wide" data-g="signup" style="margin-top:20px;min-height:52px">Opret familie</button><button class="btn soft wide" data-g="login" style="margin-top:10px">Log ind</button>`,
    invited:()=>`<h1>${esc(info.by)} har inviteret jer</h1><p>${info.type==='voksen'?`Du er inviteret med i ${esc(gen(info.by))} familie. Så kan I begge se og svare på legeaftaler.`:`${esc(info.by)} vil gerne finde legetid til <b>${esc(info.kid)}</b> og dit barn${info.tag?` (${esc(info.tag)})`:''}. Opret jeres familie, så ser I, hvornår begge er ledige.`}</p><button class="btn wide" data-g="signup" style="margin-top:12px;min-height:52px">${info.type==='voksen'?'Opret min konto':'Opret familie'}</button>${info.type==='voksen'?'':'<button class="btn soft wide" data-g="login" style="margin-top:10px">Vi har allerede en konto</button>'}`,
    signup:()=>`<h1>${info?.type==='voksen'?'Opret din konto':'Opret familie'}</h1><form id="gf" novalidate>${field('gn','Dit navn','text','name','Fornavn er nok')}${info?.type==='voksen'?'':`<label class="l" for="gk">Barnets fornavn</label><input type="text" id="gk" maxlength="40" autocomplete="off"><label class="l">Barnet er født</label>${monthField('gb')}<div class="hint">I kan tilføje flere børn bagefter.</div>`}${field('gm','E-mail','email','email')}${field('gp','Vælg adgangskode','password','new-password','Mindst 8 tegn')}<label class="agree"><input type="checkbox" id="gc"><span>Jeg har forældremyndighed eller er værge, og jeg siger ja til, at oplysningerne gemmes og deles med familier, vi selv godkender. <a href="/privatliv.html" target="_blank" rel="noopener">Læs mere</a></span></label>${err}<button class="btn wide" style="min-height:52px">Opret</button></form><button class="lnk" data-g="login">Jeg har en konto</button>`,
    login:()=>`<h1>Log ind</h1><form id="gf" novalidate>${field('gm','E-mail','email','username')}${field('gp','Adgangskode','password','current-password')}${err}<button class="btn wide" style="min-height:52px">Log ind</button></form><div class="row" style="justify-content:space-between"><button class="lnk" data-g="reset">Glemt adgangskode?</button><button class="lnk" data-g="signup">Opret familie</button></div>`,
    reset:()=>`<h1>Ny adgangskode</h1><p class="small">Brug den gendannelseskode, du fik, da du oprettede kontoen.</p><form id="gf" novalidate>${field('gm','E-mail','email','username')}${field('gr','Gendannelseskode','text','off','XXXX-XXXX-XXXX-XXXX')}${field('gp','Ny adgangskode','password','new-password','Mindst 8 tegn')}${err}<button class="btn wide" style="min-height:52px">Gem ny adgangskode</button></form><button class="lnk" data-g="login">Tilbage</button>`,
    code:()=>`<h1>Gem din kode</h1><p>Hvis du glemmer adgangskoden, er denne kode den eneste vej ind igen. Gem den et sikkert sted, for den vises kun nu.</p><div class="code">${esc(info.code)}</div><button class="btn soft wide" id="gcopy">${I.copy} Kopiér koden</button><button class="btn wide" id="gdone" style="margin-top:10px;min-height:52px">Jeg har gemt den</button>`,
    offline:()=>`<h1>Ingen forbindelse</h1><p>Appen kan ikke få fat i serveren lige nu.</p><button class="btn wide" id="gretry">Prøv igen</button>`,
  };
  m.innerHTML=V[view]();m.scrollTop=0;
  m.querySelectorAll('[data-g]').forEach(b=>b.onclick=()=>gate(b.dataset.g,info?.type?info:undefined));
  if($('gcopy'))$('gcopy').onclick=()=>copy(info.code,'Koden er kopieret');
  if($('gdone'))$('gdone').onclick=()=>enter(info.state);
  if($('gretry'))$('gretry').onclick=boot;
  const f=$('gf');if(!f)return;
  f.onsubmit=async e=>{
    e.preventDefault();
    const btn=f.querySelector('button.btn'),email=$('gm').value.trim(),pw=$('gp').value,v=id=>$(id)?.value.trim();
    const joining=info?.type==='voksen';
    const bad=!/^\S+@\S+\.\S+$/.test(email)?'Skriv en gyldig e-mail':view!=='login'&&pwOk(pw)?pwOk(pw):!pw?'Skriv din adgangskode':
      view==='signup'?(!v('gn')?'Skriv dit navn':!joining&&!v('gk')?'Skriv barnets fornavn':!joining&&!monthVal('gb')?'Vælg, hvornår barnet er født':!$('gc').checked?'Sæt kryds i feltet for at fortsætte':''):'';
    $('ge').textContent=bad;if(bad)return;
    btn.setAttribute('aria-busy','true');
    try{
      const key=await passKey(email,pw);
      const r=await post(view,view==='signup'?{name:v('gn'),email,key,consent:true,...(joining?{join:LS.get('join')}:{kid:{name:v('gk'),birth:monthVal('gb')}})}:view==='reset'?{email,key,code:v('gr')}:{email,key});
      LS.drop('join');LS.drop('seen');
      if(r.recovery)gate('code',{code:r.recovery,state:r.state});else enter(r.state);
    }catch(x){if($('ge'))$('ge').textContent=x.message;btn.removeAttribute('aria-busy')}
  };
}
function enter(state){
  GATE='';$('app').classList.remove('gate');lastView='';
  apply(state);render();
  calendars();pushState().then(()=>{if(!GATE)render(true)}).catch(()=>{});
  const code=LS.get('invite');if(code)acceptInvite(code);
}

// ---------- Klik og opstart ----------
const playOf=id=>S.plays.find(x=>x.id===id);
const clicks={
  kid:b=>{S.kid=b.dataset.id;S.picked=[];S.filter='alle';render();save()},
  day:b=>{S.sel=b.dataset.k;S.picked=[];render();save();document.querySelector(`.day[data-k="${S.sel}"]`)?.scrollIntoView({inline:'nearest',block:'nearest'})},
  filter:b=>{S.filter=b.dataset.c;render();save()},
  agef:b=>{S.age=b.dataset.a;render();save()},
  pickf:b=>{const id=b.dataset.id;S.picked=S.picked.includes(id)?S.picked.filter(x=>x!==id):S.picked.concat(id);b.setAttribute('aria-pressed',S.picked.includes(id));renderCTA()},
  book:()=>book(),
  askall:()=>askAll(),
  sugbook:b=>{S.sel=b.dataset.k;S.picked=[b.dataset.id];render(true);save();book()},
  quick:b=>act('avail.set',{kid:S.kid,days:{[b.dataset.k]:b.dataset.w.split(',').map(Number)}},`${K().name} er meldt ledig`,b),
  editday:b=>editDay(b.dataset.k),
  nextfree:()=>{const k=DK.find(x=>x>S.sel&&myFriends().some(f=>f.avail[x]&&ageOk(f)&&(!S.mine[S.kid][x]||ov(S.mine[S.kid][x],f.avail[x]))&&(S.filter==='alle'||f.circles.includes(S.filter))));if(k){S.sel=k;S.picked=[];render();save()}else toast('Ingen ledige venner de næste dage')},
  ans:async b=>{const v=b.dataset.v;if(await act('play.answer',{id:b.dataset.id,v},v==='ja'?`${K().name} er meldt til`:'Vi har sagt, at I ikke kan',b)&&v==='ja')confetti()},
  cancel:b=>{const p=playOf(b.dataset.id);if(!p)return;const go=x=>act('play.cancel',{id:p.id},p.st==='forslag'?'Sprunget over denne uge':p.st==='spørger'?'Forespørgslen er trukket tilbage':'Aftalen er aflyst, og de andre har fået besked',x);
    p.st==='forslag'?go(b):ask(p.st==='spørger'?'Træk forespørgslen tilbage?':'Aflys legen?','De andre familier får besked med det samme.',p.st==='spørger'?'Træk tilbage':'Aflys legen',go)},
  stopser:b=>act('series.stop',{id:b.dataset.id},'Den faste leg er stoppet. Legen her står stadig.',b),
  confser:b=>act('play.confirm',{id:b.dataset.id},'Invitationen er sendt',b),
  mkopen:b=>act('play.open',{id:b.dataset.id},'Legen er nu åben for flere',b),
  weekfill:b=>fill(DK.slice(0,7),b),
  autofill:b=>fill(DK,b),
  share:b=>{const sh=K().share,c=b.dataset.c;act('kid.share',{id:S.kid,circles:CK.filter(x=>x===c?!sh[x]:sh[x])},null,b)},
  unhide:b=>act('friend.update',{kid:S.kid,friend:b.dataset.id,hidden:false},null,b),
  friend:b=>friendSheet(b.dataset.id),
  addf:()=>addFriend(),
  approve:async b=>{const f=F(b.dataset.id);if(await act('friend.approve',{kid:S.kid,friend:f.id},`${f.name} og ${K().name} er nu venner`,b))confetti()},
  reject:b=>act('friend.remove',{kid:S.kid,friend:b.dataset.id},'Anmodningen er fjernet',b),
  rate:b=>act('play.rate',{id:b.dataset.id,v:+b.dataset.v},b.dataset.v>0?'Tak! Vi foreslår dem oftere':'Tak for svaret. Vi foreslår dem sjældnere',b),
  wish:b=>act('friend.update',{kid:S.kid,friend:b.dataset.id,wish:!K().wish.includes(b.dataset.id)},null,b),
  editkort:()=>editKort(K()),
  addkid:()=>editKort(),
  editfam:()=>editFam(),
  addparent:b=>addParent(b),
  caladd:()=>addCalendar(),
  calx:async b=>{if(await act('cal.remove',{id:b.dataset.id},'Kalenderen er fjernet',b))calendars()},
  feed:()=>showFeed(),
  deladult:b=>{const a=S.adults.find(x=>x.id===b.dataset.id);if(a)ask(`Fjern ${a.name} fra familien?`,'Kontoen slettes og logges ud på alle telefoner. Kalenderlinket skiftes, så I andre skal tilføje det nye. Det kan ikke fortrydes.','Fjern',x=>act('adult.remove',{id:a.id},`${a.name} er fjernet. Husk at tilføje det nye kalenderlink.`,x))},
  push:()=>togglePush(),
  rem:b=>act('remind.set',{...S.remind,[b.dataset.r]:!S.remind[b.dataset.r]},null,b),
  tab:b=>go(b.dataset.t),
  logout:async()=>{
    try{const sub=await (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription();if(sub)await post('push.off',{endpoint:sub.endpoint});await post('logout')}catch(e){toast(e.message);return}
    LS.drop('seen');location.replace('/');
  },
  delacc:()=>{const alone=S.fam.parents.length<2;ask('Slet din konto?',alone?'Alt om jeres familie slettes med det samme: børn, venskaber, ledig tid og aftaler. Det kan ikke fortrydes.':'Din konto slettes. Resten af familien beholder børnene og aftalerne.','Slet konto',async b=>{b.setAttribute('aria-busy','true');try{await post('account.delete');LS.drop('seen');location.replace('/')}catch(e){toast(e.message);b.removeAttribute('aria-busy')}})},
};
function fill(days,b){
  const out={};days.forEach(k=>{if(!isWe(k)&&!S.mine[S.kid][k]){const w=freeWin(S.kid,k);if(w)out[k]=w}});
  const n=Object.keys(out).length;
  if(n)act('avail.set',{kid:S.kid,days:out},`${n} ${n===1?'hverdag':'hverdage'} tilføjet`,b);else toast('Alle hverdage er allerede udfyldt');
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(b&&Object.hasOwn(clicks,b.dataset.act))clicks[b.dataset.act](b)});
$('notif').addEventListener('click',()=>$('notif').classList.remove('on'));
$('scrim').addEventListener('click',closeSheet);
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeSheet()});

/** Links til invitationer ligger efter #, så koden aldrig havner i serverens log. */
function readHash(){
  const m=location.hash.match(/^#([vf])=([0-9a-f]+)$/);
  if(m){LS.set(m[1]==='v'?'invite':'join',m[2]);history.replaceState(null,'','/');return true}
  const t=location.hash.slice(1);
  if(TABS.includes(t)){if(GATE)S.tab=t;else if(t!==S.tab){closeSheet();go(t)}}
}
window.addEventListener('hashchange',()=>{if(readHash())boot()});
async function boot(){
  try{enter(await get('state'));return}catch(e){if(e.status!==401){gate('offline');return}}
  const code=LS.get('join')||LS.get('invite');
  if(!code){gate('start');return}
  try{gate('invited',await get('invite/'+code))}catch(e){LS.drop('join');LS.drop('invite');gate('start');toast(e.message)}
}
readHash();
if('serviceWorker'in navigator){
  navigator.serviceWorker.register('/sw.js').catch(()=>{});
  navigator.serviceWorker.addEventListener('message',e=>{if(e.data?.tab&&!GATE){closeSheet();go(e.data.tab)}refresh()});
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
setInterval(()=>{if(!document.hidden)refresh()},45000);
boot();
