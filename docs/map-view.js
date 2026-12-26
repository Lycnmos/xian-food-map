"use strict";
// GCJ-02 coordinates on AMap's Web Mercator plane, in fractions of one world.
const MapPlane = {
  scale: z => 256 * 2 ** z,
  project(lng, lat) {
    return {x:(lng+180)/360, y:(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2};
  },
  center({x,y}) {
    return [x*360-180, Math.atan(Math.sinh(Math.PI*(1-2*y)))*180/Math.PI];
  },
  at(shop, z) { return {...this.project(shop.longitude,shop.latitude),z}; },
  // Distances are ground metres. Leave space for the rim and its label.
  radiusM: 1000,
  radiusPixels(lat,z) {
    return this.radiusM*this.scale(z)/(2*Math.PI*6378137*Math.cos(lat*Math.PI/180));
  },
  nearby(shop,width,height) {
    const room=Math.max(1,Math.min(width-28,height-32)/2);
    const z=Math.floor(Math.log2(room/this.radiusPixels(shop.latitude,0)));
    return this.at(shop,Math.max(3,Math.min(20,z)));
  },
  // Give AMap a coarse viewport centre (~0.5 km grid). Keep the actual
  // position for the dot and straight-line distances in this page only.
  localView(position,points,width,height){
    // Fixed radius, not just the nearest shop. Round the provider centre
    // before applying a viewport-dependent vertical offset.
    const center=this.project(...position.map(v=>Math.round(v*200)/200));
    const actual=this.project(...position);
    const rad=3000*this.scale(0)/(2*Math.PI*6378137*Math.cos(position[1]*Math.PI/180));
    const room=Math.max(20,Math.min(width*.43,height*.37));
    const offset=Math.max(Math.abs(center.x-actual.x),Math.abs(center.y-actual.y))*256;
    const z=Math.max(3,Math.min(17,Math.floor(Math.log2(room/(rad+offset)))));
    return {...center,x:center.x+Math.min(44,width*.11)/this.scale(z),y:center.y-Math.min(110,height*.36)/this.scale(z),z};
  },
  fit(points, width, height) {
    if (!points.length) return {...this.project(108.947,34.26),z:12};
    if (points.length===1) return this.at(points[0],17);
    let west=1,east=0,north=1,south=0;
    for (const shop of points) {
      const {x,y}=this.at(shop,0);
      west=Math.min(west,x);east=Math.max(east,x);
      north=Math.min(north,y);south=Math.max(south,y);
    }
    const w=Math.max(width*.72,width-124),h=Math.max(height*.5,height-94);
    const k=Math.min(w/(east-west),h/(south-north));
    const z=Math.max(3,Math.min(17,Math.floor(Math.log2(k/256))));
    // The bottom toolbar takes more space than the top edge on short phones.
    // Only the overview is padded. The 1 km view still centres on the shop.
    const margin=(height-(south-north)*this.scale(z))/2;
    const shift=Math.max(0,Math.min(margin-29,77-margin));
    return {x:(west+east)/2,y:(north+south)/2+shift/this.scale(z),z};
  },
  offset(point, camera) {
    const s=this.scale(camera.z);
    return [(point.x-camera.x)*s,(point.y-camera.y)*s];
  },
  url(camera, satellite) {
    const [lng,lat]=this.center(camera);
    const u=new URL('https://www.amap.com/ssr/embed/view');
    u.search=new URLSearchParams({lng:lng.toFixed(8),lat:lat.toFixed(8),zoom:camera.z,
      maptype:satellite?'satellite':'roadmap',platform:'pc',src:'xianfoodmap'});
    return u.href;
  }
};

// AMap embeds have no camera event API. One camera drives both the official
// view and our buttons. Never read the iframe's DOM or copy its map data.
class FoodMapView {
  constructor(host) {
    this.host=host;
    this.base=host.querySelector('.base');
    this.pins=host.querySelector('.pins');
    this.pad=host.querySelector('.pan');
    this.labels=new MapLabels(this.pins);
    this.points=[];
    this.waiting=null;
    this.satellite=false;
    this.fit=true;
    this.framed=null;
    this.dot=text('div','','me');
    this.dot.setAttribute('role','img');
    this.dot.setAttribute('aria-label','我的位置');
    this.range=document.createElement('div');
    this.range.className='shop-range';
    this.range.append(text('span','1 公里'));
    this.gestures();
    this.viewWidth=host.clientWidth;
    this.resize=new ResizeObserver(()=>{
      if(!this.camera || !host.clientWidth || !host.clientHeight)return;
      // Slide the sheet / resize the viewport in place. The existing embedded
      // map keeps its centre and scale; reproject markers to the new geometry.
      // Only a real width change (e.g. rotation) can require a new fit.
      const width=host.clientWidth, widthChanged=width!==this.viewWidth;
      this.viewWidth=width;
      if(!widthChanged){this.paint();return}
      if(this.framed)this.move(this.around(this.framed),180);
      else if(this.userView)this.move(this.localView(),180);
      else if(this.fit)this.move(this.bounds(),180);
      else this.paint();
    });
    this.resize.observe(host);
  }
  bounds() { return MapPlane.fit(this.points,this.host.clientWidth,this.host.clientHeight); }
  around(shop) { return MapPlane.nearby(shop,this.host.clientWidth,this.host.clientHeight); }
  localView() { return MapPlane.localView(this.position,this.points,this.host.clientWidth,this.host.clientHeight); }
  // During point selection the pin stays in the centre while the map moves.
  beginPick() {
    this.beforePick={camera:this.camera,fit:this.fit,framed:this.framed,userView:this.userView};
    this.fit=this.userView=false;
    this.framed=null;
    this.move(this.camera);
  }
  endPick(restore) {
    const previous=this.beforePick;
    this.beforePick=null;
    if(!restore||!previous)return;
    Object.assign(this,previous);
    this.move(this.camera);
  }
  draw(points,focus,mode,withRange=false,position=null,manual=false) {
    this.dot.classList.toggle('chosen',manual);
    this.dot.setAttribute('aria-label',manual?'地图选点':'我的位置');
    this.position=position;
    this.here=position?MapPlane.project(...position):null;
    if(mode!=='keep'||!this.here)this.userView=false;
    this.points=points;
    this.labels.reset(points);
    this.shop=withRange?focus:null;
    this.pins.classList.toggle('nearby',!!this.shop);
    if(this.here)this.pins.append(this.dot);
    if(this.shop)this.pins.prepend(this.range);
    else this.framed=null;
    if(mode==='locate' && this.here){
      this.fit=false;this.framed=null;this.userView=true;
      this.move(this.localView());
    }else if(mode==='focus' && focus){
      this.fit=false;this.framed=focus;
      this.move(this.around(focus));
    }else if(mode==='fit'||!this.camera){
      this.fit=true;this.move(this.bounds());
    }else this.paint();
  }
  // On a large jump wait for the new basemap rather than placing markers on
  // unrelated streets. Nearby drags transform the live frame and pins together.
  paint(keepFrame=false) {
    const {clientWidth:w,clientHeight:h}=this.host;
    if(!w || !h)return;
    const c=this.camera;
    if(this.current){
      const [dx,dy]=MapPlane.offset(this.current.camera,c);
      const scale=2**(c.z-this.current.camera.z);
      const close=keepFrame || (Math.abs(dx)<w && Math.abs(dy)<h && scale>=.5 && scale<=2);
      this.current.node.style.visibility=close?'visible':'hidden';
      this.current.node.style.transform=close&&(Math.abs(dx)+Math.abs(dy)>.01||scale!==1)?'translate('+dx+'px,'+dy+'px) scale('+scale+')':'';
    }
    if(this.here){
      const [dx,dy]=MapPlane.offset(this.here,c);
      this.dot.hidden=Math.abs(dx)>w/2||Math.abs(dy)>h/2;
      this.dot.style.left=w/2+dx+'px';this.dot.style.top=h/2+dy+'px';
    }
    if(this.here&&!this.beforePick){
      const [dx,dy]=MapPlane.offset(this.here,c);
      positionNearby(w/2+dx,h/2+dy,w,h);
    }else $("#nearbyCard").hidden=true;
    if(this.shop){
      const [dx,dy]=MapPlane.offset(MapPlane.at(this.shop,0),c);
      const diameter=2*MapPlane.radiusPixels(this.shop.latitude,c.z);
      const css=this.range.style;
      css.width=css.height=diameter+'px';
      css.left=w/2+dx+'px';css.top=h/2+dy+'px';
      this.range.firstChild.hidden=diameter<96;
      this.range.classList.toggle('inset',diameter>=96 && h-diameter<74);
      const badge=this.range.firstChild;badge.classList.toggle('top-badge',w<=365||h<=230);
    }
    this.labels.position(({point})=>{
      const [dx,dy]=MapPlane.offset(point,c);
      return [w/2+dx,h/2+dy];
    });
    $('#plus').disabled=c.z>=20;$('#minus').disabled=c.z<=3;
  }
  frame(camera) {
    const src=MapPlane.url(camera,this.satellite);
    if(this.current?.src===src){
      if(this.waiting&&this.waiting!==this.current){this.waiting.node.remove();this.waiting=null}
      return this.current;
    }
    if(this.waiting?.src===src)return this.waiting;
    this.waiting?.node.remove();
    const node=document.createElement('iframe');
    const entry=this.waiting={src,node,camera,ready:false};
    node.title='高德地图 · 西安';
    node.referrerPolicy='strict-origin-when-cross-origin';
    node.tabIndex=-1;
    node.onload=()=>{
      entry.ready=true;
      if(this.wanted===entry&&this.waiting===entry)this.swap(entry);
    };
    node.src=src;
    this.base.append(node);
    return entry;
  }
  swap(entry) {
    clearTimeout(this.slow);
    if(this.current!==entry){
      this.current?.node.remove();
      this.waiting=null;
    }
    this.current=entry;
    entry.node.classList.add('visible');
    this.host.removeAttribute('aria-busy');
    this.host.classList.remove('base-slow');
    this.paint();
  }
  warm(shop){
    // At most one incoming frame, even when the pointer crosses many rows.
    if(!this.wanted || this.current!==this.wanted||this.satellite||!this.host.clientWidth)return;
    this.frame(this.around(shop));
  }
  move(camera,delay=0,keepFrame=false) {
    clearTimeout(this.pending);clearTimeout(this.slow);
    this.wanted=null;
    this.camera=camera;
    this.paint(keepFrame);
    const update=()=>{
      const next=this.wanted=this.frame(camera);
      if(next.ready)this.swap(next);
      else{
        this.host.setAttribute('aria-busy','true');
        this.slow=setTimeout(()=>{this.host.classList.add('base-slow');toast('底图载入较慢，可切换列表查看门店')},8000);
      }
    };
    if(delay)this.pending=setTimeout(update,delay);else update();
  }
  zoom(step, dx=0, dy=0) {
    const {x,y,z}=this.camera,n=Math.min(20,Math.max(3,z+step));
    if(n===z)return;
    this.fit=false;this.framed=null;this.userView=false;
    const d=1/MapPlane.scale(z)-1/MapPlane.scale(n);
    this.move({x:x+dx*d,y:y+dy*d,z:n},180);
  }
  gestures(){
    // The first finger can land on a marker and the second on the map.
    const pad=this.pad, surface=this.host.parentElement, pointers=new Map();
    this.listeners=new AbortController();
    const listen=(name,fn)=>surface.addEventListener(name,e=>{
      // A scroll inside the overflow list must not pan the underlying map.
      if(!e.target.closest?.("#labelList,#nearbyCard"))fn(e);
    },
      {capture:true,passive:false,signal:this.listeners.signal});
    let origin,initial,latest,rect,dragged=false,dirty=false,usingTouch=false;
    const sample=([a,b=a])=>({
      x:(a.clientX+b.clientX-rect.left-rect.right)/2,
      y:(a.clientY+b.clientY-rect.top-rect.bottom)/2,
      d:Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)
    });
    // Keep the geographic point under the moving midpoint of the fingers.
    const cameraAt=(p,z)=>{
      const start=MapPlane.scale(initial.z),end=MapPlane.scale(z);
      return {x:initial.x+origin.x/start-p.x/end,
        y:Math.max(0,Math.min(1,initial.y+origin.y/start-p.y/end)),z};
    };
    const contacts=points=>{
      if(!origin)dragged=false;
      if(latest && origin.d){
        // The embedded map loads integer zoom levels. Ignore small changes in grip.
        const delta=this.camera.z-initial.z;
        const step=Math.abs(delta)<.2?0:Math.sign(delta)*Math.max(1,Math.round(Math.abs(delta)));
        this.camera=cameraAt(latest,initial.z+step);
        this.paint(true);
      }
      latest=null;
      if(points.length){
        rect=pad.getBoundingClientRect();
        origin=sample(points);initial=this.camera;
        if(points.length>1)dragged=true;
      }else{
        origin=null;
        if(dirty){dirty=false;this.move(this.camera,180,true)}
      }
    };
    const track=points=>{
      if(!origin||!points.length)return;
      const p=sample(points);
      if(!latest && Math.hypot(p.x-origin.x,p.y-origin.y)<4 && Math.abs(p.d-origin.d)<4)return;
      const change=origin.d && p.d?Math.log2(p.d/origin.d):0;
      this.camera=cameraAt(p,Math.max(3,Math.min(20,initial.z+change)));
      if(!dirty){
        this.fit=false;this.framed=null;this.userView=false;
        clearTimeout(this.pending);clearTimeout(this.slow);this.wanted=null;
        if(this.waiting&&this.waiting!==this.current){this.waiting.node.remove();this.waiting=null}
      }
      latest=p;dragged=dirty=true;
      this.paint(true);
    };
    // Prefer the browser's complete list of touches. Only cancel map gestures.
    const touch=e=>{
      if(!this.camera)return;
      const points=Array.from(e.touches).filter(t=>surface.contains(t.target));
      usingTouch=points.length>0;
      if(e.type==='touchstart')pointers.clear();
      if(e.type==='touchmove')track(points);
      else contacts(points);
      if(dragged && e.cancelable)e.preventDefault();
    };
    for(const name of ['touchstart','touchmove','touchend','touchcancel'])listen(name,touch);
    for(const name of ['gesturestart','gesturechange'])listen(name,e=>{
      if(e.cancelable)e.preventDefault();
    });
    // Keep mouse, pen and pointer-only devices working without handling a touch twice.
    listen('pointerdown',e=>{
      if(!this.camera||e.button!==0||usingTouch)return;
      if(e.pointerType==='mouse'&&e.target!==pad&&!e.target.closest?.('.marker')){dragged=false;return}
      if(e.isTrusted && e.pointerType==='mouse')e.target.setPointerCapture(e.pointerId);
      else if(e.target===pad && e.isTrusted)pad.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId,e);contacts([...pointers.values()]);
    });
    listen('pointermove',e=>{
      if(!pointers.has(e.pointerId))return;
      pointers.set(e.pointerId,e);track([...pointers.values()]);
    });
    const release=e=>{
      if(pointers.delete(e.pointerId))contacts([...pointers.values()]);
    };
    for(const name of ['pointerup','pointercancel','lostpointercapture'])listen(name,release);
    listen('click',e=>{
      if(dragged && e.detail){e.preventDefault();e.stopPropagation()}
    });
    pad.onclick=()=>{if(!this.beforePick)closeDetail()};
    const zoomAt=(e,step)=>{
      const r=pad.getBoundingClientRect();
      this.zoom(step,e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2);
    };
    pad.ondblclick=e=>zoomAt(e,1);
    let last=0;
    listen('wheel',e=>{
      if(!this.camera||!e.deltaY)return;
      e.preventDefault();
      if(e.timeStamp-last>170){last=e.timeStamp;zoomAt(e,e.deltaY>0?-1:1)}
    });
    const layers=this.host.querySelector('.layers');
    layers.onclick=()=>{
      this.satellite=!this.satellite;
      layers.setAttribute('aria-label',this.satellite?'切换到标准地图':'切换到卫星地图');
      this.move(this.camera);
    };
  }
  destroy(){
    this.listeners.abort();
    clearTimeout(this.pending);clearTimeout(this.slow);
    this.labels.destroy();this.resize.disconnect();this.host.hidden=true;this.host.replaceChildren();
  }
}

// Forward GPS coordinate conversion for the embedded AMap view.
// Adapted from gcoord, src/crs/GCJ02.ts at 08dd5ab577009c02b134b7b8e5722872741f87f2
// https://github.com/hujiulong/gcoord
/*
MIT License

Copyright (c) 2018-present, Jiulong Hu

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
const gpsToMap = (() => {
  const { sin, cos, sqrt, abs, PI } = Math;

  const a = 6378245;
  const ee = 0.006693421622965823;

  // roughly check whether coordinates are in China.
  function isInChinaBbox(lon, lat) {
    return lon >= 72.004 && lon <= 137.8347 && lat >= 0.8293 && lat <= 55.8271;
  }

  function transformLat(x, y) {
    let ret =
      -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * sqrt(abs(x));
    ret += ((20 * sin(6 * x * PI) + 20 * sin(2 * x * PI)) * 2) / 3;
    ret += ((20 * sin(y * PI) + 40 * sin((y / 3) * PI)) * 2) / 3;
    ret += ((160 * sin((y / 12) * PI) + 320 * sin((y * PI) / 30)) * 2) / 3;
    return ret;
  }

  function transformLon(x, y) {
    let ret = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * sqrt(abs(x));
    ret += ((20 * sin(6 * x * PI) + 20 * sin(2 * x * PI)) * 2) / 3;
    ret += ((20 * sin(x * PI) + 40 * sin((x / 3) * PI)) * 2) / 3;
    ret += ((150 * sin((x / 12) * PI) + 300 * sin((x / 30) * PI)) * 2) / 3;
    return ret;
  }

  function delta(lon, lat) {
    let dLon = transformLon(lon - 105, lat - 35);
    let dLat = transformLat(lon - 105, lat - 35);

    const radLat = (lat / 180) * PI;
    let magic = sin(radLat);

    magic = 1 - ee * magic * magic;

    const sqrtMagic = sqrt(magic);
    dLon = (dLon * 180) / ((a / sqrtMagic) * cos(radLat) * PI);
    dLat = (dLat * 180) / (((a * (1 - ee)) / (magic * sqrtMagic)) * PI);

    return [dLon, dLat];
  }

  function WGS84ToGCJ02(coord) {
    const [lon, lat] = coord;

    if (!isInChinaBbox(lon, lat)) return [lon, lat];

    const d = delta(lon, lat);

    return [lon + d[0], lat + d[1]];
  }

  return WGS84ToGCJ02;
})();
