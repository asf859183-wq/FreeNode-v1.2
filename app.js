let mode="signup",lastCred=null,ME=null;
const $=id=>document.getElementById(id);
async function refresh(){try{ME=await api("/me")}catch(e){ME={user:null,limit:1,available:0}}render()}
function nav(){
  const u=ME.user,r=$("navRight");
  r.innerHTML=u?(u.isAdmin?`<a class="btn" href="admin.html">Admin</a>`:"")+`<button class="btn" id="out">Sign out</button>`
    :`<button class="btn" data-start>Get started <span data-icon="up"></span></button>`;
  if($("out"))$("out").onclick=async()=>{await api("/logout","POST");await refresh();toast("Signed out")};
  r.querySelectorAll("[data-icon]").forEach(e=>e.innerHTML=ICON[e.dataset.icon]);
  bindStart();
}
function bindStart(){document.querySelectorAll("[data-start]").forEach(b=>b.onclick=()=>{
  if(ME.user)$("dashboard").scrollIntoView({behavior:"smooth"});else openAuth("signup")})}
function openAuth(m){mode=m;const s=m==="signup";
  $("aTitle").textContent=s?"Create your account":"Welcome back";
  $("aSub").textContent=s?"Get the keys to your own server.":"Sign in to your dashboard.";
  $("aBtn").textContent=s?"Create account":"Sign in";
  $("aPass").placeholder="At least 8 characters";$("aPass").minLength=s?8:1;
  $("aSwitch").innerHTML=s?'Already have an account? <a>Sign in</a>':'New here? <a>Create an account</a>';
  $("aSwitch").querySelector("a").onclick=()=>openAuth(s?"signin":"signup");
  $("aErr").classList.add("hidden");$("authModal").classList.remove("hidden");$("aEmail").focus()}
$("authForm").onsubmit=async e=>{e.preventDefault();$("aBtn").disabled=true;
  try{await api(mode==="signup"?"/signup":"/login","POST",{email:$("aEmail").value,password:$("aPass").value});
    $("authModal").classList.add("hidden");$("authForm").reset();await refresh();toast("Welcome to FreeNode");
    setTimeout(()=>$("dashboard").scrollIntoView({behavior:"smooth"}),150)}
  catch(err){$("aErr").textContent=err.message;$("aErr").classList.remove("hidden")}
  $("aBtn").disabled=false};
document.querySelectorAll("[data-close]").forEach(b=>b.onclick=()=>b.closest(".mb").classList.add("hidden"));
document.querySelectorAll(".mb").forEach(m=>m.addEventListener("click",e=>{if(e.target===m)m.classList.add("hidden")}));
const sshCmd=m=>`ssh ${m.port&&m.port!==22?`-p ${m.port} `:""}${m.user}@${m.ip}`;
let pollT=null;
function showCred(m){lastCred=m;$("credBody").innerHTML=[["IP address",m.ip],...(m.port&&m.port!==22?[["SSH port",m.port]]:[]),["Username",m.user],["Password",m.password],["SSH",sshCmd(m)]]
  .map(([k,v])=>`<div class="cred"><span>${k}</span><b>${esc(v)}</b></div>`).join("");$("credModal").classList.remove("hidden")}
$("copyCred").onclick=()=>{const m=lastCred;navigator.clipboard.writeText(`IP: ${m.ip}\nPort: ${m.port||22}\nUser: ${m.user}\nPassword: ${m.password}\n${sshCmd(m)}`).then(()=>toast("Copied"))};
async function dash(){
  const d=$("dashboard");
  clearTimeout(pollT);
  if(!ME.user){d.classList.add("hidden");return}
  d.classList.remove("hidden");
  let mine=[];try{mine=(await api("/machines/mine")).machines}catch(e){}
  const lim=ME.limit,free=ME.available;
  $("dashSub").textContent=`${mine.length} of ${lim} server${lim>1?"s":""} used`+(ME.demo?" · DEMO MODE: servers are fake":"")+(ME.autoProvision?" · create your own server any time":` · ${free} machine${free===1?"":"s"} available in the pool`);
  $("claimBtn").disabled=mine.length>=lim||(!free&&!ME.autoProvision);
  $("claimBtn").firstChild.textContent=ME.autoProvision?"Create my server ":"Claim a free server ";
  const SP=ME.specs||{vcpus:4,ramGb:8,diskGb:40};
  const card=m=>{
    const head=`<div class="pb-row"><div><div class="pb-name">${esc(m.name)}</div><div class="pb-sub">${esc(m.region||"Linux virtual machine")}</div></div>`;
    const specs=`<div class="specs"><div><span data-icon="cpu"></span><b>${SP.vcpus}</b><span>vCPU cores</span></div><div><span data-icon="ram"></span><b>${SP.ramGb} GB</b><span>RAM</span></div><div><span data-icon="disk"></span><b>${SP.diskGb} GB</b><span>disk</span></div></div>`;
    if(m.status==="provisioning")return `<div class="scard">${head}<span class="tag">● Provisioning</span></div>${specs}<div class="term"><div class="term-b"><span class="gr">$</span> booting your VM<span class="cur"></span><br><span class="dm">&nbsp;&nbsp;# usually under a minute or two</span></div></div></div>`;
    if(m.status==="error")return `<div class="scard">${head}<span class="tag" style="color:#fca5a5;border-color:#7f1d1d">● Failed</span></div><div class="term"><div class="term-b" style="color:#fca5a5">${esc(m.error||"Provisioning failed.")}</div></div><button class="btn btn-sm" style="margin-top:14px" data-del="${m.id}">Remove</button></div>`;
    return `<div class="scard">${head}<span class="tag">● Online</span></div>${specs}<div class="term"><div class="term-b"><span class="gr">$</span> ${esc(sshCmd(m))}</div></div>
     <div style="display:flex;gap:8px;margin-top:14px"><button class="btn btn-lime btn-sm" data-term="${m.id}">Open terminal</button><button class="btn btn-sm" data-view="${m.id}">Credentials</button>${m.kind==="kvm"?`<button class="btn btn-sm" data-del="${m.id}">Destroy</button>`:""}</div></div>`};
  $("dashGrid").innerHTML=mine.length?mine.map(card).join(""):`<div class="card" style="grid-column:1/-1"><h3>No servers yet</h3><p style="margin:0">Claim your first free server below.</p></div>`;
  d.querySelectorAll("[data-icon]").forEach(e=>e.innerHTML=ICON[e.dataset.icon]);
  d.querySelectorAll("[data-term]").forEach(b=>b.onclick=()=>window.open("terminal.html?id="+b.dataset.term,"fn_term_"+b.dataset.term,"width=1000,height=640"));
  d.querySelectorAll("[data-view]").forEach(b=>b.onclick=()=>showCred(mine.find(x=>String(x.id)===b.dataset.view)));
  d.querySelectorAll("[data-del]").forEach(b=>b.onclick=async()=>{if(!confirm("Destroy this server? Its data will be deleted permanently."))return;
    try{await api("/machines/"+b.dataset.del,"DELETE");toast("Server destroyed");await refresh()}catch(e){toast(e.message)}});
  if(mine.some(m=>m.status==="provisioning"))pollT=setTimeout(dash,4000);
}
$("claimBtn").onclick=async()=>{$("claimBtn").disabled=true;
  try{const r=await api("/claim","POST",{});await refresh();r.machine.status==="ready"?showCred(r.machine):toast("Provisioning your server…")}catch(e){toast(e.message);await refresh()}};
document.querySelectorAll("#faqList .qa button").forEach(b=>b.onclick=()=>b.parentElement.classList.toggle("open"));
function render(){nav();dash()}
refresh();
