const D=window.ZIPS,B=window.BARRIOS,$=id=>document.getElementById(id),M=D.months,zips=Object.keys(D.zips);
const MES=["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"],mlab=m=>MES[+m.slice(5,7)-1]+" "+m.slice(0,4);
const fmt=(v,f)=>v==null?"s.d.":f==="ratio"?v.toFixed(1):f==="usd"?"$"+Math.round(v).toLocaleString("en-US"):f==="pct"?(v*100).toFixed(1)+"%":Math.round(v).toLocaleString("en-US");
const sg=(v,u)=>v==null?"s.d.":(v>0?"+":"")+v.toFixed(1)+u;
const esc=s=>String(s).replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/</g,"&lt;");
const LAG={yoy:12,mom:1,y5:60},unit=k=>D.metrics[k].fmt==="pct"?" pp":"%";
const zi=(s,i)=>s[i]!=null?i:s[i-1]!=null?i-1:s[i-2]!=null?i-2:i; /* Zillow puede publicar después que Realtor */
function val(z,k,mode,i){const s=D.zips[z].s[k];if(k==="zhvi")i=zi(s,i);const a=s[i];if(mode==="level")return a;const b=s[i-LAG[mode]];if(a==null||b==null)return null;return D.metrics[k].fmt==="pct"?(a-b)*100:b?(a/b-1)*100:null}
const small=(z,i,lag=0)=>{const a=D.zips[z].s.active;return(a[i]??0)<20||(lag>0&&i>=lag&&(a[i-lag]??0)<20)};
const weak=(z,i,lag=0)=>{const s=D.zips[z].s;return s.flag[i]===1||(s.active[i]??0)<20||(lag>0&&i>=lag&&(s.active[i-lag]??0)<20)};
/* indicador derivado: listados activos por cada venta pendiente */
D.metrics.ratio={label:"Activos por venta pendiente",fmt:"ratio"};
for(const z of zips){const s=D.zips[z].s;s.ratio=s.active.map((a,i)=>a!=null&&s.pending[i]?a/s.pending[i]:null)}
/* cuota mensual: 20% de entrada, 30 años, tasa promedio del mes */
const MR=window.DMV&&window.DMV.mortgage;
if(MR){D.metrics.pay={label:"Cuota mensual estimada",fmt:"usd"};
  const R=M.map(m=>{const r=MR.rate.filter((_,j)=>MR.date[j].slice(0,7)===m);return r.length?r.reduce((a,b)=>a+b,0)/r.length:null});
  for(const z of zips){const s=D.zips[z].s;s.pay=s.price.map((p,i)=>p==null||R[i]==null?null:p*.8*(R[i]/1200)/(1-(1+R[i]/1200)**-360))}}
const CPI=(window.DMV&&window.DMV.cpi)||null;
const cpiAt=m=>{if(!CPI)return null;if(CPI[m])return CPI[m];const k=Object.keys(CPI).filter(x=>x<m).sort().pop();return k?CPI[k]:null};
const inflation=(i,lag)=>{const m=M[i],t=+m.slice(0,4)*12+ +m.slice(5,7)-1-lag,b=Math.floor(t/12)+"-"+String(t%12+1).padStart(2,"0"),x=cpiAt(m),y=cpiAt(b);return x&&y?(x/y-1)*100:null};
let sel=null,sortK="v",dir=-1,vb,full,nbK=3,nbD=-1;

/* proyección equirectangular ajustada a la latitud */
const K=Math.cos(38.9*Math.PI/180),P=([x,y])=>[x*K*1000,-y*1000],paths={},boxes={};
for(const z of zips){let d="",bx=[1e9,1e9,-1e9,-1e9];for(const r of D.shapes[z]){r.forEach((c,j)=>{const[x,y]=P(c);bx=[Math.min(bx[0],x),Math.min(bx[1],y),Math.max(bx[2],x),Math.max(bx[3],y)];d+=(j?"L":"M")+x.toFixed(1)+" "+y.toFixed(1)});d+="Z"}paths[z]=d;boxes[z]=bx}
const map=$("map");const cpath=rings=>rings.map(r=>r.map((c,j)=>{const[x,y]=P(c);return(j?"L":"M")+x.toFixed(1)+" "+y.toFixed(1)}).join("")+"Z").join("");
map.innerHTML=`<g id="gz">${zips.map(z=>`<path data-z="${z}" d="${paths[z]}"/>`).join("")}</g><g id="gc">${Object.entries(D.counties).map(([n,r])=>`<path class="halo" d="${cpath(r)}"/><path class="county" data-c="${n.replace(/"/g,"")}" d="${cpath(r)}"/>`).join("")}</g>`;
const els=Object.fromEntries([...$("gz").children].map(e=>[e.dataset.z,e]));
const setVB=()=>map.setAttribute("viewBox",vb.join(" "));
function fit(list){const b=list.reduce((a,z)=>[Math.min(a[0],boxes[z][0]),Math.min(a[1],boxes[z][1]),Math.max(a[2],boxes[z][2]),Math.max(a[3],boxes[z][3])],[1e9,1e9,-1e9,-1e9]);const p=(b[2]-b[0])*.03;vb=[b[0]-p,b[1]-p,b[2]-b[0]+2*p,b[3]-b[1]+2*p];setVB()}
function zoom(f,cx=vb[0]+vb[2]/2,cy=vb[1]+vb[3]/2){vb=[cx-(cx-vb[0])*f,cy-(cy-vb[1])*f,vb[2]*f,vb[3]*f];setVB()}
const toSvg=(x,y)=>{const p=new DOMPoint(x,y).matrixTransform(map.getScreenCTM().inverse());return[p.x,p.y]};
const ptr=new Map();let moved=0,down=null;
map.addEventListener("pointerdown",e=>{ptr.set(e.pointerId,[e.clientX,e.clientY]);if(ptr.size===1){moved=0;down=e.target.dataset.z}else moved=99});
map.addEventListener("pointermove",e=>{hover(e);const old=ptr.get(e.pointerId);if(!old)return;const now=[e.clientX,e.clientY],other=[...ptr].find(([id])=>id!==e.pointerId);
  if(other){const o=other[1],d0=Math.hypot(old[0]-o[0],old[1]-o[1]),d1=Math.hypot(now[0]-o[0],now[1]-o[1]);if(d0&&d1)zoom(d0/d1,...toSvg((now[0]+o[0])/2,(now[1]+o[1])/2))}
  else{const a=toSvg(...old),b=toSvg(...now);vb[0]+=a[0]-b[0];vb[1]+=a[1]-b[1];setVB();moved+=Math.hypot(now[0]-old[0],now[1]-old[1])}
  ptr.set(e.pointerId,now)});
addEventListener("pointerup",e=>{if(ptr.delete(e.pointerId)&&!ptr.size&&moved<6&&down){pick(down);down=null}});
addEventListener("pointercancel",e=>ptr.delete(e.pointerId));
map.addEventListener("wheel",e=>{e.preventDefault();zoom(e.deltaY>0?1.2:1/1.2,...toSvg(e.clientX,e.clientY))},{passive:false});
function hover(e){const t=$("tip"),z=e.target.dataset?.z;if(!z||e.pointerType!=="mouse"){t.style.display="none";return}
  const k=$("met").value,mode=$("mode").value,i=+$("mon").value,v=val(z,k,mode,i);
  t.textContent=`${z} ${D.zips[z].city} (${D.zips[z].county}): ${mode==="level"?fmt(v,D.metrics[k].fmt):sg(v,unit(k))}${weak(z,i,LAG[mode]||0)?" *":""}`;t.style.display="block";
  t.style.left=Math.min(e.clientX+12,innerWidth-t.offsetWidth-8)+"px";t.style.top=e.clientY+14+"px"}
map.addEventListener("pointerleave",()=>$("tip").style.display="none");

const DEF={
 pay:"Pago mensual de capital e interés de un préstamo a 30 años por el 80% del precio de lista mediano, a la tasa promedio del mes. No incluye impuestos, seguro ni gastos.",
 price:"Precio pedido que deja la mitad de los anuncios activos por encima y la mitad por debajo. No es el precio al que se cierra la venta.",
 zhvi:"Estimación de Zillow del valor de una vivienda típica de la zona (tramo central del mercado, percentiles 33 a 67), esté o no en venta. Suavizada y desestacionalizada.",
 ppsf:"Precio de lista dividido para la superficie (mediana). Permite comparar viviendas de distinto tamaño. 1 pie² equivale a 0,093 m².",
 active:"Viviendas anunciadas en venta y disponibles durante el mes, sin contar las que ya tienen oferta aceptada. Es el stock o inventario.",
 new:"Anuncios que entraron al mercado durante el mes. Mide la oferta nueva.",
 pending:"Anuncios con oferta aceptada que todavía no cierran la venta. Es una señal adelantada de la demanda.",
 dom:"Mediana de días que los anuncios llevan publicados. Más días indica un mercado más lento.",
 cut:"Porcentaje de anuncios activos cuyo vendedor bajó el precio pedido. Sube cuando los vendedores pierden poder de negociación.",
 sqft:"Superficie mediana de las viviendas anunciadas, en pies cuadrados. Ayuda a saber si un cambio de precio se debe a que se anuncian casas de otro tamaño.",
 ratio:"Listados activos divididos para las ventas pendientes. Más alto significa más oferta disponible por cada venta en curso."};

/* Cortes fijos por variable */
const P5=["#fde725","#5ec962","#21918c","#3b528b","#440154"],P6=["#fde725","#7ad151","#22a884","#2a6f97","#5b2a86","#c1121f"];
const D6=["#b2182b","#ef8a62","#fddbc7","#ffd23f","#67a9cf","#2166ac"],D7=["#b2182b","#ef8a62","#fddbc7","#e4e4e4","#c6dcef","#67a9cf","#2166ac"];
const PRICE=[500000,750000,1000000,1500000,2000000];
const MINE="cortes redondos fijados para este tablero; no son un estándar oficial.";
const LEVELS={
 pay:[[2500,3500,5000,7000,10000],P6,MINE],
 price:[PRICE,P6,""],
 ppsf:[[200,300,400,550],P5,MINE],active:[[20,50,100,200],P5,"menos de 20 es muestra pequeña; el resto, "+MINE],
 new:[[10,25,50,100],P5,MINE],pending:[[10,25,50,100],P5,MINE],
 dom:[[30,45,60,90],P5,"tramos de 30, 45, 60 y 90 días; "+MINE],cut:[[.10,.15,.20,.25],P5,MINE],
 sqft:[[1000,1500,2200,3000],P5,"de apartamento pequeño a casa grande; "+MINE],
 ratio:[[1,2,3,5],P5,"no equivale a meses de inventario, que requiere ventas cerradas; "+MINE]};
LEVELS.zhvi=LEVELS.price;
function scheme(k,mode,i){
  if(mode==="level"){const[c,p,n]=LEVELS[k];return{cuts:c,pal:p,note:n}}
  if(k==="cut")return{cuts:[-5,-2,-.5,.5,2,5],pal:D7,note:"cambio en puntos porcentuales; hasta ±0.5 se considera estable. "+MINE};
  const isPrice=["price","zhvi","ppsf","pay"].includes(k);
  if(isPrice&&mode==="mom")return{cuts:[-5,-2,-.5,.5,2,5],pal:D7,note:"hasta ±0.5% se considera estable en un mes. No está ajustado por estacionalidad."};
  if(isPrice){const pi=inflation(i,LAG[mode]);
    if(pi!=null&&pi>0){const c=mode==="yoy"?[-10,-5,0,pi,pi+5]:[-10,0,pi/2,pi,pi+15];
      return{cuts:c,pal:D6,note:`inflación del periodo (CPI, FRED): ${pi.toFixed(1)}%. Amarillo y los rojos claros u oscuros son caídas en términos reales: el amarillo sube menos que la inflación. Azul es ganancia real.`}}
    return{cuts:[-10,-5,-1,1,5,10],pal:D7,note:"sin dato de inflación para este periodo."}}
  if(k==="sqft")return{cuts:[-10,-5,-2,2,5,10],pal:D7,note:"hasta ±2% se considera estable. "+MINE};
  return{cuts:[-30,-15,-5,5,15,30],pal:D7,note:"hasta ±5% se considera estable; más de 30% es un cambio fuerte. "+MINE}}

const GROUPS={hisp:"Hispanos o latinos",white:"Blancos no hispanos",black:"Negros no hispanos",asian:"Asiáticos no hispanos"};
const share=(z,g)=>{const r=D.zips[z].race;return r?r[g]/r.total*100:null};
const passes=z=>{const g=$("grp").value;return!g||(share(z,g)??-1)>=+$("min").value};
const text=()=>{const q=$("q").value.trim().toLowerCase();return/^\d*$/.test(q)?"":q};
const named=z=>D.zips[z].city.toLowerCase().includes(text());
const inView=z=>(!$("cty").value||D.zips[z].county===$("cty").value)&&passes(z)&&(!text()||!zips.some(named)||named(z));
function composition(z){const r=D.zips[z].race;if(!r)return"<p>Sin datos del Censo para este código postal.</p>";
  const rows=Object.entries(GROUPS).map(([g,n])=>[n,share(z,g)]);rows.push(["Otros o varias razas",100-rows.reduce((a,x)=>a+x[1],0)]);
  return`<h2 style="margin-top:12px">Composición</h2><p>Censo, ACS ${D.acs}. Población: ${r.total.toLocaleString("en-US")}.</p><table>${rows.map(([n,v])=>`<tr><td>${n}</td><td>${v.toFixed(1)}%</td><td style="width:40%"><i style="display:block;height:8px;border-radius:4px;background:var(--s1);width:${Math.max(v,0)}%"></i></td></tr>`).join("")}</table>`}
function render(){
  const k=$("met").value,mode=$("mode").value,i=+$("mon").value,met=D.metrics[k];
  const vals=zips.filter(inView).map(z=>val(z,k,mode,i)).filter(v=>v!=null);
  const {cuts,pal,note}=scheme(k,mode,i);
  const color=v=>v==null?"var(--nodata)":pal[cuts.filter(c=>v>c).length];
  for(const z of zips){const e=els[z],v=val(z,k,mode,i);e.style.fill=color(v);e.style.opacity=inView(z)?1:.12;e.classList.toggle("weak",small(z,i,LAG[mode]||0));e.classList.toggle("sel",z===sel)}
  if(sel)$("gz").appendChild(els[sel]);
  const how={level:"nivel",yoy:"cambio en 1 año",mom:"cambio en 1 mes",y5:"cambio en 5 años"}[mode];
  $("tMap").textContent=met.label+": "+how+", "+mlab(M[i]);
  $("sub").textContent=zips.length+" códigos postales de Washington DC, Maryland y Virginia. Datos hasta "+mlab(M.at(-1))+".";
  const end=v=>mode==="level"?(met.fmt==="usd"&&v>=1e4?(v>=1e6?"$"+(+(v/1e6).toFixed(2))+"M":"$"+Math.round(v/1000)+"k"):met.fmt==="usd"?"$"+v:met.fmt==="pct"?Math.round(v*100)+"%":v.toLocaleString("en-US")):(v>0?"+":"")+(+v.toFixed(1))+unit(k);
  const tx=pal.map((c,n)=>n===0?"hasta "+end(cuts[0]):n===pal.length-1?"más de "+end(cuts[n-1]):end(cuts[n-1])+" a "+end(cuts[n]));
  $("leyenda").innerHTML=!vals.length?"<span>Sin datos para esta combinación.</span>":tx.map((t,n)=>`<span><i style="background:${pal[n]}"></i>${t} (${vals.filter(v=>cuts.filter(c=>v>c).length===n).length})</span>`).join("")+`<span><i style="background:var(--nodata)"></i>sin dato (${zips.filter(inView).length-vals.length})</span>`;
  $("criterio").innerHTML=`<b>Qué significa:</b> ${DEF[k]}`+(note?`<br><b>Cortes:</b> ${note}`:"");
  const g=$("grp").value;$("min").disabled=!g;
  $("filtro").textContent=g?`${zips.filter(inView).length} códigos postales con ${$("min").value}% o más de población: ${GROUPS[g].toLowerCase()}. El resto se ve atenuado en el mapa y no entra en el ranking.`:"";
  table(k,mode,i);detail();barrios()}
function table(k,mode,i){
  const f=D.metrics[k].fmt,q=$("q").value.trim().toLowerCase();
  const rows=zips.filter(z=>inView(z)&&!($("hide").checked&&small(z,i,12))&&(!q||(z+" "+D.zips[z].city).toLowerCase().includes(q))).map(z=>({z,c:D.zips[z].city,j:D.zips[z].county,n:val(z,k,"level",i),v:val(z,k,"yoy",i),m:val(z,k,"mom",i),g:$("grp").value?share(z,$("grp").value):null}));
  rows.sort((a,b)=>{const x=a[sortK],y=b[sortK];if(x==null)return 1;if(y==null)return-1;return(x>y?1:x<y?-1:0)*dir});
  const H={z:"ZIP",c:"Ciudad",j:"Jurisdicción",n:D.metrics[k].label,v:"1 año",m:"1 mes"};if($("grp").value)H.g="% "+GROUPS[$("grp").value].toLowerCase();else if(sortK==="g")sortK="n";
  $("sTab").textContent=D.metrics[k].label+", "+mlab(M[i])+". "+rows.length+" códigos postales. Toque un encabezado para ordenar. * muestra pequeña o alerta.";
  $("tab").innerHTML="<thead><tr>"+Object.entries(H).map(([a,h])=>`<th data-k="${a}">${h}${a===sortK?(dir<0?" ↓":" ↑"):""}</th>`).join("")+"</tr></thead><tbody>"+rows.map(r=>`<tr data-z="${r.z}"><td>${r.z}${weak(r.z,i,12)?" *":""}</td><td>${esc(r.c)}</td><td>${r.j}</td><td>${fmt(r.n,f)}</td><td>${sg(r.v,unit(k))}</td><td>${sg(r.m,unit(k))}</td>${$("grp").value?`<td>${r.g.toFixed(1)}%</td>`:""}</tr>`).join("")+"</tbody>"}
function spark(s,f,n){const v=s.slice(0,n),a=v.filter(x=>x!=null);if(a.length<2)return"<p>Sin serie.</p>";const lo=Math.min(...a),hi=Math.max(...a),W=320,H=110,x=j=>j*W/(v.length-1),y=t=>8+(hi-t)/(hi-lo||1)*(H-28);let d="",pen=false;v.forEach((t,j)=>{if(t==null){pen=false;return}d+=(pen?"L":"M")+x(j)+" "+y(t);pen=true});
  return`<svg viewBox="0 0 ${W} ${H}"><path d="${d}" fill="none" stroke="var(--s1)" stroke-width="2"/><text x="0" y="${H-3}">${mlab(M[0])}</text><text x="${W}" y="${H-3}" text-anchor="end">${mlab(M[n-1])}</text></svg><p>Rango: ${fmt(lo,f)} a ${fmt(hi,f)}</p>`}
function detail(){
  if(!sel){$("det").innerHTML="<h2>Detalle</h2><p>Toque un código postal en el mapa o en la tabla.</p>";return}
  const i=+$("mon").value,k=$("met").value,z=D.zips[sel];
  $("det").innerHTML=`<h2>${sel} · ${esc(z.city)}</h2><p>${z.county}, ${mlab(M[i])}${weak(sel,i)?". Muestra pequeña o alerta: leer con cautela.":""}</p><table><tr><th>Variable</th><th>Valor</th><th>1 año</th></tr>${Object.entries(D.metrics).map(([q,m])=>`<tr><td>${m.label.replace(" (Zillow ZHVI)","").replace("Stock: l","L")}</td><td>${fmt(z.s[q][i],m.fmt)}</td><td>${sg(val(sel,q,"yoy",i),unit(q))}</td></tr>`).join("")}</table><h2 style="margin-top:12px">${D.metrics[k].label}</h2>${spark(z.s[k],D.metrics[k].fmt,i+1)}${composition(sel)}`}
function barrios(){
  const q=$("q").value.trim().toLowerCase(),c=$("cty").value,p=(a,b)=>a!=null&&b?(a/b-1)*100:null;
  const rows=B.rows.filter(r=>(!c||r[2]===c)&&(!q||/^\d+$/.test(q)||(r[0]+" "+r[1]).toLowerCase().includes(q))).map(r=>[r[0],r[1],r[2],r[3],p(r[3],r[4]),p(r[3],r[5])]);
  rows.sort((a,b)=>{const x=a[nbK],y=b[nbK];if(x==null)return 1;if(y==null)return-1;return(x>y?1:x<y?-1:0)*nbD});
  $("sNb").textContent=rows.length+" barrios. Valor típico de Zillow, "+mlab(B.month)+". No tienen listados ni límites en el mapa. No cambian con el selector de mes ni con el filtro del Censo.";
  $("nb").innerHTML="<thead><tr>"+["Barrio","Ciudad","Jurisdicción","Valor","1 año","5 años"].map((h,j)=>`<th data-k="${j}">${h}${j===nbK?(nbD<0?" ↓":" ↑"):""}</th>`).join("")+"</tr></thead><tbody>"+rows.map(r=>`<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td>${r[2]}</td><td>${fmt(r[3],"usd")}</td><td>${sg(r[4],"%")}</td><td>${sg(r[5],"%")}</td></tr>`).join("")+"</tbody>"}
function pick(z){sel=z;render()}
$("tab").addEventListener("click",e=>{const h=e.target.closest("th[data-k]"),r=e.target.closest("tr[data-z]");if(h){const k=h.dataset.k;dir=k===sortK?-dir:-1;sortK=k;render()}else if(r){sel=r.dataset.z;fit([sel]);zoom(4);render();map.scrollIntoView({behavior:"smooth",block:"center"})}});
$("nb").addEventListener("click",e=>{const h=e.target.closest("th[data-k]");if(h){const k=+h.dataset.k;nbD=k===nbK?-nbD:-1;nbK=k;barrios()}});
$("zin").onclick=()=>zoom(1/1.5);$("zout").onclick=()=>zoom(1.5);$("zall").onclick=()=>{$("cty").value="";fit(zips);render()};
const opt=(v,t)=>`<option value="${v}">${t}</option>`;
$("met").innerHTML=Object.entries(D.metrics).map(([k,m])=>opt(k,m.label)).join("");
$("mon").innerHTML=M.map((m,i)=>opt(i,mlab(m))).reverse().join("");
$("cty").innerHTML=opt("","Todas")+[...new Set(zips.map(z=>D.zips[z].county))].sort().map(c=>opt(c,c)).join("");
$("glosario").innerHTML=Object.entries(D.metrics).map(([k,m])=>`<dt>${m.label}</dt><dd>${DEF[k]}</dd>`).join("");
$("cty").addEventListener("change",()=>{fit(zips.filter(inView));render()});
$("q").addEventListener("keydown",e=>{if(e.key!=="Enter")return;const l=zips.filter(inView);if(text()&&l.length)fit(l);e.target.blur()});
for(const id of ["met","mode","mon","grp","min","hide"])$(id).addEventListener("change",render);
$("q").addEventListener("input",()=>{const q=$("q").value.trim();if(D.zips[q]){sel=q;fit([q]);zoom(4)}render()});
$("met").value="price";fit(zips);$("mode").value="level";render();
