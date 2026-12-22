/* Livingstone Academy Google Calendar link. Teacher-only, short-lived Google OAuth token in memory. */
(() => {
'use strict';
const OWNER='hellolivingstoneacademy@gmail.com';
const SCOPES='https://www.googleapis.com/auth/calendar.events.owned https://www.googleapis.com/auth/userinfo.email';
const ROOT='https://www.googleapis.com/calendar/v3/calendars/primary/events';
const PARAM='conferenceDataVersion=1';
const MARKER='laLessonId';
const WARMUP='https://nildaproduction.github.io/livingstone-academy-exams/join-class.html#';
const code=url=>/^https:\/\/meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})\/?$/i.exec(String(url||'').trim())?.[1].toLowerCase()||'';
const canonical=url=>code(url)?'https://meet.google.com/'+code(url):'';
const normalized=s=>String(s||'').trim().toLowerCase();
const validEmail=s=>/^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\]+$/.test(s);
function eventId(id){if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id||''))throw Error('Invalid lesson identifier.');return 'la'+id.toLowerCase().replaceAll('-','')}
function validate(l){
 eventId(l.id);if(!validEmail(l.email)||normalized(l.email)===OWNER)throw Error('A registered student or parent email is required.');
 if(l.status!=='reserved'||!Number.isFinite(Date.parse(l.starts_at))||!Number.isInteger(Number(l.duration))||Number(l.duration)<15||Number(l.duration)>480)throw Error('Only a valid reserved lesson can be synchronized.');
 if(l.meet_url&&!code(l.meet_url))throw Error('The assigned Google Meet link is invalid.');
}
const end=l=>new Date(Date.parse(l.starts_at)+Number(l.duration)*60000).toISOString();
const time=l=>({start:{dateTime:new Date(l.starts_at).toISOString(),timeZone:'Europe/Paris'},end:{dateTime:end(l),timeZone:'Europe/Paris'}});
const sameTime=(e,l)=>Date.parse(e.start?.dateTime)===Date.parse(l.starts_at)&&Date.parse(e.end?.dateTime)===Date.parse(end(l));
const nativeLink=e=>canonical(e?.hangoutLink)||canonical(e?.conferenceData?.entryPoints?.find(p=>p.entryPointType==='video')?.uri);
const linkOf=e=>nativeLink(e)||canonical(e?.location);
const parent=(e,l)=>(e?.attendees||[]).find(a=>normalized(a.email)===normalized(l.email));
const externalGuests=(e,l)=>(e?.attendees||[]).filter(a=>![OWNER,normalized(l.email)].includes(normalized(a.email)));
const managed=(e,l)=>e?.id===eventId(l.id)&&e.extendedProperties?.private?.[MARKER]===l.id;
const detail=(l,link)=>'Livingstone Academy — Cours d’anglais.\nHoraire de Paris.\n'+(link?'Rejoindre le cours (3 questions en anglais, puis Google Meet) : '+WARMUP+code(link)+'\n':'')+'Merci de répondre à cette invitation.';
const responseLabel={accepted:'Accepted',declined:'Declined',tentative:'Maybe',needsAction:'Awaiting response'};
function state(e,l,now=Date.now()){
 if(!e)return {kind:'missing',label:'Not linked to Google Calendar',checked:now};
 if(!managed(e,l)||e.status==='cancelled')return {kind:'error',label:'Calendar event needs review',checked:now};
 if(!sameTime(e,l)||String(e.summary)!==String(l.title)||!code(l.meet_url)||canonical(l.meet_url)!==linkOf(e))return {kind:'outdated',label:'Calendar not synchronized — update required',checked:now};
 const a=parent(e,l);
 if(!a)return {kind:'pending',label:'Calendar event saved · invitation pending',checked:now};
 const r=a.responseStatus;
 return {kind:['accepted','declined','tentative','needsAction'].includes(r)?r:'unknown',label:'Parent / student: '+(responseLabel[r]||'Response unavailable'),checked:now};
}
function engine({request,saveMeet,now=()=>Date.now(),sleep=ms=>new Promise(r=>setTimeout(r,ms)),uuid=()=>crypto.randomUUID()}){
 const path=l=>'/'+eventId(l.id);
 const get=async l=>{try{return await request(path(l),'GET')}catch(e){if(e.status===404)return null;throw e}};
 const verify=(e,l)=>{if(!managed(e,l)||e.status==='cancelled'||e.attendeesOmitted)throw Error('Calendar event ID is already in use or was canceled. Review it in Google Calendar before retrying.');if(externalGuests(e,l).length)throw Error('Calendar event has additional guests. Review it in Google Calendar before updating.');};
 const patch=async(l,e,body,notify)=>request(path(l)+'?'+PARAM+'&sendUpdates='+notify,'PATCH',body,e.etag);
 async function possibleDuplicate(l,previous){
  for(const x of [l,...(previous&&Date.parse(previous.starts_at)!==Date.parse(l.starts_at)?[previous]:[])]){
   const start=new Date(Date.parse(x.starts_at)-60000).toISOString(),finish=new Date(Date.parse(end(x))+60000).toISOString();
   const result=await request('?'+new URLSearchParams({timeMin:start,timeMax:finish,singleEvents:'true',showDeleted:'false',maxResults:'250'}),'GET');
   if(result.nextPageToken)throw Error('Too many Calendar events in this time window. Review Calendar before syncing.');
   if((result.items||[]).some(e=>e.status!=='cancelled'&&e.id!==eventId(l.id)&&Date.parse(e.start?.dateTime)===Date.parse(x.starts_at)&&(parent(e,l)||canonical(x.meet_url)&&linkOf(e)===canonical(x.meet_url)||normalized(e.summary)===normalized(x.title))))throw Error('A possible existing Calendar event matches this class. Review it in Google Calendar to avoid a duplicate.');
  }
 }
 async function waitConference(e,l){
  for(let i=0;i<7&&!nativeLink(e);i++){
   if(e?.conferenceData?.createRequest?.status?.statusCode==='failure')throw Error('Google Calendar could not create the Meet conference. Retry sync after checking the Calendar and Meet settings.');
   await sleep(700+250*i);e=await get(l);if(!e)throw Error('Calendar event not found after creating the conference. Retry the same lesson.');
  }
  return e;
 }
 async function sync(l,previous){
  validate(l);if(Date.parse(l.starts_at)<=now())throw Error('Only upcoming lessons are automatically invited. Existing historical records are unchanged.');
  let e=await get(l);
  if(!e){
   await possibleDuplicate(l,previous);
   const existing=canonical(l.meet_url);
   const draft={id:eventId(l.id),summary:l.title,...time(l),description:detail(l,existing),visibility:'private',guestsCanInviteOthers:false,guestsCanModify:false,guestsCanSeeOtherGuests:false,extendedProperties:{private:{[MARKER]:l.id}}};
   if(existing)draft.location=existing;else draft.conferenceData={createRequest:{requestId:uuid(),conferenceSolutionKey:{type:'hangoutsMeet'}}};
   try{e=await request('?'+PARAM+'&sendUpdates=none','POST',draft)}catch(err){if(err.status!==409)throw err;e=await get(l);if(!e)throw Error('Calendar create conflict; retry this same lesson later.')}
  }
  verify(e,l);
  const wanted=canonical(l.meet_url);
  if(nativeLink(e)&&wanted&&wanted!==nativeLink(e))throw Error('The Calendar event has its own Google Meet conference. Keep that assigned link or review the event before changing it.');
  if(!wanted&&!nativeLink(e)&&!linkOf(e)){
   const phase=e.conferenceData?.createRequest?.status?.statusCode;
   if(phase!=='pending'&&phase!=='success'){
    if(parent(e,l))throw Error('This invitation has no valid meeting link. Review the Calendar event before changing it.');
    e=await patch(l,e,{conferenceData:{createRequest:{requestId:uuid(),conferenceSolutionKey:{type:'hangoutsMeet'}}}},'none');
   }
   e=await waitConference(e,l);verify(e,l);
  }
  const link=wanted||linkOf(e);if(!link)throw Error('Calendar event saved, but Google Meet is still preparing its link. Retry sync for this lesson; no new guest was invited.');
  if(!wanted){await saveMeet(l.id,link);l={...l,meet_url:link}}
  const guest=parent(e,l),changedTime=!sameTime(e,l);
  const body={};if(String(e.summary)!==String(l.title))body.summary=l.title;
  if(changedTime)Object.assign(body,time(l));
  if(e.location!==link)body.location=link;
  const description=detail(l,link);if(e.description!==description)body.description=description;
  if(!guest||changedTime){
   body.attendees=[...(e.attendees||[]).filter(a=>normalized(a.email)!==normalized(l.email)).map(a=>({email:a.email,responseStatus:a.responseStatus,optional:a.optional})),{email:l.email,responseStatus:'needsAction'}];
  }
  if(Object.keys(body).length)e=await patch(l,e,body,'all');
  verify(e,l);
  const result=state(e,l,now());
  if(!parent(e,l)||result.kind==='outdated')throw Error('Calendar did not confirm current invitation details. Review the event and retry without creating a second reservation.');
  return {lesson:l,state:result};
 }
 async function read(l){validate(l);const e=await get(l);return state(e,l,now())}
 async function cancel(l){
  eventId(l.id);const e=await get(l);if(!e||e.status==='cancelled')return false;verify(e,l);
  await request(path(l)+'?sendUpdates=all','DELETE',undefined,e.etag);return true;
 }
 return {sync,read,cancel};
}
if(typeof module==='object'&&module.exports){module.exports={engine,eventId,state,code};return}
let grant=null,pending=false,epoch=0;
const cache=new Map(),inflight=new Map(),revisions=new Map();
const signature=l=>JSON.stringify([l.starts_at,l.duration,l.title,normalized(l.email),canonical(l.meet_url)]);
const teacher=()=>typeof role!=='undefined'&&role==='teacher'&&!!userProfile?.teacher&&!!userProfile.email;
const session=()=>LAUI.session();
function ready(){if(grant&&(grant.owner!==userProfile?.email||grant.session!==session()||grant.expires<=Date.now()||!teacher())){grant=null;cache.clear();epoch++}return !!grant}
function clear(){grant=null;pending=false;epoch++;cache.clear();inflight.clear();revisions.clear()}
function connect(){
 if(!teacher())return Promise.reject(Error('Teacher login required.'));
 if(ready())return Promise.resolve();if(pending)return Promise.reject(Error('Calendar authorization is already open.'));
 const id=typeof laGmailClientId==='function'?laGmailClientId():'';
 if(!id||!window.google?.accounts?.oauth2)return Promise.reject(Error('Set up the public Google OAuth client ID in Communication Centre first.'));
 pending=true;const owner=userProfile.email,sid=session(),current=++epoch;
 return new Promise((resolve,reject)=>{
  let finished=false;const timer=setTimeout(()=>finish(Error('Google authorization timed out. Reconnect Calendar.')),120000);
  function finish(error){if(finished)return;finished=true;clearTimeout(timer);if(epoch===current)pending=false;error?reject(error):resolve()}
  try{
   const client=google.accounts.oauth2.initTokenClient({client_id:id,scope:SCOPES,login_hint:OWNER,include_granted_scopes:false,error_callback:()=>finish(Error('Google Calendar authorization was closed or failed.')),callback:async r=>{
    if(finished)return;
    try{
     if(r.error||!r.access_token||!google.accounts.oauth2.hasGrantedAllScopes(r,...SCOPES.split(' ')))throw Error('Calendar permission was not granted.');
     const response=await fetch('https://www.googleapis.com/oauth2/v2/userinfo',{headers:{Authorization:'Bearer '+r.access_token},cache:'no-store'}),info=await response.json();
     if(!response.ok||normalized(info.email)!==OWNER||info.verified_email!==true)throw Error('Select the official Livingstone Academy Google account only.');
     if(!teacher()||session()!==sid||epoch!==current||userProfile.email!==owner||finished)throw Error('Teacher session changed. Reconnect.');
     const probe=await fetch(ROOT+'?maxResults=1&timeMin='+encodeURIComponent(new Date().toISOString()),{headers:{Authorization:'Bearer '+r.access_token},cache:'no-store'});
     if(!probe.ok)throw Error('Google Calendar API is not available (HTTP '+probe.status+'). Enable Google Calendar API and confirm the OAuth permission.');
     if(!teacher()||session()!==sid||epoch!==current||finished)throw Error('Teacher session changed. Reconnect.');
     const expires=Date.now()+Math.max(0,Number(r.expires_in||0)-60)*1000;if(expires<=Date.now())throw Error('Google token has expired.');
     grant={token:r.access_token,session:sid,owner,expires};cache.clear();finish();
    }catch(e){finish(e)}
   }});client.requestAccessToken({prompt:'consent'});
  }catch(e){finish(e)}
 });
}
async function request(path,method='GET',body,etag){
 if(!ready())throw Error('Connect Google Calendar again to continue.');
 const current=grant,sid=session(),controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),18000);
 try{
  const headers={Authorization:'Bearer '+current.token};if(body!==undefined)headers['Content-Type']='application/json';if(etag)headers['If-Match']=etag;
  const r=await fetch(ROOT+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',signal:controller.signal});
  if(!teacher()||sid!==session()||grant!==current)throw Error('Calendar session changed. Reconnect and review before retrying.');
  if(!r.ok){if(r.status===401)clear();const e=Error(r.status===401?'Google Calendar authorization expired. Reconnect.':r.status===403?'Calendar access denied. Check that Google Calendar API is enabled and permission was granted.':r.status===412?'Calendar was changed elsewhere. Refresh status and retry.':'Google Calendar request failed (HTTP '+r.status+').');e.status=r.status;throw e}
  if(r.status===204)return null;
  return await r.json();
 }catch(e){if(e.name==='AbortError')throw Error('Calendar response timed out. Retry the same lesson, not a new reservation.');throw e}finally{clearTimeout(timeout)}
}
function getStatus(l){if(!ready())return {kind:'disconnected',label:'Connect Calendar to check the invitation'};const cached=cache.get(l.id);return cached?.signature===signature(l)?cached:{kind:'unchecked',label:'Calendar invitation not checked for this schedule'}}
function remember(l,v){if(ready())cache.set(l.id,{...v,signature:signature(l)});return v}
async function read(l,force=false){
 if(!ready())return getStatus(l);
 const cached=cache.get(l.id),key=l.id+'|'+signature(l);if(!force&&cached?.signature===signature(l)&&Date.now()-cached.checked<45000)return cached;
 if(inflight.has(key))return inflight.get(key);
 const current=epoch,rev=revisions.get(l.id)||0;
 const p=engine({request,saveMeet:()=>Promise.reject(Error('Read-only check.'))}).read(l).then(v=>current===epoch&&(revisions.get(l.id)||0)===rev?remember(l,v):getStatus(l)).catch(e=>current===epoch&&(revisions.get(l.id)||0)===rev?remember(l,{kind:'error',label:'Calendar check failed: '+e.message,checked:Date.now()}):getStatus(l)).finally(()=>{if(inflight.get(key)===p)inflight.delete(key)});
 inflight.set(key,p);return p;
}
async function sync(l,saveMeet,previous){
 if(!ready())throw Error('Connect Calendar before synchronizing.');
 revisions.set(l.id,(revisions.get(l.id)||0)+1);
 try{const result=await engine({request,saveMeet}).sync(l,previous);remember(result.lesson,result.state);return result.lesson}
 catch(e){remember(l,{kind:'error',label:'Calendar sync pending: '+e.message,checked:Date.now()});throw e}
}
async function cancel(l){
 if(!ready())throw Error('Connect Calendar to cancel the invitation.');
 revisions.set(l.id,(revisions.get(l.id)||0)+1);const result=await engine({request,saveMeet:()=>{}}).cancel(l);cache.delete(l.id);return result;
}
if(typeof LAUI!=='undefined')LAUI.onReset(clear);
window.LACalendar={ready,connect,disconnect:clear,getStatus,read,sync,cancel};
})();
