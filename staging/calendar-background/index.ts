// Backend for official Academy Calendar. No Google tokens returned to the browser.
// Deploy only after migration, OAuth secret and dedicated test account validation.
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { engine } from "./engine.js";

const ORIGIN="https://nildaproduction.github.io";
const OWNER="hellolivingstoneacademy@gmail.com";
const CLIENT_ID="178598959426-0prl923j6cm7lnp15tt65lhtvo0tqnjp.apps.googleusercontent.com";
const SCOPE="https://www.googleapis.com/auth/calendar.events.owned";
const EMAIL_SCOPE="https://www.googleapis.com/auth/userinfo.email";
const ROOT="https://www.googleapis.com/calendar/v3/calendars/primary/events";
const url=Deno.env.get("SUPABASE_URL")!;
const anon=Deno.env.get("SUPABASE_ANON_KEY")!;
const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const secret=Deno.env.get("LA_GOOGLE_CALENDAR_CLIENT_SECRET");
const opts={auth:{persistSession:false,autoRefreshToken:false}};
const admin=createClient(url,service,opts);
const cors={"Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info, x-requested-with","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store","Vary":"Origin"};
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}});
const fail=(message:string,status=400)=>Object.assign(new Error(message),{status});
const uuid=(v:unknown)=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const backend=async(action:string,data:Record<string,unknown>={})=>{const {data:r,error}=await admin.rpc("la_calendar_worker",{p_action:action,p_data:data});if(error)throw fail("Calendar backend unavailable",503);return r};
async function tokenExchange(fields:Record<string,string>){
 if(!secret)throw fail("Background Calendar client secret is not configured",503);
 const r=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:CLIENT_ID,client_secret:secret,...fields}),signal:AbortSignal.timeout(12000)});
 const payload=await r.json();
 if(!r.ok)throw fail(payload.error==="invalid_grant"?"Google authorization expired or revoked":"Google authorization exchange failed",payload.error==="invalid_grant"?401:502);
 if(typeof payload.access_token!=="string")throw fail("Google access token missing",502);
 return payload;
}
async function validateOwner(token:string){
 const r=await fetch("https://www.googleapis.com/oauth2/v2/userinfo",{headers:{Authorization:"Bearer "+token},signal:AbortSignal.timeout(12000)});
 const info=await r.json();
 if(!r.ok||String(info.email).toLowerCase()!==OWNER||info.verified_email!==true)throw fail("Select the official Academy Google account",403);
}
async function requestGoogle(token:string,path:string,method="GET",body?:unknown,etag?:string){
 const headers:Record<string,string>={Authorization:"Bearer "+token};
 if(body!==undefined)headers["Content-Type"]="application/json";if(etag)headers["If-Match"]=etag;
 const r=await fetch(ROOT+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw fail(r.status===401?"Google authorization expired":r.status===403?"Google Calendar permission denied":r.status===412?"Calendar changed elsewhere; retry same lesson":"Google Calendar HTTP "+r.status,r.status);
 return r.status===204?null:await r.json();
}
async function connect(code:string,userId:string){
 if(typeof code!=="string"||code.length<10||code.length>4096)throw fail("Invalid authorization code");
 const grant=await tokenExchange({grant_type:"authorization_code",code,redirect_uri:ORIGIN});
 const scopes=new Set(String(grant.scope||"").split(" "));
 if(!scopes.has(SCOPE)||!scopes.has(EMAIL_SCOPE))throw fail("Grant Calendar event and verified email permissions",403);
 await validateOwner(grant.access_token);
 await requestGoogle(grant.access_token,"?maxResults=1&timeMin="+encodeURIComponent(new Date().toISOString()));
 if(!grant.refresh_token)throw fail("Google did not return an offline credential; review the OAuth code flow and reconnect",409);
 await backend("configure",{refresh_token:grant.refresh_token,authorized_by:userId});
 return {ok:true,health:"connected"};
}
async function runOne(id?:string){
 const job=await backend("claim",id?{id}:{});
 if(!job)return {processed:false};
 const fence={id:job.lesson_id,revision:job.revision,lease_id:job.lease_id};
 const guard=async()=>{const result=await backend("guard",fence);if(!result.valid)throw fail("Reservation changed while synchronizing",409)};
 try{
  const cfg=await backend("credential");
  if(!cfg.enabled||!cfg.refresh_token)throw fail("Background Calendar not enabled",409);
  const grant=await tokenExchange({grant_type:"refresh_token",refresh_token:cfg.refresh_token});
  await validateOwner(grant.access_token);
  const request=async(path:string,method="GET",body?:unknown,etag?:string)=>{
    await guard();return await requestGoogle(grant.access_token,path,method,body,etag);
  };
  const cal=engine({request,saveMeet:async(_id:string,meet_url:string)=>{
   const r=await backend("save_meet",{...fence,meet_url});if(!r.valid)throw fail("Reservation changed before saving the Meet link",409);
  }});
  let status;
  if(job.operation==="cancel"){await cal.cancel(job.snapshot);status={kind:"cancelled",label:"Calendar invitation cancelled"};}
  else if(job.operation==="sync"){
   // Never send an invitation for a lesson that has already started.
   if(Date.parse(job.snapshot.starts_at)<=Date.now())throw fail("Class already started; no historical invitation sent",422);
   status=(await cal.sync(job.snapshot,job.previous||undefined)).state;
  }else if(job.operation==="read")status=await cal.read(job.snapshot);
  else throw fail("Job is paused",409);
  await guard();
  await backend("finish",{...fence,kind:status.kind,label:status.label});
  await backend("health",{health:"connected"});
  return {processed:true,kind:status.kind,label:status.label};
 }catch(e){
  const err=e as Error & {status?:number};
  if(err.status===401){await backend("health",{health:"reauthorize"});}
  // Do not expose provider error bodies, access tokens, codes or personal data.
  const known=err.status&&[401,403,409,412,422,429,502,503].includes(err.status);
  const label=known?err.message.slice(0,200):"Calendar synchronization requires review; retry the saved class";
  await backend("fail",{...fence,label,permanent:err.status===422});
  return {processed:true,kind:"error",label};
 }finally{await backend("release",fence);}
}
Deno.serve(async(req:Request)=>{
 try{
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
  if(req.method!=="POST")return json({error:"Method not allowed"},405);
  const cronKey=req.headers.get("x-la-calendar-cron");
  if(cronKey){
   if(!(await backend("verify_cron",{key:cronKey})).valid)return json({error:"Unauthorized"},401);
   // At most one job per scheduled invocation. The queue is durable and bounded by leases.
   return json(await runOne());
  }
  // Exact origin + custom header for Google popup CSRF protection; validated Supabase auth.
  if(req.headers.get("Origin")!==ORIGIN||req.headers.get("X-Requested-With")!=="XmlHttpRequest")return json({error:"Forbidden"},403);
  const auth=req.headers.get("Authorization")||"";
  if(!auth.startsWith("Bearer "))return json({error:"Teacher sign-in required"},401);
  const client=createClient(url,anon,{...opts,global:{headers:{Authorization:auth}}});
  const {data:{user},error:authError}=await client.auth.getUser(auth.slice(7));
  if(authError||!user)return json({error:"Teacher sign-in required"},401);
  const {data:profile,error:profileError}=await client.rpc("la_portal",{p_action:"profile",p_data:{}});
  if(profileError||!profile?.teacher)return json({error:"Teacher only"},403);
  const body=await req.json();
  if(body.action==="connect"){
   if(String(profile.email).toLowerCase()!=="livingstonmwaki12@gmail.com")return json({error:"Academy administrator only"},403);
   return json(await connect(body.code,user.id));
  }
  if(body.action==="run"){
   if(!uuid(body.id))return json({error:"Invalid lesson ID"},400);
   // Claim only a job explicitly queued using teacher RPC. No arbitrary email/Google ID.
   return json(await runOne(body.id));
  }
  return json({error:"Unknown action"},400);
 }catch(e){
  const err=e as Error & {status?:number};
  return json({error:err.status?err.message:"Background Calendar request failed"},err.status||500);
 }
});
