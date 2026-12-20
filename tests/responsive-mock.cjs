const vm=require('vm'),fs=require('fs'),assert=require('assert/strict');
const read=f=>fs.readFileSync(__dirname+'/../assets/'+f,'utf8');
const flush=()=>new Promise(r=>setImmediate(r));
const eventMap={};
const document={addEventListener:(t,f)=>(eventMap[t]??=[]).push(f),getElementById:()=>null};
const app={firstElementChild:{},querySelector:()=>app.firstElementChild};
const requests=[];let renders=0;
const c=vm.createContext({document,app,window:{scrollTo(){},},console,queueMicrotask,Promise,Date,Intl,role:'teacher',home:{data:'cached'},view:'profile',attempt:{},reviewId:'a',pdfRecord:{},userProfile:{teacher:true},selectedStudent:[],msg:{},laHomeRequest:0,clear(){},run:fn=>fn(),teacherHome(){renders++;app.firstElementChild={isConnected:true}},studentHome(){},api(){return new Promise((resolve,reject)=>requests.push({resolve,reject}))}});
vm.runInContext(read('academy-interactions.js'),c);c.LAUI=c.window.LAUI;
const source=read('portal-v4.js');vm.runInContext(source.slice(source.indexOf('function laHomeState('),source.indexOf('const revision={')),c);
function button(){const attrs=new Map();return {setAttribute:(k,v)=>attrs.set(k,v),removeAttribute:k=>attrs.delete(k),get:(k)=>attrs.get(k),closest(){return this}}}
(async()=>{
 const b=button();let invocations=0,finish;
 const p=c.LAUI.action(b,()=>{invocations++;return new Promise(r=>finish=r)});
 assert.equal(b.get('aria-busy'),'true');c.LAUI.action(b,()=>invocations++);assert.equal(invocations,1);
 let suppressed=false;eventMap.click[0]({target:b,preventDefault(){suppressed=true},stopImmediatePropagation(){}});assert(suppressed);
 finish();await p;assert.equal(b.get('aria-busy'),undefined);
 c.LAUI.action(b,()=>invocations++);assert.equal(invocations,2);
 // Back renders from the session synchronously, before the network resolves.
 c.backHome();assert.equal(renders,1);assert.equal(c.view,'home');assert.equal(requests.length,1);
 c.view='studentRecord';app.firstElementChild={};requests.shift().resolve({data:'late'});await flush();assert.equal(renders,1);assert.equal(c.home.data,'cached');
 c.backHome();assert.equal(renders,2);eventMap.input[0]();requests.shift().resolve({data:'other'});await flush();assert.equal(renders,2);
 c.backHome();requests.shift().resolve({data:'new'});await flush();assert.equal(c.home.data,'new');assert.equal(renders,4);
 c.backHome();c.laForgetHome();requests.shift().resolve({data:'private old account'});await flush();assert.equal(c.home,null);
 // Full load must not overwrite a later route.
 const load=c.loadHome();c.view='builder';app.firstElementChild={};requests.shift().resolve({data:'slow'});await load;assert.equal(c.home,null);
 // Verify button markup code is executable (not a native submit).
 const buttonSource=source.slice(source.indexOf('function button(t,'),source.indexOf("\nel('heading')"));
 c.esc=String;vm.runInContext(buttonSource,c);const html=c.button('Back','backHome()',true);assert(html.includes('type="button"'));new Function(html.match(/onclick="([^"]+)"/)[1]);
 console.log('PASS: one pending action per button; repeated click suppressed; instant cached Back; late results cannot reopen old view or cross session; button code compiles');
 // Extract actual cache helpers with a controllable fake data source.
 const ams=read('ams.js');let counter=0;const amsRequests=[];
 const ac=vm.createContext({LAUI:c.LAUI,app,view:'ams',console,Date,Promise,busy:false,tab:'overview',data:null,closeModal(){},loadAMS(){counter++;return new Promise(r=>amsRequests.push(r))}});
 vm.runInContext(ams.slice(ams.indexOf('let amsCache='),ams.indexOf('function $ (id)')),ac);
 const shell=app.firstElementChild={isConnected:true};let rendered=0;
 const first=ac.applyCached(shell,()=>rendered++,e=>{throw e});
 amsRequests.shift()({lessons:[1],terms:[]});await first;assert.equal(rendered,1);
 await ac.applyCached(shell,()=>rendered++,e=>{throw e});assert.equal(counter,1);assert.equal(rendered,2);
 c.LAUI.reset();assert.equal(vm.runInContext('currentCache()',ac),null);
 const stale=ac.applyCached(shell,()=>rendered++,e=>{throw e});shell.isConnected=false;app.firstElementChild={isConnected:true};amsRequests.shift()({lessons:[2]});await stale;assert.equal(rendered,2);
 console.log('PASS: AMS cache renders repeat visits without a request; navigation and session reset guard delayed results');
})().catch(e=>{console.error(e);process.exit(1)});
