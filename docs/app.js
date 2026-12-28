const D=window.DMV,$=id=>document.getElementById(id),M=D.months,names=Object.keys(D.geo),metro=names[0],counties=names.slice(1);
const MES=["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"];
const mlab=m=>MES[+m.slice(5,7)-1]+" "+m.slice(0,4);
const fmt=(v,k)=>v==null?"s.d.":k==="num"?v.toFixed(2)+"%":k==="usd"?"$"+Math.round(v).toLocaleString("en-US"):k==="pct"?(v*100).toFixed(1)+"%":Math.round(v).toLocaleString("en-US");
const sg=(v,u="%")=>v==null?"s.d.":(v>0?"+":"")+v.toFixed(1)+u;
const isPct=k=>D.metrics[k].fmt==="pct";
function chg(g,k,i,lag){const s=D.geo[g][k],a=s[i],b=s[i-lag];if(a==null||b==null||(!isPct(k)&&!b))return null;return isPct(k)?(a-b)*100:(a/b-1)*100}
const weak=(g,i)=>D.geo[g].flag[i]===1||(D.geo[g].active[i]??0)<50;
const SHORT={"Precio de lista mediano":"Precio","Precio por pie cuadrado":"$/pie²","Listados activos":"Activos","Listados nuevos":"Nuevos","Ventas pendientes":"Pendientes","Días en el mercado (mediana)":"Días","Listados con rebaja de precio":"Con rebaja","Cuota mensual estimada":"Cuota"};
/* cuota mensual: 20% de entrada, 30 años, tasa promedio del mes */
const rateOf=m=>{const r=D.mortgage?D.mortgage.rate.filter((_,j)=>D.mortgage.date[j].slice(0,7)===m):[];return r.length?r.reduce((a,b)=>a+b,0)/r.length:null};
if(D.mortgage){D.metrics.pay={label:"Cuota mensual estimada",fmt:"usd"};const R=M.map(rateOf);
  for(const g of names)D.geo[g].pay=D.geo[g].price.map((p,i)=>p==null||R[i]==null?null:p*.8*(R[i]/1200)/(1-(1+R[i]/1200)**-360))}
const small=(g,i,lag=12)=>(D.geo[g].active[i]??0)<50||(D.geo[g].active[i-lag]??0)<50;
const esc=s=>s.replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/</g,"&lt;");
const tip=t=>` data-tip="${esc(t)}"`;
document.addEventListener("mousemove",e=>{const el=e.target.closest("[data-tip]"),t=$("tip");if(!el){t.style.display="none";return}t.textContent=el.dataset.tip;t.style.display="block";t.style.left=Math.min(e.clientX+12,innerWidth-t.offsetWidth-8)+"px";t.style.top=e.clientY+14+"px"});
const svg=(w,h,body)=>`<svg viewBox="0 0 ${w} ${h}" role="img">${body}</svg>`;
function ticks(lo,hi,n=5){if(lo===hi){lo-=1;hi+=1}const r=(hi-lo)/n,p=10**Math.floor(Math.log10(r)),s=[1,2,2.5,5,10].find(x=>x*p>=r)*p,out=[];for(let v=Math.floor(lo/s)*s;v<hi+s-1e-9;v+=s)out.push(+v.toFixed(8));return out}
const axis=(v,k)=>k==="pct"?(v*100).toFixed(0)+"%":k==="usd"?(v>=1000?"$"+v/1000+"k":"$"+v):v.toLocaleString("en-US");

function lines(el,labels,sets,k,h=300){
  const w=$(el).clientWidth||520;
  const all=sets.flatMap(s=>s.v).filter(v=>v!=null);if(!all.length){$(el).innerHTML="<p>Sin datos.</p>";return}
  const t=ticks(Math.min(...all),Math.max(...all)),lo=t[0],hi=t.at(-1),L=54,R=12,T=8,B=22;
  const x=i=>L+i*(w-L-R)/Math.max(labels.length-1,1),y=v=>T+(hi-v)/(hi-lo)*(h-T-B);
  let b=t.map(v=>`<line x1="${L}" x2="${w-R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--grid)"/><text x="${L-6}" y="${y(v)+4}" text-anchor="end">${axis(v,k)}</text>`).join("");
  labels.forEach((m,i)=>{if(m.slice(5,7)==="01"&&(i===0||labels[i-1].slice(0,4)!==m.slice(0,4)))b+=`<text x="${x(i)}" y="${h-5}" text-anchor="middle">${m.slice(0,4)}</text>`});
  for(const s of sets){let d="",pen=false;s.v.forEach((v,i)=>{if(v==null){pen=false;return}d+=(pen?"L":"M")+x(i)+" "+y(v);pen=true});b+=`<path d="${d}" fill="none" stroke="${s.c}" stroke-width="2"/>`}
  const step=(w-L-R)/Math.max(labels.length-1,1);
  labels.forEach((m,i)=>{b+=`<rect x="${x(i)-step/2}" y="${T}" width="${step}" height="${h-T-B}" fill="transparent"${tip(mlab(m.slice(0,7))+(m.length>7?" ("+m+")":"")+" | "+sets.map(s=>s.n+": "+fmt(s.v[i],k)).join(" | "))}/>`});
  $(el).innerHTML=svg(w,h,b)}

function rank(k,i){
  const rows=counties.filter(g=>!small(g,i)).map(g=>({g,v:chg(g,k,i,12)})).filter(r=>r.v!=null).sort((a,b)=>b.v-a.v),u=isPct(k)?" pp":"%";
  const W=Math.min(520,$("rank").clientWidth||520),rh=23,L=150,R=56,max=Math.max(1,...rows.map(r=>Math.abs(r.v))),neg=rows.some(r=>r.v<0),pos=rows.some(r=>r.v>0);
  const P=W-L-R,zero=neg&&pos?L+40+(P-40)/2:neg?W-R:L, sc=neg&&pos?(P-40)/2/max:P/max*.88;
  let b=`<line x1="${zero}" x2="${zero}" y1="0" y2="${rows.length*rh}" stroke="var(--mut)"/>`;
  rows.forEach((r,j)=>{const y=j*rh+4,len=Math.abs(r.v)*sc,x=r.v<0?zero-len:zero,star=weak(r.g,i)?" *":"";
    b+=`<g${tip(r.g+": "+sg(r.v,u)+" interanual, nivel "+fmt(D.geo[r.g][k][i],D.metrics[k].fmt))}><text x="${L-48}" y="${y+11}" text-anchor="end">${r.g}${star}</text><rect x="${x}" y="${y}" width="${Math.max(len,1)}" height="15" rx="3" fill="${r.v<0?"var(--neg)":"var(--s1)"}"/><text class="v" x="${r.v<0?x-4:x+len+4}" y="${y+11}" text-anchor="${r.v<0?"end":"start"}">${sg(r.v,u)}</text></g>`});
  $("rank").innerHTML=svg(W,rows.length*rh+4,b)}

function scatter(i,sel){
  const pts=names.filter(g=>!small(g,i)).map(g=>({g,x:chg(g,"active",i,12),y:chg(g,"price",i,12)})).filter(p=>p.x!=null&&p.y!=null);
  if(!pts.length){$("scat").innerHTML="<p>Sin datos.</p>";return}
  const W=Math.min(520,$("scat").clientWidth||520),H=340,L=46,R=16,T=10,B=34,tx=ticks(Math.min(0,...pts.map(p=>p.x)),Math.max(0,...pts.map(p=>p.x))),ty=ticks(Math.min(0,...pts.map(p=>p.y)),Math.max(0,...pts.map(p=>p.y)));
  const x=v=>L+(v-tx[0])/(tx.at(-1)-tx[0])*(W-L-R),y=v=>T+(ty.at(-1)-v)/(ty.at(-1)-ty[0])*(H-T-B);
  let b=tx.map(v=>`<line y1="${T}" y2="${H-B}" x1="${x(v)}" x2="${x(v)}" stroke="var(--${v===0?"mut":"grid"})"/><text x="${x(v)}" y="${H-B+14}" text-anchor="middle">${v}%</text>`).join("");
  b+=ty.map(v=>`<line x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--${v===0?"mut":"grid"})"/><text x="${L-6}" y="${y(v)+4}" text-anchor="end">${v}%</text>`).join("");
  b+=`<text x="${(L+W-R)/2}" y="${H-3}" text-anchor="middle">Listados activos</text><text transform="rotate(-90)" x="${-(T+H-B)/2}" y="10" text-anchor="middle">Precio de lista</text>`;
  pts.sort((a,c)=>(a.g===sel)-(c.g===sel));
  const extremes=new Set([sel,...["x","y"].flatMap(a=>{const s=[...pts].sort((p,q)=>p[a]-q[a]);return [s[0].g,s.at(-1).g]})]);
  for(const p of pts){const on=p.g===sel;b+=`<circle cx="${x(p.x)}" cy="${y(p.y)}" r="${on?8:5.5}" fill="var(--${on?"s2":"s1"})" stroke="var(--card)" stroke-width="2"${tip(p.g+(weak(p.g,i)?" *":"")+": activos "+sg(p.x)+", precio "+sg(p.y))}/>`;
    if(extremes.has(p.g)){const right=x(p.x)<W*.7;b+=`<text class="v" x="${x(p.x)+(right?10:-10)}" y="${y(p.y)+4}" text-anchor="${right?"start":"end"}">${p.g.replace(/, (MD|VA)$/,"").replace("Área metro Washington","Metro")}${weak(p.g,i)?" *":""}</text>`}}
  $("scat").innerHTML=svg(W,H,b)}

function heat(k,i){
  const idx=[...Array(24)].map((_,j)=>i-23+j).filter(j=>j>=12),u=isPct(k)?" pp":"%";
  const all=names.flatMap(g=>idx.map(j=>chg(g,k,j,12))).filter(v=>v!=null).map(Math.abs).sort((a,b)=>a-b);
  const cap=all[Math.floor(all.length*.95)]||1,W=1100,L=170,cw=(W-L-12)/idx.length,rh=22;let b="";
  names.forEach((g,r)=>{b+=`<text x="${L-8}" y="${r*rh+15}" text-anchor="end">${g}</text>`;
    idx.forEach((j,c)=>{const v=small(g,j)?null:chg(g,k,j,12),p=v==null?0:Math.min(Math.abs(v)/cap,1)*100;
      b+=`<rect x="${L+c*cw+1}" y="${r*rh+1}" width="${cw-2}" height="${rh-2}" rx="2" fill="${v==null?"transparent":`color-mix(in oklab, var(--${v<0?"neg":"s1"}) ${p}%, var(--mid))`}"${tip(g+", "+mlab(M[j])+": "+(small(g,j)?"muestra pequeña":sg(v,u))+(weak(g,j)?" *":""))}/>`})});
  idx.forEach((j,c)=>{if(c%3===(idx.length-1)%3)b+=`<text x="${L+c*cw+cw/2}" y="${names.length*rh+14}" text-anchor="middle">${mlab(M[j])}</text>`});
  b+=`<text x="${W}" y="${names.length*rh+34}" text-anchor="end">Color saturado desde ±${cap.toFixed(0)}${u}</text>`;
  $("heat").innerHTML=svg(W,names.length*rh+38,b)}

function render(){
  const g=$("geo").value,c=$("cmp").value,k=$("met").value,i=+$("mon").value,met=D.metrics[k];
  $("sub").textContent="Washington DC, Maryland y Virginia. Datos hasta "+mlab(M.at(-1))+". Vista: "+mlab(M[i])+". Actualizado el "+D.generated+"."+(D.stale.length?" Sin actualizar en esta descarga: "+D.stale.join("; ")+".":"");
  $("kpis").innerHTML=Object.entries(D.metrics).map(([q,m])=>{const u=isPct(q)?" pp":"%";return `<div class="card"><small>${m.label}</small><b>${fmt(D.geo[g][q][i],m.fmt)}</b><small>${sg(chg(g,q,i,12),u)} interanual</small><small>${sg(chg(g,q,i,1),u)} mensual</small></div>`}).join("");
  const sets=[{n:g,v:D.geo[g][k].slice(0,i+1),c:"var(--s1)"}];if(c&&c!==g)sets.push({n:c,v:D.geo[c][k].slice(0,i+1),c:"var(--s2)"});
  $("tTrend").textContent=met.label;$("leg").innerHTML=sets.map(s=>`<span><i style="background:${s.c}"></i>${s.n}</span>`).join("");
  lines("trend",M.slice(0,i+1),sets,met.fmt);
  $("tRank").textContent="Ranking: "+met.label.toLowerCase();$("sRank").textContent="Variación interanual, "+mlab(M[i])+".";rank(k,i);
  scatter(i,g);$("tHeat").textContent="Mapa de calor: "+met.label.toLowerCase();heat(k,i);
  $("sTab").textContent=mlab(M[i])+". Entre paréntesis, variación interanual.";
  $("tab").innerHTML="<tr><th>Zona</th>"+Object.values(D.metrics).map(m=>`<th>${SHORT[m.label]||m.label}</th>`).join("")+"</tr>"+names.map(n=>`<tr><td>${n}${weak(n,i)?" *":""}</td>`+Object.entries(D.metrics).map(([q,m])=>`<td>${fmt(D.geo[n][q][i],m.fmt)} <span style="color:var(--mut)">(${sg(chg(n,q,i,12),isPct(q)?" pp":"%")})</span></td>`).join("")+"</tr>").join("");
  extra(g,i)}

function extra(g,i){
  const box=$("extra"),miss=[],draw=[],end=M[i];box.innerHTML="";
  const card=(t,p,id)=>box.insertAdjacentHTML("beforeend",`<section class="card"><h2>${t}</h2><p>${p}</p><div id="${id}"></div></section>`);
  if(D.mortgage){const n=D.mortgage.date.filter(d=>d.slice(0,7)<=end).length;
    card("Tasa hipotecaria fija a 30 años",`Freddie Mac PMMS, semanal (%). Último dato de la vista: ${D.mortgage.rate[n-1].toFixed(2)}% (${D.mortgage.date[n-1]}).`,"rate");
    draw.push(()=>lines("rate",D.mortgage.date.slice(0,n),[{n:"30 años",v:D.mortgage.rate.slice(0,n),c:"var(--s1)"}],"num",240))}
  else miss.push("tasa hipotecaria (Freddie Mac)");
  if(D.zhvi){const z=[g,$("cmp").value,"Washington DC"].find(x=>D.zhvi.geo[x]),s=D.zhvi.geo[z],n=D.zhvi.month.filter(m=>m<=end).length,j=n-1;
    card("Valor típico de la vivienda",`${z}. Índice ZHVI de Zillow a ${D.zhvi.month[j]}, variación interanual: ${j>=12?sg((s[j]/s[j-12]-1)*100):"s.d."}.`,"zh");
    draw.push(()=>lines("zh",D.zhvi.month.slice(0,n),[{n:z,v:s.slice(0,n),c:"var(--s1)"}],"usd",240))}
  else miss.push("valor típico de vivienda (Zillow ZHVI)");
  draw.forEach(f=>f());
  $("miss").textContent=(D.omitted.length?"Sin datos en el último mes, por eso no aparecen: "+D.omitted.join("; ")+". ":"")+(miss.length?"Todavía no incluido en esta actualización: "+miss.join("; ")+".":"")}

const opt=(v,t)=>`<option value="${v}">${t}</option>`;
$("geo").innerHTML=names.map(n=>opt(n,n)).join("");
$("cmp").innerHTML=opt("","Ninguna")+names.map(n=>opt(n,n)).join("");$("cmp").value="Fairfax County, VA";
$("met").innerHTML=Object.entries(D.metrics).map(([k,m])=>opt(k,m.label)).join("");
$("mon").innerHTML=M.map((m,i)=>i>=12?opt(i,mlab(m)):"").reverse().join("");
for(const id of ["geo","cmp","met","mon"])$(id).addEventListener("change",render);
render();
let W0=innerWidth;addEventListener("resize",()=>{if(innerWidth!==W0){W0=innerWidth;render()}});
