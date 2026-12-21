/* Payment acknowledgments. No payment processing, no external provider credentials. */
(() => {
'use strict';
const EUR = cents => new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}).format(cents/100);
const FMT = iso => new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',dateStyle:'medium',timeStyle:'short'}).format(new Date(iso));
const METHOD = { 'Bank transfer':'Virement bancaire',Cash:'Espèces',Card:'Carte',Other:'Autre' };
async function rpc(action,payload={}){const {data,error}=await db.rpc('la_payment_ack',{p_action:action,p_data:payload});if(error)throw Error(error.message);return data;}
function validateReceipt(a){if(!a||a.invalidated_at||!Array.isArray(a.items)||!a.items.length||a.total_cents!==a.items.reduce((s,l)=>s+l.amount_cents,0)||!Number.isSafeInteger(a.total_cents)||a.total_cents<=0||!/^LA-PAY-[A-F0-9]{32}$/.test(a.number))throw Error('The payment acknowledgment is unavailable or was corrected.');return a;}
function receiptText(a){validateReceipt(a);return [
 'Référence : '+a.number,
 'Paiement reçu le '+FMT(a.paid_at)+' (Paris).',
 ...a.items.map(l=>l.title+' · '+FMT(l.starts_at)+' (Paris) · '+l.duration+' min · '+EUR(l.amount_cents)+(l.status==='completed'?' · cours terminé':' · cours réservé / prépayé')),
 'Montant total reçu : '+EUR(a.total_cents),
 'Ce document confirme le paiement uniquement. Le relevé mensuel des cours terminés et réglés sera établi séparément, sans nouveau débit.'
].join('\n');}
async function send(id,buildPDF){
 if(!id)return {message:'Payment recorded. Automatic acknowledgments begin 23 December, Paris time.'};
 if(typeof laGmailReady!=='function'||!laGmailReady())return {message:'Payment recorded. Receipt saved; email pending. Connect official Gmail in Communication Centre, then Send pending email.',pending:true};
 const session=LAUI.session();
 let a,attempted=false,providerId;
 try{
  a=await rpc('claim',{id});validateReceipt(a);
  if(!/^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\]+$/.test(a.email))throw Error('Invalid registered recipient');
  const filename=a.number+'.pdf',pdf=await buildPDF(a),file={name:filename,blob:pdf.output('blob'),type:'application/pdf'};
  const st={type:'payment_ack',recipient:a.email,student:{name:a.student_name,email:a.email},subject:'Livingstone Academy | Paiement confirmé · '+a.number,title:'Merci pour votre paiement',body:'Bonjour,\n\nNous vous remercions pour votre règlement de '+EUR(a.total_cents)+' correspondant à '+a.items.length+' cours d’anglais. Votre paiement a été enregistré.\n\n'+receiptText(a)+'\n\nVous trouverez votre confirmation de paiement en pièce jointe.',selected:new Set(),files:[file]};
  const mime=await laMailBuildEML(st,[file],await laLogo(),true);
  if(session!==LAUI.session()||!laGmailReady())throw Error('Session changed before sending');
  attempted=true; providerId=await laGmailSend(mime);
  await rpc('finish',{id,token:a.dispatch_token,message_id:providerId});
  return {message:'Payment recorded. Gmail accepted the branded payment acknowledgment and PDF: '+a.number,sent:true};
 }catch(e){
  if(a&&!providerId){try{await rpc('finish',{id,token:a.dispatch_token,outcome:attempted?'uncertain':'not_attempted'});}catch{/* Sending remains claimed; manual review, never auto-retry. */}}
  return {message:providerId?'Payment recorded; Gmail accepted the email but its log could not be saved. Check Sent; do not resend.':attempted?'Payment recorded. Gmail acceptance uncertain; check Sent using the acknowledgment number before retrying.':'Payment recorded. Email not sent: '+(e.message||'check acknowledgment history'),pending:true};
 }
}
window.LAPaymentAck={rpc,send,validateReceipt,receiptText};
})();
