/* Livingstone Academy Communication Centre — teacher-only draft composer.
 Gmail sending requires the teacher to configure and authorise a Google OAuth client. */
let laMailState=null;
const LA_MAIL_PORTAL='https://nildaproduction.github.io/livingstone-academy-exams/student.html';
const LA_MAIL_DOCS=['Certificate of Achievement','Academic Transcript','Corrected Examination','Progress Report Card','Examination Paper','Personalised Revision Plan'];
const LA_MAIL_TYPES={
 results:'Academic results & documents',certificate:'Certificate delivery',transcript:'Academic transcript delivery',progress:'Progress report',homework:'Homework',reminder:'Lesson reminder',payment:'Payment reminder',welcome:'Student welcome',holiday:'Holiday announcement',parent:'Parent correspondence',partnership:'Partnership proposal',administration:'General administration',reply:'Reply to student message',general:'General correspondence'
};
function laMailDefaults(type,student,record){
 const first=(student.name||'').trim().split(/\s+/)[0],greeting=first?'Bonjour '+first+',':'Bonjour,',exam=record?.title||'Évaluation d’anglais';
 const map={
 results:{subject:'Livingstone Academy | Vos résultats – '+exam,title:'Vos résultats académiques',body:greeting+'\n\nVos résultats sont désormais disponibles. Retrouvez les documents académiques sélectionnés en pièces jointes et consultez votre espace élève.\n\nJe vous invite à utiliser votre plan de révision pour consolider vos acquis.'},
 certificate:{subject:'Livingstone Academy | Votre certificat',title:'Livraison de certificat',body:greeting+'\n\nVeuillez trouver votre certificat académique officiel en pièce jointe. Nous vous félicitons pour les compétences démontrées et vous encourageons à poursuivre vos progrès.'},
 transcript:{subject:'Livingstone Academy | Votre relevé académique',title:'Relevé académique',body:greeting+'\n\nVeuillez trouver votre relevé académique en pièce jointe. Ce document résume les évaluations et les compétences enregistrées.'},
 progress:{subject:'Livingstone Academy | Bilan de progression',title:'Rapport de progression',body:greeting+'\n\nVous trouverez ci-joint votre rapport de progression académique. Les priorités de révision ont été sélectionnées pour soutenir votre prochaine étape.'},
 homework:{subject:'Livingstone Academy | Devoir à préparer',title:'Devoir académique',body:greeting+'\n\nVoici les consignes pour votre prochain devoir. Veuillez le préparer avant notre prochaine séance et apporter toute question que vous souhaitez clarifier.'},
 reminder:{subject:'Livingstone Academy | Rappel de cours',title:'Rappel de séance',body:greeting+'\n\nCeci est un rappel concernant votre prochaine séance d’anglais. Merci de consulter les informations de date, d’heure et de matériel ci-dessous.'},
 welcome:{subject:'Livingstone Academy | Bienvenue',title:'Bienvenue à Livingstone Academy',body:greeting+'\n\nVotre espace élève vous permet de passer vos examens, de suivre votre progression et de consulter vos documents. Créez ou activez votre compte avec votre adresse email personnelle, puis choisissez votre propre mot de passe. Ne communiquez jamais votre mot de passe.'},
 payment:{subject:'Livingstone Academy | Suivi de paiement',title:'Suivi de vos règlements',body:greeting+'\n\nJe vous écris au sujet du règlement de vos cours d’anglais. Vous trouverez les informations correspondantes ci-dessous.\n\n'},
 holiday:{subject:'Livingstone Academy | Annonce des congés',title:'Annonce académique',body:greeting+'\n\nNous vous informons des modalités des prochaines vacances académiques et du calendrier de reprise des cours.'},
 parent:{subject:'Livingstone Academy | Correspondance parentale',title:'Information pour les parents',body:greeting+'\n\nJe vous communique les informations concernant la progression académique et les prochaines priorités de travail de l’élève.'},
 partnership:{subject:'Livingstone Academy | Proposition de collaboration',title:'Proposition de partenariat',body:'Madame, Monsieur,\n\nLivingstone Academy souhaite explorer les possibilités de collaboration avec votre établissement dans le domaine de l’enseignement de l’anglais et de l’accompagnement linguistique.'},
 administration:{subject:'Livingstone Academy | Information administrative',title:'Communication de l’administration',body:greeting+'\n\nNous vous écrivons au sujet de la gestion administrative de votre dossier académique.'},
 reply:{subject:'Livingstone Academy | Réponse',title:'Réponse à votre message',body:greeting+'\n\nMerci pour votre message. Nous vous répondons concernant la demande indiquée ci-dessous.'},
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
 d.innerHTML='<div class="la-mail-head"><div><small class="tag">LIVINGSTONE ACADEMY</small><h2 id="la-mail-title">Communication Centre</h2></div><button type="button" id="la-mail-close" class="secondary" aria-label="Close">×</button></div><p class="muted">Prepare and review your message. Connect the official Gmail sender to send directly, or export an email draft with attachments.</p><div id="la-gmail-controls"></div><div class="la-mail-layout"><div class="la-mail-editor"><label>Template<select id="la-mail-type">'+Object.entries(LA_MAIL_TYPES).filter(([k])=>k!=='results'||record).map(([k,v])=>'<option value="'+k+'" '+(k===type?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label><label>Recipient (one email address)<input id="la-mail-to" type="email" value="'+esc(laMailState.recipient)+'"></label><label>Student / recipient name<input id="la-mail-name" value="'+esc(student.name||'')+'"></label><label>Subject<input id="la-mail-subject" value="'+esc(defaults.subject)+'"></label><label>Email heading<input id="la-mail-heading" value="'+esc(defaults.title)+'"></label><label>Message<textarea id="la-mail-body" rows="10">'+esc(defaults.body)+'</textarea></label><h3>Attachments</h3><div id="la-mail-attachments"></div><label>Add supporting files<input id="la-mail-files" type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx"></label><p id="la-mail-status" role="status" class="muted"></p><div class="row"><button id="la-mail-send" type="button" disabled>Send via Gmail</button><button id="la-mail-draft" type="button" class="secondary">Save draft</button><button id="la-mail-export" type="button" class="secondary">Download email draft (.eml)</button><button id="la-mail-copy" type="button" class="secondary">Copy message</button></div></div><div><h3>Email preview</h3><div id="la-mail-preview"></div></div></div>';
 document.body.appendChild(d);const get=id=>document.getElementById(id);
 d.querySelector('#la-mail-close').onclick=()=>{if(!laMailState?.busy)d.close()};
 d.addEventListener('cancel',e=>{if(laMailState?.busy)e.preventDefault()});
 d.addEventListener('close',()=>{d.remove();laMailState=null},{once:true});
 for(const [id,key] of [['la-mail-to','recipient'],['la-mail-subject','subject'],['la-mail-heading','title'],['la-mail-body','body']])get(id).oninput=e=>{laMailState[key]=e.target.value;if(key==='recipient')laMailState.generated.delete(6);laMailRenderPreview()};
 get('la-mail-name').oninput=e=>{laMailState.student.name=e.target.value;laMailState.generated.clear();laMailRenderPreview()};
 get('la-mail-type').onchange=e=>{const st=laMailState;st.type=e.target.value;const v=laMailDefaults(st.type,st.student,st.record);Object.assign(st,v);st.selected=new Set(st.type==='results'?[0,1,2,3,4,5]:st.type==='welcome'?[6]:[]);st.generated.clear();get('la-mail-subject').value=v.subject;get('la-mail-heading').value=v.title;get('la-mail-body').value=v.body;laMailAttachments();laMailRenderPreview()};
 const suggestions=document.createElement('div');suggestions.innerHTML='<label>Suggested message<select id="la-suggestion"><option value="0">Formal</option><option value="1">Concise</option><option value="2">English</option></select></label><button type="button" class="secondary" id="la-next-suggestion">Next suggestion</button><button type="button" id="la-use-suggestion">Use suggestion</button><p id="la-suggestion-preview" class="muted"></p>';get('la-mail-body').parentElement.before(suggestions);
 const variants=()=>{const st=laMailState,v=laMailDefaults(st.type,st.student,st.record),name=st.student.name||'',g=name?'Hello '+name+',':'Hello,',en={results:'Your assessment results are now available. Please find the selected academic documents attached.',welcome:'Welcome to Livingstone Academy. You can access your assessments and learning records through the student portal.',payment:'I am writing regarding payment for your English lessons.',partnership:'Livingstone Academy would like to explore opportunities for collaboration with your institution.',general:'I am writing regarding your studies at Livingstone Academy.'};return [v,{...v,body:v.body.split('\n\n').slice(0,2).join('\n\n')},{...v,subject:'Livingstone Academy | '+LA_MAIL_TYPES[st.type],title:LA_MAIL_TYPES[st.type],body:g+'\n\n'+en[st.type]}]};
 const preview=()=>get('la-suggestion-preview').textContent=variants()[Number(get('la-suggestion').value)].body;get('la-suggestion').onchange=preview;get('la-next-suggestion').onclick=()=>{get('la-suggestion').value=String((Number(get('la-suggestion').value)+1)%3);preview()};get('la-use-suggestion').onclick=()=>{const v=variants()[Number(get('la-suggestion').value)];Object.assign(laMailState,v);get('la-mail-subject').value=v.subject;get('la-mail-heading').value=v.title;get('la-mail-body').value=v.body;laMailRenderPreview()};get('la-mail-type').addEventListener('change',preview);get('la-mail-name').addEventListener('input',preview);preview();
 get('la-mail-files').onchange=e=>{laMailState.files.push(...Array.from(e.target.files));e.target.value='';laMailAttachments();laMailRenderPreview()};
 get('la-mail-export').onclick=()=>laMailExport();get('la-mail-send').onclick=()=>laMailExport(true);
 get('la-mail-draft')?.addEventListener('click',laMailSaveDraft);
 laGmailControls();
 get('la-mail-copy').onclick=async()=>{try{await navigator.clipboard.writeText(laMailPlain(laMailState));get('la-mail-status').textContent='Message copied.'}catch{get('la-mail-status').textContent='Copy failed. Select the message manually.'}};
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
function laMailPlain(st){return st.body+'\n\n'+(st.type==='results'||st.type==='welcome'?'Espace élève : '+LA_MAIL_PORTAL+'\n\n':'')+'Bien cordialement,\nLivingstone Mwakisha\nFondateur et professeur d’anglais\nLivingstone Academy\nOffice of Administration\nLearn · Grow · Achieve\n'+LA_GMAIL_SENDER}
function laMailHTML(st,logo){
 const rec=st.record,points=rec?total(rec.marks):0,maximum=rec?max(rec.questions):0,percent=maximum?Math.round(points/maximum*1000)/10:0;
 const docnames=[...st.selected].map(i=>i===6?'Guide de connexion':LA_MAIL_DOCS[i]).concat(st.files.map(f=>f.name));
 const link=st.type==='results'||st.type==='welcome';
 return '<div style="background:#f5f5f5;padding:8px;font-family:Helvetica,Arial,sans-serif;color:#34424c;line-height:1.65;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;margin:auto;background:#ffffff;border-collapse:collapse;"><tr><td align="center" style="padding:22px 16px;background:#ffffff;border-bottom:3px solid #b59a60;"><img src="'+esc(logo)+'" width="64" height="64" alt="Livingstone Academy logo" style="display:block;margin:auto;object-fit:contain;"><h1 style="font:normal 27px Georgia,Times New Roman,serif;color:#172e45;margin:10px 0 4px;">Livingstone Academy</h1><div style="color:#806529;font-size:12px;">Learn · Grow · Achieve</div><div style="font-size:12px;color:#536171;margin-top:6px;">Office of Administration</div></td></tr><tr><td style="padding:22px 18px;background:#ffffff;color:#24394c;"><div style="color:#756443;font-size:11px;letter-spacing:1px;">COMMUNICATION OFFICIELLE</div><h2 style="font:normal 25px Georgia,Times New Roman,serif;color:#24394c;margin:8px 0 16px;">'+esc(st.title)+'</h2><div style="font-size:16px;line-height:1.6;overflow-wrap:anywhere;">'+esc(st.body.trim()).replace(/\r?\n/g,'<br>')+'</div>'+(st.type==='results'&&rec?'<table role="presentation" width="100%" cellpadding="14" cellspacing="0" style="background:#f1f3f5;margin:23px 0;"><tr><td style="color:#24394c;"><small>'+esc(rec.title||'Assessment')+'</small><br><strong style="font-size:27px;">'+points+' / '+maximum+'</strong><br><span style="font-size:13px;">Note finale</span></td><td style="color:#24394c;"><small>Grade</small><br><strong style="font-size:27px;">'+grade(percent)+'</strong><br><span style="font-size:13px;color:#356150;">'+(percent>=50?'Réussi':'À renforcer')+'</span></td></tr></table>':'')+(docnames.length?'<h3 style="font:normal 20px Georgia,serif;color:#24394c;margin:24px 0 8px;">Pièces jointes</h3>'+docnames.map(n=>'<div style="border-bottom:1px solid #d1cbbf;padding:8px 0;font-size:13px;overflow-wrap:anywhere;word-break:break-word;">'+esc(n)+'</div>').join(''):'')+(link?'<p style="margin:26px 0;"><a href="'+LA_MAIL_PORTAL+'" style="display:inline-block;background:#30495d;padding:12px 19px;border-radius:6px;color:#f0ece3;text-decoration:none;font-weight:bold;">Accéder à mon espace élève</a></p>':'')+'<p style="margin-top:26px;">Bien cordialement,<br><strong style="color:#24394c;">Livingstone Mwakisha</strong><br><span style="font-size:14px;color:#58616a;">Fondateur et professeur d’anglais</span></p></td></tr><tr><td align="center" style="background:#f1f3f5;padding:16px;font-size:12px;color:#34424c;">LIVINGSTONE ACADEMY<br><span style="color:#756443;">Learn · Grow · Achieve</span><br>hellolivingstoneacademy@gmail.com<br>Office of Administration</td></tr></table></div>';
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
 const logo64=logo.split(',')[1];if(!logo64)throw Error('Academy logo unavailable.');
 const replyHeaders=st.replyHeaders?.messageId?['In-Reply-To: '+st.replyHeaders.messageId,'References: '+((st.replyHeaders.references||st.replyHeaders.messageId))]:[];
 const lines=[...(send?['From: Livingstone Academy <'+LA_GMAIL_SENDER+'>']:['X-Unsent: 1']),'To: '+st.recipient,'Subject: '+laMailHeader(st.subject),...replyHeaders,'MIME-Version: 1.0','Content-Type: multipart/mixed; boundary="'+boundary+'"','','--'+boundary,'Content-Type: multipart/related; boundary="'+related+'"','','--'+related,'Content-Type: multipart/alternative; boundary="'+alt+'"','','--'+alt,'Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',laMailFold(laMailEncode(laMailPlain(st))),'--'+alt,'Content-Type: text/html; charset=UTF-8','Content-Transfer-Encoding: base64','',laMailFold(laMailEncode(laMailHTML(st,'cid:livingstone-logo'))),'--'+alt+'--','--'+related,'Content-Type: image/png','Content-ID: <livingstone-logo>','Content-Disposition: inline; filename="academy-logo.png"','Content-Transfer-Encoding: base64','',laMailFold(logo64),'--'+related+'--'];
 for(const f of files){let name=String(f.name).replace(/[^a-zA-Z0-9_.-]/g,'_');lines.push('--'+boundary,'Content-Type: '+(/^[a-zA-Z0-9.+-]+\/[a-zA-Z0-9.+-]+$/.test(f.type||'')?f.type:'application/octet-stream')+'; name="'+name+'"','Content-Disposition: attachment; filename="'+name+'"','Content-Transfer-Encoding: base64','',laMailFold(laMailB64(new Uint8Array(await f.blob.arrayBuffer()))))}
 lines.push('--'+boundary+'--','');return new Blob([lines.join(crlf)],{type:'message/rfc822'});
}
async function laMailExport(send=false){
 const st=laMailState;if(!st||st.busy)return;const status=document.getElementById('la-mail-status'),button=document.getElementById(send?'la-mail-send':'la-mail-export');
 if(!/^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\]+$/.test(st.recipient.trim())||!st.subject.trim()||!st.body.trim()){status.textContent='Enter one valid recipient, a subject and a message.';return}
 if(st.type==='results'&&st.record&&st.recipient.trim().toLowerCase()!==laMailStudent(st.record).email.toLowerCase()){status.textContent='For academic records, the recipient must match the registered student email.';return}
 if(st.type==='welcome'&&st.student.email&&st.recipient.trim().toLowerCase()!==st.student.email.toLowerCase()){status.textContent='The welcome guide must use the selected student email.';return}
 st.recipient=st.recipient.trim();if(send&&!laGmailReady()){status.textContent='Connect the official Gmail account first.';laGmailControls();return}st.busy=true;button.disabled=true;
 const close=document.getElementById('la-mail-close');close.disabled=true;
 const dialog=document.getElementById('la-mail-dialog');const inputs=[...dialog.querySelectorAll('input,select,textarea,button')].filter(e=>e!==button&&e!==close);const disabled=inputs.map(e=>e.disabled);inputs.forEach(e=>e.disabled=true);
 try{status.textContent='Preparing branded PDF attachments…';let files=[];for(const i of st.selected)files.push(await laMailPDF(i,st));files.push(...st.files.map(f=>({name:f.name,blob:f,type:f.type})));if(files.reduce((a,f)=>a+f.blob.size,0)>17*1024*1024)throw Error('Attachments exceed the 17 MB draft limit. Remove some files.');const blob=await laMailBuildEML(st,files,await laLogo(),send);if(send){if(!confirm('Send from '+LA_GMAIL_SENDER+' to '+st.recipient+'?\nSubject: '+st.subject+'\n'+files.length+' attachment(s):\n'+files.map(f=>f.name).join('\n'))){status.textContent='Cancelled. No email sent.';return}status.textContent='Submitting message to Gmail…';const id=await laGmailSend(blob);status.textContent='Gmail accepted the message. '+files.length+' attachment(s). Message ID: '+id;st.sent=true;}else{laMailDownload(blob,'Livingstone_Academy_'+laMailSafeName(st.student.name||st.type)+'.eml');status.textContent='Draft downloaded with '+files.length+' attachment(s). Nothing has been sent. Open in a compatible email client and review before sending.'}}
 catch(e){status.textContent=e.message||String(e)}finally{st.busy=false;button.disabled=false;close.disabled=false;inputs.forEach((e,i)=>e.disabled=disabled[i]);laGmailControls()}
}

/* Server-side Gmail authorization and sending. No OAuth or Gmail tokens are stored in the browser. */
const LA_GMAIL_SENDERS=['hellolivingstoneacademy@gmail.com','livingstonmwaki12@gmail.com'];
let LA_GMAIL_SENDER=LA_GMAIL_SENDERS[0];
let laGmailStatus=null,laGmailConnecting=false,laMailboxMessages=[],laMailboxAttachments=[],laGmailAutoTimer=null;
function laGmailReady(){return !!laGmailStatus?.connected}
async function laGmailInvoke(name,body={}){const {data,error}=await db.functions.invoke(name,{body});if(error)throw error;if(data?.error)throw Error(data.error);return data}
async function laGmailStatusRefresh(){
 try{laGmailStatus=await laGmailInvoke('gmail-auth',{action:'status'});if(laGmailStatus?.gmail_email)LA_GMAIL_SENDER=laGmailStatus.gmail_email}catch(e){laGmailStatus={connected:false,sync_error:e.message}}
 laGmailControls()
}
function laGmailControls(){
 const host=document.getElementById('la-gmail-controls'),send=document.getElementById('la-mail-send');if(!host||!send)return;
 const ready=laGmailReady();
 send.disabled=!ready||!!laMailState?.busy||!!laMailState?.sent;
 host.innerHTML='<div class="la-gmail-panel"><nav class="la-mail-nav" aria-label="Communication Centre"><button type="button" data-la-nav="inbox">Inbox</button><button type="button" data-la-nav="sent">Sent</button><button type="button" data-la-nav="drafts">Drafts</button><button type="button" data-la-nav="compose">Compose</button><button type="button" data-la-nav="settings">Settings</button></nav><div class="row"><div><small>AUTHORIZED GMAIL ACCOUNT</small><p class="compact"><b>LIVINGSTONE ACADEMY</b> · '+(laGmailStatus?.gmail_email||LA_GMAIL_SENDER)+'</p><small>'+ (ready?'Gmail connected':laGmailStatus?.refresh_needs_reconnect||laGmailStatus?.status==='revoked'?'Reconnection required':'Gmail not connected')+'</small><small> · '+(laGmailStatus?.last_sync_at?'Last sync '+esc(new Date(laGmailStatus.last_sync_at).toLocaleString()):'Not synchronized')+'</small></div><div><button type="button" class="secondary" id="la-gmail-refresh">Refresh</button><button type="button" id="la-gmail-connect">'+(ready?'Disconnect Gmail':'Connect Gmail')+'</button></div></div><small id="la-gmail-status" role="status">'+esc(laGmailStatus?.sync_error||'')+'</small><div id="la-mailbox-results"></div></div>';
 document.getElementById('la-gmail-connect').onclick=()=>ready?laGmailDisconnect():laGmailConnect();
 document.getElementById('la-gmail-refresh').onclick=()=>laGmailSync(true);
 host.querySelectorAll('[data-la-nav]').forEach(b=>b.onclick=()=>laGmailNav(b.dataset.laNav));
 if(!laGmailStatus)laGmailStatusRefresh();
 if(ready&&!laGmailAutoTimer){laGmailSync(false);laGmailAutoTimer=setInterval(()=>laGmailSync(false),5*60*1000)}
}
async function laGmailConnect(){
 if(role!=='teacher'||!userProfile?.teacher||laGmailConnecting)return;
 laGmailConnecting=true;laGmailControls();
 try{
  const data=await laGmailInvoke('gmail-auth',{action:'authorize'});
  const popup=window.open(data.authorizationUrl,'la-gmail-oauth','popup=yes,width=720,height=760');
  if(!popup)throw Error('Allow popups to authorize the official Gmail account.');
  window.addEventListener('message',function connected(event){if(event.origin===location.origin||event.origin==='https://nildaproduction.github.io'){if(event.data?.type==='la-gmail-connected'){window.removeEventListener('message',connected);laGmailConnecting=false;laGmailStatusRefresh();laGmailSync(true)}}},{once:false});
 }catch(e){laGmailConnecting=false;laGmailStatus={connected:false,sync_error:e.message};laGmailControls()}
}
async function laGmailDisconnect(){
 try{await laGmailInvoke('gmail-auth',{action:'disconnect'});laGmailStatus={connected:false};laGmailControls()}catch(e){const status=document.getElementById('la-gmail-status');if(status)status.textContent=e.message}
}
async function laGmailSync(manual=false){
 const status=document.getElementById('la-gmail-status');if(status)status.textContent=manual?'Synchronizing Gmail…':'';
 try{
  const data=await laGmailInvoke('gmail-sync',{initial:false});
  laMailboxMessages=data.messages||[];laMailboxAttachments=data.attachments||[];laGmailStatus={...(laGmailStatus||{}),last_sync_at:data.lastSyncAt};
  laGmailControls();laGmailNav('inbox');
 }catch(e){if(status)status.textContent=e.message}
}
function laGmailNav(name){
 const host=document.getElementById('la-mailbox-results');if(!host)return;
 host.querySelector&&host.querySelectorAll('.la-mail-nav button').forEach(()=>{});
 if(name==='compose'){laMailState&&laMailState.student?laMailRenderPreview():null;host.innerHTML='<p class="muted">Use the editor to compose a new message.</p>';return}
 if(name==='drafts'){
  let drafts=[];try{drafts=JSON.parse(localStorage.getItem('la_email_drafts')||'[]')}catch{}
  host.innerHTML=drafts.length?'<label>Search drafts<input id="la-draft-search" type="search"></label>'+drafts.map((d,i)=>'<article class="la-mail-message"><b>'+esc(d.subject||'Untitled')+'</b><p>'+esc(d.body||'')+'</p><button type="button" data-la-draft="'+i+'" class="secondary">Open draft</button></article>').join(''):'<p class="muted">No saved drafts.</p>';
  host.querySelectorAll('[data-la-draft]').forEach(b=>b.onclick=()=>{let d=drafts[Number(b.dataset.laDraft)];if(!d)return;laMailState.recipient=d.recipient||'';laMailState.subject=d.subject||'';laMailState.body=d.body||'';document.getElementById('la-mail-to').value=laMailState.recipient;document.getElementById('la-mail-subject').value=laMailState.subject;document.getElementById('la-mail-body').value=laMailState.body;laMailRenderPreview()});
  return
 }
 if(name==='settings'){host.innerHTML='<div><p><b>Authorized accounts:</b><br>'+LA_GMAIL_SENDERS.map(e=>esc(e)).join('<br>')+'</p><p class="muted">Google refresh tokens are stored encrypted server-side. Gmail data is restricted to authorized teachers and administrators. External testing mode may require reconnection after seven days.</p></div>';return}
 const inbound=name==='inbox';
 const messages=laMailboxMessages.filter(m=>inbound?(m.direction==='inbound'):(m.direction==='outbound'));
 host.innerHTML='<label><input id="la-mail-search" type="search" placeholder="Search student, sender or subject"></label>'+(!messages.length?'<p class="muted">No '+name+' messages. Use Refresh to synchronize.</p>':messages.map(m=>{
  const attachments=laMailboxAttachments.filter(a=>a.message_id===m.id);
  return '<article class="la-mail-message '+(m.unread?'unread':'')+'" data-la-message="'+esc(m.id)+'"><div class="row"><b>'+esc(m.subject||'(No subject)')+'</b>'+ (m.unread?' <span class="tag">Unread</span>':'')+'</div><small>'+esc(m.from_address||m.to_addresses?.join(', ')||'')+' · '+(m.internal_date?esc(new Date(m.internal_date).toLocaleString()):'')+'</small><p>'+esc(m.snippet||m.plain_body||'')+'</p>'+attachments.map(a=>'<button type="button" data-la-download="'+esc(a.id)+'" class="secondary">Download '+esc(a.filename||'attachment')+'</button>').join('')+'<button type="button" data-la-reply="'+esc(m.thread_id)+'" class="secondary">Reply</button></article>'
 }).join(''));
 const search=document.getElementById('la-mail-search');if(search)search.oninput=()=>{const v=search.value.toLowerCase();host.querySelectorAll('.la-mail-message').forEach(card=>card.style.display=card.textContent.toLowerCase().includes(v)?'':'none')};
 host.querySelectorAll('[data-la-reply]').forEach(b=>b.onclick=()=>{if(!laMailState)return;laMailState.threadId=b.dataset.laReply;laMailState.type='reply';const original=laMailboxMessages.find(m=>m.thread_id===laMailState.threadId);laMailState.recipient=original?.from_address?.replace(/^.*<([^>]+)>.*$/,'$1')||laMailState.recipient;laMailState.replyHeaders={messageId:original?.raw_headers?.['Message-ID']||original?.raw_headers?.['Message-Id']||'',references:original?.raw_headers?.References||''};laMailState.subject=(original?.subject||'').toLowerCase().startsWith('re:')?'': 'Re: '+(original?.subject||'Reply');laMailState.subject=(laMailState.subject||'');document.getElementById('la-mail-to').value=laMailState.recipient;document.getElementById('la-mail-subject').value=laMailState.subject;laMailState.body='';document.getElementById('la-mail-body').value='';laMailRenderPreview()});
 host.querySelectorAll('[data-la-download]').forEach(b=>b.onclick=()=>laGmailDownload(b.dataset.laDownload));
}
async function laGmailDownload(attachmentId){
 try{
  const data=await laGmailInvoke('gmail-sync',{action:'download',attachmentId});
  const binary=atob(data.base64.replace(/-/g,'+').replace(/_/g,'/'));const bytes=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
  const blob=new Blob([bytes],{type:data.mimeType||'application/octet-stream'});laMailDownload(blob,data.filename||'attachment');
 }catch(e){const status=document.getElementById('la-gmail-status');if(status)status.textContent=e.message}
}
async function laMailSaveDraft(){
 if(!laMailState)return;
 const draft={recipient:laMailState.recipient||'',subject:laMailState.subject||'',body:laMailState.body||'',savedAt:new Date().toISOString()};
 let drafts=[];try{drafts=JSON.parse(localStorage.getItem('la_email_drafts')||'[]')}catch{}
 drafts.unshift(draft);drafts=drafts.slice(0,25);localStorage.setItem('la_email_drafts',JSON.stringify(drafts));
 const status=document.getElementById('la-mail-status');if(status)status.textContent='Draft saved locally.';
 if(db?.from){try{const {data}=await db.auth.getUser();if(data?.user?.id)await db.from('la_gmail_drafts').insert({user_id:data.user.id,to_addresses:draft.recipient?[draft.recipient]:[],subject:draft.subject,body:draft.body})}catch{}}
}
async function laGmailSend(blob){
 if(!laGmailReady())throw Error('Gmail is not connected. Reconnect in Communication Centre.');
 const bytes=new Uint8Array(await blob.arrayBuffer());if(bytes.length>34*1024*1024)throw Error('Email exceeds the 34 MB server limit.');
 const raw=laMailB64(bytes).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 const idempotencyKey=crypto.randomUUID();
 const data=await laGmailInvoke('gmail-send',{recipient:laMailState.recipient,subject:laMailState.subject,raw,threadId:laMailState.threadId||undefined,attachmentCount:laMailState.selected.size+laMailState.files.length,idempotencyKey});
 return data.id;
}
