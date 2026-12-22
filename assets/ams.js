/* Additive Academic Management System; existing portals and documents are unchanged. */
(() => {
'use strict';
const T=role==='teacher', E=esc;
const tr=(en,fr)=>T?en:fr;
const euro=c=>new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}).format((c||0)/100);
const paris=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',dateStyle:'medium',timeStyle:'short'});
const day=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',dateStyle:'medium'});
const monthOf=d=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit'}).format(new Date(d));
const fmt=d=>d?paris.format(new Date(d))+' (Paris)':'—';
const nowMonth=()=>monthOf(Date.now());
const host=()=>document.getElementById('ams-content');
let tab='overview',data=null,month=nowMonth(),notice='',busy=false,deepLinkUsed=false,profileIndex=null,profileFilter=null,returnProfile=null;
let archiveEmail='',archiveMonth='';
let amsCache=null,amsRead=null,amsRevision=0,taskContext=null;
const currentCache=()=>amsCache?.session===LAUI.session()?amsCache:null;
LAUI.onReset(()=>{amsCache=null;amsRead=null;data=null;taskContext=null;busy=false;amsRevision++;closeModal()});
function cacheAMS(force=false){
 const session=LAUI.session(),old=currentCache();
 if(!force&&old&&Date.now()-old.time<15000)return Promise.resolve(old.value);
 if(!force&&amsRead?.session===session)return amsRead.promise;
 const revision=++amsRevision;
 const promise=loadAMS().then(value=>{
  if(session===LAUI.session()&&revision===amsRevision)amsCache={session,time:Date.now(),value};
  return value;
 }).finally(()=>{if(amsRead?.promise===promise)amsRead=null});
 amsRead={session,promise};return promise;
}
function applyCached(screen,render,handleError,initial){
 const session=LAUI.session(),stamp=LAUI.stamp(),cached=currentCache();
 if(cached){data=cached.value;initial?.();render();if(Date.now()-cached.time<15000)return Promise.resolve()}
 const pending=cacheAMS(),revision=amsRevision;
 return pending.then(value=>{
  if(revision!==amsRevision||session!==LAUI.session()||!screen.isConnected||screen!==app.querySelector(view==='ams'?'.ams-shell':'#ams-profile-record'))return;
  if(cached&&stamp!==LAUI.stamp())return;
  if(cached&&JSON.stringify(cached.value)===JSON.stringify(value))return;
  data=value;if(!cached)initial?.();render();
 }).catch(e=>{if(session===LAUI.session()&&screen.isConnected)handleError(e)});
}
function $ (id){return document.getElementById('ams-'+id)}
async function rpc(action,payload={}){const {data,error}=await db.rpc('la_ams_portal',{p_action:action,p_data:payload});if(error)throw Error(error.message);return data}
async function termRPC(action,payload={}){const {data,error}=await db.rpc('la_ams_terms',{p_action:action,p_data:payload});if(error)throw Error(error.message);return data}
async function loadAMS(){const [a,terms,acks]=await Promise.all([rpc('home'),termRPC('home'),window.LAPaymentAck?LAPaymentAck.rpc('list').catch(()=>null):Promise.resolve(null)]);return {...a,terms,acks}}
const opts=()=>[...new Map((selectedStudent||[]).filter(s=>s.email).map(s=>[s.email.toLowerCase(),s])).values()].map(s=>'<option value="'+E(s.email.toLowerCase())+'">'+E(s.name)+' · '+E(s.email)+'</option>').join('');
const studentSelect=()=>{const fixed=T&&tab==='reservations'&&profileFilter;if(fixed){const p=(selectedStudent||[]).find(s=>s.email?.toLowerCase()===profileFilter);return '<label>Student<input value="'+E(p?.name||profileFilter)+'" readonly><input type="hidden" name="email" value="'+E(profileFilter)+'"></label>'}return '<label>Student<select name="email" required><option value="">Select student</option>'+opts()+'</select></label>'};
const btn=(label,action,id='',secondary=false)=>'<button type="button" class="'+(secondary?'secondary':'')+'" data-ams="'+E(action)+'" data-id="'+E(id)+'">'+E(label)+'</button>';
const empty=(message)=>'<p class="muted">'+E(message)+'</p>';
const heading=(title,subtitle='')=>'<div class="ams-title"><h2>'+E(title)+'</h2>'+(subtitle?'<p class="muted">'+E(subtitle)+'</p>':'')+'</div>';
const labels={reserved:'Réservé',completed:'Terminé',cancelled:'Annulé',absent:'Absent'};
const statusText=l=>T?l.status:labels[l.status];
function stat(label,value){return '<div class="ams-stat"><small>'+E(label)+'</small><strong>'+E(value)+'</strong></div>'}
function showNotice(s,err=false){const n=$('notice');if(n){n.textContent=s;n.className=err?'error':'ams-notice';}}
function examPercent(){
 if(T)return null;
 const rec=[...(home?.attempts||[]).filter(a=>a.released&&!a.practice&&a.submitted_at),...(home?.legacy||[]).filter(a=>a.released&&a.submitted_at)].sort((a,b)=>new Date(b.submitted_at)-new Date(a.submitted_at))[0];
 if(!rec)return null; const m=rec.questions?max(rec.questions):100;return m?Math.round(100*total(rec.marks)/m):null;
}
function ring(label,val,color){const p=val===null?0:Math.max(0,Math.min(100,val));return '<div class="ams-ring-item"><div class="ams-ring" style="--ring:'+color+';--pct:'+p+'%" role="img" aria-label="'+E(label+': '+(val===null?'No data':val+'%'))+'"><span>'+E(val===null?'—':val+'%')+'</span></div><strong>'+E(label)+'</strong></div>'}
function rings(d){
 let a=d.lessons.filter(l=>['completed','absent'].includes(l.status)),h=d.homework;
 return '<div class="ams-rings">'+ring('Résultats',examPercent(),'#eb527c')+ring('Présence',a.length?Math.round(a.filter(l=>l.status==='completed').length/a.length*100):null,'#a5dc69')+ring('Devoirs',h.length?Math.round(h.filter(x=>x.submission).length/h.length*100):null,'#5ecad8')+'</div><small>Dernière note officielle · cours suivis / cours tenus · devoirs rendus / devoirs attribués</small>';
}
function mount(){
 if(document.getElementById('ams-entry'))return;
 const card=document.createElement('section');card.id='ams-entry';card.className='ams-entry';
 card.innerHTML='<div class="row"><div><small class="tag">LIVINGSTONE ACADEMY</small><h2>'+tr('Academic Management System','Mon espace de cours')+'</h2><p class="muted">'+tr('Reservations · Finance · Receipts · Homework','Cours réservés · Devoirs · Paiements · Reçus')+'</p></div>'+btn(tr('Open AMS','Ouvrir mon espace'),'open')+(T&&window.LAPhoneScan?btn('Academy Scan','phone-scan','',true):'')+'</div><div id="ams-home-rings"></div><div id="ams-home-classes"></div>';
 const first=app.querySelector('section');if(first)first.after(card);else app.prepend(card);
 let studentSnapshot=null;card.addEventListener('click',e=>{const b=e.target.closest('[data-ams]');if(!b)return;if(b.dataset.ams==='open')LAUI.click(b,()=>open('overview'));if(b.dataset.ams==='phone-scan')LAUI.click(b,()=>openPhoneScanner(''));if(b.dataset.ams==='home-room'){const l=studentSnapshot?.lessons.find(x=>x.id===b.dataset.id);if(l)LAUI.click(b,()=>launchClassroom(l,studentSnapshot))}});
 if(T&&!deepLinkUsed&&new URLSearchParams(location.search).get('scan')==='1'){deepLinkUsed=true;queueMicrotask(()=>openPhoneScanner(''));return}
 if(!T&&!deepLinkUsed&&new URLSearchParams(location.search).get('ams')==='reservations'){deepLinkUsed=true;queueMicrotask(()=>open('reservations'));return}
 if(!T)rpc('home').then(d=>{if(view==='home'&&card.isConnected&&document.getElementById('ams-entry')===card){studentSnapshot=d;document.getElementById('ams-home-rings').innerHTML=rings(d);const upcoming=d.lessons.filter(l=>l.status==='reserved').sort((a,b)=>new Date(a.starts_at)-new Date(b.starts_at)).slice(0,3);document.getElementById('ams-home-classes').innerHTML='<div class="ams-student-next"><h3>Mes prochains cours</h3>'+(upcoming.map(l=>'<article class="ams-card"><div class="row"><div><h3>'+E(l.title)+'</h3><small>'+E(fmt(l.starts_at)+' · '+l.duration+' min')+'</small></div>'+(validMeet(l)?'<a class="btn" href="'+E(warmupURL(l))+'">Rejoindre le cours</a>':'<small>Lien Google Meet en attente.</small>')+'</div></article>').join('')||empty('Aucun cours réservé.'))+'</div>'}}).catch(()=>{});

}
function mountStudentRecord(i){
 const student=selectedStudent?.[i];if(!T||!student?.email)return;profileIndex=i;
 const section=document.createElement('section');section.id='ams-profile-record';section.className='ams-profile-record';section.dataset.email=student.email.toLowerCase();
 section.innerHTML='<div class="row"><h2>Classes & learning</h2>'+btn('Reserve a class','profile-reserve')+btn('Scan historical classes','scan-history',student.email,true)+(window.LAPhoneScan?btn('Academy Scan','phone-scan',student.email,true):'')+'</div><p id="ams-notice" role="status"></p><div id="ams-profile-content">'+empty('Loading this student’s reservations…')+'</div>';
 const first=app.querySelector('section');if(first)first.after(section);else app.prepend(section);
 section.addEventListener('click',e=>{const b=e.target.closest('[data-ams]');if(!b)return;if(b.dataset.ams==='profile-reserve'){LAUI.click(b,()=>open('reservations',student.email.toLowerCase(),i));return}if(b.dataset.ams==='profile-refresh'){LAUI.click(b,()=>task(()=>refresh('Student classes refreshed.')));return}click(e)});
 applyCached(section,renderProfile,e=>{const target=section.querySelector('#ams-profile-content');if(!data&&target)target.textContent='Unable to load classes: '+e.message;else showNotice('Refresh to check for updates: '+e.message,true)});
}
function renderProfile(){
 const section=document.getElementById('ams-profile-record'),host=document.getElementById('ams-profile-content');if(!section||!host||!data||view!=='studentRecord')return;
 const email=section.dataset.email,lessons=data.lessons.filter(l=>l.email===email).sort((a,b)=>{const x=a.status==='reserved'?0:1,y=b.status==='reserved'?0:1;return x-y||(x===0?new Date(a.starts_at)-new Date(b.starts_at):new Date(b.starts_at)-new Date(a.starts_at))});
 const assigned=data.homework.filter(h=>h.email===email),paid=lessons.filter(l=>l.paid_at).reduce((s,l)=>s+l.amount_cents,0);
 host.innerHTML=calendarPanel()+'<div class="ams-profile-metrics">'+stat('Reserved classes',lessons.filter(l=>l.status==='reserved').length)+stat('Completed',lessons.filter(l=>l.status==='completed').length)+stat('Paid lessons',euro(paid))+stat('Homework',assigned.length)+'</div><div class="row"><h3>Class reservations</h3>'+btn('Refresh','profile-refresh','',true)+'</div>'+(lessons.length?lessons.map(lessonCard).join(''):empty('No classes reserved for this student. Use Reserve a class to add one.'))+(assigned.length?'<h3>Homework</h3>'+assigned.map(homeworkCard).join(''):'');queueCalendarRead();
}
const originalRecord=studentRecord;
studentRecord=function(i){originalRecord(i);if(T)mountStudentRecord(i)};
const originalTeacher=teacherHome, originalStudent=studentHome;
teacherHome=function(){originalTeacher();mount()};studentHome=function(){originalStudent();mount()};if(view==='home'&&home)mount();
async function open(next='overview',email=null,fromProfile=null){
 profileFilter=T?email:null;returnProfile=T?fromProfile:null;view='ams';tab=next;data=null;app.innerHTML='<section class="ams-shell"><div class="row"><div><small class="tag">LIVINGSTONE ACADEMY</small><h2>Academic Management System</h2></div><div>'+btn(returnProfile!==null?'Back to student':tr('Examination Centre','Centre d’examen'),'back','',true)+btn(tr('Refresh','Actualiser'),'refresh','',true)+'</div></div><nav id="ams-nav" aria-label="AMS modules"></nav><p id="ams-notice" role="status" aria-live="polite"></p><div id="ams-content">'+empty(tr('Loading…','Chargement…'))+'</div></section>';
 const shell=app.querySelector('.ams-shell');shell.addEventListener('click',click);shell.addEventListener('submit',submit);shell.addEventListener('change',change);
 const initial=()=>{if(T&&profileFilter&&next==='reservations'){const nextClass=data.lessons.filter(l=>l.email===profileFilter&&l.status==='reserved').sort((a,b)=>new Date(a.starts_at)-new Date(b.starts_at))[0];month=nextClass?monthOf(nextClass.starts_at):nowMonth()}if(!T&&next==='reservations'){const requested=new URLSearchParams(location.search).get('month');const upcoming=data.lessons.filter(l=>l.status==='reserved'&&new Date(l.starts_at)>=new Date()).sort((a,b)=>new Date(a.starts_at)-new Date(b.starts_at));if(/^\d{4}-(0[1-9]|1[0-2])$/.test(requested||''))month=requested;else if(upcoming.length)month=monthOf(upcoming[0].starts_at)}};
 await applyCached(shell,render,e=>showNotice(e.message,true),initial);
}
const nav=T?[['overview','Overview'],['reservations','Reservations'],['finance','Finance Centre'],['receipts','Receipts'],['homework','Homework'],['terms','Term results']]:[['overview','Tableau de bord'],['reservations','Calendrier'],['finance','Paiements'],['receipts','Reçus'],['homework','Devoirs'],['terms','Résultats du trimestre']];
function render(){
 if(view!=='ams'||!host()||!data)return;
 $('nav').innerHTML=nav.map(([k,l])=>'<button type="button" data-ams="tab" data-id="'+k+'" class="'+(tab===k?'':'secondary')+'" aria-pressed="'+(tab===k)+'">'+E(l)+'</button>').join('');
 host().innerHTML=({overview,reservations,finance,receipts,homework,terms})[tab]();queueCalendarRead(); 
}
window.LAOpenLessonReservation=(email,title,duration)=>{if(!T||!userProfile?.teacher)return;const opening=open('reservations',email||null),shell=app.firstElementChild;return opening.then(()=>{if(view!=='ams'||tab!=='reservations'||shell!==app.firstElementChild)return;const titleField=host()?.querySelector('[name=title]');if(titleField&&title)titleField.value=title;const durationField=host()?.querySelector('[name=duration]');if(durationField&&Number(duration)>=15&&Number(duration)<=480)durationField.value=duration;titleField?.focus()})};
const receiptLocked=l=>data.receipts.some(r=>r.items.some(i=>i.id===l.id));
const meetCode=l=>/^https:\/\/meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})\/?$/i.exec(String(l.meet_url||'').trim())?.[1].toLowerCase()||'';
 const validMeet=l=>!!meetCode(l);
 const warmupURL=l=>'https://nildaproduction.github.io/livingstone-academy-exams/join-class.html#'+meetCode(l);
const calFuture=l=>l.status==='reserved'&&Date.parse(l.starts_at)>Date.now();
 const calRelevant=l=>l.status==='reserved'&&Date.parse(l.starts_at)>Date.now()-7*86400000;
 function calendarConnectButton(){return '<button type="button" class="secondary" data-ams="calendar-connect" data-cal-connect>'+ (window.LACalendar?.ready()?'Disconnect Google Calendar':'Connect Google Calendar')+'</button>'}
 function calendarPanel(){if(!T||!window.LACalendar)return '';return '<div class="ams-panel"><div class="row"><div><h3>Google Calendar & Meet</h3><small data-cal-connection>'+(LACalendar.ready()?'Official Academy account connected':'Connect the official Academy Google account')+'</small></div>'+calendarConnectButton()+btn('Refresh invitation responses','calendar-refresh','',true)+'<a class="secondary" href="https://calendar.google.com/" target="_blank" rel="noopener noreferrer">Open Calendar</a></div><p class="muted">When connected, new lessons and schedule edits can automatically create or update one Calendar invitation per class. The student’s registered email receives the invitation. Calendar connection lasts for this page session; reconnect after a refresh or expiry.</p></div>'}
 function calendarField(){return T&&window.LACalendar?'<label class="ams-check"><input name="calendar_sync" type="checkbox" checked> Synchronize Google Calendar and send the invitation / update for upcoming classes</label><div class="row"><small data-cal-connection>'+(LACalendar.ready()?'Official Academy account connected':'Connect Calendar before reserving, or untick to save without Calendar synchronization.')+'</small>'+calendarConnectButton()+'</div><small>Leave the Meet link blank to create a Google Meet conference automatically. Existing links are preserved. Calendar invitations may be sent separately from the branded email.</small>':''}
 function calBadge(l){const s=LACalendar.getStatus(l);return s.label+(s.checked?' · Checked '+fmt(s.checked):'')}
 function paintCalendar(){if(!T||!window.LACalendar)return;const connected=LACalendar.ready();document.querySelectorAll('[data-cal-connect]').forEach(b=>b.textContent=connected?'Disconnect Google Calendar':'Connect Google Calendar');document.querySelectorAll('[data-cal-connection]').forEach(n=>n.textContent=connected?'Official Academy account connected':'Calendar not connected — connect before synchronizing');document.querySelectorAll('[data-cal-lesson]').forEach(n=>{const l=data?.lessons.find(x=>x.id===n.dataset.calLesson);if(l)n.textContent=calBadge(l)})}
 async function refreshCalendarBadges(force=false){if(!T||!window.LACalendar)return;paintCalendar();if(!LACalendar.ready()||busy||!data)return;
  const ids=[...new Set(Array.from(document.querySelectorAll('[data-cal-lesson]'),n=>n.dataset.calLesson))];const list=ids.map(id=>data.lessons.find(l=>l.id===id)).filter(l=>l&&calRelevant(l)).slice(0,30);
  for(let i=0;i<list.length;i+=3){if(!LACalendar.ready())break;await Promise.all(list.slice(i,i+3).map(l=>LACalendar.read(l,force)));paintCalendar()}
 }
 function queueCalendarRead(){if(T&&window.LACalendar)queueMicrotask(()=>refreshCalendarBadges().catch(()=>{}))}
 if(T&&window.LACalendar)setInterval(()=>{if(['ams','studentRecord'].includes(view)&&!busy)refreshCalendarBadges().catch(()=>{})},60000);
 function lessonCard(l){
 const paid=l.paid_at?tr('Paid','Payé'):tr('Unpaid','Non payé'),locked=receiptLocked(l);
 let a='<article class="ams-card"><div class="row"><div><span class="ams-pill">'+E(statusText(l))+'</span><h3>'+E(l.title)+'</h3><small>'+E((T?l.student_name+' · ':'')+fmt(l.starts_at)+' · '+l.duration+' min')+'</small></div><div><b>'+euro(l.amount_cents)+'</b><br><small>'+E(paid)+'</small></div></div>';
 if(l.payment_due_at&&!l.paid_at)a+='<p class="muted">'+E(tr('Payment due: ','Paiement avant : ')+fmt(l.payment_due_at))+'</p>';
 if(l.paid_at)a+='<p class="muted">'+E(tr('Payment received: ','Paiement reçu : ')+fmt(l.paid_at)+' · '+(l.payment_method||''))+'</p>';
 if(l.status==='reserved')a+=validMeet(l)?'<a class="btn" href="'+E(T?l.meet_url:warmupURL(l))+'"'+(T?' target="_blank" rel="noopener noreferrer"':'')+'>'+tr('Open Google Meet','Rejoindre le cours')+'</a>':'<p class="muted">'+tr('Google Meet link not assigned.','Lien Google Meet en attente.')+'</p>';else if(['completed','absent'].includes(l.status))a+=btn(tr('Classroom archive','Archives du cours'),'room',l.id,true);
 if(T){
  if(window.LACalendar&&calRelevant(l))a+='<p class="muted" data-cal-lesson="'+E(l.id)+'" role="status">'+E(calBadge(l))+'</p>'+(calFuture(l)?btn('Sync Calendar / invitation','calendar-sync',l.id,true):'');
  if(l.status==='reserved')a+=btn(l.meet_url?'Edit Google Meet link':'Set Google Meet link','meet',l.id,true)+(!l.meet_url?'<small class="muted"> No meeting link assigned.</small>':'');
  if(l.status==='reserved')a+='<p class="muted">'+(l.email_sent_at?'Reservation email accepted by Gmail · '+E(fmt(l.email_sent_at)):'Reservation email not yet confirmed sent')+'</p>'+btn(l.email_sent_at?'Review resend':'Send reservation email','reservation-email',l.id,true);
  if(l.status==='reserved')a+=(new Date(l.starts_at)<=new Date()?btn('Complete','status-completed',l.id)+btn('Absent','status-absent',l.id,true):'')+(!l.paid_at?btn('Cancel','status-cancelled',l.id,true):'');
  if(!locked){a+=btn('Edit class','edit',l.id,true);if(!l.paid_at)a+=btn('Delete class','remove',l.id,true);if(l.paid_at)a+=btn('Correct payment','correct-payment',l.id,true)+btn('Void erroneous payment','void-payment',l.id,true)}
  else a+='<p class="muted">Issued receipt · financial record locked</p>';
  if(['reserved','completed'].includes(l.status)&&!l.paid_at&&l.amount_cents>0)a+=btn('Confirm payment','pay',l.id);
 }
 if(l.notes)a+='<details><summary>'+tr('Lesson notes','Notes de cours')+'</summary><p class="ams-pre">'+E(l.notes)+'</p>'+btn(tr('Download notes','Télécharger les notes'),'notes-download',l.id,true)+'</details>';
 if(T)a+=btn(l.notes?'Edit notes':'Add notes','notes',l.id,true)+(l.notes?btn('Review email','notes-email',l.id,true):'');
 return a+'</article>';
}
const meetFields=l=>'<label>Google Meet room link<input name="meet_url" type="url" value="'+E(l?.meet_url||'')+'" placeholder="https://meet.google.com/abc-defg-hij"></label>'+btn('Create Google Meet room','make-meet','',true)+'<small class="ams-meet-status" role="status">Or paste an existing Meet link. New room creation requires Google Meet API access.</small>';
const notifyField='<label class="ams-check"><input name="notify" type="checkbox" checked> Send the branded reservation email to the student’s registered address</label>';
const reasonField='<label>Reason for change (private audit log)<input name="reason" maxlength="500" minlength="3" required></label>';
function overview(){
 const lessons=data.lessons,up=lessons.filter(l=>l.status==='reserved').sort((a,b)=>new Date(a.starts_at)-new Date(b.starts_at)), hw=data.homework;
 return heading(tr('Academy overview','Votre apprentissage'))+calendarPanel()+(T?'<p><a class="btn secondary" target="_blank" rel="noopener noreferrer" href="classroom-check.html">Classroom readiness test</a></p>':'')+(T?'<div class="ams-stats">'+stat('Reserved classes',up.length)+stat('Completed classes',lessons.filter(l=>l.status==='completed').length)+stat('Confirmed revenue',euro(lessons.filter(l=>l.paid_at).reduce((s,l)=>s+l.amount_cents,0)))+stat('Awaiting review',hw.filter(h=>h.submission&&!h.submission.released_at).length)+'</div>':rings(data))+'<h3 class="ams-subheading">'+tr('Next classes','Prochains cours')+'</h3>'+(up.slice(0,4).map(lessonCard).join('')||empty(tr('No reserved classes.','Aucun cours réservé.')))+'<h3 class="ams-subheading">'+tr('Homework','Devoirs')+'</h3>'+(hw.slice(0,4).map(homeworkCard).join('')||empty(tr('No homework assigned.','Aucun devoir attribué.')));
}
function reservations(){
 const list=data.lessons.filter(l=>(!profileFilter||l.email===profileFilter)&&monthOf(l.starts_at)===month).sort((a,b)=>new Date(a.starts_at)-new Date(b.starts_at));
 return heading(profileFilter?'Reservations · '+((selectedStudent||[]).find(s=>s.email?.toLowerCase()===profileFilter)?.name||profileFilter):tr('Class Reservation Centre','Calendrier des cours'),tr('Schedules are shown in Europe/Paris time.','Horaires affichés en heure de Paris.'))+calendarPanel()+(T&&window.LAHistoryScanner?'<div class="ams-panel"><h3>Historical class scanner</h3><p>Scan class records or Superprof screenshots and review past lessons before importing.</p>'+btn('Scan historical classes','scan-history',profileFilter||'',true)+(window.LAPhoneScan?btn('Scan with phone / review drafts','phone-scan',profileFilter||''):'')+'</div>':'')+(T?'<details class="ams-panel" open><summary>Reserve a class</summary><form data-form="reserve">'+studentSelect()+'<label>Class title<input name="title" maxlength="200" value="English lesson" required></label><div class="ams-fields"><label>Date and time (Paris)<input name="starts_at" type="datetime-local" required></label><label>Duration (minutes)<input name="duration" type="number" min="15" max="480" step="15" value="60" required></label><label>Hourly rate (EUR)<input name="rate" type="number" min="0" max="1000" step="0.01" required></label><label>Weekly occurrences<input name="repeats" type="number" min="1" max="12" value="1" required></label></div><label>Payment due date and time (optional, Paris)<input name="payment_due_at" type="datetime-local"></label><small>For weekly classes, each due date repeats weekly.</small>'+meetFields(null)+calendarField()+notifyField+'<button>Review & reserve class</button></form></details>':'')+'<label class="ams-month">'+tr('Calendar month','Mois du calendrier')+'<input id="ams-month" type="month" value="'+E(month)+'"></label>'+calendar(list)+(list.map(lessonCard).join('')||empty(tr('No classes this month.','Aucun cours ce mois-ci.')));
}
function calendar(list){
 const [y,m]=month.split('-').map(Number);if(!y||!m)return '';
 const first=new Date(Date.UTC(y,m-1,1)),offset=(first.getUTCDay()+6)%7,days=new Date(Date.UTC(y,m,0)).getUTCDate();
 return '<div class="ams-calendar">'+(T?['Mon','Tue','Wed','Thu','Fri','Sat','Sun']:['Lun','Mar','Mer','Jeu','Ven','Sam','Dim']).map(x=>'<small>'+x+'</small>').join('')+Array.from({length:offset},()=>'<div></div>').join('')+Array.from({length:days},(_,i)=>{const d=String(i+1).padStart(2,'0'),n=list.filter(l=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',day:'2-digit'}).format(new Date(l.starts_at))===d).length;return '<div class="ams-day '+(n?'has-class':'')+'"><b>'+(i+1)+'</b>'+(n?'<span>'+n+'</span>':'')+'</div>'}).join('')+'</div>';
}
function finance(){
 const l=data.lessons, paid=l.filter(x=>x.paid_at), outstanding=l.filter(x=>x.status==='completed'&&!x.paid_at), scheduled=l.filter(x=>x.status==='reserved'&&!x.paid_at),sum=a=>a.reduce((s,x)=>s+x.amount_cents,0);
 return heading(tr('Finance Centre','Mes paiements'),tr('Confirmed payments only; future reservations are not revenue.','Seuls les paiements confirmés sont comptabilisés.'))+(T?'<div class="ams-panel"><h3>Payment confirmations</h3><p>Confirm a received amount against one or several classes for the same student. New confirmations from 23 December (Paris) create a numbered acknowledgment; Gmail sends it when connected.</p>'+btn('Confirm multiple classes','payment-batch')+' <a class="secondary" href="livingstone-pay-sandbox.html" target="_blank" rel="noopener noreferrer">Livingstone Pay · Test only</a></div>':'')+ackArchive()+'<div class="ams-stats">'+stat(tr('Total confirmed payments','Total payé'),euro(sum(paid)))+stat(tr('Received this month','Payé ce mois'),euro(sum(paid.filter(x=>monthOf(x.paid_at)===nowMonth()))))+stat(tr('Completed, unpaid','Cours terminés à régler'),euro(sum(outstanding)))+stat(tr('Reserved, unpaid','Cours réservés à régler'),euro(sum(scheduled)))+'</div><h3 class="ams-subheading">'+tr('Completed and unpaid','Cours à régler')+'</h3>'+(outstanding.map(lessonCard).join('')||empty(tr('No outstanding completed classes.','Aucun solde pour les cours terminés.')))+'<h3 class="ams-subheading">'+tr('Payment history','Historique des paiements')+'</h3>'+(paid.map(lessonCard).join('')||empty(tr('No confirmed payments.','Aucun paiement confirmé.')));
}
function ackArchive(){
 const list=data.acks;
 if(!Array.isArray(list))return '<div class="ams-panel"><small>'+tr('Payment acknowledgments are temporarily unavailable. Existing payments and monthly receipts are unchanged.','Confirmations de paiement temporairement indisponibles. Les reçus mensuels restent accessibles.')+'</small></div>';
 return '<h3 class="ams-subheading">'+tr('Payment acknowledgments','Confirmations de paiement')+'</h3>'+ (list.length?list.map(ackCard).join(''):empty(tr('No new payment acknowledgments yet. The feature starts 23 December (Paris).','Aucune confirmation de paiement pour le moment.')));
}
function ackCard(a){
 const status=a.invalidated_at?tr('Corrected / voided — review','Paiement corrigé / annulé'):({pending:tr('Email pending','Confirmation disponible'),sending:tr('Email sending / check if interrupted','Confirmation disponible'),sent:tr('Email accepted by Gmail','Confirmation envoyée'),review:tr('Check Gmail Sent before retrying','Confirmation disponible'),voided:tr('Voided','Annulé')}[a.status]||a.status);
 return '<article class="ams-card"><div class="row"><div><h3>'+E(T?a.student_name:tr('Payment acknowledgment','Confirmation de paiement'))+'</h3><small>'+E(a.number)+' · '+E(fmt(a.paid_at))+'</small></div><strong>'+euro(a.total_cents)+'</strong></div><p>'+E(a.items.length+' '+tr('lesson(s) · ','cours · ')+status)+'</p>'+(T&&a.error_reason?'<p class="muted">'+E(a.error_reason)+'</p>':'')+(!a.invalidated_at?btn(tr('Download acknowledgment PDF','Télécharger la confirmation'),'ack-pdf',a.id,true):'')+(T&&!a.invalidated_at&&a.status==='pending'?btn('Send pending email','ack-send',a.id):'')+(T&&!a.invalidated_at&&['sending','review'].includes(a.status)&&!a.sent_at?btn('I checked Gmail Sent — retry','ack-retry',a.id,true):'')+'</article>';
}
async function ackPDF(a){
 LAPaymentAck.validateReceipt(a);
 return receiptPDF({acknowledgment:true,number:a.number,issued_at:a.created_at,period:monthOf(a.paid_at),student_name:a.student_name,payer:'',email:a.email,items:a.items,total_cents:a.total_cents,paid_at:a.paid_at,method:a.method});
}
function receiptCard(r){
 return '<article class="ams-card"><div class="row"><div><h3>'+E(T?r.student_name:r.period.slice(0,7))+'</h3><small>'+E(r.period.slice(0,7)+' · '+r.number)+'</small></div><strong>'+euro(r.total_cents)+'</strong></div><p>'+r.items.length+' '+tr('paid classes','cours payés')+' · '+E(day.format(new Date(r.issued_at)))+'</p><div class="row">'+btn(tr('View receipt','Voir le reçu'),'receipt-view',r.id)+btn(tr('Download PDF','Télécharger PDF'),'receipt-pdf',r.id,true)+btn(tr('Open PDF / Print','Ouvrir PDF / Imprimer'),'receipt-print',r.id,true)+(T?btn('Review email / Resend','receipt-email',r.id,true):'')+'</div></article>';
}
function archiveList(){
 const list=data.receipts.filter(r=>(!T||!archiveEmail||r.email===archiveEmail)&&(!archiveMonth||r.period.slice(0,7)===archiveMonth)).sort((a,b)=>b.period.localeCompare(a.period)||new Date(b.issued_at)-new Date(a.issued_at));
 return '<p class="muted">'+E(list.length+' '+tr('issued receipt(s)','reçu(s) émis'))+'</p>'+(list.map(receiptCard).join('')||empty(tr('No issued receipts match these filters.','Aucun reçu ne correspond aux filtres.')));
}
function receipts(){
 const students=[...new Map(data.receipts.map(r=>[r.email,r.student_name])).entries()].sort((a,b)=>a[1].localeCompare(b[1]));
 return heading(tr('Monthly receipts','Mes reçus'),tr('Find issued receipts or review completed, paid lessons for a new receipt.','Consultez vos reçus officiels.'))+ackArchive()+'<h3 class="ams-subheading">'+tr('Issued receipts archive','Archives des reçus')+'</h3><div class="ams-panel"><div class="ams-fields">'+(T?'<label>Filter by student<select id="ams-archive-email"><option value="">All students</option>'+students.map(([email,name])=>'<option value="'+E(email)+'"'+(email===archiveEmail?' selected':'')+'>'+E(name)+'</option>').join('')+'</select></label>':'')+'<label>'+tr('Filter by lesson month','Filtrer par mois')+'<input type="month" id="ams-archive-month" value="'+E(archiveMonth)+'"></label></div>'+btn(tr('Clear filters','Effacer les filtres'),'receipt-clear','',true)+'</div><div id="ams-receipt-archive">'+archiveList()+'</div>'+(T?'<h3 class="ams-subheading">Issue a new receipt</h3><form class="ams-panel" data-form="receipt">'+studentSelect()+'<label>Lesson month<input name="period" type="month" value="'+E(nowMonth())+'" required></label><label>Parent / payer (optional)<input name="payer" maxlength="200"></label><label>Billing address (optional)<textarea name="address" maxlength="500" rows="2"></textarea></label><button>Review eligible classes</button></form>':'');
}
function receiptDetails(r){
 return '<div class="row"><div><h3>'+E(r.student_name)+'</h3><p>'+E(r.number)+'</p></div><strong>'+euro(r.total_cents)+'</strong></div><p>'+E(tr('Period: ','Période : ')+r.period.slice(0,7)+' · '+tr('Issued: ','Émis : ')+day.format(new Date(r.issued_at)))+'</p><p>'+E(tr('Payer: ','Payeur : ')+(r.payer||'—'))+'</p>'+(r.address?'<p>'+E(r.address)+'</p>':'')+'<h3>'+tr('Paid classes','Cours payés')+'</h3>'+r.items.map(l=>'<div class="row"><span>'+E(day.format(new Date(l.starts_at))+' · '+l.title+' · '+l.duration+' min')+'</span><b>'+euro(l.amount_cents)+'</b></div>').join('')+'<hr><p><strong>'+E(tr('Total paid: ','Total réglé : ')+euro(r.total_cents))+'</strong></p><p>'+tr('Balance for these lessons: €0.00','Solde de ces cours : 0,00 €')+'</p>'+btn(tr('Download PDF','Télécharger PDF'),'receipt-pdf',r.id)+btn(tr('Open PDF / Print','Ouvrir PDF / Imprimer'),'receipt-print',r.id,true)+(T?btn('Review email / Resend','receipt-email',r.id,true):'');
}
async function printReceipt(r){
 const w=window.open('','_blank');
 if(!w){const pdf=await receiptPDF(r);pdf.save(r.number+'.pdf');return}
 try{w.opener=null;w.document.title=tr('Preparing receipt','Préparation du reçu');w.document.body.textContent=tr('Preparing PDF…','Préparation du PDF…');const pdf=await receiptPDF(r),url=URL.createObjectURL(pdf.output('blob'));if(w.closed){URL.revokeObjectURL(url);return}w.location.replace(url);setTimeout(()=>URL.revokeObjectURL(url),600000)}
 catch(e){if(!w.closed)w.close();throw e}
}
function homeworkCard(h){
 let s=h.submission;
 return '<article class="ams-card"><div class="row"><div><h3>'+E(h.title)+'</h3><small>'+E((T?h.student_name+' · ':'')+(h.term?h.term+' · ':'')+tr('Due ','Pour le ')+fmt(h.due_at))+'</small></div><span class="ams-pill">'+E(s?(s.released_at?tr('Released','Note publiée'):tr('Submitted','Rendu')):tr('Assigned','À faire'))+'</span></div>'+(h.instructions?'<p class="ams-pre">'+E(h.instructions)+'</p>':'')+btn(tr('Download homework','Télécharger le devoir'),'hw-pdf',h.id,true)+(T?btn('Review email','hw-email',h.id,true):'')+(s?.released_at?'<p><strong>'+s.final_mark+' / 100</strong></p><p class="ams-pre">'+E(s.feedback)+'</p>':'')+(T&&s&&!s.released_at?btn('Review & release','hw-review',h.id):'')+(!T&&!s?btn('Faire le devoir','hw-submit',h.id):'')+(s?.attachment?btn(tr('Download submission','Télécharger le fichier rendu'),'hw-file',h.id,true):'')+'</article>';
}
function homework(){
 const h=data.homework;let html=heading(tr('Homework Centre','Mes devoirs'),tr('Exact-answer questions are marked automatically. Review every grade before releasing it.','Les notes sont publiées après validation du professeur.'));
 if(T)html+='<details class="ams-panel" open><summary>Assign homework</summary><form data-form="assign">'+studentSelect()+'<label>Title<input name="title" maxlength="200" required></label><div class="ams-fields"><label>Deadline (Paris)<input name="due_at" type="datetime-local" required></label><label>Term / academic period<input name="term" maxlength="80" placeholder="2026–2027 · Term 1"></label></div><label>Instructions for the student<textarea name="instructions" maxlength="40000" rows="5" required></textarea></label><label>Private marking rubric (teacher only)<textarea name="rubric" maxlength="40000" rows="3"></textarea></label><label>Online questions (one per line, question | exact answer)<textarea name="questions" rows="5" placeholder="What is the plural of child? | children"></textarea></label><small>Leave questions empty for file-only homework. Online questions carry equal weight; uploaded work is reviewed manually.</small><button>Assign homework</button></form></details>';
 if(!T){const released=h.filter(x=>x.submission?.released_at);const terms=[...new Set(released.map(x=>x.term||'Non classé'))];if(terms.length)html+='<div class="ams-stats">'+terms.map(t=>{const a=released.filter(x=>(x.term||'Non classé')===t);return stat('Moyenne devoirs · '+t,Math.round(a.reduce((n,x)=>n+x.submission.final_mark,0)/a.length)+' / 100')}).join('')+'</div>'}
 return html+(h.map(homeworkCard).join('')||empty(tr('No homework assigned.','Aucun devoir attribué.')));
}
function terms(){
 const scores=data.terms||[];
 const options=[...(home?.attempts||[]).filter(a=>a.released&&!a.practice&&a.submitted_at).map(a=>({key:'attempt|'+a.id,label:a.name+' · '+a.title+' · '+fmt(a.submitted_at)})),...(home?.legacy||[]).filter(a=>a.released&&a.submitted_at&&a.email).map(a=>({key:'legacy|'+a.id,label:a.student_name+' · English Progress Assessment · '+fmt(a.submitted_at)}))].map(a=>'<option value="'+E(a.key)+'">'+E(a.label)+'</option>').join('');
 const termList=[...new Set(data.homework.map(h=>h.term).filter(Boolean))].map(t=>'<option value="'+E(t)+'">'+E(t)+'</option>').join('');
 return heading(tr('Term & year results','Résultats du trimestre et de l’année'),tr('Combine an existing released exam with reviewed homework. The original exam mark remains intact.','La note globale combine l’examen publié et les devoirs validés. La note d’examen d’origine est conservée.'))+(T?'<form class="ams-panel" data-form="term-preview"><label>Published examination<select name="exam" required><option value="">Select examination</option>'+options+'</select></label><label>Academic period<select name="term" required><option value="">Select term assigned to homework</option>'+termList+'</select></label><label>Homework weight (%)<input name="homework_weight" type="number" min="1" max="99" required placeholder="e.g. 30"></label><small>The examination gets the remaining percentage. All homework in this academic period must be released first.</small><button>Calculate & review</button></form>':'')+(scores.map(r=>'<article class="ams-card"><div class="row"><div><h3>'+E((T?r.student_name+' · ':'')+r.term)+'</h3><small>'+E(r.exam_title)+'</small></div><div class="score">'+E(r.combined_percent)+' / 100</div></div><div class="ams-stats">'+stat(tr('Exam ('+(100-r.homework_weight)+'%)','Examen ('+(100-r.homework_weight)+'%)'),r.exam_percent+'%')+stat(tr('Homework ('+r.homework_weight+'%)','Devoirs ('+r.homework_weight+'%)'),r.homework_percent+'%')+'</div><p class="ams-pre">'+E(r.feedback)+'</p><small>'+E(tr('Released ','Publié le ')+fmt(r.released_at))+'</small></article>').join('')||empty(tr('No term results released.','Aucun résultat global publié.')));
}
function modal(title,body){document.getElementById('ams-dialog')?.remove();const d=document.createElement('dialog');d.id='ams-dialog';d.className='ams-dialog';d.innerHTML='<div class="row"><h2>'+E(title)+'</h2><button type="button" class="secondary" data-ams="close" aria-label="Close">×</button></div><p id="ams-dialog-error" role="alert" class="error"></p>'+body;document.body.appendChild(d);d.addEventListener('click',click);d.addEventListener('submit',submit);d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();return d}
const closeModal=()=>document.getElementById('ams-dialog')?.close();
function form(action,fields,id=''){return '<form data-form="'+action+'" data-id="'+E(id)+'">'+fields+'<button>'+tr('Save','Envoyer')+'</button></form>'}
function parisISO(s){
 if(!s)throw Error('Choose a date and time.');
 // Resolve local Paris civil time to a UTC instant, including seasonal offset.
 let initial=Date.parse(s+':00Z');if(!Number.isFinite(initial))throw Error('Invalid date.');
 const f=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 for(let i=0;i<3;i++){const z=f.format(new Date(initial)).replace(' ','T');const delta=Date.parse(s+':00Z')-Date.parse(z+':00Z');if(!delta)return new Date(initial).toISOString();initial+=delta}
 throw Error('This time is not available in Paris due to a clock change.');
}
function parisLocal(d){if(!d)return '';return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(d)).replace(' ','T')}
function defaultPaymentLocal(l){return l.paid_at?parisLocal(l.paid_at):parisLocal(new Date(l.starts_at)>new Date()?new Date().toISOString():l.starts_at).slice(0,10)+'T00:00'}
const methodOptions=m=>['Bank transfer','Cash','Card','Other'].map(x=>'<option'+(x===m?' selected':'')+'>'+E(x)+'</option>').join('');
function editFields(l){
 return '<label>Class title<input name="title" maxlength="200" value="'+E(l.title)+'" required></label><div class="ams-fields"><label>Date and time (Paris)<input type="datetime-local" name="starts_at" value="'+E(parisLocal(l.starts_at))+'" required></label><label>Duration (minutes)<input type="number" name="duration" min="15" max="480" value="'+l.duration+'" '+(l.paid_at?'readonly':'')+' required></label><label>Hourly rate (EUR)<input name="rate" type="number" min="0" max="1000" step=".01" value="'+(l.rate_cents/100).toFixed(2)+'" '+(l.paid_at?'readonly':'')+' required></label><label>Payment due (optional, Paris)<input type="datetime-local" name="payment_due_at" value="'+E(parisLocal(l.payment_due_at))+'"></label></div>'+meetFields(l)+reasonField+(l.status==='reserved'?calendarField()+notifyField:'');
}
async function launchClassroom(l,snapshot=data){
 if(l.status==='reserved'){if(!validMeet(l)){showNotice(tr('Assign a Google Meet link first.','Lien Google Meet en attente.'),true);return}location.assign(T?l.meet_url:warmupURL(l));return}
 if(!window.LAClassroom){showNotice('The classroom update has not loaded. Refresh the page.',true);return}
 closeModal();
 const homework=(snapshot?.homework||[]).filter(h=>h.email===l.email);
 await window.LAClassroom.open({lesson:l,homework,
  downloadNotes:async lesson=>(await notesPDF(lesson)).save('Livingstone_Academy_Notes.pdf'),
  downloadHomework:async h=>(await homeworkPDF(h)).save('Livingstone_Academy_Homework.pdf'),
  refreshHomework:async()=>{const updated=await rpc('home');return updated.homework.filter(h=>h.email===l.email)},
  submitHomework:!T?async(h,fd)=>{const answers=Object.fromEntries(h.questions.map((q,i)=>[i,fd.get('q'+i)||'']));let attachment=null;const file=fd.get('file');if(file?.size){if(file.size>5242880||!['application/pdf','image/jpeg','image/png','text/plain'].includes(file.type))throw Error('PDF, JPG, PNG ou TXT, 5 Mo maximum.');const {data:session}=await db.auth.getSession();const uid=session.session?.user.id;if(!uid)throw Error('Connectez-vous à nouveau.');attachment=uid+'/'+h.id+'/'+crypto.randomUUID()+'-'+file.name.replace(/[^a-zA-Z0-9_.-]/g,'_');const {error}=await db.storage.from('la-ams-homework').upload(attachment,file,{upsert:false});if(error)throw error}await rpc('submit',{id:h.id,answers,attachment});const updated=await rpc('home');return updated.homework.filter(h=>h.email===l.email)}:undefined,
  reviewHomework:T?async(h,v)=>{await rpc('review',{id:h.id,...v});const updated=await rpc('home');return updated.homework.filter(h=>h.email===l.email)}:undefined,
  saveMeet:T?async meet_url=>{await rpc('meet',{id:l.id,meet_url});l.meet_url=meet_url}:undefined,
  saveNotes:T?async notes=>{await rpc('notes',{id:l.id,notes})}:undefined,
  assignHomework:T?async v=>{const questions=(v.questions||'').split(/\r?\n/).filter(x=>x.trim()).map(x=>{const j=x.lastIndexOf('|');if(j<1||!x.slice(j+1).trim())throw Error('Each online question requires a | and an expected answer.');return {prompt:x.slice(0,j).trim(),answer:x.slice(j+1).trim()}});await rpc('assign',{email:l.email,title:v.title,instructions:v.instructions,due_at:parisISO(v.due_at),term:v.term,questions});const updated=await rpc('home');return updated.homework.filter(h=>h.email===l.email)}:undefined,
  onClose:()=>{if(view==='ams'||view==='studentRecord')refresh('').catch(e=>showNotice(e.message,true))}
 });
}
function createMeetRoom(b){
 if(!T||!userProfile?.teacher)return;
 const f=b.closest('form'),status=f?.querySelector('.ams-meet-status'),input=f?.querySelector('[name=meet_url]');
 if(!status||!input)return;
 const id=typeof laGmailClientId==='function'?laGmailClientId():'';
 if(!id||!window.google?.accounts?.oauth2){status.textContent='Connect Google using the Communication Centre OAuth setup first, or paste a meeting link.';return}
 const scopes='https://www.googleapis.com/auth/meetings.space.created https://www.googleapis.com/auth/userinfo.email';
 b.disabled=true;status.textContent='Authorise Google Meet using the official Academy account…';
 const done=m=>{b.disabled=false;status.textContent=m};
 try{
  const client=google.accounts.oauth2.initTokenClient({client_id:id,scope:scopes,login_hint:LA_GMAIL_SENDER,include_granted_scopes:false,error_callback:()=>done('Google authorisation was not completed.'),callback:async response=>{
   try{
    if(response.error||!response.access_token||!google.accounts.oauth2.hasGrantedAllScopes(response,...scopes.split(' ')))throw Error('Google Meet permission was not granted.');
    const headers={Authorization:'Bearer '+response.access_token};
    const u=await fetch('https://www.googleapis.com/oauth2/v2/userinfo',{headers,cache:'no-store'}),info=await u.json();
    if(!u.ok||String(info.email||'').toLowerCase()!==LA_GMAIL_SENDER||info.verified_email!==true)throw Error('Authorise the official Academy Google account only.');
    if(!f.isConnected||!['ams','studentRecord'].includes(view)||!userProfile?.teacher)throw Error('Class form closed. Try again.');
    const result=await fetch('https://meet.googleapis.com/v2/spaces',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:'{}',cache:'no-store'}),room=await result.json();
    if(!result.ok||!validMeet({meet_url:room.meetingUri}))throw Error('Google Meet could not create the room. Check that the Meet API is enabled and the OAuth account is authorised.');
    input.value=room.meetingUri;done('Google Meet room created. Save the class to assign it.');
   }catch(e){done(e.message)}
  }});
  client.requestAccessToken({prompt:'consent'});
 }catch(e){done(e.message)}
}
function historyCalendarBackup(records){
 if(!T||!userProfile?.teacher||!window.LAHistoryScanner)return Promise.reject(Error('Teacher account required.'));
 const id=typeof laGmailClientId==='function'?laGmailClientId():'';
 if(!id||!window.google?.accounts?.oauth2)return Promise.reject(Error('Connect the official Academy Google account in Communication Centre first, or use the .ics backup.'));
 const scopes='https://www.googleapis.com/auth/calendar.events.owned https://www.googleapis.com/auth/userinfo.email';
 return new Promise((resolve,reject)=>{try{
 const client=google.accounts.oauth2.initTokenClient({client_id:id,scope:scopes,login_hint:LA_GMAIL_SENDER,include_granted_scopes:false,error_callback:()=>reject(Error('Google Calendar authorization was not completed.')),callback:async response=>{try{
 if(response.error||!response.access_token||!google.accounts.oauth2.hasGrantedAllScopes(response,...scopes.split(' ')))throw Error('Google Calendar permission was not granted.');
 const r=await fetch('https://www.googleapis.com/oauth2/v2/userinfo',{headers:{Authorization:'Bearer '+response.access_token},cache:'no-store'}),info=await r.json();
 if(!r.ok||String(info.email||'').toLowerCase()!==LA_GMAIL_SENDER||info.verified_email!==true)throw Error('Authorize the official Academy Google account only.');
 if(!userProfile?.teacher)throw Error('Teacher session ended.');
 resolve(await window.LAHistoryScanner.syncGoogle(records,response.access_token));
 }catch(e){reject(e)}}});client.requestAccessToken({prompt:'consent'});
 }catch(e){reject(e)}});
}
function reservationMessage(list,update=false){
 const l=list[0],plural=list.length>1;
 return {type:'reservation',reservationMonth:monthOf(l.starts_at),reservationLinks:list.map(x=>({title:x.title+' — '+fmt(x.starts_at),meet_url:x.meet_url})),student:{name:l.student_name,email:l.email},recipient:l.email,record:null,selected:new Set(),files:[],generated:new Map(),subject:'Livingstone Academy | '+(update?'Modification de cours':'Confirmation de réservation'),title:update?'Votre réservation a été modifiée':plural?'Vos cours sont réservés':'Votre cours est réservé',body:'Bonjour '+l.student_name+',\n\n'+(update?'Votre réservation a été mise à jour :':plural?'Vos cours d’anglais ont été réservés :':'Votre cours d’anglais a été réservé :')+'\n\n'+list.map(x=>'• '+x.title+' — '+fmt(x.starts_at)+' ('+x.duration+' min)').join('\n')+'\n\nCliquez sur « Rejoindre le cours », répondez aux trois petites questions en anglais, puis accédez à Google Meet. Aucun identifiant Livingstone Academy n’est nécessaire. À très bientôt !'};
}
async function recordReservationEmail(list,messageId){await rpc('mail_sent',{ids:list.map(x=>x.id),email:list[0].email,message_id:messageId});if(view==='ams')await refresh('Reservation email accepted by Gmail.')}
function composeReservation(list,update=false){
 const st=reservationMessage(list,update);
 laOpenMail('reservation',st.student);
 for(const [key,value] of Object.entries({'la-mail-subject':st.subject,'la-mail-heading':st.title,'la-mail-body':st.body})){const field=document.getElementById(key);field.value=value;field.dispatchEvent(new Event('input'))}
 document.getElementById('la-mail-to').readOnly=true;document.getElementById('la-mail-type').disabled=true;document.getElementById('la-mail-name').readOnly=true;
 laMailState.reservationMonth=st.reservationMonth;laMailState.reservationLinks=st.reservationLinks;laMailState.reservationLocked=true;laMailState.reservationBase={subject:st.subject,title:st.title,body:st.body};laMailState.refreshSuggestions?.();laMailState.onSent=id=>recordReservationEmail(list,id);laMailRenderPreview();
}
async function notifyReservations(list,update=false){
 if(!list?.length)return;
 if(list.some(l=>!validMeet(l))){showNotice('Class saved. No reservation email sent: assign a valid Google Meet link to every class, then use Send reservation email.',true);return}
 if(!/^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\]+$/.test(list[0].email)||list.some(l=>l.email!==list[0].email)){showNotice('Class saved. Invalid registered recipient; email not sent.',true);return}
 if(typeof laGmailReady!=='function'||!laGmailReady()){showNotice('Class saved. Connect Gmail in the email preview to send the reservation.',true);if(typeof laOpenMail==='function')composeReservation(list,update);return}
 showNotice('Reservation saved. Sending the official confirmation email…');
 try{
  const st=reservationMessage(list,update),blob=await laMailBuildEML(st,[],await laLogo(),true),messageId=await laGmailSend(blob);
  try{await recordReservationEmail(list,messageId)}catch(e){showNotice('Gmail accepted the email, but the delivery log failed. Check Sent; do not resend automatically.',true)}
 }catch(e){showNotice('Class saved. Email not confirmed: '+e.message+' Check Gmail Sent before retrying.',true)}
}
async function refresh(message=''){
 const context=taskContext||{screen:app.firstElementChild,session:LAUI.session(),dialog:$('dialog'),tab};
 if(context.session!==LAUI.session())return false;
 const value=await cacheAMS(true);
 if(context.session!==LAUI.session())return false;
 if((view==='ams'||view==='studentRecord')&&context.screen===app.firstElementChild&&context.tab===tab&&context.dialog===$('dialog')){
  data=value;closeModal();if(view==='ams')render();else renderProfile();showNotice(message);return true;
 }
 if(message&&context.session===LAUI.session())msg.textContent=message+' '+tr('Refresh the current view if needed.','Actualisez la page si nécessaire.');
 return false;
}
async function task(fn){
 if(busy){const message=tr('Another action is still running. Please wait before saving again.','Une opération est en cours. Patientez avant de réessayer.');const target=$('dialog-error');if(target)target.textContent=message;else showNotice(message,true);return}
 const context={screen:app.firstElementChild,session:LAUI.session(),dialog:$('dialog'),tab};
 taskContext=context;busy=true;
 try{await fn()}catch(e){if(context.session===LAUI.session()){const target=context.dialog?.isConnected?context.dialog.querySelector('#ams-dialog-error'):null;if(target)target.textContent=e.message;else if(context.screen===app.firstElementChild)showNotice(e.message,true);else msg.textContent=e.message}}
 finally{if(taskContext===context){busy=false;taskContext=null}}
}
async function change(e){if(T&&e.target.name==='starts_at'&&e.target.form?.dataset.form==='reserve'){const due=e.target.form.elements.payment_due_at;if(due&&!due.dataset.manual)due.value=e.target.value?e.target.value.slice(0,10)+'T00:00':'';}if(T&&e.target.name==='payment_due_at'&&e.target.form?.dataset.form==='reserve'){e.target.dataset.manual='1';}if(e.target.id==='ams-archive-email'||e.target.id==='ams-archive-month'){if(e.target.id==='ams-archive-email')archiveEmail=e.target.value;else archiveMonth=e.target.value;const target=$('receipt-archive');if(target)target.innerHTML=archiveList();return}if(e.target.id==='ams-month'){month=e.target.value;render()}if(e.target.id==='ams-note-file'&&e.target.files[0]){try{if(e.target.files[0].size>40000)throw Error('Text file exceeds 40 KB.');$('note-text').value=await e.target.files[0].text()}catch(x){$('dialog-error').textContent=x.message}}}
async function openPhoneScanner(initialEmail=''){
 if(!T||!userProfile?.teacher||!window.LAPhoneScan)return;
 try{const snapshot=await rpc('home');if(snapshot.teacher!==true)throw Error('Teacher account required.');
 const students=[...new Map((selectedStudent||[]).filter(s=>s.email).map(s=>[s.email.toLowerCase(),s])).values()];
 window.LAPhoneScan.open({client:db,students,initialEmail:initialEmail.toLowerCase(),existing:snapshot.lessons,refresh:()=>refresh('Reservations updated from reviewed scan.'),confirm:LAConfirm});
 }catch(e){err(e);}
}
function paymentBatch(){
 const eligible=data.lessons.filter(l=>['reserved','completed'].includes(l.status)&&!l.paid_at&&l.amount_cents>0).sort((a,b)=>new Date(a.starts_at)-new Date(b.starts_at));
 if(!eligible.length){modal('Confirm multiple classes',empty('No unpaid eligible classes.'));return;}
 const people=[...new Map(eligible.map(l=>[l.email,l.student_name])).entries()];
 const d=modal('Confirm multiple classes','<p>Select the existing lessons covered by one actual payment. Select only one student. No payment will be collected by the website.</p>'+form('payment-batch','<label>Student<select name="batch_student">'+people.map(([email,name])=>'<option value="'+E(email)+'">'+E(name)+' · '+E(email)+'</option>').join('')+'</select></label><div id="ams-batch-lessons" class="ams-panel"></div><p><strong>Selected total: <span id="ams-batch-total">0,00 €</span></strong></p><label>Actual received amount (EUR)<input name="actual_amount" type="number" min=".01" step=".01" required></label><label>Received date and time (Paris)<input name="paid_at" type="datetime-local" value="'+E(parisLocal(new Date().toISOString()).slice(0,10)+'T00:00')+'" required></label><label>Method<select name="method">'+methodOptions('Bank transfer')+'</select></label><label>Payment reference (optional)<input name="reference" maxlength="150"></label><label class="ams-check"><input type="checkbox" required> I confirm these actual funds have been received. The acknowledgment will go to the registered account email from 23 December (Paris).</label>'));
 const f=d.querySelector('form'),list=d.querySelector('#ams-batch-lessons'),total=d.querySelector('#ams-batch-total');
 function sum(){const ids=new Set(new FormData(f).getAll('lesson_id'));total.textContent=euro(eligible.filter(l=>ids.has(l.id)).reduce((n,l)=>n+l.amount_cents,0))}
 function draw(){list.innerHTML=eligible.filter(l=>l.email===f.elements.batch_student.value).map(l=>'<label class="ams-check"><input type="checkbox" name="lesson_id" value="'+E(l.id)+'"> '+E(l.title+' · '+fmt(l.starts_at)+' · '+euro(l.amount_cents))+'</label>').join('');sum()}
 f.addEventListener('change',e=>{if(e.target.name==='batch_student'){draw();f.elements.actual_amount.value='';}else sum()});draw();
}
function click(e){const b=e.target.closest('[data-ams]');if(b)LAUI.click(b,()=>handleClick(b))}
async function handleClick(b){
 const action=b.dataset.ams,id=b.dataset.id,l=data?.lessons.find(x=>x.id===id),r=data?.receipts.find(x=>x.id===id),h=data?.homework.find(x=>x.id===id);
 if(action==='close'){closeModal();return}
 if(action==='back'){closeModal();if(returnProfile!==null){const i=returnProfile;returnProfile=null;profileFilter=null;studentRecord(i);window.scrollTo(0,0)}else backHome();return}
 if(action==='tab'){tab=id;render();return}
 if(action==='receipt-clear'){archiveEmail='';archiveMonth='';render();return}
 if(action==='payment-batch'&&T){paymentBatch();return}
 if(action==='ack-pdf'){const a=data?.acks?.find(x=>x.id===id);if(a)await task(async()=>{(await ackPDF(a)).save(a.number+'.pdf')});return}
 if((action==='ack-send'||action==='ack-retry')&&T){await task(async()=>{const a=data?.acks?.find(x=>x.id===id);if(!a||a.invalidated_at)return;
 if(action==='ack-retry'){if(!await LAConfirm('Have you checked Gmail Sent?',{detail:'Search the exact acknowledgment number '+a.number+' in the official Gmail Sent folder. Retry only if it was not sent; otherwise leave this record for review.'}))return;await LAPaymentAck.rpc('requeue',{id,confirmed_not_sent:true});}
 const out=await LAPaymentAck.send(id,ackPDF);await refresh(out.message);
 });return}
 if(action==='receipt-view'&&r){modal(tr('Official payment receipt','Reçu de paiement officiel'),receiptDetails(r));return}
 if(action==='receipt-print'&&r){await task(()=>printReceipt(r));return}
 if(action==='calendar-connect'&&T&&window.LACalendar){
  if(LACalendar.ready()){LACalendar.disconnect();paintCalendar();showNotice('Google Calendar disconnected. Existing events remain in Google Calendar.');return}
  const old=b.textContent;try{b.disabled=true;b.textContent='Authorizing Google Calendar…';await LACalendar.connect();paintCalendar();showNotice('Google Calendar connected. New reservations can synchronize automatically.');await refreshCalendarBadges(true)}catch(e){showNotice(e.message,true);const target=b.closest('form')?.querySelector('[data-cal-connection]');if(target)target.textContent=e.message;else b.textContent=old}finally{if(b.isConnected){b.disabled=false;b.textContent=LACalendar.ready()?'Disconnect Google Calendar':'Connect Google Calendar'}}return;
 }
 if(action==='calendar-refresh'&&T&&window.LACalendar){if(!LACalendar.ready()){showNotice('Connect Google Calendar first.',true);return}showNotice('Checking Calendar invitations…');await refreshCalendarBadges(true);showNotice('Calendar responses checked. The status shown on each class is from Google Calendar.');return}
 if(action==='calendar-sync'&&T&&l&&window.LACalendar){
  if(!LACalendar.ready()){showNotice('Connect Google Calendar first.',true);return}
  if(!calFuture(l)){showNotice('Only upcoming reserved lessons can be invited.',true);return}
  if(!await LAConfirm('Synchronize this Google Calendar invitation?',{detail:l.title+' · '+fmt(l.starts_at)+'\nRegistered recipient: '+l.email+'\nGoogle Calendar may send an invitation or update. The branded email remains a separate action.'}))return;
  await task(async()=>{try{await LACalendar.sync(l,(id,meet_url)=>rpc('meet',{id,meet_url}));await refresh('Google Calendar synchronized. Meeting link and attendee invitation checked.')}catch(e){paintCalendar();showNotice(e.message,true)}});return
 }
 if(action==='refresh'){await task(()=>refresh(''));return}
 if(action==='phone-scan'&&T){await openPhoneScanner(id||profileFilter||'');return}
 if(action==='scan-history'&&T&&userProfile?.teacher&&window.LAHistoryScanner){const students=[...new Map((selectedStudent||[]).filter(s=>s.email).map(s=>[s.email.toLowerCase(),s])).values()];window.LAHistoryScanner.open({students,email:id||profileFilter||'',existing:data?.lessons||[],rpc,refresh:()=>refresh('Historical reservation records refreshed.'),confirm:LAConfirm,calendarBackup:historyCalendarBackup,phoneScan:window.LAPhoneScan?openPhoneScanner:null});return}
 if(action==='make-meet'){createMeetRoom(b);return}
 if(action==='room'&&l){await launchClassroom(l);return}
 if(action==='reservation-email'&&l){composeReservation([l],!!l.email_sent_at);return}
 if(action==='edit'&&l){modal('Edit class',form('edit',editFields(l),id));return}
 if(action==='remove'&&l){modal('Delete class','<p>'+E(l.student_name+' · '+l.title+' · '+fmt(l.starts_at))+'</p><p>This class will disappear from the student calendar and finance centre. The private audit record is retained. If synchronized, connect Google Calendar before deletion to cancel the linked invitation; otherwise cancel it manually.</p>'+form('remove',reasonField+'<label class="ams-check"><input type="checkbox" required> Confirm deletion of this unpaid class</label>',id));return}
 if(action==='void-payment'&&l){modal('Void erroneous payment','<p>'+E(l.student_name+' · '+l.title+' · '+euro(l.amount_cents))+'</p><p>Only use this for a payment recorded by mistake. This does not refund money. The old payment is retained in the private audit log.</p>'+form('void_payment',reasonField+'<label class="ams-check"><input type="checkbox" required> This payment was entered in error</label>',id));return}
 if((action==='pay'||action==='correct-payment')&&l){const correcting=action==='correct-payment';modal(correcting?'Correct payment':'Confirm payment','<p>'+E(l.student_name)+' · '+euro(l.amount_cents)+'</p><p>'+(correcting?'Record the actual time funds were received.':'The class date (or today for a future class) at 00:00 Paris is prefilled. Enter the actual received time. New confirmations from 23 December send a branded acknowledgment to the registered account email when Gmail is connected.')+'</p>'+form(correcting?'correct_payment':'pay','<label>Payment date and time (Paris)<input name="paid_at" type="datetime-local" value="'+E(defaultPaymentLocal(l))+'" required></label><label>Method<select name="method">'+methodOptions(l.payment_method)+'</select></label><label>Reference (optional)<input name="reference" maxlength="150" value="'+E(l.payment_reference||'')+'"></label>'+(correcting?reasonField:'')+'<label class="ams-check"><input type="checkbox" required> I confirm the actual payment details</label>',id));return}
 if(action.startsWith('status-')&&l){const status=action.slice(7),cancelCalendar=T&&status==='cancelled'&&l.status==='reserved'&&window.LACalendar;if(await LAConfirm('Mark this class as '+status+'?',{detail:l.title+' · '+l.student_name+'\n'+fmt(l.starts_at)+(cancelCalendar?'\nIf this class was synchronized, connect Calendar before canceling to notify its guest. Otherwise cancel the Calendar event manually.':'')}))await task(async()=>{await rpc('status',{id,status});let message='Class updated.';if(cancelCalendar){try{if(LACalendar.ready()){if(await LACalendar.cancel(l))message+=' Calendar invitation canceled.'}else message+=' Calendar not connected; cancel any linked event manually.'}catch(e){message+=' Calendar cancellation not confirmed: '+e.message}}await refresh(message)});return}
 if(action==='meet'&&l){modal('Google Meet link',form('meet',meetFields(l),id));return}
 if(action==='notes'&&l){const d=modal('Lesson notes',form('notes','<label>Notes<textarea id="ams-note-text" name="notes" maxlength="40000" rows="10">'+E(l.notes)+'</textarea></label><label>Import a text file<input id="ams-note-file" type="file" accept=".txt,text/plain"></label>',id));d.addEventListener('change',change);return}
 if(action==='hw-submit'&&h){modal(h.title,form('hw-submit','<p class="ams-pre">'+E(h.instructions)+'</p>'+h.questions.map((q,i)=>'<label>'+E((i+1)+'. '+q.prompt)+'<textarea name="q'+i+'" rows="2" maxlength="3000" required></textarea></label>').join('')+'<label>Fichier de devoir (PDF, JPG, PNG ou TXT · 5 Mo maximum)<input name="file" type="file" accept=".pdf,.jpg,.jpeg,.png,.txt" '+(!h.questions.length?'required':'')+'></label><p>Le professeur vérifiera le devoir avant de publier votre note.</p>',id));return}
 if(action==='hw-review'&&h){const s=h.submission;modal('Review homework','<p>'+E(h.student_name)+' · '+E(h.title)+'</p><p>Suggested online mark: '+E(s.suggested??'Manual assessment required')+'</p>'+(h.rubric?'<details open><summary>Private marking rubric</summary><p class="ams-pre">'+E(h.rubric)+'</p></details>':'')+h.questions.map((q,i)=>'<div class="ams-panel"><b>'+E(q.prompt)+'</b><p>Student: '+E(s.answers[i]||'—')+'</p><p>Expected: '+E(q.answer)+'</p></div>').join('')+(s.attachment?btn('Download uploaded homework','hw-file',id,true):'')+form('review','<label>Final mark / 100<input name="mark" type="number" min="0" max="100" value="'+E(s.final_mark??s.suggested??'')+'" required></label><label>Teacher feedback<textarea name="feedback" maxlength="4000" rows="5" required>'+E(s.feedback||'')+'</textarea></label><label class="ams-check"><input name="release" type="checkbox"> Release this grade to the student</label>',id));return}
 await task(async()=>{
  if(action==='receipt-pdf'&&r){(await receiptPDF(r)).save(r.number+'.pdf')}
  else if(action==='receipt-email'&&r&&T){const pdf=await receiptPDF(r);closeModal();emailDraft(r.email,r.student_name,'Reçu de paiement · '+r.period.slice(0,7),'Reçu de paiement','Bonjour,\n\nVeuillez trouver ci-joint le reçu des cours d’anglais terminés et réglés pour la période '+r.period.slice(0,7)+'. Montant reçu : '+euro(r.total_cents)+'.\n\nMerci pour votre confiance.',pdf,r.number+'.pdf')}
  else if(action==='notes-download'&&l){(await notesPDF(l)).save('Livingstone_Academy_Notes.pdf')}
  else if(action==='notes-email'&&l){const pdf=await notesPDF(l);const assignments=data.homework.filter(h=>h.email===l.email&&!h.submission);emailDraft(l.email,l.student_name,'Notes du cours · '+l.title,'Notes de cours','Bonjour,\n\nVoici les notes de votre cours. Retrouvez vos devoirs dans votre espace élève : '+location.origin+location.pathname.replace('teacher.html','student.html'),pdf,'Livingstone_Academy_Notes.pdf');for(const a of assignments.slice(0,10)){const doc=await homeworkPDF(a);laMailState.files.push(new File([doc.output('blob')],'Homework_'+a.id.slice(0,8)+'.pdf',{type:'application/pdf'}))}laMailAttachments();laMailRenderPreview()}
  else if(action==='hw-pdf'&&h){(await homeworkPDF(h)).save('Livingstone_Academy_Homework.pdf')}
  else if(action==='hw-email'&&h){emailDraft(h.email,h.student_name,'Devoir · '+h.title,'Nouveau devoir','Bonjour,\n\nVeuillez trouver votre devoir en pièce jointe. Date limite : '+fmt(h.due_at)+'. Vous pouvez répondre en ligne ou déposer votre travail dans votre espace élève : '+location.origin+location.pathname.replace('teacher.html','student.html'),await homeworkPDF(h),'Livingstone_Academy_Homework.pdf')}
  else if(action==='hw-file'&&h?.submission?.attachment){const {data:blob,error}=await db.storage.from('la-ams-homework').download(h.submission.attachment);if(error)throw error;const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=h.submission.attachment.split('/').pop();a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
 });
}
function submit(e){const f=e.target.closest('form[data-form]');if(!f)return;e.preventDefault();LAUI.click(e.submitter||f.querySelector('button:not([type=button])'),()=>handleSubmit(f))}
async function handleSubmit(f){
 const action=f.dataset.form,id=f.dataset.id,fd=new FormData(f),v=Object.fromEntries(fd);await task(async()=>{
 if(action==='reserve'||action==='edit'){const starts=parisISO(v.starts_at),duration=Number(v.duration),repeats=Number(v.repeats||1);
   const previous=action==='edit'?data.lessons.find(x=>x.id===id):null;
   const syncWanted=T&&window.LACalendar&&fd.has('calendar_sync')&&(action==='reserve'||previous?.status==='reserved');
   const anyUpcoming=Date.parse(starts)+(repeats-1)*7*86400000>Date.now();
   if(syncWanted&&previous&&calFuture(previous)&&!anyUpcoming)throw Error('This change moves an upcoming class into the past. Untick Calendar synchronization and review its existing invitation manually.');
   if(syncWanted&&anyUpcoming&&!LACalendar.ready())throw Error('Connect Google Calendar in this form first, or untick Calendar synchronization to save without an invitation.');
   if(syncWanted&&anyUpcoming&&v.meet_url&&!validMeet({meet_url:v.meet_url}))throw Error('Enter a valid Google Meet link or leave it blank for Calendar to create one.');
  if(action==='reserve'&&window.LAUpgrade){
   const slots=LAUpgrade.reservationSlots(v.starts_at,duration,repeats,parisISO);
   const conflicts=LAUpgrade.conflicts(slots,data.lessons);
   if(conflicts.length)throw Error('Overlapping reservation(s): '+conflicts.map(l=>l.title+' · '+fmt(l.starts_at)).join('; ')+'. Change the time before saving.');
   if(!await LAConfirm('Reserve '+slots.length+' class(es)?',{detail:slots.map(s=>fmt(s.start)+' · '+duration+' min').join(' | ')+' · '+euro(Math.round(Number(v.rate)*100*duration/60))+' per class. '+(fd.has('notify')?'Reservation email will be prepared.':'No reservation email requested.')+(syncWanted&&anyUpcoming?' Google Calendar invitations will be sent to the registered account.':' No Google Calendar invitation requested.')}))return;
  }
  const result=await rpc(action,{...v,id,starts_at:starts,duration,rate_cents:Math.round(Number(v.rate)*100),repeats,payment_due_at:v.payment_due_at?parisISO(v.payment_due_at):null});month=monthOf(result.lessons[0].starts_at);
   const lessons=result.lessons,errors=[];let synced=0;
   if(syncWanted){for(let i=0;i<lessons.length;i++){const lesson=lessons[i];if(!calFuture(lesson))continue;try{lessons[i]=await LACalendar.sync(lesson,(id,meet_url)=>rpc('meet',{id,meet_url}),previous);synced++}catch(e){errors.push(lesson.title+': '+e.message)}}}
   const base=action==='edit'?'Class updated.':'Reservation saved.';
   const message=base+(synced?' '+synced+' Google Calendar invitation(s) synchronized.':'')+(errors.length?' Calendar sync not confirmed: '+errors.join(' | ')+' Use Sync Calendar / invitation on the saved class. Branded email was not sent.':'')+(!syncWanted&&previous&&calFuture(previous)?' Calendar was not synchronized; check any existing invitation manually.':'');
   const stillHere=await refresh(message);if(stillHere&&errors.length){showNotice(message,true);return}if(stillHere&&fd.has('notify')){const upcoming=syncWanted?lessons.filter(calFuture):lessons;if(upcoming.length)await notifyReservations(upcoming,action==='edit')}
  }
 else if(action==='pay'||action==='payment-batch'){
  const l=data.lessons.find(x=>x.id===id),ids=action==='pay'?[id]:fd.getAll('lesson_id');
  if(!ids.length||action==='pay'&&!l)throw Error('Select the class payment.');
  const amount=action==='pay'?l.amount_cents:Math.round(Number(v.actual_amount)*100);
  if(!Number.isSafeInteger(amount)||amount<=0)throw Error('Enter the actual received amount.');
  const result=await LAPaymentAck.rpc('confirm',{ids,amount_cents:amount,method:v.method,reference:v.reference,paid_at:parisISO(v.paid_at)});
  const out=await LAPaymentAck.send(result.ack_id,ackPDF);await refresh(out.message);
 }
 else if(action==='correct_payment'){await rpc(action,{id,method:v.method,reference:v.reference,paid_at:parisISO(v.paid_at),reason:v.reason});await refresh('Payment corrected. Any earlier acknowledgment is flagged for review.')}
 else if(action==='remove'||action==='void_payment'){const old=data.lessons.find(l=>l.id===id);await rpc(action,{id,reason:v.reason});let message=action==='remove'?'Class deleted.':'Erroneous payment voided; finance updated.';if(T&&action==='remove'&&old?.status==='reserved'&&window.LACalendar){try{if(LACalendar.ready()){if(await LACalendar.cancel(old))message+=' Calendar invitation canceled.'}else message+=' Calendar not connected; cancel any linked event manually.'}catch(e){message+=' Calendar cancellation not confirmed: '+e.message}}await refresh(message)}
 else if(action==='meet'||action==='notes'){await rpc(action,{id,...v});await refresh('Saved.')}
 else if(action==='receipt'){
  const already=new Set(data.receipts.flatMap(r=>r.items.map(i=>i.id))),ls=data.lessons.filter(l=>l.email===v.email&&l.status==='completed'&&l.paid_at&&monthOf(l.starts_at)===v.period&&!already.has(l.id));
  if(!ls.length){const existing=data.receipts.filter(r=>r.email===v.email&&r.period.slice(0,7)===v.period);if(existing.length){modal('Existing issued receipts','<p>These paid classes already have official receipts. No duplicate will be issued.</p>'+existing.map(receiptCard).join(''));return}showNotice('No completed and paid classes eligible for a receipt in this month.',true);return}
  const total=ls.reduce((s,l)=>s+l.amount_cents,0);modal('Review monthly receipt','<p>'+E(ls[0].student_name)+' · '+E(v.period)+'</p>'+ls.map(l=>'<div class="row"><span>'+E(day.format(new Date(l.starts_at))+' · '+l.title+' · '+l.duration+' min')+'</span><b>'+euro(l.amount_cents)+'</b></div>').join('')+'<hr><h3>Total paid: '+euro(total)+'</h3><p>Issuance creates an official numbered record and makes the PDF available in the student account. It does not send email yet.</p>'+form('issue','<input type="hidden" name="email" value="'+E(v.email)+'"><input type="hidden" name="period" value="'+E(v.period)+'"><input type="hidden" name="payer" value="'+E(v.payer)+'"><input type="hidden" name="address" value="'+E(v.address)+'"><label class="ams-check"><input type="checkbox" required> I approve this receipt.</label>'));
 }
 else if(action==='issue'){await rpc('receipt',{...v,period:v.period+'-01'});await refresh('Official receipt issued. Review the email when ready.')}
 else if(action==='assign'){const questions=v.questions.split(/\r?\n/).filter(x=>x.trim()).map(x=>{const j=x.lastIndexOf('|');if(j<1||!x.slice(j+1).trim())throw Error('Each question needs a | and an expected answer.');return{prompt:x.slice(0,j).trim(),answer:x.slice(j+1).trim()}});await rpc('assign',{...v,due_at:parisISO(v.due_at),questions});await refresh('Homework assigned. Review email to notify the student.')}
 else if(action==='hw-submit'){
  const h=data.homework.find(h=>h.id===id),answers=Object.fromEntries(h.questions.map((q,i)=>[i,v['q'+i]||'']));let attachment=null;
  const file=fd.get('file');if(file?.size){if(file.size>5242880||!['application/pdf','image/jpeg','image/png','text/plain'].includes(file.type))throw Error('Fichier non accepté. PDF, JPG, PNG ou TXT, 5 Mo maximum.');const {data:session}=await db.auth.getSession();const uid=session.session?.user.id;if(!uid)throw Error('Sign in again.');attachment=uid+'/'+id+'/'+crypto.randomUUID()+'-'+file.name.replace(/[^a-zA-Z0-9_.-]/g,'_');const {error}=await db.storage.from('la-ams-homework').upload(attachment,file,{upsert:false});if(error)throw error}
  await rpc('submit',{id,answers,attachment});await refresh('Devoir rendu. La note sera publiée après validation.');
 }
 else if(action==='term-preview'){
 const [exam_kind,exam_id]=v.exam.split('|');const payload={exam_kind,exam_id,term:v.term,homework_weight:Number(v.homework_weight)};const r=await termRPC('preview',payload);modal('Review term result','<p>'+E(r.student_name+' · '+r.term+' · '+r.exam_title)+'</p><div class="ams-stats">'+stat('Exam · '+(100-r.homework_weight)+'%',r.exam_percent+'%')+stat('Homework · '+r.homework_weight+'%',r.homework_percent+'%')+stat('Combined result',r.combined_percent+' / 100')+'</div><p>'+r.homework_count+' graded assignments included.</p>'+form('term-release',Object.entries(payload).map(([k,v])=>'<input type="hidden" name="'+E(k)+'" value="'+E(v)+'">').join('')+'<label>Teacher review<textarea name="feedback" rows="4" maxlength="4000" required></textarea></label><label class="ams-check"><input type="checkbox" required> I approve release of this combined result.</label>'));
 }
 else if(action==='term-release'){await termRPC('release',{...v,homework_weight:Number(v.homework_weight)});await refresh('Term result released.')}
 else if(action==='review'){await rpc('review',{id,mark:Number(v.mark),feedback:v.feedback,release:fd.has('release')});await refresh(fd.has('release')?'Grade released.':'Review saved as draft.')}
 });
}
async function notesPDF(l){return laBrandedPDF({title:'Notes de cours',subtitle:fmt(l.starts_at),student:l.student_name,blocks:[{heading:l.title,lines:[l.notes]}],save:false})}
async function homeworkPDF(h){return laBrandedPDF({title:'Devoir / Homework',student:h.student_name,subtitle:h.term||'English programme',blocks:[{heading:h.title,lines:['Date limite : '+fmt(h.due_at),h.instructions]},...h.questions.map((q,i)=>({heading:(i+1)+'. '+q.prompt,answerLines:2}))],save:false})}
async function receiptPDF(r){
 const logo=await laLogo(),d=new window.jspdf.jsPDF({unit:'mm',format:'a4'}),C=LA_COLORS;let y;
 const text=(s,x,z,size=10,bold=false,align='left')=>{d.setTextColor(...C.navy);d.setFont('helvetica',bold?'bold':'normal');d.setFontSize(size);d.text(String(s),x,z,{align})};
 const header=()=>{d.setFillColor(...C.navy);d.rect(0,0,210,38,'F');d.setFillColor(...C.gold);d.rect(0,38,210,1,'F');d.addImage(logo,'PNG',14,6,25,25);d.setTextColor(...C.white);d.setFont('times','bold');d.setFontSize(14);d.text('LIVINGSTONE ACADEMY',46,14);d.setFontSize(19);d.text(r.acknowledgment?'CONFIRMATION DE PAIEMENT':'REÇU DE PAIEMENT',46,24);d.setFont('helvetica','normal');d.setFontSize(9);d.text('hellolivingstoneacademy@gmail.com',46,31);y=48};
 const line=(s,bold=false)=>{d.setFontSize(10);for(const part of d.splitTextToSize(String(s),180)){if(y>272){d.addPage();header()}text(part,15,y,10,bold);y+=5.5}};
 const tableHead=()=>{d.setFillColor(...C.cream);d.rect(15,y-4,180,9,'F');text('Date / Cours',17,y+1,9,true);text('Durée',131,y+1,9,true,'right');text('P.U. EUR',159,y+1,9,true,'right');text('Total EUR',193,y+1,9,true,'right');y+=11};
 d.setProperties({title:(r.acknowledgment?'Confirmation de paiement ':'Reçu de paiement ')+r.number,author:'Livingstone Academy'});header();line('Référence : '+r.number,true);line('Émis le : '+day.format(new Date(r.issued_at)));if(r.acknowledgment){line('Paiement reçu : '+fmt(r.paid_at));line('Mode : '+({'Bank transfer':'Virement bancaire',Cash:'Espèces',Card:'Carte',Other:'Autre'}[r.method]||r.method));}else line('Période : '+r.period.slice(0,7));line('Élève : '+r.student_name,true);if(!r.acknowledgment)line('Payeur : '+r.payer);line('Email : '+r.email);if(r.address)line('Adresse : '+r.address);y+=5;tableHead();
 const amount=c=>(c/100).toFixed(2).replace('.',',');
 for(const l of r.items){const title=d.splitTextToSize(day.format(new Date(l.starts_at))+' · '+l.title+(r.acknowledgment?(l.status==='completed'?' · terminé':' · prépayé'):'') ,103),height=Math.max(11,title.length*5+3);if(y+height>262){d.addPage();header();tableHead()}title.forEach((s,i)=>text(s,17,y+i*5,9));text(String(l.duration)+' min',131,y,9,false,'right');text(amount(l.rate_cents),159,y,9,false,'right');text(amount(l.amount_cents),193,y,9,false,'right');y+=height;d.setDrawColor(...C.line);d.line(15,y-4,195,y-4)}
 if(y>240){d.addPage();header()}y+=6;line('Total réglé : '+amount(r.total_cents)+' EUR',true);line('Solde de ces cours : 0,00 EUR');line('Statut : PAYÉ',true);if(r.acknowledgment)line('Confirmation du règlement uniquement. Les cours terminés et réglés figurent ensuite sur le reçu mensuel, sans nouveau débit.');y+=4;line('Merci pour votre confiance.');line('Livingstone Mwakisha · Administration');
 for(let i=1;i<=d.getNumberOfPages();i++){d.setPage(i);d.setDrawColor(...C.gold);d.line(15,283,195,283);text('LIVINGSTONE ACADEMY · DOCUMENT DE PAIEMENT',15,289,8);text(i+' / '+d.getNumberOfPages(),195,289,8,false,'right')}
 return d;
}
function emailDraft(email,name,subject,title,body,pdf,filename){
 if(!T||typeof laOpenMail!=='function')throw Error('Communication Centre unavailable.');
 laOpenMail('general',{email,name});const d=document.getElementById('la-mail-dialog');
 for(const [key,value] of Object.entries({'la-mail-subject':subject,'la-mail-heading':title,'la-mail-body':body})){const field=document.getElementById(key);field.value=value;field.dispatchEvent(new Event('input'))}
 document.getElementById('la-mail-to').readOnly=true;document.getElementById('la-mail-type').disabled=true;document.getElementById('la-mail-name').readOnly=true;
 laMailState.files.push(new File([pdf.output('blob')],filename,{type:'application/pdf'}));laMailAttachments();laMailRenderPreview();
}
})();


