(function(root){
'use strict';
const G=9.80665, deg=Math.PI/180;
const A={2:.061,4:.122,8:.244,16:.488}, W={125:4.375,250:8.75,500:17.5,1000:35,2000:70};
const norm=v=>Math.hypot(...v), unit=v=>{const n=norm(v);return n>0?v.map(x=>x/n):[0,0,0]}, dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x];
const add=(a,b)=>a.map((x,i)=>x+b[i]), sub=(a,b)=>a.map((x,i)=>x-b[i]), scale=(a,k)=>a.map(x=>x*k);
function mul([w,x,y,z],[a,b,c,d]){return [w*a-x*b-y*c-z*d,w*b+x*a+y*d-z*c,w*c-x*d+y*a+z*b,w*d+x*c-y*b+z*a]}
const inv=([w,x,y,z])=>[w,-x,-y,-z];
const rotate=(q,v)=>mul(mul(q,[0,...v]),inv(q)).slice(1);
function up(v){const n=unit(v);return n[2]<-.999999?[0,1,0,0]:unit([1+n[2],...cross(n,[0,0,1])]);}
function parse(line){
  const f=line.trim().split(','), k=f[0];
  if(k==='ERR'&&f.length===3&&/^\d+$/.test(f[1]))return {k,id:Number(f[1]),code:f[2]};
  if(!f.slice(1).every(x=>/^-?\d+$/.test(x)))return null;
  const [t,a,g,...raw]=f.slice(1).map(Number);
  if(!(a in A)||!(g in W)||!Number.isInteger(t)||t<0||t>0xffffffff)return null;
  if(k==='OK'&&f.length===4)return {k,id:t,a,g};
  if(k!=='D'||raw.length!==6||raw.some(x=>x< -32768||x>32767))return null;
  return {k,t,a,g,raw,acc:raw.slice(0,3).map(x=>x*A[a]*G/1000),gyro:raw.slice(3).map(x=>x*W[g]*deg/1000)};
}
class Estimator{
  constructor(){this.zupt=true;this.reset();}
  reset(){this.q=null;this.bias=[0,0,0];this.v=[0,0,0];this.prev=null;this.ts=null;this.range='';this.c=[];this.still=0;this.base=G;}
  zero(){this.v=[0,0,0];this.prev=null;}
  step(s){
    const range=s.a+'/'+s.g, gap=this.ts===null?0:((s.t-this.ts)>>>0)/1000;
    const changed=!!this.range&&this.range!==range;
    this.ts=s.t;this.range=range;
    const clipped=s.raw.some(x=>Math.abs(x)>=32700);
    const mag=norm(s.acc), stable=Math.abs(mag-G)<.35&&norm(s.gyro)<.10;
    if(gap>.25||changed||clipped){this.zero();this.still=0;if(!this.q)this.c=[];return {phase:clipped?'clip':'gap',v:null};}
    if(!this.q){
      if(!stable)this.c=[];else this.c.push(s);
      if(this.c.length>=65){
        const mean=(k)=>scale(this.c.map(x=>x[k]).reduce(add,[0,0,0]),1/this.c.length);
        const av=mean('acc');this.q=up(av);this.base=norm(av);this.bias=mean('gyro');this.c=[];
      }else return {phase:'cal',v:null,count:this.c.length};
    }
    if(!gap)return {phase:'live',v:this.v.slice()};
    const w=sub(s.gyro,this.bias);
    const predicted=rotate(inv(this.q),[0,0,1]);
    const error=cross(unit(s.acc),predicted);
    const corrected=add(w,scale(error,Math.abs(mag-this.base)<.20&&norm(w)<.35?.8:0));
    const n=norm(corrected), angle=n*gap/2;
    if(n>1e-8)this.q=unit(mul(this.q,[Math.cos(angle),...scale(corrected,Math.sin(angle)/n)]));
    const linear=sub(rotate(this.q,s.acc),[0,0,this.base]);
    if(norm(linear)<.14&&norm(w)<.045&&Math.abs(mag-this.base)<.12)this.still+=gap;else this.still=0;
    if(this.zupt&&this.still>.35)this.zero();
    else if(this.prev)this.v=add(this.v,scale(add(linear,this.prev),gap/2));
    this.prev=linear;
    return {phase:this.still>.35&&this.zupt?'still':'live',v:this.v.slice()};
  }
}
root.IMU={G,parse,Estimator,rotate,up};
if(typeof module==='object')module.exports=root.IMU;
})(globalThis);
