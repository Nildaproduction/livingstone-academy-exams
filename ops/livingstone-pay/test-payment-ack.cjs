const vm=require('node:vm');const fs=require('node:fs');const assert=require('node:assert/strict');
const src=fs.readFileSync(__dirname+'/payment-ack.js','utf8');
const fixture={id:'test',number:'LA-PAY-00112233445566778899AABBCCDDEEFF',email:'fictional@example.invalid',student_name:'Fictional student',paid_at:'2026-12-23T10:00:00Z',items:[{id:'one',title:'English A',starts_at:'2026-12-23T16:00:00Z',duration:60,amount_cents:800,status:'reserved'},{id:'two',title:'English B',starts_at:'2026-12-30T16:00:00Z',duration:60,amount_cents:800,status:'reserved'}],total_cents:1600,dispatch_token:'fake-claim-token'};
function boot({ready=true,failMail=false,failPDF=false,failLog=false}={}){const calls=[];let mails=0;const w={};const c=vm.createContext({window:w,Intl,Date,Number,Set,LAUI:{session:()=>1},db:{rpc:async(fn,{p_action,p_data})=>{calls.push({fn,p_action,p_data});if(p_action==='claim')return{data:fixture};if(p_action==='finish'&&failLog)return{error:{message:'Test failure'}};return{data:{ok:true}}}},laGmailReady:()=>ready,laLogo:async()=> 'fake-logo',laMailBuildEML:async(st,files)=>{assert.equal(st.recipient,fixture.email);assert.equal(st.type,'payment_ack');assert.equal(files.length,1);assert.match(st.body,/16,00/);return 'fixture MIME';},laGmailSend:async()=>{mails++;if(failMail)throw Error('No provider response');return 'FICTIONAL_PROVIDER_RESULT';}});vm.runInContext(src,c);return{api:w.LAPaymentAck,calls,get mails(){return mails},pdf:async()=>{if(failPDF)throw Error('PDF unavailable');return{output:()=>({})}}};}
(async()=>{
 let b=boot();let r=await b.api.send(null,b.pdf);assert.equal(b.calls.length,0);assert.match(r.message,/23 December/);
 b=boot({ready:false});r=await b.api.send('test',b.pdf);assert.equal(b.calls.length,0);assert.equal(b.mails,0);assert.equal(r.pending,true);
 b=boot();r=await b.api.send('test',b.pdf);assert.equal(r.sent,true);assert.equal(b.mails,1);assert.deepEqual(b.calls.map(x=>x.p_action),['claim','finish']);
 b=boot({failPDF:true});r=await b.api.send('test',b.pdf);assert.equal(b.mails,0);assert.equal(b.calls[1].p_data.outcome,'not_attempted');
 b=boot({failMail:true});r=await b.api.send('test',b.pdf);assert.equal(b.mails,1);assert.equal(b.calls[1].p_data.outcome,'uncertain');assert.match(r.message,/uncertain/);
 b=boot({failLog:true});r=await b.api.send('test',b.pdf);assert.equal(b.mails,1);assert.equal(b.calls.length,2);assert.match(r.message,/do not resend/);
 assert.throws(()=>b.api.validateReceipt({...fixture,total_cents:1}),/unavailable/);
 assert.throws(()=>b.api.validateReceipt({...fixture,invalidated_at:'2026-12-23'}),/unavailable/);
 console.log('PASS: date gate and disconnected Gmail queue, exact receipt totals, one send attempt, prepare failure, ambiguous delivery, log failure, invalidated receipt rejection. No real mail.');
})().catch(e=>{console.error(e);process.exit(1)});
