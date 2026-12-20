/* Local button feedback and session-scoped navigation protection. */
(() => {
 'use strict';
 const pending=new WeakSet();
 let interaction=0,session=0,origin=null;
 const resetters=new Set();
 const control=e=>e.target?.closest?.('button, input[type="submit"], a.btn, [role="button"]');
 const invalidate=()=>{interaction++};
 const remember=b=>{origin=b;queueMicrotask(()=>{if(origin===b)origin=null})};
 document.addEventListener('click',e=>{
   const b=control(e);if(!b)return;
   if(pending.has(b)){e.preventDefault();e.stopImmediatePropagation();return}
   invalidate();remember(b);
 },true);
 document.addEventListener('submit',e=>{
   const b=e.submitter||e.target.querySelector?.('button:not([type="button"]), input[type="submit"]');
   if(pending.has(b)){e.preventDefault();e.stopImmediatePropagation();return}
   invalidate();remember(b);
 },true);
 // Never overwrite a field or form the user has started interacting with.
 for(const event of ['input','change','keydown','pointerdown'])document.addEventListener(event,invalidate,true);
 function action(b,fn){
   if(!b)return fn();
   if(pending.has(b))return;
   pending.add(b);b.setAttribute('aria-busy','true');
   const finish=()=>{pending.delete(b);b.removeAttribute('aria-busy')};
   let result;
   try{result=fn()}catch(e){finish();throw e}
   if(result&&typeof result.then==='function')return Promise.resolve(result).finally(finish);
   finish();return result;
 }
 const report=e=>{const target=document.getElementById('msg');if(target)target.textContent=e?.message||String(e);else console.error(e)};
 function click(b,fn){try{const result=action(b,fn);if(result&&typeof result.catch==='function')result.catch(report);return result}catch(e){report(e)}}
 window.LAUI={action,click,origin:()=>origin,stamp:()=>interaction,session:()=>session,onReset:fn=>resetters.add(fn),reset(){session++;invalidate();for(const fn of resetters)fn()}};
})();
