// Restricted operator-only fictional Google Wallet specimen. No student or staff data.
const issuer = '3388000000023273180';
const account = 'livingstone-academy-wallet@vaulted-night-517922-p5.iam.gserviceaccount.com';
const campus = 'https://nildaproduction.github.io/livingstone-academy-exams/';
const api = 'https://walletobjects.googleapis.com/walletobjects/v1';
const tokenUrl = 'https://oauth2.googleapis.com/token';
const enc = new TextEncoder();
const classId = issuer + '.la_identity_specimen_v1';
const objectId = issuer + '.la_identity_specimen_001';
const label = (en, fr) => ({defaultValue:{language:'en-US',value:en},translatedValues:[{language:'fr-FR',value:fr}]});
const genericClass = {id:classId,multipleDevicesAndHoldersAllowedStatus:'ONE_USER_ALL_DEVICES'};
const genericObject = {id:objectId,classId,state:'ACTIVE',cardTitle:label('Livingstone Academy','Livingstone Academy'),header:label('SPECIMEN · NOT VALID','SPÉCIMEN · NON VALABLE'),subheader:label('Academy identity demo','Démonstration de carte Academy'),logo:{sourceUri:{uri:campus+'assets/livingstone-monogram.png'},contentDescription:label('Academy emblem','Emblème Academy')},hexBackgroundColor:'#0A2342',barcode:{type:'QR_CODE',value:campus+'identity.html?preview=1',alternateText:'SPECIMEN ONLY'},textModulesData:[{id:'demomember',header:'Sample member',body:'Fictional demonstration'},{id:'democard',header:'Card reference',body:'LA-SPECIMEN-001'},{id:'notice',header:'Not an identity credential',body:'This specimen creates no Academy account and proves no membership.'}],linksModuleData:{uris:[{id:'support',uri:campus+'support.html',description:'Academy Support Centre'}]}};
function respond(status, body) {return new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});}
function b64url(data) {return btoa(String.fromCharCode(...data)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');}
async function safeEqual(a, b) {const x=new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(a)));const y=new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(b)));let diff=0;for(let i=0;i<x.length;i++) diff|=x[i]^y[i];return diff===0;}
async function jwt(key, claims) {const part=(v)=>b64url(enc.encode(JSON.stringify(v)));const data=part({alg:'RS256',typ:'JWT'})+'.'+part(claims);return data+'.'+b64url(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,enc.encode(data))));}
async function loadKey() {const raw=Deno.env.get('GOOGLE_WALLET_SERVICE_ACCOUNT_JSON');if(!raw||Deno.env.get('GOOGLE_WALLET_ISSUER_ID')!==issuer) throw Error('configuration');const cfg=JSON.parse(raw);if(cfg.type!=='service_account'||cfg.client_email!==account||cfg.project_id!=='vaulted-night-517922-p5'||typeof cfg.private_key!=='string'||!cfg.private_key.startsWith('-----BEGIN PRIVATE KEY-----')) throw Error('configuration');const bytes=Uint8Array.from(atob(cfg.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,'')),c=>c.charCodeAt(0));return await crypto.subtle.importKey('pkcs8',bytes,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);}
async function request(url, init) {return fetch(url,{...init,redirect:'error',signal:AbortSignal.timeout(15000)});}
Deno.serve(async req=>{
  if(req.method!=='POST') return respond(405,{error:'method_not_allowed'});
  // Service-to-service auth: no user JWT is accepted; validate the exact named secret before processing.
  let operatorKey;try {operatorKey=JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')??'{}').default;}catch {}
  if(typeof operatorKey!=='string'||!operatorKey.startsWith('sb_secret_')||!await safeEqual(req.headers.get('apikey')??'',operatorKey)) return respond(403,{error:'operator_only'});
  let body;try {body=await req.json();} catch {return respond(400,{error:'invalid_json'});}
  if(!body||Object.keys(body).length!==1||body.action!=='create_specimen') return respond(400,{error:'specimen_only'});
  let key;try {key=await loadKey();} catch {return respond(503,{error:'wallet_configuration_invalid'});}
  let token;try {
    const now=Math.floor(Date.now()/1000);
    const assertion=await jwt(key,{iss:account,scope:'https://www.googleapis.com/auth/wallet_object.issuer',aud:tokenUrl,iat:now,exp:now+600});
    const response=await request(tokenUrl,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion})});
    if(!response.ok) return respond(502,{error:'google_token_rejected',providerStatus:response.status});
    const result=await response.json();if(typeof result.access_token!=='string') throw Error('token');token=result.access_token;
  } catch {return respond(502,{error:'google_token_unavailable'});}
  const headers={'Authorization':'Bearer '+token,'Content-Type':'application/json'};
  async function ensure(kind, expected, verify) {
    const conflict=(record,stage)=>({error:kind+'_specimen_conflict',providerStatus:409,stage,idMatches:record?.id===expected.id,holderPolicy:kind==='genericClass'?(['ONE_USER_ALL_DEVICES','oneUserAllDevices','MULTIPLE_HOLDERS','multipleHolders','ONE_USER_ONE_DEVICE','oneUserOneDevice','STATUS_UNSPECIFIED'].includes(record?.multipleDevicesAndHoldersAllowedStatus)?record.multipleDevicesAndHoldersAllowedStatus:'missing_or_unknown'):undefined});
    const existing=await request(api+'/'+kind+'/'+encodeURIComponent(expected.id),{method:'GET',headers});
    if(existing.ok) {const record=await existing.json();if(!verify(record)) return conflict(record,'existing');return null;}
    if(existing.status!==404) return {error:kind+'_lookup_failed',providerStatus:existing.status};
    const inserted=await request(api+'/'+kind,{method:'POST',headers,body:JSON.stringify(expected)});
    if(inserted.status===409) {const retry=await request(api+'/'+kind+'/'+encodeURIComponent(expected.id),{method:'GET',headers});return retry.ok&&verify(await retry.json())?null:{error:kind+'_specimen_conflict',providerStatus:409};}
    if(!inserted.ok) return {error:kind+'_create_failed',providerStatus:inserted.status};
    const record=await inserted.json();if(!verify(record)) return conflict(record,'insert_response');
    return null;
  }
  try {
    const classError=await ensure('genericClass',genericClass,c=>c.id===classId&&['ONE_USER_ALL_DEVICES','oneUserAllDevices'].includes(c.multipleDevicesAndHoldersAllowedStatus));if(classError) return respond(502,classError);
    const objectError=await ensure('genericObject',genericObject,o=>o.id===objectId&&o.classId===classId&&['ACTIVE','active'].includes(o.state)&&o.header?.defaultValue?.value==='SPECIMEN · NOT VALID'&&o.barcode?.value===genericObject.barcode.value);if(objectError) return respond(502,objectError);
    const signed=await jwt(key,{iss:account,aud:'google',typ:'savetowallet',iat:Math.floor(Date.now()/1000),origins:[],payload:{genericObjects:[{id:objectId,classId}]}});
    return respond(200,{status:'specimen_created_or_verified',classId,objectId,saveUrl:'https://pay.google.com/gp/v/save/'+signed,notice:'Fictional specimen only; not an Academy identity. Demo access restrictions apply.'});
  } catch {return respond(502,{error:'wallet_provider_unavailable'});}
});
