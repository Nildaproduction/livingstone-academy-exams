// Google Wallet member passes. Never send names, contact data, grades, or account IDs to Google.
const issuer = '3388000000023273180';
const account = 'livingstone-academy-wallet@vaulted-night-517922-p5.iam.gserviceaccount.com';
const origin = 'https://nildaproduction.github.io';
const campus = origin + '/livingstone-academy-exams/';
const api = 'https://walletobjects.googleapis.com/walletobjects/v1';
const tokenUrl = 'https://oauth2.googleapis.com/token';
const classId = issuer + '.la_identity_member_v1';
const enc=new TextEncoder();
const local=(en,fr)=>({defaultValue:{language:'en-US',value:en},translatedValues:[{language:'fr-FR',value:fr}]});
const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Vary':'Origin'};
const respond=(status,body)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const b64url=data=>btoa(String.fromCharCode(...data)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
const hash=async value=>new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(value)));
const safeEqual=async(a,b)=>{const x=await hash(a),y=await hash(b);let diff=0;for(let i=0;i<x.length;i++)diff|=x[i]^y[i];return diff===0;};
const req=(url,init)=>fetch(url,{...init,redirect:'error',signal:AbortSignal.timeout(15000)});
async function jwt(key,claims){const part=v=>b64url(enc.encode(JSON.stringify(v)));const data=part({alg:'RS256',typ:'JWT'})+'.'+part(claims);return data+'.'+b64url(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,enc.encode(data))));}
async function signingKey(){
 const raw=Deno.env.get('GOOGLE_WALLET_SERVICE_ACCOUNT_JSON');
 if(!raw||Deno.env.get('GOOGLE_WALLET_ISSUER_ID')!==issuer)throw Error('configuration');
 const cfg=JSON.parse(raw);
 if(cfg.type!=='service_account'||cfg.client_email!==account||cfg.project_id!=='vaulted-night-517922-p5'||typeof cfg.private_key!=='string'||!cfg.private_key.startsWith('-----BEGIN PRIVATE KEY-----'))throw Error('configuration');
 const bytes=Uint8Array.from(atob(cfg.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,'')),c=>c.charCodeAt(0));
 return crypto.subtle.importKey('pkcs8',bytes,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
}
async function accessToken(key){
 const now=Math.floor(Date.now()/1000);
 const assertion=await jwt(key,{iss:account,scope:'https://www.googleapis.com/auth/wallet_object.issuer',aud:tokenUrl,iat:now,exp:now+600});
 const response=await req(tokenUrl,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion})});
 if(!response.ok)throw Error('google_token_rejected');
 const data=await response.json();if(typeof data.access_token!=='string')throw Error('google_token_unavailable');return data.access_token;
}
async function academy(reqIn,action,data={}){
 const auth=reqIn.headers.get('Authorization')??'';
 if(!/^Bearer [A-Za-z0-9._-]{40,8000}$/.test(auth))return null;
 const base=Deno.env.get('SUPABASE_URL'),anon=Deno.env.get('SUPABASE_ANON_KEY');
 if(!base||!anon)throw Error('configuration');
 const headers={Authorization:auth,apikey:anon,'Content-Type':'application/json'};
 const user=await req(base+'/auth/v1/user',{method:'GET',headers});
 if(!user.ok||typeof (await user.json()).id!=='string')return null;
 const result=await req(base+'/rest/v1/rpc/la_identity',{method:'POST',headers,body:JSON.stringify({p_action:action,p_data:data})});
 if(!result.ok)return null;
 return await result.json();
}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validCard=c=>c&&typeof c.number==='string'&&/^LA-[A-Z0-9]{12,40}$/.test(c.number)&&uuid.test(c.verification)&&Number.isFinite(Date.parse(c.expires_at))&&['active','revoked','expired'].includes(c.status);
async function objectFor(card,specimen){
 const objectId=issuer+'.'+(specimen?'la_member_test_20261221':'la_mem_'+Array.from(await hash('la-wallet-v1:'+card.number),x=>x.toString(16).padStart(2,'0')).join(''));
 const verify=specimen?campus+'identity.html?preview=1':campus+'identity.html#verify='+encodeURIComponent(card.verification);
 const body={
  id:objectId,classId,state:specimen||card.status==='active'?'ACTIVE':card.status==='expired'?'EXPIRED':'INACTIVE',
  cardTitle:local('Livingstone Academy','Livingstone Academy'),
  header:specimen?local('SPECIMEN · NOT VALID','SPÉCIMEN · NON VALABLE'):local('Academy membership','Membre de l’Academy'),
  subheader:local('Digital Campus','Campus numérique'),
  logo:{sourceUri:{uri:campus+'assets/livingstone-monogram.png'},contentDescription:local('Academy emblem','Emblème Academy')},
  hexBackgroundColor:'#0A2342',
  barcode:{type:'QR_CODE',value:verify,alternateText:specimen?'SPECIMEN ONLY':'Verify in Academy portal'},
  textModulesData:[{id:'notice',header:specimen?'Not an identity credential':'Identity verification required',body:specimen?'Fictional test. No membership or account.':'Scan and sign in to the Academy portal to confirm identity and current status.'}],
  linksModuleData:{uris:[{id:'academy',uri:campus+'identity.html',description:'Academy Identity / Identité Academy'}]}
 };
 if(!specimen)body.validTimeInterval={end:{date:new Date(card.expires_at).toISOString()}};
 return body;
}
async function googleEnsure(key,expected,syncOnly){
 const access=await accessToken(key);
 const headers={Authorization:'Bearer '+access,'Content-Type':'application/json'};
 const send=(kind,id,method,body)=>req(api+'/'+kind+(id?'/'+encodeURIComponent(id):''),{method,headers,...(body?{body:JSON.stringify(body)}:{})});
 if(!syncOnly){
  let cl=await send('genericClass',classId,'GET');
  if(cl.status===404){cl=await send('genericClass',null,'POST',{id:classId,multipleDevicesAndHoldersAllowedStatus:'ONE_USER_ALL_DEVICES'});if(cl.status===409)cl=await send('genericClass',classId,'GET');}
  if(!cl.ok)return {error:'google_class_unavailable',providerStatus:cl.status};
  const c=await cl.json();
  if(c.id!==classId||!['ONE_USER_ALL_DEVICES','oneUserAllDevices'].includes(c.multipleDevicesAndHoldersAllowedStatus))return {error:'google_class_conflict'};
 }
 let ob=await send('genericObject',expected.id,'GET');
 if(ob.status===404&&syncOnly)return {skipped:true};
 if(ob.status===404){ob=await send('genericObject',null,'POST',expected);if(ob.status===409)ob=await send('genericObject',expected.id,'GET');}
 if(!ob.ok)return {error:'google_pass_unavailable',providerStatus:ob.status};
 let o=await ob.json();
 if(o.id!==expected.id||o.classId!==classId)return {error:'google_pass_conflict'};
 if(o.barcode?.value!==expected.barcode.value||String(o.state).toUpperCase()!==expected.state||o.validTimeInterval?.end?.date!==expected.validTimeInterval?.end?.date){
  const {id,classId:ignored,...patch}=expected;
  ob=await send('genericObject',expected.id,'PATCH',patch);
  if(!ob.ok)return {error:'google_update_failed',providerStatus:ob.status};
  o=await ob.json();
 }
 if(o.id!==expected.id||o.classId!==classId||o.barcode?.value!==expected.barcode.value||String(o.state).toUpperCase()!==expected.state)return {error:'google_pass_verification_failed'};
 return {verified:true};
}
Deno.serve(async incoming=>{
 if(incoming.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(incoming.method!=='POST')return respond(405,{error:'method_not_allowed'});
 if(incoming.headers.get('Origin')&&incoming.headers.get('Origin')!==origin)return respond(403,{error:'origin_not_allowed'});
 try {
  const raw=await incoming.text();if(raw.length>1000)return respond(400,{error:'invalid_request'});
  let body;try{body=JSON.parse(raw)}catch{return respond(400,{error:'invalid_json'});}
  if(!body||typeof body!=='object'||Array.isArray(body))return respond(400,{error:'invalid_request'});
  let specimen=false,syncOnly=false,card;
  if(body.action==='test_specimen'&&Object.keys(body).length===1){
   let operator;try{operator=JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')??'{}').default}catch{}
   if(typeof operator!=='string'||!operator.startsWith('sb_secret_')||!await safeEqual(incoming.headers.get('apikey')??'',operator))return respond(403,{error:'operator_only'});
   specimen=true;
  }else if(body.action==='save'&&Object.keys(body).length===1){
   const result=await academy(incoming,'mine');
   if(!result)return respond(401,{error:'academy_sign_in_required'});
   card=result.card;
   if(!validCard(card)||card.status!=='active'||Date.parse(card.expires_at)<=Date.now())return respond(403,{error:'active_card_required'});
  }else if(body.action==='sync'&&Object.keys(body).length===2&&typeof body.uid==='string'&&uuid.test(body.uid)){
   // Only an administrator authorized by the existing Academy RPC may synchronize another member's pass.
   const mine=await academy(incoming,'mine');
   if(mine?.admin!==true)return respond(403,{error:'administrator_only'});
   const result=await academy(incoming,'view_member',{uid:body.uid});
   card=result?.card;if(!validCard(card))return respond(403,{error:'card_unavailable'});
   syncOnly=true;
  }else return respond(400,{error:'unsupported_action'});
  const expected=await objectFor(card,specimen);
  const key=await signingKey();
  const outcome=await googleEnsure(key,expected,syncOnly);
  if(outcome.error)return respond(502,outcome);
  if(syncOnly)return respond(200,{status:outcome.skipped?'no_saved_pass':'pass_synchronized'});
  const signed=await jwt(key,{iss:account,aud:'google',typ:'savetowallet',iat:Math.floor(Date.now()/1000),origins:[origin],payload:{genericObjects:[{id:expected.id,classId}]}});
  return respond(200,{status:specimen?'specimen_verified':'pass_verified',saveUrl:'https://pay.google.com/gp/v/save/'+signed});
 }catch{return respond(503,{error:'wallet_temporarily_unavailable'});}
});
