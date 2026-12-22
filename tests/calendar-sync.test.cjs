/* Run with: node --test tests/calendar-sync.test.cjs. No network or real student data. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {engine,eventId}=require('../assets/calendar-sync.js');
const sample={id:'12345678-abcd-4567-89ab-1234567890ab',email:'parent@example.com',title:'Example English class',starts_at:'2027-01-06T18:30:00Z',duration:60,status:'reserved',meet_url:''};
function fixture(){
 let ev=null,etag=0,conferencePending=false,failSave=false,others=[],calls=[],saved=[];
 const copy=x=>x===undefined?undefined:structuredClone(x);
 const bump=()=>ev.etag='"'+(++etag)+'"';
 const err=status=>Object.assign(Error('HTTP '+status),{status});
 async function request(path,method,body,match){
  calls.push({path,method,body:copy(body)});
  if(method==='GET'){
   if(path.startsWith('?'))return {items:copy(others)};
   if(!ev)throw err(404);
   if(conferencePending){conferencePending=false;ev.hangoutLink='https://meet.google.com/abc-defg-hij';ev.conferenceData={createRequest:{status:{statusCode:'success'}}};bump()}
   return copy(ev)
  }
  if(method==='POST'){assert.equal(ev,null);ev={...copy(body),status:'confirmed',attendees:[]};bump();if(body.conferenceData){ev.conferenceData.createRequest.status={statusCode:'pending'};conferencePending=true}return copy(ev)}
  if(method==='PATCH'){assert.equal(match,ev.etag);if(body.attendees)assert.ok(saved.length||ev.location);ev={...ev,...copy(body)};bump();return copy(ev)}
  if(method==='DELETE'){assert.equal(match,ev.etag);ev=null;return null}
  throw Error('Unexpected HTTP method')
 }
 const api=engine({request,saveMeet:async(id,url)=>{if(failSave)throw Error('DB rejected');saved.push({id,url})},now:()=>Date.parse('2026-12-22T16:30:00Z'),sleep:async()=>{},uuid:()=>'test-request'});
 return {api,calls,saved,get event(){return ev},duplicate(e){others=[e]},setFailSave(v){failSave=v},response(r){ev.attendees[0].responseStatus=r;bump()},extraGuest(){ev.attendees.push({email:'extra@example.com'});bump()}}
}
test('new native Meet, invite only after saving the link, retry without repeat notification',async()=>{
 const f=fixture(),result=await f.api.sync(sample);
 assert.equal(result.lesson.meet_url,'https://meet.google.com/abc-defg-hij');assert.equal(f.event.id,eventId(sample.id));
 assert.equal(f.event.start.dateTime,'2027-01-06T18:30:00.000Z');assert.equal(f.event.end.dateTime,'2027-01-06T19:30:00.000Z');
 assert.equal(f.event.attendees[0].email,sample.email);assert.equal(result.state.kind,'needsAction');
 const post=f.calls.find(c=>c.method==='POST');assert.equal(post.body.attendees,undefined);assert.ok(post.path.includes('sendUpdates=none'));
 assert.ok(f.calls.find(c=>c.method==='PATCH').path.includes('sendUpdates=all'));assert.equal(f.saved.length,1);
 f.response('accepted');const before=f.calls.length;assert.equal((await f.api.sync(result.lesson)).state.kind,'accepted');
 assert.ok(f.calls.slice(before).every(c=>c.method==='GET'))
});
test('reschedule same event, reset RSVP, block old acceptance and read real responses',async()=>{
 const f=fixture(),first=await f.api.sync(sample);f.response('accepted');
 const next={...first.lesson,starts_at:'2027-01-07T19:30:00Z'};const moved=await f.api.sync(next,first.lesson);
 assert.equal(f.event.id,eventId(sample.id));assert.equal(moved.state.kind,'needsAction');assert.equal(f.calls.filter(c=>c.method==='POST').length,1);
 assert.equal((await f.api.read(first.lesson)).kind,'outdated');
 for(const r of ['accepted','declined','tentative','needsAction']){f.response(r);assert.equal((await f.api.read(next)).kind,r)}
 assert.equal(await f.api.cancel(next),true);assert.equal(f.event,null)
});
test('possible legacy duplicate is blocked',async()=>{
 const f=fixture();f.duplicate({id:'manual',status:'confirmed',summary:sample.title,start:{dateTime:sample.starts_at},attendees:[{email:sample.email}]});
 await assert.rejects(f.api.sync(sample),/possible existing Calendar event/);assert.equal(f.calls.filter(c=>c.method==='POST').length,0)
});
test('save failure creates no guest and retry uses same event; unexpected guests block updates',async()=>{
 const f=fixture();f.setFailSave(true);await assert.rejects(f.api.sync(sample),/DB rejected/);assert.equal(f.event.attendees.length,0);
 f.setFailSave(false);await f.api.sync(sample);assert.equal(f.calls.filter(c=>c.method==='POST').length,1);
 f.extraGuest();await assert.rejects(f.api.sync(sample),/additional guests/)
});
test('preserve manual Meet links and reject past lessons and invalid room links',async()=>{
 const f=fixture(),manual={...sample,meet_url:'https://meet.google.com/xyz-abcd-efg'};await f.api.sync(manual);
 assert.equal(f.event.location,manual.meet_url);assert.equal(f.event.hangoutLink,undefined);assert.equal(f.saved.length,0);
 await assert.rejects(f.api.sync({...sample,starts_at:'2025-01-01T09:00:00Z'}),/upcoming/);
 await assert.rejects(f.api.sync({...sample,meet_url:'https://evil.test/abc-defg-hij'}),/invalid/)
});