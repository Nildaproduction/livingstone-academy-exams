const fs=require('fs'),vm=require('vm'),assert=require('assert');
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
class FakeStream{constructor(tracks=[]){this.t=tracks}getTracks(){return this.t}getVideoTracks(){return this.t.filter(x=>x.kind==='video')}addTrack(t){this.t.push(t)}}
class FakePC{
 constructor(){this.trans=[];this.ice=[];this.signalingState='stable';this.connectionState='new'}
 addTransceiver(kind,opts={}){const s={track:null,replaceTrack:async track=>{s.track=track}},r={track:{kind}},t={sender:s,receiver:r,direction:opts.direction||'recvonly'};this.trans.push(t);return t}
 getTransceivers(){return this.trans}async createOffer(){return{type:'offer',sdp:'MOCK_OFFER'}}async createAnswer(){return{type:'answer',sdp:'MOCK_ANSWER'}}
 async setLocalDescription(d){this.localDescription=d;this.signalingState=d.type==='offer'?'have-local-offer':'stable'}
 async setRemoteDescription(d){this.remoteDescription=d;this.signalingState='stable';if(d.type==='offer'&&!this.trans.length){this.addTransceiver('audio');this.addTransceiver('video')}}
 async addIceCandidate(c){this.ice.push(c)}close(){this.signalingState='closed'}
}
function getRoom(role){const c=vm.createContext({role,esc,window:{RTCPeerConnection:FakePC},RTCPeerConnection:FakePC,MediaStream:FakeStream,db:{auth:{onAuthStateChange(){}}},Intl,Date,console,URL,crypto:require('crypto').webcrypto,setTimeout,clearTimeout,setInterval,clearInterval});const s=fs.readFileSync(require('path').join(__dirname,'../assets/academy-classroom.js'),'utf8').replace(/\}\)\(\);\s*$/,'globalThis.Room=AcademyRoom;})();');vm.runInContext(s,c);return c.Room}
const lesson={id:'test',student_name:'Test <Student>',title:'English',status:'reserved',starts_at:'2026-12-17T17:00Z',duration:60,email:'test@example.test'};
const hw={id:'hw1',title:'Grammar <practice>',due_at:'2026-12-20T17:00Z',instructions:'Practice',questions:[{prompt:'Plural?',answer:'SECRET EXPECTED'}],rubric:'PRIVATE RUBRIC',submission:null};
const make=(role)=>{const R=getRoom(role),r=new R({lesson,homework:[hw]}),nodes={remote:{srcObject:null,play:async()=>{}},homework:{innerHTML:''},status:{textContent:''},feedback:{textContent:'',classList:{toggle(){}}}};r.$=n=>nodes[n]||{textContent:'',hidden:false,classList:{toggle(){}}};r.session=role;r.joined=true;r.peerId=role==='teacher'?'student':'teacher';r.media={audio:{kind:'audio'},video:{kind:'video'}};r.out=[];r.send=async(kind,payload)=>r.out.push({kind,payload});return{r,nodes}};
(async()=>{
const {r:t}=make('teacher'),{r:s,nodes}=make('student');
await t.makePeer('student');assert(t.out.some(x=>x.kind==='offer'));assert(t.pc.trans.every(x=>x.direction==='sendrecv'&&x.sender.track));
await s.makePeer('teacher');await s.receive({from_session:'teacher',kind:'ice',payload:{candidate:'candidate'}});assert.equal(s.iceQueue.length,1);
await s.receive({from_session:'teacher',kind:'offer',payload:t.out.find(x=>x.kind==='offer').payload});assert(s.out.some(x=>x.kind==='answer'));assert(s.pc.trans.every(x=>x.direction==='sendrecv'&&x.sender.track));assert.equal(s.pc.ice.length,1);
await t.receive({from_session:'student',kind:'answer',payload:s.out.find(x=>x.kind==='answer').payload});assert(t.pc.remoteDescription.type==='answer');
s.renderHomework();assert(nodes.homework.innerHTML.includes('Faire le devoir'));assert(!nodes.homework.innerHTML.includes('SECRET EXPECTED'));assert(!nodes.homework.innerHTML.includes('PRIVATE RUBRIC'));assert(nodes.homework.innerHTML.includes('Grammar &lt;practice&gt;'));
console.log('PASS: teacher offer, student answer, two-way track configuration, early ICE buffering, student homework rendering and HTML escaping (mock peer connection)');
})().catch(e=>{console.error(e);process.exit(1)})
