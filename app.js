"use strict";
const KEY="pp_v1",$=s=>document.querySelector(s),uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>"&#"+c.charCodeAt(0)+";");
// field = key:Label:type ; type t=text d=date n=number r=rating(1-5) e=employee, or a|b choices. "?" = optional
const M={
"Business profile":"owner:Owner or manager:t;location:Location:t;herd:Herd size:n;started:Established:d?",
"Departments and roles":"dept:Department:t;role:Job role:t;duties:Job description:t;spec:Job specification:t;need:Workers required:n",
"Employees":"name:Full name:t;role:Job role:t;joined:Joining date:d;salary:Basic monthly salary (PKR):n;status:Status:Active|Left;left:Leaving date:d?;reason:Leaving reason:t?",
"Recruitment":"applicant:Applicant:t;role:Role applied:t;date:Application date:d;source:Channel:Referral|Advertisement|Walk-in|Contractor|Other;stage:Stage:Applied|Interview|Selected|Hired|Rejected;cost:Recruitment cost (PKR):n",
"Onboarding":"emp:Employee:e;task:Task:Contract and duties|Farm orientation|Hygiene briefing|Safety briefing|Equipment issued;status:Status:Pending|Done;date:Due date:d",
"Attendance":"emp:Employee:e;date:Date:d;status:Status:Present|Late|Half day|Absent|Leave",
"Leave":"emp:Employee:e;from:From:d;to:To:d;type:Type:Casual|Sick|Annual|Unpaid;status:Approval:Pending|Approved|Rejected",
"Payroll":"emp:Employee:e;month:Month (use any date in it):d;basic:Basic (PKR):n;allow:Allowances:n;hours:Overtime hours:n;rate:Overtime rate:n;deduct:Deductions:n",
"Benefits":"emp:Employee:e;benefit:Benefit or incentive:t;value:Value (PKR):n;date:Date:d",
"Performance":"emp:Employee:e;date:Review date:d;quality:Work quality:r;output:Productivity:r;team:Teamwork:r;safety:Safe working:r;feedback:Feedback and next goal:t",
"Training":"emp:Employee:e;topic:Topic:t;date:Date:d;cost:Cost for this person (PKR):n;before:Skill before:r;after:Skill after:r",
"Satisfaction (anonymous)":"date:Date:d;job:Job overall:r;pay:Pay:r;manage:Management:r;conditions:Working conditions:r;stay:Intention to stay:r",
"Productivity":"date:Date:d;litres:Milk (litres):n;workers:Workers on duty:n",
"Health and safety":"date:Date:d;type:Record:Incident|Hazard|Animal handling|Protective equipment|Inspection;detail:Details:t;action:Action taken:t;status:Status:Open|Closed",
"HR policies":"title:Policy:t;text:Policy text:t;date:Effective date:d;review:Review date:d"};
const names=["Dashboard",...Object.keys(M),"Reports","Backup"];
let db={farms:{},current:""},page="Dashboard",edit=null,armed="";
const say=t=>$("#msg").textContent=t;
const KEY2="pp_v2";let key=null,account=null,queue=Promise.resolve();
const b64=u=>{let s="";new Uint8Array(u).forEach(c=>s+=String.fromCharCode(c));return btoa(s)},unb=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function derive(pass,salt){const m=await crypto.subtle.importKey("raw",new TextEncoder().encode(pass),"PBKDF2",false,["deriveKey"]);return crypto.subtle.deriveKey({name:"PBKDF2",salt,iterations:250000,hash:"SHA-256"},m,{name:"AES-GCM",length:256},false,["encrypt","decrypt"])}
function save(){return queue=queue.then(async()=>{const iv=crypto.getRandomValues(new Uint8Array(12)),data=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(JSON.stringify(db)));localStorage.setItem(KEY2,JSON.stringify({users:account.users,iv:b64(iv),data:b64(data)}));localStorage.removeItem(KEY)}).catch(()=>say("Could not save. Export a backup before closing."))}
function newFarm(name){const id=uid();db.farms[id]={name,data:{}};db.current=id;return db.farms[id]}
const farm=()=>db.farms[db.current],rows=m=>farm().data[m]||(farm().data[m]=[]),emps=()=>rows("Employees");
const fields=m=>M[m].split(";").map(s=>{const[k,l,t]=s.split(":");return{k,l,t:t.replace("?",""),opt:t.endsWith("?")}});
const show=(f,v)=>f.t==="e"?(emps().find(e=>e.id===v)||{}).name:v;
const sum=a=>a.reduce((x,y)=>x+ +y,0),avg=a=>a.length?sum(a)/a.length:null,pct=(a,b)=>b?a/b*100:null,scale=v=>v===null?null:(v-1)/4*100;
const fmt=(v,s="")=>v===null?"No data":(Math.round(v*10)/10).toLocaleString()+s;
const iso=d=>d.toISOString().slice(0,10);
function metrics(){
 const now=new Date(),today=iso(now),y=new Date(now);y.setFullYear(y.getFullYear()-1);const from=iso(y),recent=r=>r.date>=from&&r.date<=today;
 const E=emps(),active=E.filter(e=>e.status==="Active"),start=E.filter(e=>e.joined<=from&&(e.status==="Active"||e.left>from)),leavers=E.filter(e=>e.status==="Left"&&e.left>from&&e.left<=today);
 const att=rows("Attendance").filter(r=>recent(r)&&r.status!=="Leave"),score={Present:1,Late:1,"Half day":.5,Absent:0},present=sum(att.map(r=>score[r.status]));
 const tr=rows("Training").filter(recent),trained=new Set(tr.map(r=>r.emp)),pay=rows("Payroll"),month=pay.map(p=>p.month.slice(0,7)).sort().pop(),rec=rows("Recruitment").filter(recent),hired=rec.filter(r=>r.stage==="Hired").length;
 const perf=scale(avg(rows("Performance").filter(recent).flatMap(r=>[r.quality,r.output,r.team,r.safety]))),sat=scale(avg(rows("Satisfaction (anonymous)").filter(recent).flatMap(r=>[r.job,r.pay,r.manage,r.conditions,r.stay])));
 const attendance=pct(present,att.length),training=pct(active.filter(e=>trained.has(e.id)).length,active.length),retention=pct(start.filter(e=>e.status==="Active").length,start.length);
 const parts=[[perf,.3],[attendance,.25],[training,.15],[sat,.15],[retention,.15]];
 const dwes=parts.every(p=>p[0]!==null)?sum(parts.map(p=>p[0]*p[1])):null;
 const prod=rows("Productivity").filter(recent);
 return{dwes,parts,list:[
 ["Total employees",fmt(E.length),"All records"],["Active employees",fmt(active.length),"Status is Active"],["New hires",fmt(E.filter(e=>e.joined>from&&e.joined<=today).length),"Joined in the last 12 months"],
 ["Turnover rate",fmt(pct(leavers.length,(start.length+active.length)/2),"%"),"Leavers ÷ average of opening and closing headcount × 100"],
 ["Retention rate",fmt(retention,"%"),"Opening employees still active ÷ opening employees × 100"],
 ["Attendance rate",fmt(attendance,"%"),"Days attended (half day = 0.5) ÷ recorded days excluding leave × 100"],
 ["Absenteeism rate",fmt(att.length?100-attendance:null,"%"),"100 − attendance rate"],
 ["Payroll expense (PKR)",fmt(month?sum(pay.filter(p=>p.month.startsWith(month)).map(p=>+p.basic+ +p.allow+p.hours*p.rate)):null),"Basic + allowances + overtime, latest month "+(month||"")],
 ["Average salary (PKR)",fmt(avg(active.map(e=>e.salary))),"Mean basic salary of active employees"],
 ["Training participation",fmt(training,"%"),"Active employees trained ÷ active employees × 100"],
 ["Training cost per trainee (PKR)",fmt(trained.size?sum(tr.map(r=>r.cost))/trained.size:null),"Training cost ÷ unique trainees"],
 ["Recruitment cost per hire (PKR)",fmt(hired?sum(rec.map(r=>r.cost))/hired:null),"All applicant costs ÷ hires"],
 ["Satisfaction index",fmt(sat,"/100"),"(Mean rating − 1) ÷ 4 × 100"],["Performance score",fmt(perf,"/100"),"(Mean review rating − 1) ÷ 4 × 100"],
 ["Litres per worker-day",fmt(prod.length?sum(prod.map(r=>r.litres))/(sum(prod.map(r=>r.workers))||1):null),"Milk litres ÷ worker-days; also affected by herd and season"]]}
}
function csv(name,data){const q=v=>{v=String(v??"");if(/^[=+\-@]/.test(v))v="'"+v;return'"'+v.replace(/"/g,'""')+'"'};download(name+".csv","\ufeff"+data.map(r=>r.map(q).join(",")).join("\n"))}
function download(name,text){const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([text]));a.download=name;a.click();URL.revokeObjectURL(a.href)}
const bar=(label,v,max,text,low)=>`<div class="row${low?" low":""}"><span>${esc(label)}</span><div><i style="width:${max?Math.min(100,v/max*100):0}%"></i></div><b>${text}</b></div>`;
function dashboard(m){
 const names=["Performance","Attendance","Training","Satisfaction","Retention"],tips=["Agree clear goals and give regular feedback.","Record reasons for absence and review shift timing.","List skill gaps and schedule practical sessions.","Discuss pay, conditions and recognition with workers.","Find out why workers leave and act on it."];
 const known=m.parts.map((p,i)=>[p[0],i]).filter(p=>p[0]!==null).sort((a,b)=>a[0]-b[0]),weak=known[0];
 const months={};rows("Attendance").filter(r=>r.status!=="Leave").forEach(r=>{const k=r.date.slice(0,7),x=months[k]||(months[k]=[0,0]);x[0]+={Present:1,Late:1,"Half day":.5,Absent:0}[r.status];x[1]++});
 const roles={};emps().filter(e=>e.status==="Active").forEach(e=>roles[e.role]=(roles[e.role]||0)+1);const most=Math.max(0,...Object.values(roles));
 const panel=(t,body)=>`<section class="panel"><h2>${t}</h2>${body||"<p>No records yet.</p>"}</section>`;
 const cards=ids=>ids.map(i=>`<div title="${esc(m.list[i][2])}"><dt>${m.list[i][0]}</dt><dd>${m.list[i][1]}</dd></div>`).join("");
 return `<dl class="kpi">${cards([1,5,3,7])}</dl><div class="grid"><section class="panel score"><h2>Workforce effectiveness score</h2><div class="ring" style="--v:${m.dwes||0}"><span>${m.dwes===null?"—":Math.round(m.dwes)}</span></div><p>Proposed, unvalidated indicator. Do not use it alone for decisions about any person.</p></section>`
 +panel("Score components (out of 100)",m.parts.map((p,i)=>bar(`${names[i]} (${p[1]*100}%)`,p[0]||0,100,fmt(p[0]),weak&&weak[1]===i)).join("")+(weak?`<p class="note"><b>Lowest: ${names[weak[1]]}.</b> ${tips[weak[1]]}</p>`:""))+`</div>`
 +[["Workforce",[0,2,4]],["Attendance and output",[6,14]],["Cost",[8,10,11]],["People development",[9,12,13]]].map(([t,ids])=>`<h2>${t}</h2><dl>${cards(ids)}</dl>`).join("")
 +`<div class="grid">`+panel("Attendance by month",Object.keys(months).sort().slice(-6).map(k=>{const v=months[k][0]/months[k][1]*100;return bar(k,v,100,fmt(v,"%"))}).join(""))+panel("Active employees by role",Object.entries(roles).map(([r,n])=>bar(r,n,most,n)).join(""))+`</div>`;
}
function render(){
 $("#nav").innerHTML="<b>People &amp; Performance</b>"+names.map(n=>({Dashboard:"<small>Overview</small>",[names[1]]:"<small>Organisation</small>",Attendance:"<small>Daily work and pay</small>",Performance:"<small>Growth and safety</small>",Reports:"<small>Records</small>"}[n]||"")+`<button data-page="${n}" ${n===page?'aria-current="page"':""}>${n}</button>`).join("");
 $("#farm").innerHTML=Object.entries(db.farms).map(([i,f])=>`<option value="${esc(i)}" ${i===db.current?"selected":""}>${esc(f.name)}</option>`).join("");
 let h=`<h1>${page}</h1>`;if(farm().sample)h+='<p class="tag">SAMPLE DATA — NOT ACTUAL BUSINESS RECORDS</p>';
 if(page==="Dashboard"||page==="Reports"){const m=metrics();
  if(page==="Dashboard")h+=dashboard(m);
  else h+=`<div class="bar"><button class="btn" data-act="report">Export CSV</button><button class="btn alt" data-act="print">Print</button></div><p>Rates cover the last 12 months.</p><div class="scroll"><table><tr><th>Indicator<th>Value<th>Formula</tr>${[...m.list,["DWES",fmt(m.dwes,"/100"),"Weighted score of five components"]].map(x=>`<tr><td>${x[0]}<td>${x[1]}<td>${x[2]}</tr>`).join("")}</table></div>`;
 }else if(page==="Backup")h+=`<p>Records stay in this browser on this device. Records are encrypted with your HR password and do not sync between devices. Exported backup files are NOT encrypted, so keep them private and never upload them to GitHub.</p><div class="bar"><button class="btn" data-act="export">Export this farm</button><button class="btn alt" data-act="all">Back up all farms</button><label>Import a backup<input type="file" id="file" accept=".json"></label></div><h2>Demonstration and removal</h2><div class="bar"><button class="btn alt" data-act="sample">Create sample farm</button><button class="btn alt" data-act="remove">${armed==="farm"?"Confirm: delete this farm":"Delete this farm"}</button></div>`;
 else{const F=fields(page),R=rows(page),cur=R.find(r=>r.id===edit)||{};
  const input=f=>{const v=cur[f.k]??"",a=`name="${f.k}" ${f.opt?"":"required"}`;
   const opts=f.t==="e"?emps().map(e=>[e.id,e.name]):f.t==="r"?[1,2,3,4,5].map(n=>[n,n]):f.t.includes("|")?f.t.split("|").map(x=>[x,x]):null;
   return opts?`<select ${a}><option value="">Choose</option>${opts.map(([x,l])=>`<option value="${esc(x)}" ${String(x)===String(v)?"selected":""}>${esc(l)}</option>`).join("")}</select>`:`<input ${a} type="${{d:"date",n:"number",t:"text"}[f.t]}" ${f.t==="n"?'min="0" step="any"':""} value="${esc(v)}">`};
  h+=`<form id="form">${F.map(f=>`<label>${f.l}${input(f)}</label>`).join("")}<button class="btn">${edit?"Save changes":"Add record"}</button></form><div class="bar"><button class="btn alt" data-act="csv">Export CSV</button></div>`;
  h+=R.length?`<div class="scroll"><table><tr>${F.map(f=>`<th>${f.l}`).join("")}<th>Actions</tr>${R.map(r=>`<tr>${F.map(f=>`<td>${esc(show(f,r[f.k]))}`).join("")}<td><button class="btn alt" data-edit="${esc(r.id)}">Edit</button> <button class="btn alt" data-del="${esc(r.id)}">${armed===r.id?"Confirm delete":"Delete"}</button></tr>`).join("")}</table></div>`:"<p>No records yet. Fill in the form above to add the first one.</p>";
  if(page==="Payroll")h+="<p>Net pay = basic + allowances + (overtime hours × rate) − deductions.</p>"+R.map(r=>`<div>${esc(show({t:"e"},r.emp))}, ${esc(r.month.slice(0,7))}: PKR ${(+r.basic+ +r.allow+r.hours*r.rate-r.deduct).toLocaleString()}</div>`).join("");
 }
 $("#view").innerHTML=h;
}
function check(o,R){
 if(o.status==="Left"&&!o.left)return"Add the leaving date.";
 if(o.left&&o.left<o.joined)return"Leaving date is before joining date.";
 if(o.to&&o.to<o.from)return"Leave end date is before its start.";
 const others=R.filter(r=>r.id!==edit);
 if(page==="Attendance"&&others.some(r=>r.emp===o.emp&&r.date===o.date))return"Attendance for this employee and date already exists.";
 if(page==="Payroll"&&others.some(r=>r.emp===o.emp&&r.month.slice(0,7)===o.month.slice(0,7)))return"Payroll for this employee and month already exists.";
}
function sample(){const f=newFarm("Demo dairy (sample)");f.sample=true;const d=iso(new Date()),old="2024-01-15";
 f.data.Employees=["Sample Worker A","Sample Worker B"].map((name,i)=>({id:"s"+i,name,role:"Milker",joined:old,salary:40000,status:"Active",left:"",reason:""}));
 f.data.Attendance=[{id:uid(),emp:"s0",date:d,status:"Present"},{id:uid(),emp:"s1",date:d,status:"Absent"}];
 f.data.Training=[{id:uid(),emp:"s0",topic:"Milking hygiene",date:d,cost:1000,before:2,after:4}];
 f.data.Performance=[{id:uid(),emp:"s0",date:d,quality:4,output:3,team:4,safety:3,feedback:"Sample"}];
 f.data.Payroll=[{id:uid(),emp:"s0",month:d,basic:40000,allow:2000,hours:0,rate:0,deduct:0}];
 f.data["Satisfaction (anonymous)"]=[{id:uid(),date:d,job:4,pay:3,manage:4,conditions:3,stay:4}];}
document.addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;const d=b.dataset;
 if(b.id==="add"){const n=$("#fname").value.trim();if(!n)return say("Enter a farm name.");newFarm(n);$("#fname").value="";edit=null;save()}
 else if(d.page){page=d.page;edit=null;armed=""}
 else if(d.edit)edit=d.edit;
 else if(d.del){if(armed!==d.del){armed=d.del;return render()}
  if(page==="Employees"&&Object.values(farm().data).some(a=>a.some(r=>r.emp===d.del)))return say("This employee has linked records. Set status to Left instead.");
  farm().data[page]=rows(page).filter(r=>r.id!==d.del);armed="";edit=null;save()}
 else if(d.act==="csv"){const F=fields(page);return csv(page,[F.map(f=>f.l),...rows(page).map(r=>F.map(f=>show(f,r[f.k])))])}
 else if(d.act==="report"){const m=metrics();return csv("HR report",[["Indicator","Value","Formula"],...m.list,["DWES",fmt(m.dwes),"Weighted"]])}
 else if(d.act==="print")return print();
 else if(d.act==="export")return download("farm-backup.json",JSON.stringify({farms:[farm()]}));
 else if(d.act==="all")return download("all-farms-backup.json",JSON.stringify({farms:Object.values(db.farms)}));
 else if(d.act==="sample"){sample();save()}
 else if(d.act==="remove"){if(armed!=="farm"){armed="farm";return render()}delete db.farms[db.current];armed="";db.current=Object.keys(db.farms)[0];if(!db.current)newFarm("My dairy farm");save()}
 else return;
 say("");render()});
document.addEventListener("submit",e=>{e.preventDefault();if(e.target.id!=="form")return;const o=Object.fromEntries(new FormData(e.target));for(const k in o)o[k]=o[k].trim();
 if(fields(page).some(f=>!f.opt&&!o[f.k]))return say("Fill in every required field.");
 const R=rows(page),err=check(o,R);if(err)return say(err);
 const i=R.findIndex(r=>r.id===edit);if(i<0)R.push({id:uid(),...o});else R[i]={id:edit,...o};edit=null;save();say("Record saved.");render()});
document.addEventListener("change",async e=>{
 if(e.target.id==="farm"){db.current=e.target.value;edit=null;armed="";save();say("");render()}
 if(e.target.id==="file"){try{const list=JSON.parse(await e.target.files[0].text()).farms;
   const ok=f=>f&&typeof f.name==="string"&&f.data&&Object.entries(f.data).every(([m,a])=>M[m]&&Array.isArray(a)&&a.every(r=>r&&typeof r.id==="string"&&fields(m).every(x=>x.opt||r[x.k]!==undefined)));
   if(!Array.isArray(list)||!list.every(ok))throw 0;
   list.forEach(f=>{const n=newFarm(f.name+" (imported)");n.data=f.data;n.sample=!!f.sample});save();say("Imported as new farms. Existing records were not changed.");render()}
  catch(x){say("This file is not a valid People & Performance backup.")}}});
const gate=on=>{$("nav").inert=$("main").inert=on;$("#lock").hidden=!on};
let stored=null;try{stored=JSON.parse(localStorage.getItem(KEY2))}catch(e){}
gate(true);
const rnd=n=>crypto.getRandomValues(new Uint8Array(n));
const open_=async(k,o)=>new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv:unb(o.iv)},k,unb(o.data)));
async function makeUser(user,role,pass,raw){const salt=rnd(16),iv=rnd(12),data=await crypto.subtle.encrypt({name:"AES-GCM",iv},await derive(pass,salt),raw);return{user,role,salt:b64(salt),iv:b64(iv),data:b64(data)}}
const dataKey=raw=>crypto.subtle.importKey("raw",raw,"AES-GCM",false,["encrypt","decrypt"]);
const text=b=>JSON.parse(new TextDecoder().decode(b));
// Checks a username and password; also upgrades the old single-account format.
async function openVault(name,pass){
 if(!stored.users){if(name!==stored.user)throw 0;const d=text(await open_(await derive(pass,unb(stored.salt)),stored)),raw=rnd(32);return{raw,d,users:[await makeUser(name,"HR",pass,raw)],me:0}}
 const me=stored.users.findIndex(u=>u.user===name);if(me<0)throw 0;const u=stored.users[me],raw=await open_(await derive(pass,unb(u.salt)),u);
 return{raw,d:text(await open_(await dataKey(raw),stored)),users:[...stored.users],me}}
let mode;
function setMode(m){mode=m;const up=m==="up",need=up&&!!stored;
 $("#tin").setAttribute("aria-pressed",!up);$("#tup").setAttribute("aria-pressed",up);
 $("#ltitle").textContent=up?"Create your account":"Welcome back";$("#go").textContent=up?"Create account":"Log in";
 $("#confirm").hidden=$("#rolebox").hidden=!up;$("#approve").hidden=!need;$("#pass2").required=up;$("#auser").required=$("#apass").required=need;$("#lerr").textContent=""}
$("#tin").onclick=()=>setMode("in");$("#tup").onclick=()=>setMode("up");setMode(stored?"in":"up");
$("#login").addEventListener("submit",async e=>{e.preventDefault();const user=$("#user").value.trim(),pass=$("#pass").value,err=t=>$("#lerr").textContent=t;let v;
 if(mode==="in"&&!stored)return err("No account exists on this device yet. Choose Create account.");
 if(mode==="up"){if(!user||pass.length<8)return err("Enter a username and a password of at least 8 characters.");if(pass!==$("#pass2").value)return err("The passwords do not match.")}
 $("#go").disabled=true;err("");
 try{
  if(mode==="in")v=await openVault(user,pass);
  else{const role=$("#role").value;
   if(stored){v=await openVault($("#auser").value.trim(),$("#apass").value);if(v.users.some(u=>u.user.toLowerCase()===user.toLowerCase())){$("#go").disabled=false;return err("That username is already taken.")}}
   else{let d=db;try{d=JSON.parse(localStorage.getItem(KEY))||db}catch(x){}v={raw:rnd(32),d,users:[]}}
   v.me=v.users.push(await makeUser(user,role,pass,v.raw))-1}
  db=v.d;key=await dataKey(v.raw);account={users:v.users};
 }catch(x){$("#go").disabled=false;return err(mode==="up"&&stored?"The approving username or password is incorrect.":"Username or password is incorrect.")}
 const me=v.users[v.me];$("#who").textContent=`${me.user} (${me.role})`;
 if(!farm())newFarm("My dairy farm");await save();$("#login").reset();$("#go").disabled=false;gate(false);render()});
const logout=()=>queue.then(()=>location.reload());$("#out").onclick=logout;
let idle;["click","keydown","pointermove","touchstart"].forEach(n=>addEventListener(n,()=>{clearTimeout(idle);if(key)idle=setTimeout(logout,900000)}));
