/* CYRNEA — module administratif B2B. Aucun appel de paiement, aucun RIB stocké. */
(function(){
"use strict";
const LABELS={RECEIVED:"À examiner",APPROVED:"Accord donné",TRANSFER:"En attente de virement",RECEIVED_BANK:"Virement constaté manuellement",DEFERRED:"Paiement différé autorisé",REFUSED:"Refusée"};
function v(id){return document.getElementById(id)?.value?.trim()||""}
function write(st){
 const old=JSON.parse(JSON.stringify(st));
 st._localUpdatedAt=Date.now();
 const map=loadActiveMissionMap();
 map[activeMissionKey(st)]=st;
 writeActiveMissionMap(map);
 markMissionDirty(st);
 if(S?.adminB2B?.reference===st.adminB2B.reference){S=JSON.parse(JSON.stringify(st));localStorage.setItem(STATE_KEY,JSON.stringify(S))}
 return old;
}
function validatedReference(ref){return /^D-\d{14}-[A-F0-9]{32}$/.test(ref)}
function money(value){
 const n=Number(value);
 return Number.isFinite(n)?n.toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})+" €":"À vérifier";
}
function missionLabel(value){
 const raw=String(value||"").trim();
 return raw.replace(/\s*[-–—]\s*\d[\d \u00a0\u202f]*(?:[.,]\d{1,2})?\s*€\s*HT\s*$/i,"").trim()||"Mission à préciser";
}
function companyLabel(value){
 const raw=String(value||"").trim();
 return raw.length<2?"Société à identifier":raw;
}
function companyWarning(value){
 const raw=String(value||"").trim();
 return raw.length<2?' <span style="font-size:12px;color:#865d20;font-weight:600">· Dénomination Tally à vérifier'+(raw?' ('+esc(raw)+')':'')+'</span>':"";
}
function statusColor(st){
 return st==="RECEIVED_BANK"?"#245c41":st==="REFUSED"?"#9b3030":st==="TRANSFER"?"#955e13":"#314458";
}
function safeArg(value){return JSON.stringify(String(value)).replace(/"/g,"&quot;")}
function adminStart(){
 const m=loadActiveMissionMap();
 const entries=Object.entries(m).filter(([id,s])=>s?.adminB2B).sort((a,b)=>String(b[1].adminB2B.updatedAt||"").localeCompare(String(a[1].adminB2B.updatedAt||"")));
 setStage("ACCUEIL");
 draw('<div class="card"><h1>COMMANDES PROFESSIONNELLES</h1>'+
 '<p class="neutral">Demandes enregistrées par Tally, à examiner individuellement. Aucun virement présumé reçu. Aucun RIB stocké.</p>'+
 '<div style="margin:15px 0 18px"><button class="btn" onclick="cyrneaB2BRefresh()">Actualiser depuis Cloudflare</button></div>'+
 (entries.length?'<div class="choices">'+entries.map(([id,s])=>{
   const a=s.adminB2B;
   return '<button class="choice" onclick="cyrneaB2BOpen('+safeArg(id)+')">'+
   '<span class="missionName">'+esc(companyLabel(a.company))+' — '+esc(missionLabel(a.mission))+'</span>'+
   '<span class="missionGoal"><span style="color:'+statusColor(a.status)+';font-weight:700">'+esc(LABELS[a.status]||"À examiner")+'</span> · '+esc(money(a.ht))+' HT'+
   (a.schedule?' · '+esc(a.schedule):'')+'</span>'+
   '<span style="display:block;margin-top:5px;font-size:12px;opacity:.72;overflow-wrap:anywhere">Réf. '+esc(a.reference||id)+'</span></button>';
 }).join('')+'</div>':'<p class="neutral">Aucune commande professionnelle enregistrée sur cet appareil. Utilise « Actualiser depuis Cloudflare ».</p>')+
 '<details style="margin-top:24px;padding-top:16px;border-top:1px solid #d5dad6"><summary style="cursor:pointer;font-weight:700;padding:8px 0">Ajouter manuellement une demande (secours uniquement)</summary>'+
 '<p class="neutral">À utiliser seulement si la commande n’existe pas déjà dans Cloudflare. Vérifier le mail Tally avant la saisie.</p>'+
 '<div style="display:grid;gap:12px">'+
 '<label style="display:grid;gap:6px">Référence Tally D-… <input id="b2b_ref" autocomplete="off"></label>'+
 '<label style="display:grid;gap:6px">Société <input id="b2b_company"></label>'+
 '<label style="display:grid;gap:6px">Mission <input id="b2b_mission"></label>'+
 '<label style="display:grid;gap:6px">Montant HT en euros <input id="b2b_ht" type="number" step="0.01" min="0"></label>'+
 '<label style="display:grid;gap:6px">Courriel <input id="b2b_email" type="email"></label>'+
 '<label style="display:grid;gap:6px">Créneau demandé <input id="b2b_schedule" placeholder="AAAA-MM-JJ HH:MM"></label></div>'+
 '<button style="margin-top:16px" class="btn" onclick="cyrneaB2BCreate()">Enregistrer dans le suivi — sans confirmer</button></details>'+
 '<div style="margin-top:18px"><button class="btn ghost" onclick="home()">Retour à l’accueil</button></div></div>');
}
async function adminRefresh(){
 if(!getSyncKey())return alert("Configurer la clé de synchronisation CYRNEA avant de charger les demandes.");
 try{await syncCentralMissions({silent:true});adminStart();}catch(e){alert("Synchronisation impossible : "+String(e.message||e));}
}
async function adminCreate(){
 const reference=v("b2b_ref").toUpperCase(),company=v("b2b_company"),mission=v("b2b_mission"),ht=Number(v("b2b_ht").replace(",",".")),email=v("b2b_email"),schedule=v("b2b_schedule");
 if(!validatedReference(reference)||!company||!mission||!Number.isFinite(ht)||ht<=0||!email) return alert("Référence Tally valide, société, mission, montant HT positif et e-mail nécessaires.");
 const map=loadActiveMissionMap();
 if(Object.values(map).some(x=>x.tallyReference===reference||x.adminB2B?.reference===reference))return alert("Référence déjà présente : aucun doublon créé.");
 const now=new Date().toISOString();
 const st={stage:"RÉSERVATION",history:["ACCUEIL","RÉSERVATION"],mode:"FULL",universe:"B2B",caller:"B2B",name:company,email,phone:"",date:schedule.slice(0,10),slot:schedule.slice(11,16),draftKey:reference,missionId:"",tallyReference:reference,
   result:{contract:"PRÉSENCE ENTREPRISES",mission,price:ht.toFixed(2)+" € HT",status:"DEMANDE ADMINISTRATIVE — NON PAYÉE"},paymentStatus:"B2B_APPROVAL_PENDING",paymentState:"",acceptedSlot:false,prep:{},terrainMedia:[],multiSlots:[],availability:{},overrun:null,
   adminB2B:{reference,company,mission,ht,ttc:Math.round(ht*120)/100,email,schedule,status:"RECEIVED",updatedAt:now,events:[{at:now,action:"Demande saisie manuellement depuis Tally"}]}};
 write(st);
 try{if(getSyncKey())await syncCentralMissions({silent:true});}catch(e){alert('Demande sauvegardée sur cet appareil, mais synchronisation indisponible : '+String(e.message||e)+'. Réessayer avec « Actualiser les demandes ».');}
 adminOpen(reference);
}
function adminOpen(id){
 const st=loadActiveMissionMap()[id]||Object.values(loadActiveMissionMap()).find(x=>x?.adminB2B?.reference===id);
 if(!st?.adminB2B)return alert("Dossier administratif introuvable.");
 const a=st.adminB2B;setStage("ACCUEIL");
 const amountHt=money(a.ht),amountTtc=money(a.ttc),vat=money(Number(a.ttc)-Number(a.ht));
 const status=LABELS[a.status]||"À examiner";
 draw('<div class="card"><h1>COMMANDE PROFESSIONNELLE</h1>'+
 '<h2 style="margin:12px 0 4px;font-size:23px">'+esc(companyLabel(a.company))+'</h2>'+companyWarning(a.company)+
 '<p style="font-size:17px;margin:6px 0 12px">'+esc(missionLabel(a.mission))+'</p>'+
 '<p style="font-size:12px;color:#59635c;overflow-wrap:anywhere">Référence Tally : '+esc(a.reference)+'</p>'+
 '<div style="margin:16px 0;padding:16px;border:1px solid #d6ddd8;border-radius:12px">'+
 '<div style="display:flex;justify-content:space-between;gap:12px"><span>Montant HT</span><strong>'+esc(amountHt)+'</strong></div>'+
 '<div style="display:flex;justify-content:space-between;gap:12px;margin:8px 0"><span>TVA (20 %)</span><span>'+esc(vat)+'</span></div>'+
 '<div style="display:flex;justify-content:space-between;gap:12px;border-top:1px solid #d6ddd8;padding-top:10px;font-size:19px"><strong>Total TTC</strong><strong>'+esc(amountTtc)+'</strong></div></div>'+
 '<p><strong>Courriel :</strong> '+esc(a.email||"Non renseigné")+'</p>'+
 '<p><strong>Créneau demandé :</strong> '+esc(a.schedule||"À préciser")+'</p>'+
 '<p style="margin:18px 0"><span style="font-weight:800;color:'+statusColor(a.status)+'">État : '+esc(status)+'</span></p>'+
 '<p class="neutral">La demande n’est ni une mission acceptée ni un paiement confirmé. Le règlement bancaire est contrôlé manuellement.</p>'+
 '<div style="display:grid;gap:16px;margin-top:24px">'+
 '<label style="display:grid;gap:8px;font-weight:700">Nouvelle décision administrative<select style="width:100%" id="b2b_next">'+Object.entries(LABELS).map(([k,t])=>'<option value="'+k+'" '+(a.status===k?'selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label>'+
 '<label style="display:grid;gap:8px;font-weight:700">Note facultative (sans IBAN ni données bancaires)<textarea style="width:100%;min-height:110px" id="b2b_note" rows="4"></textarea></label></div>'+
 '<div style="display:flex;flex-wrap:wrap;gap:8px;margin:18px 0">'+
 '<button class="btn" onclick="cyrneaB2BUpdate('+safeArg(a.reference)+')">Enregistrer la décision</button>'+
 '<button class="btn ghost" onclick="cyrneaB2BStart()">Retour aux commandes</button></div>'+
 '<div class="guideTitle" style="margin-top:24px">HISTORIQUE</div>'+
 (Array.isArray(a.events)?a.events.map(x=>'<p class="note">'+esc(x.at)+' — '+esc(x.action)+'</p>').join(''):'')+
 '</div>');
}
async function adminUpdate(ref){
 const map=loadActiveMissionMap(), id=Object.keys(map).find(id=>map[id]?.adminB2B?.reference===ref);if(!id)return alert("Dossier introuvable");
 const st=map[id],next=v("b2b_next"),note=v("b2b_note");if(!LABELS[next])return;
 if(next===st.adminB2B.status&&!note)return alert("Aucune modification à enregistrer.");
 if(next==="APPROVED"&&st.adminB2B.status!=="APPROVED"&&!confirm("Confirmez-vous avoir PERSONNELLEMENT accepté cette mission et ses conditions ?"))return;
 if(next==="TRANSFER"&&st.adminB2B.status!=="TRANSFER"&&!confirm("Confirmez-vous que les instructions de virement ont été communiquées au client ?"))return;
 if(next==="REFUSED"&&st.adminB2B.status!=="REFUSED"&&!confirm("Confirmez-vous le refus de cette commande ?"))return;
 if(next==="RECEIVED_BANK"&&!confirm("Confirmez-vous avoir PERSONNELLEMENT constaté le virement crédité sur le compte bancaire ?"))return;
 if(next==="DEFERRED"&&!confirm("Confirmez-vous avoir EXPRESSÉMENT accordé un paiement différé à cette entreprise ?"))return;
 const now=new Date().toISOString();st.adminB2B.status=next;st.adminB2B.updatedAt=now;st.adminB2B.events.push({at:now,action:LABELS[next]+(note?" — "+note:"")});
 // Ne jamais passer paymentStatus à PAID ni créer une facture.
 write(st);
 try{if(getSyncKey())await syncCentralMissions({silent:true});}catch(e){alert('Décision enregistrée sur cet appareil, mais synchronisation indisponible : '+String(e.message||e)+'. Réessayer avec « Actualiser les demandes ».');}
 adminOpen(ref);
}
window.cyrneaB2BRefresh=adminRefresh;window.cyrneaB2BStart=adminStart;window.cyrneaB2BCreate=adminCreate;window.cyrneaB2BOpen=adminOpen;window.cyrneaB2BUpdate=adminUpdate;
})();