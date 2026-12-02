/* NBC School Hub app: shared by /house-points (HUB_APP='hp') and /attendance (HUB_APP='att'). */
{
const APP=window.HUB_APP==='att'?'att':'hp';

const H=[{k:'emerald',n:'Emerald',c:'#0f9d6b',l:'#9cefcd'},{k:'sapphire',n:'Sapphire',c:'#1f4fd1',l:'#a9c0ff'},{k:'ruby',n:'Ruby',c:'#cf2140',l:'#ffa3b3'},{k:'diamond',n:'Diamond',c:'#64748b',l:'#eef3f9'}];
const REASONS=['Kindness','Effort','Great work','Teamwork','Good manners','Homework','Helping others'];
const TK='nbc-hp-token',DAY=864e5;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const hc=k=>(H.find(h=>h.k===k)||H[0]).c,hn=k=>(H.find(h=>h.k===k)||{n:k}).n;
const fmt=t=>new Date(t).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
const ord=n=>n+(['','st','nd','rd'][n]||'th');

let tok=null,me=null;
try{tok=localStorage.getItem(TK);me=JSON.parse(localStorage.getItem(TK+'-me')||'null')}catch(e){}
if(!tok)me=null;
const REG={cls:'',year:0,date:'',session:'',marks:{}};
try{REG.cls=localStorage.getItem('nbc-att-cls')||''}catch(e){}
const yOf=c=>{const m=String(c).match(/(\d+)/);return m?+m[1]:0};
const ATR={preset:'term',from:'',to:'',cls:'',below:'',q:'',open:'',hist:null};
let attDate='',meChecked=false;
const ATT_ST={P:'Present',A:'Absent',L:'Late'};
const ymd=d=>{const x=new Date(d);return`${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`};
const dLabel=d=>new Date(d+'T12:00:00').toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'});
const isOff=()=>!!(me&&(me.admin||me.office)),officeOnly=()=>!!(me&&me.office&&!me.admin);
const pctCol=v=>v>=.95?'#0f9d6b':v>=.9?'#d97706':'var(--ru)';
const RP={period:'term',cls:'',h:'',q:'',sort:'pts'};
const IMP={file:'',data:null,warn:[],random:true,result:null,busy:false};
const ui={sel:[],cls:null,amt:1,reason:'',period:'term',pin:'',who:'',logCls:'',confirm:'',pinFor:'',busy:false,loginErr:''};
try{ui.cls=localStorage.getItem('nbc-hp-cls')}catch(e){}
const D={pub:null,board:null,mine:[],admin:null,log:[],students:[],clsStudents:[]};
let stCls='';try{stCls=localStorage.getItem('nbc-hp-stcls')||''}catch(e){}
const coll=new Intl.Collator('en',{numeric:true,sensitivity:'base'});
function byYear(list){const g=new Map();[...list].sort(coll.compare).forEach(c=>{const m=c.match(/^(.*?\d+)/);const k=m?m[1].trim():c;if(!g.has(k))g.set(k,[]);g.get(k).push(c)});return[...g]}
const yrLabel=k=>/^\d+$/.test(k)?'Y'+k:k.replace(/^Year\s*/i,'Y');
let state='loading',errMsg='',lastIds=[],toastTimer=null,boardTimer=null;

if(APP==='hp')document.getElementById('logo').innerHTML=H.map(h=>`<svg style="color:${h.c}"><use href="#gem"/></svg>`).join('');

function setAuth(t,m){tok=t;me=m;try{if(t){localStorage.setItem(TK,t);localStorage.setItem(TK+'-me',JSON.stringify(m))}else{localStorage.removeItem(TK);localStorage.removeItem(TK+'-me')}}catch(e){}}
async function api(path,opt={}){
  const headers={'content-type':'application/json'};if(tok)headers.authorization='Bearer '+tok;
  const r=await fetch('/api/hp/'+path,{method:opt.method||'GET',headers,body:opt.body?JSON.stringify(opt.body):undefined});
  let d={};try{d=await r.json()}catch(e){}
  if(!r.ok){const e=new Error(d.error||('Server error '+r.status));e.status=r.status;if(r.status===401&&tok&&path!=='login'){setAuth(null,null);e.relog=true}throw e}
  return d;
}
const ROUTES=APP==='att'?['register','attendance','attreport','students','admin']:['give','board','reports','students','admin'];
const NEED={admin:'a',students:'a',reports:'a',attendance:'o',attreport:'o'};
const allowed=r=>!me||!NEED[r]||(NEED[r]==='a'?!!me.admin:isOff());
const route=()=>{const r=location.hash.slice(1);
  if(APP==='att')return ROUTES.includes(r)&&allowed(r)?r:(isOff()?'attendance':'register');
  if(officeOnly()&&r!=='board')return'noaccess';
  return ROUTES.includes(r)&&allowed(r)?r:'give'};
function weekStart(){const d=new Date();d.setHours(0,0,0,0);return d.getTime()-((d.getDay()+6)%7)*DAY}
async function loadCls(){ui.sel=[];D.clsStudents=ui.cls&&D.pub&&D.pub.classes.includes(ui.cls)?(await api('students?cls='+encodeURIComponent(ui.cls))).students:[]}
async function loadBoard(){D.board=await api('board?since='+(ui.period==='week'?weekStart():ui.period==='term'?'term':0))}

async function load(){
  let r=route();clearInterval(boardTimer);
  try{
    if(me&&!meChecked){meChecked=true;try{const d=await api('me');setAuth(tok,d.me);r=route()}catch(e){if(e.relog)return load()}}
    if(r==='noaccess'){}
    else if(r==='board'){await loadBoard();boardTimer=setInterval(()=>{if(route()==='board'&&!document.hidden)loadBoard().then(render).catch(()=>{})},20000)}
    else if(!me){D.pub=await api('public');if(APP==='att'&&r!=='register'){location.hash='register'}if(!D.pub.teachers.some(t=>t.id===ui.who))ui.who=(D.pub.teachers[0]||{}).id||''}
    else if(r==='register'&&me){const[p,a]=await Promise.all([api('public'),api(`att/register?cls=${encodeURIComponent(REG.cls)}&date=${REG.date}&session=${REG.session}`)]);D.pub=p;D.att=a;REG.date=a.date;REG.session=a.session;REG.marks={...a.marks};if(REG.cls&&!p.classes.includes(REG.cls))REG.cls=''}
    else if(r==='attendance'&&isOff()){D.attBoard=await api('att/board?date='+attDate);attDate=D.attBoard.date;boardTimer=setInterval(()=>{if(route()==='attendance'&&!document.hidden)api('att/board?date='+attDate).then(d=>{D.attBoard=d;render()}).catch(()=>{})},30000)}
    else if(r==='attreport'&&isOff()){attRange();D.attRep=await api(`att/report?from=${ATR.from}&to=${ATR.to}`);ATR.from=D.attRep.from;ATR.to=D.attRep.to}
    else if(r==='reports'&&me.admin){D.report=await api('report?since='+(RP.period==='week'?weekStart():RP.period==='term'?'term':0))}
    else if(r==='students'&&me.admin){const[a,st]=await Promise.all([api('admin'),api('students')]);D.admin=a;D.students=st.students;if(!a.classes.includes(stCls))stCls=a.classes[0]||''}
    else if(r==='admin'&&me.admin){const[a,l]=await Promise.all([api('admin'),api('log?cls='+encodeURIComponent(ui.logCls))]);D.admin=a;D.log=l.entries}
    else{const[p,m]=await Promise.all([api('public'),api('mine')]);D.pub=p;D.mine=m.entries;await loadCls()}
    state='ok';
  }catch(e){if(e.relog)return load();state='error';errMsg=e.message}
  render();
}

function vNoAccess(){return`<div class="card login"><h2>Attendance only</h2><p>Your account is set up for attendance, not house points.</p><a class="btn pri" href="/attendance">Go to attendance</a></div>`}
function vSetup(){
  return `<div class="card login" style="max-width:640px"><h2>Almost ready</h2><p>The house points page is here, but its database isn't connected yet. In Cloudflare:</p>
  <ol><li>Go to <b>Storage &amp; Databases → D1</b> and create a database called <b>house-points</b>.</li>
  <li>Open this Pages project → <b>Settings → Bindings → Add → D1 database</b>. Variable name <b>DB</b>, database <b>house-points</b>.</li>
  <li>Go to <b>Deployments</b> and choose <b>Retry deployment</b> on the latest one.</li></ol>
  <p class="hint">Then reload this page. First sign-in: IT Admin, PIN 0000. Change that PIN straight away.</p></div>`;
}

function vLogin(){
  const ts=D.pub.teachers;
  return `<div class="login card"><h2>Staff sign in</h2>
  <label for="who-sel" class="hint">Your name</label>
  <select id="who-sel">${ts.map(t=>`<option value="${esc(t.id)}" ${t.id===ui.who?'selected':''}>${esc(t.name)}</option>`).join('')}</select>
  <div class="dots" aria-label="PIN digits entered">${[0,1,2,3].map(i=>`<i class="${i<ui.pin.length?'f':''}"></i>`).join('')}</div>
  <div class="pad">${[1,2,3,4,5,6,7,8,9].map(n=>`<button data-act="key" data-v="${n}">${n}</button>`).join('')}<button data-act="key" data-v="c" aria-label="Clear">C</button><button data-act="key" data-v="0">0</button><button data-act="key" data-v="b" aria-label="Delete">⌫</button></div>
  <p class="err">${esc(ui.loginErr)}</p>
  <p class="hint" style="text-align:center;margin:0">Forgot your PIN? Ask the IT admin to reset it.</p></div>
  ${APP==='hp'?'<p class="hint" style="text-align:center;margin-top:16px">The leaderboard needs no sign-in: <a href="#board">open it here</a>.</p>':''}`;
}

function vGive(){
  const cl=D.pub.classes,ok=ui.cls&&cl.includes(ui.cls);
  return `<h2>Give house points</h2>
  <div class="card">
  <div class="step"><span>1. Class</span>${(()=>{const pill=c=>`<button class="pill ${c===ui.cls?'on':''}" data-act="cls" data-v="${esc(c)}">${esc(c)}</button>`,g=byYear(cl),single=g.filter(x=>x[1].length===1).map(x=>x[1][0]);return g.filter(x=>x[1].length>1).map(([y,cs])=>`<div class="yr"><b>${esc(yrLabel(y))}</b>${cs.map(pill).join('')}</div>`).join('')+(single.length?`<div class="yr">${single.map(pill).join('')}</div>`:'')})()}</div>
  ${(()=>{if(!ok)return'';const st=D.clsStudents,un=st.filter(x=>!x.h);
    if(!st.length)return`<div class="step"><span>2. Who earned it?</span><p class="hint" style="margin:0">No students added to ${esc(ui.cls)} yet, so give points to a whole house below.</p></div>`;
    const b=x=>`<button class="stu ${ui.sel.includes(x.id)?'on':''}" style="--c:${hc(x.h)}" data-act="stu" data-v="${esc(x.id)}" aria-pressed="${ui.sel.includes(x.id)}">${esc(x.name)}</button>`;
    return`<div class="step"><span>2. Who earned it? Tap one or more students</span><div class="hcols">${H.map(h=>{const l=st.filter(x=>x.h===h.k);return`<div class="hcol" style="--c:${h.c}"><b>${h.n}</b><div class="stus">${l.map(b).join('')||'<span class="hint">Nobody yet</span>'}</div></div>`}).join('')}</div>${un.length?`<p class="hint" style="margin:8px 0 0">No house yet: ${un.map(x=>esc(x.name)).join(', ')}</p>`:''}</div>`})()}
  <div class="step"><span>${ok&&D.clsStudents.length?'3':'2'}. How many points</span><div class="pills">${[1,2,3,5,10,20].map(n=>`<button class="pill ${n===ui.amt?'on':''}" data-act="amt" data-v="${n}">+${n}</button>`).join('')}</div></div>
  <div class="step"><span>${ok&&D.clsStudents.length?'4':'3'}. Reason (optional)</span><div class="pills">${REASONS.map(r=>`<button class="pill ${r===ui.reason?'on':''}" data-act="reason" data-v="${esc(r)}">${esc(r)}</button>`).join('')}</div></div>
  ${(()=>{const sel=ok?D.clsStudents.filter(x=>ui.sel.includes(x.id)):[];
    if(sel.length){const nm=sel.length<=3?sel.map(x=>x.name).join(', '):`${sel.slice(0,2).map(x=>x.name).join(', ')} and ${sel.length-2} more`;
      return`<div class="step" style="margin:0"><span>5. Give the points</span><div class="row" style="margin:0"><button class="btn pri big" data-act="giveSt" ${ui.busy?'disabled':''}>Give +${ui.amt} to ${esc(nm)}</button><button class="btn" data-act="selClear">Clear</button></div><p class="hint" style="margin:8px 0 0">Each student's points go to their own house.</p></div>`}
    if(ok&&D.clsStudents.length)return`<div class="step" style="margin:0"><span>5. Give the points</span><div class="row" style="margin:0"><button class="btn pri big" disabled>Choose a student first</button></div><p class="hint" style="margin:8px 0 0">Tap one or more students above. Their house is added automatically.</p></div>`;
    return`<div class="step" style="margin:0"><span>4. Tap a house</span><div class="houses">${H.map(h=>`<button class="hb" style="--c:${h.c};--l:${h.l}" data-act="give" data-v="${h.k}" ${ok&&!ui.busy?'':'disabled'}><svg aria-hidden="true"><use href="#gem"/></svg>${h.n}<small>+${ui.amt} point${ui.amt>1?'s':''}</small></button>`).join('')}</div>
    ${ok?'':'<p class="hint" style="margin:12px 0 0">Choose a class first.</p>'}</div>`})()}</div>
  <h3>Your recent points</h3>
  ${D.mine.length?`<ul class="recent">${D.mine.map(e=>`<li><span class="dot" style="background:${hc(e.h)}"></span><b>+${e.p} ${esc(hn(e.h))}</b><span>${e.student_name?esc(e.student_name)+' · ':''}${esc(e.cls)}${e.r?' · '+esc(e.r):''}</span><time>${fmt(e.t)}</time><button class="btn sm bad" data-act="undo" data-v="${esc(e.id)}">Remove</button></li>`).join('')}</ul>`:'<p class="hint">Nothing yet. Points you give will show here.</p>'}`;
}

function vBoard(){
  const B=D.board,t={},n={};H.forEach(h=>t[h.k]=0);
  let awards=0;B.rows.forEach(r=>{if(r.h in t)t[r.h]+=r.pts;awards+=r.n});
  const vals=H.map(h=>t[h.k]),max=Math.max(1,...vals),sum=vals.reduce((a,b)=>a+b,0);
  const rank=k=>1+H.filter(h=>t[h.k]>t[k]).length;
  const sorted=[...H].sort((a,b)=>t[b.k]-t[a.k]),gap=t[sorted[0].k]-t[sorted[1].k];
  const title=!sum?'No points yet this period':gap===0?'It\'s neck and neck at the top':`${sorted[0].n} lead by ${gap} point${gap>1?'s':''}`;
  const per={week:'this week',term:'this term',all:'all time'}[ui.period];
  const cell=(c,k)=>B.rows.filter(r=>r.cls===c&&r.h===k).reduce((s,r)=>s+r.pts,0);
  const cls=[...B.classes,...new Set(B.rows.map(r=>r.cls).filter(c=>!B.classes.includes(c)))];
  const rows=cls.map(c=>`<tr><td>${esc(c)}</td>${H.map(h=>`<td class="n">${cell(c,h.k)}</td>`).join('')}<td class="n"><b>${H.reduce((s,h)=>s+cell(c,h.k),0)}</b></td></tr>`).join('');
  return `<div class="top"><div><h2>${esc(title)}</h2><p class="hint" style="margin:0">${awards} awards, ${sum} points ${per} · updates by itself</p></div>
  <div class="pills">${[['week','This week'],['term','This term'],['all','All time']].map(([k,l])=>`<button class="pill ${ui.period===k?'on':''}" data-act="period" data-v="${k}">${l}</button>`).join('')}<button class="btn" data-act="full">Full screen</button></div></div>
  <div class="card"><div class="board">${H.map(h=>{const r=rank(h.k),lead=r===1&&sum>0;return`<div class="col ${lead?'lead':''}"><div class="rank">${ord(r)}${lead?'<span class="crown" aria-hidden="true">👑</span>':''}</div><div class="num">${t[h.k]}</div><div class="tube"><div class="fill" data-h="${Math.round(t[h.k]/max*100)}" style="background:linear-gradient(180deg,${h.l},${h.c})"></div></div><svg style="color:${h.c}" aria-hidden="true"><use href="#gem"/></svg><div class="hn">${h.n}</div></div>`}).join('')}</div></div>
  <h3>Points by class, ${per}</h3>
  <div class="card scroll"><table><thead><tr><th>Class</th>${H.map(h=>`<th class="n">${h.n}</th>`).join('')}<th class="n">Total</th></tr></thead><tbody>${rows}</tbody>
  <tfoot><tr><td>Whole school</td>${vals.map(v=>`<td class="n">${v}</td>`).join('')}<td class="n">${sum}</td></tr></tfoot></table></div>`;
}

function vAdmin(){
  const A=D.admin;
  const cf=(k,label,yes)=>ui.confirm===k?`<span class="row"><b>${label}</b><button class="btn badf" data-act="${yes}">Yes, do it</button><button class="btn" data-act="cancel">Cancel</button></span>`:'';
  const weak=A.teachers.filter(t=>t.defaultPin);
  return `<h2>Admin</h2><p class="demo">Staff, classes and students are shared by House Points and Attendance. Roles: Teacher (house points and registers), Office (attendance only), Admin (everything). Click a role to change it.</p>
  ${weak.length?`<p class="card err" style="text-align:left;margin:0 0 20px">Still using the starter PIN 0000: ${weak.map(t=>esc(t.name)).join(', ')}. Use "Change PIN" below.</p>`:''}
  <div class="admin">
  ${vImport()}
  <section class="card"><h3 style="margin-top:0">Teachers</h3>
   <table class="stack"><thead><tr><th>Name</th><th>Role</th><th></th></tr></thead><tbody>${A.teachers.map(t=>`<tr><td>${esc(t.name)}</td><td>${t.id===me.id?(t.admin?'Admin':t.office?'Office':'Teacher'):`<button class="btn sm" data-act="togA" data-v="${esc(t.id)}" title="Click to change: Teacher, Office, Admin">${t.admin?'Admin':t.office?'Office':'Teacher'}</button>`}</td><td class="n"><button class="btn sm" data-act="pinFor" data-v="${esc(t.id)}">Change PIN</button> ${t.id===me.id?'':`<button class="btn sm bad" data-act="ask" data-v="delT:${esc(t.id)}">Remove</button>`}</td></tr>
   ${ui.pinFor===t.id?`<tr><td colspan="3"><form class="row" id="pinF" style="margin:0"><input id="pinN" placeholder="New 4-digit PIN for ${esc(t.name)}" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required style="flex:1 1 180px"><button class="btn pri">Save PIN</button><button type="button" class="btn" data-act="cancel">Cancel</button></form></td></tr>`:''}
   ${ui.confirm==='delT:'+t.id?`<tr><td colspan="3">${cf('delT:'+t.id,`Remove ${esc(t.name)}? Their past points stay.`,'delTYes')}</td></tr>`:''}`).join('')}</tbody></table>
   <form class="row" id="addT"><input id="tN" placeholder="Teacher name" required maxlength="40" style="flex:2 1 160px"><input id="tP" placeholder="4-digit PIN" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required style="flex:1 1 110px"><button class="btn pri">Add teacher</button></form></section>
  <section class="card"><h3 style="margin-top:0">Classes</h3>
   ${byYear(A.classes).map(([y,cs])=>`<div class="yr">${cs.map(c=>`<span class="chip">${esc(c)}<button data-act="ask" data-v="delC:${esc(c)}" aria-label="Remove ${esc(c)}">×</button></span>`).join('')}</div>`).join('')}
   <p class="hint" style="margin:14px 0 0">Add a year group's classes in one go, e.g. Year 1 with sections N, B, C makes Year 1 N, Year 1 B and Year 1 C.</p>
   <form class="row" id="addY"><select id="yN" aria-label="Year group">${['Reception','Year 1','Year 2','Year 3','Year 4','Year 5','Year 6'].map(y=>`<option>${y}</option>`).join('')}</select><input id="yS" placeholder="Sections, e.g. N, B, C" required style="flex:1 1 150px"><button class="btn pri">Add classes</button></form>
   ${ui.confirm.startsWith('delC:')?cf(ui.confirm,`Remove ${esc(ui.confirm.slice(5))}? Its past points stay in the log.`,'delCYes'):''}
   <form class="row" id="addC"><input id="cN" placeholder="Or one class, e.g. Year 3 B" required maxlength="30" style="flex:1 1 160px"><button class="btn pri">Add class</button></form>
   <h3>Term</h3><p class="hint">This term started ${new Date(A.termStart).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'})}. Starting a new term resets the "This term" house points and the "This term" attendance report. Nothing is deleted.</p>
   <div class="row"><button class="btn" data-act="ask" data-v="term">Start new term</button></div>${cf('term','Start a new term from today?','termYes')}</section>
  ${APP==='att'?'':`<section class="card wide"><div class="top" style="margin-bottom:8px"><h3 style="margin:0">Points log</h3>
   <div class="row" style="margin:0"><select id="logCls" aria-label="Filter by class"><option value="">All classes</option>${A.classes.map(c=>`<option ${c===ui.logCls?'selected':''}>${esc(c)}</option>`).join('')}</select><button class="btn" data-act="csv">Download for Excel</button></div></div>
   <table class="stack"><thead><tr><th>When</th><th>Teacher</th><th>Student</th><th>Class</th><th>House</th><th class="n">Points</th><th>Reason</th><th></th></tr></thead><tbody>${D.log.map(e=>`<tr><td>${fmt(e.t)}</td><td>${esc(e.by_name)}</td><td>${esc(e.student_name||'')}</td><td>${esc(e.cls)}</td><td><span class="dot" style="background:${hc(e.h)};display:inline-block;margin-right:6px"></span>${esc(hn(e.h))}</td><td class="n">+${e.p}</td><td>${esc(e.r)}</td><td class="n"><button class="btn sm bad" data-act="delE" data-v="${esc(e.id)}">Delete</button></td></tr>`).join('')}</tbody></table>
   <p class="hint" style="margin-top:10px">${D.log.length?`Showing the latest ${D.log.length}. The download includes every entry.`:'No points given yet.'}</p></section>`}
  </div>`;
}

async function xlsxLib(){
  if(window.XLSX)return window.XLSX;
  await new Promise((res,rej)=>{const s=document.createElement('script');s.src='https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';s.onload=res;s.onerror=()=>rej(new Error('Could not load the Excel reader. Check the internet connection.'));document.head.appendChild(s)});
  return window.XLSX;
}
const normH=v=>{const t=String(v||'').trim().toLowerCase();if(!t)return'';const m=H.find(h=>t.slice(0,2)===h.k.slice(0,2));return m?m.k:null};
async function parseFile(file){
  const X=await xlsxLib(),wb=X.read(await file.arrayBuffer());
  const out={classes:[],teachers:[],students:[]},warn=[];
  for(const sheet of wb.SheetNames){
    if(/how|instruction|note|read ?me/i.test(sheet))continue;
    const rows=X.utils.sheet_to_json(wb.Sheets[sheet],{header:1,defval:'',raw:false});
    const hi=rows.findIndex(r=>r.some(c=>String(c).trim()));if(hi<0)continue;
    const hdr=rows[hi].map(c=>String(c).trim().toLowerCase());
    const col=(...k)=>hdr.findIndex(h=>k.some(x=>h===x||h.startsWith(x)));
    const cN=col('name','full name','student','teacher','pupil'),cC=col('class','form','group'),cH=col('house'),cP=col('pin'),cA=col('admin','role');
    const sn=sheet.toLowerCase();
    const kind=(cP>=0||sn.includes('teacher')||sn.includes('staff'))?'t':(cN>=0&&cC>=0)?'s':cC>=0||sn.includes('class')?'c':null;
    if(!kind){warn.push(`Sheet "${sheet}" skipped: couldn't find Name, Class or PIN columns`);continue}
    rows.slice(hi+1).forEach((r,i)=>{
      const g=c=>c>=0?String(r[c]??'').trim():'',at=`${sheet} row ${hi+i+2}`;
      if(!r.some(c=>String(c).trim()))return;
      if(kind==='c'){const c=g(cC)||g(cN)||String(r[0]).trim();if(c)out.classes.push(c)}
      else if(kind==='t'){const n=g(cN);if(!n)return warn.push(`${at}: no teacher name, skipped`);let pin=g(cP).replace(/\D/g,'');if(pin&&pin.length<4)pin=pin.padStart(4,'0');if(pin&&pin.length!==4){warn.push(`${at}: PIN for ${n} isn't 4 digits, a new one will be made`);pin=''}if(pin==='0000'){warn.push(`${at}: ${n} can't use 0000, a new PIN will be made`);pin=''}out.teachers.push({name:n,pin,admin:/^(y|yes|true|1|admin)/i.test(g(cA)),office:/office|attendance/i.test(g(cA))})}
      else{const n=g(cN),c=g(cC);if(!n)return;if(!c)return warn.push(`${at}: ${n} has no class, skipped`);const h=normH(g(cH));if(h===null)warn.push(`${at}: house "${g(cH)}" for ${n} not recognised, left blank`);out.students.push({name:n,cls:c,h:h||''})}
    });
  }
  out.classes=[...new Set([...out.classes,...out.students.map(x=>x.cls)])];
  return{out,warn};
}
async function template(){
  const X=await xlsxLib(),wb=X.utils.book_new();
  const add=(n,rows,w)=>{const ws=X.utils.aoa_to_sheet(rows);ws['!cols']=w.map(x=>({wch:x}));X.utils.book_append_sheet(wb,ws,n)};
  add('Classes',[['Class']],[20]);
  add('Teachers',[['Name','PIN','Admin']],[28,10,10]);
  add('Students',[['Name','Class','House']],[28,16,14]);
  add('How to fill',[['How to fill this in'],['Classes: one class per row, e.g. Year 1 N. Classes used on the Students sheet are added automatically.'],['Teachers: name, a 4-digit PIN (leave blank and one is made for you), and Admin = Yes for admins or Office for office staff (attendance only).'],['Students: name, class (must match a class name), and house: Emerald, Sapphire, Ruby or Diamond.'],['Leave House blank to let the system pick a house that keeps the class balanced.'],['Rows already in the system (same teacher name, or same student in the same class) are skipped, so it is safe to import twice.']],[110]);
  X.writeFile(wb,'house-points-import-template.xlsx');
}
async function pinSheet(list){const X=await xlsxLib(),wb=X.utils.book_new();X.utils.book_append_sheet(wb,X.utils.aoa_to_sheet([['Teacher','PIN'],...list.map(x=>[x.name,x.pin])]),'PINs');X.writeFile(wb,'house-points-new-PINs.xlsx')}

function vImport(){
  const d=IMP.data,r=IMP.result,cls=D.admin.classes;
  let body='';
  if(r){body=`<p><b>Import finished.</b> Added ${r.classesAdded} class${r.classesAdded===1?'':'es'}, ${r.teachersAdded} teacher${r.teachersAdded===1?'':'s'} and ${r.studentsAdded} student${r.studentsAdded===1?'':'s'}.</p>
    ${r.studentsSkipped||r.teachersSkipped.length?`<p class="hint">Skipped because they were already there: ${r.studentsSkipped} student${r.studentsSkipped===1?'':'s'}${r.teachersSkipped.length?`, teachers ${r.teachersSkipped.map(esc).join(', ')}`:''}.</p>`:''}
    ${r.unassigned?`<p class="hint">${r.unassigned} student${r.unassigned===1?' has':'s have'} no house yet. Use "Randomise unassigned" on the Students tab.</p>`:''}
    ${r.madePins.length?`<p class="err" style="text-align:left">These PINs were made for teachers who didn't have one. Save them now: they won't be shown again.</p><table><thead><tr><th>Teacher</th><th class="n">PIN</th></tr></thead><tbody>${r.madePins.map(x=>`<tr><td>${esc(x.name)}</td><td class="n"><b>${esc(x.pin)}</b></td></tr>`).join('')}</tbody></table><div class="row"><button class="btn pri" data-act="pinXls">Download PIN list</button></div>`:''}
    <div class="row"><button class="btn" data-act="impClear">Import another file</button></div>`}
  else if(d){
    const newC=d.classes.filter(c=>!cls.includes(c)),blank=d.students.filter(x=>!x.h).length;
    const hc2=H.map(h=>`<span><i class="dot" style="background:${h.c}"></i>${h.n} ${d.students.filter(x=>x.h===h.k).length}</span>`).join('');
    body=`<p><b>${esc(IMP.file)}</b> is ready to import. Nothing has been saved yet.</p>
    <table><tbody><tr><td>Classes</td><td class="n">${d.classes.length}</td><td class="hint">${newC.length?`${newC.length} new: ${newC.slice(0,12).map(esc).join(', ')}${newC.length>12?'…':''}`:'all already exist'}</td></tr>
    <tr><td>Teachers</td><td class="n">${d.teachers.length}</td><td class="hint">${d.teachers.filter(t=>t.admin).length} admin, ${d.teachers.filter(t=>!t.pin).length} without a PIN (one will be made)</td></tr>
    <tr><td>Students</td><td class="n">${d.students.length}</td><td class="hint">${blank} with no house</td></tr></tbody></table>
    ${d.students.length?`<div class="counts">${hc2}</div>`:''}
    ${blank?`<label class="row" style="gap:10px;cursor:pointer"><input type="checkbox" id="impRand" ${IMP.random?'checked':''} style="min-height:0;width:22px;height:22px"> Give the ${blank} student${blank>1?'s':''} with no house a random house (keeps each class even)</label>`:''}
    ${IMP.warn.length?`<details style="margin-top:12px"><summary class="err" style="text-align:left;cursor:pointer">${IMP.warn.length} thing${IMP.warn.length>1?'s':''} to check</summary><ul class="hint">${IMP.warn.slice(0,40).map(w=>`<li>${esc(w)}</li>`).join('')}</ul></details>`:''}
    <div class="row"><button class="btn pri" data-act="impGo" ${IMP.busy||!(d.classes.length+d.teachers.length+d.students.length)?'disabled':''}>${IMP.busy?'Importing…':'Import now'}</button><button class="btn" data-act="impClear">Cancel</button></div>`}
  else body=`<p class="hint">Fill in the template (Classes, Teachers and Students sheets) and upload it. You'll see a preview before anything is saved, and it's safe to import the same file twice.</p>
    <div class="row"><button class="btn" data-act="tpl">Download template</button><label class="btn pri" for="impFile">Choose Excel file</label><input type="file" id="impFile" accept=".xlsx,.xls,.csv" style="position:absolute;opacity:0;width:1px;height:1px"></div>
    ${IMP.warn.length?`<p class="err" style="text-align:left">${esc(IMP.warn[0])}</p>`:''}`;
  return `<section class="card wide"><h3 style="margin-top:0">Import from Excel</h3>${body}</section>`;
}

function classPills(list,act,curv){const pill=c=>`<button class="pill ${c===curv?'on':''}" data-act="${act}" data-v="${esc(c)}">${esc(c)}</button>`,g=byYear(list),single=g.filter(x=>x[1].length===1).map(x=>x[1][0]);return g.filter(x=>x[1].length>1).map(([y,cs])=>`<div class="yr"><b>${esc(yrLabel(y))}</b>${cs.map(pill).join('')}</div>`).join('')+(single.length?`<div class="yr">${single.map(pill).join('')}</div>`:'')}

function vClassPicker(){
  const cl=D.pub.classes,A=D.att,sent=new Set(A.sent||[]),cnt=A.counts||{};
  const years=[...new Set([1,2,3,4,5,6,...cl.map(yOf).filter(Boolean)])].sort((a,b)=>a-b);
  const other=cl.some(c=>!yOf(c));
  if(!REG.year&&REG.year!==-1)REG.year=yOf(REG.cls)||years.find(y=>cl.some(c=>yOf(c)===y))||1;
  const inY=cl.filter(c=>REG.year===-1?!yOf(c):yOf(c)===REG.year).sort(coll.compare);
  const parts=c=>{const x=c.replace(/^Year\s*/i,''),m=x.match(/^(\d+\s*[A-Za-zÇĞİÖŞÜçğıöşü]?)(?![A-Za-zçğıöşü])\s*[-–]?\s*(.*)$/);return m?[m[1].replace(/\s+/g,''),m[2]]:[c,'']};
  const tName=t=>{if(!t)return'';const f=(D.pub.teachers||[]).find(x=>x.name.toLowerCase().endsWith(t.toLowerCase()));return f?f.name:t};
  const yBtn=(y,label,n)=>`<button class="yb ${y===REG.year?'on':''}" data-act="regYear" data-v="${y}" ${n?'':'disabled'} aria-pressed="${y===REG.year}"><b>${label}</b><small>${n?n+' class'+(n>1?'es':''):'No classes'}</small></button>`;
  return `<div class="step"><span>Year</span><div class="yrs">${years.map(y=>yBtn(y,'Year '+y,cl.filter(c=>yOf(c)===y).length)).join('')}${other?yBtn(-1,'Other',cl.filter(c=>!yOf(c)).length):''}</div></div>
  <div class="step"><span>Class</span>${inY.length?`<div class="ccards">${inY.map(c=>{const[code,t]=parts(c),ok=sent.has(c);return`<button class="cc ${c===REG.cls?'on':''}" data-act="regCls" data-v="${esc(c)}" aria-pressed="${c===REG.cls}"><span class="code">${esc(code)}</span>${t?`<span class="t">${esc(tName(t))}</span>`:''}<span class="meta">${cnt[c]||0} pupils <i class="tag ${ok?'ok':''}">${ok?'✓ Sent':'Not sent'}</i></span></button>`}).join('')}</div>`:'<p class="hint" style="margin:0">No classes in this year yet.</p>'}</div>`;
}

function vRegister(){
  const A=D.att,dl=A.deadlines,off=isOff(),ses=REG.session;
  const sesPill=(k,l)=>`<button class="pill ${ses===k?'on':''}" data-act="regSes" data-v="${k}">${l} <span class="hint" style="margin:0 0 0 4px;color:inherit;opacity:.75">by ${dl[k]}</span></button>`;
  let body='';
  if(!REG.cls)body='<p class="hint">Choose your class above.</p>';
  else if(!A.students.length)body=`<p class="hint">${esc(REG.cls)} has no students yet. Ask the IT admin to add them.</p>`;
  else{
    const st=A.students,m=x=>REG.marks[x.id]||'P',c={P:0,A:0,L:0};st.forEach(x=>c[m(x)]++);
    const pastDl=A.date===A.today&&A.now>dl[ses];
    const ban=A.reg?`<div class="banner ${A.reg.late?'bad':'ok'}">✓ Sent by ${esc(A.reg.by)} at ${A.reg.first}${A.reg.late?' (after the '+dl[ses]+' deadline)':''}${A.reg.last!==A.reg.first?`, last changed ${A.reg.last}`:''}. You can change it and send it again.</div>`
      :`<div class="banner ${pastDl?'bad':''}">${pastDl?`Not sent yet, and it was due at ${dl[ses]}.`:`Not sent yet. Due by ${dl[ses]}.`} Everyone starts as Present: tap only the children who are absent or late.</div>`;
    body=`${ban}<div>${st.map(x=>{const v=m(x);return`<div class="regrow ${v}"><span class="nm" data-act="cyc" data-v="${esc(x.id)}">${esc(x.name)}</span><div class="seg" role="group" aria-label="${esc(x.name)}">${['P','A','L'].map(k=>`<button class="${k} ${v===k?'on':''}" data-act="mk" data-v="${esc(x.id)}:${k}" aria-pressed="${v===k}">${ATT_ST[k]}</button>`).join('')}</div></div>`}).join('')}</div>
    <div class="row" style="margin-top:18px"><button class="btn pri big" data-act="regSend">${A.reg?'Send changes':'Send register'} · ${c.P} present, ${c.A} absent, ${c.L} late</button>${c.A+c.L?'<button class="btn" data-act="regAllP">Everyone present</button>':''}${A.reg&&me.admin?(ui.confirm==='delReg'?`<span class="row" style="margin:0"><b>Delete this register?</b><button class="btn badf" data-act="delRegYes">Yes, delete</button><button class="btn" data-act="cancel">Cancel</button></span>`:'<button class="btn bad" data-act="ask" data-v="delReg">Delete this register</button>'):''}</div>`;
  }
  return `<h2>${ses==='am'?'Morning':'Afternoon'} register</h2>
  <p class="demo">${dLabel(A.date)}${A.date!==A.today?' <span class="tag warn">not today</span>':''}</p>
  <div class="card"><div class="step"><span>Session</span><div class="pills">${sesPill('am','Morning')}${sesPill('pm','Afternoon')}${off?`<input type="date" id="regDate" value="${esc(A.date)}" max="${esc(A.today)}" aria-label="Date">`:''}</div></div>
  ${vClassPicker()}${body}</div>`;
}

function vAttendance(){
  const B=D.attBoard,dl=B.deadlines,isToday=B.date===B.today,past=B.date<B.today;
  const due=ss=>past||(isToday&&B.now>dl[ss]);
  const sum=ss=>{const tot=B.classes.length,inn=B.classes.filter(c=>c[ss]).length,a=B.classes.reduce((t,c)=>t+(c[ss]?c[ss].A:0),0),l=B.classes.reduce((t,c)=>t+(c[ss]?c[ss].L:0),0),miss=tot-inn;
    return`<div class="sum"><b>${ss==='am'?'Morning':'Afternoon'}</b> <span class="hint">due ${dl[ss]}</span><div class="big">${inn} / ${tot}</div><div class="hint" style="margin:0">registers in · ${a} absent · ${l} late</div>${miss&&due(ss)?`<div style="margin-top:6px"><span class="tag bad">${miss} missing</span></div>`:''}</div>`};
  const cell=(c,ss)=>{const r=c[ss];const inner=r?`<span class="tag ${r.late?'warn':'ok'}">✓ ${r.first}</span> <span class="hint">${esc(r.by)}</span><br><span style="font-size:14px">${r.A?`<b style="color:var(--ru)">${r.A} absent</b>`:'0 absent'}${r.L?` · <b style="color:#b45309">${r.L} late</b>`:''}</span>`:due(ss)?'<span class="tag bad">Missing</span>':'<span class="tag">Waiting</span>';
    return`<button class="cellbtn" data-act="openReg" data-v="${esc(c.cls)}|${ss}" title="Open this register">${inner}</button>`};
  const by={};B.absent.forEach(r=>{(by[r.student_id]=by[r.student_id]||{id:r.student_id,name:r.student_name,cls:r.cls})[r.session]=r.status});
  const ab=Object.values(by).sort((a,b)=>coll.compare(a.cls,b.cls)||coll.compare(a.name,b.name));
  const st=(x,ss)=>x[ss]?`<span class="tag ${x[ss]==='A'?'bad':'warn'}">${ATT_ST[x[ss]]}</span>${x[ss]==='A'?` <button class="btn sm" data-act="arrived" data-v="${esc(x.id)}|${ss}">Arrived late</button>`:''}`:'';
  return `<div class="top"><div><h2>Attendance</h2><p class="hint" style="margin:0">${dLabel(B.date)}${isToday?' · updates by itself':''}</p></div>
   <div class="pills"><a class="pill on" href="#attendance" style="display:inline-flex;align-items:center;text-decoration:none">Day view</a><a class="pill" href="#attreport" style="display:inline-flex;align-items:center;text-decoration:none">Reports</a><input type="date" id="attDate" value="${esc(B.date)}" max="${esc(B.today)}" aria-label="Date">${isToday?'':'<button class="btn" data-act="attToday">Today</button>'}</div></div>
  <div class="sumgrid">${sum('am')}${sum('pm')}</div>
  ${B.classes.length?`<div class="card scroll"><table><thead><tr><th>Class</th><th class="n">Students</th><th>Morning</th><th>Afternoon</th></tr></thead><tbody>${B.classes.map(c=>`<tr><td><b>${esc(c.cls)}</b></td><td class="n">${c.students}</td><td>${cell(c,'am')}</td><td>${cell(c,'pm')}</td></tr>`).join('')}</tbody></table></div>`:'<p class="hint">No classes with students yet.</p>'}
  <h3>Absent and late ${isToday?'today':'on this day'} (${ab.length})</h3>
  <div class="card">${ab.length?`<table class="stack"><thead><tr><th>Student</th><th>Class</th><th>Morning</th><th>Afternoon</th></tr></thead><tbody>${ab.map(x=>`<tr><td><b>${esc(x.name)}</b></td><td>${esc(x.cls)}</td><td>${st(x,'am')}</td><td>${st(x,'pm')}</td></tr>`).join('')}</tbody></table>`:'<p class="hint" style="margin:0">Nobody absent or late so far.</p>'}</div>
  ${me.admin?`<h3>Register deadlines</h3><form class="card row" id="attDl" style="margin:0"><label class="hint" for="dlAm">Morning by</label><input type="time" id="dlAm" value="${esc(dl.am)}"><label class="hint" for="dlPm">Afternoon by</label><input type="time" id="dlPm" value="${esc(dl.pm)}"><button class="btn pri">Save</button></form>`:''}`;
}

function attRange(){
  const t=new Date(),today=ymd(t);
  if(ATR.preset==='custom'&&ATR.from&&ATR.to)return;
  const mon=new Date(t);mon.setDate(t.getDate()-((t.getDay()+6)%7));
  const sy=t.getMonth()>=8?t.getFullYear():t.getFullYear()-1;
  ATR.to=today;ATR.from={week:ymd(mon),month:today.slice(0,8)+'01',term:'term',year:`${sy}-09-01`}[ATR.preset]||'term';
}
function attRows(){
  const q=ATR.q.toLowerCase(),b=ATR.below?+ATR.below/100:2;
  return D.attRep.students.map(x=>({...x,n:x.p+x.a+x.l,pct:(x.p+x.a+x.l)?(x.p+x.l)/(x.p+x.a+x.l):null}))
   .filter(x=>(!ATR.cls||x.cls===ATR.cls)&&(!q||x.name.toLowerCase().includes(q))&&(ATR.below?x.pct!==null&&x.pct<b:true))
   .sort((a,b2)=>ATR.below?(a.pct-b2.pct):(coll.compare(a.cls,b2.cls)||coll.compare(a.name,b2.name)));
}
function vAttReport(){
  const R=D.attRep,rows=attRows(),pc=v=>v===null?'<span class="hint">no data</span>':`<span class="bar" style="--c:${pctCol(v)};width:${Math.round(v*70)}px"></span><b style="color:${pctCol(v)}">${(v*100).toFixed(1)}%</b>`;
  const cls={};R.students.forEach(x=>{const c=cls[x.cls]=cls[x.cls]||{cls:x.cls,n:0,p:0,a:0,l:0};c.n++;c.p+=x.p;c.a+=x.a;c.l+=x.l});
  const cl=Object.values(cls).filter(c=>!ATR.cls||c.cls===ATR.cls).sort((a,b)=>coll.compare(a.cls,b.cls));
  const all=R.students.reduce((t,x)=>({p:t.p+x.p,a:t.a+x.a,l:t.l+x.l}),{p:0,a:0,l:0}),allN=all.p+all.a+all.l;
  return `<div class="top"><div><h2>Attendance reports</h2><p class="hint" style="margin:0">${dLabel(R.from)} to ${dLabel(R.to)} · ${R.days} school day${R.days===1?'':'s'} with registers</p></div>
   <div class="pills"><a class="pill" href="#attendance" style="display:inline-flex;align-items:center;text-decoration:none">Day view</a><a class="pill on" href="#attreport" style="display:inline-flex;align-items:center;text-decoration:none">Reports</a></div></div>
  <div class="card" style="margin-bottom:16px"><div class="filters" style="margin:0">${[['week','This week'],['month','This month'],['term','This term'],['year','School year']].map(([k,l])=>`<button class="pill ${ATR.preset===k?'on':''}" data-act="atrP" data-v="${k}">${l}</button>`).join('')}
   <input type="date" id="atrFrom" value="${esc(R.from)}" aria-label="From"><input type="date" id="atrTo" value="${esc(R.to)}" aria-label="To"></div></div>
  <div class="sumgrid"><div class="sum"><b>Whole school</b><div class="big" style="color:${allN?pctCol((all.p+all.l)/allN):'inherit'}">${allN?((all.p+all.l)/allN*100).toFixed(1)+'%':'–'}</div><div class="hint" style="margin:0">attendance · ${all.a} absences · ${all.l} lates</div></div>
   <div class="sum"><b>Below 90%</b><div class="big">${R.students.filter(x=>{const n=x.p+x.a+x.l;return n&&(x.p+x.l)/n<.9}).length}</div><div class="hint" style="margin:0">students · <button class="btn sm" data-act="atrBelow90">Show them</button></div></div></div>
  <h3 style="margin-top:0">By class</h3>
  <div class="card scroll"><table><thead><tr><th>Class</th><th class="n">Students</th><th>Attendance</th><th class="n">Absences</th><th class="n">Lates</th></tr></thead><tbody>${cl.map(c=>{const n=c.p+c.a+c.l;return`<tr><td><b>${esc(c.cls)}</b></td><td class="n">${c.n}</td><td style="white-space:nowrap">${pc(n?(c.p+c.l)/n:null)}</td><td class="n">${c.a}</td><td class="n">${c.l}</td></tr>`}).join('')}</tbody></table></div>
  <h3>By student</h3>
  <div class="card"><div class="filters">
   <select id="atrCls" aria-label="Class"><option value="">All classes</option>${byYear(R.classes).map(([y,cs])=>`<optgroup label="${esc(y)}">${cs.map(c=>`<option ${c===ATR.cls?'selected':''}>${esc(c)}</option>`).join('')}</optgroup>`).join('')}</select>
   <select id="atrBelow" aria-label="Attendance below"><option value="">Any attendance</option>${[97,95,90,85,80].map(v=>`<option value="${v}" ${ATR.below==v?'selected':''}>Below ${v}%</option>`).join('')}</select>
   <input id="atrQ" placeholder="Search a name" value="${esc(ATR.q)}" style="flex:1 1 160px"><button class="btn" data-act="atrXls">Download for Excel</button></div>
  ${rows.length?`<table class="stack"><thead><tr><th>Student</th><th>Class</th><th>Attendance</th><th class="n">Present</th><th class="n">Absent</th><th class="n">Late</th><th></th></tr></thead><tbody>${rows.map(x=>`<tr><td><b>${esc(x.name)}</b>${x.active?'':' <span class="hint">(removed)</span>'}</td><td>${esc(x.cls)}</td><td style="white-space:nowrap">${pc(x.pct)}</td><td class="n">${x.p}</td><td class="n">${x.a}</td><td class="n">${x.l}</td><td class="n">${x.a+x.l?`<button class="btn sm" data-act="atrHist" data-v="${esc(x.id)}">${ATR.open===x.id?'Hide':'Dates'}</button>`:''}</td></tr>
   ${ATR.open===x.id?`<tr><td colspan="7">${ATR.hist?ATR.hist.length?`<ul style="margin:0;padding-left:18px">${ATR.hist.map(h=>`<li>${dLabel(h.date)}, ${h.session==='am'?'morning':'afternoon'}: <b style="color:${h.status==='A'?'var(--ru)':'#b45309'}">${ATT_ST[h.status]}</b> <span class="hint">(${esc(h.by_name||'')})</span></li>`).join('')}</ul>`:'<span class="hint">No absences or lates.</span>':'<span class="hint">Loading…</span>'}</td></tr>`:''}`).join('')}</tbody></table>`:'<p class="hint">No students match.</p>'}
  <p class="hint" style="margin-top:10px">Attendance counts late as attended. Each morning and afternoon register is one session.</p></div>`;
}

function repList(){
  const q=RP.q.toLowerCase();
  const l=D.report.students.filter(x=>(!RP.cls||x.cls===RP.cls)&&(!RP.h||x.h===RP.h)&&(!q||x.name.toLowerCase().includes(q)));
  return l.sort(RP.sort==='name'?(a,b)=>coll.compare(a.name,b.name):RP.sort==='cls'?(a,b)=>coll.compare(a.cls,b.cls)||b.pts-a.pts:(a,b)=>b.pts-a.pts||coll.compare(a.name,b.name));
}
function vReports(){
  const R=D.report,list=repList(),max=Math.max(1,...list.map(x=>x.pts)),tot=list.reduce((a,x)=>a+x.pts,0),earned=list.filter(x=>x.pts>0).length;
  const per={week:'this week',term:'this term',all:'all time'}[RP.period];
  const stars=[...list].sort((a,b)=>b.pts-a.pts).filter(x=>x.pts>0).slice(0,3);
  const rank=x=>1+list.filter(y=>y.pts>x.pts).length;
  return `<div class="top"><div><h2>Student points</h2><p class="hint" style="margin:0">${list.length} students · ${earned} earned points · ${tot} points ${per}</p></div>
  <div class="pills">${[['week','This week'],['term','This term'],['all','All time']].map(([k,l])=>`<button class="pill ${RP.period===k?'on':''}" data-act="rp" data-v="${k}">${l}</button>`).join('')}</div></div>
  ${stars.length?`<div class="stars">${stars.map((x,i)=>`<div class="star" style="--c:${hc(x.h)}"><small>${['Top','2nd','3rd'][i]} · ${esc(x.cls)}</small><b>${esc(x.name)}</b><span class="num">${x.pts}</span> points for ${esc(hn(x.h))}</div>`).join('')}</div>`:''}
  <div class="card"><div class="filters">
   <select id="rCls" aria-label="Class"><option value="">All classes</option>${byYear(R.classes).map(([y,cs])=>`<optgroup label="${esc(y)}">${cs.map(c=>`<option ${c===RP.cls?'selected':''}>${esc(c)}</option>`).join('')}</optgroup>`).join('')}</select>
   <select id="rH" aria-label="House"><option value="">All houses</option>${H.map(h=>`<option value="${h.k}" ${RP.h===h.k?'selected':''}>${h.n}</option>`).join('')}</select>
   <select id="rSort" aria-label="Sort"><option value="pts" ${RP.sort==='pts'?'selected':''}>Most points first</option><option value="name" ${RP.sort==='name'?'selected':''}>By name</option><option value="cls" ${RP.sort==='cls'?'selected':''}>By class</option></select>
   <input id="rQ" placeholder="Search a name" value="${esc(RP.q)}" style="flex:1 1 160px">
   <button class="btn" data-act="repCsv">Download for Excel</button></div>
  ${list.length?`<table class="stack"><thead><tr>${RP.sort==='pts'?'<th class="n">#</th>':''}<th>Student</th><th>Class</th><th>House</th><th>Points</th><th class="n">Awards</th><th>Most for</th><th>Last award</th></tr></thead><tbody>${list.map(x=>`<tr>${RP.sort==='pts'?`<td class="n">${x.pts?rank(x):''}</td>`:''}<td><b>${esc(x.name)}</b>${x.active?'':' <span class="hint">(removed)</span>'}</td><td>${esc(x.cls)}</td><td>${x.h?`<i class="dot" style="background:${hc(x.h)};display:inline-block;margin-right:6px"></i>${esc(hn(x.h))}`:'<span class="hint">None</span>'}</td><td style="white-space:nowrap"><span class="bar" style="--c:${x.h?hc(x.h):'var(--mut)'};width:${Math.round(x.pts/max*90)}px"></span><b>${x.pts}</b></td><td class="n">${x.n}</td><td>${esc(x.top)}</td><td>${x.last?fmt(x.last):''}</td></tr>`).join('')}</tbody></table>`:'<p class="hint">No students match.</p>'}
  ${R.unnamed.n?`<p class="hint" style="margin-top:12px">Also ${per}: ${R.unnamed.pts} points in ${R.unnamed.n} awards were given to whole houses without a student's name.</p>`:''}</div>`;
}

function vStudents(){
  const A=D.admin,all=D.students,cls=stCls,list=all.filter(x=>x.cls===cls);
  const cnt=l=>H.map(h=>`<span><i class="dot" style="background:${h.c}"></i>${h.n} ${l.filter(x=>x.h===h.k).length}</span>`).join('');
  const un=list.filter(x=>!x.h).length;
  const cf=(k,label,yes)=>ui.confirm===k?`<span class="row"><b>${label}</b><button class="btn badf" data-act="${yes}">Yes, do it</button><button class="btn" data-act="cancel">Cancel</button></span>`:'';
  if(!A.classes.length)return`<h2>Students</h2><p class="hint">Add your classes in the Admin tab first.</p>`;
  return `<h2>Students and houses</h2>
  <p class="demo">Whole school: ${all.length} students</p><div class="counts">${cnt(all)}</div>
  <div class="card"><div class="top" style="margin-bottom:6px"><div><label for="stCls" class="hint">Class</label><br><select id="stCls">${byYear(A.classes).map(([y,cs])=>`<optgroup label="${esc(y)}">${cs.map(c=>`<option ${c===cls?'selected':''}>${esc(c)}</option>`).join('')}</optgroup>`).join('')}</select></div>
  <div class="row" style="margin:0"><button class="btn" data-act="rand" ${un?'':'disabled'}>Randomise unassigned${un?` (${un})`:''}</button><button class="btn" data-act="ask" data-v="reshuffle" ${list.length?'':'disabled'}>Reshuffle whole class</button></div></div>
  ${cf('reshuffle',`Give every student in ${esc(cls)} a new random house?`,'reshuffleYes')}
  <div class="counts">${cnt(list)}${un?`<span>Unassigned ${un}</span>`:''}</div>
  ${list.length?`<table class="stack"><thead><tr><th>Student</th><th>House</th><th>Class</th><th></th></tr></thead><tbody>${list.map(x=>`<tr><td><b>${esc(x.name)}</b></td>
   <td><select class="hsel" data-st="${esc(x.id)}" data-f="h" aria-label="House for ${esc(x.name)}" style="--c:${x.h?hc(x.h):'var(--line)'}"><option value="">Unassigned</option>${H.map(h=>`<option value="${h.k}" ${x.h===h.k?'selected':''}>${h.n}</option>`).join('')}</select></td>
   <td><select data-st="${esc(x.id)}" data-f="cls" aria-label="Class for ${esc(x.name)}">${A.classes.map(c=>`<option ${c===x.cls?'selected':''}>${esc(c)}</option>`).join('')}</select></td>
   <td class="n">${ui.confirm==='delS:'+x.id?`<button class="btn sm badf" data-act="delSYes" data-v="${esc(x.id)}">Yes, remove</button> <button class="btn sm" data-act="cancel">No</button>`:`<button class="btn sm bad" data-act="ask" data-v="delS:${esc(x.id)}">Remove</button>`}</td></tr>`).join('')}</tbody></table>`:`<p class="hint">No students in ${esc(cls)} yet. Add them below.</p>`}</div>
  <h3>Add students to ${esc(cls)}</h3>
  <form class="card" id="addS"><label for="sN" class="hint">One name per line. You can paste a whole list from Excel.</label>
   <textarea id="sN" required style="font:16px/1.5 Nunito,sans-serif;margin-top:6px" placeholder="Ali Demir&#10;Maya Hassan&#10;Deniz Aydin"></textarea>
   <div class="row"><label for="sH" class="hint">House</label><select id="sH"><option value="random">Random (keeps houses even)</option>${H.map(h=>`<option value="${h.k}">${h.n}</option>`).join('')}<option value="">Decide later</option></select><button class="btn pri">Add students</button></div></form>`;
}

function render(){
  const r=location.hash.slice(1)||'give';
  const tabs=[];
  if(APP==='att'){if(me)tabs.push(['register','Register']);if(isOff())tabs.push(['attendance','Attendance']);if(me&&me.admin)tabs.push(['students','Students'],['admin','Admin'])}
  else{if(!officeOnly())tabs.push(['give','Give points']);tabs.push(['board','Leaderboard']);if(me&&me.admin)tabs.push(['reports','Points report'],['students','Students'],['admin','Admin'])}
  const cur=route(),hl=cur==='attreport'?'attendance':cur;
  document.getElementById('nav').innerHTML=tabs.map(([k,l])=>`<a href="#${k}" class="${hl===k?'on':''}">${l}</a>`).join('');
  document.getElementById('who').innerHTML=me?`${esc(me.name)}<button class="btn sm" data-act="out">Sign out</button>`:'';
  const m=document.getElementById('main');
  if(state==='loading'){m.innerHTML='<p class="hint">Loading…</p>';return}
  if(state==='error'){m.innerHTML=errMsg==='setup'?vSetup():`<div class="card login"><h2>Couldn't connect</h2><p class="err" style="text-align:left">${esc(errMsg)}</p><button class="btn pri" data-act="retry">Try again</button></div>`;return}
  m.innerHTML=cur==='noaccess'?vNoAccess():cur==='board'?vBoard():!me?vLogin():(cur==='admin'&&me.admin)?vAdmin():(cur==='students'&&me.admin)?vStudents():(cur==='reports'&&me.admin)?vReports():cur==='register'?vRegister():(cur==='attendance'&&isOff())?vAttendance():(cur==='attreport'&&isOff())?vAttReport():vGive();
  if(cur==='board')requestAnimationFrame(()=>requestAnimationFrame(()=>m.querySelectorAll('.fill').forEach(f=>f.style.height=f.dataset.h+'%')));
}

function toast(msg,undo){
  const el=document.getElementById('toast');
  el.innerHTML=`<div class="toast" role="status"><span>${esc(msg)}</span>${undo?'<button class="btn sm" data-act="undoLast">Undo</button>':''}</div>`;
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.innerHTML='',5000);
}
async function run(fn,okMsg){try{await fn();if(okMsg)toast(okMsg)}catch(e){if(e.relog)return load();toast(e.message)}}

async function keyPin(v){
  if(ui.busy)return;
  if(v==='c')ui.pin='';else if(v==='b')ui.pin=ui.pin.slice(0,-1);else if(ui.pin.length<4)ui.pin+=v;
  ui.loginErr='';
  if(ui.pin.length===4){
    ui.busy=true;render();
    try{const d=await api('login',{method:'POST',body:{id:ui.who,pin:ui.pin}});setAuth(d.token,d.me);meChecked=true;ui.pin='';ui.busy=false;state='loading';if(APP==='att'&&isOff()&&location.hash.slice(1)!=='register')location.hash='attendance';render();return load()}
    catch(e){ui.loginErr=e.message;ui.pin=''}
    ui.busy=false;
  }
  render();
}

document.addEventListener('click',async ev=>{
  const b=ev.target.closest('[data-act]');if(!b)return;
  const a=b.dataset.act,v=b.dataset.v;
  if(a==='key')return keyPin(v);
  if(a==='cls'){ui.cls=v;try{localStorage.setItem('nbc-hp-cls',v)}catch(e){}render();try{await loadCls()}catch(e){}}
  else if(a==='amt')ui.amt=+v;
  else if(a==='reason')ui.reason=ui.reason===v?'':v;
  else if(a==='stu'){ui.sel=ui.sel.includes(v)?ui.sel.filter(x=>x!==v):[...ui.sel,v]}
  else if(a==='selClear'){ui.sel=[]}
  else if(a==='giveSt'){
    if(ui.busy||!ui.sel.length)return;ui.busy=true;render();
    try{const d=await api('give',{method:'POST',body:{cls:ui.cls,students:ui.sel,p:ui.amt,r:ui.reason}});D.mine=[...d.entries,...D.mine].slice(0,10);lastIds=d.entries.map(e=>e.id);ui.sel=[];ui.reason='';
      toast(d.entries.length===1?`+${d.entries[0].p} to ${d.entries[0].student_name} (${hn(d.entries[0].h)})`:`+${ui.amt} each to ${d.entries.length} students`,true)}
    catch(e){if(e.relog){ui.busy=false;return load()}toast(e.message)}
    ui.busy=false;
  }
  else if(a==='give'){
    if(ui.busy)return;ui.busy=true;render();
    try{const d=await api('give',{method:'POST',body:{cls:ui.cls,h:v,p:ui.amt,r:ui.reason}});D.mine.unshift(d.entry);D.mine=D.mine.slice(0,10);lastIds=[d.entry.id];ui.reason='';toast(`+${d.entry.p} to ${hn(v)} from ${d.entry.cls}`,true)}
    catch(e){if(e.relog){ui.busy=false;return load()}toast(e.message)}
    ui.busy=false;
  }
  else if(a==='undoLast'||a==='undo'||a==='delE'){
    const ids=a==='undoLast'?lastIds:[v];document.getElementById('toast').innerHTML='';
    await run(()=>Promise.all(ids.map(id=>api('entry/'+encodeURIComponent(id),{method:'DELETE'}))),'Points removed');
    D.mine=D.mine.filter(e=>!ids.includes(e.id));D.log=D.log.filter(e=>!ids.includes(e.id));
  }
  else if(a==='rp'){RP.period=v;return load()}
  else if(a==='regCls'){REG.cls=v;REG.year=yOf(v)||-1;try{localStorage.setItem('nbc-att-cls',v)}catch(e){}return load()}
  else if(a==='regYear'){REG.year=+v;if(REG.cls&&(yOf(REG.cls)||-1)!==REG.year)REG.cls='';return load()}
  else if(a==='regSes'){REG.session=v;return load()}
  else if(a==='mk'){const[id,k]=v.split(':');REG.marks[id]=k}
  else if(a==='cyc'){REG.marks[v]={P:'A',A:'L',L:'P'}[REG.marks[v]||'P']}
  else if(a==='regAllP'){REG.marks={}}
  else if(a==='regSend'){
    if(ui.busy)return;ui.busy=true;
    try{const d=await api('att/register',{method:'POST',body:{cls:REG.cls,date:REG.date,session:REG.session,marks:REG.marks}});toast(d.late?`Register sent (after the deadline)`:`Register sent for ${REG.cls}`)}
    catch(e){if(e.relog){ui.busy=false;return load()}toast(e.message)}
    ui.busy=false;return load();
  }
  else if(a==='delRegYes'){ui.confirm='';await run(()=>api(`att/register?date=${REG.date}&session=${REG.session}&cls=${encodeURIComponent(REG.cls)}`,{method:'DELETE'}),'Register deleted');return load()}
  else if(a==='openReg'){const[c,ss]=v.split('|');REG.cls=c;REG.year=yOf(c)||-1;REG.session=ss;REG.date=D.attBoard.date;location.hash='register';return}
  else if(a==='attToday'){attDate='';return load()}
  else if(a==='arrived'){const[id,ss]=v.split('|');await run(()=>api('att/mark',{method:'PATCH',body:{date:D.attBoard.date,session:ss,student_id:id,status:'L'}}),'Changed to Late');return load()}
  else if(a==='atrP'){ATR.preset=v;return load()}
  else if(a==='atrBelow90'){ATR.below='90';ATR.cls=''}
  else if(a==='atrHist'){if(ATR.open===v){ATR.open=''}else{ATR.open=v;ATR.hist=null;render();try{ATR.hist=(await api(`att/student/${encodeURIComponent(v)}?from=${ATR.from}&to=${ATR.to}`)).rows}catch(e){ATR.hist=[];toast(e.message)}}}
  else if(a==='atrXls'){return run(async()=>{const X=await xlsxLib(),wb=X.utils.book_new(),rows=attRows();X.utils.book_append_sheet(wb,X.utils.aoa_to_sheet([['Student','Class','Attendance %','Present','Absent','Late','Sessions'],...rows.map(x=>[x.name,x.cls,x.pct===null?'':+(x.pct*100).toFixed(1),x.p,x.a,x.l,x.n])]),'Attendance');X.writeFile(wb,`attendance-${ATR.from}-to-${ATR.to}.xlsx`)},'Download started')}
  else if(a==='repCsv'){return run(async()=>{const X=await xlsxLib(),wb=X.utils.book_new();const rows=repList();X.utils.book_append_sheet(wb,X.utils.aoa_to_sheet([['Student','Class','House','Points','Awards','Most for','Last award'],...rows.map(x=>[x.name,x.cls,x.h?hn(x.h):'',x.pts,x.n,x.top,x.last?new Date(x.last).toLocaleDateString('en-GB'):''])]),'Students');X.writeFile(wb,`student-points-${RP.period}-${new Date().toISOString().slice(0,10)}.xlsx`)},'Download started')}
  else if(a==='period'){ui.period=v;return load()}
  else if(a==='full'){const m=document.getElementById('main');try{(document.fullscreenElement?document.exitFullscreen():m.requestFullscreen()).catch(()=>{})}catch(e){}return}
  else if(a==='out'){meChecked=false;REG.cls='';setAuth(null,null);ui.pin='';state='loading';location.hash=APP==='att'?'register':'give';return load()}
  else if(a==='retry'){state='loading';render();return load()}
  else if(a==='togA'){const t=D.admin.teachers.find(x=>x.id===v);const nx=t.admin?'teacher':t.office?'admin':'office';await run(()=>api('teacher/'+encodeURIComponent(v),{method:'PATCH',body:{role:nx}}),`${t.name} is now ${nx==='office'?'office staff':nx==='admin'?'an admin':'a teacher'}`);return load()}
  else if(a==='pinFor'){ui.pinFor=v;ui.confirm=''}
  else if(a==='ask'){ui.confirm=v;ui.pinFor=''}
  else if(a==='cancel'){ui.confirm='';ui.pinFor=''}
  else if(a==='delTYes'){const id=ui.confirm.slice(5);ui.confirm='';await run(()=>api('teacher/'+encodeURIComponent(id),{method:'DELETE'}),'Teacher removed');return load()}
  else if(a==='delCYes'){const c=ui.confirm.slice(5);ui.confirm='';await run(()=>api('class/'+encodeURIComponent(c),{method:'DELETE'}),'Class removed');return load()}
  else if(a==='termYes'){ui.confirm='';await run(()=>api('term',{method:'POST'}),'New term started');return load()}
  else if(a==='rand'){await run(async()=>{const d=await api('randomise',{method:'POST',body:{cls:stCls}});toast(`${d.changed} student${d.changed===1?'':'s'} given a house`)});return load()}
  else if(a==='reshuffleYes'){ui.confirm='';await run(()=>api('randomise',{method:'POST',body:{cls:stCls,all:true}}),'Class reshuffled');return load()}
  else if(a==='delSYes'){ui.confirm='';await run(()=>api('student/'+encodeURIComponent(v),{method:'DELETE'}),'Student removed');return load()}
  else if(a==='tpl'){return run(template,'Template downloaded')}
  else if(a==='pinXls'){return run(()=>pinSheet(IMP.result.madePins),'PIN list downloaded')}
  else if(a==='impClear'){IMP.file='';IMP.data=null;IMP.warn=[];IMP.result=null}
  else if(a==='impGo'){
    if(IMP.busy)return;IMP.busy=true;render();
    try{IMP.result=await api('import',{method:'POST',body:{...IMP.data,random:IMP.random}});IMP.data=null;IMP.warn=[];toast('Import finished')}
    catch(e){if(e.relog){IMP.busy=false;return load()}toast(e.message)}
    IMP.busy=false;return load();
  }
  else if(a==='csv'){
    return run(async()=>{
      const d=await api('export');const q=s=>'"'+String(s??'').replace(/"/g,'""')+'"';
      const csv='﻿'+['Date,Time,Teacher,Student,Class,House,Points,Reason',...d.entries.map(e=>{const t=new Date(e.t);return[t.toLocaleDateString('en-GB'),t.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'}),e.by_name,e.student_name||'',e.cls,hn(e.h),e.p,e.r].map(q).join(',')})].join('\r\n');
      const url=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));const l=document.createElement('a');l.href=url;l.download=`house-points-${new Date().toISOString().slice(0,10)}.csv`;document.body.appendChild(l);l.click();l.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
    },'Download started');
  }
  render();
});
document.addEventListener('change',ev=>{
  if(ev.target.id==='who-sel'){ui.who=ev.target.value;ui.pin='';ui.loginErr='';render()}
  if(ev.target.id==='logCls'){ui.logCls=ev.target.value;load()}
  if(ev.target.id==='impRand'){IMP.random=ev.target.checked}
  if(ev.target.id==='regDate'&&ev.target.value){REG.date=ev.target.value;load()}
  if(ev.target.id==='attDate'&&ev.target.value){attDate=ev.target.value;load()}
  if((ev.target.id==='atrFrom'||ev.target.id==='atrTo')&&ev.target.value){ATR.preset='custom';ATR.from=document.getElementById('atrFrom').value;ATR.to=document.getElementById('atrTo').value;if(ATR.from>ATR.to)[ATR.from,ATR.to]=[ATR.to,ATR.from];load()}
  if(ev.target.id==='atrCls'){ATR.cls=ev.target.value;render()}
  if(ev.target.id==='atrBelow'){ATR.below=ev.target.value;render()}
  if(ev.target.id==='rCls'){RP.cls=ev.target.value;render()}
  if(ev.target.id==='rH'){RP.h=ev.target.value;render()}
  if(ev.target.id==='rSort'){RP.sort=ev.target.value;render()}
  if(ev.target.id==='impFile'&&ev.target.files[0]){const f=ev.target.files[0];IMP.result=null;IMP.warn=[];
    parseFile(f).then(({out,warn})=>{IMP.file=f.name;IMP.data=out;IMP.warn=warn;if(!(out.classes.length+out.teachers.length+out.students.length)){IMP.data=null;IMP.warn=['No classes, teachers or students found in that file. Use the template so the columns are named Name, Class, House and PIN.']}render()}).catch(e=>{IMP.warn=[e.message||'Could not read that file'];render()})}
  if(ev.target.id==='stCls'){stCls=ev.target.value;ui.confirm='';try{localStorage.setItem('nbc-hp-stcls',stCls)}catch(e){}render()}
  const st=ev.target.dataset.st;
  if(st){const f=ev.target.dataset.f,val=ev.target.value,x=D.students.find(y=>y.id===st);
    run(async()=>{await api('student/'+encodeURIComponent(st),{method:'PATCH',body:{[f]:val}});x[f]=val;toast(f==='h'?`${x.name} moved to ${val?hn(val):'Unassigned'}`:`${x.name} moved to ${val}`);render()}).then(()=>{})}
});
document.addEventListener('submit',async ev=>{
  ev.preventDefault();const f=ev.target.id,val=id=>document.getElementById(id).value.trim();
  if(f==='attDl'){await run(()=>api('att/settings',{method:'POST',body:{am:val('dlAm'),pm:val('dlPm')}}),'Deadlines saved')}
  if(f==='addT'){const n=val('tN'),p=val('tP');if(!n||!/^\d{4}$/.test(p))return toast('Enter a name and a 4-digit PIN');await run(()=>api('teacher',{method:'POST',body:{name:n,pin:p}}),`${n} added`)}
  if(f==='addC'){const n=val('cN');if(!n)return;await run(()=>api('class',{method:'POST',body:{names:[n]}}),`${n} added`)}
  if(f==='addY'){const y=val('yN'),secs=val('yS').split(/[,\s]+/).filter(Boolean);if(!secs.length)return toast('Enter the sections, e.g. N, B, C');const names=secs.map(x=>`${y} ${x.toUpperCase()}`);await run(()=>api('class',{method:'POST',body:{names}}),`Added ${names.join(', ')}`)}
  if(f==='addS'){const names=document.getElementById('sN').value.split(/\r?\n/).map(x=>x.replace(/\t.*$/,'').trim()).filter(Boolean);if(!names.length)return toast('Enter at least one name');await run(()=>api('students',{method:'POST',body:{cls:stCls,names,h:document.getElementById('sH').value}}),`${names.length} student${names.length>1?'s':''} added to ${stCls}`)}
  if(f==='pinF'){const p=val('pinN');if(!/^\d{4}$/.test(p))return toast('PIN must be 4 digits');const id=ui.pinFor;ui.pinFor='';await run(()=>api('teacher/'+encodeURIComponent(id),{method:'PATCH',body:{pin:p}}),'PIN changed')}
  load();
});
document.addEventListener('keydown',ev=>{
  if(!document.querySelector('.pad')||ev.target.matches('input,select,textarea'))return;
  if(/^\d$/.test(ev.key))keyPin(ev.key);else if(ev.key==='Backspace')keyPin('b');
});
document.addEventListener('input',ev=>{const id=ev.target.id;if(id==='rQ')RP.q=ev.target.value;else if(id==='atrQ')ATR.q=ev.target.value;else return;render();const i=document.getElementById(id);if(i){i.focus();i.setSelectionRange(i.value.length,i.value.length)}});
window.addEventListener('hashchange',()=>{ui.confirm='';ui.pinFor='';load()});
render();load();
}
