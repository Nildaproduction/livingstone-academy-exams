const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../assets/communication-centre.js'),'utf8');
const escapeHTML=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ctx=vm.createContext({esc:escapeHTML});
vm.runInContext(source+'\n;globalThis.api={laMailDefaults,laMailHTML,laMailPlain,laAccountRecipientReady,laMailDraftReady,LA_MAIL_TYPES,LA_MAIL_RESET};',ctx);
const a=ctx.api;
const student={uid:'test-id',name:'Test Élève',email:'student@example.com'};
function state(type){return {type,student,recipient:student.email,record:null,...a.laMailDefaults(type,student,null),selected:new Set(),files:[]}}
test('branded account guide contains registered email and direct reset link, never a password value',()=>{
 const st=state('account_access');const html=a.laMailHTML(st,'cid:livingstone-logo'),plain=a.laMailPlain(st);
 assert.match(html,/student@example\.com/);assert.ok(html.includes(a.LA_MAIL_RESET));assert.ok(plain.includes(a.LA_MAIL_RESET));assert.match(html,/cid:livingstone-logo/);assert.match(html,/Accéder à mon espace élève/);assert.match(plain,/mot de passe personnel/);assert.doesNotMatch(plain,/Mot de passe temporaire :/);
});
test('account access recipient must match the registered student',()=>{
 const st=state('account_access'); assert.equal(a.laAccountRecipientReady(st,[student]),true);
 assert.equal(a.laAccountRecipientReady({...st,recipient:'different@example.com'},[student]),false);
 assert.equal(a.laAccountRecipientReady({...st,student:{}},[student]),false);
 assert.equal(a.laAccountRecipientReady(st,[]),false);
});
test('feature announcement cannot be exported or sent with unfilled placeholders',()=>{
 const st=state('academy_update'); assert.equal(a.laMailDraftReady(st),false);
 st.body='Nouvelle fonction disponible : calendrier.'; assert.equal(a.laMailDraftReady(st),true);
 assert.match(a.laMailHTML(st,'cid:livingstone-logo'),/Accéder à mon espace élève/);
});
test('reservation and welcome links remain separate',()=>{
 const st=state('reservation');st.reservationLinks=[{meet_url:'https://meet.google.com/abc-defg-hij'}];
 assert.match(a.laMailPlain(st),/join-class\.html#abc-defg-hij/);assert.doesNotMatch(a.laMailHTML(st,'cid:livingstone-logo'),/reset=1/);
 const welcome=state('welcome');welcome.activationUrl='https://example.com/one-use';assert.ok(a.laMailPlain(welcome).includes(welcome.activationUrl));
});
test('reset route uses existing reset request after error and invitation handling',async()=>{
 const portal=fs.readFileSync(path.join(__dirname,'../assets/portal-v4.js'),'utf8');
 const boot=portal.slice(portal.indexOf('async function boot(){'),portal.indexOf('async function laConsumeInvitation()'));
 let show=0,cleaned=0;
 const context=vm.createContext({role:'student',URLSearchParams,location:{search:'?reset=1',pathname:'/student.html'},history:{replaceState(){cleaned++}},db:{auth:{getSession:async()=>({data:{session:null}})}},laConsumeInvitation:async()=>false,laRecoveryPending:false,laLandingError:null,resetPassword(){show++}});
 vm.runInContext(boot,context);await vm.runInContext('boot()',context);assert.equal(show,1);assert.equal(cleaned,1);
});
