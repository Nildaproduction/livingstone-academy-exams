/* Livingstone Academy Communication Centre — teacher-only draft composer.
 No email is sent until a separate authorised sending integration is configured. */
let laMailState=null;
const LA_MAIL_PORTAL='https://nildaproduction.github.io/livingstone-academy-exams/student.html';
const LA_MAIL_DOCS=['Certificate of Achievement','Academic Transcript','Corrected Examination','Progress Report Card','Examination Paper','Personalised Revision Plan'];
const LA_MAIL_TYPES={results:'Academic results & documents',welcome:'Student welcome',payment:'Payment correspondence',partnership:'Partnership',general:'General correspondence'};
function laMailDefaults(type,student,record){
 const first=(student.name||'').trim().split(/\s+/)[0],greeting=first?'Bonjour '+first+',':'Bonjour,',exam=record?.title||'Évaluation d’anglais';
 const map={
 results:{subject:'Livingstone Academy | Vos résultats – '+exam,title:'Vos résultats académiques',body:greeting+'\n\nVos résultats sont désormais disponibles. Retrouvez les documents académiques sélectionnés en pièces jointes et consultez votre espace élève.\n\nJe vous invite à utiliser votre plan de révision pour consolider vos acquis.'},
 welcome:{subject:'Livingstone Academy | Bienvenue',title:'Bienvenue à Livingstone Academy',body:greeting+'\n\nVotre espace élève vous permet de passer vos examens, de suivre votre progression et de consulter vos documents. Créez ou activez votre compte avec votre adresse email personnelle, puis choisissez votre propre mot de passe. Ne communiquez jamais votre mot de passe.'},
 payment:{subject:'Livingstone Academy | Suivi de paiement',title:'Suivi de vos règlements',body:greeting+'\n\nJe vous écris au sujet du règlement de vos cours d’anglais. Vous trouverez les informations correspondantes ci-dessous.\n\n'},
 partnership:{subject:'Livingstone Academy | Proposition de collaboration',title:'Proposition de partenariat',body:'Madame, Monsieur,\n\nLivingstone Academy souhaite explorer les possibilités de collaboration avec votre établissement dans le domaine de l’enseignement de l’anglais et de l’accompagnement linguistique.'},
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
 d.innerHTML='<div class="la-mail-head"><div><small class="tag">LIVINGSTONE ACADEMY</small><h2 id="la-mail-title">Communication Centre</h2></div><button type="button" id="la-mail-close" class="secondary" aria-label="Close">×</button></div><p class="muted">Prepare and review your message. Direct sending is not connected yet; export an email draft with attachments.</p><div class="la-mail-layout"><div class="la-mail-editor"><label>Template<select id="la-mail-type">'+Object.entries(LA_MAIL_TYPES).filter(([k])=>k!=='results'||record).map(([k,v])=>'<option value="'+k+'" '+(k===type?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label><label>Recipient (one email address)<input id="la-mail-to" type="email" value="'+esc(laMailState.recipient)+'"></label><label>Student / recipient name<input id="la-mail-name" value="'+esc(student.name||'')+'"></label><label>Subject<input id="la-mail-subject" value="'+esc(defaults.subject)+'"></label><label>Email heading<input id="la-mail-heading" value="'+esc(defaults.title)+'"></label><label>Message<textarea id="la-mail-body" rows="10">'+esc(defaults.body)+'</textarea></label><h3>Attachments</h3><div id="la-mail-attachments"></div><label>Add supporting files<input id="la-mail-files" type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx"></label><p id="la-mail-status" role="status" class="muted"></p><div class="row"><button id="la-mail-export" type="button">Download email draft (.eml)</button><button id="la-mail-copy" type="button" class="secondary">Copy message</button></div></div><div><h3>Email preview</h3><div id="la-mail-preview"></div></div></div>';
 document.body.appendChild(d);const get=id=>document.getElementById(id);
 d.querySelector('#la-mail-close').onclick=()=>{if(!laMailState?.busy)d.close()};
 d.addEventListener('cancel',e=>{if(laMailState?.busy)e.preventDefault()});
 d.addEventListener('close',()=>{d.remove();laMailState=null},{once:true});
 for(const [id,key] of [['la-mail-to','recipient'],['la-mail-subject','subject'],['la-mail-heading','title'],['la-mail-body','body']])get(id).oninput=e=>{laMailState[key]=e.target.value;if(key==='recipient')laMailState.generated.delete(6);laMailRenderPreview()};
 get('la-mail-name').oninput=e=>{laMailState.student.name=e.target.value;laMailState.generated.clear();laMailRenderPreview()};
 get('la-mail-type').onchange=e=>{const st=laMailState;st.type=e.target.value;const v=laMailDefaults(st.type,st.student,st.record);Object.assign(st,v);st.selected=new Set(st.type==='results'?[0,1,2,3,4,5]:st.type==='welcome'?[6]:[]);st.generated.clear();get('la-mail-subject').value=v.subject;get('la-mail-heading').value=v.title;get('la-mail-body').value=v.body;laMailAttachments();laMailRenderPreview()};
 get('la-mail-files').onchange=e=>{laMailState.files.push(...Array.from(e.target.files));e.target.value='';laMailAttachments();laMailRenderPreview()};
 get('la-mail-export').onclick=()=>laMailExport();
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
function laMailPlain(st){return st.body+'\n\n'+(st.type==='results'||st.type==='welcome'?'Espace élève : '+LA_MAIL_PORTAL+'\n\n':'')+'Bien cordialement,\nLivingstone Mwakisha\nFondateur et professeur d’anglais\nLivingstone Academy\nLearn · Grow · Achieve'}
function laMailHTML(st,logo){
 const rec=st.record,points=rec?total(rec.marks):0,maximum=rec?max(rec.questions):0,percent=maximum?Math.round(points/maximum*1000)/10:0;
 const docnames=[...st.selected].map(i=>i===6?'Guide de connexion':LA_MAIL_DOCS[i]).concat(st.files.map(f=>f.name));
 const link=st.type==='results'||st.type==='welcome';
 return '<div style="background:#ded9cc;padding:16px;font-family:Helvetica,Arial,sans-serif;color:#34424c;line-height:1.65;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;margin:auto;background:#eeebe3;border-collapse:collapse;"><tr><td align="center" style="padding:25px 20px;background:#172e45;border-bottom:3px solid #b59a60;"><img src="'+esc(logo)+'" width="76" height="76" alt="Livingstone Academy logo" style="display:block;margin:auto;object-fit:contain;"><h1 style="font:normal 27px Georgia,Times New Roman,serif;color:#f1eadb;margin:12px 0 4px;">Livingstone Academy</h1><div style="color:#d1ba82;font-size:12px;">Learn · Grow · Achieve</div></td></tr><tr><td style="padding:25px 26px;"><div style="color:#756443;font-size:11px;letter-spacing:1px;">COMMUNICATION OFFICIELLE</div><h2 style="font:normal 25px Georgia,Times New Roman,serif;color:#24394c;margin:8px 0 20px;">'+esc(st.title)+'</h2><div style="font-size:16px;line-height:1.7;">'+esc(st.body).replace(/\r?\n/g,'<br>')+'</div>'+(st.type==='results'&&rec?'<table role="presentation" width="100%" cellpadding="14" cellspacing="0" style="background:#e2ded3;margin:23px 0;"><tr><td style="color:#24394c;"><small>'+esc(rec.title||'Assessment')+'</small><br><strong style="font-size:27px;">'+points+' / '+maximum+'</strong><br><span style="font-size:13px;">Note finale</span></td><td style="color:#24394c;"><small>Grade</small><br><strong style="font-size:27px;">'+grade(percent)+'</strong><br><span style="font-size:13px;color:#356150;">'+(percent>=50?'Réussi':'À renforcer')+'</span></td></tr></table>':'')+(docnames.length?'<h3 style="font:normal 20px Georgia,serif;color:#24394c;margin:24px 0 8px;">Pièces jointes</h3>'+docnames.map(n=>'<div style="border-bottom:1px solid #d1cbbf;padding:8px 0;font-size:14px;">'+esc(n)+'</div>').join(''):'')+(link?'<p style="margin:26px 0;"><a href="'+LA_MAIL_PORTAL+'" style="display:inline-block;background:#30495d;padding:12px 19px;border-radius:6px;color:#f0ece3;text-decoration:none;font-weight:bold;">Accéder à mon espace élève</a></p>':'')+'<p style="margin-top:26px;">Bien cordialement,<br><strong style="color:#24394c;">Livingstone Mwakisha</strong><br><span style="font-size:14px;color:#58616a;">Fondateur et professeur d’anglais</span></p></td></tr><tr><td align="center" style="background:#ded9cc;padding:20px;font-size:12px;color:#34424c;">LIVINGSTONE ACADEMY<br><span style="color:#756443;">Learn · Grow · Achieve</span><br>Communication académique privée</td></tr></table></div>';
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
async function laMailBuildEML(st,files,logo){
 const boundary='la-'+crypto.randomUUID(),related='related-'+crypto.randomUUID(),alt='alt-'+crypto.randomUUID(),crlf='\r\n';
 const logo64=logo.split(',')[1];if(!logo64)throw Error('Academy logo unavailable.');
 const lines=['X-Unsent: 1','To: '+st.recipient,'Subject: '+laMailHeader(st.subject),'MIME-Version: 1.0','Content-Type: multipart/mixed; boundary="'+boundary+'"','','--'+boundary,'Content-Type: multipart/related; boundary="'+related+'"','','--'+related,'Content-Type: multipart/alternative; boundary="'+alt+'"','','--'+alt,'Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',laMailFold(laMailEncode(laMailPlain(st))),'--'+alt,'Content-Type: text/html; charset=UTF-8','Content-Transfer-Encoding: base64','',laMailFold(laMailEncode(laMailHTML(st,'cid:livingstone-logo'))),'--'+alt+'--','--'+related,'Content-Type: image/png','Content-ID: <livingstone-logo>','Content-Disposition: inline; filename="academy-logo.png"','Content-Transfer-Encoding: base64','',laMailFold(logo64),'--'+related+'--'];
 for(const f of files){let name=String(f.name).replace(/[^a-zA-Z0-9_.-]/g,'_');lines.push('--'+boundary,'Content-Type: '+(/^[a-zA-Z0-9.+-]+\/[a-zA-Z0-9.+-]+$/.test(f.type||'')?f.type:'application/octet-stream')+'; name="'+name+'"','Content-Disposition: attachment; filename="'+name+'"','Content-Transfer-Encoding: base64','',laMailFold(laMailB64(new Uint8Array(await f.blob.arrayBuffer()))))}
 lines.push('--'+boundary+'--','');return new Blob([lines.join(crlf)],{type:'message/rfc822'});
}
async function laMailExport(){
 const st=laMailState;if(!st||st.busy)return;const status=document.getElementById('la-mail-status'),button=document.getElementById('la-mail-export');
 if(!/^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\]+$/.test(st.recipient.trim())||!st.subject.trim()||!st.body.trim()){status.textContent='Enter one valid recipient, a subject and a message.';return}
 if(st.type==='results'&&st.record&&st.recipient.trim().toLowerCase()!==laMailStudent(st.record).email.toLowerCase()){status.textContent='For academic records, the recipient must match the registered student email.';return}
 if(st.type==='welcome'&&st.student.email&&st.recipient.trim().toLowerCase()!==st.student.email.toLowerCase()){status.textContent='The welcome guide must use the selected student email.';return}
 st.recipient=st.recipient.trim();st.busy=true;button.disabled=true;
 const close=document.getElementById('la-mail-close');close.disabled=true;
 const dialog=document.getElementById('la-mail-dialog');const inputs=[...dialog.querySelectorAll('input,select,textarea,button')].filter(e=>e!==button&&e!==close);const disabled=inputs.map(e=>e.disabled);inputs.forEach(e=>e.disabled=true);
 try{status.textContent='Preparing branded PDF attachments…';let files=[];for(const i of st.selected)files.push(await laMailPDF(i,st));files.push(...st.files.map(f=>({name:f.name,blob:f,type:f.type})));if(files.reduce((a,f)=>a+f.blob.size,0)>17*1024*1024)throw Error('Attachments exceed the 17 MB draft limit. Remove some files.');const blob=await laMailBuildEML(st,files,await laLogo());laMailDownload(blob,'Livingstone_Academy_'+laMailSafeName(st.student.name||st.type)+'.eml');status.textContent='Draft downloaded with '+files.length+' attachment(s). Nothing has been sent. Open in a compatible email client and review before sending.'}
 catch(e){status.textContent=e.message||String(e)}finally{st.busy=false;button.disabled=false;close.disabled=false;inputs.forEach((e,i)=>e.disabled=disabled[i])}
}
