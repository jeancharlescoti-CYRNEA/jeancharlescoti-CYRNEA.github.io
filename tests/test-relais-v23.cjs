const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'index.html','utf8');
const src=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1].replace(/\nboot\(\);\s*$/,'');
const context=vm.createContext({window:{addEventListener:()=>{}},document:{addEventListener:()=>{}},console,alert:()=>{},URL,URLSearchParams,Date});
vm.runInContext(src,context);
let n=0;
function check(name,code){try{assert.ok(vm.runInContext(code,context));n++;console.log('PASS '+name)}catch(e){console.error('FAIL '+name,e.message);process.exitCode=1;}}
vm.runInContext('draw=x=>x; showResult=()=>S.result; saveReportAnswers=()=>true;',context);
const newState='S={caller:"OWNER",relaisRevision:"20261218",relaisV21:true,city:"Porto-Vecchio",result:null}';
for(const [need,sub,type,price,cap] of [
 ['ART','ACCESS','artisan_acces',109,'30 min'],['ART','STAY','artisan_presence',149,'1 h'],['ART','OBS','artisan_voir',199,'1 h'],
 ['DEL','ACCESS','livraison_acces',109,'30 min'],['DEL','STAY','livraison_presence',149,'1 h'],['DEL','OBS','livraison_voir',199,'1 h'],
 ['WEATHER','AFTER_OBS','meteo_voir',199,'1 h'],['SEE','VISIBLE','voir_general',199,'1 h'],['FOLLOW','TWO','suivre',299,'1 h puis 30 min']
])check(type,newState+';S.need='+JSON.stringify(need)+';S.sub='+JSON.stringify(sub)+';relais23Classify();S.result.status==="PROPOSER"&&S.result.site_type==='+JSON.stringify(type)+'&&S.result.price==='+JSON.stringify(price+' € TTC')+'&&S.result.cap==='+JSON.stringify(cap));
for(const city of ['Porto-Vecchio','Sotta','Muratello','Trinité','Lecci','Cala Rossa','Saint-Cyprien','Sainte-Lucie-de-Porto-Vecchio / Pinarello','Pinarello','Sainte-Lucie','Sainte-Lucie-de-Porto-Vecchio'])check('secteur toutes missions '+city,'!!relais23Area('+JSON.stringify(city)+',"RELAIS")');
for(const city of ['Figari','Fautéa','Tarco'])check('secteur observations seulement '+city,'!!relais23Area('+JSON.stringify(city)+',"SUIVRE")&&!!relais23Area('+JSON.stringify(city)+',"VOIR RELAIS")&&!relais23Area('+JSON.stringify(city)+',"RELAIS")');
for(const city of ['Bonifacio','Favone','Aléria',''])check('exclusion '+city,'!relais23Area('+JSON.stringify(city)+',"SUIVRE")&&!relais23Area('+JSON.stringify(city)+',"RELAIS")');
check('clés information sans vente',newState+';S.need="KEY_INFO";relais23Sub().includes("Aucun service autonome")&&!relais23Type()');
check('ancien code clés pas de nouveau tarif',newState+';S.need="KEY";S.sub="GIVE";!relais23Type()');
for(const need of ['ART','DEL']){
 check('observation extérieure après '+need,newState+';S.need="'+need+'";S.sub="OBS";relais23Classify();S.accessPlan={approved:true,mode:"OUTSIDE"};accessAllowed()');
 check('présence rendez-vous accès extérieur refusé',newState+';S.need="'+need+'";S.sub="STAY";relais23Classify();S.accessPlan={approved:true,mode:"OUTSIDE",exact:true,duration:"HOUR"};!accessAllowed()');
 check('présence heure précise obligatoire',newState+';S.need="'+need+'";S.sub="ACCESS";relais23Classify();S.accessPlan={approved:true,mode:"BOX",duration:"SHORT"};!accessAllowed()');
}
const follow=newState+';S.need="FOLLOW";S.sub="TWO";relais23Classify();S.stage="RESTITUTION";S.paymentStatus="PAID_CONFIRMED";S.missionId="TEST";S.departureAt="2026-12-19T10:00:00";';
check('premier passage pas de complément',follow+'S.passage=1;!extraMomentRule()');
check('second passage terminé 99 EUR',follow+'S.passage=2;extraMomentRule().unit===99&&extraMomentInfo().includes("398 € TTC")');
check('avant départ pas de complément',follow+'S.passage=2;S.departureAt="";!extraMomentRule()');
check('remboursement pas de complément',follow+'S.passage=2;S.paymentStatus="REFUNDED";!extraMomentRule()');
check('archive terminée complément accessible et non modifié',follow+'S.passage=2;S.stage="ARCHIVE";S.finalStatus="MISSION RÉALISÉE ET CLÔTURÉE";var before=JSON.stringify(S);relaisArchivedObservationNote().includes("99 € TTC")&&extraMomentInfo().includes("backStep()")&&JSON.stringify(S)===before');
check('archive incomplète pas de complément',follow+'S.passage=2;S.stage="ARCHIVE";S.finalStatus="MISSION PARTIELLEMENT RÉALISÉE ET CLÔTURÉE";!extraMomentRule()');
check('sauvegarde des réponses avant écran complément',follow+'S.passage=2;var called=0;saveReportAnswers=()=>{called++;return false};extraMomentInfo()===undefined&&called===1');
check('historique RELAIS 200 euros conservé','S={caller:"OWNER",result:{contract:"RELAIS",mission:"SUIVRE",passages:2,price:"490 € TTC"},passage:2};extraMomentRule().unit===200&&S.result.price==="490 € TTC"');
check('historique B2B 420 HT conservé','S={caller:"B2B",result:{contract:"PRÉSENCE ENTREPRISES",mission:"CONTINUITÉ PROJET"},passage:3};extraMomentRule().unit===420');
check('CGV V23',newState+';S.need="SEE";S.sub="VISIBLE";relais23Classify();contractRef().includes("V23")&&contractUrl().includes("V23")');
check('CGV V22 historique','S={caller:"OWNER",sectorRevision:"20261212",result:{contract:"RELAIS"}};contractRef().includes("V22")');
check('pas d’attente tiers pour observation après artisan',newState+';S.need="ART";S.sub="OBS";relais23Classify();!needsWaitGuard()');
check('attente tiers maintenue pour présence',newState+';S.need="ART";S.sub="STAY";relais23Classify();needsWaitGuard()');
check('prolongation présence 40 TTC max 2',newState+';S.need="ART";S.sub="STAY";relais23Classify();overrunRule().unit===40&&overrunRule().max===2');
check('pas de prolongation VOIR',newState+';S.need="SEE";S.sub="VISIBLE";relais23Classify();!overrunRule().allowed');
check('pas de prolongation SUIVRE',follow+'!overrunRule().allowed');
check('dimanche exclu','!relaisOnlineSlotAllowed("2027-01-03","10:00")');
check('jour férié exclu','!relaisOnlineSlotAllowed("2027-01-01","10:00")');
check('08:00 inclus','relaisOnlineSlotAllowed("2027-01-04","08:00")');
check('18:45 inclus','relaisOnlineSlotAllowed("2027-01-04","18:45")');
check('19:00 exclu','!relaisOnlineSlotAllowed("2027-01-04","19:00")');
check('horaire non quart exclu','!relaisOnlineSlotAllowed("2027-01-04","10:13")');
if(process.argv[3]){
 const g=fs.readFileSync(process.argv[3],'utf8');
 const block=g.match(/const RELAIS_V23_MISSIONS = Object\.freeze\(\{[\s\S]*?\n\}\);/)[0];
 const gateway=vm.runInNewContext(block+';RELAIS_V23_MISSIONS');
 const pwa=vm.runInContext('RELAIS23_CATALOG',context);
 assert.deepEqual(Object.keys(pwa),Object.keys(gateway));
 for(const k of Object.keys(pwa)){assert.equal(pwa[k].price,gateway[k].euros);assert.equal(pwa[k].mission,gateway[k].mission);assert.equal(pwa[k].object,gateway[k].object);n++;console.log('PASS contrat Gateway/PWA '+k)}
}
console.log(n+' tests réussis');
