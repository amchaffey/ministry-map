import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import * as d3 from "d3";

const TIERS = {
  dgroup: { label: "D-Group", order: 0 },
  invest: { label: "Invest", desc: "Committed attenders", order: 1 },
  involve: { label: "Involve", desc: "Have attended", order: 2 },
  invite: { label: "Invite", desc: "Want to invite", order: 3 },
  intercede: { label: "Intercede", desc: "Praying for", order: 4 },
};

const CONN_COLORS = ["#c0bbb4","#82b5a0","#4a9e6e","#d4a03a","#cf6a3a","#c94545"];
const connColor = (n) => CONN_COLORS[Math.min(n, CONN_COLORS.length - 1)];

let _id = 300;
const mkId = () => String(++_id);
const now = new Date();
const monthKey = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}`;
const monthLabel = now.toLocaleDateString("en-US",{month:"long",year:"numeric"});

const SEED_GROUPS = [
  {id:"g1",name:"Jake's Group",gender:"guys"},{id:"g2",name:"Tyler's Group",gender:"guys"},{id:"g3",name:"Nick's Group",gender:"guys"},
  {id:"g4",name:"Anna's Group",gender:"ladies"},{id:"g5",name:"Laura's Group",gender:"ladies"},{id:"g6",name:"Kiley's Group",gender:"ladies"},
];
const SEED = [
  ["Jake","guys","dgroup","g1"],["Ben R","guys","dgroup","g1"],["Isaac","guys","dgroup","g1"],
  ["Tyler","guys","dgroup","g2"],["Jacob R","guys","dgroup","g2"],["Anthony","guys","dgroup","g2"],
  ["Nick","guys","dgroup","g3"],["Ben M","guys","dgroup","g3"],["Jackson","guys","dgroup","g3"],
  ["Ian","guys","invest"],["Nemo","guys","invest"],["Pete","guys","invest"],["Noah S","guys","invest"],["Jamie","guys","invest"],["Brandon","guys","invest"],["Titus","guys","invest"],["Will","guys","invest"],
  ["Xander","guys","involve"],["Stephen","guys","involve"],["Andrew","guys","involve"],["Paul","guys","involve"],["JP","guys","involve"],["Mitchell","guys","involve"],
  ["Michael","guys","invite"],["Devin","guys","invite"],["Rees","guys","invite"],["Bryan","guys","invite"],["Allen","guys","invite"],["Josh","guys","invite"],["Christopher","guys","invite"],["Austin","guys","invite"],
  ["Matt","guys","intercede"],["Tim","guys","intercede"],["Spencer","guys","intercede"],["Brandon R","guys","intercede"],["Ray","guys","intercede"],["Sam","guys","intercede"],
  ["Anna","ladies","dgroup","g4"],["Riley","ladies","dgroup","g4"],["Kate","ladies","dgroup","g4"],["Aubrey","ladies","dgroup","g4"],
  ["Laura","ladies","dgroup","g5"],["Hannah","ladies","dgroup","g5"],["Etheny","ladies","dgroup","g5"],
  ["Kiley","ladies","dgroup","g6"],["Lyndsey","ladies","dgroup","g6"],["Evania","ladies","dgroup","g6"],["Emily","ladies","dgroup","g6"],
  ["Caelan","ladies","invest"],["Angela","ladies","invest"],["Kat","ladies","invest"],["Kylin","ladies","invest"],["Alissa","ladies","invest"],
  ["Kyra","ladies","invite"],["Alyssa G","ladies","invite"],["Katie","ladies","invite"],
  ["Kayra","ladies","intercede"],["Avery","ladies","intercede"],["Adrianna","ladies","intercede"],["Chloe","ladies","intercede"],["Kelly","ladies","intercede"],["Leah","ladies","intercede"],["Gloria","ladies","intercede"],
].map((r,i) => ({id:String(i+1),name:r[0],gender:r[1],tier:r[2],groupId:r[3]||"",description:""}));

const SK = "ministry-map-v2";
async function load() { try { const r = await window.storage.get(SK); return r ? JSON.parse(r.value) : null; } catch { return null; } }
async function save(d) { try { await window.storage.set(SK, JSON.stringify(d)); } catch {} }

const GuyIcon = ({color}) => (
  <g>
    <circle cy={-11} r={5} fill={color}/>
    <rect x={-5.5} y={-5} width={11} height={6} rx={2.5} fill={color}/>
    <rect x={-4} y={1.5} width={3.2} height={7} rx={1.2} fill={color}/>
    <rect x={0.8} y={1.5} width={3.2} height={7} rx={1.2} fill={color}/>
  </g>
);
const GalIcon = ({color}) => (
  <g>
    <circle cy={-11} r={5} fill={color}/>
    <path d="M-5,-5 C-5,-6.5 5,-6.5 5,-5 L6.5,5 Q0,7 -6.5,5 Z" fill={color}/>
  </g>
);

export default function App() {
  const [people, setPeople] = useState(SEED);
  const [groups, setGroups] = useState(SEED_GROUPS);
  const [connections, setConnections] = useState([]);
  const [actions, setActions] = useState([]);
  const [tab, setTab] = useState("map");
  const [loaded, setLoaded] = useState(false);
  const [genderFilter, setGenderFilter] = useState("all");
  const [connectMode, setConnectMode] = useState("established");
  const [selectedId, setSelectedId] = useState(null);
  const [editPerson, setEditPerson] = useState(null);
  const [showAddPerson, setShowAddPerson] = useState(false);
  const [showAddAction, setShowAddAction] = useState(false);
  const [showGroupMgr, setShowGroupMgr] = useState(false);
  const [actionForm, setActionForm] = useState({personId:"",text:"",dueDate:""});
  const [personForm, setPersonForm] = useState({name:"",gender:"guys",tier:"invest",description:"",groupId:""});
  const [searchTerm, setSearchTerm] = useState("");
  const [tierFilter, setTierFilter] = useState("all");
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupGender, setNewGroupGender] = useState("guys");

  const svgWrap = useRef();
  const svgRef = useRef();
  const [svgW, setSvgW] = useState(900);

  useEffect(() => { load().then(d => { if(d){d.people&&setPeople(d.people);d.groups&&setGroups(d.groups);d.connections&&setConnections(d.connections);d.actions&&setActions(d.actions);} setLoaded(true); }); }, []);
  useEffect(() => { if(loaded) save({people,groups,connections,actions,monthKey}); }, [people,groups,connections,actions,loaded]);
  useEffect(() => {
    if(!svgWrap.current||tab!=="map") return;
    const ro = new ResizeObserver(()=>setSvgW(svgWrap.current.clientWidth||900));
    ro.observe(svgWrap.current);
    setSvgW(svgWrap.current.clientWidth||900);
    return ()=>ro.disconnect();
  }, [tab]);

  const cc = useCallback((pid) => connections.filter(c=>c.source===pid||c.target===pid).length, [connections]);

  const layout = useMemo(() => {
    const W = svgW;
    const PAD = 28;
    const PW = 68;
    const PH = 56;
    const filtered = people.filter(p => genderFilter==="all"||p.gender===genderFilter);
    const fGroups = groups.filter(g => genderFilter==="all"||g.gender===genderFilter);
    const pos = {};
    let y = 16;

    const dgPeople = filtered.filter(p => p.tier === "dgroup");
    if (fGroups.length > 0 && dgPeople.length > 0) {
      y += 24;
      const gap = 16;
      const availW = W - PAD*2;
      const boxW = Math.min(280, Math.max(150, (availW - gap*(fGroups.length-1)) / Math.max(1,fGroups.length)));
      let maxBoxH = 0;

      fGroups.forEach((grp, gi) => {
        const members = dgPeople.filter(p => p.groupId === grp.id);
        if(members.length===0) { pos[`__box_${grp.id}`]={x:PAD+gi*(boxW+gap),y,w:boxW,h:52,name:grp.name,empty:true}; maxBoxH=Math.max(maxBoxH,52); return; }
        const cols = Math.max(2, Math.min(3, Math.ceil(Math.sqrt(members.length))));
        const rows = Math.ceil(members.length / cols);
        const h = 30 + rows * PH + 8;
        maxBoxH = Math.max(maxBoxH, h);
        const boxX = PAD + gi * (boxW + gap);
        const cellW = (boxW - 20) / cols;
        members.forEach((p, pi) => {
          const col = pi % cols;
          const row = Math.floor(pi / cols);
          pos[p.id] = { x: boxX + 10 + cellW/2 + col * cellW, y: y + 34 + row * PH };
        });
        pos[`__box_${grp.id}`] = { x: boxX, y, w: boxW, h, name: grp.name };
      });

      const unassigned = dgPeople.filter(p => !p.groupId || !fGroups.find(g=>g.id===p.groupId));
      if (unassigned.length > 0) {
        const gi = fGroups.length;
        const boxX = PAD + gi * (boxW + gap);
        const cols = Math.max(2, Math.min(3, Math.ceil(Math.sqrt(unassigned.length))));
        const rows = Math.ceil(unassigned.length / cols);
        const h = 30 + rows * PH + 8;
        maxBoxH = Math.max(maxBoxH, h);
        const cellW = (boxW - 20) / cols;
        unassigned.forEach((p, pi) => {
          pos[p.id] = { x: boxX + 10 + cellW/2 + (pi%cols)*cellW, y: y + 34 + Math.floor(pi/cols)*PH };
        });
        pos["__box_unassigned"] = { x: boxX, y, w: boxW, h, name: "Unassigned" };
      }

      Object.keys(pos).filter(k=>k.startsWith("__box_")).forEach(k => { pos[k].h = maxBoxH; });
      y += maxBoxH + 24;
    }

    const LABEL_W = 90;
    ["invest","involve","invite","intercede"].forEach(tier => {
      const tp = filtered.filter(p => p.tier === tier);
      if (tp.length === 0 && tier !== "involve") return;
      const cols = Math.max(1, Math.floor((W - PAD*2 - LABEL_W) / PW));
      const rows = Math.max(1, Math.ceil(tp.length / cols));
      pos[`__tier_${tier}`] = { y, rows };
      tp.forEach((p, pi) => {
        pos[p.id] = { x: PAD + LABEL_W + (pi % cols) * PW + PW/2, y: y + 12 + Math.floor(pi / cols) * PH };
      });
      y += rows * PH + 26;
    });

    return { pos, height: y + 30 };
  }, [people, groups, genderFilter, svgW]);

  useEffect(() => {
    if (tab !== "map" || !svgRef.current) return;
    const svg = d3.select(svgRef.current);
    const g = svg.select(".pan-group");
    const zoom = d3.zoom().scaleExtent([0.35,2.5]).on("zoom", e => g.attr("transform", e.transform));
    svg.call(zoom);
    return () => svg.on(".zoom", null);
  }, [tab]);

  const handleNodeClick = (pid) => {
    if (selectedId && selectedId !== pid) {
      const exists = connections.find(c =>
        (c.source===selectedId&&c.target===pid)||(c.source===pid&&c.target===selectedId));
      if (!exists) setConnections(prev => [...prev, {id:mkId(),source:selectedId,target:pid,type:connectMode,monthKey}]);
      setSelectedId(null);
    } else {
      setSelectedId(pid===selectedId?null:pid);
    }
  };

  const removeConnection = (cid) => setConnections(prev => prev.filter(c => c.id !== cid));
  const addPerson = () => { if(!personForm.name.trim())return; setPeople(p=>[...p,{id:mkId(),...personForm}]); setPersonForm({name:"",gender:"guys",tier:"invest",description:"",groupId:""}); setShowAddPerson(false); };
  const updatePerson = () => { if(!editPerson)return; setPeople(p=>p.map(x=>x.id===editPerson.id?{...x,...personForm}:x)); setEditPerson(null); };
  const deletePerson = (id) => { setPeople(p=>p.filter(x=>x.id!==id)); setConnections(p=>p.filter(c=>c.source!==id&&c.target!==id)); setActions(p=>p.filter(a=>a.personId!==id)); };
  const addAction = () => { if(!actionForm.text.trim())return; setActions(p=>[...p,{id:mkId(),...actionForm,status:"open",createdAt:new Date().toISOString()}]); setActionForm({personId:"",text:"",dueDate:""}); setShowAddAction(false); };
  const toggleAction = id => setActions(p=>p.map(a=>a.id===id?{...a,status:a.status==="open"?"done":"open"}:a));
  const deleteAction = id => setActions(p=>p.filter(a=>a.id!==id));
  const addGroup = () => { if(!newGroupName.trim())return; setGroups(g=>[...g,{id:mkId(),name:newGroupName,gender:newGroupGender}]); setNewGroupName(""); };
  const removeGroup = (gid) => { setGroups(g=>g.filter(x=>x.id!==gid)); setPeople(p=>p.map(x=>x.groupId===gid?{...x,groupId:""}:x)); };

  const selectedPerson = people.find(p=>p.id===selectedId);
  const selectedConns = connections.filter(c=>c.source===selectedId||c.target===selectedId);
  const fPeople = people.filter(p=>genderFilter==="all"||p.gender===genderFilter);
  const fConns = connections.filter(c=>layout.pos[c.source]&&layout.pos[c.target]);
  const unconnected = people.filter(p=>cc(p.id)===0&&p.tier!=="intercede");
  const peopleSorted = [...people].filter(p=>{
    if(tierFilter!=="all"&&p.tier!==tierFilter) return false;
    if(genderFilter!=="all"&&p.gender!==genderFilter) return false;
    if(searchTerm&&!p.name.toLowerCase().includes(searchTerm.toLowerCase())) return false;
    return true;
  }).sort((a,b)=>(TIERS[a.tier]?.order||0)-(TIERS[b.tier]?.order||0));

  const ist={width:"100%",padding:"8px 12px",border:"1px solid #ddd",borderRadius:8,fontSize:14,fontFamily:"'DM Sans',sans-serif",marginBottom:12,boxSizing:"border-box"};
  const sst={...ist,background:"#fff"};
  const bp={padding:"8px 20px",background:"#2d6a5a",color:"#fff",border:"none",borderRadius:8,fontSize:14,cursor:"pointer",fontFamily:"'DM Sans',sans-serif"};
  const bs={...bp,background:"#e8e4df",color:"#3a3530"};

  const Modal = ({title,onClose,children}) => (
    <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.35)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:50}} onClick={onClose}>
      <div style={{background:"#fff",borderRadius:12,padding:24,width:"92%",maxWidth:440,maxHeight:"85vh",overflow:"auto",boxShadow:"0 20px 60px rgba(0,0,0,0.2)"}} onClick={e=>e.stopPropagation()}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:16}}>
          <h3 style={{margin:0,fontSize:18,fontFamily:"'Newsreader',serif",color:"#2a2520"}}>{title}</h3>
          <button onClick={onClose} style={{background:"none",border:"none",fontSize:20,cursor:"pointer",color:"#888"}}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );

  const PersonFormFields = () => (
    <>
      <input placeholder="Name" value={personForm.name} onChange={e=>setPersonForm(f=>({...f,name:e.target.value}))} style={ist}/>
      <div style={{display:"flex",gap:8}}>
        <select value={personForm.gender} onChange={e=>setPersonForm(f=>({...f,gender:e.target.value,groupId:""}))} style={{...sst,flex:1}}><option value="guys">Guys</option><option value="ladies">Ladies</option></select>
        <select value={personForm.tier} onChange={e=>setPersonForm(f=>({...f,tier:e.target.value,groupId:e.target.value!=="dgroup"?"":f.groupId}))} style={{...sst,flex:1}}>{Object.entries(TIERS).map(([k,v])=><option key={k} value={k}>{v.label}</option>)}</select>
      </div>
      {personForm.tier==="dgroup" && (
        <select value={personForm.groupId} onChange={e=>setPersonForm(f=>({...f,groupId:e.target.value}))} style={sst}>
          <option value="">— Select D-Group —</option>
          {groups.filter(g=>g.gender===personForm.gender).map(g=><option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
      )}
      <textarea placeholder="Notes about this person (optional)" value={personForm.description} onChange={e=>setPersonForm(f=>({...f,description:e.target.value}))} style={{...ist,minHeight:56,resize:"vertical"}}/>
    </>
  );

  return (
    <div style={{fontFamily:"'DM Sans',sans-serif",background:"#faf8f5",minHeight:"100vh",color:"#2a2520"}}>
      <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600&family=Newsreader:ital,wght@0,400;0,600;1,400&display=swap" rel="stylesheet"/>

      <div style={{background:"#2d6a5a",color:"#fff",padding:"14px 24px",display:"flex",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:10}}>
        <div><h1 style={{margin:0,fontSize:21,fontFamily:"'Newsreader',serif",fontWeight:600,letterSpacing:"-0.02em"}}>Joy of Being — Ministry Map</h1><span style={{fontSize:12,opacity:0.7}}>{monthLabel}</span></div>
        <div style={{display:"flex",gap:6,alignItems:"center"}}>
          {["all","guys","ladies"].map(g=>(
            <button key={g} onClick={()=>setGenderFilter(g)} style={{padding:"3px 14px",borderRadius:20,border:"1px solid rgba(255,255,255,0.3)",background:genderFilter===g?"rgba(255,255,255,0.2)":"transparent",color:"#fff",fontSize:13,cursor:"pointer",fontFamily:"'DM Sans',sans-serif"}}>{g==="all"?"All":g[0].toUpperCase()+g.slice(1)}</button>
          ))}
        </div>
      </div>

      <div style={{display:"flex",gap:0,borderBottom:"2px solid #e8e4df",background:"#fff",flexWrap:"wrap"}}>
        {[["map","Ministry Map"],["people","People"],["actions","Actions"]].map(([k,l])=>(
          <button key={k} onClick={()=>setTab(k)} style={{padding:"11px 22px",border:"none",borderBottom:tab===k?"2px solid #2d6a5a":"2px solid transparent",background:"none",color:tab===k?"#2d6a5a":"#999",fontWeight:tab===k?600:400,fontSize:14,cursor:"pointer",fontFamily:"'DM Sans',sans-serif",marginBottom:-2}}>{l}</button>
        ))}
        <div style={{flex:1}}/>
        <div style={{padding:"8px 16px",fontSize:12,color:"#999",display:"flex",alignItems:"center",gap:10}}>{people.length} people · {connections.length} connections</div>
      </div>

      {/* ═══ MAP ═══ */}
      {tab==="map" && (
        <div style={{display:"flex",height:"calc(100vh - 126px)",overflow:"hidden"}}>
          <div ref={svgWrap} style={{flex:1,overflow:"hidden",position:"relative"}}>
            <div style={{position:"absolute",top:0,left:0,right:0,zIndex:5,padding:"8px 16px",background:"rgba(250,248,245,0.92)",borderBottom:"1px solid #eee",display:"flex",gap:10,alignItems:"center",flexWrap:"wrap",backdropFilter:"blur(6px)"}}>
              <span style={{fontSize:12,color:"#999"}}>Click a person → click another to connect</span>
              <div style={{display:"flex",gap:4,marginLeft:"auto"}}>
                {["established","planned"].map(m=>(
                  <button key={m} onClick={()=>setConnectMode(m)} style={{padding:"3px 12px",borderRadius:16,border:connectMode===m?"2px solid #2d6a5a":"1px solid #ccc",background:connectMode===m?"#e6f2ed":"#fff",color:connectMode===m?"#2d6a5a":"#777",fontSize:12,cursor:"pointer",fontFamily:"'DM Sans',sans-serif"}}>{m==="established"?"━ Established":"╌ Planned"}</button>
                ))}
              </div>
              <button onClick={()=>setShowGroupMgr(true)} style={{padding:"3px 12px",borderRadius:16,border:"1px solid #ccc",background:"#fff",fontSize:12,cursor:"pointer",color:"#666",fontFamily:"'DM Sans',sans-serif"}}>⚙ Groups</button>
            </div>

            <svg ref={svgRef} width={svgW} height={Math.max(520,layout.height)} style={{background:"#faf8f5",cursor:"grab"}}>
              <g className="pan-group">
                {/* connections */}
                {fConns.map((c,ci) => {
                  const s=layout.pos[c.source],t=layout.pos[c.target];
                  if(!s||!t) return null;
                  const mx=(s.x+t.x)/2, my=(s.y+t.y)/2;
                  const dx=t.x-s.x, dy=t.y-s.y, len=Math.sqrt(dx*dx+dy*dy)||1;
                  const off=20+(ci%4)*8;
                  const side=ci%2===0?1:-1;
                  const cpx=mx+(-dy/len)*off*side, cpy=my+(dx/len)*off*side;
                  const isSel=c.source===selectedId||c.target===selectedId;
                  return <path key={c.id} d={`M${s.x},${s.y} Q${cpx},${cpy} ${t.x},${t.y}`} fill="none"
                    stroke={isSel?"#2d6a5a":"#adb8b0"} strokeWidth={c.type==="planned"?1.2:2}
                    strokeDasharray={c.type==="planned"?"5,4":"none"} opacity={isSel?0.85:0.3}
                    style={{cursor:"pointer"}} onClick={e=>{e.stopPropagation();if(confirm("Remove this connection?"))removeConnection(c.id);}}/>;
                })}

                {/* d-group boxes */}
                {Object.keys(layout.pos).filter(k=>k.startsWith("__box_")).map(k=>{
                  const b=layout.pos[k];
                  return <g key={k}>
                    <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={10} fill="#fff" stroke="#d0cdc6" strokeWidth={1.2}/>
                    <text x={b.x+12} y={b.y+18} fontSize={11} fontWeight={600} fill={b.empty?"#ccc":"#777"} fontFamily="'DM Sans',sans-serif">{b.name}</text>
                  </g>;
                })}

                {/* tier labels */}
                {Object.keys(layout.pos).filter(k=>k.startsWith("__tier_")).map(k=>{
                  const tier=k.replace("__tier_",""), t=layout.pos[k];
                  return <g key={k}>
                    <line x1={28} x2={svgW-28} y1={t.y-6} y2={t.y-6} stroke="#e8e4de" strokeWidth={1}/>
                    <text x={32} y={t.y+14} fontSize={13} fontWeight={600} fill="#999" fontFamily="'DM Sans',sans-serif">{TIERS[tier]?.label}</text>
                    {TIERS[tier]?.desc && <text x={32} y={t.y+28} fontSize={9.5} fill="#c4c0ba" fontFamily="'DM Sans',sans-serif">{TIERS[tier].desc}</text>}
                  </g>;
                })}

                {/* d-groups heading */}
                {Object.keys(layout.pos).some(k=>k.startsWith("__box_")) && (
                  <text x={28} y={28} fontSize={10.5} fontWeight={600} fill="#b0aba3" fontFamily="'DM Sans',sans-serif" letterSpacing="0.1em">D-GROUPS</text>
                )}

                {/* person icons */}
                {fPeople.filter(p=>layout.pos[p.id]).map(p=>{
                  const {x,y}=layout.pos[p.id];
                  const n=cc(p.id);
                  const col=connColor(n);
                  const isSel=p.id===selectedId;
                  return <g key={p.id} transform={`translate(${x},${y})`} style={{cursor:"pointer"}}
                    onClick={e=>{e.stopPropagation();handleNodeClick(p.id);}}>
                    {isSel && <circle r={22} fill="none" stroke="#2d6a5a" strokeWidth={2} strokeDasharray="4,3" opacity={0.7}/>}
                    {p.gender==="guys"?<GuyIcon color={col}/>:<GalIcon color={col}/>}
                    <text y={19} textAnchor="middle" fontSize={10} fontFamily="'DM Sans',sans-serif" fill="#666" fontWeight={isSel?600:400}>{p.name}</text>
                    {n>0 && <text y={-19} textAnchor="middle" fontSize={8} fontWeight={700} fill={col}>{n}</text>}
                  </g>;
                })}
              </g>
            </svg>

            <div style={{position:"absolute",bottom:12,left:12,background:"rgba(255,255,255,0.93)",borderRadius:10,padding:"10px 14px",fontSize:11,boxShadow:"0 2px 10px rgba(0,0,0,0.08)",display:"flex",gap:10,alignItems:"center",flexWrap:"wrap"}}>
              <span style={{fontWeight:600,color:"#999",marginRight:2}}>Connections:</span>
              {CONN_COLORS.map((c,i)=>(
                <span key={i} style={{display:"flex",alignItems:"center",gap:3}}>
                  <span style={{width:10,height:10,borderRadius:5,background:c,display:"inline-block"}}/>{i===0?"0":i===CONN_COLORS.length-1?`${i}+`:String(i)}
                </span>
              ))}
            </div>
          </div>

          {selectedPerson ? (
            <div style={{width:250,background:"#fff",borderLeft:"1px solid #eee",padding:16,overflow:"auto",flexShrink:0}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10}}>
                <h3 style={{margin:0,fontSize:16,fontFamily:"'Newsreader',serif"}}>{selectedPerson.name}</h3>
                <button onClick={()=>setSelectedId(null)} style={{background:"none",border:"none",cursor:"pointer",color:"#888",fontSize:16}}>✕</button>
              </div>
              <div style={{fontSize:12,color:"#888",marginBottom:4}}>{TIERS[selectedPerson.tier]?.label}{selectedPerson.tier==="dgroup"&&selectedPerson.groupId?` · ${groups.find(g=>g.id===selectedPerson.groupId)?.name||""}`:""} · {selectedPerson.gender==="guys"?"Guys":"Ladies"}</div>
              {selectedPerson.description && <p style={{fontSize:12,color:"#666",margin:"6px 0",fontStyle:"italic"}}>{selectedPerson.description}</p>}
              <button onClick={()=>{setEditPerson(selectedPerson);setPersonForm({name:selectedPerson.name,gender:selectedPerson.gender,tier:selectedPerson.tier,description:selectedPerson.description,groupId:selectedPerson.groupId||""});}} style={{fontSize:12,color:"#4a7fb5",background:"none",border:"none",cursor:"pointer",padding:0,marginBottom:12}}>Edit details →</button>
              <div style={{fontSize:13,fontWeight:600,marginBottom:6}}>Connections ({selectedConns.length})</div>
              {selectedConns.length===0&&<div style={{fontSize:12,color:"#bbb"}}>None yet — click another person</div>}
              {selectedConns.map(c=>{const oid=c.source===selectedId?c.target:c.source;const o=people.find(p=>p.id===oid);return o?<div key={c.id} style={{fontSize:12,padding:"3px 0",display:"flex",justifyContent:"space-between",alignItems:"center"}}><span>{o.name}{c.type==="planned"?<span style={{color:"#bbb"}}> (planned)</span>:""}</span><button onClick={()=>removeConnection(c.id)} style={{background:"none",border:"none",cursor:"pointer",color:"#ccc",fontSize:14}}>×</button></div>:null;})}
              <div style={{fontSize:13,fontWeight:600,marginTop:14,marginBottom:6}}>Actions</div>
              {actions.filter(a=>a.personId===selectedId).length===0&&<div style={{fontSize:12,color:"#bbb"}}>No actions</div>}
              {actions.filter(a=>a.personId===selectedId).map(a=>(
                <div key={a.id} style={{fontSize:12,padding:"3px 0",display:"flex",gap:6,alignItems:"center"}}>
                  <input type="checkbox" checked={a.status==="done"} onChange={()=>toggleAction(a.id)} style={{accentColor:"#2d6a5a"}}/>
                  <span style={{textDecoration:a.status==="done"?"line-through":"none",color:a.status==="done"?"#aaa":"#333"}}>{a.text}</span>
                </div>
              ))}
            </div>
          ) : unconnected.length>0 ? (
            <div style={{width:220,background:"#fffaf3",borderLeft:"1px solid #f0e6d8",padding:16,overflow:"auto",flexShrink:0}}>
              <h4 style={{margin:"0 0 6px",fontSize:14,fontFamily:"'Newsreader',serif",color:"#c98a2e"}}>Not Yet Connected</h4>
              <p style={{fontSize:11,color:"#bbb",margin:"0 0 8px"}}>No connections this month (excl. Intercede)</p>
              {unconnected.sort((a,b)=>(TIERS[a.tier]?.order||0)-(TIERS[b.tier]?.order||0)).map(p=>(
                <div key={p.id} style={{fontSize:12,padding:"2px 0",display:"flex",alignItems:"center",gap:5,cursor:"pointer"}} onClick={()=>setSelectedId(p.id)}>
                  <span style={{fontSize:9}}>{p.gender==="guys"?"🧑":"👩"}</span>{p.name}
                  <span style={{fontSize:10,color:"#ccc",marginLeft:"auto"}}>{TIERS[p.tier]?.label}</span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      )}

      {/* ═══ PEOPLE ═══ */}
      {tab==="people" && (
        <div style={{padding:20,maxWidth:920,margin:"0 auto"}}>
          <div style={{display:"flex",gap:10,marginBottom:14,alignItems:"center",flexWrap:"wrap"}}>
            <input placeholder="Search…" value={searchTerm} onChange={e=>setSearchTerm(e.target.value)} style={{...ist,marginBottom:0,maxWidth:200}}/>
            <select value={tierFilter} onChange={e=>setTierFilter(e.target.value)} style={{...sst,marginBottom:0,maxWidth:150}}><option value="all">All Tiers</option>{Object.entries(TIERS).map(([k,v])=><option key={k} value={k}>{v.label}</option>)}</select>
            <div style={{flex:1}}/>
            <button onClick={()=>{setShowAddPerson(true);setPersonForm({name:"",gender:genderFilter==="all"?"guys":genderFilter,tier:"invest",description:"",groupId:""});}} style={bp}>+ Add Person</button>
          </div>
          <div style={{background:"#fff",borderRadius:10,overflow:"hidden",boxShadow:"0 1px 4px rgba(0,0,0,0.06)"}}>
            <table style={{width:"100%",borderCollapse:"collapse",fontSize:14}}>
              <thead><tr style={{background:"#f6f4f1",textAlign:"left"}}>
                <th style={{padding:"10px 14px",fontWeight:600}}>Name</th><th style={{padding:"10px 14px",fontWeight:600}}>Tier</th><th style={{padding:"10px 14px",fontWeight:600}}>Group</th><th style={{padding:"10px 14px",fontWeight:600,textAlign:"center"}}>Conn.</th><th style={{padding:"10px 14px",fontWeight:600}}>Notes</th><th style={{padding:"10px 14px"}}></th>
              </tr></thead>
              <tbody>{peopleSorted.map(p=>(
                <tr key={p.id} style={{borderTop:"1px solid #f0ede8"}}>
                  <td style={{padding:"9px 14px",fontWeight:500}}><span style={{fontSize:13,marginRight:4}}>{p.gender==="guys"?"🧑":"👩"}</span>{p.name}</td>
                  <td style={{padding:"9px 14px",fontSize:12}}>{TIERS[p.tier]?.label}</td>
                  <td style={{padding:"9px 14px",fontSize:12,color:"#888"}}>{p.tier==="dgroup"?(groups.find(g=>g.id===p.groupId)?.name||"—"):""}</td>
                  <td style={{padding:"9px 14px",textAlign:"center"}}><span style={{fontWeight:600,color:connColor(cc(p.id))}}>{cc(p.id)}</span></td>
                  <td style={{padding:"9px 14px",fontSize:12,color:"#888",maxWidth:180,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{p.description||"—"}</td>
                  <td style={{padding:"9px 14px",whiteSpace:"nowrap"}}>
                    <button onClick={()=>{setEditPerson(p);setPersonForm({name:p.name,gender:p.gender,tier:p.tier,description:p.description,groupId:p.groupId||""});}} style={{background:"none",border:"none",cursor:"pointer",color:"#4a7fb5",fontSize:13}}>Edit</button>
                    <button onClick={()=>{if(confirm(`Remove ${p.name}?`))deletePerson(p.id);}} style={{background:"none",border:"none",cursor:"pointer",color:"#c96b8b",fontSize:13,marginLeft:6}}>×</button>
                  </td>
                </tr>
              ))}</tbody>
            </table>
            {peopleSorted.length===0&&<div style={{padding:24,textAlign:"center",color:"#bbb"}}>No results.</div>}
          </div>
        </div>
      )}

      {/* ═══ ACTIONS ═══ */}
      {tab==="actions" && (
        <div style={{padding:20,maxWidth:700,margin:"0 auto"}}>
          <div style={{display:"flex",justifyContent:"space-between",marginBottom:14}}><h2 style={{margin:0,fontFamily:"'Newsreader',serif",fontSize:20}}>Action Items</h2><button onClick={()=>setShowAddAction(true)} style={bp}>+ Add Action</button></div>
          {actions.length===0&&<div style={{padding:40,textAlign:"center",color:"#bbb",background:"#fff",borderRadius:10}}>No action items yet.</div>}
          <div style={{display:"flex",flexDirection:"column",gap:8}}>
            {[...actions].sort((a,b)=>(a.status==="done"?1:0)-(b.status==="done"?1:0)).map(a=>{
              const person=people.find(p=>p.id===a.personId);
              return <div key={a.id} style={{background:"#fff",borderRadius:10,padding:"12px 16px",display:"flex",alignItems:"center",gap:12,boxShadow:"0 1px 3px rgba(0,0,0,0.05)",opacity:a.status==="done"?0.55:1}}>
                <input type="checkbox" checked={a.status==="done"} onChange={()=>toggleAction(a.id)} style={{width:18,height:18,accentColor:"#2d6a5a"}}/>
                <div style={{flex:1}}>
                  <div style={{fontWeight:500,textDecoration:a.status==="done"?"line-through":"none"}}>{a.text}</div>
                  <div style={{fontSize:12,color:"#999",marginTop:2}}>{person?<>{person.gender==="guys"?"🧑":"👩"} {person.name}</>:"Unlinked"}{a.dueDate&&<span style={{marginLeft:8}}>· Due {a.dueDate}</span>}</div>
                </div>
                <button onClick={()=>deleteAction(a.id)} style={{background:"none",border:"none",cursor:"pointer",color:"#ccc",fontSize:18}}>×</button>
              </div>;
            })}
          </div>
        </div>
      )}

      {/* ═══ MODALS ═══ */}
      {showAddPerson&&<Modal title="Add Person" onClose={()=>setShowAddPerson(false)}><PersonFormFields/><div style={{display:"flex",gap:8,justifyContent:"flex-end"}}><button onClick={()=>setShowAddPerson(false)} style={bs}>Cancel</button><button onClick={addPerson} style={bp}>Add</button></div></Modal>}
      {editPerson&&<Modal title="Edit Person" onClose={()=>setEditPerson(null)}><PersonFormFields/><div style={{display:"flex",gap:8,justifyContent:"flex-end"}}><button onClick={()=>setEditPerson(null)} style={bs}>Cancel</button><button onClick={updatePerson} style={bp}>Save</button></div></Modal>}
      {showAddAction&&<Modal title="Add Action Item" onClose={()=>setShowAddAction(false)}>
        <textarea placeholder="What needs to be done?" value={actionForm.text} onChange={e=>setActionForm(f=>({...f,text:e.target.value}))} style={{...ist,minHeight:56}}/>
        <select value={actionForm.personId} onChange={e=>setActionForm(f=>({...f,personId:e.target.value}))} style={sst}><option value="">Link to person (optional)</option>{[...people].sort((a,b)=>a.name.localeCompare(b.name)).map(p=><option key={p.id} value={p.id}>{p.name} ({TIERS[p.tier]?.label})</option>)}</select>
        <input type="date" value={actionForm.dueDate} onChange={e=>setActionForm(f=>({...f,dueDate:e.target.value}))} style={ist}/>
        <div style={{display:"flex",gap:8,justifyContent:"flex-end"}}><button onClick={()=>setShowAddAction(false)} style={bs}>Cancel</button><button onClick={addAction} style={bp}>Add</button></div>
      </Modal>}
      {showGroupMgr&&<Modal title="Manage D-Groups" onClose={()=>setShowGroupMgr(false)}>
        <div style={{marginBottom:16}}>{groups.map(g=>(
          <div key={g.id} style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"6px 0",borderBottom:"1px solid #f0ede8"}}>
            <span><span style={{fontSize:12,color:"#aaa"}}>{g.gender==="guys"?"🧑":"👩"}</span> {g.name} <span style={{fontSize:11,color:"#bbb"}}>({people.filter(p=>p.groupId===g.id).length})</span></span>
            <button onClick={()=>{if(confirm(`Delete "${g.name}"?`))removeGroup(g.id);}} style={{background:"none",border:"none",cursor:"pointer",color:"#c96b8b",fontSize:14}}>×</button>
          </div>
        ))}{groups.length===0&&<div style={{color:"#bbb",fontSize:13,padding:8}}>No groups.</div>}</div>
        <div style={{borderTop:"1px solid #eee",paddingTop:14}}>
          <div style={{fontSize:13,fontWeight:600,marginBottom:8}}>Add Group</div>
          <input placeholder="Group name" value={newGroupName} onChange={e=>setNewGroupName(e.target.value)} style={ist}/>
          <select value={newGroupGender} onChange={e=>setNewGroupGender(e.target.value)} style={sst}><option value="guys">Guys</option><option value="ladies">Ladies</option></select>
          <button onClick={addGroup} style={bp}>Create Group</button>
        </div>
      </Modal>}
    </div>
  );
}
