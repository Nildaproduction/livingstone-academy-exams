/* Livingstone Academy: private result data is provided by the authenticated teacher
   or the completed student's access-code session. No personal data is bundled. */
const LA_TITLES=['Certificate of Achievement','Academic Transcript','Corrected Examination','English Progress Report Card'];
const LA_FILES=['Certificate','Academic_Transcript','Corrected_Examination','English_Progress_Report_Card'];
const LA_LOGO='assets/livingstone-monogram.png';
const LA_COLORS={navy:[10,35,66],deep:[24,57,79],gold:[199,162,71],cream:[248,243,230],muted:[82,101,110],line:[222,220,207],white:[255,255,255],green:[34,100,81],red:[151,65,52]};
function downloads(){return '<div class="document-panel"><h3>Academic documents</h3><p>Download your PDF files directly. Unreleased results are marked as draft.</p><div class="doc-grid">'+LA_TITLES.map((t,i)=>'<button class="pdf-download" onclick="downloadPDF('+i+',this)">'+t+' <span>PDF ↓</span></button>').join('')+'</div></div>'}
function laDate(value){return value?new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Paris'}).format(new Date(value)):'Pending'}
function laGroups(questions,marks){let s={};questions.forEach((v,i)=>{const a=s[v[0]]||(s[v[0]]={earned:0,max:0});a.earned+=Number(marks[i]??0);a.max+=Number(v[1])});return Object.entries(s).map(([name,v])=>({name,...v,pct:v.earned/v.max*100}))}
async function laLogo(){const img=new Image();img.src=LA_LOGO;await img.decode();const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;canvas.getContext('2d').drawImage(img,0,0);return canvas.toDataURL('image/png')}
function laFeedback(groups){const strongest=groups.filter(g=>g.pct>=90).map(g=>g.name), priorities=[...groups].sort((a,b)=>a.pct-b.pct).slice(0,2).map(g=>g.name);return (strongest.length?'Strong results in '+strongest.join(', ')+'. ':'')+'Revision priorities: '+priorities.join(', ')+'. Continue short reading, speaking, listening and writing exercises regularly.'}
function buildAcademyPDF(kind,x,questions,expected,logo){
 const C=LA_COLORS,marks=x.marks||{},name=x.student_name||x.name||'Student',draft=!x.released,profile=x.learning_profile||{},score=Object.values(marks).reduce((a,b)=>a+Number(b),0),maximum=questions.reduce((a,v)=>a+Number(v[1]),0),groups=laGroups(questions,marks),date=laDate(x.submitted_at),ref=String(x.id||'Pending'),teacher='Livingstone Mwakisha',notes=profile.feedback||laFeedback(groups),doc=new window.jspdf.jsPDF({orientation:kind===0?'landscape':'portrait',unit:'mm',format:'a4'});
 doc.setProperties({title:LA_TITLES[kind]+' | '+name,author:'Livingstone Academy',subject:x.title||'English Progress Assessment 2026'});
 const W=doc.internal.pageSize.getWidth(),H=doc.internal.pageSize.getHeight();let y=0;
 const fill=c=>doc.setFillColor(...c),ink=c=>doc.setTextColor(...c),stroke=c=>doc.setDrawColor(...c),f=(size,font='helvetica',style='normal')=>{doc.setFont(font,style);doc.setFontSize(size)};
 const txt=(s,x,y,opts)=>doc.text(String(s??''),x,y,opts);
 const centered=(s,y,size,font='helvetica',style='normal')=>{f(size,font,style);txt(s,W/2,y,{align:'center'})};
 const seal=(x,y,w)=>doc.addImage(logo,'PNG',x,y,w,w,'LA-SEAL','FAST');
 const hr=(x1,y,x2)=>{stroke(C.line);doc.setLineWidth(.3);doc.line(x1,y,x2,y)};
 if(kind===0){
  fill(C.cream);doc.rect(0,0,W,H,'F');stroke(C.gold);doc.setLineWidth(.85);doc.rect(6,6,W-12,H-12);doc.setLineWidth(.25);doc.rect(9,9,W-18,H-18);
  fill(C.navy);doc.triangle(0,0,49,0,0,49,'F');doc.triangle(W,H,W-49,H,W,H-49,'F');stroke(C.gold);doc.setLineWidth(.7);doc.line(0,52,52,0);doc.line(W-52,H,W,H-52);
  seal(W/2-14,12,28);ink(C.navy);centered('LIVINGSTONE ACADEMY',46,13,'helvetica','bold');ink(C.gold);centered('Learn · Grow · Achieve',52,9);
  ink(C.navy);centered('Certificate of Achievement',68,31,'times','normal');ink(C.muted);centered('This certificate is awarded to',78,11);
  ink(C.navy);f(30,'times','bold');let nlines=doc.splitTextToSize(name,235);if(nlines.length>1)f(22,'times','bold');nlines=doc.splitTextToSize(name,235);doc.text(nlines,W/2,nlines.length>1?89:94,{align:'center'});
  stroke(C.gold);doc.setLineWidth(.35);doc.line(62,103,W-62,103);
  const resultPct=maximum?Math.round(score/maximum*1000)/10:0;
  const letter=resultPct>=90?'A+':resultPct>=80?'A':resultPct>=70?'B':resultPct>=60?'C':resultPct>=50?'D':'E';
  const status=draft?'Provisional':resultPct>=50?'Passed':'Below pass threshold';
  ink(C.navy);let title='For completing '+(x.title||'the English Progress Assessment 2026');f(13,'times');let examLines=doc.splitTextToSize(title,235);if(examLines.length>1)f(10,'times');doc.text(doc.splitTextToSize(title,235).slice(0,2),W/2,111,{align:'center'});
  centered((x.level||'A1–A2')+' assessment target  |  '+(x.country||'Country not recorded'),121,9);
  fill(C.navy);doc.roundedRect(W/2-64,126,128,19,2.5,2.5,'F');ink(C.white);
  f(9,'helvetica','normal');txt('FINAL MARKS',W/2-37,132,{align:'center'});txt('GRADE',W/2+4,132,{align:'center'});txt('RESULT',W/2+38,132,{align:'center'});
  f(18,'helvetica','bold');txt(score+' / '+maximum,W/2-37,140,{align:'center'});txt(letter,W/2+4,140,{align:'center'});f(status.length>15?8:12,'helvetica','bold');txt(status,W/2+38,139.5,{align:'center'});
  stroke(C.gold);doc.setLineWidth(.2);doc.line(W/2-13,129,W/2-13,142);doc.line(W/2+20,129,W/2+20,142);
  ink(C.navy);centered('AREAS ASSESSED',153,9,'helvetica','bold');
  const labels={'Listening':'Listening','Dictation':'Dictation & Spelling','Daily routine':'Daily Routine','Hobbies':'Hobbies','Vocabulary':'Vocabulary','Grammar':'Grammar','Travel and hospitality':'Travel & Hospitality','Reading':'Reading Comprehension'};
  const areaText=groups.map(g=>labels[g.name]||g.name).join('  •  ');f(10,'helvetica');let areas=doc.splitTextToSize(areaText,245);if(areas.length>3){f(8,'helvetica');areas=doc.splitTextToSize(areaText,245)}if(areas.length>3){areas=areas.slice(0,2).concat('Additional assessed areas: see academic transcript.')}doc.text(areas,W/2,159,{align:'center'});
  if(draft){ink(C.red);centered('DRAFT — NOT APPROVED',10.5,8,'helvetica','bold')}
  ink(C.navy);f(12,'times','italic');txt(teacher,67,181,{align:'center'});f(10);txt(date,W-67,181,{align:'center'});stroke(C.gold);doc.line(31,184,103,184);doc.line(W-103,184,W-31,184);f(8);txt('Founder & English Teacher',67,189,{align:'center'});txt('Assessment date',W-67,189,{align:'center'});
  ink(C.muted);centered('Internal academy assessment — not an accredited CEFR qualification',195,7.5);centered('Certificate ID: '+ref+'  |  hellolivingstoneacademy@gmail.com',200,7);
  return doc;
 }
 function header(continuation=false){
  fill(C.navy);doc.rect(0,0,W,34,'F');fill(C.gold);doc.rect(0,34,W,1.2,'F');seal(13,5,24);ink(C.white);f(12,'helvetica','bold');txt('LIVINGSTONE ACADEMY',43,12);f(8);txt('hellolivingstoneacademy@gmail.com',43,18);f(18,'times','normal');txt(LA_TITLES[kind],43,28);
  if(draft){ink(C.red);f(9,'helvetica','bold');txt('DRAFT — NOT APPROVED',W-14,40,{align:'right'})}
  y=continuation?47:45;if(continuation){ink(C.muted);f(9);txt(name+'  |  '+date,15,43)}
 }
 function page(){doc.addPage();header(true)}
 function ensure(h){if(y+h>277)page()}
 function paragraph(s,size=10.5,color=C.navy,style='normal',after=4){
  f(size,'helvetica',style);const lines=doc.splitTextToSize(String(s??''),180);for(let i=0;i<lines.length;i++){ensure(5.4);ink(color);f(size,'helvetica',style);txt(lines[i],15,y);y+=5.2}y+=after;
 }
 function title(s){ensure(13);y+=3;ink(C.navy);f(15,'times','bold');txt(s,15,y);y+=3;hr(15,y,195);y+=6}
 function meta(){
  fill(C.cream);doc.roundedRect(15,y,180,27,2,2,'F');ink(C.muted);f(8,'helvetica','bold');txt('STUDENT',19,y+5);txt('ASSESSMENT DATE',137,y+5);ink(C.navy);f(16,'times','bold');doc.text(doc.splitTextToSize(name,110),19,y+13);f(10);txt(date,137,y+12);ink(C.muted);f(9);txt('Country: '+(x.country||'Not recorded'),19,y+22);txt('Target: '+(x.level||'A1–A2'),137,y+22);y+=34;
 }
 function sectionTable(){
  ensure(16);fill(C.navy);doc.roundedRect(15,y,180,9,1,1,'F');ink(C.white);f(9,'helvetica','bold');txt('ASSESSMENT AREA',19,y+6);txt('MARK',151,y+6,{align:'right'});txt('ACHIEVEMENT',190,y+6,{align:'right'});y+=10;
  groups.forEach((g,i)=>{ensure(10);if(i%2===0){fill(C.cream);doc.rect(15,y,180,9,'F')}ink(C.navy);f(10);txt(g.name,19,y+6);txt(g.earned+' / '+g.max,151,y+6,{align:'right'});txt(Math.round(g.pct)+'%',190,y+6,{align:'right'});y+=9});
  ensure(12);fill(C.deep);doc.rect(15,y,180,10,'F');ink(C.white);f(11,'helvetica','bold');txt('TOTAL',19,y+6.8);txt(score+' / '+maximum,151,y+6.8,{align:'right'});txt((maximum?Math.round(score/maximum*1000)/10:0)+'%',190,y+6.8,{align:'right'});y+=16;
 }
 header();meta();
 if(kind===1){
  title('Assessment results');sectionTable();paragraph('Assessment: '+(x.title||'Final English Progress Assessment 2026')+'. The marks are internal assessment results, not an accredited CEFR proficiency rating.',10,C.muted);
  title('Academic record');paragraph('Assessment date: '+date);paragraph('Recorded result: '+score+' / '+maximum,11,C.navy,'bold');paragraph('Teacher: '+teacher+' — Founder & English Teacher');paragraph('Record ID: '+ref,9,C.muted);
 }else if(kind===2){
  paragraph('Recorded score: '+score+' / '+maximum+'  |  '+questions.length+' questions',12,C.navy,'bold');
  paragraph('The original response, expected answer and recorded marks are shown for each question. Listening and reading material is reproduced where available.',9.5,C.muted);
  let group='';
  questions.forEach((v,i)=>{
   const mark=Number(marks[i]??0),answer=x.answers?.[i]||'Not answered',target=expected?.[i]?.expected||expected?.[i]||'Not available';
   if(group!==v[0]){ensure(26);group=v[0];title(group);if(group==='Reading'){const passage=typeof LA_READING_PASSAGE!=='undefined'?LA_READING_PASSAGE:'';if(passage)paragraph(passage,9.5,C.muted)}}
   f(10,'helvetica','bold');let qlines=doc.splitTextToSize((i+1)+'. '+v[2],144);
   let content=[];if(v[3])content.push(['Audio script: '+v[3],C.muted]);if(v[4])content.push([v[4].map((o,j)=>String.fromCharCode(65+j)+'. '+o).join('   |   '),C.muted]);content.push(['Student answer: '+answer,C.navy],['Expected answer: '+target,C.green]);
   f(9.5);const body=content.map(([s,c])=>({lines:doc.splitTextToSize(s,173),color:c}));const height=10+qlines.length*5+body.reduce((a,v)=>a+v.lines.length*4.6+1.5,0);
   ensure(Math.min(height,230));fill(i%2===0?C.cream:C.white);doc.roundedRect(15,y,180,Math.min(height,277-y),1.5,1.5,'F');ink(C.navy);f(10,'helvetica','bold');doc.text(qlines,19,y+5);ink(mark===v[1]?C.green:mark===0?C.red:C.muted);f(10,'helvetica','bold');txt(mark+' / '+v[1],191,y+5,{align:'right'});y+=5+qlines.length*5;
   body.forEach(a=>{a.lines.forEach(l=>{ensure(5);f(9.5);ink(a.color);txt(l,19,y);y+=4.6});y+=1.5});y+=3;if(i===42&&questions.length===50&&v[2]==='Could I see the ___?'){paragraph('Marking note: the intended context is a restaurant; other contexts can make another option plausible. The recorded mark is unchanged.',9,C.muted)}
  });
  title('Assessment feedback');paragraph(notes);paragraph('Record ID: '+ref,9,C.muted);
 }else{
  if(profile.start_date||profile.hours!=null){
   title('Learning journey');paragraph('Learning started: '+laDate(profile.start_date));const totals=[['REGULAR',profile.regular_lessons],['BONUS',profile.bonus_lessons],['HOURS',profile.hours]];ensure(25);totals.forEach(([label,val],i)=>{let bx=15+i*61;fill(C.cream);doc.roundedRect(bx,y,57,22,2,2,'F');ink(C.navy);f(18,'times','bold');txt(String(val??'—'),bx+28.5,y+10,{align:'center'});ink(C.muted);f(8,'helvetica','bold');txt(label,bx+28.5,y+17,{align:'center'})});y+=28;
   if(profile.regular_lessons!=null&&profile.bonus_lessons!=null)paragraph('Total classes: '+(Number(profile.regular_lessons)+Number(profile.bonus_lessons))+' (including Wednesday bonus classes).');if(profile.platforms)paragraph('Learning platforms: '+String(profile.platforms).replace(/\s*→\s*/g,', then '));
   if(profile.curriculum?.length){title('2026 curriculum');profile.curriculum.forEach(t=>paragraph('• '+t,10,C.navy,'normal',2))}
   if(profile.improvements?.length){title('Areas of observed improvement');paragraph(profile.improvements.join('  •  '),10.5)}
  }
  title('Assessment feedback');paragraph(notes);if(y+24+groups.length*9+16>277)page();title('Final assessment profile');sectionTable();title('Next steps');paragraph('Suggested study routine: listen to short passages, transcribe them, compare spelling and then read aloud. Continue practical conversation role plays.',10,C.muted);paragraph('Teacher: '+teacher);paragraph('Record ID: '+ref,9,C.muted);
 }
 const pages=doc.getNumberOfPages();for(let p=1;p<=pages;p++){doc.setPage(p);hr(15,283,195);ink(C.muted);f(8);txt('LIVINGSTONE ACADEMY  •  '+(draft?'DRAFT':'INTERNAL ACADEMIC RECORD'),15,288);txt(p+' / '+pages,195,288,{align:'right'})}
 return doc;
}
async function downloadPDF(kind,button){if(button)button.disabled=true;try{const x=pdfRecord||r;if(!x)throw Error('No assessment selected.');const expected=Object.keys(pdfExpected||{}).length?pdfExpected:x.expected||[];const doc=buildAcademyPDF(kind,x,qs,expected,await laLogo());const name=(x.student_name||x.name||'Student').replace(/[^a-z0-9]+/gi,'_');doc.save(name+'_'+LA_FILES[kind]+(x.released?'':'_DRAFT')+'.pdf')}catch(e){err(e)}finally{if(button)button.disabled=false}}

/* Brand standard: every new academy PDF uses the approved seal, navy/gold/ivory
   palette, Times headings, Helvetica body, and a running branded footer.
   Use this generator for learning materials, question papers and marking sheets. */
async function laBrandedPDF({title,subtitle='',student='',level='',filename='Livingstone_Academy_Document',blocks=[],save=true}){
 const logo=await laLogo(),d=new window.jspdf.jsPDF({unit:'mm',format:'a4'}),C=LA_COLORS,W=210,H=297;let y=0;
 d.setProperties({title,author:'Livingstone Academy',subject:subtitle||title});
 const f=(size,font='helvetica',style='normal')=>{d.setFont(font,style);d.setFontSize(size)};
 function header(){
  d.setFillColor(...C.navy);d.rect(0,0,W,37,'F');d.setFillColor(...C.gold);d.rect(0,37,W,1.2,'F');
  d.addImage(logo,'PNG',14,5,27,27,'LA-SEAL','FAST');
  d.setTextColor(...C.white);f(13,'times','bold');d.text('LIVINGSTONE ACADEMY',47,13);
  f(8);d.text('Office of Administration  |  hellolivingstoneacademy@gmail.com',47,19);
  d.setTextColor(...C.gold);d.text('Learn · Grow · Achieve',47,24);
  f(17,'times','normal');const tl=d.splitTextToSize(title,148);d.text(tl,47,28);
  y=47;
 }
 function page(){d.addPage();header()}
 function ensure(h){if(y+h>275)page()}
 function body(text,{size=11,bold=false,color=C.navy,indent=0,after=3}={}){
  if(!text)return;f(size,'helvetica',bold?'bold':'normal');
  const lines=d.splitTextToSize(String(text),180-indent);
  for(const line of lines){ensure(5.6);d.setTextColor(...color);f(size,'helvetica',bold?'bold':'normal');d.text(line,15+indent,y);y+=5.6}
  y+=after;
 }
 header();
 if(student||level||subtitle){
  d.setFillColor(...C.cream);d.roundedRect(15,y,180,23,2,2,'F');d.setTextColor(...C.muted);f(8,'helvetica','bold');d.text('ACADEMIC DOCUMENT',19,y+5);
  d.setTextColor(...C.navy);f(12,'times','bold');d.text(d.splitTextToSize(student||subtitle||'English language programme',170),19,y+12);
  f(9);d.text([student?subtitle:'',level?'Niveau / Level: '+level:''].filter(Boolean).join('  |  '),19,y+19);y+=31;
 }
 for(const b of blocks){
  if(b.heading){f(13,'times','bold');const heading=d.splitTextToSize(b.heading,172);const h=heading.length*5+5;ensure(h+12);d.setFillColor(...C.cream);d.roundedRect(15,y-5,180,h,1.5,1.5,'F');d.setTextColor(...C.navy);f(13,'times','bold');d.text(heading,19,y+1);y+=h+1;}
  for(const line of b.lines||[]){if(typeof line==='string')body(line);else body(line.text,line)}
  if(b.answerLines){for(let i=0;i<b.answerLines;i++){ensure(9);d.setDrawColor(...C.line);d.line(15,y+3,195,y+3);y+=9}}
  y+=3;
 }
 const pages=d.getNumberOfPages();for(let i=1;i<=pages;i++){d.setPage(i);d.setDrawColor(...C.gold);d.setLineWidth(.4);d.line(15,283,195,283);d.setTextColor(...C.muted);f(8);d.text('LIVINGSTONE ACADEMY  •  ENGLISH LANGUAGE PROGRAMME',15,288);d.text(i+' / '+pages,195,288,{align:'right'})}
 if(save)d.save(filename.replace(/[^a-zA-Z0-9_-]/g,'_')+'.pdf');return d;
}
async function laMarkingSheetPDF(){
 try{const x=pdfRecord||r;if(!x)throw Error('No assessment selected.');let blocks=qs.map((q,i)=>({heading:(i+1)+'. '+q[0]+' — '+q[1]+' pts',lines:[q[2],'Student answer: '+(x.answers?.[i]||'Not answered'),'Expected answer: '+(pdfExpected?.[i]?.expected||x.expected?.[i]?.expected||'Not available'),'Mark: '+(document.getElementById('m'+i)?.value??x.marks?.[i]??'Pending')+' / '+q[1]]}));await laBrandedPDF({title:'Marking Sheet',subtitle:x.title||'English Progress Assessment',student:x.student_name||x.name,level:x.level,filename:'Livingstone_Academy_Marking_Sheet',blocks})}catch(e){err(e)}
}
