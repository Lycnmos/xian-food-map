// 手绘交互示意。所有位置均为画布像素，无地理投影，不能用来定位或导航。
function makeSketch(host) {
  const canvas=host.querySelector("canvas"), c=canvas.getContext("2d");
  const pins=host.querySelector("#samples"), fingers=new Map();
  let x=0,y=0,z=1,w,h,frame,scale=1;
  function line(d,color,width) {
    c.strokeStyle=color;c.lineWidth=width;c.stroke(new Path2D(d));
  }
  function rect(x,y,w,h,r,color) {
    c.fillStyle=color;c.beginPath();c.roundRect(x,y,w,h,r);c.fill();
  }
  function label(t,x,y,size=12,color="#77827f",bold=500) {
    c.textAlign="center";c.fillStyle=color;c.font=bold+" "+size+"px sans-serif";
    c.strokeStyle="#ffffffdc";c.lineWidth=3;c.strokeText(t,x,y);c.fillText(t,x,y);
  }
  function tower(x,y,n) {
    c.save();c.translate(x,y);
    rect(-14,-4,28,5,1,"#9b8170");rect(-3,-3,6,4,2,"#f8ebd2");
    for(let j=0;j<n;j++) {
      const a=12-j*2,b=-4-7*j;
      rect(-a,b-6,2*a,6,0,"#ba7450");
      for(let k=-1;k<=1;k++)rect(k*a*.54-1,b-5,2,4,0,"#ffe6ac");
      c.fillStyle="#557873";c.beginPath();c.moveTo(-a-4,b-7);c.lineTo(-a+1,b-7);c.lineTo(0,b-12);c.lineTo(a-1,b-7);c.lineTo(a+4,b-7);c.lineTo(a,b-5);c.lineTo(-a,b-5);c.fill();
    }
    c.restore();
  }
  function paint(){
    frame=null;
    const ratio= Math.min(devicePixelRatio||1,2);
    c.setTransform(ratio,0,0,ratio,0,0);c.fillStyle="#eef0ec";c.fillRect(0,0,w,h);
    const s=z*scale, cx=w/2+x, cy=h*.53+y;
    c.translate(cx,cy);c.scale(s,s);c.lineCap="round";c.lineJoin="round";
    let seed=456;const random=()=>((seed=seed*16807%2147483647)/2147483647);
    const green="#c6e6ca",water="#aad9ed";
    c.save();c.rotate(-.047);
    for(let u=-1320;u<1320;u+=87)for(let v=-1040;v<1040;v+=71){
      const a=22+random()*34,b=18+random()*30;
      for(const [i,j,k,l] of [[u,v,a,b],[u+a+3,v,79-a,b],[u,v+b+3,a,63-b],[u+a+3,v+b+3,79-a,63-b]]){
        const n=random();rect(i,j,k,l,3,n<.07?"#d2e9d3":n<.15?"#f4eee3":n<.6?"#e7ebea":"#eceeeb");
      }
      line("M"+(u-2)+" "+v+"v71M"+u+" "+(v-2)+"h87","#fff",3);
    }c.restore();
    const roads=["M-900 -133H-180Q-167 -133 -157 -148L-118 -182H120Q156 -182 178 -158L270 -93L851 -120","M-356 620L-238 235Q-215 190 -216 130V-142Q-218 -224 -120 -230L223 -232Q263 -230 273 -169L296 100Q306 170 219 184L-94 196Q-224 203 -216 130","M-980 92L-214 92L-170 78H130L210 87L970 59","M-63 980V-400","M81 -970V-115L74 83L82 900","M-850 -33H-150L-54 -40H161L970 -75","M-820 151L-225 146H105L660 105","M-168 -880V400","M154 800L150 -880","M-930 440L-260 197L-170 112","M125 65L240 165L866 305"];
    for(const [a,b,d,e] of [[-125,-70,49,28],[77,-190,67,54],[-128,127,47,57],[110,182,90,101],[164,-75,47,38],[-218,-178,51,47],[39,35,25,18],[258,-77,80,240],[-327,-45,44,55]])rect(a,b,d,e,10,green);
    line("M128 -181q-39 1 -23 32t14 -20M-116 -59l21 1M122 192q38 25 12 46t46 -9M-115 145l12 17",water,10);
    line("M-475 -700Q-312 -240 -412 -135T-379 223T-398 700",water,24);
    for(const d of roads){line(d,"#d9dfdc",7);line(d,"#fff",5.8)}
    const moat="M-112 -99H108Q131 -99 131 -78V68Q131 83 109 83H-122Q-141 83 -141 62V-81Q-141 -99 -112 -99Z";
    line(moat,"#afd9b6",16);line(moat,water,7);
    const wall="M-130 -88H120V72H-130Z";
    line(wall,"#a4aca4",4);line(wall,"#c8cabe",2);
    const axes=["M-980 0H158L420 -17L1100 14","M0 -900V700"];
    for(let d of axes){line(d,"#edcf96",10);line(d,"#ffe6af",7)}
    for(let [a,b] of [[-130,0],[120,0],[0,-88],[0,72]])rect(a-6,b-4,12,8,1,"#a1947d");
    tower(0,4,3);label("钟楼",0,21,13,"#805f46",600);
    label("永宁门",0,101);label("西安城墙",-74,69,11,"#747c72");
    label("莲湖区",-93,-116,15,"#86928d",600);label("新城区",78,-108,15,"#86928d",600);
    label("碑林区",-61,131,15,"#86928d",600);
    label("西大街",-76,5,10,"#977e55");label("东大街",62,5,10,"#977e55");
    label("西安站",55,-156);label("大明宫遗址公园",104,-200,12,"#518e69");
    tower(-99,184,4);label("小雁塔",-99,202,12);
    tower(93,225,5);label("大雁塔",93,243);
    label("兴庆宫公园",241,39,13,"#528c68");label("丰庆公园",-302,21,13,"#528c68");
    label("雁塔区",-23,288,16);label("未央区",0,-310,16);
    [...pins.children].forEach((el,i)=>{
      el.style.left=(cx+(i%2?83:-73)*s)+"px";
      el.style.top=(cy+((i%2?59:-16)+Math.floor(i/2)*110)*s)+"px";
    });
  }
  function refresh(){if(!frame)frame=requestAnimationFrame(paint)}
  function zoom(f,a=w/2,b=h*.53){
    const next=Math.max(.75,Math.min(z*f,3.6));
    x+=(a-w/2-x)*(1-next/z);y+=(b-h*.53-y)*(1-next/z);z=next;refresh();
  }
  const dist=()=>{const [a,b]=fingers.values();return b?Math.hypot(a[0]-b[0],a[1]-b[1]):0};
  host.onpointerdown=e=>{if(e.target.closest("button"))return;host.setPointerCapture(e.pointerId);fingers.set(e.pointerId,[e.clientX,e.clientY])};
  host.onpointermove=e=>{
    const p=fingers.get(e.pointerId);if(!p)return;
    const before=dist();fingers.set(e.pointerId,[e.clientX,e.clientY]);
    if(before)zoom(dist()/before);
    else{x+=e.clientX-p[0];y+=e.clientY-p[1]}
    x=Math.min(w*.65*z,Math.max(-w*.65*z,x));y=Math.min(h*.65*z,Math.max(-h*.65*z,y));refresh();
  };
  host.onpointerup=host.onpointercancel=host.onlostpointercapture=e=>fingers.delete(e.pointerId);
  host.addEventListener("wheel",e=>{e.preventDefault();zoom(Math.exp(-e.deltaY*.002),e.offsetX,e.offsetY)},{passive:false});
  new ResizeObserver(()=>{
    if(!host.clientWidth)return;w=host.clientWidth;h=host.clientHeight;
    scale=Math.max(.7,Math.min(1.6,w/365,h/356));
    const dpr=Math.min(devicePixelRatio||1,2);canvas.width=w*dpr;canvas.height=h*dpr;refresh();
  }).observe(host);
  return {zoom,refresh,reset(){z=1;x=y=0;refresh()}};
}
