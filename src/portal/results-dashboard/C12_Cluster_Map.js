/* Display only. Official trial memberships and fitted predictions are unchanged. */
(()=>{'use strict';
const palette=['#3f62ad','#d26a24','#339b63','#aa52a1','#bc3649','#16828d','#9a6738','#b682b5','#205152','#dbaf2c','#6d5099','#657d31'];
const color=zone=>palette[Number(String(zone).replace(/^C/,''))-1]||'#9aa2a9';
function layout(points,width,height){
 const bins=new Map();
 for(const p of points){
  if(p.x<0||p.y<0||p.x>width||p.y>height)continue;
  const key=[p.cluster,Math.floor(p.x/85),Math.floor(p.y/75)].join('|');
  if(!bins.has(key))bins.set(key,[]);bins.get(key).push(p);
 }
 const candidates=[...bins.values()].map(a=>{
  const mx=a.reduce((s,p)=>s+p.x,0)/a.length,my=a.reduce((s,p)=>s+p.y,0)/a.length;
  const anchor=a.reduce((best,p)=>Math.hypot(p.x-mx,p.y-my)<Math.hypot(best.x-mx,best.y-my)?p:best);
  return {...anchor,n:a.length};
 }).sort((a,b)=>b.n-a.n||a.cluster.localeCompare(b.cluster));
 const primary=[];const seen=new Set();
 for(const p of candidates)if(!seen.has(p.cluster)){seen.add(p.cluster);primary.push(p)}
 const placed=[];const offsets=[];
 for(const radius of [25,40,58,78])for(let i=0;i<12;i++)offsets.push([radius*Math.cos(i*Math.PI/6),radius*Math.sin(i*Math.PI/6)]);
 function place(p){
  let best=null;
  for(const [dx,dy] of offsets){
   const x=Math.max(18,Math.min(width-18,p.x+dx)),y=Math.max(20,Math.min(height-20,p.y+dy));
   const overlap=placed.reduce((s,q)=>s+Math.max(0,33-Math.hypot(x-q.lx,y-q.ly))**2,0);
   const covered=points.reduce((s,q)=>s+(Math.hypot(q.x-x,q.y-y)<16?1:0),0);
   const score=overlap*10000+covered*10+Math.hypot(dx,dy);
   if(!best||score<best.score)best={...p,lx:x,ly:y,score};
  }
  placed.push(best);
 }
 primary.forEach(place);
 const budget=Math.max(primary.length,Math.min(32,Math.round(width*height/14000)));
 for(const p of candidates){
  if(placed.length>=budget)break;
  if(p.n<3||placed.some(q=>q.cluster===p.cluster&&Math.hypot(q.x-p.x,q.y-p.y)<100))continue;
  place(p);
 }
 return placed;
}
function draw(map,rows,layer){
 layer.clearLayers();
 const size=map.getSize();
 const points=rows.map(r=>{
  const p=map.latLngToContainerPoint([r.lat,r.lon]);
  return {id:r.ensaio,cluster:r.cluster_id,x:p.x,y:p.y};
 });
 const labels=layout(points,size.x,size.y);
 for(const p of labels){
  const from=map.containerPointToLatLng([p.x,p.y]);
  const to=map.containerPointToLatLng([p.lx,p.ly]);
  const stroke=color(p.cluster);
  L.polyline([from,to],{color:stroke,weight:1,opacity:.65,interactive:false}).addTo(layer);
  L.tooltip({permanent:true,interactive:false,direction:'center',opacity:1,className:'c11-cluster-tooltip'})
    .setLatLng(to).setContent('<span style="border-color:'+stroke+'">'+p.cluster+'</span>').addTo(layer);
 }
 return labels;
}
window.C11_CLUSTER_MAP={palette,color,layout,draw};
})();
