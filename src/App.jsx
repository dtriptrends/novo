import { useState, useEffect, useRef, useCallback } from "react";

// ─── Data ─────────────────────────────────────────────────────────────────────
const fmt = (v) => new Intl.NumberFormat("en-US", { style:"currency", currency:"USD", maximumFractionDigits:0 }).format(v||0);
const fmtK = (v) => v >= 1000 ? `$${(v/1000).toFixed(1)}k` : fmt(v);

const useInView = (t=0.1) => {
  const ref = useRef(null); const [v,setV] = useState(false);
  useEffect(()=>{ const o=new IntersectionObserver(([e])=>{if(e.isIntersecting)setV(true)},{threshold:t}); if(ref.current)o.observe(ref.current); return()=>o.disconnect(); },[]);
  return [ref,v];
};
const Reveal=({children,delay=0,style={}})=>{
  const [ref,v]=useInView();
  return <div ref={ref} style={{opacity:v?1:0,transform:v?"translateY(0)":"translateY(26px)",transition:`opacity .85s cubic-bezier(.16,1,.3,1) ${delay}s,transform .85s cubic-bezier(.16,1,.3,1) ${delay}s`,...style}}>{children}</div>;
};
const AnimNum=({value})=>{
  const [d,setD]=useState(0);
  useEffect(()=>{ let s=0; const e=parseInt(value)||0; if(!e)return; const inc=e/(900/16); const t=setInterval(()=>{ s+=inc; if(s>=e){setD(e);clearInterval(t);}else setD(Math.floor(s)); },16); return()=>clearInterval(t); },[value]);
  return <span>{fmt(d)}</span>;
};

// ─── Stream helper ────────────────────────────────────────────────────────────
const streamChat = async (messages, system, onChunk, onDone, onError) => {
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method:"POST",
      headers:{ "Content-Type":"application/json", "x-api-key":import.meta.env.VITE_ANTHROPIC_API_KEY, "anthropic-version":"2023-06-01", "anthropic-dangerous-direct-browser-access":"true" },
      body:JSON.stringify({ model:"claude-sonnet-4-20250514", max_tokens:700, system, stream:true, messages })
    });
    const reader=res.body.getReader(); const dec=new TextDecoder(); let full="";
    while(true){
      const {done,value}=await reader.read(); if(done)break;
      const lines=dec.decode(value).split("\n").filter(l=>l.startsWith("data: "));
      for(const line of lines){ try{ const j=JSON.parse(line.slice(6)); if(j.type==="content_block_delta"&&j.delta?.text){ full+=j.delta.text; onChunk(full); } }catch{} }
    }
    onDone(full);
  } catch(e){ onError(); }
};

const callAI = async (prompt, system="You are a helpful assistant.") => {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method:"POST",
    headers:{ "Content-Type":"application/json", "x-api-key":import.meta.env.VITE_ANTHROPIC_API_KEY, "anthropic-version":"2023-06-01", "anthropic-dangerous-direct-browser-access":"true" },
    body:JSON.stringify({ model:"claude-sonnet-4-20250514", max_tokens:300, system, messages:[{role:"user",content:prompt}] })
  });
  const data = await res.json();
  return data.content?.[0]?.text || "";
};

// ─── Health Score ─────────────────────────────────────────────────────────────
const calcScore = (profile, investable, expenses) => {
  const income = parseFloat(profile.income)||0;
  if(!income) return 0;
  let score = 0;
  const savingsRate = investable/income;
  if(savingsRate>=0.2) score+=30; else if(savingsRate>=0.1) score+=18; else if(savingsRate>0) score+=8;
  const expenseRatio = expenses/income;
  if(expenseRatio<=0.5) score+=25; else if(expenseRatio<=0.7) score+=15; else if(expenseRatio<=0.9) score+=5;
  if(profile.goal) score+=15;
  if(profile.timeline) score+=10;
  const age = parseInt(profile.age)||30;
  if(age<30) score+=10; else if(age<40) score+=7; else score+=4;
  const riskBonus = {conservative:4,moderate:7,aggressive:10};
  score += riskBonus[profile.risk]||7;
  return Math.min(100,Math.max(0,Math.round(score)));
};

const scoreLabel = (s) => {
  if(s>=80) return { label:"Excellent", color:"#4ade80" };
  if(s>=65) return { label:"Good", color:"#c8a84b" };
  if(s>=45) return { label:"Fair", color:"#f59e0b" };
  return { label:"Needs Work", color:"#f87171" };
};

const HealthScore = ({ score }) => {
  const [displayed, setDisplayed] = useState(0);
  const { label, color } = scoreLabel(score);
  const circumference = 2 * Math.PI * 54;

  useEffect(()=>{
    let s=0;
    const t=setInterval(()=>{
      s+=1; setDisplayed(s);
      if(s>=score) clearInterval(t);
    },18);
    return()=>clearInterval(t);
  },[score]);

  const offset = circumference - (displayed/100)*circumference;

  return(
    <div style={{display:"flex",flexDirection:"column",alignItems:"center",gap:16}}>
      <div style={{position:"relative",width:140,height:140}}>
        <svg width={140} height={140} viewBox="0 0 140 140">
          <circle cx={70} cy={70} r={54} fill="none" stroke="rgba(255,255,255,.06)" strokeWidth={10}/>
          <circle cx={70} cy={70} r={54} fill="none" stroke={color} strokeWidth={10}
            strokeDasharray={circumference} strokeDashoffset={offset}
            strokeLinecap="round" transform="rotate(-90 70 70)"
            style={{transition:"stroke-dashoffset .03s linear"}}/>
          <text x={70} y={64} textAnchor="middle" fill="#ede5d2" fontSize={28} fontFamily="Cormorant Garamond,serif" fontWeight={500}>{displayed}</text>
          <text x={70} y={82} textAnchor="middle" fill={color} fontSize={11} fontFamily="Outfit,sans-serif" letterSpacing={1}>{label.toUpperCase()}</text>
        </svg>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,width:"100%"}}>
        {[
          {label:"Savings Rate",val:`${Math.round((score>=65?20:score>=45?12:5))}%+`},
          {label:"Expense Ratio",val:score>=65?"Healthy":score>=45?"Moderate":"High"},
          {label:"Goal Set",val:score>=45?"Yes ✓":"No"},
          {label:"Risk Profile",val:score>=65?"Optimized":"Review"},
        ].map((i,idx)=>(
          <div key={idx} style={{background:"rgba(255,255,255,.03)",border:"1px solid var(--border)",padding:"10px 12px"}}>
            <div style={{fontSize:9,letterSpacing:2,textTransform:"uppercase",color:"var(--muted)",marginBottom:4}}>{i.label}</div>
            <div style={{fontSize:13,color:"var(--text)",fontFamily:"Cormorant Garamond,serif"}}>{i.val}</div>
          </div>
        ))}
      </div>
    </div>
  );
};

// ─── Goal Tracker ─────────────────────────────────────────────────────────────
const GoalTracker = ({ profile, investable }) => {
  const [saved, setSaved] = useState("");
  const [target, setTarget] = useState("");
  const [editing, setEditing] = useState(true);

  const progress = target ? Math.min(100, (parseFloat(saved)||0)/(parseFloat(target)||1)*100) : 0;
  const remaining = Math.max(0,(parseFloat(target)||0)-(parseFloat(saved)||0));
  const monthsLeft = investable>0 ? Math.ceil(remaining/investable) : null;
  const hitDate = monthsLeft ? new Date(Date.now()+monthsLeft*30*24*60*60*1000).toLocaleDateString("en-US",{month:"long",year:"numeric"}) : null;

  if(editing) return(
    <div>
      <p style={{fontSize:13,color:"var(--muted)",marginBottom:20,fontWeight:300}}>Tell Novo where you stand so it can track your progress.</p>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,marginBottom:20}}>
        <div>
          <div style={{fontSize:10,letterSpacing:2,textTransform:"uppercase",color:"var(--muted)",marginBottom:8}}>Currently Saved ($)</div>
          <input value={saved} onChange={e=>setSaved(e.target.value)} placeholder="0" type="number"
            style={{width:"100%",background:"rgba(255,255,255,.04)",border:"1px solid var(--border)",color:"var(--text)",padding:"12px 14px",fontFamily:"Outfit,sans-serif",fontSize:14,outline:"none"}}/>
        </div>
        <div>
          <div style={{fontSize:10,letterSpacing:2,textTransform:"uppercase",color:"var(--muted)",marginBottom:8}}>Goal Amount ($)</div>
          <input value={target} onChange={e=>setTarget(e.target.value)} placeholder="10000" type="number"
            style={{width:"100%",background:"rgba(255,255,255,.04)",border:"1px solid var(--border)",color:"var(--text)",padding:"12px 14px",fontFamily:"Outfit,sans-serif",fontSize:14,outline:"none"}}/>
        </div>
      </div>
      <button onClick={()=>setEditing(false)} disabled={!target}
        style={{background:"var(--gold)",color:"#05070e",border:"none",padding:"12px 24px",fontFamily:"Outfit,sans-serif",fontSize:10,fontWeight:600,letterSpacing:2,textTransform:"uppercase",cursor:"pointer",width:"100%"}}>
        Track My Goal
      </button>
    </div>
  );

  return(
    <div>
      <div style={{marginBottom:28}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-end",marginBottom:10}}>
          <div>
            <div style={{fontSize:10,letterSpacing:3,textTransform:"uppercase",color:"var(--gold)",marginBottom:4}}>Goal: {profile.goal||"Financial Goal"}</div>
            <div style={{fontFamily:"Cormorant Garamond,serif",fontSize:22,color:"#ede5d2"}}>{fmt(parseFloat(saved)||0)} <span style={{fontSize:14,color:"var(--muted)"}}>of {fmt(parseFloat(target))}</span></div>
          </div>
          <div style={{fontSize:24,fontFamily:"Cormorant Garamond,serif",color:"var(--gold)"}}>{Math.round(progress)}%</div>
        </div>
        <div style={{height:8,background:"rgba(255,255,255,.06)",borderRadius:4,overflow:"hidden"}}>
          <div style={{height:"100%",width:`${progress}%`,background:"linear-gradient(90deg,var(--gold),var(--gold2))",borderRadius:4,transition:"width 1s cubic-bezier(.16,1,.3,1)"}}/>
        </div>
      </div>

      <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:10,marginBottom:20}}>
        {[
          {label:"Remaining",val:fmt(remaining)},
          {label:"Monthly Power",val:fmt(investable)},
          {label:"Est. Date",val:hitDate||"Set income"},
        ].map((s,i)=>(
          <div key={i} style={{background:"rgba(255,255,255,.03)",border:"1px solid var(--border)",padding:"14px 12px",textAlign:"center"}}>
            <div style={{fontSize:9,letterSpacing:2,textTransform:"uppercase",color:"var(--muted)",marginBottom:6}}>{s.label}</div>
            <div style={{fontFamily:"Cormorant Garamond,serif",fontSize:i===2?13:18,color:i===2?"var(--gold)":"#ede5d2"}}>{s.val}</div>
          </div>
        ))}
      </div>

      {hitDate&&(
        <div style={{background:"rgba(200,168,75,.06)",border:"1px solid rgba(200,168,75,.2)",padding:"14px 18px",display:"flex",alignItems:"center",gap:12}}>
          <div style={{fontSize:18}}>🎯</div>
          <div>
            <div style={{fontSize:12,color:"var(--text)",fontWeight:300}}>At your current pace, you'll hit your goal by</div>
            <div style={{fontFamily:"Cormorant Garamond,serif",fontSize:18,color:"var(--gold)"}}>{hitDate}</div>
          </div>
        </div>
      )}

      <button onClick={()=>setEditing(true)} style={{background:"transparent",border:"1px solid var(--border)",color:"var(--muted)",padding:"10px 20px",fontFamily:"Outfit,sans-serif",fontSize:10,letterSpacing:2,textTransform:"uppercase",cursor:"pointer",marginTop:16,transition:"all .2s"}}>Update Progress</button>
    </div>
  );
};

// ─── Spending Chart ───────────────────────────────────────────────────────────
const SpendingChart = ({ profile, expenses }) => {
  const income = parseFloat(profile.income)||0;
  const investableAmt = Math.max(0, income - expenses);
  const cats = [
    { key:"rent", label:"Housing", color:"#c8a84b" },
    { key:"food", label:"Food", color:"#8b7335" },
    { key:"transport", label:"Transport", color:"#6b5a2a" },
    { key:"subscriptions", label:"Subscriptions", color:"#4a3e1e" },
    { key:"other", label:"Other", color:"#2e2616" },
  ].map(c=>({ ...c, val: parseFloat(profile[c.key])||0 })).filter(c=>c.val>0);
  if(investableAmt>0) cats.push({ key:"invest", label:"Investable", color:"rgba(200,168,75,.4)", val:investableAmt });

  const total = cats.reduce((s,c)=>s+c.val,0)||1;
  let cum=0;
  const [hov,setHov]=useState(null);
  const [anim,setAnim]=useState(false);
  useEffect(()=>{ setTimeout(()=>setAnim(true),200); },[]);

  const cx=110,cy=110,r=84,inn=52;
  const toR=deg=>(deg-90)*Math.PI/180;
  const arc=(pct,sd)=>{
    const deg=pct*360; const ed=sd+deg;
    const x1=cx+r*Math.cos(toR(sd)),y1=cy+r*Math.sin(toR(sd));
    const x2=cx+r*Math.cos(toR(ed)),y2=cy+r*Math.sin(toR(ed));
    const xi1=cx+inn*Math.cos(toR(sd)),yi1=cy+inn*Math.sin(toR(sd));
    const xi2=cx+inn*Math.cos(toR(ed)),yi2=cy+inn*Math.sin(toR(ed));
    return `M ${xi1} ${yi1} L ${x1} ${y1} A ${r} ${r} 0 ${deg>180?1:0} 1 ${x2} ${y2} L ${xi2} ${yi2} A ${inn} ${inn} 0 ${deg>180?1:0} 0 ${xi1} ${yi1} Z`;
  };

  return(
    <div style={{display:"flex",gap:28,alignItems:"center",flexWrap:"wrap"}}>
      <div style={{position:"relative",flexShrink:0}}>
        <svg width={220} height={220} viewBox="0 0 220 220">
          {cats.map((c,i)=>{
            const pct=c.val/total; const sd=cum*360; cum+=pct;
            return <path key={c.key} d={arc(anim?pct:0.001,sd)} fill={c.color} stroke="rgba(5,7,14,.9)" strokeWidth={2}
              style={{transform:hov===c.key?"scale(1.04)":"scale(1)",transformOrigin:"110px 110px",transition:"transform .2s",cursor:"pointer",opacity:anim?1:0}}
              onMouseEnter={()=>setHov(c.key)} onMouseLeave={()=>setHov(null)}/>;
          })}
          <circle cx={cx} cy={cy} r={inn-2} fill="#05070e"/>
          {hov ? (()=>{const c=cats.find(x=>x.key===hov); return c?<>
            <text x={cx} y={cy-6} textAnchor="middle" fill="#ede5d2" fontSize={16} fontFamily="Cormorant Garamond,serif">{fmt(c.val)}</text>
            <text x={cx} y={cy+12} textAnchor="middle" fill="#c8a84b" fontSize={9} fontFamily="Outfit,sans-serif" letterSpacing={2}>{c.label.toUpperCase()}</text>
          </>:null;})() : <>
            <text x={cx} y={cy-6} textAnchor="middle" fill="#c8a84b" fontSize={9} fontFamily="Outfit,sans-serif" letterSpacing={2}>INCOME</text>
            <text x={cx} y={cy+12} textAnchor="middle" fill="#ede5d2" fontSize={16} fontFamily="Cormorant Garamond,serif">{fmt(income)}</text>
          </>}
        </svg>
      </div>
      <div style={{flex:1,display:"flex",flexDirection:"column",gap:9,minWidth:140}}>
        {cats.map(c=>(
          <div key={c.key} style={{display:"flex",alignItems:"center",gap:10,cursor:"pointer",opacity:hov&&hov!==c.key?.45:1,transition:"opacity .2s"}} onMouseEnter={()=>setHov(c.key)} onMouseLeave={()=>setHov(null)}>
            <div style={{width:9,height:9,borderRadius:"50%",background:c.color,flexShrink:0}}/>
            <div style={{flex:1,fontSize:12,color:"#9a9080",fontWeight:300}}>{c.label}</div>
            <div style={{fontSize:13,color:"#ddd5c5",fontFamily:"Cormorant Garamond,serif"}}>{fmt(c.val)}</div>
            <div style={{fontSize:10,color:"#52503d",minWidth:28,textAlign:"right"}}>{Math.round(c.val/total*100)}%</div>
          </div>
        ))}
      </div>
    </div>
  );
};

// ─── Projection Calc ──────────────────────────────────────────────────────────
const ProjectionCalc = ({ investable }) => {
  const [monthly, setMonthly] = useState(Math.max(50,Math.round(investable*.8/10)*10));
  const [rate, setRate] = useState(8);
  const [years, setYears] = useState(10);
  const project=(m,r,y)=>{ const mr=r/100/12; return Math.round(m*((Math.pow(1+mr,y*12)-1)/mr)); };
  const total=project(monthly,rate,years);
  const contributed=monthly*years*12;
  const growth=total-contributed;
  const milestones=[1,3,5,10,20,30].filter(y=>y<=years+5);
  const maxVal=project(monthly,rate,Math.max(...milestones));

  return(
    <div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:10,marginBottom:24}}>
        {[{label:"Monthly",val:`$${monthly}`},{label:"Return",val:`${rate}%`},{label:"Years",val:`${years}yr`}].map((s,i)=>(
          <div key={i} style={{background:"rgba(255,255,255,.03)",border:"1px solid var(--border)",padding:"16px",textAlign:"center"}}>
            <div style={{fontSize:9,letterSpacing:3,textTransform:"uppercase",color:"var(--muted)",marginBottom:6}}>{s.label}</div>
            <div style={{fontFamily:"Cormorant Garamond,serif",fontSize:24,color:"var(--gold)"}}>{s.val}</div>
          </div>
        ))}
      </div>
      <div style={{display:"flex",flexDirection:"column",gap:14,marginBottom:24}}>
        {[{label:"Monthly Amount",min:50,max:Math.max(500,investable),val:monthly,set:setMonthly,step:50},{label:"Annual Return %",min:4,max:15,val:rate,set:setRate,step:1},{label:"Years",min:1,max:40,val:years,set:setYears,step:1}].map(s=>(
          <div key={s.label}>
            <div style={{display:"flex",justifyContent:"space-between",marginBottom:6}}>
              <span style={{fontSize:10,letterSpacing:2,textTransform:"uppercase",color:"var(--muted)"}}>{s.label}</span>
              <span style={{fontSize:12,color:"var(--text)",fontFamily:"Cormorant Garamond,serif"}}>{s.label.includes("Amount")?fmt(s.val):s.label.includes("Return")?`${s.val}%`:`${s.val} years`}</span>
            </div>
            <input type="range" min={s.min} max={s.max} step={s.step} value={s.val} onChange={e=>s.set(Number(e.target.value))} style={{width:"100%",accentColor:"var(--gold)",cursor:"pointer",height:2}}/>
          </div>
        ))}
      </div>
      <div style={{display:"flex",gap:6,alignItems:"flex-end",height:100,marginBottom:14}}>
        {milestones.map(y=>{
          const v=project(monthly,rate,y); const h=Math.max(6,(v/maxVal)*100); const isTar=y===years;
          return(
            <div key={y} style={{flex:1,display:"flex",flexDirection:"column",alignItems:"center",gap:4}}>
              <div style={{fontSize:9,color:isTar?"var(--gold)":"var(--muted)",fontFamily:"Cormorant Garamond,serif",transition:"color .3s"}}>{fmtK(v)}</div>
              <div style={{width:"100%",background:isTar?"var(--gold)":"rgba(200,168,75,.18)",height:`${h}%`,transition:"all .4s ease"}}/>
              <div style={{fontSize:9,color:"var(--muted)"}}>{y}yr</div>
            </div>
          );
        })}
      </div>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:8}}>
        {[{label:"You invest",val:fmt(contributed),color:"var(--muted)"},{label:"Market adds",val:fmt(growth),color:"rgba(200,168,75,.7)"},{label:"Total value",val:fmt(total),color:"var(--gold)"}].map(s=>(
          <div key={s.label} style={{background:"rgba(255,255,255,.025)",border:"1px solid var(--border)",padding:"12px",textAlign:"center"}}>
            <div style={{fontSize:9,letterSpacing:2,textTransform:"uppercase",color:"var(--muted)",marginBottom:5}}>{s.label}</div>
            <div style={{fontFamily:"Cormorant Garamond,serif",fontSize:18,color:s.color}}>{s.val}</div>
          </div>
        ))}
      </div>
    </div>
  );
};

// ─── CSS ──────────────────────────────────────────────────────────────────────
const CSS=`
@import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;1,400;1,500;1,600&family=Outfit:wght@300;400;500;600&display=swap');
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0;}
:root{
  --bg:#05070e;--bg2:#090c16;--gold:#c8a84b;--gold2:#e8d080;--text:#e0d8c8;
  --muted:#504e3d;--border:rgba(200,168,75,.13);--card:rgba(255,255,255,.026);
  --D:'Cormorant Garamond',Georgia,serif;--B:'Outfit',sans-serif;
}
body{background:var(--bg);color:var(--text);font-family:var(--B);overflow-x:hidden;}
::selection{background:rgba(200,168,75,.22);}
::-webkit-scrollbar{width:3px;}::-webkit-scrollbar-thumb{background:var(--border);}
@keyframes fadeUp{from{opacity:0;transform:translateY(24px)}to{opacity:1;transform:translateY(0)}}
@keyframes fadeIn{from{opacity:0}to{opacity:1}}
@keyframes ticker{from{transform:translateX(0)}to{transform:translateX(-50%)}}
@keyframes glow{0%,100%{opacity:.45;transform:translate(-50%,-50%) scale(1)}50%{opacity:.75;transform:translate(-50%,-50%) scale(1.12)}}
@keyframes blink{0%,100%{opacity:1}50%{opacity:0}}
@keyframes spin{to{transform:rotate(360deg)}}
@keyframes slideUp{from{opacity:0;transform:translateY(48px)}to{opacity:1;transform:translateY(0)}}
@keyframes msgIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
@keyframes scaleIn{from{opacity:0;transform:scale(.94)}to{opacity:1;transform:scale(1)}}

.nav{display:flex;align-items:center;justify-content:space-between;padding:20px 52px;border-bottom:1px solid var(--border);position:sticky;top:0;z-index:200;backdrop-filter:blur(32px);background:rgba(5,7,14,.8);}
.logo{font-family:var(--D);font-size:26px;color:var(--gold);letter-spacing:3px;font-weight:500;cursor:pointer;}
.nav-pill{background:rgba(200,168,75,.1);border:1px solid var(--border);padding:6px 16px;font-size:10px;letter-spacing:2.5px;text-transform:uppercase;color:var(--gold);}
.nav-btn{background:var(--gold);color:#05070e;border:none;padding:10px 26px;font-family:var(--B);font-size:10px;font-weight:600;letter-spacing:2.5px;text-transform:uppercase;cursor:pointer;transition:all .2s;}
.nav-btn:hover{background:var(--gold2);}

.hero{min-height:100vh;display:flex;align-items:center;justify-content:center;position:relative;overflow:hidden;padding:80px 52px;gap:60px;}
.hero-glow{position:absolute;top:45%;left:50%;transform:translate(-50%,-50%);width:900px;height:700px;background:radial-gradient(ellipse,rgba(200,168,75,.065) 0%,transparent 65%);pointer-events:none;animation:glow 10s ease-in-out infinite;}
.hero-left{flex:1;max-width:500px;z-index:1;}
.hero-eyebrow{font-size:10px;letter-spacing:6px;text-transform:uppercase;color:var(--gold);margin-bottom:28px;animation:fadeUp .7s ease both;}
.hero-title{font-family:var(--D);font-size:clamp(52px,5.5vw,82px);font-weight:500;line-height:1.03;color:#ede5d2;margin-bottom:24px;animation:fadeUp .7s ease .08s both;}
.hero-title em{font-style:italic;color:var(--gold);}
.hero-sub{font-size:16px;color:var(--muted);line-height:1.85;margin-bottom:16px;animation:fadeUp .7s ease .16s both;font-weight:300;}
.hero-fine{font-size:11px;color:var(--muted);animation:fadeUp .7s ease .24s both;}
.hero-right{flex:1;max-width:460px;z-index:1;}

.chat-preview{background:rgba(9,12,22,.95);border:1px solid var(--border);position:relative;animation:scaleIn .7s cubic-bezier(.16,1,.3,1) .2s both;}
.chat-preview::before{content:'';position:absolute;inset:-1px;background:linear-gradient(135deg,rgba(200,168,75,.18),transparent 50%);pointer-events:none;z-index:0;}
.cp-header{padding:16px 20px;border-bottom:1px solid var(--border);display:flex;align-items:center;gap:10px;position:relative;z-index:1;}
.cp-dot{width:7px;height:7px;border-radius:50%;background:var(--gold);animation:blink 2.5s ease infinite;}
.cp-title{font-size:11px;letter-spacing:2px;text-transform:uppercase;color:var(--muted);}
.cp-counter{margin-left:auto;font-size:10px;color:var(--muted);}
.cp-counter span{color:var(--gold);font-weight:600;}
.cp-msgs{padding:18px;min-height:220px;max-height:300px;overflow-y:auto;display:flex;flex-direction:column;gap:13px;position:relative;z-index:1;}
.cp-msg{display:flex;gap:10px;animation:msgIn .35s ease;max-width:92%;}
.cp-msg.user{align-self:flex-end;flex-direction:row-reverse;}
.cp-av{width:27px;height:27px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:11px;flex-shrink:0;margin-top:2px;}
.cp-av.ai{background:rgba(200,168,75,.12);border:1px solid var(--border);color:var(--gold);font-family:var(--D);}
.cp-av.user{background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.08);color:var(--muted);font-size:10px;}
.cp-bubble{padding:10px 14px;font-size:13px;line-height:1.75;font-weight:300;}
.cp-bubble.ai{background:rgba(255,255,255,.03);border:1px solid var(--border);color:var(--text);border-radius:0 8px 8px 8px;}
.cp-bubble.user{background:rgba(200,168,75,.1);border:1px solid rgba(200,168,75,.2);color:var(--text);border-radius:8px 0 8px 8px;}
.cp-cursor{display:inline-block;width:2px;height:12px;background:var(--gold);margin-left:2px;vertical-align:middle;animation:blink .65s ease infinite;}
.cp-starters{padding:0 16px 12px;display:flex;flex-wrap:wrap;gap:6px;position:relative;z-index:1;}
.cp-starter{background:transparent;border:1px solid var(--border);color:var(--muted);padding:6px 12px;font-family:var(--B);font-size:11px;cursor:pointer;transition:all .2s;border-radius:20px;}
.cp-starter:hover{border-color:rgba(200,168,75,.4);color:var(--text);}
.cp-inp-row{border-top:1px solid var(--border);padding:13px 14px;display:flex;gap:10px;position:relative;z-index:1;}
.cp-inp{flex:1;background:rgba(255,255,255,.03);border:1px solid var(--border);color:var(--text);padding:10px 14px;font-family:var(--B);font-size:13px;font-weight:300;outline:none;transition:border-color .2s;}
.cp-inp:focus{border-color:rgba(200,168,75,.4);}
.cp-inp::placeholder{color:#252320;}
.cp-inp:disabled{opacity:.4;}
.cp-send{background:var(--gold);border:none;color:#05070e;padding:0 16px;cursor:pointer;font-size:15px;height:42px;display:flex;align-items:center;transition:background .2s;flex-shrink:0;}
.cp-send:hover{background:var(--gold2);}
.cp-send:disabled{opacity:.35;cursor:not-allowed;}

.gate-overlay{position:fixed;inset:0;background:rgba(5,7,14,.88);backdrop-filter:blur(14px);z-index:500;display:flex;align-items:flex-end;justify-content:center;animation:fadeIn .3s ease;}
.gate-modal{background:var(--bg2);border:1px solid var(--border);border-bottom:none;padding:52px 48px 64px;width:100%;max-width:620px;animation:slideUp .5s cubic-bezier(.16,1,.3,1);text-align:center;position:relative;}
.gate-modal::before{content:'';position:absolute;top:0;left:0;right:0;height:1px;background:linear-gradient(90deg,transparent,var(--gold),transparent);}
.gate-eyebrow{font-size:10px;letter-spacing:5px;text-transform:uppercase;color:var(--gold);margin-bottom:20px;}
.gate-title{font-family:var(--D);font-size:clamp(32px,4vw,50px);color:#ede5d2;font-weight:500;line-height:1.1;margin-bottom:16px;}
.gate-title em{font-style:italic;color:var(--gold);}
.gate-sub{font-size:15px;color:var(--muted);line-height:1.7;margin-bottom:36px;font-weight:300;max-width:420px;margin-left:auto;margin-right:auto;}
.gate-perks{display:flex;justify-content:center;gap:40px;margin-bottom:40px;}
.gate-perk-val{font-family:var(--D);font-size:32px;color:var(--gold);font-weight:500;}
.gate-perk-label{font-size:10px;letter-spacing:2px;text-transform:uppercase;color:var(--muted);margin-top:4px;}
.gate-btn{background:var(--gold);color:#05070e;border:none;padding:18px 56px;font-family:var(--B);font-size:11px;font-weight:600;letter-spacing:3px;text-transform:uppercase;cursor:pointer;transition:all .25s;width:100%;max-width:360px;display:block;margin:0 auto 14px;}
.gate-btn:hover{background:var(--gold2);}
.gate-fine{font-size:11px;color:var(--muted);}

.ticker{border-top:1px solid var(--border);border-bottom:1px solid var(--border);padding:13px 0;overflow:hidden;background:rgba(200,168,75,.025);}
.ticker-track{display:flex;gap:52px;width:max-content;animation:ticker 26s linear infinite;}
.ticker-item{font-size:10px;letter-spacing:4px;text-transform:uppercase;color:var(--muted);white-space:nowrap;}
.t-sep{color:var(--gold);margin-right:6px;}

.section{padding:96px 52px;max-width:1100px;margin:0 auto;width:100%;}
.s-label{font-size:10px;letter-spacing:5px;text-transform:uppercase;color:var(--gold);margin-bottom:18px;}
.s-title{font-family:var(--D);font-size:clamp(32px,4vw,52px);font-weight:500;color:#ede5d2;line-height:1.1;margin-bottom:14px;}
.s-sub{font-size:15px;color:var(--muted);line-height:1.85;max-width:460px;font-weight:300;}

.feat-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:1px;background:var(--border);border:1px solid var(--border);margin-top:60px;}
.feat{background:var(--bg);padding:40px 34px;transition:background .3s;}
.feat:hover{background:var(--card);}
.feat-num{font-family:var(--D);font-size:48px;color:rgba(200,168,75,.08);line-height:1;margin-bottom:14px;font-weight:600;}
.feat-title{font-family:var(--D);font-size:22px;color:#ede5d2;margin-bottom:10px;font-weight:500;}
.feat-desc{font-size:13px;color:var(--muted);line-height:1.8;font-weight:300;}

.steps{display:grid;grid-template-columns:repeat(3,1fr);gap:40px;margin-top:60px;}
.step{padding-left:24px;border-left:1px solid var(--border);}
.step-num{font-family:var(--D);font-size:44px;color:rgba(200,168,75,.12);line-height:1;margin-bottom:12px;font-weight:600;}
.step-title{font-family:var(--D);font-size:20px;color:#ede5d2;margin-bottom:8px;font-weight:500;}
.step-desc{font-size:13px;color:var(--muted);line-height:1.8;font-weight:300;}

.quote-section{border-top:1px solid var(--border);border-bottom:1px solid var(--border);padding:80px 52px;text-align:center;background:rgba(200,168,75,.02);}
.quote-text{font-family:var(--D);font-size:clamp(22px,3vw,36px);color:#ede5d2;line-height:1.45;max-width:680px;margin:0 auto 20px;font-style:italic;}
.quote-attr{font-size:11px;letter-spacing:3px;text-transform:uppercase;color:var(--muted);}

.tip-bar{background:var(--card);border:1px solid var(--border);padding:26px 36px;display:flex;align-items:center;gap:24px;max-width:680px;margin:0 auto;}
.tip-label{font-size:10px;letter-spacing:4px;text-transform:uppercase;color:var(--gold);white-space:nowrap;}
.tip-div{width:1px;height:28px;background:var(--border);flex-shrink:0;}
.tip-text{font-family:var(--D);font-size:16px;color:var(--text);line-height:1.6;font-style:italic;transition:opacity .4s;}

.footer{border-top:1px solid var(--border);padding:36px 52px;display:flex;align-items:center;justify-content:space-between;}
.footer-logo{font-family:var(--D);font-size:20px;color:var(--gold);letter-spacing:3px;}
.footer-note{font-size:11px;color:var(--muted);}

.ob-page{min-height:100vh;display:flex;flex-direction:column;}
.ob-body{flex:1;display:flex;align-items:center;justify-content:center;padding:60px 24px;}
.ob-card{background:var(--card);border:1px solid var(--border);padding:52px;width:100%;max-width:540px;animation:fadeUp .5s ease;position:relative;}
.ob-card::before{content:'';position:absolute;top:0;left:0;right:0;height:1px;background:linear-gradient(90deg,transparent,var(--gold),transparent);}
.ob-prog{display:flex;gap:4px;margin-bottom:44px;}
.ob-seg{height:2px;flex:1;border-radius:1px;transition:background .4s;}
.ob-step-label{font-size:10px;letter-spacing:4px;text-transform:uppercase;color:var(--gold);margin-bottom:18px;}
.ob-title{font-family:var(--D);font-size:30px;color:#ede5d2;margin-bottom:34px;font-weight:500;}
.field{margin-bottom:20px;}
.field label{display:block;font-size:10px;letter-spacing:2.5px;text-transform:uppercase;color:var(--muted);margin-bottom:8px;}
.field input,.field select{width:100%;background:rgba(255,255,255,.04);border:1px solid var(--border);color:var(--text);padding:13px 16px;font-family:var(--B);font-size:14px;outline:none;transition:border-color .2s;}
.field input:focus,.field select:focus{border-color:rgba(200,168,75,.4);}
.field input::placeholder{color:#252320;}
.field select option{background:#090c16;}
.two{display:grid;grid-template-columns:1fr 1fr;gap:14px;}
.risk-row{display:flex;gap:8px;margin-top:8px;}
.risk-opt{flex:1;padding:11px 6px;text-align:center;font-size:10px;letter-spacing:1.5px;text-transform:uppercase;cursor:pointer;border:1px solid var(--border);color:var(--muted);transition:all .2s;font-family:var(--B);}
.risk-opt.on{border-color:rgba(200,168,75,.5);color:var(--gold);background:rgba(200,168,75,.08);}
.invest-box{background:rgba(200,168,75,.06);border:1px solid rgba(200,168,75,.2);padding:22px;text-align:center;margin-top:8px;}
.invest-label{font-size:10px;letter-spacing:3px;text-transform:uppercase;color:var(--gold);margin-bottom:8px;}
.invest-val{font-family:var(--D);font-size:42px;color:var(--gold);}
.btn-p{width:100%;background:var(--gold);color:#05070e;border:none;padding:16px;font-family:var(--B);font-size:10px;font-weight:600;letter-spacing:3px;text-transform:uppercase;cursor:pointer;margin-top:28px;transition:all .2s;}
.btn-p:hover{background:var(--gold2);}
.btn-p:disabled{opacity:.35;cursor:not-allowed;}
.btn-g{width:100%;background:transparent;color:var(--muted);border:1px solid var(--border);padding:13px;font-family:var(--B);font-size:10px;letter-spacing:3px;text-transform:uppercase;cursor:pointer;margin-top:10px;transition:all .2s;}
.btn-g:hover{color:var(--text);border-color:rgba(200,168,75,.3);}

.dash{min-height:100vh;display:flex;flex-direction:column;}
.dash-body{flex:1;display:grid;grid-template-columns:1fr 380px;gap:36px;max-width:1280px;margin:0 auto;width:100%;padding:48px 52px;}
.dash-main{display:flex;flex-direction:column;gap:24px;}
.dash-greeting{font-family:var(--D);font-size:36px;color:#ede5d2;font-weight:500;line-height:1.2;}
.dash-greeting em{color:var(--gold);font-style:italic;}
.dash-sub{font-size:13px;color:var(--muted);margin-top:6px;font-weight:300;}
.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;}
.stat{background:var(--card);border:1px solid var(--border);padding:24px;}
.stat-label{font-size:9px;letter-spacing:3px;text-transform:uppercase;color:var(--muted);margin-bottom:10px;}
.stat-val{font-family:var(--D);font-size:30px;color:#ede5d2;line-height:1;}
.stat-val.hi{color:var(--gold);}

.d-card{background:var(--card);border:1px solid var(--border);padding:28px;position:relative;}
.d-card::before{content:'';position:absolute;top:0;left:0;right:0;height:1px;background:linear-gradient(90deg,transparent,rgba(200,168,75,.25),transparent);}
.d-card-label{font-size:10px;letter-spacing:4px;text-transform:uppercase;color:var(--gold);margin-bottom:20px;}

.tabs{display:flex;gap:0;border-bottom:1px solid var(--border);margin-bottom:22px;}
.tab{padding:10px 16px;font-size:10px;letter-spacing:2px;text-transform:uppercase;cursor:pointer;color:var(--muted);border-bottom:2px solid transparent;transition:all .2s;font-family:var(--B);background:none;border-top:none;border-left:none;border-right:none;}
.tab.on{color:var(--gold);border-bottom-color:var(--gold);}

.plan-text{font-size:14px;color:var(--text);line-height:1.9;font-weight:300;white-space:pre-wrap;}
.plan-cursor{display:inline-block;width:2px;height:14px;background:var(--gold);margin-left:2px;vertical-align:middle;animation:blink .65s ease infinite;}
.plan-dots{display:flex;gap:6px;align-items:center;}
.plan-dot{width:5px;height:5px;border-radius:50%;background:var(--gold);}
.plan-dot:nth-child(1){animation:blink 1s ease infinite;}
.plan-dot:nth-child(2){animation:blink 1s ease .2s infinite;}
.plan-dot:nth-child(3){animation:blink 1s ease .4s infinite;}

.tip-dash{background:rgba(200,168,75,.04);border:1px solid var(--border);padding:22px 28px;display:flex;gap:18px;align-items:flex-start;}
.tip-dash-label{font-size:10px;letter-spacing:3px;text-transform:uppercase;color:var(--gold);white-space:nowrap;padding-top:2px;}
.tip-dash-text{font-family:var(--D);font-size:15px;color:var(--text);line-height:1.65;font-style:italic;transition:opacity .4s;}

.chat-side{display:flex;flex-direction:column;background:var(--card);border:1px solid var(--border);height:calc(100vh - 73px - 96px);position:sticky;top:calc(73px + 48px);overflow:hidden;}
.cs-head{padding:20px 22px;border-bottom:1px solid var(--border);display:flex;align-items:center;gap:10px;}
.cs-dot{width:7px;height:7px;border-radius:50%;background:var(--gold);flex-shrink:0;animation:blink 2.5s ease infinite;}
.cs-title{font-family:var(--D);font-size:17px;color:#ede5d2;font-weight:500;}
.cs-sub{font-size:11px;color:var(--muted);margin-top:1px;}
.cs-msgs{flex:1;overflow-y:auto;padding:18px;display:flex;flex-direction:column;gap:14px;}
.cm{display:flex;gap:10px;animation:msgIn .3s ease;max-width:96%;}
.cm.u{align-self:flex-end;flex-direction:row-reverse;}
.cm-av{width:27px;height:27px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:11px;flex-shrink:0;margin-top:2px;}
.cm-av.ai{background:rgba(200,168,75,.12);border:1px solid var(--border);color:var(--gold);font-family:var(--D);}
.cm-av.u{background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.08);color:var(--muted);font-size:10px;}
.cm-b{padding:10px 13px;font-size:13px;line-height:1.75;font-weight:300;}
.cm-b.ai{background:rgba(255,255,255,.03);border:1px solid var(--border);color:var(--text);border-radius:0 8px 8px 8px;}
.cm-b.u{background:rgba(200,168,75,.09);border:1px solid rgba(200,168,75,.18);color:var(--text);border-radius:8px 0 8px 8px;}
.cm-cursor{display:inline-block;width:2px;height:12px;background:var(--gold);margin-left:2px;vertical-align:middle;animation:blink .65s ease infinite;}
.cs-sugg{display:flex;flex-wrap:wrap;gap:6px;padding:0 14px 10px;}
.cs-sq{background:transparent;border:1px solid var(--border);color:var(--muted);padding:5px 11px;font-family:var(--B);font-size:10px;cursor:pointer;transition:all .2s;border-radius:20px;}
.cs-sq:hover{border-color:rgba(200,168,75,.4);color:var(--text);}
.cs-inp-row{border-top:1px solid var(--border);padding:12px;display:flex;gap:10px;}
.cs-inp{flex:1;background:rgba(255,255,255,.03);border:1px solid var(--border);color:var(--text);padding:10px 13px;font-family:var(--B);font-size:13px;font-weight:300;outline:none;resize:none;height:42px;line-height:1.5;transition:border-color .2s;}
.cs-inp:focus{border-color:rgba(200,168,75,.35);}
.cs-inp::placeholder{color:#252320;}
.cs-send{background:var(--gold);border:none;color:#05070e;padding:0 13px;cursor:pointer;font-size:15px;height:42px;display:flex;align-items:center;transition:background .2s;flex-shrink:0;}
.cs-send:hover{background:var(--gold2);}
.cs-send:disabled{opacity:.35;cursor:not-allowed;}

@media(max-width:960px){
  .hero{flex-direction:column;padding:80px 24px;gap:40px;}
  .hero-right{max-width:100%;}
  .dash-body{grid-template-columns:1fr;padding:24px;}
  .chat-side{height:500px;position:static;}
  .stats{grid-template-columns:1fr 1fr;}
  .steps{grid-template-columns:1fr;}
  .nav{padding:18px 24px;}
  .section{padding:70px 24px;}
  .footer{flex-direction:column;gap:10px;text-align:center;}
}
`;

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function Novo() {
  const [view, setView] = useState("landing");
  const [obStep, setObStep] = useState(0);
  const [profile, setProfile] = useState({ name:"",age:"",job:"",income:"",rent:"",food:"",transport:"",subscriptions:"",other:"",goal:"",timeline:"",risk:"moderate" });
  const [planText, setPlanText] = useState("");
  const [planDone, setPlanDone] = useState(false);
  const [dailyTip, setDailyTip] = useState("");
  const [tipLoading, setTipLoading] = useState(false);
  const [dashTab, setDashTab] = useState("plan");

  const [previewMsgs, setPreviewMsgs] = useState([{ role:"assistant", content:"Hey — I'm Novo, your AI financial coach. Ask me anything about your money and I'll give you a straight answer." }]);
  const [previewInput, setPreviewInput] = useState("");
  const [previewStreaming, setPreviewStreaming] = useState(false);
  const [previewStreamText, setPreviewStreamText] = useState("");
  const [chatsUsed, setChatsUsed] = useState(0);
  const [showGate, setShowGate] = useState(false);
  const previewEndRef = useRef(null);

  const [dashMsgs, setDashMsgs] = useState([]);
  const [dashInput, setDashInput] = useState("");
  const [dashStreaming, setDashStreaming] = useState(false);
  const [dashStreamText, setDashStreamText] = useState("");
  const dashEndRef = useRef(null);

  // Generic tip for landing
  const [landingTipIdx, setLandingTipIdx] = useState(0);
  const [landingTipVis, setLandingTipVis] = useState(true);
  const GENERIC_TIPS = ["Automate savings the day you get paid — before you see it.","Your subscriptions are likely costing $80–$150/month you've forgotten about.","Investing $200/month at 22 beats $400/month at 32. Time wins.","An emergency fund keeps one bad month from becoming six.","The best investment account is the one you actually open today."];

  const up = (k,v) => setProfile(p=>({...p,[k]:v}));
  const expenses = ["rent","food","transport","subscriptions","other"].reduce((s,k)=>s+(parseFloat(profile[k])||0),0);
  const investable = Math.max(0,(parseFloat(profile.income)||0)-expenses);
  const healthScore = calcScore(profile, investable, expenses);

  useEffect(()=>{
    const el=previewEndRef.current; if(!el)return;
    const c=el.closest('.cp-msgs'); if(!c)return;
    if(c.scrollHeight-c.scrollTop-c.clientHeight<140) el.scrollIntoView({behavior:"smooth"});
  },[previewMsgs,previewStreamText]);

  useEffect(()=>{
    const el=dashEndRef.current; if(!el)return;
    const c=el.closest('.cs-msgs'); if(!c)return;
    if(c.scrollHeight-c.scrollTop-c.clientHeight<140) el.scrollIntoView({behavior:"smooth"});
  },[dashMsgs,dashStreamText]);

  useEffect(()=>{
    const i=setInterval(()=>{ setLandingTipVis(false); setTimeout(()=>{ setLandingTipIdx(n=>(n+1)%GENERIC_TIPS.length); setLandingTipVis(true); },500); },6000);
    return()=>clearInterval(i);
  },[]);

  // Generate personalized daily tip when dashboard loads
  useEffect(()=>{
    if(view==="dashboard" && profile.name && !dailyTip){
      setTipLoading(true);
      callAI(
        `Give a single, specific, actionable money tip for ${profile.name}, age ${profile.age}, income $${profile.income}/month, investable $${investable}/month, goal: ${profile.goal}, timeline: ${profile.timeline}, risk: ${profile.risk}. One sentence only. Make it feel personal and direct. No quotes, no prefix.`,
        "You are a sharp financial coach. Give exactly one sentence — specific, actionable, and personal. No filler. No quotes."
      ).then(tip=>{ setDailyTip(tip); setTipLoading(false); });
    }
  },[view]);

  useEffect(()=>{
    if(view==="dashboard" && profile.name && dashMsgs.length===0){
      setDashMsgs([{ role:"assistant", content:`Hey ${profile.name} — I've gone through your numbers. You have ${fmt(investable)} available to invest each month and your financial health score is ${healthScore}/100. Ask me anything and I'll help you push that number higher.` }]);
    }
  },[view]);

  const sendPreview = useCallback(async(text)=>{
    if(!text.trim()||previewStreaming||chatsUsed>=3)return;
    const newMsgs=[...previewMsgs,{role:"user",content:text}];
    setPreviewMsgs(newMsgs); setPreviewInput(""); setPreviewStreaming(true); setPreviewStreamText("");
    await streamChat(newMsgs.map(m=>({role:m.role,content:m.content})),
      "You are Novo — sharp, warm, direct AI financial coach. 3-4 sentences max. No jargon. No disclaimers. Genuinely helpful.",
      t=>setPreviewStreamText(t),
      full=>{ setPreviewMsgs(p=>[...p,{role:"assistant",content:full}]); setPreviewStreaming(false); setPreviewStreamText(""); const u=chatsUsed+1; setChatsUsed(u); if(u>=3)setTimeout(()=>setShowGate(true),900); },
      ()=>{ setPreviewMsgs(p=>[...p,{role:"assistant",content:"Something went wrong. Try again."}]); setPreviewStreaming(false); setPreviewStreamText(""); }
    );
  },[previewMsgs,previewStreaming,chatsUsed]);

  const sendDash = useCallback(async(text)=>{
    if(!text.trim()||dashStreaming)return;
    const newMsgs=[...dashMsgs,{role:"user",content:text}];
    setDashMsgs(newMsgs); setDashInput(""); setDashStreaming(true); setDashStreamText("");
    await streamChat(newMsgs.map(m=>({role:m.role,content:m.content})),
      `You are Novo — sharp, warm, direct AI financial coach. User: ${profile.name}, age ${profile.age}. Income: $${profile.income}/mo. Investable: ${fmt(investable)}/mo. Health score: ${healthScore}/100. Goal: ${profile.goal}. Timeline: ${profile.timeline}. Risk: ${profile.risk}. Be personal, direct, actionable. 3-5 sentences max unless breakdown needed. No specific stock/crypto picks.`,
      t=>setDashStreamText(t),
      full=>{ setDashMsgs(p=>[...p,{role:"assistant",content:full}]); setDashStreaming(false); setDashStreamText(""); },
      ()=>{ setDashMsgs(p=>[...p,{role:"assistant",content:"Something went wrong. Try again."}]); setDashStreaming(false); setDashStreamText(""); }
    );
  },[dashMsgs,dashStreaming,profile,investable,healthScore]);

  const generatePlan = async()=>{
    setView("dashboard"); setPlanText(""); setPlanDone(false);
    setTimeout(async()=>{
      await streamChat(
        [{role:"user",content:`Financial plan for ${profile.name}, age ${profile.age}. Income: $${profile.income}/mo. Expenses: $${expenses.toFixed(0)}/mo. Investable: $${investable.toFixed(0)}/mo. Goal: ${profile.goal}. Timeline: ${profile.timeline}. Risk: ${profile.risk}. Give: 1) 1-sentence honest assessment 2) How to split $${investable.toFixed(0)}/mo across investment types (% + 1 sentence each) 3) One thing to cut immediately 4) Realistic projection for ${profile.timeline}.`}],
        "Create a sharp personal financial plan. Direct, specific, motivating. Plain language. No disclaimers. Use line breaks between sections. Use ▸ for bullet points.",
        t=>setPlanText(t),
        full=>{ setPlanText(full); setPlanDone(true); },
        ()=>{ setPlanText("Could not generate plan. Please refresh."); setPlanDone(true); }
      );
    },300);
  };

  const tickers=["Financial Clarity","AI-Powered","Daily Coaching","Real Plans","No Jargon","Invest Smarter","Health Score","Goal Tracker"];

  // ── LANDING ──────────────────────────────────────────────────────────────────
  if(view==="landing") return(
    <div><style>{CSS}</style>
      {showGate&&(
        <div className="gate-overlay">
          <div className="gate-modal">
            <p className="gate-eyebrow">You've used your 3 free messages</p>
            <h2 className="gate-title">Your finances deserve<br/><em>a real plan.</em></h2>
            <p className="gate-sub">You've seen what Novo can do. Now let it build a complete financial plan, track your goals, and score your financial health — all tailored to you.</p>
            <div className="gate-perks">
              <div className="gate-perk"><div className="gate-perk-val">7</div><div className="gate-perk-label">Day Free Trial</div></div>
              <div className="gate-perk"><div className="gate-perk-val">∞</div><div className="gate-perk-label">AI Coaching</div></div>
              <div className="gate-perk"><div className="gate-perk-val">$0</div><div className="gate-perk-label">To Start</div></div>
            </div>
            <button className="gate-btn" onClick={()=>{ setShowGate(false); setView("onboard"); }}>Start My Free Trial →</button>
            <p className="gate-fine">No card required · Cancel anytime</p>
          </div>
        </div>
      )}
      <nav className="nav">
        <div className="logo">Novo</div>
        <div style={{display:"flex",gap:12,alignItems:"center"}}>
          {chatsUsed>0&&<div className="nav-pill">{3-chatsUsed} free {3-chatsUsed===1?"message":"messages"} left</div>}
          <button className="nav-btn" onClick={()=>setView("onboard")}>Start Free Trial</button>
        </div>
      </nav>
      <section className="hero">
        <div className="hero-glow"/>
        <div className="hero-left">
          <p className="hero-eyebrow">AI Financial Coaching</p>
          <h1 className="hero-title">Your money,<br/><em>finally clear.</em></h1>
          <p className="hero-sub">Ask Novo anything about your finances. Get real, direct answers — then let it build your complete financial plan.</p>
          <p className="hero-fine">Try 3 free messages below — no sign up needed</p>
        </div>
        <div className="hero-right">
          <div className="chat-preview">
            <div className="cp-header">
              <div className="cp-dot"/>
              <span className="cp-title">Novo — Financial Coach</span>
              <span className="cp-counter"><span>{Math.max(0,3-chatsUsed)}</span>/3 free</span>
            </div>
            <div className="cp-msgs">
              {previewMsgs.map((m,i)=>(
                <div key={i} className={`cp-msg ${m.role==="user"?"user":""}`}>
                  <div className={`cp-av ${m.role==="user"?"user":"ai"}`}>{m.role==="user"?"Y":"N"}</div>
                  <div className={`cp-bubble ${m.role==="user"?"user":"ai"}`}>{m.content}</div>
                </div>
              ))}
              {previewStreaming&&(
                <div className="cp-msg">
                  <div className="cp-av ai">N</div>
                  <div className="cp-bubble ai">{previewStreamText||<span style={{color:"var(--muted)",fontSize:12}}>Thinking...</span>}{previewStreamText&&<span className="cp-cursor"/>}</div>
                </div>
              )}
              <div ref={previewEndRef}/>
            </div>
            {previewMsgs.length<=1&&!previewStreaming&&(
              <div className="cp-starters">
                {["How do I start investing?","What do I do with $500?","Stop living paycheck to paycheck?"].map((s,i)=>(
                  <button key={i} className="cp-starter" onClick={()=>sendPreview(s)} disabled={chatsUsed>=3}>{s}</button>
                ))}
              </div>
            )}
            <div className="cp-inp-row">
              <input className="cp-inp" placeholder={chatsUsed>=3?"Start your free trial to continue...":"Ask anything about your money..."} value={previewInput} onChange={e=>setPreviewInput(e.target.value)} onKeyDown={e=>{ if(e.key==="Enter"){e.preventDefault();sendPreview(previewInput);}}} disabled={chatsUsed>=3||previewStreaming}/>
              <button className="cp-send" onClick={()=>sendPreview(previewInput)} disabled={chatsUsed>=3||previewStreaming||!previewInput.trim()}>↑</button>
            </div>
          </div>
        </div>
      </section>
      <div className="ticker"><div className="ticker-track">{[...tickers,...tickers,...tickers].map((t,i)=><span key={i} className="ticker-item"><span className="t-sep">◆</span>{t}</span>)}</div></div>
      <div className="section">
        <Reveal><p className="s-label">How It Works</p><h2 className="s-title">From zero to a real plan<br/>in minutes.</h2></Reveal>
        <div className="steps">
          {[{n:"01",t:"Try it free",d:"Ask Novo 3 questions. No sign up, no card. Real answers to real money questions."},{n:"02",t:"Build your plan",d:"Tell Novo your income, expenses, and goals. Get a complete personalized financial plan in seconds."},{n:"03",t:"Track & grow",d:"Check your financial health score, track your goal, and watch your numbers improve month over month."}].map((s,i)=>(
            <Reveal key={i} delay={i*.1}><div className="step"><div className="step-num">{s.n}</div><div className="step-title">{s.t}</div><div className="step-desc">{s.d}</div></div></Reveal>
          ))}
        </div>
      </div>
      <div className="section" style={{paddingTop:0}}>
        <Reveal><p className="s-label">What You Get</p><h2 className="s-title">Everything your finances<br/>have been missing.</h2></Reveal>
        <div className="feat-grid">
          {[{n:"01",t:"Your Financial Plan",d:"A real personalized plan showing exactly where your money should go."},{n:"02",t:"Financial Health Score",d:"A score from 0–100 grading your financial situation with specific areas to improve."},{n:"03",t:"Goal Progress Tracker",d:"Set your target, track your savings, and see exactly when you'll hit your goal."},{n:"04",t:"AI Coach, Always On",d:"Ask anything. Novo knows your full situation and gives tailored advice in real time."},{n:"05",t:"Spending Breakdown",d:"Interactive chart showing exactly where your money goes each month."},{n:"06",t:"Projection Calculator",d:"See what your money grows to with an interactive calculator you adjust in real time."}].map((f,i)=>(
            <Reveal key={i} delay={i*.06}><div className="feat"><div className="feat-num">{f.n}</div><h3 className="feat-title">{f.t}</h3><p className="feat-desc">{f.d}</p></div></Reveal>
          ))}
        </div>
      </div>
      <div className="quote-section">
        <Reveal><p className="quote-text">"Most people don't need a financial advisor. They need clarity. Novo gives you that."</p><p className="quote-attr">The idea behind Novo</p></Reveal>
      </div>
      <div className="section" style={{paddingTop:60,paddingBottom:60}}>
        <Reveal><div className="tip-bar"><span className="tip-label">Today</span><div className="tip-div"/><p className="tip-text" style={{opacity:landingTipVis?1:0}}>{GENERIC_TIPS[landingTipIdx]}</p></div></Reveal>
      </div>
      <div style={{borderTop:"1px solid var(--border)",borderBottom:"1px solid var(--border)",padding:"88px 52px",textAlign:"center",background:"rgba(200,168,75,.02)"}}>
        <Reveal>
          <p style={{fontFamily:"var(--D)",fontSize:"clamp(30px,4vw,50px)",color:"#ede5d2",marginBottom:16,fontWeight:500,lineHeight:1.1}}>Ready for a real<br/><em style={{color:"var(--gold)"}}>financial plan?</em></p>
          <p style={{fontSize:14,color:"var(--muted)",marginBottom:40,fontWeight:300}}>7 days free. No card. No catch.</p>
          <button className="nav-btn" style={{padding:"18px 56px",fontSize:11,letterSpacing:3}} onClick={()=>setView("onboard")}>Start Free Trial →</button>
        </Reveal>
      </div>
      <footer className="footer"><div className="footer-logo">Novo</div><p className="footer-note">Educational purposes only · Not financial advice · © 2026 Novo</p></footer>
    </div>
  );

  // ── ONBOARDING ───────────────────────────────────────────────────────────────
  if(view==="onboard") return(
    <div><style>{CSS}</style>
      <div className="ob-page">
        <nav className="nav"><div className="logo" onClick={()=>setView("landing")}>Novo</div><div className="nav-pill">Step {obStep+1} of 3</div></nav>
        <div className="ob-body">
          <div className="ob-card">
            <div className="ob-prog">{[0,1,2].map(i=><div key={i} className="ob-seg" style={{background:i<obStep?"var(--gold)":i===obStep?"rgba(200,168,75,.5)":"rgba(255,255,255,.07)"}}/>)}</div>
            {obStep===0&&<><p className="ob-step-label">Step 1 — About You</p><h2 className="ob-title">Let's get to know you.</h2>
              <div className="two"><div className="field"><label>First Name</label><input placeholder="Your name" value={profile.name} onChange={e=>up("name",e.target.value)}/></div><div className="field"><label>Age</label><input type="number" placeholder="24" value={profile.age} onChange={e=>up("age",e.target.value)}/></div></div>
              <div className="field"><label>Monthly Income ($)</label><input type="number" placeholder="3500" value={profile.income} onChange={e=>up("income",e.target.value)}/></div>
              <div className="field"><label>What do you do? (Optional)</label><input placeholder="e.g. Retail worker, freelancer..." value={profile.job} onChange={e=>up("job",e.target.value)}/></div>
              <button className="btn-p" disabled={!profile.name||!profile.age||!profile.income} onClick={()=>setObStep(1)}>Continue →</button>
              <button className="btn-g" onClick={()=>setView("landing")}>← Back</button></>}
            {obStep===1&&<><p className="ob-step-label">Step 2 — Your Expenses</p><h2 className="ob-title">Where does your money go?</h2>
              <div className="two">{[["rent","Rent / Housing"],["food","Food / Groceries"],["transport","Transport"],["subscriptions","Subscriptions"],["other","Everything Else"]].map(([k,l])=><div key={k} className="field"><label>{l} ($)</label><input type="number" placeholder="0" value={profile[k]} onChange={e=>up(k,e.target.value)}/></div>)}</div>
              <div className="invest-box"><div className="invest-label">Available to Invest Monthly</div><div className="invest-val"><AnimNum value={investable}/></div></div>
              <button className="btn-p" onClick={()=>setObStep(2)}>Continue →</button>
              <button className="btn-g" onClick={()=>setObStep(0)}>← Back</button></>}
            {obStep===2&&<><p className="ob-step-label">Step 3 — Your Goals</p><h2 className="ob-title">What are you building toward?</h2>
              <div className="field"><label>Your Financial Goal</label><input placeholder="e.g. Build savings, invest, buy a car..." value={profile.goal} onChange={e=>up("goal",e.target.value)}/></div>
              <div className="field"><label>Timeline</label><select value={profile.timeline} onChange={e=>up("timeline",e.target.value)}><option value="">Select timeline...</option>{["6 months","1 year","3 years","5 years","10+ years"].map(t=><option key={t}>{t}</option>)}</select></div>
              <div className="field"><label>Risk Tolerance</label><div className="risk-row">{["conservative","moderate","aggressive"].map(r=><div key={r} className={`risk-opt ${profile.risk===r?"on":""}`} onClick={()=>up("risk",r)}>{r}</div>)}</div></div>
              <button className="btn-p" disabled={!profile.goal||!profile.timeline} onClick={generatePlan}>Generate My Plan →</button>
              <button className="btn-g" onClick={()=>setObStep(1)}>← Back</button></>}
          </div>
        </div>
      </div>
    </div>
  );

  // ── DASHBOARD ────────────────────────────────────────────────────────────────
  return(
    <div className="dash"><style>{CSS}</style>
      <nav className="nav">
        <div className="logo" onClick={()=>setView("landing")}>Novo</div>
        <div style={{display:"flex",gap:12,alignItems:"center"}}>
          <div className="nav-pill">Trial — 7 days left</div>
          <button className="nav-btn">Upgrade to Pro</button>
        </div>
      </nav>
      <div className="dash-body">
        <div className="dash-main">
          <div style={{animation:"fadeUp .5s ease"}}>
            <p className="dash-greeting">Good day, <em>{profile.name}</em>.</p>
            <p className="dash-sub">Here's your complete financial picture.</p>
          </div>

          {/* Stats row with health score */}
          <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:12,animation:"fadeUp .5s ease .06s both"}}>
            <div className="stat"><div className="stat-label">Monthly Income</div><div className="stat-val">{fmt(parseFloat(profile.income))}</div></div>
            <div className="stat"><div className="stat-label">Monthly Expenses</div><div className="stat-val">{fmt(expenses)}</div></div>
            <div className="stat"><div className="stat-label">To Invest</div><div className="stat-val hi"><AnimNum value={investable}/></div></div>
            <div className="stat" style={{background:"rgba(200,168,75,.04)",border:"1px solid rgba(200,168,75,.2)"}}>
              <div className="stat-label">Health Score</div>
              <div style={{display:"flex",alignItems:"baseline",gap:4}}>
                <div className="stat-val hi">{healthScore}</div>
                <div style={{fontSize:12,color:"var(--muted)"}}>/100</div>
              </div>
              <div style={{fontSize:10,color:scoreLabel(healthScore).color,marginTop:4,letterSpacing:1}}>{scoreLabel(healthScore).label.toUpperCase()}</div>
            </div>
          </div>

          {/* Main tabbed card */}
          <div className="d-card" style={{animation:"fadeUp .5s ease .12s both"}}>
            <div className="tabs">
              {[["plan","Your Plan"],["health","Health Score"],["goal","Goal Tracker"],["spending","Spending"],["projection","Projection"]].map(([k,l])=>(
                <button key={k} className={`tab ${dashTab===k?"on":""}`} onClick={()=>setDashTab(k)}>{l}</button>
              ))}
            </div>

            {dashTab==="plan"&&(
              <div>
                <div className="d-card-label">AI-Generated Financial Plan</div>
                {planText
                  ? <div className="plan-text">{planText}{!planDone&&<span className="plan-cursor"/>}</div>
                  : <div className="plan-dots"><div className="plan-dot"/><div className="plan-dot"/><div className="plan-dot"/><span style={{fontSize:13,color:"var(--muted)",marginLeft:10,fontWeight:300}}>Generating your plan...</span></div>
                }
              </div>
            )}

            {dashTab==="health"&&(
              <div>
                <div className="d-card-label">Financial Health Score</div>
                <HealthScore score={healthScore}/>
                <div style={{marginTop:20,padding:"16px 18px",background:"rgba(200,168,75,.05)",border:"1px solid var(--border)"}}>
                  <div style={{fontSize:10,letterSpacing:2,textTransform:"uppercase",color:"var(--gold)",marginBottom:8}}>How to improve your score</div>
                  <div style={{fontSize:13,color:"var(--text)",lineHeight:1.7,fontWeight:300}}>
                    {healthScore<50 && "Focus on reducing expenses below 70% of income and building a small emergency fund first."}
                    {healthScore>=50 && healthScore<65 && "You're on the right track. Increase your savings rate to 15%+ and ensure you have 3 months expenses saved."}
                    {healthScore>=65 && healthScore<80 && "Solid foundation. Diversify your investments and consider increasing your monthly contribution by 10%."}
                    {healthScore>=80 && "Excellent financial health. Stay consistent, increase contributions with any raises, and review your plan quarterly."}
                  </div>
                </div>
              </div>
            )}

            {dashTab==="goal"&&(
              <div>
                <div className="d-card-label">Goal Progress Tracker</div>
                <GoalTracker profile={profile} investable={investable}/>
              </div>
            )}

            {dashTab==="spending"&&(
              <div>
                <div className="d-card-label">Where Your Money Goes</div>
                <SpendingChart profile={profile} expenses={expenses}/>
              </div>
            )}

            {dashTab==="projection"&&(
              <div>
                <div className="d-card-label">Investment Growth Calculator</div>
                <ProjectionCalc investable={investable}/>
              </div>
            )}
          </div>

          {/* Personalized daily tip */}
          <div className="tip-dash" style={{animation:"fadeUp .5s ease .2s both"}}>
            <span className="tip-dash-label">Today's Tip</span>
            <p className="tip-dash-text">
              {tipLoading ? <span style={{color:"var(--muted)",fontSize:12,fontStyle:"normal",letterSpacing:1}}>Generating your tip...</span> : dailyTip}
            </p>
          </div>
        </div>

        {/* Chat sidebar */}
        <div className="chat-side" style={{animation:"fadeUp .5s ease .1s both"}}>
          <div className="cs-head"><div className="cs-dot"/><div><div className="cs-title">Novo Coach</div><div className="cs-sub">Score: {healthScore}/100 · {fmt(investable)}/mo to invest</div></div></div>
          <div className="cs-msgs">
            {dashMsgs.map((m,i)=>(
              <div key={i} className={`cm ${m.role==="user"?"u":""}`}>
                <div className={`cm-av ${m.role==="user"?"u":"ai"}`}>{m.role==="user"?"Y":"N"}</div>
                <div className={`cm-b ${m.role==="user"?"u":"ai"}`}>{m.content}</div>
              </div>
            ))}
            {dashStreaming&&(
              <div className="cm"><div className="cm-av ai">N</div>
                <div className="cm-b ai">{dashStreamText||<span style={{color:"var(--muted)",fontSize:12}}>Thinking...</span>}{dashStreamText&&<span className="cm-cursor"/>}</div>
              </div>
            )}
            <div ref={dashEndRef}/>
          </div>
          {dashMsgs.length<=1&&(
            <div className="cs-sugg">
              {["How do I raise my score?","How do I invest this?","What should I cut?","When will I hit my goal?"].map((s,i)=>(
                <button key={i} className="cs-sq" onClick={()=>sendDash(s)}>{s}</button>
              ))}
            </div>
          )}
          <div className="cs-inp-row">
            <textarea className="cs-inp" placeholder="Ask Novo..." value={dashInput} onChange={e=>setDashInput(e.target.value)} onKeyDown={e=>{ if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();sendDash(dashInput);setDashInput("");}}} rows={1}/>
            <button className="cs-send" onClick={()=>{ sendDash(dashInput);setDashInput(""); }} disabled={dashStreaming||!dashInput.trim()}>↑</button>
          </div>
        </div>
      </div>
    </div>
  );
}