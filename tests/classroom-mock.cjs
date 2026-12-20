const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
let counter=0;
class Track{
 constructor(kind){this.kind=kind;this.id='track-'+(++counter);this.readyState='live';this.muted=false;this.events={}}
 addEventListener(n,f){this.events[n]=f}
 stop(){this.readyState='ended'}
 end(){this.stop();this.events.ended?.()}
}
class Stream{
 constructor(tracks=[]){this.tracks=tracks}
 getTracks(){return this.tracks}
 getVideoTracks(){return this.tracks.filter(x=>x.kind==='video')}
 addTrack(t){this.tracks.push(t)}
}
class Channel{
 constructor(label){this.label=label;this.readyState='connecting';this.sent=[]}
 send(s){this.sent.push(s);this.peer?.onmessage?.({data:s})}
 open(){this.readyState='open';this.onopen?.()}
 close(){this.readyState='closed';this.onclose?.()}
}
class PC{
 constructor(){this.trans=[];this.ice=[];this.signalingState='stable';this.connectionState='new'}
 addTransceiver(kind,opts={}){const sender={track:null,replaceTrack:async track=>{sender.track=track}},t={sender,receiver:{track:new Track(kind)},direction:opts.direction||'recvonly'};this.trans.push(t);return t}
 getTransceivers(){return this.trans}
 createDataChannel(label){return this.channel=new Channel(label)}
 async createOffer(){return{type:'offer',sdp:JSON.stringify(this.trans.map(t=>t.receiver.track.kind))}}
 async createAnswer(){return{type:'answer',sdp:JSON.stringify(this.trans.map(t=>t.receiver.track.kind))}}
 async setLocalDescription(d){this.localDescription=d;this.signalingState=d.type==='offer'?'have-local-offer':'stable'}
 async setRemoteDescription(d){this.remoteDescription=d;this.signalingState='stable';if(d.type==='offer'&&!this.trans.length)for(const kind of JSON.parse(d.sdp))this.addTransceiver(kind)}
 async addIceCandidate(c){this.ice.push(c)}
 close(){this.signalingState='closed'}
}
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const raw=fs.readFileSync(require('path').join(__dirname,'../assets/academy-classroom.js'),'utf8').replace(/\}\)\(\);\s*$/,'globalThis.Room=AcademyRoom;})();');
function make(role){
 let decision=true;
 const display=new Track('video'),calls=[],out=[],nodes=new Map(),buttons=new Map();
 function node(){return{hidden:false,textContent:'',srcObject:null,play:async()=>{},classList:{values:new Set(),toggle(k,on){if(on)this.values.add(k);else this.values.delete(k)},remove(k){this.values.delete(k)}},setAttribute(){},getContext(){return{fillRect(){},beginPath(){},moveTo(){},lineTo(){},arc(){},fill(){},stroke(){}}}}}
 const ctx=vm.createContext({role,esc,window:{RTCPeerConnection:PC},RTCPeerConnection:PC,MediaStream:Stream,db:{auth:{onAuthStateChange(){}}},Intl,Date,console,URL,crypto:require('crypto').webcrypto, setTimeout,clearTimeout,setInterval,clearInterval,navigator:{mediaDevices:{getDisplayMedia:async()=>new Stream([display]),getUserMedia:async constraints=>new Stream([new Track(constraints.audio?'audio':'video')])}},LAConfirm:async()=>decision});
 vm.runInContext(raw,ctx);
 const lesson={id:'test',student_name:'Test <Student>',title:'English',status:'reserved',starts_at:'2026-12-17T17:00Z',duration:60,email:'test@example.test'};
 const hw={id:'hw1',title:'Grammar <practice>',due_at:'2026-12-20T17:00Z',instructions:'Practice',questions:[{prompt:'Plural?',answer:'SECRET EXPECTED'}],rubric:'PRIVATE RUBRIC',submission:null};
 const r=new ctx.Room({lesson,homework:[hw]});r.joined=true;r.session=role;r.peerId=role==='teacher'?'student':'teacher';r.media={audio:new Track('audio'),video:new Track('video')};
 r.$=n=>{if(!nodes.has(n))nodes.set(n,node());return nodes.get(n)};
 r.d={classList:node().classList,querySelector(s){if(!buttons.has(s))buttons.set(s,node());return buttons.get(s)}};
 r.send=async(kind,payload)=>out.push({kind,payload});r.rpc=async(action,payload)=>{calls.push({action,payload});return{}};r.poll=async()=>{};r.schedulePoll=()=>{};
 return {r,display,calls,out,nodes:()=>nodes,choose:x=>decision=x}
}
(async()=>{
 const teacher=make('teacher'),student=make('student'),t=teacher.r,s=student.r;
 await t.makePeer('student');assert.equal(t.pc.trans.length,3);assert.equal(t.pc.trans[0].sender.track,t.media.audio);assert.equal(t.pc.trans[1].sender.track,t.media.video);assert.equal(t.pc.trans[2].sender.track,null);
 await s.makePeer('teacher');await s.receive({from_session:'teacher',kind:'ice',payload:{candidate:'early'}});assert.equal(s.iceQueue.length,1);
 await s.receive({from_session:'teacher',kind:'offer',payload:teacher.out.find(x=>x.kind==='offer').payload});assert.equal(s.pc.trans.length,3);assert.equal(s.pc.trans[1].sender.track,s.media.video);assert.equal(s.pc.trans[2].sender.track,null);assert.equal(s.pc.ice.length,1);
 await t.receive({from_session:'student',kind:'answer',payload:student.out.find(x=>x.kind==='answer').payload});
 // Emulate negotiated bidirectional data channel, route incoming video using actual transceiver.
 const tc=t.pc.channel,sc=new Channel('la-presentation-v1');tc.peer=sc;sc.peer=tc;s.pc.ondatachannel({channel:sc});sc.open();tc.open();
 const remoteCam=new Track('video'),remoteScreen=new Track('video'),remoteAudio=new Track('audio');
 s.pc.ontrack({track:remoteAudio,transceiver:s.pc.trans[0]});s.pc.ontrack({track:remoteCam,transceiver:s.pc.trans[1]});s.pc.ontrack({track:remoteScreen,transceiver:s.pc.trans[2]});
 assert(s.remoteStream.getTracks().includes(remoteAudio));assert(s.remoteStream.getTracks().includes(remoteCam));assert(!s.remoteStream.getTracks().includes(remoteScreen));assert(s.remotePresentationStream.getTracks().includes(remoteScreen));
 t.updateLocal();s.updateLocal();
 await t.toggleScreen();assert.equal(t.screen,teacher.display);assert.equal(t.pc.trans[1].sender.track,t.media.video);assert.equal(t.pc.trans[2].sender.track,teacher.display);assert.equal(t.$('local').srcObject.getVideoTracks()[0],t.media.video);assert.equal(t.$('presentation').srcObject.getVideoTracks()[0],teacher.display);assert.equal(s.$('presentation').srcObject.getVideoTracks()[0],remoteScreen);assert(s.$('stage').classList.values.has('lac-has-presentation'));
 await s.toggleScreen();assert.equal(s.pc.trans[1].sender.track,s.media.video);assert.equal(s.pc.trans[2].sender.track,student.display);assert.equal(s.$('local').srcObject.getVideoTracks()[0],s.media.video);await s.action({dataset:{roomAction:'view-remote'}});assert.equal(s.$('presentation').srcObject.getVideoTracks()[0],remoteScreen);
 const original=t.media.video;await t.toggle('video');assert.equal(t.pc.trans[1].sender.track,null);assert.equal(t.pc.trans[2].sender.track,teacher.display);assert.equal(original.readyState,'ended');await t.toggle('video');assert.equal(t.pc.trans[1].sender.track,t.media.video);assert.equal(t.pc.trans[2].sender.track,teacher.display);await t.stopScreen();assert.equal(t.pc.trans[1].sender.track,t.media.video);assert.equal(t.pc.trans[2].sender.track,null);assert.equal(t.media.video.readyState,'live');assert.equal(t.media.audio.readyState,'live');assert.equal(teacher.display.readyState,'ended');
 student.display.end();await new Promise(r=>setImmediate(r));assert.equal(s.screen,null);assert.equal(s.pc.trans[1].sender.track,s.media.video);assert.equal(s.pc.trans[2].sender.track,null);assert.equal(s.media.video.readyState,'live');
 // Private mode must never send a stroke or tell the partner to enter the whiteboard.
 teacher.choose(false);await t.openBoard();assert.equal(t.boardMode,'private');assert.equal(t.boardPresenting,false);assert.equal(s.boardMode,null);
 const mark={points:[[.1,.2],[.3,.4]],color:'#102a43',width:4};const before=teacher.calls.length;t.commitStroke({...mark,mode:'private'});assert.equal(t.privateStrokes.length,1);assert.equal(teacher.calls.length,before);assert.equal(t.board.length,0);
 // Enter the shared board, retaining private work separately; partner receives board display.
 teacher.choose(true);await t.openBoard();assert.equal(t.boardMode,'shared');assert.equal(t.boardPresenting,true);assert.equal(s.boardMode,'shared');assert.equal(s.boardPresenting,false);assert.equal(t.privateStrokes.length,1);assert.equal(t.board.length,0);
 t.commitStroke({...mark,mode:'shared'});await t.strokeQueue;assert.equal(teacher.calls.filter(x=>x.action==='stroke').length,1);assert(!('mode' in teacher.calls.find(x=>x.action==='stroke').payload));
 s.commitStroke({...mark,mode:'shared'});await s.strokeQueue;assert.equal(student.calls.filter(x=>x.action==='stroke').length,1);
 t.closeBoard();assert.equal(s.boardMode,null);assert.equal(t.privateStrokes.length,1);
 // Both roles can begin and close shared board independently.
 student.choose(true);await s.openBoard();assert.equal(t.boardMode,'shared');s.closeBoard();assert.equal(t.boardMode,null);
 // Old peer with only one video slot: don't replace camera.
 const legacy=make('student').r;await legacy.makePeer('teacher');await legacy.receive({from_session:'teacher',kind:'offer',payload:{type:'offer',sdp:'["audio","video"]'}});await assert.rejects(()=>legacy.toggleScreen(),/Actualisez/);assert.equal(legacy.pc.trans[1].sender.track,legacy.media.video);
 s.renderHomework();assert(s.$('homework').innerHTML.includes('Faire le devoir'));assert(!s.$('homework').innerHTML.includes('SECRET EXPECTED'));assert(!s.$('homework').innerHTML.includes('PRIVATE RUBRIC'));
 assert.equal(t.pc.trans.length,3);assert.equal(s.pc.trans.length,3);console.log('PASS: negotiated independent microphone, camera and display tracks; both roles can share independently; incoming screen and camera separated; switching displays and stop sharing preserves cameras; private marks never sent; both roles share collaborative board with peer; legacy peer fails safely; student answer privacy retained.');
})().catch(e=>{console.error(e);process.exit(1)});
