const v=document.getElementById("view");
let ME=null;
document.getElementById("out").onclick=async()=>{await api("/logout","POST");boot()};
const showErr=(m)=>{const er=document.getElementById("er");er.textContent=m;er.classList.remove("hidden")};
async function boot(){
  try{ME=await api("/me")}catch(e){return v.innerHTML=`<div class="center"><div class="card"><h3>Server unreachable</h3><p>Start the backend with <span class="mono">python3 server.py</span> and open http://127.0.0.1:8000/admin.html</p></div></div>`}
  document.getElementById("out").classList.toggle("hidden",!ME.user);
  if(ME.needsSetup)return setup();
  if(!ME.user)return login();
  if(!ME.user.isAdmin)return v.innerHTML=`<div class="center"><div class="card" style="max-width:420px"><h3>Not authorised</h3><p>Signed in as ${esc(ME.user.email)}. Only the administrator can open this panel.</p><a class="btn btn-dark" href="index.html">Back to site</a></div></div>`;
  panel();
}
function setup(){
  v.innerHTML=`<div class="center"><form class="card" id="f" style="width:100%;max-width:440px"><div class="eyebrow">First-time setup</div><h3 style="font-size:28px;margin-top:14px">Create the administrator</h3>
  <p>This email becomes the admin account for the panel.</p>
  <div class="field"><label>Administrator email</label><input id="e" type="email" required></div>
  <div class="field"><label>Password (min 8 characters)</label><input id="p" type="password" minlength="8" required></div>
  <div class="field"><label>VPS limit per account</label><input id="l" type="number" min="1" value="1" required></div>
  <div class="err hidden" id="er"></div><button class="btn btn-dark full">Finish setup</button></form></div>`;
  document.getElementById("f").onsubmit=async e=>{e.preventDefault();
    try{await api("/setup","POST",{email:document.getElementById("e").value,password:document.getElementById("p").value,limit:+document.getElementById("l").value});boot()}catch(x){showErr(x.message)}}}
function login(){
  v.innerHTML=`<div class="center"><form class="card" id="f" style="width:100%;max-width:420px"><div class="eyebrow">Admin</div><h3 style="font-size:28px;margin-top:14px">Sign in</h3><p>Use the administrator account.</p>
  <div class="field"><label>Email</label><input id="e" type="email" required></div><div class="field"><label>Password</label><input id="p" type="password" required></div>
  <div class="err hidden" id="er"></div><button class="btn btn-dark full">Sign in</button></form></div>`;
  document.getElementById("f").onsubmit=async e=>{e.preventDefault();
    try{await api("/login","POST",{email:document.getElementById("e").value,password:document.getElementById("p").value});boot()}catch(x){showErr(x.message)}}}
async function panel(){
  let o,h;try{[o,h]=await Promise.all([api("/admin/overview"),api("/admin/host")])}catch(e){return toast(e.message)}
  const ms=o.machines,av=ms.filter(m=>!m.claimed).length;
  v.innerHTML=`<div class="adm"><div class="eyebrow">Control room</div><h1>Machine inventory</h1>${ME.demo?'<p class="err">Demo mode: provisioned machines are fake. Stop the server and run <b>./freenode setup</b> then <b>./freenode</b> for real VMs.</p>':""}<p class="sub">Add pre-provisioned machines and manage who holds them.</p>
  <div class="stats"><div class="stat"><span>Total</span><b>${ms.length}</b></div><div class="stat"><span>Available</span><b style="color:var(--green)">${av}</b></div>
  <div class="stat"><span>Claimed</span><b>${ms.length-av}</b></div><div class="stat"><span>Users</span><b>${o.users}</b></div></div>
  <div class="agrid"><div>
   <div class="card"><h3>KVM host</h3><p>Provision real QEMU/KVM machines (4 vCPU · 8 GB · 40 GB) on this server. ${o.kvmCount}/${o.maxVms} used.</p>
    ${h.checks.map(c=>`<div class="cred" style="font-size:12.5px"><span>${esc(c.name)}</span><b style="color:${c.ok?"var(--green)":"#b91c1c"}">${c.ok?"OK":"Missing"}</b></div>${c.ok?"":`<div class="hint" style="margin-top:-4px">${esc(c.hint)}</div>`}`).join("")}
    <form id="prov" style="margin-top:12px"><div class="row2"><div class="field"><label>How many</label><input id="pc" type="number" min="1" max="5" value="1"></div><div class="field"><label>Region label</label><input id="pr" placeholder="Mumbai, IN"></div></div>
    <button class="btn btn-dark full" ${h.ready?"":"disabled"}>Provision KVM machine(s)</button></form></div>
   <form class="card" id="add" style="margin-top:18px"><h3>Add existing machine</h3><p>Every machine is 4 vCPU · 8 GB RAM · 40 GB disk.</p>
    <div class="row2"><div class="field"><label>Name</label><input id="n" required placeholder="node-01"></div><div class="field"><label>Region</label><input id="r" placeholder="Mumbai, IN"></div></div>
    <div class="field"><label>IP address</label><input id="ip" required placeholder="203.0.113.10"></div>
    <div class="row2"><div class="field"><label>SSH user</label><input id="us" value="root" required></div><div class="field"><label>Password</label><input id="pw" required></div></div>
    <button class="btn btn-dark full">+ Add machine</button></form>
   <form class="card" id="bulk" style="margin-top:18px"><h3>Bulk import</h3><p>One per line: <span class="mono">name,ip,user,password,region</span></p>
    <textarea class="bulk" id="bt" placeholder="node-02,203.0.113.11,root,secret,Singapore"></textarea><div class="hint">Lines with fewer than 4 values are skipped.</div>
    <button class="btn full">Import machines</button></form>
   <form class="card" id="set" style="margin-top:18px"><h3>Settings</h3><p>VPS limit per account</p>
    <div class="field"><input id="lim" type="number" min="1" value="${o.limit}"></div>
    <label style="display:flex;gap:10px;align-items:center;font-size:13px;margin-bottom:14px"><input type="checkbox" id="auto" ${o.autoProvision?"checked":""}> Create a new VM automatically when a user claims and the pool is empty</label><button class="btn full">Save limit</button></form>
  </div>
  <div class="card"><h3>Machine pool</h3><p>All registered servers.</p><div class="tw"><table><thead><tr><th>Server</th><th>IP</th><th>Owner</th><th>Status</th><th></th></tr></thead><tbody>
  ${ms.length?ms.map(m=>`<tr><td><b>${esc(m.name)}</b><small>${esc(m.region||"—")}</small></td><td class="mono" style="font-size:12px">${esc(m.ip)}${m.port&&m.port!==22?":"+m.port:""}</td><td>${m.owner?esc(m.owner):"—"}</td>
   <td><span class="pill ${m.status==="provisioning"?"p-cl":m.status==="error"?"p-cl":m.claimed?"p-cl":"p-av"}" title="${esc(m.error||"")}">${m.status==="provisioning"?"Provisioning":m.status==="error"?"Failed":m.claimed?"Claimed":"Available"}</span>${m.kind==="kvm"?'<small>KVM</small>':""}</td>
   <td><div class="acts">${m.status==="ready"?`<button class="btn btn-sm" data-term="${m.id}">Terminal</button>`:""}${m.claimed?`<button class="btn btn-sm" data-rel="${m.id}">${m.kind==="kvm"?"Wipe":"Release"}</button>`:""}${m.status==="provisioning"?"":`<button class="btn btn-sm btn-red" data-del="${m.id}">Delete</button>`}</div></td></tr>`).join("")
   :`<tr><td colspan="5" style="text-align:center;padding:36px;color:var(--mut)">No machines yet. Add your first one.</td></tr>`}</tbody></table></div></div></div></div>`;
  const run=async(fn,msg)=>{try{await fn();toast(msg);panel()}catch(e){toast(e.message)}};
  document.getElementById("add").onsubmit=e=>{e.preventDefault();
    run(()=>api("/admin/machines","POST",{name:n.value,region:r.value,ip:ip.value,user:us.value,password:pw.value}),"Machine added")};
  document.getElementById("bulk").onsubmit=e=>{e.preventDefault();
    const list=bt.value.split("\n").map(l=>l.split(",").map(x=>x.trim())).filter(p=>p.length>=4&&p[0]).map(p=>({name:p[0],ip:p[1],user:p[2],password:p[3],region:p[4]||""}));
    if(!list.length)return toast("No valid lines found");
    run(()=>api("/admin/machines","POST",{machines:list}),list.length+" machine(s) imported")};
  document.getElementById("set").onsubmit=e=>{e.preventDefault();run(()=>api("/admin/settings","PUT",{limit:+lim.value,autoProvision:auto.checked}),"Settings saved")};
  document.getElementById("prov").onsubmit=e=>{e.preventDefault();run(()=>api("/admin/provision","POST",{count:+pc.value,region:pr.value}),"Provisioning started")};
  clearTimeout(window._pt);if(ms.some(m=>m.status==="provisioning"))window._pt=setTimeout(panel,4000);
  v.querySelectorAll("[data-term]").forEach(b=>b.onclick=()=>window.open("terminal.html?id="+b.dataset.term,"fn_term_"+b.dataset.term,"width=1000,height=640"));
  v.querySelectorAll("[data-del]").forEach(b=>b.onclick=()=>{if(confirm("Delete this machine?"))run(()=>api("/admin/machines/"+b.dataset.del,"DELETE"),"Deleted")});
  v.querySelectorAll("[data-rel]").forEach(b=>b.onclick=()=>run(()=>api("/admin/machines/"+b.dataset.rel+"/release","POST",{}),"Released"));
}
boot();
