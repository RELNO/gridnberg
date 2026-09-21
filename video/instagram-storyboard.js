/* globals state, SCENARIOS, maplibregl, routeAll, nodeLngLat,
   findNearestNode, renderRoute, renderReachableBoundary, setRouteVisibility,
   setReachableBoundaryVisibility, setNetworkVisibility, setNetworkIntensity,
   setMesh3dBoost, hideSlopeHover, handleSlopeMouseMove */
(() => {
  const spans = [[0,4],[4,8],[8,14],[14,18],[18,22],[22,29]];
  const base = {origin:[-73.989501,40.665623],destination:[-73.97337292730204,40.66892073171586]};
  const target = [-73.987564,40.650128];
  const clamp = x => Math.max(0,Math.min(1,x));
  const ease = x => {x=clamp(x);return x*x*(3-2*x);};
  const mix = (a,b,t) => a+(b-a)*t;
  const scenes = ['Pedestrian network','Street slope','3D elevation','Route comparison','Drag to reroute','Approx. reachable boundaries'];
  const names = {distance:'2D shortest',accessible:'Accessible',comfort:'Comfort'};
  const caches = {};
  let active = '', mode = '', lastVisible = '', lastBoundary = null, lastNetwork = null, lastIntensity = null, lastBoost = null;
  let slopeSegment, slopePoint, cameras;
  const node = document.createElement('div'); node.id='film';
  node.innerHTML=`<div class="film-top"><div class="film-brand"><i class="film-mark"></i>Gridnberg</div><div class="film-eyebrow"></div><h1 class="film-title"></h1></div><div class="film-bottom"></div><div class="film-progress">${spans.map(()=>'<div><i></i></div>').join('')}</div><div class="film-cursor" hidden></div>`;
  document.body.appendChild(node);
  const $ = selector => node.querySelector(selector);

  function boundsFor(results,boundary=false) {
    const b = new maplibregl.LngLatBounds();
    for (const route of Object.values(results)) {
      const coords = boundary ? route.reachableBoundary.feature.geometry.coordinates[0] : route.feature.geometry.coordinates;
      function add(xs) {if (typeof xs[0]==='number') b.extend(xs);else xs.forEach(add);}
      add(coords);
    }
    return b;
  }
  function cameraFor(b,padding={top:290,bottom:270,left:64,right:86},maxZoom=15.1) {
    const c=state.map.cameraForBounds(b,{padding,maxZoom,bearing:0});
    return {center:[c.center.lng,c.center.lat],zoom:c.zoom,pitch:0,bearing:0};
  }
  function camera(a,b,t) {
    return {center:[mix(a.center[0],b.center[0],t),mix(a.center[1],b.center[1],t)],zoom:mix(a.zoom,b.zoom,t),pitch:mix(a.pitch||0,b.pitch||0,t),bearing:mix(a.bearing||0,b.bearing||0,t)};
  }
  function activate(key) {
    if(active===key)return;
    const c=caches[key];active=key;
    state.originNode=c.origin;state.destNode=c.dest;state.routeResults=c.results;
    state.originMarker.setLngLat(nodeLngLat(c.origin));state.destMarker.setLngLat(nodeLngLat(c.dest));
    for(const s of SCENARIOS){renderRoute(s,c.results[s.key]);renderReachableBoundary(s,c.results[s.key].reachableBoundary);}
  }
  function visible(keys) {
    const k=keys.join(',');if(k===lastVisible)return;lastVisible=k;
    SCENARIOS.forEach(s=>setRouteVisibility(s.key,keys.includes(s.key)));
  }
  function boundary(v) {if(v!==lastBoundary){setReachableBoundaryVisibility(v);lastBoundary=v;lastNetwork=state.networkVisible;}}
  function network(v,intensity) {if(v!==lastNetwork){setNetworkVisibility(v);lastNetwork=v;}if(intensity!==lastIntensity){setNetworkIntensity(intensity);lastIntensity=intensity;}}
  function boost(v) {v=Math.round(v);if(v!==lastBoost){setMesh3dBoost(v);state.map.stop();lastBoost=v;}}
  function cards(results,keys,budgets=false) {
    return `<div class="film-cards">${SCENARIOS.map(s=>{
      const r=results[s.key];
      return `<div class="film-card ${keys.includes(s.key)?'':'inactive'}" style="--accent:${s.color}"><div class="film-card-label">${names[s.key]}</div><div class="film-card-value">${budgets?Math.round(r.cost).toLocaleString():(r.length/1000).toFixed(2)}${budgets?'':'<small> km</small>'}</div><div class="film-card-note">${budgets?'route-cost score':`↑ ${Math.round(r.gain)} m gain<br>max slope ${Math.round(r.maxSteep)}%`}</div></div>`;
    }).join('')}</div>`;
  }
  async function routePreset(name,origin,destination) {
    state.originNode=findNearestNode(origin);state.destNode=findNearestNode(destination);
    await routeAll({fit:false});
    caches[name]={origin:state.originNode,dest:state.destNode,results:state.routeResults};
  }
  async function prepare() {
    state.map.stop();
    // CARTO's legacy public raster endpoint now watermarks its tiles. For this
    // capture only, use Esri's public dark canvas service. Source credits are
    // retained in the accompanying README rather than overlaid on the film.
    const backgroundLayer=state.map.getStyle().layers.find(layer=>layer.id==='carto-dark');
    state.map.removeLayer('carto-dark');state.map.removeSource('carto-dark');
    state.map.addSource('carto-dark',{type:'raster',tileSize:256,maxzoom:16,tiles:['https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}'],attribution:'Esri, HERE, Garmin, © OpenStreetMap contributors, and the GIS user community'});
    state.map.addLayer(backgroundLayer,state.map.getStyle().layers[0].id);
    state.map.setPaintProperty('carto-dark','raster-fade-duration',0);
    state.map.setPaintProperty('carto-dark','raster-brightness-max',0.5);
    console.log('FILM: calculating base route');
    await routePreset('base',base.origin,base.destination);
    console.log('FILM: calculating rerouted journey');
    await routePreset('rerouted',base.origin,target);
    console.log('FILM: preparing cameras and elevation mesh');
    cameras={
      city:cameraFor(state.bounds,{top:280,bottom:250,left:35,right:65},11),
      route:cameraFor(boundsFor(caches.base.results)),
      drag:cameraFor(boundsFor({...caches.base.results,...Object.fromEntries(Object.entries(caches.rerouted.results).map(([k,v])=>['new-'+k,v]))}),{top:290,bottom:275,left:66,right:84},14.35),
      boundary:cameraFor(boundsFor(caches.rerouted.results,true),{top:295,bottom:310,left:58,right:80},14.1),
    };
    const near=[-73.981,40.668];
    slopeSegment=state.data.segments.filter(s=>s.l>35 && s.st>4 && s.st<15 && s.g.length>1).sort((a,b)=>{
      const dist=s=>(s.g[0][0]-near[0])**2+(s.g[0][1]-near[1])**2;return dist(a)-dist(b);
    })[0];
    slopePoint=[(slopeSegment.g[0][0]+slopeSegment.g[1][0])/2,(slopeSegment.g[0][1]+slopeSegment.g[1][1])/2];
    cameras.detail={center:slopePoint,zoom:16.6,pitch:0,bearing:-28};
    cameras.terrainA={center:[-73.948,40.812],zoom:13.95,pitch:20,bearing:-20};
    cameras.terrainB={center:[-73.947,40.812],zoom:14.35,pitch:62,bearing:-67};
    // Prebuild the real elevation layer once to remove initialization from the film.
    boundary(false);network(true,80);boost(65);boost(0);activate('base');
    await new Promise(r=>setTimeout(r,500));
    return {duration:29,width:1080,height:1920,fps:30,sections:scenes.map((title,i)=>({title,start:spans[i][0],end:spans[i][1]})),segmentCount:state.data.segments.length,cameras,
      routes:Object.fromEntries(Object.entries(caches).map(([k,c])=>[k,Object.fromEntries(Object.entries(c.results).map(([s,r])=>[s,{length:r.length,gain:r.gain,loss:r.loss,maxSlope:r.maxSteep,cost:r.cost,boundaryPoints:r.reachableBoundary.feature.geometry.coordinates[0].length}]))])),
      inspectedSegment:{id:slopeSegment.id,grade:slopeSegment.gr,maxSlope:slopeSegment.st,length:slopeSegment.l,elevationChange:slopeSegment.dz}};
  }

  async function frame(t) {
    let idx=spans.findIndex(([a,b])=>t>=a&&t<b);if(idx<0)idx=5;
    const [start,end]=spans[idx];const u=(t-start)/(end-start);let cam;
    if(mode!==idx){hideSlopeHover();mode=idx;}
    $('.film-eyebrow').textContent=`${String(idx+1).padStart(2,'0')} / 06`;
    $('.film-title').textContent=scenes[idx];
    $('.film-title').style.opacity=idx===0?1:clamp((t-start)/.15);
    node.querySelectorAll('.film-progress i').forEach((e,i)=>e.style.transform=`scaleX(${clamp((t-spans[i][0])/(spans[i][1]-spans[i][0]))})`);
    const cursor=$('.film-cursor');cursor.hidden=true;
    if(idx===0){
      activate('base');boundary(false);network(true,78);boost(0);visible([]);
      cam=camera(cameras.city,{...cameras.route,pitch:30,bearing:-20},ease(clamp((t-.9)/3.1)));
      $('.film-bottom').innerHTML=`<div class="film-chip"><i class="film-led"></i>${state.data.segments.length.toLocaleString()} pedestrian segments</div>`;
    } else if(idx===1){
      activate('base');boundary(false);network(true,Math.round(mix(35,85,ease(u))));boost(0);visible([]);
      cam=camera({...cameras.route,pitch:30,bearing:-20},cameras.detail,ease((t-start)/.7));
      $('.film-bottom').innerHTML='<div class="film-scale"><div class="film-scale-head">Slope</div><div class="film-scale-bar"></div><div class="film-scale-labels"><span>Gentle</span><span>Steep</span></div></div>';
    } else if(idx===2){
      boundary(false);network(true,90);visible([]);
      const height=Math.round(65*ease((t-start)/2));boost(height);
      cam=camera(cameras.terrainA,cameras.terrainB,ease(u));
      $('.film-bottom').innerHTML=`<div class="film-scale"><div class="film-scale-head">Height boost<b>${height}×</b></div><div class="film-slider"><i style="width:${height}%"></i></div><div class="film-scale-labels"><span>Flat network</span><span>Exaggerated relief</span></div></div>`;
    } else if(idx===3){
      activate('base');boundary(false);network(true,38);boost(0);
      const elapsed=t-start;const keys=elapsed<1.15?['distance']:elapsed<2.35?['distance','accessible']:['distance','accessible','comfort'];visible(keys);
      cam=camera({...cameras.route,pitch:30,bearing:-20},{...cameras.route,pitch:8,bearing:0},ease(u));
      $('.film-bottom').innerHTML=cards(caches.base.results,keys);
    } else if(idx===4){
      boundary(false);network(true,49);boost(0);visible(['distance','accessible','comfort']);
      const elapsed=t-start,dragT=ease((elapsed-.45)/1.3);
      activate(dragT<1?'base':'rerouted');cam=cameras.drag;
      if(dragT<1){state.destMarker.setLngLat([mix(base.destination[0],target[0],dragT),mix(base.destination[1],target[1],dragT)]);}
      $('.film-bottom').innerHTML=`<div class="film-chip"><i class="film-led"></i>${dragT<1?'Destination D':'Routes updated'}</div>`;
      state.map.jumpTo(cam);
      if(elapsed<2.1){const p=state.map.project(state.destMarker.getLngLat());cursor.hidden=false;cursor.style.left=p.x+'px';cursor.style.top=p.y+'px';}
    } else if(idx===5){
      activate('rerouted');boost(0);boundary(true);network(false,40);
      const elapsed=t-start;const keys=elapsed<2.1?['distance']:elapsed<3.8?['accessible']:elapsed<5.2?['comfort']:['distance','accessible','comfort'];visible(keys);
      cam=camera(cameras.drag,cameras.boundary,ease(elapsed/.95));
      $('.film-bottom').innerHTML=cards(caches.rerouted.results,keys,true)+'<div class="film-note">Approximate boundary at each route-cost score.</div>';
    }
    state.map.stop();state.map.jumpTo(cam);
    const showMarkers=idx>=3;
    state.originMarker.getElement().style.visibility=showMarkers?'visible':'hidden';state.destMarker.getElement().style.visibility=showMarkers?'visible':'hidden';
    if(idx===1&&t-start>=.7){
      const p=state.map.project(slopePoint);
      handleSlopeMouseMove({point:p,lngLat:new maplibregl.LngLat(...slopePoint)});
      cursor.hidden=false;cursor.style.left=p.x+'px';cursor.style.top=p.y+'px';
    }else hideSlopeHover();
    // Wait for the map and DOM to actually paint this exact storyboard time.
    await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('Map paint timed out')),10000);state.map.once('render',()=>requestAnimationFrame(()=>requestAnimationFrame(()=>{clearTimeout(timer);resolve();})));state.map.triggerRepaint();});
  }
  window.film={prepare,frame};
})();
