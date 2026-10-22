/* SevisBirth — health worker app (public/assets/app.js)
   Bilingual (English / Tok Pisin) birth-registration workflow.
   Tok Pisin strings grounded in real sources (Tok Pisin UDHR, Tok Pisin
   dictionary, PNG storybooks, real health-worker usage) — e.g. "mama i karim
   pikinini" (gave birth), "i kamap" (was born), "Mi orait" (I agree),
   "nem bilong mama bipo em i marit" (mother's maiden name), "rejista pinis".
   Offline-first; CSP-safe delegated dispatcher at the bottom. */

const $ = (id) => document.getElementById(id);
const esc = (s) => { const d = document.createElement('div'); d.textContent = s == null ? '' : s; return d.innerHTML; };
const cookie = (n) => document.cookie.split(';').map(c=>c.trim()).find(c=>c.startsWith(n+'='))?.split('=')[1];
const uuid = () => { try { return crypto.randomUUID(); } catch { return 'id-'+Date.now().toString(36)+Math.random().toString(36).slice(2,9); } };

const PROVINCES = ['Central','Gulf','Milne Bay','Oro','Western','Southern Highlands','Hela','Enga','Sandaun','Western Highlands','Jiwaka','Simbu','Eastern Highlands','Morobe','Madang','East Sepik','Bougainville','New Ireland','Manus','East New Britain','West New Britain','NCD'];
// value = canonical English the backend validates; en/tp = display labels
const ATTENDANTS = [
  {v:'Doctor',en:'Doctor',tp:'Dokta'},
  {v:'Nurse or Midwife',en:'Nurse or Midwife',tp:'Nes o Midwaif'},
  {v:'Community Health Worker',en:'Community Health Worker',tp:'Helt Wokman'},
  {v:'Traditional Birth Attendant',en:'Traditional Birth Attendant',tp:'Ples Midwaif'},
  {v:'Village Birth',en:'Village Birth',tp:'Karim long ples'},
  {v:'Unattended',en:'Unattended',tp:'I nogat helpim'},
];
const WITNESS_ROLES = [
  {v:'Ward Recorder',en:'Ward Recorder',tp:'Ward Rekoda'},
  {v:'Ward Councilor',en:'Ward Councilor',tp:'Kaunsil'},
  {v:'Pastor or Religious Leader',en:'Pastor or Religious Leader',tp:'Pasto o Lotu Lida'},
  {v:'NID Card Holder',en:'NID Card Holder',tp:'Man i gat NID Kad'},
  {v:'Health Worker',en:'Health Worker',tp:'Helt Wokman'},
  {v:'Family Member',en:'Family Member',tp:'Wanlain / Famili'},
];

/* ---------- bilingual strings ---------- */
const STR = {
  en:{
    role:'Community Health Worker', hcw:'Health Care Worker', hcwSub:'Verified interface', vBadge:'SevisPass verified',
    online:'Online', offline:'Offline',
    today:'Births registered today', registered:'Registered', pending:'Pending', total:'Total',
    newReg:'New Registration', recent:'Recent', sync:'Sync',
    empty1:'No registrations yet.', empty2:'Tap “New Registration” to begin.',
    st_submitted:'Submitted', st_registered:'Registered', st_needs:'Needs attention', st_queued:'Saved offline',
    cont:'Continue', goback:'Go back', retry:'Retry',
    s_type:'Type of birth', s_consent:'Parent consent', s_verify:'Verify parent', s_child:'Baby details',
    s_birth:'Birth details', s_parents:'Parents', s_witness:'Witness', s_review:'Review & submit',
    of:'Step {0} of 8',
    sub_consent:'the parent reads and taps', sub_verify:'SevisPass', sub_child:'from the clinic book',
    regType:'Registration type', liveBirth:'Live Birth', liveSub:'Baby born alive',
    stillBirth:'Still Birth', stillSub:'Needs a village declaration',
    oneTwins:'One baby or twins?', oneBaby:'One baby', oneSub:'Single birth', twins:'Twins / more', twinsSub:'Multiple birth',
    consentHead:'Consent to register',
    consentBody:'By agreeing, you allow this health worker to verify your identity with SevisPass and register your baby’s birth with the PNG Civil & Identity Registry (PNGCIR).',
    consentTp:'Sapos yu orait, yu larim dispela helt wokman long yusim SevisPass long makim yu, na long rejistaim karim bilong pikinini bilong yu wantaim gavman rejistri bilong PNG (PNGCIR).',
    agree:'I agree — the parent taps this themselves',
    verifyAsk:'Ask the parent to open SevisWallet and scan', verifyPrep:'Preparing secure QR…',
    verifyWait:'Waiting for scan…', verifySim:'Simulate parent scan (demo)', verifyDone:'SevisPass verified',
    verifyFail:'Could not reach SevisPass', verifyRetry:'Check the connection and try again.', verifyTimeout:'No scan yet — the QR may have expired.',
    offlineNote:'Verifying identity needs a moment of signal. Everything else works offline.',
    cueTitle:'Open the child’s clinic book', cueBody:'Check these match the clinic book the mother is carrying.',
    first:'First name', middle:'Middle name', last:'Last name', optional:'(optional)',
    sex:'Sex', female:'Female', male:'Male', dob:'Date of birth', select:'Select', clinicSeen:'Clinic book sighted',
    place:'Place of birth', placeHint:'Health post, hospital, or village', village:'Village or town',
    province:'Province', district:'District', attendant:'Who helped with the birth?',
    gpsGet:'Capture location (GPS)', gpsDone:'Location captured ✓',
    mother:'Mother’s name', maiden:'Mother’s name before marriage', maidenHint:'(maiden name, if any)',
    father:'Father’s name', fatherHint:'(optional — leave blank if unknown)',
    witnessIntro:'A witness confirms the birth. They can verify with SevisPass, or you can record their name and role.',
    witnessRole:'Witness role', witnessName:'Witness name', witnessNameHint:'Full name',
    witnessVerify:'Verify witness with SevisPass', witnessOk:'SevisPass verified witness',
    r_reg:'Registration', r_type:'Type', r_child:'Child', r_sexdob:'Sex / DOB', r_place:'Place',
    r_att:'Attendant', r_mother:'Mother', r_father:'Father', r_verified:'Parent verified', r_witness:'Witness', r_consent:'Consent',
    notRec:'Not recorded', notVer:'Not verified', consentGiven:'Given by parent',
    submit:'Submit to PNGCIR',
    doneTitle_r:'Registration complete', doneTitle_s:'Registration submitted',
    doneSub_r:'The birth is officially registered.', doneSub_s:'Sent to PNGCIR — you will see “Registered” once approved.',
    certTitle:'Certificate of Birth', gov:'Papua New Guinea Civil & Identity Registry',
    c_name:'Name', c_dob:'Date of birth', c_place:'Place', c_mother:'Mother', c_ref:'Reference', c_status:'Status',
    pending2:'Pending', done:'Done', smsLabel:'SMS to parent (Tok Pisin)',
    t_getting:'Getting location…', t_gps:'Location captured', t_nogps:'Could not get location', t_noGpsDev:'No GPS on this device',
    t_pverified:'Parent verified', t_papproved:'Parent approved in SevisWallet (demo)', t_wask:'Ask the witness to scan with SevisWallet',
    t_wverified:'Witness verified', t_saved:'Saved offline — will sync', t_savedoff:'Saved offline — will sync when online',
    t_synced:'Synced', t_noconn:'No connection',
    v_child:'Please fill first name, last name, sex and date of birth', v_birth:'Please complete the birth details',
    v_mother:'Mother’s name is required', v_witness:'Please add a witness name and role',
  },
  tp:{
    role:'Wokman bilong Helt', hcw:'Wokman bilong Helt', hcwSub:'Interfes i makim pinis', vBadge:'SevisPass i makim',
    online:'Net i stap', offline:'Nogat net',
    today:'Ol pikinini i rejista tude', registered:'Rejista pinis', pending:'I wet yet', total:'Olgeta',
    newReg:'Nupela Rejistresen', recent:'Ol las wan', sync:'Apdet',
    empty1:'I nogat rejistresen yet.', empty2:'Paitim “Nupela Rejistresen” long stat.',
    st_submitted:'Salim i go', st_registered:'Rejista pinis', st_needs:'Mas stretim', st_queued:'Stap long fon',
    cont:'Go het', goback:'Go bek', retry:'Traim gen',
    s_type:'Kain karim', s_consent:'Papamama i orait', s_verify:'Makim papamama', s_child:'Ol samting bilong bebi',
    s_birth:'Ol samting bilong karim', s_parents:'Papamama', s_witness:'Witnes', s_review:'Lukim gen na salim',
    of:'Namba {0} long 8',
    sub_consent:'papamama i ritim na paitim', sub_verify:'SevisPass', sub_child:'long buk bilong klinik',
    regType:'Kain rejistresen', liveBirth:'Laip Karim', liveSub:'Pikinini i kamap laip',
    stillBirth:'Idai Karim', stillSub:'I nidim toksave bilong ples',
    oneTwins:'Wanpela bebi o tupela?', oneBaby:'Wanpela bebi', oneSub:'Wanpela pikinini', twins:'Tupela o moa', twinsSub:'Tupela o planti pikinini',
    consentHead:'Orait long rejistaim',
    consentBody:'Sapos yu orait, yu larim dispela helt wokman long yusim SevisPass long makim yu, na long rejistaim karim bilong pikinini bilong yu wantaim gavman rejistri bilong PNG (PNGCIR).',
    consentTp:'By agreeing, you let this health worker use SevisPass to verify you and register your child’s birth with PNGCIR.',
    agree:'Mi orait — papamama i paitim dispela em yet',
    verifyAsk:'Askim papamama long opim SevisWallet na skenim', verifyPrep:'Redim QR…',
    verifyWait:'Wetim sken…', verifySim:'Traim sken bilong papamama (demo)', verifyDone:'SevisPass i makim pinis',
    verifyFail:'I no inap painim SevisPass', verifyRetry:'Lukim net na traim gen.', verifyTimeout:'I no gat sken yet — QR i ken pinis.',
    offlineNote:'Long makim ID, yu nidim liklik net. Ol arapela samting i wok nating net.',
    cueTitle:'Opim buk bilong klinik', cueBody:'Lukim ol dispela i wankain olsem buk bilong klinik mama i holim.',
    first:'Namba wan nem', middle:'Namel nem', last:'Nem bilong famili', optional:'(sapos i gat)',
    sex:'Man o meri', female:'Meri', male:'Man', dob:'De em i kamap', select:'Makim', clinicSeen:'Mi lukim buk bilong klinik',
    place:'We em i bin kamap', placeHint:'Helt pos, haus sik, o ples', village:'Ples o taun',
    province:'Provins', district:'Distrik', attendant:'Husat i bin helpim?',
    gpsGet:'Kisim ples (GPS)', gpsDone:'Kisim ples pinis ✓',
    mother:'Nem bilong mama', maiden:'Nem bilong mama bipo em i marit', maidenHint:'(sapos i gat)',
    father:'Nem bilong papa', fatherHint:'(sapos yu save — larim i stap emti sapos nogat)',
    witnessIntro:'Wanpela witnes i makim olsem karim i tru. Em i ken yusim SevisPass, o yu ken raitim nem na wok bilong em.',
    witnessRole:'Wok bilong witnes', witnessName:'Nem bilong witnes', witnessNameHint:'Fulnem',
    witnessVerify:'Makim witnes wantaim SevisPass', witnessOk:'SevisPass i makim witnes pinis',
    r_reg:'Rejistresen', r_type:'Kain', r_child:'Pikinini', r_sexdob:'Man/Meri · De', r_place:'Ples',
    r_att:'Husat i helpim', r_mother:'Mama', r_father:'Papa', r_verified:'Papamama i makim', r_witness:'Witnes', r_consent:'Orait',
    notRec:'I no raitim', notVer:'I no makim', consentGiven:'Papamama i orait',
    submit:'Salim i go long PNGCIR',
    doneTitle_r:'Rejistresen i pinis', doneTitle_s:'Salim i go pinis',
    doneSub_r:'Karim bilong pikinini i rejista pinis.', doneSub_s:'Salim i go long PNGCIR — bai yu lukim “Rejista pinis” taim ol i orait long en.',
    certTitle:'Sertifiket bilong Karim', gov:'Gavman Rejistri bilong PNG (PNGCIR)',
    c_name:'Nem', c_dob:'De em i kamap', c_place:'Ples', c_mother:'Mama', c_ref:'Namba', c_status:'Status',
    pending2:'I wet yet', done:'Pinis', smsLabel:'SMS i go long papamama (Tok Pisin)',
    t_getting:'Kisim ples i stap…', t_gps:'Kisim ples pinis', t_nogps:'I no inap kisim ples', t_noGpsDev:'I nogat GPS long dispela fon',
    t_pverified:'Papamama i makim pinis', t_papproved:'Papamama i orait long SevisWallet (demo)', t_wask:'Askim witnes long skenim wantaim SevisWallet',
    t_wverified:'Witnes i makim pinis', t_saved:'Stap long fon — bai apdet', t_savedoff:'Stap long fon — bai apdet taim net i kam',
    t_synced:'Apdet pinis', t_noconn:'Nogat net',
    v_child:'Plis putim namba wan nem, nem bilong famili, man/meri na de em i kamap', v_birth:'Plis pinisim ol samting bilong karim',
    v_mother:'Nem bilong mama i mas i stap', v_witness:'Plis putim nem na wok bilong witnes',
  },
};
let lang = 'en';
function t(key,...args){ let s=(STR[lang] && STR[lang][key]!=null)?STR[lang][key]:(STR.en[key]||key); args.forEach((a,i)=>{ s=s.replace('{'+i+'}',a); }); return s; }
function attLabel(v){ const a=ATTENDANTS.find(x=>x.v===v); return a?a[lang]:v; }
function roleLabel(v){ const r=WITNESS_ROLES.find(x=>x.v===v); return r?r[lang]:v; }

let S = { chw:{name:'Health Care Worker',facility:'',provDist:''}, online:navigator.onLine, records:[], runtime:{demoMode:true} };
let F = null, step = 0, verifyPoll = null;

/* ---------- API ---------- */
async function api(path, { method='GET', body, idempotencyKey } = {}) {
  const headers = { accept:'application/json' };
  if (body !== undefined) headers['content-type']='application/json';
  const tk = cookie('csrf'); if (tk && method!=='GET') headers['x-csrf-token']=decodeURIComponent(tk);
  if (idempotencyKey) headers['idempotency-key']=idempotencyKey;
  const res = await fetch(path,{method,headers,credentials:'same-origin',body:body!==undefined?JSON.stringify(body):undefined});
  let data=null; try{ data=await res.json(); }catch{}
  if(!res.ok){ const e=new Error(data?.error||'request_failed'); e.status=res.status; e.data=data; throw e; }
  return data;
}
function loadLocal(){ try{ const d=JSON.parse(localStorage.getItem('sb.records')||'[]'); S.records=Array.isArray(d)?d:[]; }catch{ S.records=[]; } }
function saveLocal(){ try{ localStorage.setItem('sb.records',JSON.stringify(S.records)); }catch{} }

/* ---------- boot ---------- */
async function init(){
  loadLocal();
  try{ lang = localStorage.getItem('sb.lang')==='tp'?'tp':'en'; }catch{}
  syncLangButtons();
  try { const rt=await api('/api/runtime'); S.runtime=rt; } catch {}
  try { const me=await api('/auth/me'); if(me?.chw){ S.chw=me.chw; } } catch {}
  paintChw();
  connUI(); window.addEventListener('online',()=>{S.online=true;connUI();flush();refreshStatuses();});
  window.addEventListener('offline',()=>{S.online=false;connUI();});
  renderDash();
  if('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(()=>{});
  if(S.online){ flush(); refreshStatuses(); }
  setInterval(()=>{ if(S.online) refreshStatuses(); }, 5000);
}
function setLang(el){ lang = el.getAttribute('data-lang'); try{ localStorage.setItem('sb.lang',lang); }catch{} syncLangButtons(); paintChw(); rerender(); }
function syncLangButtons(){ document.querySelectorAll('#lang button').forEach(b=>b.classList.toggle('on', b.getAttribute('data-lang')===lang)); }
function rerender(){ if(F){ renderStep(); } else if($('certScreen').classList.contains('active')){ /* keep */ } else { renderDash(); } }
function paintChw(){
  $('chwName').textContent=S.chw?.name || t('hcw');
  const role=S.chw?.role||'', fac=S.chw?.facility||'';
  $('chwRole').textContent=(role&&fac)?`${role} · ${fac}`:(role||fac||t('hcwSub'));
}
async function logout(){
  try{ await api('/auth/logout',{method:'POST'}); }catch{}
  window.location.href='/auth/login';
}
function connUI(){ $('connDot').className='dot'+(S.online?'':' off'); $('connTxt').textContent=S.online?t('online'):t('offline'); }

/* ---------- dashboard ---------- */
function show(id){ document.querySelectorAll('.screen').forEach(s=>s.classList.remove('active')); $(id).classList.add('active'); $('content').scrollTop=0; }
function renderDash(){
  const today=new Date().toDateString();
  const todayN=S.records.filter(r=>new Date(r.createdAt).toDateString()===today).length;
  const reg=S.records.filter(r=>r.status==='registered').length;
  const pend=S.records.filter(r=>r.status==='submitted'||r.status==='queued').length;
  const recs=S.records.slice().reverse().slice(0,8);
  $('dash').innerHTML=`
    <div class="hero">
      <div class="big">${todayN}</div><div class="lbl">${t('today')}</div>
      <div class="row">
        <div class="pill"><b>${reg}</b><span>${t('registered')}</span></div>
        <div class="pill"><b>${pend}</b><span>${t('pending')}</span></div>
        <div class="pill"><b>${S.records.length}</b><span>${t('total')}</span></div>
      </div>
    </div>
    <button class="btn-new" data-act="startWizard"><i class="fas fa-plus"></i> ${t('newReg')}</button>
    <div class="sec-title">${t('recent')}
      <button class="sync-btn" data-act="doSync"><i class="fas fa-rotate"></i> ${t('sync')}${pend?' ('+pend+')':''}</button>
    </div>
    ${recs.length?recs.map(recRow).join(''):`<div class="empty"><i class="fas fa-inbox"></i>${t('empty1')}<br>${t('empty2')}</div>`}
  `;
  show('dash');
}
function recRow(r){
  const st=r.status||'queued';
  const label={submitted:t('st_submitted'),registered:t('st_registered'),needs_attention:t('st_needs'),queued:t('st_queued')}[st]||st;
  return `<div class="rec">
    <div class="ic"><i class="fas fa-baby"></i></div>
    <div><div class="nm">${esc(r.childName||'—')}</div><div class="meta">${esc(r.dob||'—')} · ${esc(r.place||'—')}</div></div>
    <div class="st"><span class="chip ${st}">${label}</span></div>
  </div>`;
}

/* ---------- wizard ---------- */
const STEPS = ['type','consent','verify','child','birth','parents','witness','review'];
function startWizard(){
  F={ birthType:'live', multiplicity:'single', consent:{agreed:false}, verification:{method:'unverified'},
      child:{firstName:'',middleName:'',lastName:'',sex:'',dob:'',birthOrder:'',clinicBookSighted:false},
      birth:{place:'',villageOrTown:'',province:S.chw.provDist?.split('/')[0]?.trim()||'',district:'',attendant:'',gps:null},
      mother:{name:'',maidenName:''}, father:{name:''}, witnesses:[] };
  step=0; renderStep();
}
function back(){
  clearInterval(verifyPoll);
  if(F){ F._verifyError=null; F._witnessVerifying=false; F._witnessStarted=false; F._witnessError=null; }
  if(step===0){ F=null; renderDash(); } else { step--; renderStep(); }
}
function next(){ if(step<STEPS.length-1){ step++; renderStep(); } }
function renderStep(){
  const pct=Math.round(((step+1)/STEPS.length)*100);
  const titles={type:'s_type',consent:'s_consent',verify:'s_verify',child:'s_child',birth:'s_birth',parents:'s_parents',witness:'s_witness',review:'s_review'};
  const subs={consent:'sub_consent',verify:'sub_verify',child:'sub_child'};
  const k=STEPS[step];
  const subtxt = t('of',step+1) + (subs[k]?' · '+t(subs[k]):'');
  const head=`<div class="step-head"><button class="back" data-act="back"><i class="fas fa-arrow-left"></i></button><h2>${t(titles[k])}</h2></div><div class="step-sub">${subtxt}</div><div class="progress"><i style="width:${pct}%"></i></div>`;
  const body={type:renderType,consent:renderConsent,verify:renderVerify,child:renderChild,birth:renderBirth,parents:renderParents,witness:renderWitness,review:renderReview}[k]();
  $('wizard').innerHTML=head+body; show('wizard');
  if(k==='verify' && F.verification.method!=='sevispass' && !F._verifyError) beginVerify();
  if(k==='witness' && F._witnessVerifying && !F._witnessStarted && !F._witnessError) beginWitnessVerify();
}
function renderType(){
  const o=(v,cur,ic,label,sub,key)=>`<div class="opt ${cur===v?'sel':''}" data-act="pick" data-k="${key}" data-v="${v}"><span class="ic"><i class="fas fa-${ic}"></i></span>${label}<small>${sub}</small></div>`;
  return `
   <div class="field"><label>${t('regType')}</label>
    <div class="choice two">
      ${o('live',F.birthType,'baby',t('liveBirth'),t('liveSub'),'birthType')}
      ${o('still',F.birthType,'dove',t('stillBirth'),t('stillSub'),'birthType')}
    </div></div>
   <div class="field"><label>${t('oneTwins')}</label>
    <div class="choice two">
      ${o('single',F.multiplicity,'child',t('oneBaby'),t('oneSub'),'multiplicity')}
      ${o('multiple',F.multiplicity,'children',t('twins'),t('twinsSub'),'multiplicity')}
    </div></div>
   <button class="btn-primary" data-act="next">${t('cont')}</button>`;
}
function renderConsent(){
  return `
   <div class="consent-box">
     <h3><i class="fas fa-file-shield"></i> ${t('consentHead')}</h3>
     <p>${t('consentBody')}</p>
     <div class="tpx">${t('consentTp')}</div>
   </div>
   <div class="tick ${F.consent.agreed?'on':''}" data-act="toggleConsent">
     <div class="box">${F.consent.agreed?'<i class="fas fa-check"></i>':''}</div>
     <div class="txt">${t('agree')}</div>
   </div>
   <button class="btn-primary" data-act="next" ${F.consent.agreed?'':'disabled'}>${t('cont')}</button>`;
}
function renderVerify(){
  if(F.verification.method==='sevispass'){
    return `<div class="verified-card"><div class="ic"><i class="fas fa-check"></i></div>
      <div><div class="nm">${esc(F.verification.name||'Verified')}</div><div class="sub">${t('verifyDone')} · ${esc(F.verification.sub||'')}</div></div></div>
      <button class="btn-primary" data-act="next">${t('cont')}</button>`;
  }
  const off = !S.online ? `<div class="offline-note"><i class="fas fa-wifi"></i> ${t('offlineNote')}</div>`:'';
  const demoBtn = S.runtime.usingMockSso ? `<button class="btn-ghost" data-act="simulateScan"><i class="fas fa-qrcode"></i> ${t('verifySim')}</button>` : '';
  // Error/timeout state: show a clear message + Retry, and always a Go back.
  if(F._verifyError){
    const msg = F._verifyError==='timeout' ? t('verifyTimeout') : t('verifyFail');
    return `${off}
    <div class="qr-wrap">
      <div class="qr-box"><div style="color:var(--err);font-size:34px"><i class="fas fa-triangle-exclamation"></i></div></div>
      <div class="qr-status">${msg}</div>
      <div class="qr-hint">${t('verifyRetry')}</div>
    </div>
    <button class="btn-primary" data-act="retryVerify"><i class="fas fa-rotate"></i> ${t('retry')}</button>
    ${demoBtn}
    <button class="btn-ghost" data-act="back">${t('goback')}</button>`;
  }
  return `${off}
    <div class="qr-wrap">
      <div class="qr-box" id="qrBox"><div class="spinner"></div></div>
      <div class="qr-status" id="qrStatus">${t('verifyPrep')}</div>
      <div class="qr-hint" id="qrHint">${t('verifyAsk')}</div>
    </div>
    ${demoBtn}
    <button class="btn-ghost" data-act="back">${t('goback')}</button>`;
}
function renderChild(){
  const c=F.child;
  return `
   <div class="cue"><i class="fas fa-book-medical"></i><div><b>${t('cueTitle')}</b><p>${t('cueBody')}</p></div></div>
   <div class="field"><label>${t('first')}</label><input value="${esc(c.firstName)}" data-in="child.firstName" placeholder="e.g. Anna"></div>
   <div class="field"><label>${t('middle')} <span class="hint">${t('optional')}</span></label><input value="${esc(c.middleName)}" data-in="child.middleName"></div>
   <div class="field"><label>${t('last')}</label><input value="${esc(c.lastName)}" data-in="child.lastName"></div>
   <div class="row2">
     <div class="field"><label>${t('sex')}</label><select data-in="child.sex"><option value="">${t('select')}</option><option value="Female" ${c.sex==='Female'?'selected':''}>${t('female')}</option><option value="Male" ${c.sex==='Male'?'selected':''}>${t('male')}</option></select></div>
     <div class="field"><label>${t('dob')}</label><input type="date" value="${esc(c.dob)}" data-in="child.dob"></div>
   </div>
   <div class="tick ${c.clinicBookSighted?'on':''}" data-act="toggleClinic"><div class="box">${c.clinicBookSighted?'<i class="fas fa-check"></i>':''}</div><div class="txt">${t('clinicSeen')}</div></div>
   <button class="btn-primary" data-act="validateChild">${t('cont')}</button>`;
}
function renderBirth(){
  const b=F.birth;
  return `
   <div class="field"><label>${t('place')}</label><input value="${esc(b.place)}" data-in="birth.place" placeholder="${t('placeHint')}"></div>
   <div class="field"><label>${t('village')}</label><input value="${esc(b.villageOrTown)}" data-in="birth.villageOrTown"></div>
   <div class="row2">
     <div class="field"><label>${t('province')}</label><select data-in="birth.province"><option value="">${t('select')}</option>${PROVINCES.map(p=>`<option ${b.province===p?'selected':''}>${p}</option>`).join('')}</select></div>
     <div class="field"><label>${t('district')}</label><input value="${esc(b.district)}" data-in="birth.district"></div>
   </div>
   <div class="field"><label>${t('attendant')}</label>
     <select data-in="birth.attendant"><option value="">${t('select')}</option>${ATTENDANTS.map(a=>`<option value="${a.v}" ${b.attendant===a.v?'selected':''}>${a[lang]}</option>`).join('')}</select></div>
   <button class="btn-ghost" data-act="captureGps"><i class="fas fa-location-dot"></i> ${b.gps?t('gpsDone'):t('gpsGet')}</button>
   <button class="btn-primary" data-act="validateBirth">${t('cont')}</button>`;
}
function renderParents(){
  const m=F.mother,fa=F.father;
  const verified = F.verification.method==='sevispass' && m.name && m.name===F.verification.name;
  const badge = verified ? ` <span class="hint" style="color:var(--ok);font-weight:800"><i class="fas fa-shield-halved"></i> ${t('vBadge')}</span>` : '';
  return `
   <div class="field"><label>${t('mother')}${badge}</label><input value="${esc(m.name)}" data-in="mother.name"></div>
   <div class="field"><label>${t('maiden')} <span class="hint">${t('maidenHint')}</span></label><input value="${esc(m.maidenName)}" data-in="mother.maidenName"></div>
   <div class="field"><label>${t('father')} <span class="hint">${t('fatherHint')}</span></label><input value="${esc(fa.name)}" data-in="father.name"></div>
   <button class="btn-primary" data-act="validateParents">${t('cont')}</button>`;
}
function renderWitness(){
  const w=F.witnesses[0]||{name:'',role:'',uid:null,verified:false};
  // Active scan panel — shows the witness their own SevisPass QR.
  if(F._witnessVerifying){
    const off = !S.online ? `<div class="offline-note"><i class="fas fa-wifi"></i> ${t('offlineNote')}</div>`:'';
    if(F._witnessError){
      const msg = F._witnessError==='timeout'?t('verifyTimeout'):t('verifyFail');
      return `${off}
      <div class="qr-wrap">
        <div class="qr-box"><div style="color:var(--err);font-size:34px"><i class="fas fa-triangle-exclamation"></i></div></div>
        <div class="qr-status">${msg}</div><div class="qr-hint">${t('verifyRetry')}</div>
      </div>
      <button class="btn-primary" data-act="verifyWitness"><i class="fas fa-rotate"></i> ${t('retry')}</button>
      <button class="btn-ghost" data-act="cancelWitness">${t('goback')}</button>`;
    }
    return `${off}
      <div class="qr-wrap">
        <div class="qr-box" id="qrBoxW"><div class="spinner"></div></div>
        <div class="qr-status" id="qrStatusW">${t('verifyPrep')}</div>
        <div class="qr-hint">${t('t_wask')}</div>
      </div>
      ${S.runtime.usingMockSso ? `<button class="btn-ghost" data-act="simulateWitness"><i class="fas fa-qrcode"></i> ${t('verifySim')}</button>` : ''}
      <button class="btn-ghost" data-act="cancelWitness">${t('goback')}</button>`;
  }
  return `
   <p style="color:var(--muted);font-size:14px;margin:0 0 15px;font-weight:600">${t('witnessIntro')}</p>
   ${w.verified?`<div class="verified-card"><div class="ic"><i class="fas fa-check"></i></div><div><div class="nm">${esc(w.name)}</div><div class="sub">${t('witnessOk')}</div></div></div>`:''}
   <div class="field"><label>${t('witnessRole')}</label><select data-in="witness.role"><option value="">${t('select')}</option>${WITNESS_ROLES.map(r=>`<option value="${r.v}" ${w.role===r.v?'selected':''}>${r[lang]}</option>`).join('')}</select></div>
   <div class="field"><label>${t('witnessName')}</label><input value="${esc(w.name)}" data-in="witness.name" placeholder="${t('witnessNameHint')}"></div>
   ${!w.verified?`<button class="btn-ghost" data-act="verifyWitness"><i class="fas fa-qrcode"></i> ${t('witnessVerify')}</button>`:''}
   <button class="btn-primary" data-act="validateWitness">${t('cont')}</button>`;
}
function renderReview(){
  const row=(k,v)=>`<div class="rrow"><span class="rk">${k}</span><span class="rv">${esc(v||'—')}</span></div>`;
  const name=[F.child.firstName,F.child.middleName,F.child.lastName].filter(Boolean).join(' ');
  const w=F.witnesses[0];
  return `
   <div class="review">
     ${row(t('r_reg'),F.birthType==='live'?t('liveBirth'):t('stillBirth'))}
     ${row(t('r_type'),F.multiplicity==='single'?t('oneBaby'):t('twins'))}
     ${row(t('r_child'),name)}
     ${row(t('r_sexdob'),(F.child.sex?t(F.child.sex==='Female'?'female':'male'):'—')+' · '+(F.child.dob||'—'))}
     ${row(t('r_place'),F.birth.place+', '+F.birth.province)}
     ${row(t('r_att'),attLabel(F.birth.attendant))}
     ${row(t('r_mother'),F.mother.name)}
     ${row(t('r_father'),F.father.name||t('notRec'))}
     ${row(t('r_verified'),F.verification.method==='sevispass'?('SevisPass · '+(F.verification.name||'')):t('notVer'))}
     ${row(t('r_witness'),w?(w.name+' ('+roleLabel(w.role)+')'):'—')}
     ${row(t('r_consent'),F.consent.agreed?t('consentGiven'):'—')}
   </div>
   <button class="btn-primary" data-act="submitReg"><i class="fas fa-paper-plane"></i> ${t('submit')}</button>
   <button class="btn-ghost" data-act="back">${t('goback')}</button>`;
}

/* ---------- step actions ---------- */
function pick(el){ F[el.getAttribute('data-k')]=el.getAttribute('data-v'); renderStep(); }
function toggleConsent(){ F.consent.agreed=!F.consent.agreed; if(F.consent.agreed)F.consent.at=new Date().toISOString(); renderStep(); }
function toggleClinic(){ F.child.clinicBookSighted=!F.child.clinicBookSighted; renderStep(); }
function setIn(el){
  const path=el.getAttribute('data-in'); const val=el.value;
  if(path.startsWith('witness.')){ const key=path.split('.')[1]; if(!F.witnesses[0])F.witnesses[0]={name:'',role:'',uid:null,verified:false}; F.witnesses[0][key]=val; return; }
  const [a,b]=path.split('.'); F[a][b]=val;
}
function validateChild(){ const c=F.child; if(!c.firstName.trim()||!c.lastName.trim()||!c.sex||!c.dob) return toast(t('v_child'),'warn'); next(); }
function validateBirth(){ const b=F.birth; if(!b.place.trim()||!b.villageOrTown.trim()||!b.province||!b.district.trim()||!b.attendant) return toast(t('v_birth'),'warn'); next(); }
function validateParents(){ if(!F.mother.name.trim()) return toast(t('v_mother'),'warn'); next(); }
function validateWitness(){ const w=F.witnesses[0]; if(!w||!w.name?.trim()||!w.role) return toast(t('v_witness'),'warn'); next(); }
function captureGps(){
  if(!navigator.geolocation) return toast(t('t_noGpsDev'),'warn');
  toast(t('t_getting'),'');
  navigator.geolocation.getCurrentPosition(p=>{ F.birth.gps={lat:+p.coords.latitude.toFixed(5),lng:+p.coords.longitude.toFixed(5)}; toast(t('t_gps'),'ok'); renderStep(); },
    ()=>toast(t('t_nogps'),'warn'),{enableHighAccuracy:true,timeout:8000});
}

/* ---------- SevisPass verification ---------- */
async function beginVerify(){
  clearInterval(verifyPoll);
  F._verifyError = null;
  try{
    const start=await api('/api/verify/start',{method:'POST',body:{purpose:'parent'}});
    F._verifyId=start.sessionId;
    if($('qrBox')) $('qrBox').innerHTML=start.qrSvg||'';
    if($('qrStatus')) $('qrStatus').textContent=t('verifyWait');
    pollVerify(start.sessionId,'parent');
  }catch(e){
    F._verifyError = 'fail';
    if(STEPS[step]==='verify') renderStep(); // show the Retry / Go back UI
  }
}
function retryVerify(){ F._verifyError=null; renderStep(); }
function pollVerify(id,purpose){
  // QR stays live for MAX_POLLS × 1.2s before showing the "expired" retry state.
  // 150 × 1.2s = 3 minutes — comfortable for a live demo or a slow scan.
  const MAX_POLLS = 150;
  let n=0;
  verifyPoll=setInterval(async()=>{
    if(++n>MAX_POLLS){
      clearInterval(verifyPoll);
      if(purpose==='parent' && STEPS[step]==='verify' && F.verification.method!=='sevispass'){ F._verifyError='timeout'; renderStep(); }
      if(purpose==='witness' && STEPS[step]==='witness' && F._witnessVerifying){ F._witnessError='timeout'; renderStep(); }
      return;
    }
    try{
      const st=await api('/api/verify/'+id);
      if(st.status==='verified'){
        clearInterval(verifyPoll);
        if(purpose==='parent'){
          F.verification={method:'sevispass',sub:st.person.sub,name:st.person.name,tier:st.person.tier,ageOver18:st.person.ageOver18};
          // Carry the authenticated identity forward: pre-fill the parent name
          // (unless the worker already typed one) so the verified name flows
          // through the form, review, certificate and the submitted record.
          if(!F.mother.name || !F.mother.name.trim()){ F.mother.name = st.person.name || ''; }
          toast(t('t_pverified'),'ok'); renderStep();
        }
        else { F.witnesses[0]=Object.assign(F.witnesses[0]||{role:'NID Card Holder'},{name:st.person.name,uid:st.person.sub,verified:true}); F._witnessVerifying=false; F._witnessStarted=false; toast(t('t_wverified'),'ok'); renderStep(); }
      }
    }catch{}
  },1200);
}
// Demo-only: plays the "approve in SevisWallet" step ourselves against the
// bundled mock SSO (see S.runtime.usingMockSso), so the flow is completable
// in a single browser tab with no second device. Never available against a
// real SevisPass integration — the button only renders when usingMockSso.
async function simulateScan(){
  if(!S.runtime.usingMockSso || !F._verifyId) return;
  const name = (F.mother.name||'').trim() || 'Mary Songo';
  try{
    await fetch('/mock-sso/approve?session='+encodeURIComponent(F._verifyId)+'&name='+encodeURIComponent(name), {method:'POST', credentials:'same-origin'});
    toast(t('t_papproved'),'ok');
  }catch{ toast(t('verifyFail'),'warn'); }
}
// Witness verification — shows the witness their own SevisPass QR, then polls.
function verifyWitness(){ F._witnessVerifying=true; F._witnessError=null; F._witnessStarted=false; renderStep(); }
function cancelWitness(){ clearInterval(verifyPoll); F._witnessVerifying=false; F._witnessStarted=false; F._witnessError=null; renderStep(); }
async function beginWitnessVerify(){
  F._witnessStarted=true; clearInterval(verifyPoll); F._witnessError=null;
  try{
    const start=await api('/api/verify/start',{method:'POST',body:{purpose:'witness'}});
    F._witnessId=start.sessionId;
    if($('qrBoxW')) $('qrBoxW').innerHTML=start.qrSvg||'';
    if($('qrStatusW')) $('qrStatusW').textContent=t('verifyWait');
    pollVerify(start.sessionId,'witness');
  }catch{ F._witnessError='fail'; if(STEPS[step]==='witness') renderStep(); }
}
async function simulateWitness(){
  if(!S.runtime.usingMockSso || !F._witnessId) return;
  const name = (F.witnesses[0]?.name||'').trim() || 'Test Witness';
  try{
    await fetch('/mock-sso/approve?session='+encodeURIComponent(F._witnessId)+'&name='+encodeURIComponent(name), {method:'POST', credentials:'same-origin'});
    toast(t('t_papproved'),'ok');
  }catch{ toast(t('verifyFail'),'warn'); }
}

/* ---------- submit ---------- */
async function submitReg(){
  const payload={
    birthType:F.birthType, multiplicity:F.multiplicity,
    consent:{agreed:true,at:F.consent.at||new Date().toISOString(),version:'v1'},
    verification:F.verification,
    child:{...F.child, birthOrder:F.child.birthOrder||null},
    birth:F.birth, mother:F.mother, father:F.father, witnesses:F.witnesses,
  };
  const localId=uuid(), idem=uuid();
  const rec={ localId, idem, id:null, status:'queued',
    childName:[F.child.firstName,F.child.lastName].filter(Boolean).join(' '),
    dob:F.child.dob, place:F.birth.place, snapshot:{child:F.child,birth:F.birth,mother:F.mother}, payload, createdAt:new Date().toISOString() };
  S.records.push(rec); saveLocal();
  if(S.online){
    try{
      const out=await api('/api/registrations',{method:'POST',body:{registration:payload},idempotencyKey:idem});
      rec.id=out.record?.id||null; rec.status=out.status||'submitted'; saveLocal();
    }catch(e){
      if(e.status===422){ S.records=S.records.filter(r=>r.localId!==localId); saveLocal(); return toast('Server: '+(e.data?.details?.[0]?.message||'validation error'),'err'); }
      toast(t('t_saved'),'warn');
    }
  } else toast(t('t_savedoff'),'warn');
  renderCert(rec);
}
function renderCert(rec){
  const registered=rec.status==='registered';
  const name=[F.child.firstName,F.child.middleName,F.child.lastName].filter(Boolean).join(' ');
  // SMS is always Tok Pisin (it goes to a rural parent) — corrected wording.
  const sms=`Pikinini ${name} i bin kamap long ${F.birth.place}. Nem bilong em i rejista pinis wantaim PNGCIR. SevisBirth ID: ${rec.id||'i wet yet'}. Lukim sertifiket long SevisWallet.`;
  $('certScreen').innerHTML=`
    <div class="success-ic"><i class="fas fa-check"></i></div>
    <h2 style="text-align:center;margin:0 0 4px;letter-spacing:-.02em">${registered?t('doneTitle_r'):t('doneTitle_s')}</h2>
    <p style="text-align:center;color:var(--muted);margin:0 0 18px;font-weight:600">${registered?t('doneSub_r'):t('doneSub_s')}</p>
    <div class="cert">
      <div class="crest"><i class="fas fa-baby"></i></div>
      <h3>${t('certTitle')}</h3>
      <div class="gov">${t('gov')}</div>
      <div class="crow"><span class="k">${t('c_name')}</span><span class="v">${esc(name)}</span></div>
      <div class="crow"><span class="k">${t('c_dob')}</span><span class="v">${esc(F.child.dob||'—')}</span></div>
      <div class="crow"><span class="k">${t('c_place')}</span><span class="v">${esc(F.birth.place)}, ${esc(F.birth.province)}</span></div>
      <div class="crow"><span class="k">${t('c_mother')}</span><span class="v">${esc(F.mother.name)}</span></div>
      <div class="crow"><span class="k">${t('c_ref')}</span><span class="v">${esc(rec.id||t('pending2'))}</span></div>
      <div class="crow"><span class="k">${t('c_status')}</span><span class="v" style="color:${registered?'var(--ok)':'var(--warn)'}">${registered?t('st_registered'):t('st_submitted')}</span></div>
      ${certQr(rec.id||rec.localId)}
    </div>
    <div class="sms"><b><i class="fas fa-comment-sms"></i> ${t('smsLabel')}</b>${esc(sms)}</div>
    <button class="btn-primary" data-act="finishReg"><i class="fas fa-house"></i> ${t('done')}</button>`;
  renderDash(); show('certScreen');
}
function certQr(seed){
  let cells=''; const s=[...String(seed)].reduce((a,c)=>a+c.charCodeAt(0),7);
  for(let y=0;y<15;y++)for(let x=0;x<15;x++)if((x*13+y*7+s)%3===0)cells+=`<rect x="${x*8}" y="${y*8}" width="8" height="8"/>`;
  return `<svg class="cqr" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg"><rect width="120" height="120" fill="#fff"/><g fill="#171A21">${cells}</g></svg>`;
}
function finishReg(){ F=null; renderDash(); }

/* ---------- sync + status ---------- */
async function flush(){
  for(const rec of S.records.filter(r=>r.status==='queued')){
    try{ const out=await api('/api/registrations',{method:'POST',body:{registration:rec.payload},idempotencyKey:rec.idem}); rec.id=out.record?.id||rec.id; rec.status=out.status||'submitted'; }catch{}
  }
  saveLocal(); renderDash();
}
async function doSync(){ if(!S.online) return toast(t('t_noconn'),'warn'); await flush(); await refreshStatuses(); toast(t('t_synced'),'ok'); }
async function refreshStatuses(){
  let changed=false;
  for(const rec of S.records.filter(r=>r.id && r.status!=='registered' && !r._missing)){
    try{
      const out=await api('/api/registrations/'+rec.id);
      if(out.record && out.record.status!==rec.status){ rec.status=out.record.status; changed=true; }
    }catch(e){
      // Server reset / record gone: stop polling this ghost id (no more 404 spam).
      if(e && e.status===404){ rec._missing=true; changed=true; }
    }
  }
  if(changed){ saveLocal(); renderDash(); }
}

/* ---------- toast ---------- */
function toast(msg,type){ const el=document.createElement('div'); el.className='toast '+(type||''); el.innerHTML=`<span>${esc(msg)}</span>`; $('toasts').appendChild(el); setTimeout(()=>el.remove(),2800); }

/* ---------- CSP-safe dispatcher ---------- */
const H={ startWizard,back,next,pick,toggleConsent,toggleClinic,validateChild,validateBirth,validateParents,validateWitness,captureGps,simulateScan,retryVerify,verifyWitness,cancelWitness,simulateWitness,submitReg,finishReg,doSync,setLang,logout };
document.addEventListener('click',e=>{ const lb=e.target.closest('#lang button'); if(lb){ setLang(lb); return; } const el=e.target.closest('[data-act]'); if(!el) return; const fn=H[el.getAttribute('data-act')]; if(fn) fn(el); });
document.addEventListener('input',e=>{ const el=e.target.closest('[data-in]'); if(el) setIn(el); });
document.addEventListener('change',e=>{ const el=e.target.closest('[data-in]'); if(el) setIn(el); });
document.addEventListener('DOMContentLoaded',init);
