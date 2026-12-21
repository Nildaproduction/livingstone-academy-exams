import React from "react";
import {createRoot} from "react-dom/client";
import {Excalidraw, MainMenu, CaptureUpdateAction, exportToBlob} from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
const el=React.createElement;
const copy=v=>JSON.parse(JSON.stringify(v));
const better=(a,b)=>!b||a.version>b.version||(a.version===b.version&&a.versionNonce<b.versionNonce);
const sceneOf=map=>Object.values(map).sort((a,b)=>(a.index||"")<(b.index||"")?-1:(a.index||"")>(b.index||"")?1:a.id.localeCompare(b.id));
const supported=new Set(["rectangle","diamond","ellipse","arrow","line","freedraw","text","image","frame","magicframe"]);
const supportedImage=f=>["image/png","image/jpeg","image/webp","image/gif"].includes(f.mimeType)&&f.dataURL?.startsWith("data:"+f.mimeType+";base64,")&&f.dataURL.length<1150000;
export class SmartBoard{
 constructor({host,rpc,teacher,live,status,permission}){
  Object.assign(this,{host,rpc,teacher,live,status,permission});
  this.mode=null;this.private={elements:{},files:{}};this.shared={elements:{},files:{}};this.pending={};this.pendingFiles={};this.rev=-1;this.editable=false;this.studentEdit=true;this.root=null;this.api=null;this.seq=0;this.saving=null;this.timer=null;this.closed=false;this.syncing=false;this.lastPoll=0;
  this.labels=teacher?{loading:"Loading SmartBoard…",private:"Private • not uploaded",saved:"Saved to this lesson",saving:"Saving changes…",readonly:"Read-only",offline:"Not saved — reconnect to retry",unsupported:"External embeds or large images cannot be shared. Export privately.",name:"Academy SmartBoard"}:{loading:"Chargement du tableau…",private:"Privé • non envoyé",saved:"Enregistré avec ce cours",saving:"Enregistrement…",readonly:"Lecture seule",offline:"Non enregistré — reconnectez-vous",unsupported:"Les contenus externes et grandes images ne peuvent pas être partagés.",name:"Tableau Livingstone Academy"};
  this.beforeUnload=e=>{if(this.dirty()){e.preventDefault();e.returnValue=""}};
  window.addEventListener("beforeunload",this.beforeUnload);
 }
 dirty(){return Object.keys(this.pending).length>0||Object.keys(this.pendingFiles).length>0}
 message(){if(!this.mode)return;this.status(this.mode==="private"?this.labels.private:this.dirty()?this.labels.saving:this.editable?this.labels.saved:this.labels.readonly)}
 snapshot(){const state=this.mode==="private"?this.private:this.shared;return{elements:sceneOf(state.elements),files:state.files,appState:{viewBackgroundColor:"#ffffff"}}}
 render(){if(!this.root||!this.mode)return;const seq=this.seq,mode=this.mode,readOnly=mode==="shared"&&!this.editable;
  this.root.render(el(Excalidraw,{key:seq,name:this.labels.name,langCode:this.teacher?"en":"fr-FR",initialData:this.snapshot(),viewModeEnabled:readOnly,handleKeyboardGlobally:false,autoFocus:false,theme:"light",isCollaborating:mode==="shared"&&this.live(),validateEmbeddable:false,
   UIOptions:{canvasActions:{clearCanvas:mode==="private",loadScene:false,saveToActiveFile:false,export:false,saveAsImage:false,toggleTheme:false,changeViewBackgroundColor:false},tools:{image:true}},
   excalidrawAPI:api=>{if(seq!==this.seq)return;this.api=api;this.apply();if(this.firstFit){this.firstFit=false;api.scrollToContent(undefined,{fitToContent:true})}},
   onChange:(elements,app,files)=>{if(seq!==this.seq||!this.api||this.mode!==mode)return;this.changed(this.api.getSceneElementsIncludingDeleted(),files,mode,app)}
  },el(MainMenu,null)));
  this.permission(mode==="shared"&&this.teacher&&this.live(),this.studentEdit);
 }
 async switch(mode){
  if(this.closed||this.mode===mode)return;
  this.seq++;this.api=null;this.root?.unmount();this.root=null;this.mode=mode;
  if(!mode){this.permission(false,this.studentEdit);return}
  const seq=this.seq;this.status(this.labels.loading);this.firstFit=true;
  if(mode==="shared"){this.editable=false;try{await this.read(true)}catch(e){if(seq===this.seq)this.status(this.labels.offline+" • "+e.message);return}}
  if(this.closed||seq!==this.seq)return;
  this.root=createRoot(this.host);this.render();this.message();this.schedule();
 }
 changed(elements,files,mode,app){
  if(mode==="private"){this.private={elements:Object.fromEntries(elements.map(e=>[e.id,copy(e)])),files:copy(files)};return}
  if(!this.editable||this.closed)return;
  let change=false,unsupported=false;
  for(const e0 of elements){const e={...e0,link:null};
   if(!supported.has(e.type)){unsupported=true;continue}
   if(e.type==="image"&&!e.isDeleted&&(!files[e.fileId]||!supportedImage(files[e.fileId]))){unsupported=true;continue}
   if(better(e,this.shared.elements[e.id])){this.shared.elements[e.id]=copy(e);this.pending[e.id]=copy(e);change=true}
   if(e.type==="image"&&files[e.fileId]&&supportedImage(files[e.fileId])&&!this.shared.files[e.fileId]){this.shared.files[e.fileId]=copy(files[e.fileId]);this.pendingFiles[e.fileId]=copy(files[e.fileId]);change=true}
  }
  if(unsupported)this.status(this.labels.unsupported);
  if(change){this.message();this.schedule(500)}
 }
 async read(force=false){
  const r=await this.rpc("read",{since:force?-1:this.rev,known_files:Object.keys(this.shared.files).filter(k=>!this.pendingFiles[k])});
  this.accept(r);return r;
 }
 accept(r){
  if(!r||this.closed)return;
  const changedPerm=this.editable!==r.editable||this.studentEdit!==r.student_edit;
  this.editable=!!r.editable;this.studentEdit=!!r.student_edit;
  if(!this.editable&&this.dirty()&&this.mode==="shared"){this.status(this.labels.offline+" • "+this.labels.readonly)}
  if(r.revision>=this.rev){this.rev=r.revision;let updated=false;
   for(const [k,e] of Object.entries(r.elements||{})){if(better(e,this.shared.elements[k])){this.shared.elements[k]=e;updated=true}}
   for(const [k,f] of Object.entries(r.files||{})){if(!this.shared.files[k]){this.shared.files[k]=f;updated=true}}
   if(updated&&this.mode==="shared")this.apply();
  }
  if(changedPerm&&this.mode==="shared")this.render();this.message();
 }
 apply(){
  if(!this.api||this.mode!=="shared")return;
  const api=this.api;const app=api.getAppState();
  // Do not interrupt ongoing strokes, drag, text editing or pointer operations.
  if(app.draggingElement||app.editingElement||app.newElement||app.resizingElement||app.editingTextElement){this.needsApply=true;return}
  this.needsApply=false;
  const current=api.getSceneElementsIncludingDeleted();
  const merged={...this.shared.elements};for(const e of current)if(supported.has(e.type)&&better(e,merged[e.id]))merged[e.id]=e;
  const next=sceneOf(merged);
  const signature=a=>a.map(e=>e.id+":"+e.version+":"+e.versionNonce).join("|");
  const missing=Object.values(this.shared.files).filter(f=>!api.getFiles()[f.id]);if(missing.length)api.addFiles(missing);
  if(signature(current)!==signature(next))api.updateScene({elements:next,captureUpdate:CaptureUpdateAction.NEVER});
 }
 schedule(delay=1700){clearTimeout(this.timer);if(this.closed||(!this.dirty()&&this.mode!=="shared"))return;this.timer=setTimeout(()=>this.tick(),delay)}
 async tick(){if(this.closed||this.syncing)return;this.syncing=true;try{if(this.dirty()&&this.live())await this.flush();else if(this.mode==="shared")await this.read();if(this.needsApply)this.apply();if(this.mode==="shared")this.message()}catch(e){if(this.mode==="shared")this.status(this.labels.offline+" • "+e.message)}finally{this.syncing=false;this.schedule()}}
 async flush(){
  if(this.saving)return this.saving;
  if(!this.dirty())return;
  const elements={...this.pending},files={...this.pendingFiles};
  const task=async()=>{const r=await this.rpc("save",{elements,files,known_files:Object.keys(this.shared.files)});
   for(const [k,v] of Object.entries(elements))if(this.pending[k]===v)delete this.pending[k];
   for(const [k,v] of Object.entries(files))if(this.pendingFiles[k]===v)delete this.pendingFiles[k];
   this.accept(r);this.message()};
  this.saving=task();try{await this.saving}finally{this.saving=null}
 }
 async flushAll(){while(this.dirty()){await this.flush()}}
 async togglePermission(){if(!this.teacher||!this.live())return;this.accept(await this.rpc("permission",{student_edit:!this.studentEdit,known_files:Object.keys(this.shared.files)}))}
 async exportPNG(){if(!this.api)throw Error(this.labels.loading);const blob=await exportToBlob({elements:this.api.getSceneElements(),appState:{...this.api.getAppState(),exportBackground:true},files:this.api.getFiles(),mimeType:"image/png"});return blob}
 exportScene(){if(!this.api)throw Error(this.labels.loading);return new Blob([JSON.stringify({type:"excalidraw",version:2,source:location.origin,elements:this.api.getSceneElements(),appState:{viewBackgroundColor:"#ffffff"},files:this.api.getFiles()})],{type:"application/json"})}
 dispose(){this.closed=true;clearTimeout(this.timer);this.seq++;this.api=null;this.root?.unmount();this.root=null;window.removeEventListener("beforeunload",this.beforeUnload)}
}
