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
function adminStart(){
 const m=loadActiveMissionMap();
 const entries=Object.entries(m).filter(([id,s])=>s?.adminB2B).sort((a,b)=>String(b[1].adminB2B.updatedAt).localeCompare(String(a[1].adminB2B.updatedAt)));
 setStage("ACCUEIL");
 draw('<div class="card"><h1>COMMANDES PROFESSIONNELLES</h1><p class="neutral">Demandes importées depuis Tally par Cloudflare après synchronisation, ou ajoutées manuellement en secours. Aucun paiement Stripe/PayPal n’est attesté ici. Aucun RIB stocké.</p>'+
 '<button class="btn" onclick="cyrneaB2BRefresh()">Actualiser les demandes depuis Cloudflare</button>'+ '<div class="choices">'+entries.map(([id,s])=>'<button class="choice" onclick="cyrneaB2BOpen('+JSON.stringify(id).replace(/"/g,"&quot;")+')"><span class="missionName">'+esc(s.adminB2B.reference)+' — '+esc(s.adminB2B.company)+'</span><span class="missionGoal">'+esc(s.adminB2B.mission)+' · '+esc(LABELS[s.adminB2B.status]||"À examiner")+'</span></button>').join('')+'</div>'+
 '<div class="guideTitle">AJOUTER UNE DEMANDE APRÈS VÉRIFICATION DU MAIL TALLY</div>'+
 '<label>Référence Tally D-… <input id="b2b_ref" autocomplete="off"></label>'+
 '<label>Société <input id="b2b_company"></label>'+
 '<label>Mission <input id="b2b_mission"></label>'+
 '<label>Montant HT en euros <input id="b2b_ht" type="number" step="0.01" min="0"></label>'+
 '<label>Courriel <input id="b2b_email" type="email"></label>'+
 '<label>Créneau demandé <input id="b2b_schedule" placeholder="AAAA-MM-JJ HH:MM"></label>'+
 '<button class="btn" onclick="cyrneaB2BCreate()">Enregistrer dans le suivi — sans confirmer</button> '+
 '<button class="btn ghost" onclick="home()">Retour</button></div>');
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
 const st=loadActiveMissionMap()[id]||Object.values(loadActiveMissionMap()).find(x=>x?.adminB2B?.reference===id);if(!st?.adminB2B)return alert("Dossier administratif introuvable.");
 const a=st.adminB2B;setStage("ACCUEIL");
 draw('<div class="card"><h1>COMMANDE PROFESSIONNELLE</h1><p><b>'+esc(a.reference)+'</b></p><p>'+esc(a.company)+' · '+esc(a.mission)+'</p><p>'+esc(a.ht.toFixed(2))+' € HT · '+esc(a.ttc.toFixed(2))+' € TTC (TVA 20 %)</p><p>'+esc(a.email)+' · '+esc(a.schedule)+'</p><p><b>État : '+esc(LABELS[a.status]||a.status)+'</b></p>'+
 '<p class="neutral">L’accord et le virement sont saisis manuellement. Aucun statut « payé » de la passerelle n’est modifié.</p>'+
 '<label>Décision administrative<select id="b2b_next">'+Object.entries(LABELS).map(([k,t])=>'<option value="'+k+'" '+(a.status===k?'selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label>'+
 '<label>Note / justificatif consulté (sans coordonnées bancaires)<textarea id="b2b_note" rows="3"></textarea></label>'+
 '<button class="btn" onclick="cyrneaB2BUpdate('+JSON.stringify(a.reference).replace(/"/g,"&quot;")+')">Enregistrer la décision</button> '+
 '<button class="btn ghost" onclick="cyrneaB2BStart()">Retour aux commandes</button>'+
 '<div class="guideTitle">HISTORIQUE</div>'+a.events.map(x=>'<p class="note">'+esc(x.at)+' — '+esc(x.action)+'</p>').join('')+'</div>');
}
async function adminUpdate(ref){
 const map=loadActiveMissionMap(), id=Object.keys(map).find(id=>map[id]?.adminB2B?.reference===ref);if(!id)return alert("Dossier introuvable");
 const st=map[id],next=v("b2b_next"),note=v("b2b_note");if(!LABELS[next])return;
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