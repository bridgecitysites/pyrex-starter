// The Nexus. Registry roles and observed job events are deliberately separate.
import { hideSilently as hideWatchfire } from "./ws.js";
const root = document.querySelector("#nexus"), button = document.querySelector("#nexusbtn");
const body = document.body, open = () => body.dataset.page === "nexus";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
const prefKey = "pyrex.nexus.plans.1";
let plans = {};
try { plans = JSON.parse(read(prefKey)) || {}; } catch { /* storage unavailable */ }
let groups = [], scope = "", dep = 0, selected = -1, mode = "Live Floor", timer, request, stamp;
let runs = [], last = "", tabs = [], tabsAt = 0, tabsKey = "", notes = [], onEngine = "claude";
const business = () => groups.find(b => b.key === scope);
const departments = b => b?.agents?.departments || [];
const roles = b => departments(b).flatMap(d => d.agents || []);
const name = b => b.key === "websites" ? "Web Forge" : b.name;
const current = () => departments(business())[dep];
const agent = () => current()?.agents?.[selected];
const id = (b, d, a) => JSON.stringify([b?.key, d?.name, a?.name]);
function plan(b, d, a) {
  return plans[id(b,d,a)] || plans[id(b)] || plans[id()] || null;
}
const label = v => v ? v.engine + " / " + v.model : "No preference";
const modes = ["Live Floor", "Workforce", "Map", "Agent tree", "Operations", "Timeline", "Models", "Resources"];
const btn = (action, title, active=false, sub="") =>
  '<button type="button" data-nx="'+esc(action)+'" aria-pressed="'+active+'">'+esc(title)+(sub ? '<small>'+esc(sub)+'</small>' : '')+'</button>';
function transition() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || read("pyrex.look.switchAnim")==="off") return;
  const veil = document.createElement("div");
  veil.className = "nx-veil";
  veil.setAttribute("aria-hidden","true");
  veil.innerHTML = '<svg viewBox="-100 -100 200 200"><g>'+Array.from({length:6}, (_,i) =>
    '<g transform="rotate('+i*60+')"><path d="M0 0H68L34 58.89"/><circle cx="68" r="4"/><circle cx="28" r="1.4"/></g>').join("")+'</g></svg>';
  body.append(veil);
  const duration = (read("pyrex.look.switchAnim")==="quick" ? 370 : 880) * (Number(window.__pyrexWarpSlow)||1);
  const animation = veil.animate([{opacity:1},{opacity:1,offset:.38},{opacity:0}],duration);
  veil.firstChild.animate([{transform:"scale(.09) rotate(-60deg)"},{transform:"scale(.72)",offset:.5},{transform:"scale(2)"}],duration);
  animation.onfinish = animation.oncancel = () => veil.remove();
  window.pyrexSfx?.whoosh?.({dur:duration/1000});
}
function pressed(on) {
  button.setAttribute("aria-pressed",String(on));
  button.querySelector("span").textContent = on ? "THE HEARTH" : "THE NEXUS";
}
function hide() {
  stopFloor();
  clearInterval(timer); request?.abort(); root.hidden=true; pressed(false);
}
function close() {
  if (!open()) return;
  hide(); body.dataset.page="main"; transition(); button.focus();
}
new MutationObserver(() => { if (!open() && !root.hidden) hide(); })
  .observe(body,{attributes:true,attributeFilter:["data-page"]});
async function show() {
  if (open()) return;
  const from = body.dataset.page;
  if (from==="ws") hideWatchfire();
  for (const page of [window.pyrexBrain,window.pyrexForge,window.pyrexLantern])
    if (page?.isOpen()) page.hideSilently();
  body.dataset.page="nexus"; root.hidden=false; pressed(true); root.focus({preventScroll:true}); transition();
  root.innerHTML='<div class="nx-empty">Reading business maps…</div>';
  await load(false);
}
async function load(fresh) {
  request?.abort();
  const controller = request = new AbortController();
  try {
    const res = await fetch("/api/biz"+(fresh?"?fresh=1":""),{signal:controller.signal,
      headers:{"x-pyrex-token":document.querySelector('meta[name="pyrex-token"]').content}});
    if (!res.ok) throw Error();
    const data=await res.json();
    if (!open() || controller.signal.aborted) return;
    const extra=(data.nexusMaps||[]).filter(m=>!data.businesses.some(b=>b.key===m.key));
    groups=[...extra,...data.businesses];
    stamp=data.at;
    if (!business()) scope="";
    dep=0; selected=-1;
    last=""; render(); clearInterval(timer); timer=setInterval(update,1500);
  } catch {
    if (!controller.signal.aborted) stopFloor();
    if (!controller.signal.aborted) root.innerHTML='<div class="nx-empty">Business maps unavailable. '+btn("refresh","Retry")+'</div>';
  }
}
function render() {
  stopFloor();
  root.innerHTML='<header><div><small>PYREX &nbsp; / &nbsp; AGENT MISSION CONTROL</small><h2>THE NEXUS</h2></div><nav>'+
    modes.map((m,i)=>btn("mode:"+i,m,m===mode)).join("")+'</nav>'+btn("refresh","↻ Refresh")+btn("changes","Changes")+'</header>'+
    '<div class="nx-layout"><aside><small>ORGANIZATION</small>'+btn("all","All businesses",!scope)+
    groups.map((b,i)=>btn("biz:"+i,name(b),b.key===scope,roles(b).length+" roles")).join("")+
    '</aside><article></article><aside class="nx-info"></aside></div><div class="nx-strip"></div>';
  update(true); inspect();
}
function update(force=false) {
  if (!open() || document.hidden && !force || !root.querySelector("article")) return;
  const jobs=body.dataset.state==="error"?undefined:window.pyrexHUD?.jobs?.();
  const key=(JSON.stringify(jobs?.map(j=>[j.id,j.status,j.ended,j.cost,j.engine,j.model,j.repo,j.agent,j.department]))||"unavailable")+"|"+tabsKey;
  if (mode==="Workforce" && Date.now()-tabsAt>4000) loadTabs();
  if (!force && key===last) return;
  last=key;
  runs=(jobs||[]).filter(j=>!scope || j.repo===scope).sort((a,b)=>String(b.started||b.created).localeCompare(String(a.started||a.created)));
  const active=runs.filter(j=>j.status==="running"), waiting=runs.filter(j=>j.status==="waiting-approval");
  const set=scope?[business()]:groups;
  root.querySelector(".nx-strip").innerHTML='<span>'+set.flatMap(roles).length+' mapped roles</span><span>'+
    (jobs ? active.length+' last reported running · '+waiting.length+' awaiting approval' : 'Job feed unavailable')+
    '</span><span>Map snapshot · '+esc(stamp?new Date(stamp).toLocaleTimeString():"unknown")+'</span>';
  if (!force && !["Live Floor","Workforce","Map","Operations","Timeline","Resources"].includes(mode)) return;
  const area=root.querySelector("article");
  if (mode==="Live Floor") {
    if (!floor) floor=mountFloor(area);
    floor.report(Boolean(jobs));
    return;
  }
  if (mode==="Map") {
    const branches=mapBranches();
    if(!area.querySelector(".nx-atlas")) {
      area.innerHTML=mapView(branches);
      const picker=area.querySelector("select");
      picker.onchange=()=>root.querySelector('aside [data-nx="'+(picker.value===""?"all":"biz:"+picker.value)+'"]').click();
    }
    mapCounts(area,branches);
    return;
  }
  const heading='<h3>'+esc(scope?name(business()):"All businesses")+' / '+esc(mode)+'</h3>';
  let html="";
  if (mode==="Agent tree" || mode==="Models") {
    html=set.map(b=>tree(b)).join("");
  } else if (mode==="Workforce") {
    html=workforce(set);
  } else if (mode==="Resources") {
    const costs=runs.filter(j=>typeof j.cost==="number" && Number.isFinite(j.cost));
    html='<h2>'+ (costs.length ? '$'+costs.reduce((s,j)=>s+j.cost,0).toFixed(4) : 'Unknown')+
      '</h2><p>Reported cost · '+costs.length+' of '+runs.length+' recent jobs. Missing costs are excluded.</p>'+
      '<p>Per-agent token usage is unavailable in this feed.</p>';
  } else {
    const rows=mode==="Timeline"?runs:runs.filter(j=>!["done","cancelled","failed"].includes(j.status));
    html=rows.map(j=>'<div class="nx-row"><small>'+esc(j.repo||"Unassigned")+' · '+esc(j.status)+'</small><strong>'+
      esc(j.label||j.skill)+'</strong><span>'+esc(j.engine||"Engine unknown")+' / '+esc(j.model||"Model unknown")+'</span><small>'+
      esc(j.started||j.created ? new Date(j.started||j.created).toLocaleString() : "Time unavailable")+'</small></div>').join("")||
      '<p>'+(jobs?"No matching jobs in the recent feed.":"Job feed unavailable.")+'</p>';
  }
  area.innerHTML=heading+html;
}
// The workforce (Dec 16): one row per business: is Claude Code working there, is Codex, and what each has run lately. Both work under the same rules.
async function loadTabs() {
  tabsAt = Date.now();
  try {
    const res = await fetch("/api/term", { headers: { "x-pyrex-token": document.querySelector('meta[name="pyrex-token"]').content } });
    if (!res.ok) throw Error();
    const data = await res.json();
    try { const h = await fetch("/api/handoff", { headers: { "x-pyrex-token": document.querySelector('meta[name="pyrex-token"]').content } }); if (h.ok) { const hd = await h.json(); notes = hd.notes || []; onEngine = hd.engine === "codex" ? "codex" : "claude"; } } catch { notes = []; }
    const next = (data.tabs || []).map(t => ({ id: t.id, repo: t.repo, engine: t.engine === "codex" ? "codex" : "claude", started: t.started, ended: t.ended }));
    const k = JSON.stringify([next.map(t => [t.id, t.repo, t.engine, !!t.ended]), notes.map(n => [n.repo, n.from, n.delivered ? 1 : 0]), onEngine]);
    tabs = next; if (k !== tabsKey) { tabsKey = k; if (open() && mode === "Workforce") update(true); }
  } catch { if (tabsKey !== "unavailable") { tabs = []; tabsKey = "unavailable"; if (open() && mode === "Workforce") update(true); } }
}
function sessionChip(list, label) {
  const live = list.filter(t => !t.ended).pop();
  if (live) return '<span class="nx-chip on"><i></i>'+esc(label)+' working · since '+esc(new Date(live.started).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"}))+'</span>';
  return '<span class="nx-chip">'+esc(label)+' · '+(list.length ? "last session ended" : "no session")+'</span>';
}
// Shared memory: when the engine is switched or a session ends, its last screen is kept (bridge: handoff.mjs) and goes once with the next message to the other engine.
function handChip(b) {
  const n = notes.find(x => x.repo === b.key && !x.stale);
  if (!n) return '';
  const from = n.from === "codex" ? "Codex" : "Claude Code", to = n.from === "codex" ? "Claude Code" : "Codex";
  if (n.delivered) return '<small class="nx-hand">Handoff from '+from+' was passed to '+to+'.</small>';
  if (n.reason === "usage limit") return '<small class="nx-hand wait">'+from+' hit its usage limit here. Its last screen is kept: switch to '+to+' and send your next message to carry on.</small>';
  return '<small class="nx-hand wait">Handoff waiting: '+from+'\'s last screen goes with your next message to '+to+'.</small>';
}
function workforce(set) {
  const repos = new Set((window.pyrexHUD?.state?.()?.repos || []).filter(r => r.present !== false).map(r => r.key));
  const ran = (b, e) => runs.filter(j => j.repo === b.key && (j.engine === "codex" ? "codex" : "claude") === e).length;
  const rows = set.map(b => {
    const mine = tabs.filter(t => t.repo === b.key);
    return '<div class="nx-wf"><div><strong>'+esc(name(b))+'</strong><small>'+esc(b.stage||"")+'</small></div>'+
      '<div>'+sessionChip(mine.filter(t => t.engine === "claude"), "Claude Code")+sessionChip(mine.filter(t => t.engine === "codex"), "Codex")+'</div>'+
      '<small>recent jobs: Claude '+ran(b,"claude")+' · Codex '+ran(b,"codex")+'</small>'+handChip(b)+
      (repos.has(b.key) ? btn("forge:"+b.key, "Open in the Forge") : '<small>no folder on this PC</small>')+'</div>';
  }).join("");
  return '<div class="nx-rules"><strong>One workforce, one set of rules.</strong> Claude Code and Codex both read each business\'s own project guide (Codex through AGENTS.md) and follow its approval gates. '+
    'Pyrex\'s own guards apply to both: reports are written only in the vault, nothing is committed, pushed, deleted, sent or published, and only your button press approves. '+
    'Shared memory: each business\'s own records (STATUS.md, session log, update packets) are the real memory both read first, and Pyrex\'s vault holds what it filed. Switch engines at any time (at the top of the HUD, or on the phone\'s Forge page): the screen of the session you leave is kept and goes once with your next message to the other, as notes. Now working with '+(onEngine==="codex"?"Codex":"Claude Code")+'. '+(tabsKey==="unavailable"?'<em>Session list unavailable right now.</em>':'')+'</div>'+
    (rows || '<p>No businesses mapped.</p>');
}
// Company map. Positions are clockwise. The perimeter and the core use the same
// numbering. Every endpoint represents a registered role, never an inferred job.
const mapColors=["#ffac78","#ff7087","#b596ff","#62dfbd","#f3d66c","#7acfff","#ff84b8","#93e6fe","#bdde75","#fab882"];
const mapNumber=i=>String(i+1).padStart(2,"0");
function mapBranches() {
  const b=business();
  return (b?departments(b):groups).map((item,i)=>{
    const list=b?item.agents||[]:roles(item);
    const parts=b?list.map(a=>[a]):departments(item).map(d=>d.agents||[]);
    const title=b?item.name:name(item);
    const color=mapColors[(i+(b?groups.indexOf(b)*3:0))%mapColors.length];
    const jobs=runs.filter(j=>b?j.department===title:j.repo===item.key);
    return {i,item,title,list,parts,color,live:jobs.filter(j=>j.status==="running").length,
      wait:jobs.filter(j=>j.status==="waiting-approval").length};
  });
}
function mapCard(r) {
  const b=business(), {i,item,title,list,color}=r;
  const rows=b?list:departments(item);
  const max=Math.max(1,...r.parts.map(p=>p.length));
  const detail=rows.slice(0,2).map((a,k)=>{
    const detail=b?a.status||"unknown":r.parts[k].length;
    const bar=b?"":'<i style="width:'+Math.round(r.parts[k].length/max*100)+'%"></i>';
    return '<span class="nx-m-row"><span>'+esc(a.name)+'</span><span>'+bar+'</span><em>'+esc(detail)+'</em></span>';
  }).join("");
  const extra=rows.length>2?" · "+(rows.length-2)+" more":"";
  return '<button type="button" class="nx-m-card" data-nx="'+(b?"branch:":"biz:")+i+'" style="--tone:'+color+
    '" title="'+esc(title)+'"><span class="nx-m-head"><b>'+mapNumber(i)+'</b><strong>'+esc(title)+
    '</strong><span>↗</span></span><span class="nx-m-body"><span class="nx-m-stat">'+list.length+
    '<em>'+(list.length===1?"ROLE":"ROLES")+'</em></span><span class="nx-m-items">'+
    (detail||'<span class="nx-m-none">No roles mapped</span>')+'</span></span>'+
    '<span class="nx-m-tail"><span>'+(!b?rows.length+" departments":(item.gate?"Approval gate":"Registry")+extra)+
    '</span><span data-job-count="'+i+'"></span></span></button>';
}
function mapCounts(area,branches) {
  for(const r of branches) {
    const el=area.querySelector('[data-job-count="'+r.i+'"]');
    if(!el)continue;
    el.textContent=last==="unavailable"?"Feed unavailable":r.live+" running"+(r.wait?" · "+r.wait+" waiting":"");
    el.className=r.wait?"waiting":r.live?"running":"";
    const branch=area.querySelector('[data-wire="'+r.i+'"]');
    branch?.classList.toggle("nx-current",r.live>0);
  }
}
function constellation(slots) {
  const midX=600,midY=180;
  let seed=730;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const dot=(x,y,r,fill,alpha=1)=>'<circle cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="'+r+'" fill="'+fill+'" opacity="'+alpha+'"/>';
  const particles=Array.from({length:440},(_,n)=>{
    const angle=random()*Math.PI*2,radius=43*Math.pow(random(),.63);
    return dot(midX+Math.cos(angle)*radius,midY+Math.sin(angle)*radius,n%12?.69:1.34,n%4?"#a1d3ff":"#ffffff",(.22+random()*.77).toFixed(2));
  }).join("");
  const stars=Array.from({length:520},()=>dot(random()*1200,random()*360,.65,"#b3c7fa",(random()*.52).toFixed(2))).join("");
  let wires="",nodes="";
  for(const {r,x,y,angle} of slots) {
    const {i,color,title,parts}=r;
    const u=Math.cos(angle),v=Math.sin(angle);
    const cx=midX+u*92,cy=midY+v*81;
    const at=(distance,offset)=>[cx+u*distance-v*offset,cy+v*distance+u*offset];
    const line=(a,b,stroke,alpha)=>'<path d="M'+a+' L'+b+'" fill="none" stroke="'+stroke+'" opacity="'+alpha+'" stroke-width=".85"/>';
    // Right-angle signal traces connect each numbered hub to its own panel.
    const offset=Math.abs(x-midX)>325?66:41;
    const bend=y===180?180:y===0?offset:360-offset;
    const path='M'+cx+' '+cy+' V'+bend+' H'+x+' V'+y;
    const short=title.split(" (")[0];
    const labelX=y===180?(x<600?367:833):x;
    const labelY=y===180?163:y===0?24:348;
    const width=y===180?142:Math.min(208,Math.abs(cx-x)*1.7+102);
    const fontWidth=Math.min(width,short.length*8.2);
    wires+='<g data-wire="'+i+'" style="--tone:'+color+'"><path d="'+path+'" stroke="'+color+'" fill="none" stroke-width="4" opacity=".08"/>'+
      '<path d="'+path+'" stroke="'+color+'" fill="none" opacity=".76"/><path class="nx-signal" d="'+path+'"/>'+
      dot(x,bend,3,color)+dot(x,bend,1.6,"#fff")+dot(x,y,4,color)+
      (y===180?"":'<rect x="'+(x-fontWidth/2-3)+'" y="'+(labelY-12)+'" width="'+(fontWidth+6)+'" height="16" fill="#080b14"/>')+
      '<text x="'+labelX+'" y="'+labelY+'" fill="'+color+'" textLength="'+fontWidth+'" lengthAdjust="spacingAndGlyphs">'+esc(short.toUpperCase())+'</text></g>';
    let twigs="";
    for(let j=0;j<parts.length;j++) {
      const off=(j-(parts.length-1)/2)*Math.min(10,38/Math.max(parts.length-1,1));
      const a=at(19+random()*6,off*.61);
      twigs+=line([cx,cy],a,color,.86)+dot(...a,1.75,color);
      parts[j].forEach((_,k)=>{
        const spread=(k-(parts[j].length-1)/2)*4.2;
        const tip=at(30+random()*24,off*1.18+spread);
        twigs+=line(a,tip,"#ced9ed",.64)+dot(...tip,1.55,"#fff",.92);
      });
    }
    nodes+='<g class="nx-m-hub" data-nx="'+(business()?"branch:":"biz:")+i+'" style="--tone:'+color+'" aria-hidden="true"><title>'+esc(title)+'</title>'+twigs+
      dot(cx,cy,20,color,.065)+dot(cx,cy,16,color,.12)+dot(cx,cy,12.7,color)+dot(cx,cy,11.5,"#0c101d")+
      '<text x="'+cx+'" y="'+(cy+3.8)+'" fill="'+color+'">'+mapNumber(i)+'</text></g>';
  }
  return '<svg class="nx-m-sky" viewBox="0 0 1200 360" preserveAspectRatio="none" aria-hidden="true">'+
    stars+wires+'<g class="nx-dust">'+particles+'</g>'+nodes+'</svg>';
}
function mapView(branches) {
  const b=business(),n=branches.length;
  const top=Math.ceil(Math.max(0,n-2)/2), bottom=Math.max(0,n-2-top);
  const upper=branches.slice(0,top),lower=branches.slice(top+1,top+1+bottom).reverse();
  const slots=[];
  const row=(items,above)=>{
    items.forEach((r,k)=>{
      const frac=(k+.5)/items.length;
      const angle=-Math.PI/2+(frac-.5)*Math.PI*.82;
      slots.push({r,x:24+frac*1152,y:above?0:360,angle:above?angle:-angle});
    });
    return '<div class="nx-m-band">'+items.map(mapCard).join("")+'</div>';
  };
  const north=row(upper,true),south=row(lower,false);
  const right=branches[top],left=n>1?branches.at(-1):null;
  if(right)slots.push({r:right,x:956,y:180,angle:0});
  if(left)slots.push({r:left,x:244,y:180,angle:Math.PI});
  const title=b?name(b):"The company map";
  const total=branches.reduce((acc,r)=>acc+r.list.length,0);
  const picker='<select aria-label="Choose map"><option value="">All businesses</option>'+
    groups.map((g,i)=>'<option value="'+i+'" '+(b===g?"selected":"")+'>'+esc(name(g))+'</option>').join("")+'</select>';
  const states=roles(b), sources=Array.isArray(b?.agents?.runsOn)?b.agents.runsOn:[];
  const summaries=b&&n>=4&&n<=8;
  const status=()=>'<div class="nx-m-side"><b>ROLE REGISTRY</b>'+["live","ready","planned"].map(s=>{
    const count=states.filter(a=>a.status===s).length;
    return '<span><em>'+s+'</em><i style="width:'+count/Math.max(1,states.length)*100+'%"></i>'+count+'</span>';
  }).join("")+'</div>';
  const inputs=()=>'<div class="nx-m-side"><b>LISTED SYSTEMS</b>'+sources.slice(0,3).map(s=>
    '<span title="'+esc(s)+'">'+esc(String(s).split(" (")[0])+'</span>').join("")+'</div>';
  const content=n?north+'<div class="nx-m-space">'+constellation(slots)+
    '<div class="nx-west">'+(left?mapCard(left)+(summaries?status():""):"")+'</div><div class="nx-east">'+(right?mapCard(right)+(summaries&&sources.length?inputs():""):"")+'</div></div>'+south:
    '<div class="nx-m-blank"><h3>No departments mapped</h3><p>The registry has no agent map for '+esc(title)+'.</p>'+btn("all","All businesses")+'</div>';
  return '<div class="nx-atlas"><div class="nx-m-bar"><div>'+picker+'</div><h3>'+esc(title)+'</h3><div><strong>'+n+
    '</strong> '+(b?"departments":"businesses")+' &nbsp; <strong>'+total+'</strong> roles</div></div>'+
    '<div class="nx-m-board">'+content+'</div><div class="nx-m-foot"><span>'+ (b?"Select a department to inspect its roles":"Select a business to explore its departments")+
    '</span><span>Outer dots represent mapped roles</span></div></div>';
}
function showDepartment(i) {
  const d=departments(business())[i];
  if(!d)return;
  const panel=root.querySelector(".nx-info"),bi=groups.indexOf(business());
  panel.innerHTML=btn("dismiss","× Close panel")+'<small>DEPARTMENT '+mapNumber(i)+'</small><h3>'+esc(d.name)+'</h3>'+
    (d.job?'<p>'+esc(d.job)+'</p>':"")+(d.gate?'<p>Approval gate · '+esc(d.gate)+'</p>':"")+
    '<hr><small>SELECT A ROLE</small>'+d.agents.map((a,k)=>btn("role:"+bi+":"+i+":"+k,a.name,false,"Registry · "+(a.status||"unknown"))).join("")+
    '<hr>'+btn("mode:2","Open agent tree");
  panel.scrollTop=0;panel.querySelector("button").focus({preventScroll:true});
}
function tree(b) {
  const idx=groups.indexOf(b);
  return '<div class="nx-tree">'+btn("biz:"+idx,name(b),false,departments(b).length+" departments")+
    (departments(b).map((d,i)=>'<section><h4>'+esc(d.name)+'</h4><div>'+d.agents.map((a,k)=>
      btn("role:"+idx+":"+i+":"+k,a.name,scope===b.key&&dep===i&&selected===k,
        mode==="Models"?label(plan(b,d,a)):"Registry · "+(a.status||"unknown"))).join("")+'</div></section>').join("")||'<p>No agent map supplied.</p>')+'</div>';
}
function inspect() {
  const b=business(),a=agent(),d=a?current():undefined, pref=plan(b,d,a);
  const panel=root.querySelector(".nx-info");
  if(mode==="Map"&&!a) {panel.innerHTML="";return;}
  panel.innerHTML=(mode==="Map"?btn("dismiss","× Close panel")+btn("branch:"+dep,"← "+d.name):"")+'<small>'+esc(a?d.name:b?"BUSINESS":"COORDINATOR")+'</small><h3>'+esc(a?.name||(b?name(b):"Pyrex"))+'</h3><p>'+
    esc(a?a.job:b?b.stage||b.agents?.summary:"Choose a business to explore its departments. Select a role to plan its model.")+'</p>'+
    (d?.gate?'<p>Approval gate · '+esc(d.gate)+'</p>':"")+
    '<p>Running model · Unknown</p><hr><small>MODEL PLAN · THIS DEVICE</small><p>'+esc(label(pref))+
    (pref&&!plans[id(b,d,a)]?" · inherited":"")+'</p><form><label>Engine<select name="engine"><option>Codex</option><option>Claude Code</option></select></label>'+
    '<label>Model name<input name="model" required maxlength="72" placeholder="Exact model name" value="'+esc(pref?.model)+'"></label>'+
    '<button type="submit">Save preference</button>'+btn("reset",b?"Use inherited default":"Clear preference")+'</form><small role="status"></small>'+
    '<p>Planning only. Saving does not switch a running model or change engine settings.</p>'+
    (a && b.repo && !b.missing ? btn("brief","Draft in The Forge ↗") : "");
  const form=panel.querySelector("form");
  if (pref) form.elements.engine.value=pref.engine;
  form.onsubmit=e=>{
    e.preventDefault();
    const model=form.elements.model.value.trim();
    if (model) save({engine:form.elements.engine.value,model});
  };
}
function save(value) {
  const next={...plans},key=id(business(),agent()?current():undefined,agent());
  if (value) next[key]=value; else delete next[key];
  try {localStorage.setItem(prefKey,JSON.stringify(next));}
  catch {root.querySelector('[role="status"]').textContent="Storage unavailable";return;}
  plans=next; update(true); inspect();
  root.querySelector('[role="status"]').textContent=value?"Preference saved":"Override cleared";
}
root.addEventListener("click",async e=>{
  const action=e.target.closest("[data-nx]")?.dataset.nx;
  if (!action) return;
  const [type,i,j,k]=action.split(":");
  if (type==="branch") return showDepartment(Number(i));
  if (type==="dismiss") {
    root.querySelector(".nx-info").innerHTML="";
    root.querySelector(".nx-atlas select")?.focus({preventScroll:true});
    return;
  }
  if (type==="forge") { await window.pyrexForge?.open(i); return; }
  if (type==="refresh") return load(true);
  if (type==="reset") return save(null);
  if (type==="brief") {
    const pref=plan(business(),current(),agent());
    const key=scope;
    if (document.querySelector("#forge .st-talk input")?.value.trim()) {
      root.querySelector('[role="status"]').textContent="Finish or clear your existing Forge draft first.";return;
    }
    const text=[name(business()),current().name,agent().name,
      "Requested model: "+label(pref),"Check project approvals and model availability before starting."].join("\n");
    await window.pyrexForge?.open(key);
    const field=document.querySelector("#forge .st-talk input");
    if (!field || document.querySelector("#forge [data-fbiz][aria-current=true]")?.dataset.fbiz!==key) {
      window.pyrexHUD?.note?.("Forge destination unavailable. No draft inserted.");
      return;
    }
    if (field.value.trim() && !confirm("Replace the existing draft?")) return;
    field.value=text; field.dispatchEvent(new Event("input",{bubbles:true})); field.focus();
    return;
  }
  if (type==="changes") {
    root.querySelector(".nx-info").innerHTML='<h3>Nexus changes</h3><p>Interactive company and department maps, walkable station and animated crew in nexus.js and nexus.css. The top sign uses index.html and holosign.js. The business reader adds HQ and Cozy maps.</p><p>No new permissions. Model plans stay on this device. The Forge opens a draft for review.</p>'+btn("back","Back to inspector");
    return;
  }
  if (type==="back") return inspect();
  if (type==="mode") mode=modes[i];
  else {
    scope=groups[i]?.key||""; dep=Number(j)||0; selected=k===undefined?-1:Number(k);
    if (type==="all" && mode!=="Live Floor") mode="Map";
  }
  const scroll=root.querySelector("article").scrollTop;
  render();
  if (type==="role") {
    if(mode==="Map") root.querySelector(".nx-info button")?.focus({preventScroll:true});
    root.querySelector("article").scrollTop=scroll;
    if (matchMedia("(max-width:960px)").matches) root.querySelector(".nx-info").scrollIntoView({block:"start"});
  }
  if (mode==="Map" && ["all","biz"].includes(type)) root.querySelector(".nx-atlas select")?.focus({preventScroll:true});
  else root.querySelector('[data-nx="'+action+'"]')?.focus({preventScroll:true});
});
button.addEventListener("click",()=>open()?close():show());
document.addEventListener("keydown",e=>{
  if (open() && e.key==="Escape" && !document.querySelector("dialog[open]")) close();
});
window.pyrexNexus={open:show,close,isOpen:open};

// Live Floor. One scene clock for all actors. Ambient routines never create job events.
let frozen=matchMedia("(prefers-reduced-motion: reduce)").matches, floor;
function stopFloor() { floor?.dispose(); floor=undefined; }
const suits=["#50ebd8","#ff9065","#b799ff","#74c7ff","#f9d660","#ff729b","#92e367"];
const point=(x,y)=>({x,y});
function buildDeck() {
  const b=business(), rooms=[], crew=[], links=[];
  const suites=b?departments(b):groups;
  const hub={x:610,y:450,w:400,h:272,title:"Pyrex  /  Lounge",i:-1};
  // Bay coordinates, sizes and the parent junction that opens into each bay.
  const bays=[[166,450,286,238,-1],[1054,450,286,214,-1],
    [462,148,250,202,-1],[758,752,252,206,-1],[758,148,232,172,-1],[462,752,226,176,-1],
    [166,148,236,174,0],[1054,752,240,166,1],[1054,148,266,210,1],[166,752,270,204,0]];
  suites.forEach((s,i)=>{
    if (!bays[i]) bays.push([bays[i-4][0],bays[i-4][1]+(bays[i-4][1]<450?-286:286),240,188,i-4]);
    const [x,y,w,h,parent]=bays[i], r={x,y,w,h,i,parent:rooms[parent]||hub,title:b?s.name:name(s)};
    rooms.push(r);
    links.push([r,r.parent]);
    // At HQ show a small delegation. Inside a business every mapped role has a sprite.
    const roster=b?s.agents:roles(s).slice(0,2);
    (roster||[]).forEach((a,k)=>{
      const n=crew.length;
      const seat=point(x+[-62,62,-86,82,-36,36][k%6], y+(k%6<2? -h/2+78 : k%6<4?17:13));
      crew.push({a,k,n,r,seat,color:suits[n%suits.length]});
    });
  });
  const all=[hub,...rooms];
  const top=Math.min(0,...all.map(r=>r.y-r.h/2-40)),bottom=Math.max(900,...all.map(r=>r.y+r.h/2+52));
  const deck={hub,rooms,crew,links,top,bottom};
  choreograph(deck);
  return deck;
}

// Each pair shares a timetable. Both walk to a doorway, meet, exchange a light,
// then return independently. Use waypoints so interpolated steps stay inside the hull.
function choreograph({crew,hub}) {
  const route=(p,dest,side,lane,spot)=>{
    const r=p.r, aisle=side*10, path=[p.seat,point(p.seat.x,r.y+aisle)];
    for(let a=r;a!==dest;a=a.parent) {
      const vertical=a.y!==a.parent.y;
      if(vertical) path.push(point(a.x+aisle,a.y+aisle),point(a.x+aisle,a.parent.y+aisle));
      else path.push(point(a.parent.x+Math.sign(a.x-a.parent.x)*158,a.y+aisle));
    }
    const x=dest.x+spot+side*22;
    if(dest===hub)path.push(point(path.at(-1).x,dest.y+lane));
    path.push(point(x,dest.y+(dest===hub?lane:aisle)),point(x,dest.y+lane));
    let length=0;
    for (let i=0;i<path.length;i++) {
      if (i) length+=Math.hypot(path[i].x-path[i-1].x,path[i].y-path[i-1].y);
      path[i].at=length;
    }
    return {path,length};
  };
  for (let i=0;i<crew.length;i+=2) {
    const pair=crew.slice(i,i+2), group=i/2, home=pair[0].r;
    const common=pair.every(p=>p.r===home)?home:pair.every(p=>p.r.parent===home.parent)?home.parent:hub;
    const scenes=[group%3===1?common:hub,common,home.parent===common?hub:pair.every(p=>p.r===home)?home.parent:hub];
    let start=0;
    scenes.forEach((dest,index)=>{
      const lane=dest===hub?[-24,15,57][group%3]:[-9,27][group%2];
      const legs=pair.map((p,j)=>route(p,dest,j?1:-1,lane,dest===hub?((Math.floor(group/3)+1)%3-1)*98:0));
      const travel=Math.max(...legs.map(l=>l.length))/(47+group%5*4);
      const meet=start+travel+1.2,end=meet+3.8+travel+1.5;
      pair.forEach((p,j)=>{
        (p.trips??=[]).push({...legs[j],start,meet,end,travel,side:j?-1:1,paired:pair.length===2});
      });
      start=end;
    });
    for(const p of pair) {
      p.period=start;
      const first=p.trips[0];
      p.offset=group===0?first.meet+0.4:group===1?first.travel*0.5+1.2:(group*7.63)%start;
    }
  }
}
function pose(p,time) {
  const t=(time+p.offset)%p.period;
  const {path,length,meet,travel,side,paired}=p.trips.find(s=>t<s.end);
  const wait=t-meet,back=wait>=3.8;
  if(wait>=0&&!back) return {...path.at(-1),dx:side,dy:0,talk:paired?wait:-1};
  const progress=back?1-(wait-3.8)/travel:1+wait/travel;
  if(progress<=0) return {...p.seat,dx:0,dy:-1,rest:true};
  const d=length*progress, i=path.findIndex(v=>v.at>=d);
  const a=path[i-1],b=path[i],u=(d-a.at)/(b.at-a.at),sign=back?-1:1;
  return {x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u,dx:Math.sign(b.x-a.x)*sign,
    dy:Math.sign(b.y-a.y)*sign,step:Math.sin(d*.27),walk:true};
}

// Draw the architecture once. Pixel units are world-space, independent of camera zoom.
function paintDeck(deck) {
  const sheet=document.createElement("canvas");
  sheet.width=1420; sheet.height=deck.bottom-deck.top+200;
  const c=sheet.getContext("2d");
  c.translate(100,100-deck.top);
  let seed=2389;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const box=(x,y,w,h,fill)=>{c.fillStyle=fill;c.fillRect(x,y,w,h);};
  function light(x,y,r,col) {
    const g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,col);g.addColorStop(1,col.slice(0,7)+"00");box(x-r,y-r,2*r,2*r,g);
  }
  const steel="#7689a5",ice="#80edff",ink="#091024",hull="#344960";
  box(-100,deck.top-100,sheet.width,sheet.height,"#07091c");
  for(let i=0;i<190;i++) {
    const x=rand()*1420-100;
    light(x,725-x*.48+rand()*245-125,rand()*170+34,rand()<.5?"#b51bc71e":"#425cff31");
  }
  for(let i=0;i<4700;i++) {
    const x=Math.floor(rand()*1420)-100,y=Math.floor(rand()*sheet.height)+deck.top-100;
    if (i%85===0) { light(x,y,12,"#76adff9a");box(x-3,y,7,1,"#c7ecff");box(x,y-3,1,7,"#c7ecff"); }
    box(x,y,i%12?1:2,i%12?1:2,["#7781c5","#dedaff","#858dfc80","#a5a7e64f"][i%4]);
  }
  function planet(x,y,r) {
    light(x,y,r*1.5,"#317fffcc");
    c.save();c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.clip();
    box(x-r,y-r,2*r,2*r,"#3878bd");
    for(let i=0;i<480;i++)box(x-r+rand()*r*2,y-r+rand()*r*2,rand()*24,2+rand()*4,i%4?"#74d3ff50":"#95ffd483");
    const g=c.createRadialGradient(x-14,y+10,0,x-14,y+10,r+18);
    for(const [stop,col] of [[0,"#0b0c21"],[.7,"#131339fc"],[.94,"#3847b552"],[1,"#d7ffff"]])g.addColorStop(stop,col);
    box(x-r,y-r,2*r,2*r,g);c.restore();
  }
  planet(310,278,71);planet(918,608,43);
  function plate(x,y,w,h,k,fill) {
    c.beginPath();c.moveTo(x+k,y);
    for(const [u,v] of [[w-k,0],[w,k],[w,h-k],[w-k,h],[k,h],[0,h-k],[0,k]])c.lineTo(x+u,y+v);
    c.closePath();c.fillStyle=fill;c.fill();
  }
  function grid(x,y,w,h,wood) {
    const dy=wood?17:29,dx=wood?94:29;
    box(x,y,w,h,wood?"#512932":"#152034");
    for(let j=0;j<h;j+=dy)for(let i=j%2&&wood?-47:0;i<w;i+=dx) {
      const u=x+i,v=y+j;
      box(u+1,v+1,dx-2,dy-2,wood?["#975334","#a05d3d","#88472f"][Math.floor(rand()*3)]:
        ["#32415c","#384b65","#364861"][Math.floor(rand()*3)]);
      box(u+1,v+1,dx-2,1,wood?"#d68953":"#526989");
      box(u+2,v+2,1,dy-4,"#ffffff15");
      box(u+2,v+dy-3,dx-4,1,"#0b122b50");
      box(u+3,v+3,2,2,"#1b1b2e80");
      if(wood)for(let k=0;k<6;k++)box(u+3+rand()*54,v+3+rand()*12,32,1,"#4a172022");
    }
  }
  function plant(x,y) {
    box(x-9,y-4,19,7,ink);box(x-7,y-10,14,11,"#97849a");box(x-9,y-11,18,4,"#d6bec0");
    for(let i=0;i<9;i++){
      const a=x-11+Math.floor(rand()*17),b=y-16-Math.floor(rand()*15);
      box(a,b,6,y-b-10,"#15634f");box(a,b,5,8,"#40ad68");box(a+1,b,3,4,"#a3ee70");
    }
  }
  function desk(x,y,col) {
    box(x-26,y-12,52,21,ink);box(x-24,y-5,48,11,hull);box(x-24,y-13,48,14,steel);
    box(x-22,y-12,44,11,"#52617b");box(x-9,y-5,18,4,"#b0bfd2");
    box(x-17,y-30,34,23,ink);box(x-15,y-28,30,18,"#10314d");box(x-15,y-28,30,2,col);
    for(let i=0;i<4;i++)box(x-12,y-24+3*i,Math.round(rand()*18)+3,1,col);
    box(x+16,y+3,5,2,ice);light(x,y-16,34,col+"49");
  }
  function sofa(x,y,count,col) {
    plate(x-4,y-3,count*22+8,30,5,ink);
    for(let i=0;i<count;i++) {
      box(x+i*22,y,21,22,col);box(x+i*22+1,y,19,3,"#ffffff55");
      box(x+i*22,y+9,21,3,"#19163873");box(x+i*22,y+19,21,4,"#14174c88");
    }
    for(const u of [x-3,x+count*22-3])box(u,y+5,6,16,col);
  }
  function lounge(x,y) {
    // Back bar, stools, two arcade cabinets, a sofa, coffee table and pool table.
    c.save();c.translate(x+20,y);c.scale(.8,1);c.translate(-x,-y);
    box(x-102,y-111,204,32,"#321a24"); box(x-100,y-108,200,23,"#673231");
    for(let i=0;i<21;i++) {
      const u=x-93+i*9,v=y-92-Math.round(rand()*8);
      box(u,v,5,6,[ice,"#a6ed8a","#ffc15b","#ee7bb0"][i%4]);box(u+1,v-4,3,4,"#f8dcad");
    }
    box(x-109,y-89,218,19,"#582231");box(x-110,y-89,220,10,"#e88947");box(x-108,y-88,216,3,"#ffcd76");
    for(let i=-2;i<3;i++) {
      const u=x+i*38;
      box(u-7,y-62,14,10,ink);plate(u-10,y-69,20,13,4,"#ffd18a");plate(u-9,y-67,18,10,3,"#da683d");
      light(u,y-87,51,"#ffb02663");
    }
    c.restore();
    for(let i=0;i<2;i++){
      const u=x-123+i*29;box(u,y-110,26,47,ink);box(u+3,y-107,20,6,i?ice:"#fe659d");
      box(u+4,y-97,18,14,"#385790");box(u+7,y-93,6,6,"#ffd86b");box(u+2,y-80,22,5,steel);box(u+5,y-80,4,3,"#ff4162");
    }
    plant(x+177,y-72);plant(x-176,y+106);
    box(x-114,y+65,110,58,"#6f203a");box(x-111,y+68,104,52,"#d56a57");box(x-109,y+70,100,48,"#952e45");
    sofa(x-103,y+97,4,"#517bde");
    plate(x-90,y+73,62,19,4,ink);box(x-88,y+73,58,13,"#9ed8eb");box(x-77,y+68,7,10,"#ffcf75");
    plate(x+25,y+70,87,44,5,"#3e2631");box(x+29,y+73,79,34,"#207253");box(x+32,y+76,73,28,"#229369");
    for(let i=0;i<6;i++)box(x+43+rand()*50,y+80+rand()*20,4,4,["#ffcf46","#fff2fa","#fe535f"][i%3]);
    plant(x+177,y+107);
  }
  function bay(r) {
    const {x,y,w,h,i}=r,X=x-w/2,Y=y-h/2,wood=i<0,col=wood?"#ffdc79":suits[i%suits.length];
    for(const [pad,dy,fill] of [[6,20,ink],[4,17,"#233147"],[3,9,"#455a74"],[4,0,"#90a5be"],[1,0,ink],[-3,0,hull]])
      plate(X-pad,Y-pad+dy,w+pad*2,h+pad*2,26,fill);
    for(let u=X+28;u<X+w-44;u+=36){
      box(u,Y+h+4,32,13,ink);box(u+2,Y+h+5,28,7,hull);box(u+3,Y+h+5,26,2,steel);box(u+33,Y+h+5,2,10,"#f3974e");
    }
    c.save();plate(X+7,Y+18,w-14,h-26,17,ink);c.clip();grid(X+7,Y+18,w-14,h-26,wood);c.restore();
    for(let u=X+25;u<X+w-49;u+=29){
      box(u,Y+3,27,21,ink);box(u+2,Y+4,23,17,hull);box(u+3,Y+4,21,3,steel);
      box(u+5,Y+10,17,7,"#16263e");box(u+7,Y+12,12,2,"#3c5772");
    }
    for(const u of [X+23,X+w-35]){
      box(u,Y+21,13,4,"#ffde85");light(u+6,Y+27,44,"#ffbd558c");
      box(u,Y+h-5,13,3,col); light(u+6,Y+h,21,col+"82");
    }
    if(wood) {
      light(x-10,y-71,169,"#ffad475c");lounge(x,y);
    }
    else {
      desk(x-62,Y+57,col);desk(x+62,Y+57,i%2?ice:col);
      plant(X+23,Y+h-19);
      if(i%3===0)sofa(x+36,Y+h-38,3,"#74529b");
      else if(i%3===1)desk(x+67,Y+h-15,"#ffd677");
      else for(let u=x+42;u<x+93;u+=19) {
        box(u,Y+h-48,18,35,ink);
        for(let l=0;l<5;l++) {box(u+2,Y+h-46+l*6,14,5,hull);box(u+4,Y+h-45+l*6,5,2,l%2?ice:col);}
      }
      if(i%2===0)plant(X+w-24,Y+61);
      // Equipment lockers, footlights and recessed service grilles.
      for(const u of [X+6,X+w-12])for(const v of [Y+30,Y+h-55]) {
        box(u,v,6,22,ink);box(u+1,v+2,4,18,steel);box(u+1,v+6,4,10,col);
      }
      for(let n=0;n<6;n++)box(X+45,Y+h-29+n*3,24,2,"#121f31");
      for(let n=0;n<2;n++){
        const u=X+28+n*(w-56);
        c.beginPath();c.moveTo(u-5,Y+25);c.lineTo(u+5,Y+25);
        c.lineTo(u+24,Y+85);c.lineTo(u-24,Y+85);c.closePath();
        const shine=c.createLinearGradient(u,Y+25,u,Y+85);
        shine.addColorStop(0,"#ffdc8885");shine.addColorStop(1,"#ffb66300");
        c.fillStyle=shine;c.fill();
      }
    }
  }
  for(const room of [deck.hub,...deck.rooms])bay(room);
  for(const [r,p] of deck.links) {
    const vert=r.y!==p.y,sign=vert?Math.sign(p.y-r.y):Math.sign(p.x-r.x);
    const len=vert?Math.abs(r.y-p.y)-(p.h+r.h)/2:Math.abs(r.x-p.x)-(p.w+r.w)/2;
    c.save();c.translate(vert?r.x:r.x+sign*r.w/2,vert?r.y+sign*r.h/2:r.y);
    if(vert)c.rotate(Math.PI/2);c.scale(sign,1);
    box(-8,-33,len+16,66,ink);box(-6,-30,len+12,60,steel);
    c.save();box(-6,-24,len+12,48,ink);c.beginPath();c.rect(-6,-24,len+12,48);c.clip();grid(-6,-24,len+12,48,false);c.restore();
    for(const side of [-1,1]) {
      box(-7,side*26-2,len+14,5,hull);box(0,side*21,len,1,"#93daff");
      for(let u=6;u<len-4;u+=22)box(u,side*26-1,11,2,"#a8dcff");
    }
    for(const u of [0,len]) {
      for(let j=-20;j<21;j+=5)box(u-7,j,14,2,"#91d7ff83");
      box(u-3,-24,6,48,"#39bbff87");box(u,-24,2,48,ice);light(u,0,40,"#35dfff75");
      for(const v of [-24,24]){box(u-8,v-5,16,10,ink);box(u-6,v-3,12,6,ice);}
    }
    c.restore();
  }
  return sheet;
}

// Body parts move in opposition. Facing away hides the face and shows the jacket stripe.
function drawPerson(c,p,t) {
  const {x,y,dx,dy,walk,step,talk}=p.pos;
  const ink="#11152d", white="#fff3d6", hue=p.color;
  const skin=["#d28b62","#ffc795","#9f5e46","#ffdaa8","#bf7651"][p.n%5];
  const hair=["#342237","#ab5037","#283554","#f8c361","#873268","#362944","#d8e2fd"][p.n%7];
  const foot=walk?Math.round(step*4):0, hand=walk?-foot:0;
  const speaking=talk>=0 && (talk<1.8)===(dx>0);
  c.save();c.translate(Math.round(x),Math.round(y));
  const b=(u,v,w,h,f)=>{c.fillStyle=f;c.fillRect(u,v,w,h);};
  b(-10,-3,20,5,"#07081383");b(-7,1,14,2,"#07081355");
  if(dx<0)c.scale(-1,1);
  for(const side of [-1,1]) {
    const u=(dx?side*foot:side*3)-2,v=(!dx?side*foot*.55:Math.min(0,side*foot*.65))|0;
    b(u-1,-10,6,9+v,ink);b(u,-9,4,6+v,"#34426a");b(u,-3+v,5,2,white);
  }
  c.translate(0,walk?-Math.round(Math.abs(step)*2):Math.round(Math.sin(t*3+p.n)*.65));
  b(-7,-19,14,12,ink);b(-6,-18,12,9,hue);b(-6,-11,12,2,"#101e497a");
  b(-5,-17,10,2,dy<0?white:"#ffffff55");
  if(dy>=0)b(dx?3:-1,-16,2,7,ink);
  for(const side of [-1,1]) {
    const wave=speaking&&side===1;
    const u=wave?10:dx?side*hand-2:side*7-2,v=wave?-23+Math.round(Math.sin(t*13)*2):-16+(dx?0:(side*hand/2|0));
    b(u-1,v-1,6,9,ink);b(u,v,4,5,hue);b(u,v+5,4,3,skin);
    if(wave)b(6,-18,5,4,hue);
  }
  b(-8,-31,16,12,ink);b(-6,-33,12,16,ink);b(-6,-29,13,10,skin);
  if(dy>=0) {
    b(dx?4:-4,-25,2,3,ink);if(!dx)b(3,-25,2,3,ink);
    b(dx?6:-1,-21,3,1,"#984550");
  }
  b(-7,-31,14,5,hair);b(-5,-33,10,4,hair);b(-7,-28,dx?6:3,7,hair);
  if(dy<0)b(-7,-28,14,8,hair);
  b(-5,-31,8,2,"#ffffff4a");b(-4,-28,5,3,hair);
  if(p.n%4===0){b(-10,-36,8,8,hair);b(-8,-31,4,3,hue);}
  if(p.n%4===1){b(-8,-33,15,5,hue);b(-7,-29,dx?18:15,2,hue);}
  if(p.n%4===2){b(-8,-28,4,13,hair);b(-9,-26,4,6,hue);}
  if(p.n%4===3){b(-6,-34,10,2,white);b(-9,-29,5,7,hue);b(-8,-27,3,3,white);}
  if(speaking) {
    b(-9,-52,26,14,ink);b(-7,-50,22,10,white);b(0,-41,5,4,white);
    for(let k=0;k<3;k++)b(-4+6*k,-46+(Math.floor(t*6)%3===k?-2:0),3,3,ink);
  }
  if(talk>=0&&dx>0) {
    const f=Math.min(1,Math.max(0,(talk-1.2)/1.3)),u=10+Math.round(22*f),v=-17-Math.round(12*Math.sin(f*Math.PI));
    b(u-2,v-2,11,9,ink);b(u,v,7,5,"#ffcc65");b(u+1,v,5,2,white);
  }
  c.restore();
}

function mountFloor(area) {
  const deck=buildDeck(), {hub,rooms,crew}=deck, art=paintDeck(deck);
  const b=business(), heading=b?name(b):"Pyrex HQ";
  const options=b?crew.map(p=>p.a.name+" · "+p.r.title):rooms.map(r=>r.title);
  area.innerHTML='<div class="nx-tools"><strong>'+esc(heading)+'</strong>'+
    '<select aria-label="'+(b?"Follow agent":"Enter business")+'"><option value="">'+(b?"Follow agent":"Enter business")+'</option>'+
    options.map((s,i)=>'<option value="'+i+'">'+esc(s)+'</option>').join("")+'</select>'+
    '<button type="button" aria-label="Zoom out">−</button><button type="button" aria-label="Zoom in">+</button>'+
    '<button type="button">Fit</button><button type="button">Home</button><button type="button"></button></div>'+
    '<div class="nx-station"><canvas tabindex="0" aria-label="Office. Drag or use arrows to pan. Use the list above to select."></canvas></div>'+
    '<div class="nx-key"><span>Drag to pan · '+(b?"Select a person to follow":"Select a room to enter")+'</span><span>Ambient animation · Job totals below</span></div>';
  const canvas=area.querySelector("canvas"), c=canvas.getContext("2d",{alpha:false});
  const list=area.querySelector("select"),[minus,plus,fit,home,pause]=area.querySelectorAll("button");
  let w=0,h=0,z=1,cx=610,cy=450,track=null,hover=null,drag=null;
  let raf=0,clock=0,prev=0,layout="home";
  const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
  function resize() {
    w=canvas.clientWidth;h=canvas.clientHeight;
    const density=Math.min(devicePixelRatio||1,2);
    canvas.width=Math.round(w*density);canvas.height=Math.round(h*density);
    c.setTransform(density,0,0,density,0,0);
    c.imageSmoothingEnabled=false;
    if(layout==="fit") fitAll();
    else if(layout==="home") center();
    else draw();
  }
  function release() {track=null;list.value="";layout="manual";}
  function center() {
    release();layout="home";cx=610;cy=450;z=clamp(w/960,.69,1.5);draw();
  }
  function fitAll() {
    release();layout="fit";cx=610;cy=(deck.bottom+deck.top)/2;
    z=Math.max(.1,Math.min(w/1220,h/(deck.bottom-deck.top)));draw();
  }
  function zoom(factor) {layout="manual";z=clamp(z*factor,.3,2.75);draw();}
  function tag(text,x,y,color,size=12,max=260) {
    c.font="bold "+size+"px monospace";c.textAlign="center";c.textBaseline="middle";
    const width=Math.ceil(Math.min(max,c.measureText(text).width))+16;
    x=Math.round(clamp(x,width/2,w-width/2));y=Math.round(y);
    c.fillStyle="#060d1ded";c.fillRect(x-width/2,y-10,width,20);
    c.fillStyle=color;c.fillRect(x-width/2,y-10,2,20);c.fillText(text,x,y+1,max);
  }
  const sx=x=>(x-cx)*z+w/2,sy=y=>(y-cy)*z+h/2;
  function draw() {
    if(!w||!h)return;
    for(const p of crew) p.pos=pose(p,clock);
    if(track){cx=track.pos.x;cy=track.pos.y-23;}
    cx=clamp(cx,Math.min(w/2/z,610),Math.max(1220-w/2/z,610));
    const mid=(deck.top+deck.bottom)/2;
    cy=clamp(cy,Math.min(deck.top+h/2/z,mid),Math.max(deck.bottom-h/2/z,mid));
    c.fillStyle="#07091c";c.fillRect(0,0,w,h);
    c.save();c.translate(Math.round(sx(0)),Math.round(sy(0)));c.scale(z,z);
    c.drawImage(art,-100,deck.top-100);
    for(const [r,parent] of deck.links){
      const vert=r.y!==parent.y;
      const s=vert?Math.sign(parent.y-r.y):Math.sign(parent.x-r.x);
      const u=vert?r.x:r.x+s*r.w/2,v=vert?r.y+s*r.h/2:r.y;
      const len=vert?Math.abs(parent.y-r.y)-(r.h+parent.h)/2:Math.abs(parent.x-r.x)-(r.w+parent.w)/2;
      for(const side of [-1,1]) {
        const a=Math.floor((clock*.55+r.i*.23)%1*len);
        c.fillStyle="#bcfaff";c.fillRect(u+(vert?side*26:a*s)-2,v+(vert?a*s:side*26)-2,5,5);
      }
    }
    for(const p of [...crew].sort((a,b)=>a.pos.y-b.pos.y)) {
      if(p===track||p===hover) {
        c.strokeStyle=p.color;c.lineWidth=2;c.beginPath();c.ellipse(p.pos.x,p.pos.y,15,6,0,0,Math.PI*2);c.stroke();
      }
      drawPerson(c,p,clock);
    }
    c.restore();
    for(const r of [hub,...rooms]) {
      const x=sx(r.x),y=sy(r.y-r.h/2+10),limit=r.w*z-22;
      if(x<0||x>w||y<-12||y>h+12)continue;
      const title=r.title.split(" (")[0].toUpperCase();
      tag(title,x,y,r===hover?"#88ffeb":"#ffdb8e",z<.65?10:13,limit);
      if(r.notice)tag(r.notice,x,y+21,r.wait?"#ffc353":"#70faca",11,limit);
    }
    for(const p of crew) {
      if(!p.active && p!==hover && p!==track)continue;
      const x=sx(p.pos.x),y=sy(p.pos.y);
      if(x<-4||x>w+4||y<0||y>h+45)continue;
      tag(p.a.name+(p.active?" · "+p.active:""),x,Math.max(12,y-(p.pos.talk>=0?57:39)*z-10),p.active==="WAIT"?"#ffbc65":p.color);
    }
  }
  function tick(now) {
    raf=0;
    if(document.hidden||frozen||!canvas.isConnected||!open())return;
    if(!prev||now-prev>=32) {
      if(prev)clock+=Math.min(100,now-prev)/1000;
      prev=now;draw();
    }
    raf=requestAnimationFrame(tick);
  }
  function animate() {
    cancelAnimationFrame(raf);prev=0;pause.textContent=frozen?"Resume":"Pause";
    if(!document.hidden&&!frozen)raf=requestAnimationFrame(tick);
  }
  function report(ok) {
    function status(items){
      const waiting=items.filter(j=>j.status==="waiting-approval").length;
      const busy=items.filter(j=>j.status==="running").length;
      return {wait:waiting,notice:[busy&&busy+" RUN",waiting&&waiting+" WAIT"].filter(Boolean).join(" · ")};
    }
    for(const r of rooms) Object.assign(r,status(runs.filter(j=>b?j.department===r.title:j.repo===groups[r.i].key)));
    if(b)Object.assign(hub,status(runs));
    for(const p of crew){
      const s=status(runs.filter(j=>b&&j.department===p.r.title&&j.agent===p.a.name));
      p.active=s.wait?"WAIT":s.notice?"RUN":"";
    }
    area.querySelector(".nx-key span:last-child").textContent=!crew.length?"No mapped roles":
      ok?"Ambient motion · Reported jobs marked RUN / WAIT":"Ambient motion · Job feed unavailable";
    draw();
  }
  function choose(p) {
    if(!p)return;
    if(!b) {root.querySelector('[data-nx="biz:'+(p.r||p).i+'"]').click();return;}
    if(!p.a){release();cx=p.x;cy=p.y;z=Math.max(1.45,z);draw();return;}
    track=p;layout="manual";list.value=String(p.n);
    dep=p.r.i;selected=p.k;z=Math.max(z,1.45);inspect();draw();
  }
  function hit(e) {
    const rect=canvas.getBoundingClientRect();
    const x=cx+(e.clientX-rect.left-w/2)/z,y=cy+(e.clientY-rect.top-h/2)/z;
    return crew.filter(p=>Math.abs(p.pos.x-x)<16 && Math.abs(p.pos.y-17-y)<22)
      .sort((a,b)=>b.pos.y-a.pos.y)[0]||rooms.find(r=>Math.abs(r.x-x)<r.w/2&&Math.abs(r.y-y)<r.h/2);
  }
  canvas.onpointerdown=e=>{
    if(e.button!==0)return;
    canvas.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,cx,cy,target:hit(e)};
  };
  canvas.onpointermove=e=>{
    if(drag){
      const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
      if(Math.hypot(dx,dy)>4||drag.moved) {
        release();drag.moved=true;hover=null;cx=drag.cx-dx/z;cy=drag.cy-dy/z;
        canvas.style.cursor="grabbing";draw();
      }
    } else {
      hover=hit(e);canvas.style.cursor=hover?"pointer":"grab";if(frozen)draw();
    }
  };
  canvas.onpointerleave=()=>{hover=null;if(frozen)draw();};
  canvas.onpointerup=()=>{const d=drag;drag=null;hover=null;canvas.style.cursor="grab";if(d&&!d.moved)choose(d.target);};
  canvas.onlostpointercapture=()=>{drag=null;};
  canvas.onkeydown=e=>{
    const dir={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if(!dir)return;
    e.preventDefault();release();cx+=dir[0]*70/z;cy+=dir[1]*70/z;draw();
  };
  list.onchange=()=>{if(list.value==="")center();else choose((b?crew:rooms)[Number(list.value)]);};
  minus.onclick=()=>zoom(.8);plus.onclick=()=>zoom(1.25);fit.onclick=fitAll;home.onclick=center;
  pause.onclick=()=>{frozen=!frozen;animate();};
  const observer=new ResizeObserver(resize);observer.observe(canvas);
  document.addEventListener("visibilitychange",animate);
  resize();animate();
  return {report,dispose(){
    cancelAnimationFrame(raf);observer.disconnect();document.removeEventListener("visibilitychange",animate);
  }};
}
