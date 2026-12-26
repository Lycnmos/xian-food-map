"use strict";
const $=s=>document.querySelector(s);
const text=(tag,t,cl="")=>{const e=document.createElement(tag);e.className=cl;e.textContent=t;return e};
const icon=id=>{const e=document.createElementNS("http://www.w3.org/2000/svg","svg");e.setAttribute("aria-hidden","true");const u=document.createElementNS(e.namespaceURI,"use");u.setAttribute("href","#"+id);e.append(u);return e};
const levels={
  5:{note:"值得专程前往",color:"#c87070"},
  4:{label:"值得推荐",note:"愿意反复光顾",color:"#ce9055"},
  3:{label:"顺路可吃",note:"在附近值得选择",color:"#619a7a"}
};
const located=r=>r.coordinate_system==="GCJ-02"&&Number.isFinite(r.longitude)&&Number.isFinite(r.latitude)&&r.longitude>107&&r.longitude<111&&r.latitude>33&&r.latitude<36;
const norm=t=>t.normalize("NFKC").toLowerCase().replace(/[ ·•()，、]/g,"").replace(/糊辣/g,"胡辣");
const tagsOf=r=>Array.isArray(r.tags)?r.tags.filter(t=>typeof t==="string"&&t.trim()):[];
const localTag="西安特色美食";
function addTags(el,r,group){
  for(const tag of tagsOf(r))if(tag!==group)el.append(text("span",tag,"shop-tag"));
}
function dishesOf(r){
  const line=text("span","","dishes");
  r.dishes.forEach((dish,i)=>line.append(text("span",dish+(i+1<r.dishes.length?"、":""),"dish")));
  return line;
}
function match(r,q){
  const s=norm([r.name,r.address,...r.dishes,...tagsOf(r)].join(" "));
  return q.trim().split(/\s+/).every(t=>s.includes(norm(t)) || (norm(t).startsWith("马奎")&&s.startsWith("马奎")&&s.includes(norm(t).slice(2))));
}
function meters([lng,lat],r){
  if(!located(r))return Infinity;
  const d=Math.PI/180,a=Math.sin((r.latitude-lat)*d/2)**2+Math.cos(lat*d)*Math.cos(r.latitude*d)*Math.sin((r.longitude-lng)*d/2)**2;
  return Math.round(12742000*Math.asin(Math.sqrt(Math.min(1,a))));
}
function reviewURL(url){
  if(typeof url!=="string")return "";
  try{
    const u=new URL(url);
    return u.protocol==="https:"&&["m.dianping.com","www.dianping.com","dianping.com"].includes(u.host)&&!u.username&&!u.password&&/^\/(shopinfo|shop)\/[a-zA-Z0-9]+\/?$/.test(u.pathname)?u.origin+u.pathname:"";
  }catch{return ""}
}
const route=r=>located(r)?"https://uri.amap.com/navigation?to="+r.longitude+","+r.latitude+","+encodeURIComponent(r.name)+"&mode=walk&coordinate=gaode&callnative=0&src=xianfoodmap":"";
const art=r=>r.name.includes("汤")?"soup":"bowl";
function rank(r){
  const level=levels[r.rating];
  return level?r.rating+" 星 · "+[level.label,level.note].filter(Boolean).join("，"):"未评价";
}
const tone=r=>levels[r.rating]?.color||"#697777";
let all=[],selected=null,list=false,map=null,marks=[],position=null,me=null,near=false,timer,loading=true,failed=false;
// A highlighted pin can stay on the map after its card closes.
let manualOrigin=false, picking=false, cancelLocation=null, previousCamera=null;
let focusShop=null, embeddedView=null, hoverTimer, returnView=null, sdkCircle=null;
function toast(t){
  clearTimeout(timer);$("#toast").textContent=t;$("#toast").hidden=false;
  timer=setTimeout(()=>$("#toast").hidden=true,3200);
}
function shown(){
  const rows=all.filter(r=>match(r,$("#query").value));
  if(near&&position)rows.sort((a,b)=>meters(position,a)-meters(position,b));
  return rows;
}
function closestTo(point,shops){
  let best=null,distance=Infinity;
  for(const shop of shops){
    const d=meters(point,shop);
    if(d<distance){best=shop;distance=d}
  }
  return best;
}
function straightKm(d){
  if(d<10)return "直线不足 0.01 公里";
  return "直线约 "+(d/1000).toFixed(d<995?2:1)+" 公里";
}
function distance(r){
  if(!located(r))return "坐标待核实";
  if(!position)return "";
  const d=meters(position,r);
  const value=d<10?"直线不足 10 米":d<995?"直线约 "+Math.round(d/10)*10+" 米":straightKm(d);
  return manualOrigin?"距选点"+value.slice(2):value;
}
function renderNearest(){
  // Always compare all mapped restaurants, even if the search is filtered.
  const shop=position&&closestTo(position,all);
  const button=$("#nearest");
  button.hidden=!shop;
  const label=manualOrigin?"距选点最近":"离你最近";
  $("#nearestDistance").textContent=shop?label+" · "+straightKm(meters(position,shop)):"";
  $("#nearestName").replaceChildren(shop?shopTitle("span",shop.name):"");
  button.onclick=shop?()=>openCard(shop):null;
}
function place(r){
  const a=text("span","","sub");a.append(icon("pin"),r.address||"地址待核实");return a;
}
function shopTitle(tag,name){
  const match=name.match(/[(（][^()（）]+[）)]$/u);
  if(!match)return text(tag,name);
  const title=text(tag,name.slice(0,match.index));
  title.append(text("span",match[0],"branch"));
  return title;
}
function row(r,group){
  const el=text("button","","row"),food=text("span","","food"), info=text("span","","info");
  el.setAttribute("data-shop",r.id);
  food.append(icon(art(r)));info.append(shopTitle("strong",r.name),place(r));
  const extra=text("span","","extra");
  if(distance(r))extra.append(text("span",distance(r)));
  if(r.rating){
    const stars=text("span","★".repeat(r.rating),"stars");
    stars.style.color=tone(r);stars.setAttribute("role","img");stars.setAttribute("aria-label",r.rating+" 星");
    extra.append(stars);
    const label=levels[r.rating].label;
    if(label)extra.append(text("span",label));
  }
  else if(list)extra.append(text("span","未评价"));
  addTags(extra,r,group);
  if(extra.childNodes.length)info.append(extra);
  if(list&&r.dishes.length){
    const menu=text("span","推荐菜品　","extra menu");
    menu.append(dishesOf(r));info.append(menu);
  }
  if(!list&&r===focusShop)el.setAttribute("aria-current","location");
  el.append(food,info,icon("right"));
  el.onclick=()=>openCard(r);
  if(!list&&located(r)){
    el.onpointerenter=e=>{
      clearTimeout(hoverTimer);
      if(e.pointerType==="mouse")hoverTimer=setTimeout(()=>embeddedView?.warm(r),130);
    };
    el.onpointerleave=()=>clearTimeout(hoverTimer);
    el.onpointerdown=()=>{clearTimeout(hoverTimer);embeddedView?.warm(r)};
  }
  return el;
}
function action(title,url,type){
  const e=text(url?"a":"button","");e.append(icon(type),title);
  if(url){e.href=url;e.target="_blank";e.rel="noopener noreferrer"}else e.disabled=true;
  return e;
}
function card(r){
  const pane=$("#detail"),close=text("button","");close.id="close";close.setAttribute("aria-label","关闭详情");close.append(icon("close-icon"));close.onclick=closeDetail;
  const name=shopTitle("h2",r.name);name.id="detail-name";
  addTags(name,r);
  const p=place(r);p.className="place";
  const facts=(k,v,empty=false)=>{
    const el=text("p","","facts");
    el.append(text("span",k),typeof v==="string"?text("span",v,empty?"pending":""):v);
    return el;
  };
  const links=text("div","","actions");links.append(action("高德导航",route(r),"loc"),action("大众点评",reviewURL(r.dianping_url),"right"));
  const body=text("div","","card-info");
  if(distance(r))body.append(facts("位置信息",distance(r)));
  body.append(facts("推荐菜品",r.dishes.length?dishesOf(r):"待补充",!r.dishes.length),facts("个人评价",rank(r),!r.rating));
  pane.replaceChildren(close,name,p,body,links);
  if(!reviewURL(r.dianping_url))pane.append(text("p","点评链接待核实","extra"));
}
function shortName(name){
  return name.replace(/[(（][^()（）]+[）)]$/u,"").trim()||name;
}
function marker(r,short=shortName(r.name)){
  const active=r===focusShop;
  const btn=text("button","","marker"+(active?" active":""));
  btn.setAttribute("aria-label","查看"+r.name+"详情");
  btn.setAttribute("aria-pressed",String(active));
  btn.setAttribute("aria-haspopup","dialog");
  btn.setAttribute("aria-controls","detail");
  btn.setAttribute("aria-expanded",String(selected===r));
  const i=text("i","");i.append(icon(art(r)));btn.style.setProperty("--tone",tone(r));
  const label=active?shopTitle("b",r.name):text("b",short);
  if(active){
    const shortLabel=text("span",short,"compact-name");
    const fullLabel=text("span","","full-name");
    fullLabel.append(...label.childNodes);
    label.append(fullLabel,shortLabel);
  }
  btn.append(label,i);
  btn.onclick=e=>{e.stopPropagation();openCard(r)};
  return btn;
}
let sdkLabels=null;
function projectSDK(){
  if(!sdkLabels)return;
  sdkLabels.position(({shop})=>{
    const p=map.lngLatToContainer([shop.longitude,shop.latitude]);
    return [p.getX(),p.getY()];
  });
}
function drawMap(results,mode){
  const points=results.filter(located);
  if(selected&&located(selected)&&!points.includes(selected))points.push(selected);
  const status=$("#mapStatus");
  status.hidden=points.length>0;
  if(!points.length)status.textContent=failed?"清单加载失败，请刷新重试":results.length?"门店坐标待核实":"暂无匹配的门店";
  $(".controls").hidden=!points.length;
  if(!points.length)$("#moreLabels").hidden=true;
  if(!map){
    $("#embedded").hidden=!points.length;
    if(!points.length)return;
    embeddedView??=new FoodMapView($("#embedded"));
    embeddedView.draw(points,focusShop,mode,selected===focusShop && !!selected,position,manualOrigin);
    return;
  }
  if(sdkCircle){sdkCircle.setMap(null);sdkCircle=null}
  if(marks.length)map.remove(marks);
  if(sdkLabels){
    sdkLabels.layer.classList.toggle("nearby",!!selected);
    sdkLabels.reset(points);
  }
  marks=points.map(r=>new AMap.Marker({
    position:[r.longitude,r.latitude],content:sdkLabels?text("span",""):marker(r),anchor:"center",title:r.name,
    zIndex:r===focusShop?150:100
  }));
  if(marks.length)map.add(marks);
  if(selected && located(selected)){
    sdkCircle=new AMap.Circle({center:[selected.longitude,selected.latitude],radius:MapPlane.radiusM,
      strokeColor:"#407ba6",strokeWeight:1.5,strokeOpacity:.72,fillColor:"#89cff0",fillOpacity:.13,bubble:true});
    sdkCircle.setMap(map);
  }
  if(mode==="focus"&&focusShop){
    const pane=$("#amap");
    map.resize();
    const {z}=MapPlane.nearby(focusShop,pane.clientWidth,pane.clientHeight);
    map.setZoomAndCenter(z,[focusShop.longitude,focusShop.latitude],true);
  }
  else if(mode==="fit"&&marks.length)map.setFitView(marks,true,[65,62,65,62],17);
  projectSDK();
}
function resultRows(results){
  // The map and distance-first view keep the global order.
  if(!list||near)return results.map(r=>row(r));
  const local=[],others=[];
  for(const r of results)(tagsOf(r).includes(localTag)?local:others).push(r);
  const sections=[];
  for(const [id,title,items] of [["local",localTag,local],["other","其他馆子",others]]){
    if(!items.length)continue;
    const section=text("section","","shop-group");
    const head=text("div","","group-head"),label=text("h2",title);
    label.id="group-"+id;
    section.setAttribute("aria-labelledby",label.id);
    head.append(label,text("span",items.length+" 家"));
    section.append(head,...items.map(r=>row(r,title)));
    sections.push(section);
  }
  return sections;
}
function render(mode="keep"){
  clearTimeout(hoverTimer);
  const results=shown();
  const searching=!!$("#query").value.trim();
  $("#searchSummary").hidden=!searching;
  $("#count").textContent=searching?results.length+" 家":"";
  $("#near").classList.toggle("selected",near);
  $("#near").lastChild.textContent=near?"恢复默认排序":"按距离排序";
  $("#detail").hidden=!selected;
  $("#near").hidden=!position||!results.some(located);
  renderNearest();
  if(selected)card(selected);
  $("#rows").replaceChildren(...resultRows(results));
  if(!results.length)$("#rows").append(text("p",failed?"清单加载失败，请刷新重试":loading?"正在加载…":all.length?"没有找到匹配的馆子":"暂未收录馆子","empty"));
  if(!list)drawMap(results,mode);
}
function pageURL(shop){
  return location.pathname+(shop?"?shop="+encodeURIComponent(shop.id):"");
}
function setURL(shop,push=false){
  if(!/^https?:$/.test(location.protocol)||!window.history)return;
  const path=pageURL(shop);
  if(location.pathname+location.search===path)return;
  const state=shop?{detail:push||!!history.state?.detail,returnView}:null;
  if(push)history.pushState(state,"",path);
  else history.replaceState(state,"",path);
}
function setMode(isList){
  list=isList;document.body.classList.toggle("list",list);
  $("#mapMode").setAttribute("aria-pressed",String(!list));$("#listMode").setAttribute("aria-pressed",String(list));
  if(!list)map?.resize();
}
function showCard(shop){
  selected=shop;
  focusShop=located(shop)?shop:null;
  if(focusShop&&list)setMode(false);
  render(focusShop?"focus":"keep");
  $("#detail").scrollTop=0;
  $("#detail").focus({preventScroll:true});
}
function openCard(shop){
  const push=!selected;
  if(push)returnView={list,top:$("#sheet").scrollTop,id:shop.id};
  setURL(shop,push);
  showCard(shop);
}
function returnFocus(shop){
  const pin=!list&&located(shop)&&$(".marker.active:not([hidden])");
  const target=pin||Array.from(document.querySelectorAll(".row")).find(el=>el.dataset.shop===shop.id);
  target?.focus({preventScroll:true});
}
function dismissCard(){
  const previous=selected,origin=returnView;
  selected=returnView=null;
  if(origin?.list){focusShop=null;setMode(true)}
  const filteredOut=previous&&!match(previous,$("#query").value);
  if(filteredOut)focusShop=null;
  render(filteredOut?"fit":"keep");
  if(origin?.list)$("#sheet").scrollTop=origin.top;
  if(filteredOut)$("#nearest").focus({preventScroll:true});
  else if(previous)returnFocus(origin?.list?all.find(r=>r.id===origin.id)||previous:previous);
}
function closeDetail(){
  if(!selected)return;
  if(window.history?.state?.detail){history.back();return}
  setURL(null);dismissCard();
}
function readLink(){
  const id=new URLSearchParams(location.search).get("shop");
  return id?all.find(r=>r.id===id)||null:null;
}
window.onpopstate=()=>{
  if(picking)leavePicker(true);
  const shop=readLink();
  if(!shop){dismissCard();return}
  returnView=history.state?.returnView||{list,top:$("#sheet").scrollTop,id:shop.id};
  if(!match(shop,$("#query").value))$("#query").value="";
  showCard(shop);
};
function resetView(){
  selected=focusShop=returnView=null;setURL(null);render("fit");$("#sheet").scrollTop=0;
}
function view(isList){
  if(isList&&selected&&returnView?.list){closeDetail();return}
  setMode(isList);
  resetView();
}
$("#mapMode").onclick=()=>view(false);$("#listMode").onclick=()=>view(true);
$("#query").oninput=resetView;
$("#query").onkeydown=e=>{if(e.key==="Enter")e.target.blur()};
document.addEventListener("keydown",e=>{
  if(picking){
    if(e.key==="Escape"){e.preventDefault();leavePicker(true)}
    const step=e.shiftKey?80:15;
    const delta={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowDown:[0,step],ArrowUp:[0,-step]}[e.key];
    if(delta){
      e.preventDefault();
      if(map)map.panBy(-delta[0],-delta[1]);
      else{
        const c=embeddedView.camera,scale=MapPlane.scale(c.z);
        embeddedView.move({x:c.x+delta[0]/scale,y:c.y+delta[1]/scale,z:c.z},100);
      }
    }
    return;
  }
  if(e.key!=="Escape"||$("#labelList").open)return;
  if(selected)closeDetail();else if(focusShop)resetView();
});
$("#plus").onclick=()=>map?map.zoomIn():embeddedView?.zoom(1);
$("#minus").onclick=()=>map?map.zoomOut():embeddedView?.zoom(-1);
function locationStatus(value=""){
  const el=$("#locStatus");
  el.textContent=value;el.hidden=!value;
}
function originMarker(){
  me?.setMap(null);me=null;
  if(map&&position)me=new AMap.Marker({
    map,position,content:text("div","",manualOrigin?"me chosen":"me"),anchor:"center",
    title:manualOrigin?"地图选点":"我的位置"
  });
  $("#locate").classList.toggle("found",!!position&&!manualOrigin);
  $("#pickLocation span").textContent=manualOrigin?"重新选点":"地图选点";
}
function applyOrigin(coords,manual,center,sort,message){
  locationStatus();
  position=coords;manualOrigin=manual;near=true;
  if(center){selected=focusShop=returnView=null;setURL(null)}
  originMarker();
  render(center?"locate":"keep");
  if(center&&map){
    const pane=$("#amap");
    map.resize();
    const camera=MapPlane.localView(position,shown().filter(located),pane.clientWidth,pane.clientHeight);
    map.setZoomAndCenter(camera.z,MapPlane.center(camera),true);
  }
  if(center||sort)$("#sheet").scrollTop=0;
  const closest=closestTo(position,all);
  const feedback=closest?closest.name+(manual?" 距选点最近，":" 离你最近，")+straightKm(meters(position,closest)):"暂无已核实坐标的馆子";
  toast(message?feedback+"。"+message:feedback);
}
function clearOrigin(){
  position=null;manualOrigin=near=false;
  originMarker();locationStatus();
}
function pickCenter(){
  if(!map)return MapPlane.center(embeddedView.camera);
  const p=map.getCenter();
  return [p.getLng(),p.getLat()];
}
function beginPicker(){
  if(picking||list||(!map&&!embeddedView?.camera))return;
  cancelLocation?.();
  clearTimeout(timer);$("#toast").hidden=true;
  clearTimeout(hoverTimer);
  picking=true;
  if(map)previousCamera={center:pickCenter(),zoom:map.getZoom()};
  else embeddedView.beginPick();
  document.body.classList.add("picking");
  $("#pointPanel").hidden=false;
  $("#clearPoint").hidden=!manualOrigin;
  if(map)map.resize();
  $("#usePoint").focus({preventScroll:true});
}
function leavePicker(restore){
  if(!picking)return;
  picking=false;
  document.body.classList.remove("picking");
  $("#pointPanel").hidden=true;
  if(map){
    map.resize();
    if(restore&&previousCamera)map.setZoomAndCenter(previousCamera.zoom,previousCamera.center,true);
    previousCamera=null;
  }else embeddedView.endPick(restore);
  $("#pickLocation").focus({preventScroll:true});
}
$("#pickLocation").onclick=beginPicker;
$("#cancelPoint").onclick=()=>leavePicker(true);
$("#usePoint").onclick=()=>{
  if(!picking)return;
  // The AMap centre is already GCJ-02. Do not apply GPS conversion twice.
  const [x,y]=pickCenter();
  if(!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(y)>85)return toast("请在地图范围内选点");
  const point=[((x+180)%360+360)%360-180,y];
  leavePicker(false);
  applyOrigin(point,true,true,true);
};
$("#clearPoint").onclick=()=>{
  if(!picking||!manualOrigin)return;
  leavePicker(true);
  clearOrigin();render(selected?"focus":"fit");
  toast("选点已清除");
};
let locating=false;
function locate(sort=false){
  if(locating||picking)return;
  if(!window.isSecureContext||!navigator.geolocation){
    locationStatus("定位不可用");return toast("请在支持定位的 HTTPS 浏览器中打开，或使用地图选点");
  }
  const button=$("#locate"),previous=selected;
  locating=true;button.disabled=true;button.setAttribute("aria-busy","true");
  locationStatus("定位中…");
  toast("正在获取位置，可随时切换到地图选点");
  let ended=false,deadline;
  // A pending browser call cannot be aborted. Ignore all its callbacks
  // after switching to manual mode, even if the picker is later cancelled.
  function stop(){
    ended=true;clearTimeout(deadline);cancelLocation=null;
    locating=false;button.disabled=false;button.setAttribute("aria-busy","false");
    locationStatus();
  }
  cancelLocation=stop;
  const finish=(coords,message,reason)=>{
    if(ended)return;
    stop();
    if(!coords){
      if(position&&!manualOrigin){clearOrigin();render()}
      locationStatus(reason||"定位失败");
      return toast(message+(manualOrigin?"，仍按选点计算":""));
    }
    applyOrigin(coords,false,!sort&&!list&&selected===previous,sort,message);
  };
  const unavailable="系统定位暂不可用，请在系统浏览器中打开或使用地图选点";
  // Bound the whole interaction even if the host never resolves a prompt.
  deadline=setTimeout(()=>finish(null,"浏览器未响应定位请求，请使用地图选点或在系统浏览器中打开","未响应"),35000);
  function request(precise){
    let settled=false;
    function failed(err){
      if(ended||settled)return;
      settled=true;
      if(err?.code===1)return finish(null,"未授权定位，可检查网站权限或使用地图选点","未授权");
      if(!precise&&(err?.code===2||err?.code===3)){
        locationStatus("重试中…");
        toast("暂未获取位置，正在重试…");
        return request(true);
      }
      if(err?.code===3)return finish(null,"定位超时，可使用地图选点或在系统浏览器中打开","定位超时");
      finish(null,unavailable,"定位不可用");
    }
    function found(result){
      if(ended||settled)return;
      const {longitude:lng,latitude:lat,accuracy}=result?.coords||{};
      if(!Number.isFinite(lng)||!Number.isFinite(lat)||Math.abs(lng)>180||Math.abs(lat)>85)return failed({code:2});
      settled=true;
      const note=accuracy>500?"定位精度较低，距离仅供参考":"";
      if(!map)return finish(gpsToMap([lng,lat]),note);
      // Coordinate conversion is independent of the device location request.
      clearTimeout(deadline);
      const fallback=()=>finish(gpsToMap([lng,lat]),note);
      deadline=setTimeout(fallback,5000);
      try{
        AMap.convertFrom([lng,lat],"gps",(status,result)=>{
          if(ended)return;
          const p=result?.locations?.[0];
          if(status!=="complete"||!p)return fallback();
          finish([p.getLng(),p.getLat()],note);
        });
      }catch{fallback()}
    }
    try{
      navigator.geolocation.getCurrentPosition(found,failed,{
        enableHighAccuracy:precise,timeout:precise?20000:8000,maximumAge:precise?0:15000
      });
    }catch{failed()}
  }
  request(false);
}
$("#locate").onclick=()=>locate();
$("#near").onclick=()=>{
  if(!position)return locate(true);
  near=!near;render();$("#sheet").scrollTop=0;
};
$("#share").onclick=async()=>{
  if(location.protocol==="file:")return toast("这是离线预览，请直接分享 HTML 文件");
  const url=location.origin+pageURL(selected);
  try{if(navigator.share){await navigator.share({title:document.title,url});return}}catch(e){if(e.name==="AbortError")return}
  try{await navigator.clipboard.writeText(url);toast("地图链接已复制")}catch{prompt("复制地图链接",url)}
};
function startMap(){
  const {key,serviceHost}=window.MAP_CONFIG||{};
  if(!key||!/^https:\/\/[\w.-]+\/_AMapService$/.test(serviceHost))return;
  window._AMapSecurityConfig={serviceHost};
  const script=document.createElement("script");
  script.src="https://webapi.amap.com/maps?v=2.0&key="+encodeURIComponent(key);
  let expired=false;
  function fallback(){
    if(expired||map)return;expired=true;$("#amap").hidden=true;
    toast("已切换到高德嵌入地图");
  }
  const timeout=setTimeout(fallback,14000);
  script.onerror=fallback;
  script.onload=()=>{
    if(expired)return;
    try{
      $("#amap").hidden=false;
      const real=new AMap.Map("amap",{center:[108.947,34.26],zoom:12,resizeEnable:true,viewMode:"2D"});
      real.on("complete",()=>{
        if(expired||map)return;
        if(picking){clearTimeout(timeout);fallback();return}
        clearTimeout(timeout);map=real;
        map.on("click",()=>{if(!picking)closeDetail()});
        originMarker();
        embeddedView?.destroy();embeddedView=null;
        $("#embedded").hidden=true;$("#locate").hidden=false;
        if(map.lngLatToContainer){
          const layer=text("div","","pins");
          layer.setAttribute("role","group");layer.setAttribute("aria-label","地图上的馆子");
          $("#scene").append(layer);
          sdkLabels=new MapLabels(layer);
          for(const event of ["mapmove","zoomchange","resize","moveend"])map.on(event,projectSDK);
        }
        $("#plus").disabled=$("#minus").disabled=false;
        render(focusShop?"focus":"fit");
      });
    }catch{fallback()}
  };
  document.head.append(script);
}
async function boot(){
  try{
    const embedded=$("#offline");
    const raw=embedded?JSON.parse(embedded.textContent):await (await fetch("restaurants.json",{cache:"no-store"})).json();
    if(!Array.isArray(raw)||raw.some(r=>typeof r.name!=="string"||!Array.isArray(r.dishes)||![3,4,5,null].includes(r.rating)))throw Error();
    all=raw;
    selected=readLink();
    if(selected)returnView=window.history?.state?.returnView||null;
    focusShop=selected&&located(selected)?selected:null;
  }catch{failed=true}
  loading=false;render(focusShop?"focus":"fit");startMap();
}
boot();
