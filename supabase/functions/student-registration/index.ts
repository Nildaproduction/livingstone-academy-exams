import { authorizedRequest, corsHeaders, getAdminClient, json } from "../_shared/gmail.ts";
import { buildPortalInvitePayload, getAuthInvitationExpiry, isValidStudentEmail } from "../_shared/student-registration.ts";
const SITE="https://nildaproduction.github.io/livingstone-academy-exams/student.html";
const LEVELS=new Set(["A1","A1-A2","A2","B1","B2","C1","C2"]);
const FIELDS="id,auth_user_id,full_name,email,country,english_level,admission_number,status,invite_expires_at,last_email_at,failure_reason,created_at";
async function portal(token:string,action:string,data:unknown={}){
 const res=await fetch(Deno.env.get("SUPABASE_URL")+"/rest/v1/rpc/la_portal",{method:"POST",headers:{Authorization:"Bearer "+token,apikey:Deno.env.get("SUPABASE_ANON_KEY")||"","Content-Type":"application/json"},body:JSON.stringify({p_action:action,p_data:data})});
 if(!res.ok)throw Error("Academy portal authorization or record update failed.");return await res.json();
}
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response(null,{headers:corsHeaders(req.headers.get("origin")||"")});
 if(req.method!=="POST")return json(req,{error:"Method not allowed."},405);
 let invitationId:string|null=null;let admin:any;
 try {
  const {user,token}=await authorizedRequest(req);admin=await getAdminClient();
  const b=await req.json().catch(()=>({})); 
  if(b.action==="authorize_activation"){
   const temporary=String(b.temporaryPassword||"");
   const {data:row,error:rowErr}=await admin.from("la_student_invitations").select("id,status").eq("auth_user_id",user.id).maybeSingle();
   if(rowErr||!row)throw Error("Academy invitation not found.");
   if(row.status==="active")return json(req,{ok:true,alreadyActive:true});
   const {data:allowed,error:checkErr}=await admin.rpc("la_registration_authorize",{p_user:user.id,p_password:temporary});
   if(checkErr||!allowed)throw Error("Temporary password incorrect, expired or locked. Ask the Academy for a new invitation.");
   // The authenticated Supabase Auth updateUser call sets the student's private password
   // and lets Auth dispatch its enabled password-changed notification.
   return json(req,{ok:true});
  }
  if(b.action==="activate"){
   const password=String(b.newPassword||""),temporary=String(b.temporaryPassword||"");
   if(password.length<8||new TextEncoder().encode(password).length>72||password===temporary)throw Error("Choose a different personal password of at least 8 characters (maximum 72 bytes).");
   const {data:row,error:rowErr}=await admin.from("la_student_invitations").select("id,status").eq("auth_user_id",user.id).maybeSingle();
   if(rowErr||!row)throw Error("Academy invitation not found.");
   if(row.status==="active")return json(req,{ok:true,alreadyActive:true});
   const {data:allowed,error:checkErr}=await admin.rpc("la_registration_authorize",{p_user:user.id,p_password:temporary});
   if(checkErr||!allowed)throw Error("Temporary password incorrect, expired or locked. Ask the Academy for a new invitation.");
   const {error}=await admin.auth.admin.updateUserById(user.id,{password});
   if(error)throw Error("Could not set your personal password. Choose another password and try again.");
   const {data:after}=await admin.from("la_student_invitations").select("status").eq("id",row.id).single();
   if(after?.status!=="active")throw Error("Activation not completed. Contact the Academy.");
   return json(req,{ok:true});
  }
  if((await portal(token,"profile"))?.teacher!==true)return json(req,{error:"Teacher permission required."},403);
  if(b.action==="list"){
   const {data,error}=await admin.from("la_student_invitations").select(FIELDS).eq("created_by",user.id).order("created_at",{ascending:false}).limit(200);
   if(error)throw Error("Could not load invitations.");
   return json(req,{invitations:(data||[]).map((x:any)=>({...x,expired:x.status!=="active"&&Date.parse(x.invite_expires_at)<Date.now()}))});
  }
  if(b.action==="sent"||b.action==="failed"){
   const id=String(b.invitationId||"");
   if(b.action==="sent"&&!/^[a-zA-Z0-9_-]{1,200}$/.test(String(b.messageId||"")))throw Error("Gmail confirmation required.");
   const {error}=await admin.from("la_student_invitations").update(b.action==="sent"?{status:"pending_activation",last_email_at:new Date().toISOString(),failure_reason:null,updated_at:new Date().toISOString()}:{status:"invitation_failed",failure_reason:"Gmail did not confirm delivery. Check Sent before resending.",updated_at:new Date().toISOString()}).eq("id",id).eq("created_by",user.id).neq("status","active");
   if(error)throw Error("Could not save invitation delivery status.");
   return json(req,{ok:true});
  }
  if(!["create","resend"].includes(b.action))throw Error("Unknown registration action.");
  const temporary=String(b.temporaryPassword||"");
  if(!/^[!-~]{12,64}$/.test(temporary))throw Error("Temporary activation password must contain 12–64 printable characters, without spaces.");
  const email=String(b.email||"").trim().toLowerCase(),fullName=String(b.fullName||"").trim().replace(/\s+/g," "),country=String(b.country||"").trim(),level=String(b.level||"");
  if(b.action==="create"&&(!isValidStudentEmail(email)||email.length>254||fullName.length<3||fullName.length>120||country.length<2||country.length>100||!LEVELS.has(level)))throw Error("Enter a valid name, email, country and English level.");
  const {data:row,error:startError}=await admin.rpc("la_registration_start",{p_id:b.action==="resend"?String(b.invitationId||""):null,p_staff:user.id,p_email:email,p_name:fullName,p_country:country,p_level:level,p_password:temporary});
  if(startError||!row)throw Error(startError?.code==="23505"?"A registration already exists for this email. Use Resend invitation.":startError?.message?.includes("already has an Auth account")?"This email already has an account. Use its existing login or password recovery.":"Could not prepare the student registration.");
  invitationId=row.id;
  const type=row.auth_user_id?"recovery":"invite";
  const {data:link,error:linkErr}=await admin.auth.admin.generateLink({type,email:row.email});
  if(linkErr||!link?.properties?.hashed_token||!link?.user?.id)throw Error("Could not generate the secure invitation. Check whether the account already exists.");
  if(row.auth_user_id&&row.auth_user_id!==link.user.id)throw Error("Student account mismatch.");
  const expires=getAuthInvitationExpiry(link.properties)||row.invite_expires_at;
  const {error:linkUpdate}=await admin.from("la_student_invitations").update({auth_user_id:link.user.id,invite_expires_at:expires,updated_at:new Date().toISOString()}).eq("id",row.id).eq("created_by",user.id);
  if(linkUpdate)throw Error("Invitation account could not be linked.");
  const r=buildPortalInvitePayload({fullName:row.full_name,email:row.email,country:row.country,level:row.english_level});
  await portal(token,r.p_action,r.p_data);
  const url=new URL(SITE);url.searchParams.set("token_hash",link.properties.hashed_token);url.searchParams.set("type",type);
  return json(req,{ok:true,invitationId:row.id,admissionNumber:row.admission_number,email:row.email,fullName:row.full_name,level:row.english_level,activationUrl:url.toString(),expiresAt:expires});
 }catch(e){
  const reason=e instanceof Error?e.message:"Registration failed.";
  if(invitationId&&admin)await admin.from("la_student_invitations").update({status:"invitation_failed",failure_reason:reason.slice(0,300),updated_at:new Date().toISOString()}).eq("id",invitationId).neq("status","active");
  return json(req,{error:reason,invitationId},400);
 }
});