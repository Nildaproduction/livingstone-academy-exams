/* Additive private Replay and Assurance Centre. No privileged credentials in browser. */
(() => {
'use strict';
const teacher=role==='teacher', release=Date.parse('2026-12-25T00:00:00+01:00');
const logo='assets/livingstone-monogram.png';
const el=(tag,txt,cls)=>{const x=document.createElement(tag);if(txt!=null)x.textContent=String(txt);if(cls)x.className=cls;return x};
const button=(label,fn,secondary=false)=>{const b=el('button',label,secondary?'secondary':'');b.type='button';b.onclick=()=>LAUI.action(b,async()=>{b.disabled=true;try{await fn()}catch(e){alertBox(e.message||'Action failed.')}finally{b.disabled=false}});return b};
const euro=n=>new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}).format(Number(n||0)/100);
const fmt=t=>new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',dateStyle:'medium',timeStyle:'short'}).format(new Date(t));
const metric=(label,value)=>{const x=el('div',null,'la-intel-metric');x.append(el('small',label),el('strong',value??'—'));return x};
const rpc=async(action,data={})=>{const r=await db.rpc('la_assurance_portal',{p_action:action,p_data:data});if(r.error)throw Error(r.error.message);return r.data};
function modal(title){const d=el('dialog',null,'la-intel-dialog'),row=el('div',null,'la-intel-row'),h=el('div',null,'la-intel-row'),img=el('img',null,'la-ui-emblem');img.src=logo;img.alt='Livingstone Academy';h.append(img,el('h2',title));row.append(h,button('Close / Fermer',()=>d.close(),true));const body=el('div');d.append(row,body);document.body.append(d);d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();return {d,body}}
function alertBox(message){const {body}=modal('Livingstone Academy');body.append(el('p',message,'la-intel-status'))}
function download(name,data,type='application/json'){const url=URL.createObjectURL(new Blob([data],{type})),a=el('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)}
function liveCards(s,scope='student'){
 if(!s||!Object.keys(s).length)return [{eyebrow:'DIGITAL CAMPUS',value:'—',heading:'Portal data pending',detail:'Live figures become available after a reviewed edition is generated.',public:false}];
 const f=scope==='student',a=[];const c=(eyebrow,value,heading,detail)=>a.push({eyebrow,value:String(value),heading,detail,public:false});
 c('DIGITAL CAMPUS · 2026',s.completed??0,f?'Cours terminés dans le portail':'Completed lessons','Recorded portal lessons only; historical records are not added again.');
 c('LEARNING TIME',((s.minutes??0)/60).toLocaleString('fr-FR')+' h',f?'Temps enregistré':'Recorded teaching time','Completed portal classes; may overlap the reviewed archive.');
 c('CLASS RECORDS',s.recorded_lessons??0,f?'Cours enregistrés':'Reservations recorded','Completed: '+(s.completed??0)+' · Reserved: '+(s.reserved??0)+' · Absent: '+(s.absent??0)+' · Cancelled: '+(s.cancelled??0));
 c('HOMEWORK',s.homework??0,f?'Devoirs du portail':'Assignments recorded','Submissions: '+(s.submissions??0)+'. No imported off-platform homework is counted here.');
 if(s.attendance_percent!=null)c('ATTENDANCE',s.attendance_percent+'%',f?'Assiduité':'Attendance',''+(s.completed??0)+(f?' cours suivis · ':' completed · ')+(s.absent??0)+(f?' absences':' absences'));
 if(s.released_homework!=null)c('ACADEMIC ACTIVITY',s.released_homework,f?'Devoirs corrigés et publiés':'Homework results released',f?'Résultats validés par le professeur.':'Teacher-released results only.');
 if(s.released_exam_records!=null)c('ASSESSMENTS',s.released_exam_records,f?'Résultats d’évaluation publiés':'Released assessment records',f?'Les évaluations officielles du portail, hors entraînement.':'Official portal result records, excluding practice attempts.');
 if(f&&s.latest_exam_percent!=null)c('ACADEMIC PROGRESS',s.latest_exam_percent+'%', 'Dernière évaluation publiée','Résultat enregistré dans le portail. Les archives historiques restent distinctes.');
 if(s.released_term_results!=null)c('TERM RESULTS',s.released_term_results,f?'Bilans de période publiés':'Released term results',f?'Bilans validés par le professeur.':'Approved combined term result records.');
 if(f&&s.latest_term_percent!=null)c('TERM RESULTS',s.latest_term_percent+'%','Dernier bilan de période','Résultat combiné publié dans le portail.');
 if(!f){c('ACADEMY FINANCE',euro(s.received_cents),'Payments recorded','Confirmed portal payments: '+(s.recorded_payments??0)+'. Not bank-reconciled or total annual revenue.');c('FINANCE · RECEIPTS',euro(s.receipts_cents),'Official receipts issued',(s.receipts_count??0)+' receipt(s). Receipt amount is not additional revenue.');c('FINANCE · BALANCES',euro(s.outstanding_cents),'Completed classes unpaid','Recorded completed classes only. Expenses and profit are not available in this ledger.');c('CAMPUS COMMUNITY',s.roster_count??'—','Roster records','Portal profiles: '+(s.portal_profiles??'—')+'. Not a verified count of unique paying students.')}

 return a;
}
const avatarAssets=window.LA_REPLAY_AVATARS||{};
const avatarNames={crest:'Academy crest',a1:'Portrait 1',a2:'Portrait 2',a3:'Portrait 3',a4:'Portrait 4',a5:'Portrait 5',a6:'Portrait 6',community:'Academy community'};
const safeAvatar=id=>Object.hasOwn(avatarNames,id)&&(id==='crest'||id==='community'||avatarAssets[id])?id:'crest';
async function avatarRpc(action,scope,subject='',choice){
 const r=await db.rpc('la_replay_avatar',{p_action:action,p_data:{scope,subject,...(choice===undefined?{}:{choice})}});
 if(r.error)throw Error(r.error.message);return r.data;
}
function avatarPortrait(choice){
 const id=safeAvatar(choice),wrap=el('div',null,'la-avatar-portrait');
 if(id==='community'){wrap.className='la-avatar-community';for(const k of Object.keys(avatarAssets))wrap.append(avatarPortrait(k));return wrap}
 const pic=el('img',null,'la-avatar-image');pic.src=id==='crest'?logo:avatarAssets[id].src;
 pic.alt=id==='crest'?'Livingstone Academy crest':'Fictional Livingstone Academy uniform portrait';wrap.append(pic);
 if(id==='crest'){wrap.classList.add('la-avatar-crest');return wrap}
 const crest=el('img',null,'la-avatar-patch');crest.src=logo;crest.alt='Official Academy crest';
 crest.style.left=avatarAssets[id].x+'%';crest.style.top=avatarAssets[id].y+'%';wrap.append(crest);return wrap;
}
async function avatarPoster(choice,share=false){
 const id=safeAvatar(choice),canvas=el('canvas');canvas.width=1080;canvas.height=1920;const ctx=canvas.getContext('2d');
 const g=ctx.createLinearGradient(0,0,1080,1920);g.addColorStop(0,'#0A2342');g.addColorStop(1,'#071424');
 ctx.fillStyle=g;ctx.fillRect(0,0,1080,1920);ctx.strokeStyle='#C7A247';ctx.lineWidth=3;ctx.strokeRect(55,55,970,1810);
 const load=async src=>{const img=new Image();img.src=src;await img.decode();return img};
 const crest=await load(logo);
 const write=(s,y,px,color)=>{ctx.textAlign='center';ctx.fillStyle=color;ctx.font='bold '+px+'px Georgia';ctx.fillText(s,540,y,920)};
 ctx.drawImage(crest,455,115,170,170);write('LIVINGSTONE ACADEMY',360,43,'#F8F3E6');write('ACADEMY REPLAY 2026',420,30,'#C7A247');
 async function draw(k,x,y,size){if(k==='crest'){ctx.drawImage(crest,x,y,size,size);return}const a=avatarAssets[k],pic=await load(a.src);ctx.drawImage(pic,x,y,size,size);const patch=size*.095;ctx.drawImage(crest,x+size*a.x/100-patch/2,y+size*a.y/100-patch/2,patch,patch)}
 if(id==='community'){const keys=Object.keys(avatarAssets);for(let i=0;i<keys.length;i++)await draw(keys[i],100+(i%3)*296,610+Math.floor(i/3)*310,288)}
 else {await draw(id,135,565,810);ctx.strokeStyle='#C7A247';ctx.strokeRect(135,565,810,810)}
 write(id==='community'?'OUR ACADEMY COMMUNITY':'ACADEMY UNIFORM COLLECTION',1520,42,'#F8F3E6');
 write('LEARN · GROW · ACHIEVE',1610,32,'#C7A247');
 write('FICTIONAL AVATAR · DIGITAL CAMPUS',1760,24,'#C7A247');
 const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw Error('Avatar export unavailable.');
 const file=new File([blob],'Livingstone-Academy-Replay-Avatar.png',{type:'image/png'});
 if(share&&navigator.canShare?.({files:[file]})&&navigator.share){try{await navigator.share({files:[file],title:'Livingstone Academy Replay 2026'});return}catch(e){if(e.name==='AbortError')return}}
 const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
async function avatarPicker(scope,subject='',onChange=()=>{}){
 const {d,body}=modal(teacher?'Academy uniform & avatars':'Mon avatar · Uniforme de l’Académie');
 const status=el('p','Loading avatar preferences…','la-intel-status');status.setAttribute('role','status');body.append(status);
 const data=await avatarRpc('get',scope,subject);if(!d.open)return;
 let selected=teacher?data.academy_choice:(data.personal_choice||'default'),saved=selected;
 const preview=el('div',null,'la-avatar-preview'),grid=el('div',null,'la-avatar-grid'),actions=el('div',null,'la-intel-tabs');
 const available=['crest',...Object.keys(avatarAssets),...(scope==='academy'?['community']:[]),...(!teacher?['default']:[])];
 const actual=()=>safeAvatar(selected==='default'?data.academy_choice:selected);
 const choices=[];
 status.textContent=teacher?(scope==='student'?'Choose the Academy’s default portrait. A student may personalize their own.':'Choose the appearance of this Replay edition.'):'Choisis un avatar fictif ou conserve celui de l’Académie. Aucun portrait réel n’est nécessaire.';
 if(teacher&&scope==='student'&&data.personal_choice)body.append(el('p','The student has selected their own avatar; it takes priority over the Academy default.'));
 if(!data.can_set)body.append(el('p','The Academy’s default is locked after the release date. Students may still customize their own appearance.'));
 body.append(preview,grid,actions);
 for(const id of available){
  const tile=button('',()=>{selected=id;renderChoice()},true);tile.className='secondary la-avatar-tile';tile.setAttribute('aria-label',id==='default'?'Use Academy selection':avatarNames[id]);tile.disabled=!data.can_set;
  const art=avatarPortrait(id==='default'?data.academy_choice:id);tile.append(art,el('span',id==='default'?(teacher?'Academy selection':'Choix de l’Académie'):avatarNames[id]));grid.append(tile);choices.push([id,tile])
 }
 const save=button(teacher?'Save avatar choice':'Enregistrer mon avatar',async()=>{
  if(selected===saved)return;const result=await avatarRpc('set',scope,subject,selected);saved=selected;status.textContent=teacher?'Avatar preference saved.':'Avatar enregistré.';onChange(result.choice);renderChoice();
 });
 const download=button(teacher?'Download avatar':'Télécharger mon avatar',()=>avatarPoster(actual()),true);
 const share=button(teacher?'Share avatar':'Partager mon avatar',()=>avatarPoster(actual(),true),true);
 actions.append(save,download,share);
 function renderChoice(){preview.replaceChildren(avatarPortrait(actual()));for(const [id,tile] of choices){tile.setAttribute('aria-pressed',String(id===selected));tile.classList.toggle('la-avatar-selected',id===selected);tile.disabled=!data.can_set}save.disabled=!data.can_set||selected===saved}
 renderChoice();
}

async function deck(rec,scope,subject=''){
 let currentAvatar='crest';try{currentAvatar=safeAvatar((await avatarRpc('get',scope,subject)).choice)}catch{}

 const {d,body}=modal('Academy Replay 2026'),cards=[{avatar:true,eyebrow:'ACADEMY REPLAY 2026',heading:scope==='academy'?'Our Academy community':scope==='teacher'?'My Academy identity':'Mon avatar de l’Académie'},...(rec.cards||[]),...liveCards(rec.live_stats||rec.stats,scope)];let i=0,playing=!matchMedia('(prefers-reduced-motion: reduce)').matches,timer;
 const stage=el('div',null,'la-replay-stage'),bar=el('div',null,'la-replay-progress'),fill=el('i'),label=el('small'),controls=el('div',null,'la-intel-row');bar.append(fill);
 const play=button(playing?'Pause':'Play',()=>{playing=!playing;play.textContent=playing?'Pause':'Play';schedule()},true);
 const theme=el('select');['navy','warm','ice'].forEach(x=>{const o=el('option',x);o.value=x;theme.append(o)});theme.onchange=()=>stage.dataset.style=theme.value;theme.setAttribute('aria-label','Replay theme');
 const next=()=>{if(i<cards.length-1){i++;render()}else{playing=false;play.textContent='Play';schedule()}};
 function schedule(){clearTimeout(timer);if(playing)timer=setTimeout(next,6500)}
 function render(){const c=cards[i],p=el('div',null,'la-replay-content'),img=el('img',null,'la-replay-logo');img.src=logo;img.alt='Livingstone Academy';if(c.avatar){p.classList.add('la-replay-avatar-cover');p.append(el('small',c.eyebrow),avatarPortrait(currentAvatar),el('h2',c.heading));}else{p.append(img,el('small',c.eyebrow),el('div',c.value,'la-replay-number'),el('h2',c.heading),el('p',c.detail));}stage.replaceChildren(p);stage.dataset.scene=String(i%4);label.textContent=(i+1)+' / '+cards.length;fill.style.width=((i+1)/cards.length*100)+'%';schedule()}
 async function cardImage(publicOnly=false){const c=cards[i];if(c.avatar){await avatarPoster(currentAvatar);return;}if(publicOnly){alertBox('Private academic and financial records cannot be shared publicly.');return;}const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1920;const ctx=canvas.getContext('2d'),g=ctx.createLinearGradient(0,0,1080,1920);g.addColorStop(0,theme.value==='warm'?'#5b4827':theme.value==='ice'?'#36556b':'#1e405a');g.addColorStop(1,'#071b2f');ctx.fillStyle=g;ctx.fillRect(0,0,1080,1920);ctx.strokeStyle='#cba45c';ctx.lineWidth=3;ctx.strokeRect(45,45,990,1830);ctx.textAlign='center';const text=(t,y,size,col,max=900)=>{ctx.font='bold '+size+'px Georgia';ctx.fillStyle=col;const words=String(t||'').split(/\s+/);let row='',lines=[];for(const w of words){if(ctx.measureText(row+' '+w).width>max&&row){lines.push(row);row=w}else row+=(row?' ':'')+w}lines.push(row);for(const [j,l] of lines.entries())ctx.fillText(l,540,y+j*size*1.3,max);return y+lines.length*size*1.3};const img=new Image();img.src=logo;await img.decode();ctx.drawImage(img,440,125,200,200);text('LIVINGSTONE ACADEMY',400,35,'#d4bc7d');text(c.eyebrow,520,31,'#d4bc7d');let y=text(c.value,730,c.value.length>12?70:124,'#f7e5ba');y=text(c.heading,y+95,60,'#fff4dc');text(c.detail,y+80,40,'#d4e3ee');text('ACADEMY REPLAY 2026 · PRIVATE',1750,29,'#d4bc7d');canvas.toBlob(blob=>{if(!blob)return;const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='Academy-Replay-2026-'+(i+1)+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500)},'image/png')}
 controls.append(button('Previous',()=>{i=Math.max(0,i-1);render()},true),play,button('Next',next),theme,button('Download private card',()=>cardImage()),button(teacher?'Choose avatar':'Personnaliser mon avatar',()=>{playing=false;play.textContent='Play';schedule();return avatarPicker(scope,subject,id=>{currentAvatar=safeAvatar(id);render()})},true),label);body.append(stage,bar,controls,el('p','Private review. No automatic public sharing of grades, earnings or identities.','la-intel-status'));d.addEventListener('close',()=>clearTimeout(timer));render();
}
function countdown(host,status,onRelease){const row=el('div',null,'la-intel-countdown'),target=Date.parse(status.release_at),skew=Date.parse(status.server_time)-Date.now();const cells=['JOURS','HEURES','MINUTES','SECONDES'].map(s=>{const x=el('div'),v=el('strong','00');x.append(v,el('small',s));row.append(x);return v});host.append(row);let interval;const tick=()=>{if(!host.isConnected){clearInterval(interval);return}const seconds=Math.max(0,Math.ceil((target-Date.now()-skew)/1000));[Math.floor(seconds/86400),Math.floor(seconds/3600)%24,Math.floor(seconds/60)%60,seconds%60].forEach((n,j)=>cells[j].textContent=String(n).padStart(2,'0'));if(!seconds){clearInterval(interval);onRelease()}};interval=setInterval(tick,1000);tick()}
async function studentPanel(host){let status;try{status=await rpc('student_status')}catch(e){host.append(el('p','Replay indisponible pour le moment.'));seasonalInboxButton(host);return}if(!host.isConnected)return;host.replaceChildren(el('div','ACADEMY REPLAY 2026','la-intel-kicker'),el('h2',status.generated?(status.released?'Ton année est prête !':'Disponible bientôt'):'Disponible bientôt'));seasonalInboxButton(host);host.append(button('Créer / choisir mon avatar',()=>avatarPicker('student'),true));if(!status.generated){host.append(el('p','Ton bilan est en préparation par le professeur.'));return}if(status.released){host.append(button('Découvrir mon Replay',()=>deck(status,'student')));return}host.append(el('p','Ouverture le 25 décembre à minuit, heure de Paris.'));countdown(host,status,()=>studentPanel(host))}
async function replayAuto(action,params){const r=await db.rpc('la_replay_auto',{p_action:action,p_data:params});if(r.error)throw Error(r.error.message);return r.data}
async function teacherReplay(scope,subject='',name=''){
 const {body}=modal((name||scope)+' · Academy Replay');
 const params={scope,subject},status=el('p','Preparing your Replay…','la-intel-status'),summary=el('p'),actions=el('div',null,'la-intel-tabs');
 body.append(status,summary,actions);
 const update=async()=>{
  const data=await replayAuto('preview',params),record=data.record;
  actions.replaceChildren(button('Academy uniform & avatars',()=>avatarPicker(scope,subject),true));
  if(record?.generated){
   status.textContent=record.frozen?'Replay frozen · 25 December 2026':'Replay generated · Ready for Christmas release';
   summary.textContent='Last snapshot: '+fmt(record.snapshot_at)+' (Paris). '+(record.frozen?'Annual edition is final.':'Portal metrics refresh every minute until 25 December, 00:00 Paris.');
   actions.append(button('View animated Replay',()=>deck(record,scope,subject)));
   if(!record.frozen)actions.append(button('Refresh portal metrics',async()=>{await rpc('refresh_replay',params);await update()},true));
   return;
  }
  if(data.closed){status.textContent='Replay generation closed';summary.textContent='The 2026 release deadline has passed.';return}
  const cards=data.cards||[];
  status.textContent=data.has_archive?'Ready to generate · Reviewed academic archive loaded':'Ready to generate · Portal records';
  summary.textContent=cards.length+' prepared story cards plus current portal statistics. '+(data.has_archive?'No file upload is needed. Academic portal records refresh automatically every minute until release. ':'No reviewed historical archive is available; this edition uses recorded portal activity. ')+'Release: 25 December 2026, 00:00 Paris.';
  actions.append(button('Preview animated Replay',()=>deck({cards,live_stats:data.live_stats},scope,subject),true),button('Generate Academic Replay',async()=>{
   if(!(await verifyChoice('Generate '+(name||scope)+' Replay? '+(scope==='student'?'The student countdown will begin now. ':'')+'The edition is locked at midnight Paris on 25 December.')))return;
   await replayAuto('generate',params);await update()
  }));
 };
 await update();
}
function studentReplayPicker(){
 const {d,body}=modal('Student Replays 2026');
 body.append(el('p','Select a student to preview or generate their personalized Replay.'));
 const students=(selectedStudent||[]).filter(s=>s.email).sort((a,b)=>String(a.name||a.email).localeCompare(String(b.name||b.email)));
 if(!students.length){body.append(el('p','No students available.'));return}
 for(const s of students){const card=el('div',null,'la-intel-row');card.append(el('strong',s.name||s.email),button('Open Replay',async()=>{d.close();await teacherReplay('student',s.email,s.name)}));body.append(card)}
}
function verifyChoice(message){return new Promise(resolve=>{const {d,body}=modal('Review before authorization');let yes=false;body.append(el('p',message),button('Yes, authorize',()=>{yes=true;d.close()}),button('No',()=>d.close(),true));d.addEventListener('close',()=>resolve(yes),{once:true})})}
const guides={
 receipt_review:['Missing official receipts','Open Finance / Receipts, compare the confirmed payment and its source, select only completed paid lessons not already on a receipt. Review before issuing. Never mark a payment twice.'],
 attendance_review:['Past reservation needs review','Open Reservations, locate the past lesson, verify actual attendance, then mark completed, absent or cancelled. Do not infer attendance from payment.'],
 security_review:['Security review','Inspect grants, row-level policies, authentication factors and access tests in a disposable environment. A grant count is only an indicator; it is not proof that data is exposed.'],
 code_error:['Investigate a reported code error','Reproduce in a test session, inspect the matching source file and line in GitHub, propose a minimal patch, test student and teacher flows, and submit a reviewable pull request.'],
 improvement_review:['Propose a system improvement','Write a precise change proposal, affected modules, risk, testing and rollback plan. Keep production unchanged until separately approved.']
};
async function totpFactors(){
 const r=await db.auth.mfa.listFactors();if(r.error)throw r.error;return r.data;
}
function otpInput(){
 const input=el('input');input.type='password';input.inputMode='numeric';input.maxLength=6;input.autocomplete='one-time-code';input.placeholder='6-digit authenticator code';input.setAttribute('aria-label','Six-digit authenticator code');return input;
}
function readOtp(input){const code=input.value.trim();input.value='';if(!/^\d{6}$/.test(code))throw Error('Enter exactly six digits.');return code}
async function authenticatorSetup(){
 if(!teacher)throw Error('Administrator access required.');
 const {d,body}=modal('Administrator security / Sécurité');
 const status=el('p','Checking authenticator status…','la-intel-status');status.setAttribute('role','status');body.append(status);
 const factors=await totpFactors();if(!d.open)return;
 if(factors.totp.some(f=>f.status==='verified')){
  status.textContent='Your authenticator is already verified. Use its rotating six-digit code when authorizing a review.';
  return;
 }
 const controls=el('div'),setup=el('div');body.append(controls,setup);
 status.textContent='Set up two-step verification once using your own authenticator app. This does not authorize an investigation or change financial data.';
 controls.append(el('p','Open an authenticator app on your phone. Scan the QR code, or enter the private setup key manually if you are using the same device.'));
 const pending=(factors.all||[]).filter(f=>f.factor_type==='totp'&&f.status==='unverified');
 if(pending.length){
  controls.append(el('p','An unfinished setup exists. Restarting will remove only incomplete, unverified authenticator enrollments.'));
  controls.append(button('Restart incomplete setup',async()=>{
   const current=await totpFactors();if(!d.open)return;
   if(current.totp.some(f=>f.status==='verified')){controls.replaceChildren();status.textContent='An authenticator is already verified. Close and reopen your review.';return}
   for(const factor of (current.all||[]).filter(f=>f.factor_type==='totp'&&f.status==='unverified')){
    const result=await db.auth.mfa.unenroll({factorId:factor.id});if(result.error)throw result.error;
   }
   if(d.open)await start();
  }));
 }else controls.append(button('Set up authenticator',start));
 async function start(){
  if(!d.open)return;
  const r=await db.auth.mfa.enroll({factorType:'totp',issuer:'Livingstone Academy'});if(r.error)throw r.error;
  if(!d.open)return;
  const factorId=r.data.id,totp=r.data.totp;
  controls.replaceChildren();status.textContent='Scan the QR code or enter the private setup key in your authenticator. Never share the QR code, setup key or verification codes.';
  if(typeof totp.qr_code==='string'&&totp.qr_code.startsWith('data:image/svg+xml')){
   const img=el('img');img.src=totp.qr_code;img.alt='Private authenticator setup QR code';img.style.cssText='display:block;width:min(220px,100%);height:auto;margin:16px auto;background:white;padding:10px;border-radius:12px;box-sizing:border-box';setup.append(img);
  }
  const details=el('details'),summary=el('summary','Enter a setup key manually (same phone)'),key=el('p',totp.secret,'la-intel-status');
  key.style.cssText='user-select:all;font-family:monospace';details.append(summary,el('p','Account: Livingstone Academy. Choose time-based codes in your authenticator app.'),key);
  const input=otpInput(),result=el('p');result.setAttribute('role','status');
  const confirm=button('Verify and enable authenticator',async()=>{
   const code=readOtp(input);cancel.disabled=true;result.textContent='';
   try{
    const verification=await db.auth.mfa.challengeAndVerify({factorId,code});if(verification.error)throw verification.error;
    if(!d.open)return;
    setup.replaceChildren();status.textContent='Authenticator enabled successfully. Close this screen, reopen your review and enter a fresh code to authorize it. No investigation has been authorized.';
   }catch(e){if(d.open)result.textContent='Verification not completed. Check the current code and try again.';}
   finally{cancel.disabled=false}
  });
  const cancel=button('Cancel this setup',async()=>{
   confirm.disabled=true;try{
    const current=await totpFactors();const pending=(current.all||[]).find(f=>f.id===factorId&&f.status==='unverified');
    if(pending){const response=await db.auth.mfa.unenroll({factorId});if(response.error)throw response.error;}
    if(d.open)d.close();
   }finally{confirm.disabled=false}
  },true);
  setup.append(details,el('p','Enter the current six-digit code from your authenticator to enable it.'),input,confirm,cancel,result);
  d.addEventListener('close',()=>{input.value='';setup.replaceChildren()},{once:true});
 }
}
async function requestRepair(finding,incident_id){
 const guide=guides[finding];if(!(await verifyChoice(guide[0]+'\n'+guide[1]+'\nAuthorization opens an investigation request only; no deployed code or financial data will change.')))return;
 const factors=await totpFactors(),factor=factors.totp.find(f=>f.status==='verified');
 if(!factor){await authenticatorSetup();return}
 const {d,body}=modal('Administrator authorization'),input=otpInput(),status=el('p');status.setAttribute('role','status');
 body.append(el('p','Enter a fresh code from your authenticator app.'),input,button('Verify and request repair',async()=>{
  const code=readOtp(input);status.textContent='';
  const r=await db.auth.mfa.challengeAndVerify({factorId:factor.id,code});
  if(r.error){status.textContent='Verification not completed. Enter a fresh code and try again.';return}
  if(!d.open)return;
  const result=await rpc('repair_request',{finding,incident_id:incident_id??null});d.close();alertBox('Request #'+result.id+' approved for investigation. Production unchanged. Export the report to review with ChatGPT/GitHub.');
 }),status);
 d.addEventListener('close',()=>{input.value=''},{once:true});
}
async function operations(){const {body}=modal('Academy Intelligence & Assurance Centre');const data=await rpc('operations'),a=data.audit,s=a.stats;body.append(el('p','Internal Auditor · Security Review · Incident Centre · Repair Academy','la-intel-kicker'));body.append(button('Administrator authenticator setup',authenticatorSetup,true));const grid=el('div',null,'la-intel-grid');grid.append(metric('Confirmed portal payments',euro(s.received_cents)),metric('Official receipts',euro(s.receipts_cents)),metric('Completed unpaid',euro(s.outstanding_cents)),metric('Paid without receipt',euro(a.unreceipted_cents)),metric('Past reserved',a.past_reserved),metric('Receipt mismatch',a.receipt_mismatch),metric('Duplicate time groups',a.duplicate_groups),metric('Private-table grant indicators',a.security_private_table_grants));body.append(grid,el('p',a.limitations,'la-intel-status'),el('h3','Recommendations & repair learning'));const findings=el('div',null,'la-intel-findings');for(const [key,g] of Object.entries(guides)){if(key==='code_error')continue;const x=el('article');x.append(el('h3',g[0]),el('p',g[1]),button('Request review / repair',()=>requestRepair(key),true));findings.append(x)}body.append(findings,el('h3','Future updates'));const future=el('article',null,'la-intel-panel');future.append(el('h3','Livingstone Connect'),el('p','Planned · Private communication for authorized Academy members only.'),el('p','Internal contact IDs, messaging, voice and video calls over Wi-Fi or mobile data, classroom groups, guardian permissions and offline message drafts. No eSIM, carrier service or real telephone numbers.'),el('p','Implementation requires separate approval, safeguarding checks and cost review.'));const roadmap=el('a','View planned update in GitHub');roadmap.href='https://github.com/Nildaproduction/livingstone-academy-exams/issues/8';roadmap.target='_blank';roadmap.rel='noopener noreferrer';future.append(roadmap);body.append(future,button('Open complete upgrade tracker',()=>window.LAUpgrade?.openRoadmap()),el('h3','Incident Centre'));for(const i of data.incidents){const x=el('article',null,'la-intel-panel');x.append(el('h3',i.asset+' · '+i.category),el('p','Line '+i.line_no+' · '+i.occurrences+' occurrence(s) · '+fmt(i.last_seen)+' Paris · '+i.status),button('Repair request',()=>requestRepair('code_error',i.id)));body.append(x)}if(!data.incidents.length)body.append(el('p','No browser incidents recorded. This does not prove that all systems are healthy.'));body.append(el('h3','Authorized requests'));for(const q of data.requests)body.append(el('p','#'+q.id+' · '+q.finding+' · '+q.status+' · '+fmt(q.created_at)));body.append(el('p','Notifications: manual review only. Scheduled Replay refresh requires an enabled and tested job. Automatic code execution is disabled.','la-intel-status'),button('Download private audit and incident report',()=>download('Academy-Assurance-Report.json',JSON.stringify(data,null,2))),button('Draft alert email',()=>{if(typeof laOpenMail!=='function')throw Error('Communication Centre unavailable.');laOpenMail('general',{name:'Livingstone Academy',email:'hellolivingstoneacademy@gmail.com'});for(const [id,v] of Object.entries({'la-mail-subject':'Academy Assurance — incident review','la-mail-heading':'Internal operational review','la-mail-body':'Review required: '+data.incidents.length+' recorded incidents. Access the private Assurance Centre for details.'})){const f=document.getElementById(id);if(f){f.value=v;f.dispatchEvent(new Event('input'))}}},true));const link=el('a','Review source in GitHub');link.href='https://github.com/Nildaproduction/livingstone-academy-exams';link.target='_blank';link.rel='noopener';body.append(link)}
async function seasonalRpc(action,data={}){
 const r=await db.rpc('la_seasonal_messages',{p_action:action,p_data:data});
 if(r.error)throw Error(r.error.message);return r.data;
}
function seasonalInboxButton(host){
 const label=teacher?'Academy messages':'Messages de l’Académie';
 const b=button(label,()=>seasonalInbox(refresh),true);host.append(b);
 let tick;async function refresh(){if(!b.isConnected){clearInterval(tick);return}try{const rows=await seasonalRpc('inbox');const unread=rows.filter(x=>!x.opened).length;b.textContent=label+(unread?' ('+unread+')':'')}catch{}}
 tick=setInterval(refresh,60000);refresh();
}
async function seasonalInbox(refresh=()=>{}){
 const {d,body}=modal(teacher?'Academy messages':'Messages de l’Académie');
 const rows=await seasonalRpc('inbox');if(!d.open)return;
 if(!rows.length){body.append(el('p',teacher?'No published messages yet.':'Aucun message publié pour le moment.'));return}
 for(const m of rows){
  const card=el('article',null,'la-intel-panel');card.append(el('h3',m.heading),el('p',m.subject),el('small',fmt(m.send_at)+' · Paris'),button(m.opened?(teacher?'Read again':'Relire'):(teacher?'Read message':'Lire le message'),async()=>{
   const full=await seasonalRpc('open',{key:m.key});if(!d.open)return;d.close();await refresh();seasonalMessage(full);
  }));body.append(card)
 }
}
function seasonalMessage(m){
 const {body}=modal(m.heading);const letter=el('div',null,'la-seasonal-letter'),masthead=el('div',null,'la-seasonal-masthead'),mark=el('img');mark.src=logo;mark.alt='Livingstone Academy';
 masthead.append(mark,el('strong','LIVINGSTONE ACADEMY'),el('small','Learn · Grow · Achieve'));
 letter.append(masthead,el('h2',m.heading),el('p',m.body,'la-seasonal-body'));
 if(m.includes_replay){
  if(m.replay_ready)letter.append(button(teacher?'Open my Academy Replay':'Découvrir mon Academy Replay',async()=>{if(teacher){await teacherReplay('teacher','','Teacher');return}const status=await rpc('student_status');if(status.generated&&status.released)await deck(status,'student');else alertBox('Votre Replay n’est pas encore disponible.');}));
  else letter.append(el('p',teacher?'Your Replay is not available yet.':'Votre Replay n’est pas encore disponible.'));
 }
 letter.append(el('p',fmt(m.send_at)+' · Paris','la-intel-kicker'));body.append(letter)
}
async function seasonalManager(){
 if(!teacher)throw Error('Teacher access required.');
 const {d,body}=modal('Scheduled Academy messages');
 const heading=el('p','Portal messages appear automatically at their scheduled Paris time, even when this browser is closed. Email drafts are separate; schedule them in Gmail.');
 body.append(heading);const list=el('div');body.append(list);
 async function refresh(){
  const rows=await seasonalRpc('manage');if(!d.open)return;list.replaceChildren();
  for(const item of rows){const card=el('article',null,'la-intel-panel');
   const status=item.published?'Published':item.state==='scheduled'?'Scheduled':item.state==='cancelled'?'Cancelled':'Draft';
   card.append(el('h3',item.heading),el('p',status+' · '+fmt(item.send_at)+' Paris'),el('p',item.audience==='both'?'Students and teachers':item.audience==='students'?'Students':'Teachers'),el('small',item.published?item.opened_count+' opened':'Not published yet'),button(item.published?'View message / prepare email':'Edit / schedule',()=>seasonalEditor(item,refresh)));list.append(card)
  }
 }
 await refresh();
}
function seasonalEditor(item,refresh){
 const {d,body}=modal(item.key==='christmas-2026'?'Christmas 2026':'New Year 2027');
 const form=el('div',null,'la-seasonal-editor');
 const field=(title,tag,val,type,max)=>{const l=el('label',title),f=el(tag);if(type)f.type=type;if(max)f.maxLength=max;f.value=val;l.append(f);form.append(l);return f};
 const subj=field('Email subject / message title','input',item.subject,'text',180);
 const title=field('Heading','input',item.heading,'text',160);
 const content=field('Message','textarea',item.body,null,6000);content.rows=9;
 const when=field('Publication date and time · Europe/Paris','input',item.local_time,'datetime-local');
 const label=el('label','Recipients'),audience=el('select');for(const [id,caption] of [['both','Students and teachers'],['students','Students'],['teachers','Teachers']]){const o=el('option',caption);o.value=id;audience.append(o)}audience.value=item.audience;label.append(audience);form.append(label);
 const replay=el('input');replay.type='checkbox';replay.checked=item.includes_replay;
 if(item.key==='christmas-2026'){const l=el('label',null,'la-seasonal-check');l.append(replay,el('span','Include the authenticated Replay button'));form.append(l)}
 const controls=el('div',null,'la-intel-tabs'),status=el('p',item.published?'This published message is locked.':'Draft until you explicitly schedule publication.','la-intel-status');
 status.setAttribute('role','status');body.append(form,status,controls);
 const values=()=>({key:item.key,subject:subj.value,heading:title.value,body:content.value,local_time:when.value,audience:audience.value,includes_replay:item.key==='christmas-2026'&&replay.checked});
 const preview=button('Preview branded message',()=>{const v=values(),{body:p}=modal(v.heading||'Academy message'),letter=el('div',null,'la-seasonal-letter'),head=el('div',null,'la-seasonal-masthead'),mark=el('img');mark.src=logo;mark.alt='Livingstone Academy';head.append(mark,el('strong','LIVINGSTONE ACADEMY'),el('small','Learn · Grow · Achieve'));letter.append(head,el('h2',v.heading),el('p',v.body,'la-seasonal-body'));if(v.includes_replay)letter.append(el('p','Academy Replay button — visible when released.'));p.append(letter)},true);
 controls.append(preview);
 if(!item.published){
  controls.append(button('Save as draft',async()=>{if(item.state==='scheduled'&&!(await verifyChoice('Saving as draft stops the scheduled publication. Continue?')))return;await seasonalRpc('save',values());d.close();await refresh()},true),
  button('Schedule portal message',async()=>{const v=values();if(!(await verifyChoice('Schedule '+v.heading+' for '+v.local_time.replace('T',' ')+' (Paris time) to '+(v.audience==='both'?'students and teachers':v.audience)+'? This publishes the message in their Academy inbox; no email is sent automatically.')))return;await seasonalRpc('schedule',v);d.close();await refresh()}));
  if(item.state==='scheduled')controls.append(button('Cancel scheduled publication',async()=>{if(!(await verifyChoice('Cancel publication of this portal message?')))return;await seasonalRpc('cancel',{key:item.key});d.close();await refresh()},true))
 }else for(const f of [subj,title,content,when,audience,replay])f.disabled=true;
 function emailDraft(recipientRole){
  if(typeof laOpenMail!=='function')throw Error('Communication Centre unavailable.');
  const v=values(),type=v.key==='christmas-2026'&&v.includes_replay?(recipientRole==='teacher'?'christmas_teacher':'christmas_student'):'new_year';
  laOpenMail(type,{});
  for(const [id,value] of Object.entries({'la-mail-subject':v.subject,'la-mail-heading':v.heading,'la-mail-body':v.body})){
   const input=document.getElementById(id);if(input){input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}))}
  }
  const node=document.getElementById('la-mail-status');if(node)node.textContent='Choose the recipient. Use Copy branded email, then paste it into Gmail and choose Schedule send for '+v.local_time.replace('T',' ')+' Paris. The Academy portal schedule does not schedule this email.';
 }
 controls.append(button('Prepare student email draft',()=>emailDraft('student'),true),button('Prepare teacher email draft',()=>emailDraft('teacher'),true));
}
window.LAOpenScheduledMessages=()=>seasonalManager().catch(e=>alertBox(e.message||'Messages unavailable.'));

function panel(scope,subject,name){const id='la-intel-home';if(document.getElementById(id))return;const host=el('section',null,'la-intel-panel');host.id=id;if(teacher&&app.querySelector('section'))app.querySelector('section').after(host);else app.append(host);if(!teacher){studentPanel(host);host.append(button('My Academy ID / Carte élève',()=>location.assign('identity.html'),true));return}host.append(el('div','LIVINGSTONE ACADEMY','la-intel-kicker'),el('h2',scope==='student'?'Student Academic Replay':'Academy Replay & Assurance'));if(scope==='student'){host.append(button('Generate / review Academic Replay',()=>teacherReplay('student',subject,name)));return}host.append(button('Student Replays',studentReplayPicker),button('Teacher Replay',()=>teacherReplay('teacher','','Teacher')),button('Academy Replay',()=>teacherReplay('academy','','Academy')),button('Intelligence & Assurance Centre',operations),button('Scheduled messages',seasonalManager),button('Livingstone Identity & LA Pay',()=>location.assign('identity.html'),true));seasonalInboxButton(host);}
const oldStudent=studentHome,oldTeacher=teacherHome,oldRecord=studentRecord;
studentHome=function(...args){const result=oldStudent.apply(this,args);panel('student');return result};
teacherHome=function(...args){const result=oldTeacher.apply(this,args);panel('academy');return result};
studentRecord=function(i,...args){const result=oldRecord.call(this,i,...args),s=selectedStudent?.[i];if(s?.email)panel('student',s.email,s.name);return result};
const seen=new Map(),allowed=new Set(['portal-v4.js','ams.js','academy-classroom.js','communication-centre.js','academy-emblem.js','academy-confirm.js','academy-assurance.js','academy-avatar-assets.js','academy-replay.js']);
function report(category,asset,line){const key=category+asset+line;if(Date.now()-(seen.get(key)||0)<60000||seen.size>=20&&!seen.has(key))return;seen.set(key,Date.now());db.auth.getSession().then(({data})=>{if(data.session)return rpc('report_incident',{asset,category,line})}).catch(()=>{})}
window.addEventListener('error',e=>{let asset='unknown';try{const u=new URL(e.filename,location.href),file=u.pathname.split('/').pop();if(u.origin===location.origin&&allowed.has(file))asset=file}catch{}report('script_error',asset,Number.isInteger(e.lineno)?Math.min(100000,Math.max(0,e.lineno)):0)});
window.addEventListener('unhandledrejection',()=>report('unhandled_rejection','unknown',0));
if(typeof view!=='undefined'&&view==='home'&&home)panel(teacher?'academy':'student');
})();

