const csrf = () => document.cookie.split(';').map(c=>c.trim()).find(c=>c.startsWith('csrf='))?.split('=')[1];
function esc(s){const d=document.createElement('div');d.textContent=s==null?'':s;return d.innerHTML;}
async function load(){
  try{
    const r=await fetch('/registrar/api/queue',{credentials:'same-origin'});
    const {queue}=await r.json();
    const q=document.getElementById('queue');
    if(!queue.length){ q.innerHTML='<div class="empty"><i class="fas fa-check-circle" style="font-size:34px;display:block;margin-bottom:10px;color:#262B34"></i>No registrations awaiting approval.</div>'; return; }
    q.innerHTML=queue.map(x=>`<div class="card">
      <div class="info"><div class="nm">${esc(x.child)||'—'} ${x.dedupFlag?'<span class="flag">POSSIBLE DUPLICATE</span>':''}</div>
      <div class="meta">${esc(x.dob)||'—'} · ${esc(x.place)||'—'}, ${esc(x.province)||''} · Mother: ${esc(x.mother)||'—'} · ${x.birthType==='live'?'Live':'Still'} · ${x.multiplicity==='multiple'?'Twins':'Single'}</div></div>
      <div class="btns"><button class="ok" data-id="${x.id}" data-do="approve">Approve</button><button class="no" data-id="${x.id}" data-do="reject">Return</button></div>
    </div>`).join('');
  }catch(e){ document.getElementById('queue').innerHTML='<div class="empty">Could not load queue.</div>'; }
}
async function decide(id,action){
  await fetch('/registrar/api/'+id+'/'+action,{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json','x-csrf-token':decodeURIComponent(csrf()||'')},body:'{}'});
  load();
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-do]');if(b)decide(b.getAttribute('data-id'),b.getAttribute('data-do'));});
load(); setInterval(load,2500);
