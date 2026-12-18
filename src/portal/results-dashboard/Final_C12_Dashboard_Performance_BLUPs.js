// HOU_CLUSTER_SORT_V1: displayed values; blanks last; explicit filter; collapsible map.
// HOU_PER_MATERIAL_REGIONAL_AVAILABILITY
// HOU_TRIAL_COUNT_LABELS_V1: distinct IDs, separate CAMCORE/literature counts.
// HOU_SUPPORT_TYPOGRAPHY_V2: CAMCORE wins; L only for literature-only support.
/* C11 local explorer. Numerical predictions are never transformed by colors. */
(()=>{'use strict';
const D=window.C11_DATA; // C12 frozen assignment; global variable names retained for compatibility.
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const avg=a=>{a=a.filter(finite);return a.length?a.reduce((x,y)=>x+y,0)/a.length:null};
const sd=a=>{a=a.filter(finite);if(a.length<2)return null;let m=avg(a);return Math.sqrt(a.reduce((v,x)=>v+(x-m)**2,0)/(a.length-1))};
const quantile=(a,p)=>{a=a.filter(finite).sort((x,y)=>x-y);if(!a.length)return null;let z=(a.length-1)*p,i=Math.floor(z);return a[i]+(a[Math.min(i+1,a.length-1)]-a[i])*(z-i)};
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const stops=[[68,1,84],[59,82,139],[33,145,140],[94,201,98],[253,231,37]];
function rgb(t){t=Math.max(0,Math.min(1,t));let f=t*4,i=Math.min(3,Math.floor(f)),r=f-i;return stops[i].map((v,j)=>Math.round(v*(1-r)+stops[i+1][j]*r))}
function color(x,scale,reverse=false){let t=0;if(scale.length>1){let i=0;while(i<scale.length-2&&x>scale[i+1])i++;let den=scale[i+1]-scale[i];t=(i+(den>0?(x-scale[i])/den:0))/(scale.length-1)}return rgb(reverse?1-t:t)}
// HOU_EVIDENCE_SUPPORT: evidence does not substitute predictions.
const geoControls=['continent','country','nationalRegion','admin1'];
const geoCaptions=['All continents','All countries','All national regions','All states or provinces'];
const geoMissing=['Continent unresolved','Country unresolved','National region unresolved','State or province unresolved'];
const geoRegistry=window.C12_STANDARDIZED_GEOGRAPHY;
function trialGeography(t){
  const prefix=t.source_data==='Literature'?'L:':'T:';
  return geoRegistry[prefix+t.ensaio]||geoRegistry[prefix+t.label]||{};
}
function geoValue(g,i){const item=g[geoControls[i]];return item?.[0]?item:['unresolved',geoMissing[i]]}
function geoMatch(t,s){const g=trialGeography(t);return geoControls.every((id,i)=>!s[id]||s[id]==='all'||geoValue(g,i)[0]===s[id])}
function geographyActive(s){return geoControls.some(id=>s[id]&&s[id]!=='all')}
function geographyLabel(t){const g=trialGeography(t);
  const label=[...new Set(['country','nationalRegion','admin1'].map(k=>g[k]?.[1]).filter(Boolean))].join(' · ');
  return label+(g.nominal?' (subnational location nominal)':'');
}
function populateGeography(){
  let eligible=D.trials;
  geoControls.forEach((id,i)=>{
    const select=$(id), saved=select.value;
    const choices=new Map(eligible.map(t=>geoValue(trialGeography(t),i)));
    select.replaceChildren();
    option(select,'all',geoCaptions[i]);
    for(const [key,label] of [...choices].sort((a,b)=>a[1].localeCompare(b[1],'en')))option(select,key,label);
    select.value=choices.has(saved)?saved:'all';
    if(select.value!=='all')eligible=eligible.filter(t=>geoValue(trialGeography(t),i)[0]===select.value);
  });
}
function filteredIds(ids,filters){
  return [...new Set(ids||[])].filter(i=>{
    const t=D.trials[i];
    return t&&(filters.partner==='all'||t.partner===filters.partner)&&geoMatch(t,filters)&&
      (filters.cluster==='all'||t.cluster_id===filters.cluster);
  });
}
function literatureIds(m,filters){return filteredIds(m.literature_trials||[],filters)}
function supportIds(m,filters){const native=filters.support==='direct'?m.direct:m.trials;const enabled=typeof document!=='undefined'&&document.getElementById('evidenceLayer')?.value!=='model';return filteredIds([...native,...(enabled?(m.literature_trials||[]):[])],filters)}
function cellEvidence(m,z,s){const native=filteredIds(m.trials,s).filter(i=>D.trials[i].cluster_id===z).length;const lit=literatureIds(m,s).filter(i=>D.trials[i].cluster_id===z).length;return {native,lit,local:native>0||(val('evidenceLayer')!=='model'&&lit>0)}}

function counts(rows,filters){let ids=new Set(rows.flatMap(m=>supportIds(m,filters))),by={},nativeBy={},literatureBy={};for(let z of D.zones){by[z]=0;nativeBy[z]=0;literatureBy[z]=0}for(let i of ids){let t=D.trials[i],z=t.cluster_id;if(!Object.hasOwn(by,z))continue;by[z]++;if(t.source_data==='Literature')literatureBy[z]++;else nativeBy[z]++}return {ids:[...ids],by,nativeBy,literatureBy}}
window.C11_LOGIC={finite,avg,sd,quantile,rgb,color,supportIds,counts};
if(typeof document==='undefined')return;
const $=id=>document.getElementById(id),val=id=>$(id).value;
let performanceMode='total';
let current=[],zones=[],lastScale=[],map,markers,clusterLabels,tile,world,selectedMaterial=null,mapRows=[],mapLabelLayout=[],mapPointValues=[];
function settings(){const settings=Object.fromEntries(['endpoint','level','species','collection','metric','inferred','support','search','cluster','partner',...geoControls,'sort','direction','contrast','size','heatmapPalette'].map(id=>[id,val(id)]));settings.performanceMode=performanceMode;return settings}
function option(select,value,text){let o=document.createElement('option');o.value=value;o.textContent=text;select.append(o)}
function populateSpecies(){let previous=val('species');$('species').replaceChildren();if(val('level')==='Species'||performanceMode==='blup-combined')option($('species'),'all','All species');for(let sp of Object.keys(D.labels).sort((a,b)=>D.labels[a].localeCompare(D.labels[b])))if(val('level')==='Species'||D.endpoints[val('endpoint')].materials.some(m=>m.level==='Source'&&m.parent===sp))option($('species'),sp,D.labels[sp]+' ['+sp+']');if([...$('species').options].some(o=>o.value===previous))$('species').value=previous;else if(val('level')==='Source'&&[...$('species').options].some(o=>o.value==='EDUN'))$('species').value='EDUN'}
function populateMapMaterials(){let previous=val('mapMaterial'),s=settings(),all=D.endpoints[s.endpoint].materials;let list=all.filter(m=>(m.level==='Species'||(s.level==='Source'&&(s.species==='all'||m.parent===s.species)))&&(m.mean.some(finite)||m.trials.length||(m.literature_trials||[]).length));$('mapMaterial').replaceChildren();for(let m of list)option($('mapMaterial'),JSON.stringify([m.level,m.id]),(m.level==='Species'?'':'↳ ')+materialName(m));let desired=selectedMaterial?JSON.stringify([selectedMaterial.level,selectedMaterial.id]):previous;if([...$('mapMaterial').options].some(o=>o.value===desired))$('mapMaterial').value=desired;else {let edun=JSON.stringify(['Species','EDUN']);if([...$('mapMaterial').options].some(o=>o.value===edun))$('mapMaterial').value=edun}}
function materialName(m){return m.level==='Species'?(D.labels[m.id]||m.id):(m.display_name||m.id.split(' | ').slice(1).join(' | ')||m.id)}
function cellValue(m,j,s){return s.metric==='rank'?(s.blupRanks?.get(m.id)?.[j]??m.rank[j]):s.metric==='se'?m.se[j]:m.mean[j]}
function localCounts(m,s){let c={};for(let z of D.zones)c[z]=0;for(let i of supportIds(m,s))c[D.trials[i].cluster_id]++;return c}
function scaleFor(rows,s){let a=[];for(let m of rows){let lc=localCounts(m,s);for(let z of zones){let j=D.zones.indexOf(z);if(s.inferred==='show'||lc[z]>0)a.push(cellValue(m,j,s))}}a=a.filter(finite);if(window.HOU_M1_VIEW.isZeroCentred(s.performanceMode)&&s.metric==='mean')return window.HOU_M1_VIEW.symmetric(a);if(!a.length)return[0,1];if(s.metric==='rank')return[1,Math.max(2,...a)];if(s.contrast==='quantile')return[0,.25,.5,.75,1].map(p=>quantile(a,p));if(s.contrast==='balanced')return[quantile(a,.05),quantile(a,.95)];return[Math.min(...a),Math.max(...a)]}
function rowStats(m,s){let js=zones.map(z=>D.zones.indexOf(z));return {rank:avg(js.map(j=>cellValue(m,j,{...s,metric:'rank'}))),sd:sd(js.map(j=>cellValue(m,j,{...s,metric:'rank'}))),n:supportIds(m,s).length,nC:filteredIds(m.trials,s).length,nL:val('evidenceLayer')==='model'?0:literatureIds(m,s).length,value:avg(js.map(j=>m.mean[j]))}}
function render(){let s=settings(),ep=D.endpoints[s.endpoint];const view=window.HOU_M1_VIEW,blup=view.isBlup(s.performanceMode);document.body.classList.toggle('blup-mode',blup);$('houBlupControls').hidden=!blup||s.level!=='Source';const info=$('houPerformanceInfo');info.hidden=D.model!=='C2-Tipo-Hou'||s.endpoint!=='M1';if(!info.hidden){info.textContent=blup&&s.level==='Species'?'M1 – Species × environment BLUP':view.names[s.performanceMode];info.title=blup?'Material-specific random effects from C2-Tipo-Hou M1 on the common C12 environmental references. Additive breeding values require a separate genetic model.':s.performanceMode==='total'?'Absolute expected DBH3 conditional on survival.':s.performanceMode==='adjusted'?'Global intercept plus the retained material-specific effects. '+view.description:view.description;}$('houRegionalStatus').textContent=ep.regional_pending?'Hou: per-trial estimates ± SE are available in Explore. Standardized regional values and covariances have not yet been exported; pending cells are never filled with K88 estimates.':D.model==='C2-Tipo-Hou'?'C12 regional species and source estimates ± conditional SE are recomputed from the new ASReml full fit with all seven added trials. Bold = CAMCORE; small L = literature only; italic * = inference.':'Previous K88 full fit, reaggregated using frozen C12. Bold = CAMCORE (with/without literature); small L = literature only; italic * = inference; K88 itself is fitted without literature.';zones=s.cluster==='all'?D.zones:[s.cluster];let rows=ep.materials.filter(m=>m.level===s.level&&(s.species==='all'||m.parent===s.species));if(s.collection==='pure')rows=rows.filter(m=>!m.parent.includes('x'));if(s.collection==='hybrid')rows=rows.filter(m=>m.parent.includes('x'));let query=s.search.trim().toLowerCase();if(query)rows=rows.filter(m=>(materialName(m)+' '+m.id+' '+D.labels[m.parent]).toLowerCase().includes(query));
if(s.partner!=='all'||geographyActive(s)||s.support==='direct')rows=rows.filter(m=>supportIds(m,s).length>0);
if(s.performanceMode==='blup-combined'&&s.level==='Source'&&s.species==='all')s.blupRanks=combinedRanks(ep.materials);
let stats=new Map(rows.map(m=>[m.id,rowStats(m,s)]));if(s.collection==='25'){rows.sort((a,b)=>(stats.get(a.id).rank??Infinity)-(stats.get(b.id).rank??Infinity));rows=rows.slice(0,25)}
rows.sort((a,b)=>{if(s.sort.startsWith('cluster:')){
 const z=s.sort.slice(8),j=D.zones.indexOf(z);
 const value=m=>j<0||ep.regional_pending||m.regional_pending||(s.inferred==='hide'&&!cellEvidence(m,z,s).local)?null:blup?m.mean[j]:cellValue(m,j,s);
 const av=value(a),bv=value(b);if(!finite(av)||!finite(bv))return finite(av)?-1:finite(bv)?1:materialName(a).localeCompare(materialName(b));
 const delta=av-bv;return delta?(s.direction==='desc'?-delta:delta):materialName(a).localeCompare(materialName(b));
 }let aa=stats.get(a.id),bb=stats.get(b.id),v=s.sort==='name'?materialName(a).localeCompare(materialName(b)):s.sort==='n'?aa.n-bb.n:s.sort==='value'?(aa.value??-Infinity)-(bb.value??-Infinity):(aa.rank??Infinity)-(bb.rank??Infinity);return s.direction==='desc'?-v:v});current=rows;lastScale=scaleFor(rows,s);
populateMapMaterials();let sup=counts(rows,s);$('rowCount').textContent=rows.length+' materials';$('back').disabled=s.level==='Species'&&s.species==='all';$('breadcrumb').textContent=s.level==='Species'?'Species and hybrids':(D.labels[s.species]||s.species)+' · genetic sources';$('empty').hidden=rows.length>0;
let html='<thead><tr><th>'+(s.level==='Species'?'Species / hybrid':'Verified genetic source')+'</th>'+zones.map(z=>'<th aria-sort="'+(s.sort==='cluster:'+z?(s.direction==='desc'?'descending':'ascending'):'none')+'"><button class="cluster-sort" data-sort-cluster="'+escape(z)+'" title="Sort this column; click again to reverse">'+'<span class="cluster-header-swatch" style="background:'+window.C11_CLUSTER_MAP.color(z)+'" aria-hidden="true"></span>'+escape(z)+(s.sort==='cluster:'+z?(s.direction==='desc'?' ↓':' ↑'):' ↕')+'</button><small>(nC='+sup.nativeBy[z]+' · nL='+sup.literatureBy[z]+')</small><button class="cluster-filter" data-filter-cluster="'+escape(z)+'" title="'+(s.cluster===z?'Show all clusters':'Show only '+escape(z))+'">'+(s.cluster===z?'All clusters':'Filter')+'</button></th>').join('')+'<th>Explore</th></tr></thead><tbody>';
for(let m of rows){let st=stats.get(m.id),lc=localCounts(m,s),blupIds=blup?supportIds(m,s):[];html+='<tr><th><button class="material-button" data-material="'+escape(m.id)+'"><div class="name">'+(m.level==='Species'?'<i>'+escape(materialName(m))+'</i>':escape(materialName(m)))+'</div><small>Mean rank '+format(st.rank)+' · SD '+format(st.sd)+' · nC='+st.nC+' · nL='+st.nL+'</small></button></th>';
for(let z of zones){let j=D.zones.indexOf(z),v=cellValue(m,j,s),ev=cellEvidence(m,z,s),local=ev.local;let pending=ep.regional_pending||m.regional_pending;let badge=ev.lit&&!ev.native&&val('evidenceLayer')!=='model'?'<sup class="lit-badge" title="Literature only: no filtered nC trial in this cluster">L</sup>':'';if(!finite(v)||(s.inferred==='hide'&&!local)){html+='<td class="blank '+(badge?'lit-supported':'')+'" title="'+(pending?'Standardized regional Hou prediction and covariance export pending. Actual per-trial Hou estimates are available in Explore.':!finite(v)?'This field is unavailable; no substitute used.':'No CAMCORE or literature support in the selected layer.')+'">'+(pending?'<span class="regional-pending">pending</span>':!finite(v)?'—':'')+badge+'</td>';continue}let c=blup&&!local?[237,240,241]:window.C11_HEATMAP_PALETTES.color(v,lastScale,s.metric,s.heatmapPalette),fg=window.C11_HEATMAP_PALETTES.textColor(c);let text=s.metric==='mean'?format(v)+'<span class="se">(±'+format(m.se[j])+')</span>':s.metric==='rank'?String(Math.round(v)):format(v);let title=(D.model==='C2-Tipo-Hou'&&s.endpoint==='M1'?window.HOU_M1_VIEW.names[s.performanceMode]:s.endpoint)+' · '+z+' · '+lc[z]+(blup?' filtered trial IDs · '+blupSupport(m,z,s,blupIds).label+' · BLUP ':' filtered local trials · mean ')+format(m.mean[j],4)+' ± SE '+format(m.se[j],4)+' '+ep.units+' · '+(ev.native+' experimental trial IDs (nC); '+ev.lit+' literature installations (nL); '+(local?'evidence support':'inference without local evidence')+'; model '+D.model);html+='<td class="'+(ev.native?'native-supported':local?'literature-only':'inferred')+(badge?' lit-supported':'')+'" style="background:rgb('+c+');color:'+fg+'" title="'+escape(title)+'">'+text+badge+(!local?'<sup class="inference-mark" title="No local CAMCORE or literature support">*</sup>':'')+'</td>'}html+='<td><button data-trials="'+escape(m.id)+'" style="font-size:10px;padding:4px 6px">↓ '+(s.level==='Species'?'Explore':'Trials')+'</button></td></tr>'}
$('heatmap').innerHTML=html+'</tbody>';$('heatmap').style.fontSize=s.size==='compact'?'12px':'14px';$('heatmap').querySelectorAll('tbody td').forEach(e=>{e.style.height=s.size==='compact'?'35px':'45px'});
$('heatmap').querySelectorAll('[data-sort-cluster]').forEach(e=>e.onclick=()=>{const key='cluster:'+e.dataset.sortCluster;$('direction').value=val('sort')===key&&val('direction')==='desc'?'asc':'desc';$('sort').value=key;render()});
 $('heatmap').querySelectorAll('[data-filter-cluster]').forEach(e=>e.onclick=()=>{$('cluster').value=val('cluster')===e.dataset.filterCluster?'all':e.dataset.filterCluster;render()});
 $('heatmap').querySelectorAll('[data-material]').forEach(e=>e.onclick=()=>drill(e.dataset.material));$('heatmap').querySelectorAll('[data-trials]').forEach(e=>e.onclick=()=>{const m=ep.materials.find(x=>x.id===e.dataset.trials&&x.level===s.level);if(m)showTrials(m)});
$('scaleLabel').textContent=(s.metric==='rank'?'Predicted rank (1 = highest)':s.metric==='se'?'Conditional SE ('+ep.units+')':(D.model==='C2-Tipo-Hou'&&s.endpoint==='M1'?(s.performanceMode==='total'?'Total DBH3 (cm)':window.HOU_M1_VIEW.names[s.performanceMode]+' (cm)'):(s.endpoint==='H1'?'HT3 (m)':'DBH3 (cm)')))+(s.metric==='rank'||window.HOU_M1_VIEW.isZeroCentred(s.performanceMode)&&s.metric==='mean'?'':s.contrast==='balanced'?' · P5–P95':'');$('ticks').innerHTML=Array.from({length:5},(_,i)=>{let value=lastScale.length===5?lastScale[i]:lastScale[0]+(lastScale[1]-lastScale[0])*i/4;return'<span>'+format(value)+'</span>'}).join('');$('heatmapGradient').style.background=window.C11_HEATMAP_PALETTES.gradient(s.heatmapPalette);$('heatmapGradient').style.transform=window.C11_HEATMAP_PALETTES.reversed(s.metric,s.heatmapPalette)?'scaleX(-1)':'';$('heatmapPalette').title=s.metric==='se'&&s.heatmapPalette==='redyellowgreen'?'Lower conditional SE is green':s.metric==='rank'?'Rank 1 is green/yellow at the high end of the selected palette':'Higher predicted DBH3 is at the high end of the selected palette';window.C11_COLOR_SELECTION={palette:s.heatmapPalette,metric:s.metric,scale:[...lastScale],mode:s.performanceMode};blupRanking(s);drawMap(sup,s);}
function format(x,n=1){return finite(x)?x.toFixed(n):'—'}
function drill(id){let s=settings(),m=D.endpoints[s.endpoint].materials.find(m=>m.level===s.level&&m.id===id);if(!m)return;selectedMaterial={id:m.id,level:m.level};if(m.level==='Species'){ $('level').value='Source';if(val('modelChoice')==='hou-m1-blups')selectFinalModel();populateSpecies();$('species').value=m.parent;$('collection').value='all';$('search').value='';render()}else{render();showTrials(m)}}
function showTrials(m){let s=settings(),ep=D.endpoints[s.endpoint],ids=supportIds(m,s),local=new Map(ep.local.filter(x=>x[1]===m.level&&x[2]===m.id).map(x=>[x[0],x]));$('trialTitle').textContent=materialName(m)+' · '+ids.length+' trials';$('trialTable').innerHTML='<thead><tr><th>Trial and geography</th><th>Partner</th><th>Cluster</th><th>Predicted ± SE ('+ep.units+')</th><th>Official phenotype mean</th><th>Records</th><th>Direct records</th></tr></thead><tbody>'+ids.map(i=>{let t=D.trials[i],x=local.get(i);return'<tr><td><a href="../Consulta_Ensaios.html?trial='+encodeURIComponent(t.ensaio)+'&endpoint='+s.endpoint+'&level='+m.level+'&species='+encodeURIComponent(m.parent)+'">'+escape(t.ensaio)+'</a>'+(geographyLabel(t)?'<br><small>'+escape(geographyLabel(t))+'</small>':'')+'</td><td>'+escape(t.partner)+'</td><td>'+t.cluster_id+'</td><td>'+(x?format(x[3])+' (±'+format(x[4])+')':'—')+'</td><td>'+(x?format(x[5]):'—')+'</td><td>'+(x?x[6]:'—')+'</td><td>'+(x?x[7]:'—')+'</td></tr>'}).join('')+'</tbody>';let lr=(ep.literature_records||[]).filter(r=>r.Species===m.parent&&(m.level==='Species'||r.Source===m.id)&&ids.some(i=>D.trials[i].label===r.TrialID));if(lr.length){const pred=window.HOU_EVIDENCE.predictions[s.endpoint],lookup=new Map(pred.material_predictions.map(r=>[JSON.stringify([r.Env,r.SCell,r.PCellGate]),r])),pm=new Map(pred.precision.map(r=>[r.Observation_ID,r]));$('trialTable').insertAdjacentHTML('beforeend','<tbody><tr><th colspan="7">L · Included published means — Hou full-data predictions, not independent validation</th></tr>'+lr.map(r=>{let mr=pm.get(r.Observation_ID),hp=mr?lookup.get(JSON.stringify([mr.Env,mr.SCell,mr.PCellGate])):null;if(s.performanceMode!=='total'){const speciesBLUP=window.HOU_M1_VIEW.isBlup(s.performanceMode)&&m.level==='Species';const pair=mr?window.HOU_M1_VIEW.point(s.performanceMode,mr.Env,speciesBLUP?'Species':'Source',speciesBLUP?m.id:r.Source):null;hp=pair?{Estimate_cm:pair[0],Conditional_SE_cm:pair[1]}:null;}return '<tr><td>'+escape(r.TrialID)+(geographyLabel({source_data:'Literature',label:r.TrialID})?'<br><small>'+escape(geographyLabel({source_data:'Literature',label:r.TrialID}))+'</small>':'')+'</td><td>L · '+escape(r.Source_Display_Name||r.Provenance_Code||r.Source)+'</td><td>'+escape(r.C11)+'</td><td>'+(hp?format(hp.Estimate_cm)+' (±'+format(hp.Conditional_SE_cm)+')':'—')+'</td><td>'+format(r.MeanDBH)+'</td><td colspan="2">'+escape(r.Precision_method)+'; V='+format(r.V_Hou,4)+' cm²</td></tr>'}).join('')+'</tbody>');}const eligible=D.model==='C2-Tipo-Hou'&&s.endpoint==='M1';
 $('houTrialAnalysis').hidden=!eligible;
 if(eligible){
  $('houTrialMode').textContent=window.HOU_M1_VIEW.names[s.performanceMode];
  window.HOU_M1_VIEW.showCurve($('houResponseCurve'),s.performanceMode,m,[...local.values()].filter(x=>ids.includes(x[0])),D.trials,materialName(m),s.cluster==='all'?'':s.cluster);
  const choices=ep.materials.filter(x=>x.level===m.level&&x.id!==m.id&&(m.level==='Species'||x.parent===m.parent)).map(x=>({id:x.id,label:materialName(x),row:x}));
  window.HOU_M1_VIEW.compareMaterials($('houTrialComparison'),m,choices,D.zones,
    (x,z)=>zones.includes(z)&&(s.inferred==='show'||cellEvidence(x,z,s).local),s.performanceMode);
 }
 $('trials').showModal()}
function refreshMapLabels(){if(!clusterLabels)return;clusterLabels.clearLayers();mapLabelLayout=[];if($('mapLabels').checked&&!val('mapLayer').startsWith('surface'))mapLabelLayout=window.C11_CLUSTER_MAP.draw(map,mapRows,clusterLabels);}
function initMap(){map=L.map('map',{scrollWheelZoom:true,worldCopyJump:true,zoomSnap:.25}).setView([0,0],2);map.createPane('c11World');map.getPane('c11World').style.zIndex='250';world=L.geoJSON(WORLD,{pane:'c11World',style:{color:'white',weight:.6,fillColor:'#e2eaed',fillOpacity:1},interactive:false}).addTo(map);const legend=L.control({position:'bottomright'});legend.onAdd=()=>{const el=$('mapLegend');L.DomEvent.disableClickPropagation(el);L.DomEvent.disableScrollPropagation(el);return el;};legend.addTo(map);markers=L.layerGroup().addTo(map);clusterLabels=L.layerGroup().addTo(map);L.control.scale({imperial:false}).addTo(map);map.on('zoomend moveend resize',refreshMapLabels);}
function syncSurfaceOptions(s){const ready=window.C11_SPATIAL?.available(s.endpoint,val('spatialScope'),D.model)||false;for(const opt of $('mapLayer').options){if(!opt.value.startsWith('surface'))continue;opt.dataset.label ||= opt.textContent;opt.disabled=!ready;opt.textContent=opt.dataset.label+(ready?'':' — unavailable');}if(!ready&&val('mapLayer').startsWith('surface'))$('mapLayer').value='cluster';return ready;}
function renderMapLegend(sup,s,layer,scale,selection,ep){
 const legend=$('mapLegend'),clusters=layer==='cluster',surface=layer.startsWith('surface');
 const previous=legend.querySelector('details');
 const expanded=legend.dataset.mode===layer?!!previous?.open:clusters;
 legend.dataset.mode=layer;
 const key=window.C11_HEATMAP_PALETTES;
 const measure=layer==='se'?'Conditional SE':window.HOU_M1_VIEW.isZeroCentred(s.performanceMode)?
  (window.HOU_M1_VIEW.isBlup(s.performanceMode)?'BLUP':'Genetic performance'):
  s.performanceMode==='adjusted'?'Environment-adjusted DBH3':s.endpoint==='H1'?'Predicted HT3':'Predicted DBH3';
 const name=materialName(ep.materials.find(m=>m.level===selection.level&&m.id===selection.id)||selection);
 const count=mapPointValues.filter(p=>finite(layer==='se'?p.se:p.estimate)).length;
 let valueKey='';
 if(!clusters&&!surface){
  const metric=layer==='se'?'se':'mean';
  valueKey='<section class="point-color-key"><b>'+escape(measure+' ('+ep.units+')')+'</b><small>'+escape(name)+'</small>';
  if(count){
   const ticks=scale.length===5?[scale[0],scale[2],scale[4]]:[scale[0],(scale[0]+scale[1])/2,scale[1]];
   valueKey+='<div class="gradient" style="background:'+key.gradient(s.heatmapPalette)+';transform:'+
    (key.reversed(metric,s.heatmapPalette)?'scaleX(-1)':'none')+'"></div>'+
    '<div class="ticks">'+ticks.map(x=>'<span>'+format(x,1)+'</span>').join('')+'</div>';
  }
  valueKey+='<small>'+count+' of '+mapPointValues.length+' mapped trials have values. Gray = unavailable for this material.</small></section>';
 }
 const categoryTitle=clusters?'C12 environmental clusters':surface?'C12 clusters · trial markers':'Filter trials by C12 cluster';
 const chips=D.zones.map(z=>{
  const description=z+' · '+sup.nativeBy[z]+' experimental trials · '+sup.literatureBy[z]+' literature sites';
  return '<button data-zone="'+escape(z)+'" aria-pressed="'+(s.cluster===z)+'" title="'+escape(description)+
   '"><span class="swatch" style="background:'+window.C11_CLUSTER_MAP.color(z)+'"></span>'+escape(z)+
   '<span class="cluster-count">'+sup.by[z]+'</span></button>';
 }).join('');
 legend.innerHTML=valueKey+'<details'+(expanded?' open':'')+'><summary>'+categoryTitle+
  '</summary><small>Colors identify similar environments. Counts follow the current filters.</small>'+
  '<div class="cluster-legend-grid">'+chips+'</div></details>'+
  '<small class="map-source-key">● CAMCORE &nbsp; ◆ Literature</small>';
 legend.querySelectorAll('[data-zone]').forEach(button=>button.onclick=()=>{
  $('cluster').value=s.cluster===button.dataset.zone?'all':button.dataset.zone;
  render();
 });
}

function drawMap(sup,s){if(!map)return;const surfaceReady=syncSurfaceOptions(s);window.C11_VALIDATION_HEATMAP?.selectionChanged();markers.clearLayers();mapRows=[];mapPointValues=[];let ep=D.endpoints[s.endpoint],ml=val('mapLayer'),selection=(()=>{let p=JSON.parse(val('mapMaterial')||'null');return p?{level:p[0],id:p[1]}:{level:'',id:''}})();let local=new Map(ep.local.filter(x=>x[1]===selection.level&&x[2]===selection.id).map(x=>[x[0],x]));let vals=sup.ids.map(i=>local.get(i)?.[ml==='se'?4:3]).filter(finite),sc=s.metric===(ml==='se'?'se':'mean')?[...lastScale]:window.HOU_M1_VIEW.isZeroCentred(s.performanceMode)&&ml==='mean'?window.HOU_M1_VIEW.symmetric(vals):[quantile(vals,.05)??0,quantile(vals,.95)??1];
const pointMode=ml==='mean'||ml==='se';
const pointIds=[...sup.ids].sort((a,b)=>{
 const x=D.trials[a],y=D.trials[b];
 return pointMode?Number(finite(local.get(a)?.[ml==='se'?4:3]))-Number(finite(local.get(b)?.[ml==='se'?4:3])):
  (sup.by[y.cluster_id]||0)-(sup.by[x.cluster_id]||0);
});
for(let i of pointIds){let t=D.trials[i];if(!finite(t.lat)||!finite(t.lon))continue;let x=local.get(i),value=x?.[ml==='se'?4:3],c=(ml==='cluster'||ml.startsWith('surface'))?window.C11_CLUSTER_MAP.color(t.cluster_id):finite(value)?'rgb('+window.C11_HEATMAP_PALETTES.color(value,sc,ml==='se'?'se':'mean',s.heatmapPalette)+')':'#afb7b7';let marker;if(t.source_data==='Literature'){marker=L.marker([t.lat,t.lon],{icon:L.divIcon({className:'c11-literature-marker',html:'<span style="--cluster-color:'+c+'"></span>',iconSize:[12,12],iconAnchor:[6,6]})}).addTo(markers);}else marker=L.circleMarker([t.lat,t.lon],{radius:4.5,color:'#25434b',weight:.65,fillColor:c,fillOpacity:.9}).addTo(markers);marker.bindTooltip(escape(t.label||t.ensaio)+' · '+t.cluster_id+(geographyLabel(t)?' · '+escape(geographyLabel(t)):'')+(t.source_data==='Literature'?' · Literature':''));marker.bindPopup('<b>'+escape(t.label||t.ensaio)+(t.source_data==='Literature'?' · L':'')+'</b><br>'+escape(t.partner)+' · '+t.cluster_id+'<br>'+(geographyLabel(t)?escape(geographyLabel(t))+'<br>':'')+(t.cluster_assignment_note?escape(t.cluster_assignment_note)+'<br>':'')+escape(D.model)+' · '+escape(materialName(ep.materials.find(m=>m.level===selection.level&&m.id===selection.id)||selection))+'<br>'+(x&&finite(x[3])?'Full-fit '+format(x[3])+' ± '+format(x[4])+' '+ep.units:'No trial-level estimate for this selected material.'));mapRows.push(t);mapPointValues.push({id:t.ensaio,cluster:t.cluster_id,source:t.source_data||'CAMCORE',estimate:x?.[3]??null,se:x?.[4]??null});}
if(ml.startsWith('surface'))window.C11_SPATIAL?.show(map,s.endpoint,val('spatialScope'),selection.level,selection.id,ml,val('spatialMask'),D.model);else {window.C11_SPATIAL?.hide(map);if(!surfaceReady)$('spatialStatus').textContent='Trial points and regional estimates are available. Continuous '+D.model+' surfaces are not yet available for this endpoint/domain.';}
refreshMapLabels();$('mapCount').textContent=sup.ids.filter(i=>D.trials[i].source_data!=='Literature').length+' CAMCORE + '+sup.ids.filter(i=>D.trials[i].source_data==='Literature').length+' nominal Lit sites · '+s.endpoint;
renderMapLegend(sup,s,ml,sc,selection,ep);
}
window.C11_DASHBOARD_QA={state:()=>({model:D.model,endpoint:val('endpoint'),layer:val('mapLayer'),material:val('mapMaterial'),labels:mapLabelLayout,points:mapPointValues,tableRows:current.length}),map:()=>map};
function download(blob,name){let a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function combinedRanks(materials){
 const rows=materials.filter(m=>m.level==='Source'), ranks=new Map(rows.map(m=>[m.id,[]]));
 D.zones.forEach((_,j)=>{
  const estimable=rows.filter(m=>finite(m.mean[j])).sort((a,b)=>b.mean[j]-a.mean[j]);
  let rank=1;
  estimable.forEach((m,i)=>{
   if(i&&m.mean[j]!==estimable[i-1].mean[j])rank=i+1;
   ranks.get(m.id)[j]=rank;
  });
 });
 return ranks;
}

function blupSupport(material,zone,s,ids=supportIds(material,s)){
 const groups=new Set();
 let unresolved=0;
 for(const i of ids){
  if(D.trials[i].cluster_id!==zone)continue;
  const group=window.HOU_M1_VIEW.independentGroup(i);
  if(group)groups.add(group);else unresolved++;
 }
 const n=groups.size;
 return {n,unresolved,label:n+' verified independent trial groups'+(unresolved?' · '+unresolved+' unmatched trial IDs':'')};
}

function blupRanking(s){
 const panel=$('houBlupRanking');
 panel.hidden=!window.HOU_M1_VIEW.isBlup(s.performanceMode);
 if(panel.hidden||!panel.open)return;
 const select=$('houBlupRankingCluster'), old=select.value;
 if(!select.options.length)for(const zone of D.zones)option(select,zone,zone);
 const z=s.cluster!=='all'?s.cluster:old||((s.sort.startsWith('cluster:')&&s.sort.slice(8))||D.zones[0]);
 select.value=z;
 select.disabled=s.cluster!=='all';
 const j=D.zones.indexOf(z), out=$('houBlupRankingBars');
 out.replaceChildren();
 const rows=current
  .map(m=>({m,value:m.mean[j],evidence:cellEvidence(m,z,s)}))
  .filter(r=>finite(r.value)&&(s.inferred==='show'||r.evidence.local))
  .sort((a,b)=>b.value-a.value||materialName(a.m).localeCompare(materialName(b.m)));
 $('houBlupRankingNote').textContent=rows.length?'Showing '+Math.min(20,rows.length)+' of '+rows.length+' materials with estimates (cm).':'No estimates match the current filters.';
 const maximum=Math.max(.1,...rows.map(r=>Math.abs(r.value)));
 for(const {m,value,evidence} of rows.slice(0,20)){
  const li=document.createElement('li'), row=document.createElement('div');
  const name=document.createElement('span'), track=document.createElement('span'), bar=document.createElement('i'), info=document.createElement('small');
  const n=blupSupport(m,z,s);
  name.textContent=materialName(m)+(s.species==='all'&&m.level==='Source'?' · '+(D.labels[m.parent]||m.parent):'');
  track.className='blup-bar-track';
  bar.className=evidence.local?'':'unsupported';
  if(evidence.local){
   const palette=window.C11_HEATMAP_PALETTES;
   const scale=window.HOU_M1_VIEW.symmetric(rows.map(r=>r.value));
   bar.style.background='rgb('+palette.color(value,scale,'mean',s.heatmapPalette)+')';
  }
  const width=50*Math.abs(value)/maximum;
  bar.style.width=width+'%';
  bar.style.left=(value<0?50-width:50)+'%';
  track.append(bar);
  info.textContent=format(value,2)+' cm · n='+n.n+(n.unresolved?'+?':'')+(evidence.local?'':' *');
  info.title=n.label+(evidence.local?'':' · inference without local evidence');
  row.append(name,track,info);
  li.append(row);out.append(li);
 }
}

function downloadBlupCSV(s){
 const lines=[['endpoint','species','genetic_source','cluster','environmental_effect_cm',
  'species_by_environment_BLUP_cm','source_within_species_by_environment_BLUP_cm',
  'combined_BLUP_cm','original_predicted_DBH3_cm','displayed_BLUP',
  'selected_component','conditional_SE_cm','PEV_cm2','reliability','model_based_accuracy',
  'experimental_support','verified_independent_trial_groups','unmapped_support_ids',
  'CAMCORE_trial_ids','nominal_literature_installations']];
 for(const m of current){
  const ids=supportIds(m,s);
  for(const z of zones){
   const j=D.zones.indexOf(z), ev=cellEvidence(m,z,s);
   if(s.inferred==='hide'&&!ev.local)continue;
   const row=window.HOU_M1_VIEW.regional(m,z), n=blupSupport(m,z,s,ids);
   const within=m.level==='Source'&&s.performanceMode==='blup-within';
   const se=m.se[j], reliability=finite(m.mean[j])?row?.[within?9:8]:null;
   lines.push(['M1',m.parent,m.level==='Source'?m.id:'',z,row?.[7],row?.[0],row?.[2],row?.[4],row?.[6],
    m.mean[j],m.level==='Species'?'SPECIES_BY_ENVIRONMENT':within?'SOURCE_WITHIN_SPECIES':'COMBINED',
    se,finite(se)?se*se:null,reliability,finite(reliability)?Math.sqrt(reliability):null,
    ev.native?'CAMCORE':ev.lit?'LITERATURE_ONLY':'INFERENCE',n.n,n.unresolved,ev.native,ev.lit]);
  }
 }
 const quoted=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
 const body=lines.map(row=>row.map(quoted).join(',')).join('\r\n');
 download(new Blob(['\ufeff'+body],{type:'text/csv;charset=utf-8'}),'C12_M1_'+s.performanceMode+'.csv');
}

function downloadCSV(){let s=settings();if(window.HOU_M1_VIEW.isBlup(s.performanceMode)){downloadBlupCSV(s);return}let lines=[['endpoint','level','material','species','cluster','mean','conditional_SE','rank','filtered_local_trials','units','model','literature_installations','native_trials','support_class','material_name','provenance_code','performance_measure']];for(let m of current){let lc=localCounts(m,s);for(let z of zones){let j=D.zones.indexOf(z);if(s.inferred==='hide'&&!lc[z])continue;lines.push([s.endpoint,s.level,m.id,m.parent,z,m.mean[j],m.se[j],m.rank[j],lc[z],D.endpoints[s.endpoint].units,D.model,cellEvidence(m,z,s).lit,cellEvidence(m,z,s).native,cellEvidence(m,z,s).native?'CAMCORE':cellEvidence(m,z,s).local?'LITERATURE_ONLY':'INFERENCE',materialName(m),m.provenance_code||'',D.model==='C2-Tipo-Hou'&&s.endpoint==='M1'?s.performanceMode:'total'])}}download(new Blob(['\ufeff'+lines.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),'C12_'+s.endpoint+'_'+s.level+'_'+s.performanceMode+'.csv')}
function downloadPNG(){let s=settings(),c=document.createElement('canvas'),scale=3,cell=100,label=300,row=39,header=112;c.width=(label+zones.length*cell+30)*scale;c.height=(header+Math.max(1,current.length)*row+85)*scale;let ctx=c.getContext('2d');ctx.scale(scale,scale);ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width/scale,c.height/scale);ctx.fillStyle='#213e4b';ctx.font='bold 20px Arial';ctx.fillText((D.model==='C2-Tipo-Hou'&&s.endpoint==='M1'?window.HOU_M1_VIEW.names[s.performanceMode]:'Eucalyptus Genetic Performance · '+s.endpoint)+' · C12',15,30);ctx.font='12px Arial';ctx.fillText((s.level==='Species'?'Species and hybrids':(D.labels[s.species]||'All species')+' · genetic sources')+' · '+(s.inferred==='hide'?'local trials only':'all estimable predictions'),15,54);let sup=counts(current,s);for(let [i,z] of zones.entries()){ctx.textAlign='center';ctx.font='bold 12px Arial';ctx.fillText(z,label+(i+.5)*cell,80);ctx.font='8px Arial';ctx.fillText('(nC='+sup.nativeBy[z]+' · nL='+sup.literatureBy[z]+')',label+(i+.5)*cell,97)}for(let [i,m] of current.entries()){let y=header+i*row,lc=localCounts(m,s),st=rowStats(m,s);ctx.textAlign='left';ctx.fillStyle='#213e4b';ctx.font=(m.level==='Species'?'italic bold ':'bold ')+'12px Arial';let text=materialName(m);while(ctx.measureText(text).width>label-25)text=text.slice(0,-2)+'…';ctx.fillText(text,13,y+15);ctx.font='10px Arial';ctx.fillStyle='#58747b';ctx.fillText('Mean rank '+format(st.rank)+' · SD '+format(st.sd)+' · nC='+st.nC+' · nL='+st.nL,13,y+29);for(let [k,z] of zones.entries()){let j=D.zones.indexOf(z),v=cellValue(m,j,s),ev=cellEvidence(m,z,s);if(!finite(v)||(s.inferred==='hide'&&!lc[z]))continue;let cc=window.HOU_M1_VIEW.isBlup(s.performanceMode)&&!ev.local?[237,240,241]:window.C11_HEATMAP_PALETTES.color(v,lastScale,s.metric,s.heatmapPalette);ctx.fillStyle='rgb('+cc+')';ctx.fillRect(label+k*cell,y,cell-1,row-1);ctx.fillStyle=window.C11_HEATMAP_PALETTES.textColor(cc);if(ev.lit&&!ev.native&&val('evidenceLayer')!=='model'){ctx.textAlign='right';ctx.font='8px Arial';ctx.fillText('L',label+(k+1)*cell-4,y+10)}if(!ev.local){ctx.textAlign='right';ctx.font='9px Arial';ctx.fillText('*',label+(k+1)*cell-4,y+10)}ctx.textAlign='center';ctx.font=(ev.native?'bold ':!ev.local?'italic ':'')+'12px Arial';if(s.metric==='mean'){ctx.fillText(format(v),label+(k+.37)*cell,y+23);ctx.font=(ev.native?'bold ':!ev.local?'italic ':'')+'9px Arial';ctx.fillText('(±'+format(m.se[j])+')',label+(k+.71)*cell,y+23)}else ctx.fillText(s.metric==='rank'?String(Math.round(v)):format(v),label+(k+.5)*cell,y+23)}}ctx.textAlign='left';ctx.font='10px Arial';ctx.fillStyle='#58747b';let bottom=header+current.length*row;ctx.fillText('Complete standardized regional prediction; conditional SE. Not a future prediction interval.',15,bottom+27);ctx.fillText('Colors: '+(window.C11_HEATMAP_PALETTES.label(s.heatmapPalette)+' · '+(s.metric==='rank'?'rank 1 = highest':s.contrast))+' · Missing own-source fields remain unavailable. Counts are distinct eligible trials.',15,bottom+44);c.toBlob(blob=>download(blob,'C12_'+s.endpoint+'_'+s.level+'_'+s.metric+'_HD.png'),'image/png')}
function init(){try{const savedPalette=localStorage.getItem('c11HeatmapPalette');if(['redyellowgreen','viridis'].includes(savedPalette))$('heatmapPalette').value=savedPalette;}catch(_){}$('heatmapPalette').onchange=()=>{try{localStorage.setItem('c11HeatmapPalette',val('heatmapPalette'))}catch(_){}render();};for(let z of D.zones){option($('cluster'),z,z);option($('sort'),'cluster:'+z,z+' · displayed value');}
 const setMapVisibility=collapsed=>{const stage=$('mapstage');stage.hidden=collapsed;$('toggleMap').textContent=collapsed?'Show map':'Hide map';$('toggleMap').setAttribute('aria-expanded',String(!collapsed));};
 let mapCollapsed=false;try{mapCollapsed=localStorage.getItem('c11MapCollapsed')==='true'}catch(_){}setMapVisibility(mapCollapsed);
 $('toggleMap').onclick=()=>{const collapsed=!$('mapstage').hidden;setMapVisibility(collapsed);try{localStorage.setItem('c11MapCollapsed',String(collapsed))}catch(_){}if(!collapsed){render();setTimeout(()=>map&&map.invalidateSize(),0)}};
 for(let p of [...new Set(D.trials.map(t=>t.partner))].sort())option($('partner'),p,p);populateGeography();populateSpecies();initMap();for(let id of ['endpoint','level','species','collection','metric','inferred','support','cluster','partner',...geoControls,'sort','direction','contrast','size'])$(id).onchange=()=>{if(geoControls.includes(id))populateGeography();if(id==='level'&&val('modelChoice')==='hou-m1-blups'){selectFinalModel();return}if(id==='level'||id==='endpoint')populateSpecies();if(id==='endpoint')selectedMaterial=null;render()};$('search').oninput=render;$('back').onclick=()=>{$('level').value='Species';if(val('modelChoice')==='hou-m1-blups')selectFinalModel();populateSpecies();$('species').value='all';$('search').value='';selectedMaterial=null;render()};$('clear').onclick=()=>{for(let id of ['cluster','partner',...geoControls])$(id).value='all';populateGeography();$('search').value='';$('support').value='all';render()};$('evidenceLayer').onchange=render;$('mapLayer').onchange=render;$('mapLabels').onchange=refreshMapLabels;$('mapMaterial').onchange=()=>{selectedMaterial=null;render()};$('spatialScope').onchange=render;$('spatialMask').onchange=render;$('reloadLayers').onclick=async()=>{try{await window.C11_SPATIAL.reload();render()}catch(e){$('spatialStatus').textContent=e.message}};$('basemap').onchange=()=>{if(tile)map.removeLayer(tile);if(val('basemap')==='world'){world.addTo(map);return}map.removeLayer(world);tile=L.tileLayer(val('basemap')==='satellite'?'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}':'https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:18,attribution:val('basemap')==='satellite'?'Tiles © Esri':'© OpenStreetMap contributors'}).addTo(map);tile.bringToBack()};$('fullscreen').onclick=async()=>{let e=$('mapstage');if(document.fullscreenElement)await document.exitFullscreen();else if(e.requestFullscreen){try{await e.requestFullscreen()}catch(_){e.classList.toggle('fullscreen')}}else e.classList.toggle('fullscreen');setTimeout(()=>map.invalidateSize(),150)};document.addEventListener('fullscreenchange',()=>setTimeout(()=>map.invalidateSize(),100));document.addEventListener('keydown',e=>{if(e.key==='Escape'){$('mapstage').classList.remove('fullscreen');setTimeout(()=>map.invalidateSize(),100)}});$('fitMap').onclick=()=>{let points=counts(current,settings()).ids.map(i=>D.trials[i]).filter(t=>finite(t.lat)&&finite(t.lon)).map(t=>[t.lat,t.lon]);if(points.length)map.fitBounds(L.latLngBounds(points),{padding:[20,20],maxZoom:12})};$('closeTrials').onclick=()=>$('trials').close();$('png').onclick=downloadPNG;$('csv').onclick=downloadCSV;render();}
init();

const finalModels=window.FINAL_C11_MODELS.models;
function selectFinalModel(){
 const choice=val('modelChoice'), explicit=choice.startsWith('hou-m1-');
 const previouslySelected=selectedMaterial;
 performanceMode=choice==='hou-m1-blups'?(val('level')==='Source'&&val('houBlupComponent')==='within'?'blup-within':'blup-combined'):explicit?choice.slice(7):'total';
 if(choice==='hou-m1-blups')$('metric').value='mean';
 const base=finalModels[explicit?'C2-Tipo-Hou':choice];
 const selected=explicit?window.HOU_M1_VIEW.choose(base,performanceMode):base;
 Object.assign(D,selected);
 selectedMaterial=previouslySelected;
 if(explicit)$('endpoint').value='M1';const partner=$('partner'), priorPartner=partner.value;
partner.replaceChildren();option(partner,'all','All networks');
for(const p of [...new Set(D.trials.map(t=>t.partner))].filter(Boolean).sort())option(partner,p,p);
if([...partner.options].some(o=>o.value===priorPartner))partner.value=priorPartner;
populateGeography();const saved=explicit?'M1':val('endpoint');$('endpoint').disabled=explicit;$('endpoint').replaceChildren();for(const ep of Object.keys(D.endpoints))option($('endpoint'),ep,ep);if(D.endpoints[saved])$('endpoint').value=saved;populateSpecies();render();} $('modelChoice').onchange=selectFinalModel;$('houBlupComponent').onchange=selectFinalModel;
$('houBlupRanking').addEventListener('toggle',()=>blupRanking(settings()));
$('houBlupRankingCluster').onchange=()=>blupRanking(settings());
selectFinalModel();
if($('showArchive'))$('showArchive').onclick=()=>{if($('mapstage').hidden)$('toggleMap').click();$('modelChoice').value='K88';selectFinalModel();$('mapLayer').value='surfaceMean';render();};
if($('showHou'))$('showHou').onclick=()=>{if($('mapstage').hidden)$('toggleMap').click();$('modelChoice').value='hou-m1-total';$('spatialScope').value='Regional';selectFinalModel();$('mapLayer').value='surfaceMean';render();};
$('houDownloadPixels').onclick=()=>window.C11_SPATIAL?.download();
const summary=window.HOU_M1_WITHIN_TRIAL_VALIDATION;
if(summary){const ul=$('houValidationScores');for(const row of summary.rows){
 const li=document.createElement('li');li.textContent=(row.Level==='Source'?'Within-species sources':'Species and hybrids')+
 ' · '+row.Physical_groups+' held-out groups · '+row.Pairs+' pairs · RMSE '+row.RMSE_cm.toFixed(2)+' cm';
 ul.append(li);
}
for(const row of summary.centered||[]){
 const li=document.createElement('li');li.textContent=(row.Level==='Source'?'Centred within-species performance':'Centred species and hybrid performance')+
 ' · '+row.Physical_groups+' held-out groups · '+row.Targets+' targets · RMSE '+row.RMSE_cm.toFixed(2)+' cm';
 ul.append(li);
}}
})();
