/* Livingstone Academy Communication Centre — teacher-only draft composer.
 Gmail sending requires the teacher to configure and authorise a Google OAuth client. */
let laMailState=null;
const LA_MAIL_PORTAL='https://nildaproduction.github.io/livingstone-academy-exams/student.html';
const LA_MAIL_DOCS=['Certificate of Achievement','Academic Transcript','Corrected Examination','Progress Report Card','Examination Paper','Personalised Revision Plan'];
const LA_MAIL_TYPES={results:'Academic results & documents',welcome:'Student welcome',admission:'Admissions correspondence',reservation:'Class reservation / update',payment:'Payment correspondence',christmas_student:'Christmas · Student Replay',christmas_teacher:'Christmas · Teacher Replay',new_year:'Seasonal greetings',partnership:'Partnership',general:'General correspondence'};
function laMailDefaults(type,student,record){
 const first=(student.name||'').trim().split(/\s+/)[0],greeting=first?'Bonjour '+first+',':'Bonjour,',exam=record?.title||'Évaluation d’anglais';
 const map={
 results:{subject:'Livingstone Academy | Vos résultats – '+exam,title:'Vos résultats académiques',body:greeting+'\n\nVos résultats sont désormais disponibles. Retrouvez les documents académiques sélectionnés en pièces jointes et consultez votre espace élève.\n\nJe vous invite à utiliser votre plan de révision pour consolider vos acquis.'},
 welcome:{subject:'Livingstone Academy | Bienvenue',title:'Bienvenue à Livingstone Academy',body:greeting+'\n\nVotre espace élève vous permet de passer vos examens, de suivre votre progression et de consulter vos documents. Créez ou activez votre compte avec votre adresse email personnelle, puis choisissez votre propre mot de passe. Ne communiquez jamais votre mot de passe.'},
 admission:{subject:'Livingstone Academy | Votre demande d’inscription',title:'Suivi de votre demande d’inscription',body:greeting+'\n\nNous vous remercions pour votre demande d’inscription à Livingstone Academy. Je vous contacte pour échanger sur vos objectifs et les modalités de cours.\n\n'},
 reservation:{subject:'Livingstone Academy | Réservation de cours',title:'Votre cours réservé',body:greeting+'\n\nPour rejoindre votre cours d’anglais, cliquez sur « Rejoindre le cours », répondez aux trois petites questions en anglais, puis accédez à Google Meet. Aucun identifiant Livingstone Academy n’est nécessaire.'},
 payment:{subject:'Livingstone Academy | Suivi de paiement',title:'Suivi de vos règlements',body:greeting+'\n\nJe vous écris au sujet du règlement de vos cours d’anglais. Vous trouverez les informations correspondantes ci-dessous.\n\n'},
 partnership:{subject:'Livingstone Academy | Proposition de collaboration',title:'Proposition de partenariat',body:'Madame, Monsieur,\n\nLivingstone Academy souhaite explorer les possibilités de collaboration avec votre établissement dans le domaine de l’enseignement de l’anglais et de l’accompagnement linguistique.'},
 christmas_student:{subject:'Livingstone Academy | Joyeux Noël 2026',title:'Joyeux Noël !',body:greeting+'\n\nLivingstone Academy vous souhaite un joyeux Noël. Retrouvez votre Academy Replay dans votre espace personnel lorsqu’il est disponible.'},
 christmas_teacher:{subject:'Livingstone Academy | Joyeux Noël 2026',title:'Joyeux Noël !',body:greeting+'\n\nLivingstone Academy vous souhaite un joyeux Noël. Retrouvez votre Academy Replay dans votre espace professeur lorsqu’il est disponible.'},
 new_year:{subject:'Livingstone Academy | Bonne année 2027',title:'Bonne année 2027 !',body:greeting+'\n\nLivingstone Academy vous adresse ses meilleurs vœux pour cette nouvelle année.'},
 general:{subject:'Livingstone Academy | Information',title:'Communication académique',body:greeting+'\n\n'}
 };return map[type]||map.general;
}
function laMailStudent(record){const u=(home?.students||[]).find(s=>s.uid&&s.uid===record?.uid);return {name:record?.student_name||record?.name||u?.name||'',email:record?.email||u?.email||'',level:record?.level||u?.level||''}}
function laOpenAcademicMail(){if(role!=='teacher'||!userProfile?.teacher)return;const record=pdfRecord;if(!record?.released){err('Only published results can be shared.');return}laOpenMail('results',laMailStudent(record),record)}
function laOpenMail(type='general',student={},record=null){
 if(role!=='teacher'||!userProfile?.teacher)return;
 if(type==='results'&&!record){type='general'}
 document.getElementById('la-mail-dialog')?.remove();
 const d=document.createElement('dialog');d.id='la-mail-dialog';d.className='la-mail-dialog';d.setAttribute('aria-labelledby','la-mail-title');
 const defaults=laMailDefaults(type,student,record);
 laMailState={type,student:{...student},record,recipient:student.email||'',subject:defaults.subject,title:defaults.title,body:defaults.body,selected:new Set(type==='results'?[0,1,2,3,4,5]:type==='welcome'?[6]:[]),files:[],generated:new Map(),busy:false};
 d.innerHTML='<div class="la-mail-head"><div><small class="tag">LIVINGSTONE ACADEMY</small><h2 id="la-mail-title">Communication Centre</h2></div><button type="button" id="la-mail-close" class="secondary" aria-label="Close">×</button></div><p class="muted">Prepare and review your message. Connect the official Gmail sender to send directly, or export an email draft with attachments.</p><div id="la-gmail-controls"></div><div class="la-mail-layout"><div class="la-mail-editor"><label>Template<select id="la-mail-type">'+Object.entries(LA_MAIL_TYPES).filter(([k])=>k!=='results'||record).map(([k,v])=>'<option value="'+k+'" '+(k===type?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label><label>Recipient (one email address)<input id="la-mail-to" type="email" value="'+esc(laMailState.recipient)+'"></label><label>Student / recipient name<input id="la-mail-name" value="'+esc(student.name||'')+'"></label><label>Subject<input id="la-mail-subject" value="'+esc(defaults.subject)+'"></label><label>Email heading<input id="la-mail-heading" value="'+esc(defaults.title)+'"></label><label>Message<textarea id="la-mail-body" rows="10">'+esc(defaults.body)+'</textarea></label><h3>Attachments</h3><div id="la-mail-attachments"></div><label>Add supporting files<input id="la-mail-files" type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx"></label><p id="la-mail-status" role="status" class="muted"></p><div class="row"><button id="la-mail-send" type="button" disabled>Send via Gmail</button><button id="la-mail-export" type="button" class="secondary">Download email draft (.eml)</button><button id="la-mail-copy" type="button" class="secondary">Copy message</button><button id="la-mail-copy-branded" type="button" class="secondary">Copy branded email</button><button id="la-mail-schedule" type="button" class="secondary">Scheduled messages</button></div></div><div><h3>Email preview</h3><div id="la-mail-preview"></div></div></div>';
 document.body.appendChild(d);const get=id=>document.getElementById(id);
 d.querySelector('#la-mail-close').onclick=()=>{if(!laMailState?.busy)d.close()};
 d.addEventListener('cancel',e=>{if(laMailState?.busy)e.preventDefault()});
 d.addEventListener('close',()=>{d.remove();laMailState=null},{once:true});
 for(const [id,key] of [['la-mail-to','recipient'],['la-mail-subject','subject'],['la-mail-heading','title'],['la-mail-body','body']])get(id).oninput=e=>{laMailState[key]=e.target.value;if(key==='recipient')laMailState.generated.delete(6);laMailRenderPreview()};
 get('la-mail-name').oninput=e=>{laMailState.student.name=e.target.value;laMailState.generated.clear();laMailRenderPreview()};
 get('la-mail-type').onchange=e=>{const st=laMailState;st.type=e.target.value;const v=laMailDefaults(st.type,st.student,st.record);Object.assign(st,v);st.selected=new Set(st.type==='results'?[0,1,2,3,4,5]:st.type==='welcome'?[6]:[]);st.generated.clear();get('la-mail-subject').value=v.subject;get('la-mail-heading').value=v.title;get('la-mail-body').value=v.body;laMailAttachments();laMailRenderPreview()};
 const linkEditor=document.createElement('div');linkEditor.innerHTML='<label>Google Meet link<input id="la-reservation-meet" type="url" placeholder="https://meet.google.com/abc-defg-hij"></label><p id="la-reservation-link-status" class="muted"></p>';get('la-mail-body').parentElement.before(linkEditor);
 const linkStatus=()=>{const st=laMailState;linkEditor.hidden=st.type!=='reservation';if(linkEditor.hidden)return;const field=get('la-reservation-meet');field.hidden=!!st.reservationLocked;field.parentElement.hidden=!!st.reservationLocked;get('la-reservation-link-status').textContent=laReservationReady(st)?'Every class has a Meet link. The email opens the English warm-up, then Google Meet.':'A valid Google Meet link is required before sending.'};
 get('la-reservation-meet').oninput=e=>{if(!laMailState.reservationLocked){laMailState.reservationLinks=[{title:'',meet_url:e.target.value.trim()}];linkStatus();laMailRenderPreview()}};
 const suggestions=document.createElement('div');suggestions.innerHTML='<label>Suggested message <span id="la-suggestion-number"></span></label><div class="row"><button type="button" class="secondary" id="la-prev-suggestion">Previous suggestion</button><button type="button" class="secondary" id="la-next-suggestion">Next suggestion</button><button type="button" id="la-use-suggestion">Use suggestion</button></div><p id="la-suggestion-preview" class="muted" style="white-space:pre-wrap"></p>';get('la-mail-body').parentElement.before(suggestions);
 let suggestionIndex=0;
 const variant=()=>{const st=laMailState,v=st.reservationBase||laMailDefaults(st.type,st.student,st.record);if(suggestionIndex===0)return v;const open=['','Je vous adresse les informations suivantes.','Voici les informations utiles.','Je vous transmets les informations ci-dessous.','Petit point concernant votre suivi à Livingstone Academy.','Je vous écris pour vous tenir informé(e).','Je vous invite à prendre connaissance des informations suivantes.','Voici les éléments à retenir.'];const close=['','Merci pour votre confiance.','Merci de votre attention.','Au plaisir de poursuivre notre travail ensemble.','Je vous souhaite une excellente journée.','À très bientôt.','Merci pour votre collaboration.','Je reste disponible si vous avez une question.'];const k=suggestionIndex,opening=open[k%open.length],ending=close[Math.floor(k/open.length)%close.length];const base=v.body.split('\n\n');const body=[base[0],opening,...base.slice(1),ending].filter(Boolean).join('\n\n');return {...v,body}};
 const count=64,preview=()=>{get('la-suggestion-number').textContent='· '+(suggestionIndex+1)+' / '+count;get('la-suggestion-preview').textContent=variant().body;linkStatus()};get('la-prev-suggestion').onclick=()=>{suggestionIndex=(suggestionIndex+count-1)%count;preview()};get('la-next-suggestion').onclick=()=>{suggestionIndex=(suggestionIndex+1)%count;preview()};get('la-use-suggestion').onclick=()=>{const v=variant();Object.assign(laMailState,{subject:v.subject,title:v.title,body:v.body});get('la-mail-subject').value=v.subject;get('la-mail-heading').value=v.title;get('la-mail-body').value=v.body;laMailRenderPreview()};get('la-mail-type').addEventListener('change',()=>{suggestionIndex=0;laMailState.reservationLinks=[];get('la-reservation-meet').value='';preview()});get('la-mail-name').addEventListener('input',preview);laMailState.refreshSuggestions=preview;preview();
 get('la-mail-files').onchange=e=>{laMailState.files.push(...Array.from(e.target.files));e.target.value='';laMailAttachments();laMailRenderPreview()};
 get('la-mail-export').onclick=()=>laMailExport();get('la-mail-send').onclick=()=>laMailExport(true);laGmailControls();
 get('la-mail-copy').onclick=async()=>{try{await navigator.clipboard.writeText(laMailPlain(laMailState));get('la-mail-status').textContent='Message copied.'}catch{get('la-mail-status').textContent='Copy failed. Select the message manually.'}};

 get('la-mail-copy-branded').onclick=async()=>{try{const html=laMailHTML(laMailState,'https://nildaproduction.github.io/livingstone-academy-exams/assets/livingstone-monogram.png');await navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([html],{type:'text/html'}),'text/plain':new Blob([laMailPlain(laMailState)],{type:'text/plain'})})]);get('la-mail-status').textContent='Branded body copied. Paste into Gmail, add subject and recipient, then select Schedule send.'}catch{get('la-mail-status').textContent='Formatted copy unavailable. Use Copy message or download the branded .eml draft.'}};
 get('la-mail-schedule').onclick=()=>{if(typeof window.LAOpenScheduledMessages==='function')window.LAOpenScheduledMessages();else get('la-mail-status').textContent='Scheduled messages unavailable. Refresh the page.'};
 laMailAttachments();laMailRenderPreview();d.showModal();
}
function laMailAttachments(){
 const st=laMailState,host=document.getElementById('la-mail-attachments');if(!st||!host)return;
 const options=st.type==='results'?LA_MAIL_DOCS.map((v,i)=>[i,v]):st.type==='welcome'?[[6,'Student Access Guide']]:[];
 host.innerHTML=options.map(([i,v])=>'<div class="la-mail-file"><label><input type="checkbox" data-mail-doc="'+i+'" '+(st.selected.has(i)?'checked':'')+'> '+esc(v)+'.pdf</label><button class="secondary" type="button" data-mail-preview="'+i+'">PDF</button></div>').join('')+st.files.map((f,i)=>'<div class="la-mail-file"><span>'+esc(f.name)+'</span><button class="secondary" type="button" data-mail-remove="'+i+'">Remove</button></div>').join('')+(!options.length&&!st.files.length?'<p class="muted">No attachments selected.</p>':'');
 host.querySelectorAll('[data-mail-doc]').forEach(b=>b.onchange=()=>{let i=Number(b.dataset.mailDoc);b.checked?st.selected.add(i):st.selected.delete(i);laMailRenderPreview()});
 host.querySelectorAll('[data-mail-remove]').forEach(b=>b.onclick=()=>{st.files.splice(Number(b.dataset.mailRemove),1);laMailAttachments();laMailRenderPreview()});
 host.querySelectorAll('[data-mail-preview]').forEach(b=>b.onclick=async()=>{if(st.busy)return;st.busy=true;b.disabled=true;try{let f=await laMailPDF(Number(b.dataset.mailPreview),st);laMailDownload(f.blob,f.name)}catch(e){document.getElementById('la-mail-status').textContent=e.message}finally{st.busy=false;b.disabled=false}});
}
function laMeetCode(url){return /^https:\/\/meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})\/?$/i.exec(String(url||'').trim())?.[1].toLowerCase()||''}
function laMeetWarmup(url){const code=laMeetCode(url);return code?'https://nildaproduction.github.io/livingstone-academy-exams/join-class.html#'+code:''}
function laReservationLinks(st){return (st.reservationLinks||[]).map(x=>({title:String(x.title||''),url:laMeetWarmup(x.meet_url)})).filter(x=>x.url)}
function laReservationReady(st){return st.type!=='reservation'||(st.reservationLinks?.length>0&&laReservationLinks(st).length===st.reservationLinks.length)}
function laReservationButtons(st){const links=laReservationLinks(st);return links.map(x=>'<p style="margin:20px 0;"><a href="'+esc(x.url)+'" style="display:inline-block;background:#30495d;padding:12px 19px;border-radius:6px;color:#f0ece3;text-decoration:none;font-weight:bold;">Rejoindre le cours'+(links.length>1?' — '+esc(x.title):'')+'</a></p>').join('')}
function laSeasonalMailAccess(st){
 return st.type==='christmas_teacher'?'https://nildaproduction.github.io/livingstone-academy-exams/teacher.html':LA_MAIL_PORTAL;
}
function laMailPlain(st){return st.body+'\n\n'+(st.type==='reservation'?laReservationLinks(st).map(x=>'Rejoindre le cours'+(x.title?' — '+x.title:'')+' : '+x.url).join('\n')+'\n\n':(['results','welcome','payment_ack','christmas_student','christmas_teacher'].includes(st.type)?((st.type==='christmas_student'||st.type==='christmas_teacher')?'Portail Academy : ':'Espace élève : ')+(st.type==='welcome'&&st.activationUrl?st.activationUrl:laSeasonalMailAccess(st))+'\n\n':''))+'Bien cordialement,\nLivingstone Mwakisha\nFondateur et professeur d’anglais\nLivingstone Academy\nLearn · Grow · Achieve\nhellolivingstoneacademy@gmail.com'}
function laMailHTML(st,logo){
 const rec=st.record,points=rec?total(rec.marks):0,maximum=rec?max(rec.questions):0,percent=maximum?Math.round(points/maximum*1000)/10:0;
 const docnames=[...st.selected].map(i=>i===6?'Guide de connexion':LA_MAIL_DOCS[i]).concat(st.files.map(f=>f.name));
 const link=['results','welcome','payment_ack','christmas_student','christmas_teacher'].includes(st.type); const accessUrl=(st.type==='welcome'&&st.activationUrl?st.activationUrl:laSeasonalMailAccess(st));
 return '<div style="background:#ded9cc;padding:16px;font-family:Helvetica,Arial,sans-serif;color:#34424c;line-height:1.65;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;margin:auto;background:#eeebe3;border-collapse:collapse;"><tr><td align="center" style="padding:25px 20px;background:#172e45;border-bottom:3px solid #b59a60;"><img src="'+esc(logo)+'" width="76" height="76" alt="Livingstone Academy logo" style="display:block;margin:auto;object-fit:contain;"><h1 style="font:normal 27px Georgia,Times New Roman,serif;color:#f1eadb;margin:12px 0 4px;">Livingstone Academy</h1><div style="color:#d1ba82;font-size:12px;">Learn · Grow · Achieve</div></td></tr><tr><td style="padding:25px 26px;"><div style="color:#756443;font-size:11px;letter-spacing:1px;">COMMUNICATION OFFICIELLE</div><h2 style="font:normal 25px Georgia,Times New Roman,serif;color:#24394c;margin:8px 0 20px;">'+esc(st.title)+'</h2><div style="font-size:16px;line-height:1.7;">'+esc(st.body).replace(/\r?\n/g,'<br>')+'</div>'+(st.type==='results'&&rec?'<table role="presentation" width="100%" cellpadding="14" cellspacing="0" style="background:#e2ded3;margin:23px 0;"><tr><td style="color:#24394c;"><small>'+esc(rec.title||'Assessment')+'</small><br><strong style="font-size:27px;">'+points+' / '+maximum+'</strong><br><span style="font-size:13px;">Note finale</span></td><td style="color:#24394c;"><small>Grade</small><br><strong style="font-size:27px;">'+grade(percent)+'</strong><br><span style="font-size:13px;color:#356150;">'+(percent>=50?'Réussi':'À renforcer')+'</span></td></tr></table>':'')+(docnames.length?'<h3 style="font:normal 20px Georgia,serif;color:#24394c;margin:24px 0 8px;">Pièces jointes</h3>'+docnames.map(n=>'<div style="border-bottom:1px solid #d1cbbf;padding:8px 0;font-size:14px;">'+esc(n)+'</div>').join(''):'')+(st.type==='reservation'?laReservationButtons(st):'')+(link?'<p style="margin:26px 0;"><a href="'+esc(accessUrl)+'" style="display:inline-block;background:#30495d;padding:12px 19px;border-radius:6px;color:#f0ece3;text-decoration:none;font-weight:bold;">'+ (st.type==='christmas_student'||st.type==='christmas_teacher'?'Découvrir mon Academy Replay':st.type==='payment_ack'||st.activationUrl?'Accéder à votre compte':'Accéder à mon espace élève') +'</a></p>':'')+'<p style="margin-top:26px;">Bien cordialement,<br><strong style="color:#24394c;">Livingstone Mwakisha</strong><br><span style="font-size:14px;color:#58616a;">Fondateur et professeur d’anglais</span></p></td></tr><tr><td align="center" style="background:#ded9cc;padding:20px;font-size:12px;color:#34424c;">LIVINGSTONE ACADEMY<br><span style="color:#756443;">Learn · Grow · Achieve</span><br>hellolivingstoneacademy@gmail.com<br>Communication académique privée</td></tr></table></div>';
}
function laMailRenderPreview(){const st=laMailState,host=document.getElementById('la-mail-preview');if(st&&host)host.innerHTML=laMailHTML(st,LA_LOGO)}
function laMailSafeName(s){return String(s||'Student').replace(/[^a-zA-Z0-9_-]+/g,'_').slice(0,100)}
async function laMailPDF(i,st){
 if(st.generated.has(i))return st.generated.get(i);
 let d,name,rec=st.record;
 if(i===6){
  d=await laBrandedPDF({title:'Guide de connexion',subtitle:'Livingstone Academy — Espace élève',student:st.student.name,level:st.student.level,save:false,blocks:[{heading:'Votre compte',lines:['Adresse email : '+st.recipient,'Portail : '+LA_MAIL_PORTAL,'Créez votre compte ou utilisez la procédure de récupération si votre compte existe déjà. Choisissez votre propre mot de passe.']},{heading:'Confidentialité',lines:['Ne transmettez jamais votre mot de passe. Ce guide ne contient aucun mot de passe ni code secret.']}]});name=laMailSafeName(st.student.name)+'_Student_Access_Guide.pdf';
 }else{
  if(!rec?.released||!rec.questions?.length)throw Error('Published assessment required.');
  const q=rec.questions;
  if(i<4){const questions=q.map(v=>[v.topic,v.marks,v.prompt,v.audio,v.options]);const expected=Object.fromEntries(q.map((v,j)=>[j,{expected:v.expected}]));d=buildAcademyPDF(i,rec,questions,expected,await laLogo());name=laMailSafeName(rec.student_name||rec.name)+'_'+LA_FILES[i]+'.pdf'}
  else if(i===4){d=await laBrandedPDF({title:'Examination Paper',subtitle:rec.title,level:rec.level,save:false,blocks:q.map((v,j)=>({heading:(j+1)+'. '+v.topic+' — '+v.marks+' pts',lines:[{text:v.prompt,bold:true},v.passage||'',v.audio?'Audio disponible dans l’examen en ligne.':'',...(v.options||[]).map((o,k)=>String.fromCharCode(65+k)+'. '+o)],answerLines:v.options?.length?1:3}))});name=laMailSafeName(rec.student_name||rec.name)+'_Examination_Paper.pdf'}
  else{const g=groups(rec);d=await laBrandedPDF({title:'Plan de révision',subtitle:rec.title,student:rec.student_name||rec.name,level:rec.level,save:false,blocks:Object.keys(g).sort((a,b)=>g[a][0]/g[a][1]-g[b][0]/g[b][1]).map(k=>({heading:revision[k]?.[0]||k,lines:[{text:'Résultat : '+g[k][0]+' / '+g[k][1],bold:true},revision[k]?.[1]||'Relisez les questions corrigées.',typeof laMeta==='function'?'Exercice : '+laMeta(k).exercise:'']}))});name=laMailSafeName(rec.student_name||rec.name)+'_Revision_Plan.pdf'}
 }
 const file={name,blob:d.output('blob'),type:'application/pdf'};st.generated.set(i,file);return file;
}
function laMailDownload(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)}
function laMailB64(bytes){let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s)}
function laMailEncode(s){return laMailB64(new TextEncoder().encode(s))}
function laMailFold(s){return (s.match(/.{1,76}/g)||[]).join('\r\n')}
function laMailHeader(s){return '=?UTF-8?B?'+laMailEncode(String(s).replace(/[\r\n]/g,' '))+'?='}
async function laMailBuildEML(st,files,logo,send=false){
 const boundary='la-'+crypto.randomUUID(),related='related-'+crypto.randomUUID(),alt='alt-'+crypto.randomUUID(),crlf='\r\n';
 if(!laReservationReady(st))throw Error('Add a valid Google Meet link for every reserved class before sending or exporting this message.');
 const logo64=logo.split(',')[1];if(!logo64)throw Error('Academy logo unavailable.');
 const lines=[...(send?['From: Livingstone Academy <'+LA_GMAIL_SENDER+'>']:['X-Unsent: 1']),'To: '+st.recipient,'Subject: '+laMailHeader(st.subject),'MIME-Version: 1.0','Content-Type: multipart/mixed; boundary="'+boundary+'"','','--'+boundary,'Content-Type: multipart/related; boundary="'+related+'"','','--'+related,'Content-Type: multipart/alternative; boundary="'+alt+'"','','--'+alt,'Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',laMailFold(laMailEncode(laMailPlain(st))),'--'+alt,'Content-Type: text/html; charset=UTF-8','Content-Transfer-Encoding: base64','',laMailFold(laMailEncode(laMailHTML(st,'cid:livingstone-logo'))),'--'+alt+'--','--'+related,'Content-Type: image/png','Content-ID: <livingstone-logo>','Content-Disposition: inline; filename="academy-logo.png"','Content-Transfer-Encoding: base64','',laMailFold(logo64),'--'+related+'--'];
 for(const f of files){let name=String(f.name).replace(/[^a-zA-Z0-9_.-]/g,'_');lines.push('--'+boundary,'Content-Type: '+(/^[a-zA-Z0-9.+-]+\/[a-zA-Z0-9.+-]+$/.test(f.type||'')?f.type:'application/octet-stream')+'; name="'+name+'"','Content-Disposition: attachment; filename="'+name+'"','Content-Transfer-Encoding: base64','',laMailFold(laMailB64(new Uint8Array(await f.blob.arrayBuffer()))))}
 lines.push('--'+boundary+'--','');return new Blob([lines.join(crlf)],{type:'message/rfc822'});
}
async function laMailExport(send=false){
 const st=laMailState;if(!st||st.busy)return;const status=document.getElementById('la-mail-status'),button=document.getElementById(send?'la-mail-send':'la-mail-export');
 if(!/^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\]+$/.test(st.recipient.trim())||!st.subject.trim()||!st.body.trim()){status.textContent='Enter one valid recipient, a subject and a message.';return}
 if(!laReservationReady(st)){status.textContent='Add a valid Google Meet link for every class before sending or exporting.';return}
 if(st.type==='results'&&st.record&&st.recipient.trim().toLowerCase()!==laMailStudent(st.record).email.toLowerCase()){status.textContent='For academic records, the recipient must match the registered student email.';return}
 if(['welcome','reservation','admission'].includes(st.type)&&st.student.email&&st.recipient.trim().toLowerCase()!==st.student.email.toLowerCase()){status.textContent='Use the registered student email.';return}
 st.recipient=st.recipient.trim();if(send&&!laGmailReady()){status.textContent='Connect the official Gmail account first.';laGmailControls();return}st.busy=true;button.disabled=true;
 const close=document.getElementById('la-mail-close');close.disabled=true;
 const dialog=document.getElementById('la-mail-dialog');const inputs=[...dialog.querySelectorAll('input,select,textarea,button')].filter(e=>e!==button&&e!==close);const disabled=inputs.map(e=>e.disabled);inputs.forEach(e=>e.disabled=true);
 try{status.textContent='Preparing branded PDF attachments…';let files=[];for(const i of st.selected)files.push(await laMailPDF(i,st));files.push(...st.files.map(f=>({name:f.name,blob:f,type:f.type})));if(files.reduce((a,f)=>a+f.blob.size,0)>17*1024*1024)throw Error('Attachments exceed the 17 MB draft limit. Remove some files.');const blob=await laMailBuildEML(st,files,await laLogo(),send);if(send){if(!await LAConfirm('Send this email?',{detail:'From: '+LA_GMAIL_SENDER+'\nTo: '+st.recipient+'\nSubject: '+st.subject+'\n'+files.length+' attachment(s):\n'+files.map(f=>f.name).join('\n')})){status.textContent='Cancelled. No email sent.';return}status.textContent='Submitting message to Gmail…';const id=await laGmailSend(blob);status.textContent='Gmail accepted the message. '+files.length+' attachment(s). Message ID: '+id;st.sent=true;if(typeof st.onSent==='function'){try{await st.onSent(id)}catch(e){status.textContent+=' · Delivery log could not be saved; do not resend.'}}}else{laMailDownload(blob,'Livingstone_Academy_'+laMailSafeName(st.student.name||st.type)+'.eml');status.textContent='Draft downloaded with '+files.length+' attachment(s). Nothing has been sent. Open in a compatible email client and review before sending.'}}
 catch(e){status.textContent=e.message||String(e)}finally{st.busy=false;button.disabled=false;close.disabled=false;inputs.forEach((e,i)=>e.disabled=disabled[i]);laGmailControls()}
}

/* Google Identity Services: short-lived token scoped to the current browser tab and teacher identity. */
const LA_GMAIL_SENDER='hellolivingstoneacademy@gmail.com';
const LA_GMAIL_SCOPE='https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/userinfo.email';
const LA_GMAIL_CLIENT_KEY='la_google_oauth_client_v1';
const LA_GMAIL_SESSION_KEY='la_gmail_tab_session_v1';
let laGmailSession=null,laGmailConnecting=false;
function laGmailClear(){laGmailSession=null;try{sessionStorage.removeItem(LA_GMAIL_SESSION_KEY)}catch{}}
function laGmailRestore(){if(role!=='teacher'||!userProfile?.teacher||!userProfile.email)return;try{const saved=JSON.parse(sessionStorage.getItem(LA_GMAIL_SESSION_KEY)||'null');if(saved&&saved.owner===userProfile.email&&saved.clientId===laGmailClientId()&&saved.email===LA_GMAIL_SENDER&&typeof saved.token==='string'&&Date.now()<saved.expires){laGmailSession=saved}else if(saved){laGmailClear()}}catch{laGmailClear()}}
function laGmailRemember(){try{sessionStorage.setItem(LA_GMAIL_SESSION_KEY,JSON.stringify(laGmailSession))}catch{}}
function laGmailClientId(){try{return localStorage.getItem(LA_GMAIL_CLIENT_KEY)||''}catch{return ''}}
function laGmailReady(){if(!laGmailSession)laGmailRestore();if(laGmailSession&&(laGmailSession.owner!==userProfile?.email||Date.now()>=laGmailSession.expires))laGmailClear();return !!(role==='teacher'&&userProfile?.teacher&&laGmailSession?.email===LA_GMAIL_SENDER&&Date.now()<laGmailSession.expires)}
function laGmailControls(){
 const host=document.getElementById('la-gmail-controls'),send=document.getElementById('la-mail-send');if(!host)return;
 const ready=laGmailReady();
 if(send)send.disabled=!ready||!!laMailState?.busy||!!laMailState?.sent;
 host.innerHTML='<div class="la-gmail-panel"><div class="row"><div><small>OFFICIAL SENDER</small><p class="compact"><b>Livingstone Academy</b> · '+LA_GMAIL_SENDER+'</p><small>'+ (ready?'Gmail authorised for this browser session':laGmailConnecting?'Waiting for Google authorisation…':'Gmail not connected')+'</small></div><button type="button" id="la-gmail-connect" '+(laGmailConnecting?'disabled':'')+'>'+ (ready?'Disconnect Gmail':'Connect Gmail')+'</button></div><details '+(!laGmailClientId()?'open':'')+'><summary>Google OAuth setup</summary><label>Web application OAuth Client ID<input id="la-gmail-client" autocomplete="off" value="'+esc(laGmailClientId())+'" placeholder="…apps.googleusercontent.com"></label><button type="button" class="secondary" id="la-gmail-save">Save client ID</button><p class="muted">Use the public OAuth client ID, never a client secret. Set the authorised JavaScript origin to https://nildaproduction.github.io and enable the Gmail API. Authorise only your official sender account.</p><a href="https://console.cloud.google.com/auth/clients" target="_blank" rel="noopener noreferrer">Open Google Auth Platform</a></details><small id="la-gmail-status" role="status"></small></div>';
 document.getElementById('la-gmail-save').onclick=()=>{let value=document.getElementById('la-gmail-client').value.trim();if(!/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(value)){document.getElementById('la-gmail-status').textContent='Enter a valid web OAuth client ID.';return}try{localStorage.setItem(LA_GMAIL_CLIENT_KEY,value)}catch{document.getElementById('la-gmail-status').textContent='Browser storage unavailable.';return}laGmailDisconnect();document.getElementById('la-gmail-status').textContent='Client ID saved. Click Connect Gmail.'};
 document.getElementById('la-gmail-connect').onclick=()=>ready?laGmailDisconnect():laGmailConnect();
}
function laGmailDisconnect(){if(!laGmailSession)laGmailRestore();const token=laGmailSession?.token;laGmailClear();if(token&&window.google?.accounts?.oauth2)google.accounts.oauth2.revoke(token,()=>{});laGmailControls()}
function laGmailConnect(){
 if(role!=='teacher'||!userProfile?.teacher||laGmailConnecting)return;
 const status=document.getElementById('la-gmail-status'),id=laGmailClientId();
 if(!id){status.textContent='Save your Google OAuth client ID first.';return}
 if(!window.google?.accounts?.oauth2){status.textContent='Google sign-in library unavailable. Refresh the page.';return}
 laGmailConnecting=true;laGmailControls();
 const finish=(message)=>{laGmailConnecting=false;laGmailControls();const node=document.getElementById('la-gmail-status');if(node)node.textContent=message};
 try{
 const client=google.accounts.oauth2.initTokenClient({client_id:id,scope:LA_GMAIL_SCOPE,login_hint:LA_GMAIL_SENDER,include_granted_scopes:false,
 callback:async response=>{
  if(response.error||!response.access_token){finish('Google authorisation was not completed.');return}
  const token=response.access_token;
  try{
   if(!google.accounts.oauth2.hasGrantedAllScopes(response,...LA_GMAIL_SCOPE.split(' ')))throw Error('Required Gmail sending and email identity permissions were not granted.');
   const res=await fetch('https://www.googleapis.com/oauth2/v2/userinfo',{headers:{Authorization:'Bearer '+token},cache:'no-store'});
   if(!res.ok)throw Error('Could not verify the authorised Google account.');
   const info=await res.json();
   if(String(info.email||'').toLowerCase()!==LA_GMAIL_SENDER||info.verified_email!==true)throw Error('Wrong Google account. Authorise '+LA_GMAIL_SENDER+' only.');
   if(role!=='teacher'||!userProfile?.teacher||!document.getElementById('la-gmail-controls'))throw Error('Teacher composer closed. Reconnect.');
   laGmailSession={email:LA_GMAIL_SENDER,owner:userProfile.email,clientId:id,token,expires:Date.now()+Math.max(0,Number(response.expires_in||0)-60)*1000};laGmailRemember();finish('Official sender authorised. Review the message before sending.');
  }catch(e){google.accounts.oauth2.revoke(token,()=>{});laGmailClear();finish(e.message)}
 },error_callback:()=>finish('Google authorisation popup closed or failed.')});
 client.requestAccessToken({prompt:'consent'});
 }catch(e){finish(e.message||'Google authorisation failed.')}
}
async function laGmailSend(blob){
 if(!laGmailReady())throw Error('Gmail authorisation expired. Reconnect and review the message.');
 const bytes=new Uint8Array(await blob.arrayBuffer());if(bytes.length>34*1024*1024)throw Error('Email exceeds the configured size limit.');
 const raw=laMailB64(bytes).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 const token=laGmailSession.token;
 let res;
 try{res=await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({raw}),cache:'no-store'})}
 catch{throw Error('Gmail response not received. Check your Sent folder before retrying; the message may have been accepted.')}
 if(res.status===401){laGmailClear();throw Error('Google authorisation expired. Reconnect Gmail.')}
 const data=await res.json().catch(()=>({}));
 if(!res.ok)throw Error('Gmail did not confirm sending (HTTP '+res.status+'). '+(data.error?.message||'Check Gmail settings before retrying.'));
 if(!data.id)throw Error('Gmail returned an unexpected response. Check your Sent folder before retrying.');
 return data.id;
}
