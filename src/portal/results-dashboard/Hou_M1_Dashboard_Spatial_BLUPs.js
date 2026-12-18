/* Native archived C11 pixels only. No spatial interpolation or model refit. */
(()=>{'use strict';
let surface=null,token=0,cache=new Map(),activeInfo=null,activeSegments=[],initialSurfaceFitted=null;
const $=id=>document.getElementById(id),REGIONAL_CONTEXT={south:-36,north:-18,west:-64,east:-45};
function script(src){return new Promise((resolve,reject)=>{let el=document.createElement('script');el.src=src;el.onload=resolve;el.onerror=()=>reject(new Error('Layer file could not be loaded'));document.head.append(el)})}
async function floats(encoded){let bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));let stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));return new Float32Array(await new Response(stream).arrayBuffer())}
const quantile=(x,p)=>window.C11_LOGIC.quantile([...x],p);
function inFrame(lat,lon,frame){return !frame||(lat>=frame.south&&lat<=frame.north&&lon>=frame.west&&lon<=frame.east)}
function rasterRect(a,b,dpr){let left=Math.round(a.x*dpr),top=Math.round(a.y*dpr),right=Math.round(b.x*dpr),bottom=Math.round(b.y*dpr);return [left,top,Math.max(1,right-left),Math.max(1,bottom-top)]}
function requestedScopes(scope){return scope==='Combined'?['Global','Regional']:[scope]}
function materialRow(config,level,material){return config?.materials?.find(r=>r.level===level&&r.material===material)}
const gridKey=(endpoint,scope,model)=>(model==='K88'?'':'Hou_')+endpoint+'_'+scope;async function loadSegment(endpoint,scope,level,material,model,mode){const id=gridKey(endpoint,scope,model);
 const config=window.C11_SPATIAL_CONFIG?.[id],row=materialRow(config,level,material);if(!row)return null;
 const key=id+'_'+row.asset,keyMode=key+'|'+mode;let data=cache.get(keyMode);
 if(!window.C11_SPATIAL_GRIDS?.[id])await script(config.root+'Grid.js');
 const grid=window.C11_SPATIAL_GRIDS[id];
 if(!data){await script(config.root+'Assets/'+row.asset+'.js');const raw=window.C11_SPATIAL_VALUES[key];
  const fieldMode=window.HOU_M1_VIEW.isBlup(mode)?'genetic':mode;
  const fields=fieldMode==='total'?['mean','SE']:[fieldMode,fieldMode+'_se'];
  if(!fields.every(field=>raw[field]))return null;
  const [mean,SE,similarity,distance]=await Promise.all([floats(raw[fields[0]]),floats(raw[fields[1]]),floats(raw.similarity),raw.distance?floats(raw.distance):new Float32Array(grid.N_pixels).fill(NaN)]);
  const support=Uint8Array.from(atob(raw.supported),c=>c.charCodeAt(0));
  if(mean.length!==grid.N_pixels||SE.length!==grid.N_pixels||similarity.length!==grid.N_pixels||distance.length!==grid.N_pixels||support.length<Math.ceil(grid.N_pixels/8))throw Error('Surface arrays do not match the verified pixel grid');
  data={mean,SE,similarity,distance,support};cache.set(keyMode,data);if(cache.size>8)cache.delete(cache.keys().next().value);
 }
 if(!(grid.step>0)||grid.lat.length!==grid.N_pixels||grid.lon.length!==grid.N_pixels)throw Error('Invalid native pixel geometry');
 return {grid,data,config,scope};
}
function surfaceView(segments,metric,frame,mode){
 const table=window.C11_COLOR_SELECTION||{palette:'redyellowgreen'},kind=metric==='surfaceSE'?'se':metric==='surfaceSupport'?'support':'mean';
 const shared=kind!=='support'&&table.metric===kind&&Array.isArray(table.scale)&&table.scale.length>1;
 let values=[];if(!shared&&kind!=='support')for(const segment of segments){let v=kind==='se'?segment.data.SE:segment.data.mean;for(let i=0;i<v.length;i++)if(Number.isFinite(v[i])&&inFrame(segment.grid.lat[i],segment.grid.lon[i],frame))values.push(v[i]);}
 const genetic=window.HOU_M1_VIEW.isZeroCentred(mode)&&kind==='mean';return {palette:table.palette,kind,shared,scale:kind==='support'?[0,1]:shared?[...table.scale]:genetic?window.HOU_M1_VIEW.symmetric(values):[quantile(values,.05),quantile(values,.95)]};
}
function canvasLayer(segments,metric,mask,view,frame){
 const Layer=L.Layer.extend({
  onAdd(map){this.map=map;this.canvas=L.DomUtil.create('canvas','c11-native-pixels');Object.assign(this.canvas.style,{position:'absolute',pointerEvents:'none',opacity:'1'});map.getPanes().overlayPane.appendChild(this.canvas);map.on('moveend zoomend resize',this.draw,this);map.on('click',this.inspect,this);this.updateLimits=()=>this.draw();window.addEventListener('c11:support-limits',this.updateLimits);this.draw()},
  onRemove(map){map.off('moveend zoomend resize',this.draw,this);map.off('click',this.inspect,this);window.removeEventListener('c11:support-limits',this.updateLimits);this.canvas.remove()},inspect(event){window.C11_VALIDATION_HEATMAP?.inspect(segments,frame,event.latlng)},
  draw(){const map=this.map,size=map.getSize(),canvas=this.canvas,dpr=window.devicePixelRatio||1;canvas.width=Math.round(size.x*dpr);canvas.height=Math.round(size.y*dpr);canvas.style.width=size.x+'px';canvas.style.height=size.y+'px';L.DomUtil.setPosition(canvas,map.containerPointToLayerPoint([0,0]));const ctx=canvas.getContext('2d');ctx.imageSmoothingEnabled=false;const bounds=map.getBounds().pad(.05);
   // Paint genuine context pixels first; native regional cells take priority.
   const limits=window.C11_VALIDATION_HEATMAP?.limits()||{distance:Infinity,similarity:0};for(const {grid,data:values} of segments){const data=metric==='surfaceSE'?values.SE:metric==='surfaceSupport'?values.similarity:values.mean,half=grid.step/2;
    for(let i=0;i<data.length;i++){
     if((Number.isFinite(limits.distance)&&!(values.distance[i]<=limits.distance))||values.similarity[i]<limits.similarity||!Number.isFinite(data[i])||!inFrame(grid.lat[i],grid.lon[i],frame)||!bounds.contains([grid.lat[i],grid.lon[i]]))continue;
     const supported=(values.support[i>>3]>>(i&7))&1;if(!supported&&mask==='hide')continue;
     const a=map.latLngToContainerPoint([grid.lat[i]+half,grid.lon[i]-half]),b=map.latLngToContainerPoint([grid.lat[i]-half,grid.lon[i]+half]);
     const c=!supported&&mask==='gray'?[190,197,195]:window.C11_HEATMAP_PALETTES.color(data[i],view.scale,view.kind,view.palette);
     ctx.fillStyle='rgb('+c+')';ctx.fillRect(...rasterRect(a,b,dpr));
    }
   }
  }
 });return new Layer();
}
window.C11_SPATIAL_QA={rasterRect,inFrame,requestedScopes};
window.C11_SPATIAL={
 available(endpoint,scope,model){return ['K88','C2-Tipo-Hou'].includes(model)&&requestedScopes(scope).some(s=>!!window.C11_SPATIAL_CONFIG?.[gridKey(endpoint,s,model)]?.materials?.length)},
 async reload(){await script('Final_C11_Spatial_Config.js?v='+Date.now());await script('Hou_M1_Performance_Spatial_Config.js?v='+Date.now());await script('Hou_M1_Performance_Global_Config.js?v='+Date.now())},
 state(){return activeInfo},
 download(){
  if(!activeInfo||!activeSegments.length)return;
  const {endpoint,scope,model,mode,level,material}=activeInfo;
  const frame=scope==='Combined'?REGIONAL_CONTEXT:null;
  const limits=window.C11_VALIDATION_HEATMAP?.limits()||{distance:Infinity,similarity:0};
  const quote=value=>'"'+String(value??'').replace(/"/g,'""')+'"';
  const lines=['model,endpoint,performance_measure,level,material,scope,lat,lon,estimate_cm,conditional_SE_cm,kernel_similarity,distance_km,official_support,passes_display_limits'];
  const fixed=[model,endpoint,mode,level,material].map(quote).join(',');
  for(const {grid,data,scope:segment} of activeSegments){
   for(let i=0;i<grid.N_pixels;i++){
    if(!inFrame(grid.lat[i],grid.lon[i],frame)||!Number.isFinite(data.mean[i]))continue;
    const supported=Boolean((data.support[i>>3]>>(i&7))&1);
    const distance=data.distance[i];
    const passes=(!Number.isFinite(limits.distance)||distance<=limits.distance)&&data.similarity[i]>=limits.similarity;
    lines.push(fixed+','+[segment,grid.lat[i],grid.lon[i],data.mean[i],data.SE[i],data.similarity[i],
      Number.isFinite(distance)?distance:'',Number(supported),Number(passes)].join(','));
   }
  }
  const url=URL.createObjectURL(new Blob([lines.join('\r\n')],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a');link.href=url;link.download=endpoint+'_'+mode+'_'+material+'_pixels.csv';
  link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 },
 hide(map){token++;activeInfo=null;activeSegments=[];if(surface){map.removeLayer(surface);surface=null}$('spatialStatus').textContent='';if($('surfaceVersion'))$('surfaceVersion').hidden=true},
 async show(map,endpoint,scope,level,material,metric,mask,model='K88'){
  const mine=++token;activeInfo=null;activeSegments=[];if(surface){map.removeLayer(surface);surface=null}
  if(!this.available(endpoint,scope,model)){$('spatialStatus').textContent='No verified continuous surface for this model, endpoint and domain. Use the point layers for materials without a continuous surface.';return}
  $('spatialStatus').textContent='Loading verified surface…';
  try{
   const mode=model==='C2-Tipo-Hou'?(window.C11_COLOR_SELECTION?.mode||'total'):'total';const segments=[];for(const part of requestedScopes(scope)){const segment=await loadSegment(endpoint,part,level,material,model,mode);if(segment)segments.push(segment)}
   if(mine!==token)return;
   if(!segments.length){if($('surfaceVersion')){$('surfaceVersion').hidden=false;$('surfaceVersion').textContent='No surface for this material.'}$('spatialStatus').textContent='No verified pixel layer for this material. Select a species or hybrid, or use trial points and the C12 table for genetic sources.';return}
   const frame=scope==='Combined'?REGIONAL_CONTEXT:null,primary=segments.find(s=>s.scope==='Regional')||segments[0],view=surfaceView(segments,metric,frame,mode);
   const numericCells=new Set();let missing=0;for(const {grid,data} of segments)for(let i=0;i<grid.N_pixels;i++)if(inFrame(grid.lat[i],grid.lon[i],frame)){if(Number.isFinite(data.mean[i]))numericCells.add(grid.lat[i].toFixed(6)+','+grid.lon[i].toFixed(6));else missing++;}
   surface=canvasLayer(segments,metric,mask,view,frame).addTo(map);
   activeSegments=segments;
   activeInfo={endpoint,scope,level,material,metric,model,mode,palette:view.palette,colorScale:view.scale,sharedTableScale:view.shared,archived:!!primary.config.archived,version:primary.config.version_label,pixels:numericCells.size,missing,mean0:primary.data.mean[0],SE0:primary.data.SE[0],similarity0:primary.data.similarity[0],nativeSegments:segments.map(s=>({scope:s.scope,pixels:s.grid.N_pixels,step:s.grid.step})),opacity:1,interpolation:false,geographicContextOnly:scope==='Combined'};
   if($('surfaceVersion')){$('surfaceVersion').hidden=false;$('surfaceVersion').textContent=(primary.config.archived?'Demo: ':'')+primary.config.version_label}
   let text=(primary.config.archived?primary.config.version_label+'. Demonstration layer, not the latest refit. ':'')+(metric==='surfaceSE'?'Conditional SE ('+primary.grid.units+'); not a future prediction interval.':metric==='surfaceSupport'?'Maximum same-material kernel similarity (0–1).':(model==='C2-Tipo-Hou'&&window.HOU_M1_VIEW?window.HOU_M1_VIEW.names[mode]:'Complete conditional '+(endpoint==='H1'?'HT3':'DBH3')+' mean')+' ('+primary.grid.units+').')+' Native '+primary.grid.step+'° pixels; 1996–2025 scenario. Gray/hide uses diagnostic environmental support.';
   if(scope==='Combined')text+=' Regional grid plus available surrounding native cells. Blank land has no saved prediction; no gaps are interpolated.';
   const low=view.scale[0],high=view.scale[view.scale.length-1];text+=' '+window.C11_HEATMAP_PALETTES.label(view.palette)+' range: '+low.toFixed(2)+'–'+high.toFixed(2)+(view.shared?' (same numeric scale as table).':'.');$('spatialStatus').textContent=text;
   const bar=document.createElement('div');bar.className='gradient';bar.style.marginTop='5px';bar.style.background=window.C11_HEATMAP_PALETTES.gradient(view.palette);bar.style.transform=window.C11_HEATMAP_PALETTES.reversed(view.kind,view.palette)?'scaleX(-1)':'';$('spatialStatus').appendChild(bar);
   queueMicrotask(()=>{const legend=$('mapLegend');legend.querySelector('.surface-key')?.remove();if(!activeInfo)return;const key=document.createElement('div');key.className='surface-key';const label=document.createElement('b');label.textContent=material+' · '+(metric==='surfaceSE'?'Conditional SE ('+primary.grid.units+')':metric==='surfaceSupport'?'Kernel similarity':'Mean ('+primary.grid.units+')');key.appendChild(label);key.appendChild(bar.cloneNode(true));const ticks=document.createElement('div');ticks.className='ticks';ticks.textContent=low.toFixed(2)+' — '+high.toFixed(2);key.appendChild(ticks);const note=document.createElement('small');note.textContent=view.shared?'Same numeric scale as table':view.kind==='support'?'Similarity scale: 0–1':'Surface P5–P95 scale';key.appendChild(note);legend.appendChild(key)});
   const fittedKey=model+'|'+scope;
   if(initialSurfaceFitted!==fittedKey){
    initialSurfaceFitted=fittedKey;
    const b=scope==='Combined'?[[REGIONAL_CONTEXT.south,REGIONAL_CONTEXT.west],[REGIONAL_CONTEXT.north,REGIONAL_CONTEXT.east]]:[[primary.grid.lat.reduce((a,b)=>Math.min(a,b)),primary.grid.lon.reduce((a,b)=>Math.min(a,b))],[primary.grid.lat.reduce((a,b)=>Math.max(a,b)),primary.grid.lon.reduce((a,b)=>Math.max(a,b))]];
    map.fitBounds(b,{padding:[25,25],maxZoom:6,animate:false});
   }
  }catch(e){$('spatialStatus').textContent='Surface unavailable: '+e.message}
 }
};
})();
