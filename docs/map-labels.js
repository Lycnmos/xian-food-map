"use strict";

// All rectangles use CSS pixels relative to the map. Never move a shop's
// geographic anchor. Only the title and its leader can change position.
function placeLabels(items,width,height,obstacles,gap) {
  const order=items.slice().sort((a,b)=>b.active-a.active||b.w-a.w||a.id.localeCompare(b.id));
  // A wide name can fill the only good slot of a neighbour. On crowded
  // maps, try the obstructed names earlier and keep the shortest solution.
  let bestCost=Infinity,bestBoxes;
  const tries=order.length<6||order.length>40?1:5;
  for(let pass=0;pass<tries;pass++){
    const cost=packLabels(order,width,height,obstacles,gap);
    if(cost<bestCost){
      bestBoxes=items.map(item=>item.box);
      bestCost=cost;
    }
    order.sort((a,b)=>b.active-a.active||(pass===0?a.y-b.y:pass===1?b.x-a.x:b.penalty-a.penalty));
  }
  items.forEach((item,i)=>item.box=bestBoxes[i]);
  return items.filter(item=>!item.box);
}
function packLabels(order,width,height,obstacles,gap) {
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const blocked=obstacles.filter(b=>b.right>0&&b.left<width&&b.bottom>0&&b.top<height)
    .sort((a,b)=>a.left-b.left);
  const above=new Set([height-gap]),below=new Set([gap]);
  function addEdges(b){below.add(b.bottom+gap);above.add(b.top-gap)}
  blocked.forEach(addEdges);
  const leaders=[],noRoom=new Map();
  let total=0;
  // Segment against a rectangle, for preferring unobstructed leader lines.
  function cuts(x,y,dx,dy,box){
    const a=(box.left-x)/(dx||.00001),b=(box.right-x)/(dx||.00001);
    const c=(box.top-y)/(dy||.00001),d=(box.bottom-y)/(dy||.00001);
    return Math.max(0,Math.min(a,b),Math.min(c,d))<Math.min(1,Math.max(a,b),Math.max(c,d));
  }
  for(const item of order){
    const {x,y,w,h,active}=item;
    const right=width-gap-w;
    let best=null,cost=Infinity;
    function consider(left,top){
      const dx=clamp(x,left+5,left+w-5)-x,dy=clamp(y,top+4,top+h-4)-y;
      let score=Math.hypot(dx,dy)+(active ? .9 : .32)*Math.abs(left+w/2-x)+(top>=y?2:0);
      if(score>=cost)return;
      const box={left,top,right:left+w,bottom:top+h,dx,dy};
      for(const prev of leaders){
        const {dx:ux,dy:uy}=prev.box;
        if(cuts(x,y,dx,dy,prev.box)||cuts(prev.x,prev.y,ux,uy,box))score+=34;
        const det=dx*uy-dy*ux;
        if(det){
          const ex=prev.x-x,ey=prev.y-y;
          const a=(ex*uy-ey*ux)/det,b=(ex*dy-ey*dx)/det;
          if(a>0&&a<1&&b>0&&b<1)score+=12;
        }
        if(score>=cost)return;
      }
      best=box;cost=score;
    }
    function span(lo,hi,top){
      if(lo>hi)return;
      const middle=clamp(x-w/2,lo,hi);
      consider(middle,top);
      if(lo<middle)consider(clamp(x-w-7,lo,hi),top);
      if(hi>middle)consider(clamp(x+7,lo,hi),top);
    }
    // Sweep the rows aligned with this point and the edges already placed.
    // Only free intervals are candidates. A collision is never an option.
    function sweep(top){
      if(top<gap||top+h>height-gap+.001||top>y+cost||top+h<y-cost)return;
      let left=gap;
      for(const b of blocked){
        if(top>=b.bottom+gap||top+h<=b.top-gap+.001)continue;
        if(left+w+gap<=b.left)span(left,Math.min(right,b.left-gap-w),top);
        left=Math.max(left,b.right+gap);
        if(left>right)return;
      }
      span(left,right,top);
    }
    // Free space only shrinks. A name at least as wide as a failed
    // label of the same height cannot fit either.
    if(w<(noRoom.get(h)??Infinity)){
      sweep(y-h/2);
      for(const edge of above)sweep(edge-h);
      for(const edge of below)sweep(edge);
      if(!best)noRoom.set(h,w);
    }
    item.box=best;
    item.penalty=best?cost:10000;
    total+=item.penalty**2;
    if(!best)continue;
    leaders.push(item);addEdges(best);
    const i=blocked.findIndex(b=>b.left>best.left);
    blocked.splice(i<0?blocked.length:i,0,best);
  }
  return total;
}

// Both the embedded view and JS API feed projected pixels to this overlay.
class MapLabels {
  constructor(layer) {
    this.layer=layer;
    this.more=$("#moreLabels");
    this.popup=$("#labelList");
    this.more.onclick=()=>{
      const rows=this.missed.map(({shop})=>{
        const row=text("button",shop.name);
        row.append(icon("right"));
        row.onclick=()=>{this.popup.close();openCard(shop)};
        return row;
      });
      this.popup.querySelector("div").replaceChildren(...rows);
      this.popup.showModal();
      this.popup.scrollTop=0;
    };
    this.popup.querySelector("button").onclick=()=>this.popup.close();
    this.popup.onclick=e=>{if(e.target===this.popup)this.popup.close()};
    this.watch=new ResizeObserver(()=>this.paint());
  }
  reset(shops){
    this.watch.disconnect();
    this.watch.observe($("#originTools"));
    this.watch.observe($("#toast"));
    this.watch.observe($("#nearbyCard"));
    this.watch.observe(this.layer);
    const counts=new Map();
    const names=shops.map(shop=>{
      const name=shortName(shop.name);
      counts.set(name,(counts.get(name)||0)+1);
      return name;
    });
    this.items=shops.map((shop,index)=>{
      const name=names[index],node=marker(shop,counts.get(name)>1?shop.name:name);
      const label=node.querySelector("b");
      this.watch.observe(label);
      return {shop,node,label,id:shop.id,active:node.classList.contains("active"),
        pin:node.querySelector("i"),point:MapPlane.at(shop,0)};
    });
    this.layer.replaceChildren(...this.items.map(item=>item.node));
    this.more.hidden=true;
  }
  destroy(){
    this.watch.disconnect();
    this.more.hidden=true;
    this.more.onclick=null;
  }
  position(project) {
    const {clientWidth:w,clientHeight:h}=this.layer;
    if(!w||!h)return;
    this.layer.classList.toggle("compact",h<365);
    this.layer.classList.toggle("tight",w<360||h<340);
    for(const item of this.items){
      const {node}=item;
      const [x,y]=project(item);
      item.x=x;item.y=y;
      node.hidden=x<0||x>w||y<0||y>h-18;
      if(node.hidden)continue;
      node.style.left=x+"px";node.style.top=y+"px";
      if(item.active)node.classList.toggle("below",y<97);
    }
    this.paint();
  }
  paint(){
    const layer=this.layer;
    const {width:w,height:h,left,top}=layer.getBoundingClientRect();
    if(!w||!h||!this.items)return;
    const visible=this.items.filter(item=>!item.node.hidden);
    // Read sizes together before writing styles. offsetWidth/Height omit the
    // focus animation, reserving the final size even on the first frame.
    const rect=el=>{
      const b=el.getBoundingClientRect();
      return {left:b.left-left,top:b.top-top,right:b.right-left,bottom:b.bottom-top};
    };
    const gap=w<360||h<340?2.5:w<460?3:w<540?4:6;
    // AMap branding and attribution along the lower edge.
    const obstacles=[{left:0,top:h-22,right:w,bottom:h},{left:0,top:h-35,right:156,bottom:h}];
    if(layer.closest("#embedded"))obstacles.push({left:0,top:0,right:144,bottom:50});
    for(const el of document.querySelectorAll("#scene .controls,#originTools,.layers,.me,.shop-range span,#toast,#nearbyCard")){
      if(el.offsetWidth)obstacles.push(rect(el));
    }
    const pins=new Set();
    for(const item of visible){
      item.w=item.label.offsetWidth;item.h=item.label.offsetHeight;
      const b=rect(item.pin),key=[b.left,b.top,b.right,b.bottom].join(",");
      if(!pins.has(key)){pins.add(key);obstacles.push(b)}
    }
    const maxNames=w<460?Math.max(4,Math.min(14,Math.floor(w*h/7500))):visible.length;
    const ranked=visible.slice().sort((a,b)=>b.active-a.active||
      (position?meters(position,a.shop)-meters(position,b.shop):Math.hypot(a.x-w/2,a.y-h/2)-Math.hypot(b.x-w/2,b.y-h/2)));
    const primary=ranked.slice(0,maxNames),extra=ranked.slice(maxNames);
    extra.forEach(item=>item.box=null);
    this.missed=[...placeLabels(primary,w,h,obstacles,gap),...extra];
    // The list also works at identical coordinates, where zooming cannot
    // separate shops. Reserve its button only when necessary.
    if(this.missed.length){
      if(!$("#nearbyCard").hidden&&w<460)obstacles.push({left:0,top:h-95,right:100,bottom:h-44});
      else obstacles.push({left:w-100,top:0,right:w,bottom:50});
      this.missed=[...placeLabels(primary,w,h,obstacles,gap),...extra];
    }
    this.more.hidden=!this.missed.length;
    if(this.missed.length){
      const caption="另 "+this.missed.length+" 家";
      if(this.more.textContent!==caption)this.more.textContent=caption;
    }
    for(const {node,label,box,x,y} of visible){
      node.classList.toggle("folded",!box);
      if(!box)continue;
      label.style.left=(box.left-x)+"px";
      label.style.top=(box.top-y)+"px";
      node.style.setProperty("--line",Math.hypot(box.dx,box.dy)+"px");
      node.style.setProperty("--angle",Math.atan2(box.dy,box.dx)+"rad");
    }
  }
}
