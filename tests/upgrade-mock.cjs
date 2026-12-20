const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,'../assets',name),'utf8');
const ctx=vm.createContext({window:{},console,Intl,Date,role:'teacher',userProfile:{teacher:true}});
vm.runInContext(read('academy-upgrade.js'),ctx);
const u=ctx.window.LAUpgrade;
assert.equal(u.items.length,26);
assert.equal(u.items.filter(i=>i[2]==='verified').length,1);
const utc=x=>new Date(x+':00Z').toISOString();
const slots=u.reservationSlots('2026-12-20T17:00',60,3,utc);
assert.equal(slots[2].start,'2027-01-03T17:00:00.000Z');
assert.equal(u.conflicts(slots,[{starts_at:'2026-12-27T16:30Z',duration:45,status:'reserved'}]).length,1);
assert.equal(u.conflicts(slots,[{starts_at:'2026-12-27T18:00Z',duration:60,status:'reserved'},{starts_at:'2026-12-27T17:00Z',duration:60,status:'cancelled'}]).length,0);
assert.throws(()=>u.reservationSlots('2026-12-20T17:00',60,13,utc));
const plan=u.makePlan({duration:60,title:'Sample English class',level:'A1',topics:'Greetings',source:'Flashcards',homework:'Practice greeting'});
assert.ok(plan.includes('Greetings')&&plan.includes('Flashcards')&&plan.includes('Practice greeting'));
assert.equal([...plan.matchAll(/^(\d+) min/gm)].reduce((sum,m)=>sum+Number(m[1]),0),60);
assert.throws(()=>u.makePlan({duration:5}));
console.log('PASS: 26 roadmap tasks, verified-only ticks, recurring slots, overlap detection and editable lesson plan maths');

const raw=read('portal-v4.js');
const start=raw.indexOf('async function laExamCleanup('),end=raw.indexOf('async function laReviewExamDraft(',start);
const calls=[],statuses=[];
let confirm=true;
const teacherCtx=vm.createContext({
 role:'teacher',userProfile:{teacher:true},home:{exams:[{id:'test',title:'Test only'},{id:'official',title:'Official'}],attempts:[{id:'a',exam_id:'test',title:'Test only',name:'Sample learner'},{id:'b',exam_id:'official',submitted_at:'2026-01-01',released:true,title:'Official',name:'Sample learner'}]},
 db:{rpc:async(name,payload)=>{calls.push([name,payload]);return {data:{deleted:true}}}},
 LAConfirm:async()=>confirm,run:async fn=>{try{await fn()}catch(e){statuses.push(e.message)}},loadHome:async()=>{},msg:{textContent:''}
});
vm.runInContext(raw.slice(start,end),teacherCtx);
(async()=>{
 await teacherCtx.laDeleteTestExam('official');assert.equal(calls.length,0);
 await teacherCtx.laDeleteTestAttempt('b');assert.equal(calls.length,0);
 confirm=false;await teacherCtx.laDeleteTestExam('test');assert.equal(calls.length,0);
 confirm=true;await teacherCtx.laDeleteTestExam('test');assert.equal(calls.length,1);
 assert.equal(calls[0][0],'la_exam_test_cleanup');assert.equal(calls[0][1].p_data.confirm_test,true);
 await teacherCtx.laDeleteTestAttempt('a');assert.equal(calls.length,2);
 teacherCtx.userProfile.teacher=false;await teacherCtx.laDeleteTestExam('test');assert.equal(calls.length,2);
 console.log('PASS: UI blocks submitted exams and attempts, honours confirmation, sends correct cleanup RPC and refuses non-teacher');
})().catch(e=>{console.error(e);process.exit(1)});
