// Fictional, unsigned test fixture only. No network access or signing keys.
import { pathToFileURL } from "node:url";
export function makeSpecimen(issuerId) {
  // Keep the issuer account number as a STRING (it exceeds JS safe integers).
  if (typeof issuerId !== "string" || !/^\d+$/.test(issuerId)) throw new Error("Supply a numeric issuer ID as a string.");
  const campus = "https://nildaproduction.github.io/livingstone-academy-exams/";
  const localized = (en, fr) => ({ defaultValue: {language:"en-US", value:en}, translatedValues:[{language:"fr-FR",value:fr}] });
  const classId=issuerId+".la_identity_specimen_v1";
  const specimenClass={id:classId,multipleDevicesAndHoldersAllowedStatus:"ONE_USER_ALL_DEVICES"};
  const specimenObject={
    id:issuerId+".la_identity_specimen_001",
    classId,
    state:"ACTIVE",
    cardTitle:localized("Livingstone Academy","Livingstone Academy"),
    header:localized("SPECIMEN · NOT VALID","SPÉCIMEN · NON VALABLE"),
    subheader:localized("Academy identity demo","Démonstration de carte Academy"),
    logo:{sourceUri:{uri:campus+"assets/livingstone-monogram.png"},contentDescription:localized("Academy emblem","Emblème Academy")},
    hexBackgroundColor:"#0A2342",
    barcode:{type:"QR_CODE",value:campus+"identity.html?preview=1",alternateText:"SPECIMEN ONLY"},
    textModulesData:[{id:"demomember",header:"Sample member",body:"Fictional demonstration"},{"id":"democard",header:"Card reference",body:"LA-SPECIMEN-001"},{"id":"notice",header:"Not an identity credential",body:"This specimen creates no Academy account and proves no membership."}],
    linksModuleData:{uris:[{id:"support",uri:campus+"support.html",description:"Academy Support Centre"}]}
  };
  return {genericClass:specimenClass,genericObject:specimenObject};
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const issuerId=process.env.GOOGLE_WALLET_ISSUER_ID;
  console.log(JSON.stringify(makeSpecimen(issuerId),null,2));
}
