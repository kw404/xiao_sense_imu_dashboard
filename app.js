'use strict';
const $=id=>document.getElementById(id), S=IMU, E=new S.Estimator();
const colors=['#55d9ff','#ffb365','#b5ef78'], axes=['X','Y','Z'];
const el=Object.fromEntries(['mode','connect','ble','demo','disconnect','apply','a','g','actual','status','window','pause','csv','cal','zero','zupt','clip','phase','av','vv','acc','vel'].map(x=>[x,$(x)]));
let mode='off', connection=null, ticker=null, next=1, pending=null, active=null, rx=0, attempt=0;
let samples=[], base=0, rawTime=null, previousRange='', paused=null, lastPhase='', saturatedUntil=0, dirty=true;
const maxKeep=16000;
function status(str,bad=false){el.status.textContent=str;el.status.dataset.kind=bad?'bad':'';}
function phase(s){if(s!==lastPhase){lastPhase=s;el.phase.textContent=s;}}
function reflect(){
  const ok=mode==='live'||mode==='demo';
  el.mode.dataset.mode=mode;
  el.mode.querySelector('span').textContent={off:'尚未連線',wait:'等待裝置',live:connection?.kind==='BLE'?'藍牙已連線':'USB 已連線',demo:'模擬資料'}[mode];
  el.connect.disabled=el.ble.disabled=mode!=='off';el.demo.disabled=mode!=='off';el.disconnect.disabled=mode==='off';
  el.apply.disabled=!ok||!!pending||!active;el.a.disabled=el.g.disabled=mode==='wait'||!!pending;
  el.cal.disabled=el.zero.disabled=!ok;el.pause.disabled=!samples.length;
  el.csv.disabled=!samples.length;el.actual.textContent=active?'±'+active.a+' g / ±'+active.g+' °/s':'—';
  el.pause.textContent=paused?'繼續圖表':'暫停圖表';
}
function resetData(){
  E.reset();samples=[];base=0;rawTime=null;paused=null;previousRange='';saturatedUntil=0;el.clip.hidden=true;dirty=true;
}
function showRange(a,g,sync=false){
  if(!active||active.a!==a||active.g!==g||sync){
    active={a,g};el.a.value=String(a);el.g.value=String(g);reflect();
  }
}
function packet(p){
  const span=rawTime===null?0:((p.t-rawTime)>>>0)/1000;rawTime=p.t;
  const range=p.a+'/'+p.g, rc=!!previousRange&&range!==previousRange;previousRange=range;
  base+=span>3?.5:span;
  if(mode==='live')rx=performance.now();
  if(!pending)showRange(p.a,p.g);
  const n=E.step(p);
  if(n.phase==='clip')saturatedUntil=performance.now()+800;
  el.clip.hidden=performance.now()>saturatedUntil;
  if(rc)phase('裝置已切換量程，速度重新從零估算。');
  else if(n.phase==='cal')phase('靜置校正中 · '+Math.floor((n.count||0)*100/65)+'%');
  else if(n.phase==='clip')phase('感測器接近飽和，速度已重置；可提高對應量程。');
  else if(n.phase==='gap')phase('取樣中斷，速度已重置。');
  else if(n.phase==='still')phase('偵測為靜止 · 速度自動歸零');
  else phase('速度為短時間估算值，會隨時間漂移。');
  samples.push({t:base,a:p.acc,v:n.v,ar:p.a,gr:p.g,clip:n.phase==='clip',b:rc||span>.25});
  if(samples.length>maxKeep)samples.splice(0,samples.length-maxKeep);
  if(samples.length===1)reflect();
  if(!paused)dirty=true;
}
function settle(){
  if(pending){clearTimeout(pending.timer);pending=null;reflect();}
}
function receive(line,obj){
  if(connection!==obj||obj.closed)return;
  const p=S.parse(line);if(!p)return;
  if(p.k==='D'){if(mode==='live')packet(p);return;}
  if(!pending||p.id!==pending.id)return;
  const op=pending.op,wanted=pending.wanted;settle();
  if(p.k==='ERR'){
    if(op==='GET')end(p.code==='IMU'?'開發板找不到內建 IMU。請確認板型為 Sense 或 Sense Plus，並重新插拔。':'韌體回覆錯誤：'+p.code,true);
    else status('量程未套用：'+p.code+'。請確認連線後重試。',true);
    return;
  }
  if(op==='GET'){mode='live';rx=performance.now();showRange(p.a,p.g,true);phase('請靜置直到校正完成。');status('已連線。可在上方切換實體 IMU 量程。');}
  else{
    showRange(p.a,p.g,true);
    const ok=p.a===wanted.a&&p.g===wanted.g;
    status(ok?'裝置已確認量程：'+el.actual.textContent:'回覆量程與要求不符，以上方目前量程為準。',!ok);
  }
  reflect();
}
async function send(op){
  const obj=connection;
  if(!obj||obj.closed||pending)return;
  const id=next; next=(next%65535)+1;
  const a=Number(el.a.value),g=Number(el.g.value);
  const timer=setTimeout(()=>{
    if(pending?.id!==id)return;
    settle();
    if(op==='GET')end('沒有收到韌體回覆。確認開發板已上傳附帶新版韌體；若使用 USB，請關閉 Arduino 序列監控視窗。',true);
    else status('量程確認逾時。收到下一筆資料時會顯示裝置實際量程。',true);
  },op==='GET'?3500:2000);
  pending={id,timer,op,wanted:{a,g}};reflect();
  const cmd=op+','+id+(op==='SET'?','+a+','+g:'');
  const enc=new TextEncoder();
  let writer;
  try{
    if(obj.kind==='BLE')await obj.command.writeValueWithResponse(enc.encode(cmd));
    else {writer=obj.port.writable.getWriter();await writer.write(enc.encode(cmd+'\n'));}
  }
  catch(e){if(connection===obj){settle();end((obj.kind==='BLE'?'藍牙':'序列埠')+'寫入失敗，請重新連線。',true);}}
  finally{if(writer)writer.releaseLock();}
}
async function read(obj){
  const decoder=new TextDecoder();let tail='', message='序列埠已中斷。';
  try{
    obj.reader=obj.port.readable.getReader();
    while(!obj.closed){
      const {value,done}=await obj.reader.read();if(done)break;
      tail+=decoder.decode(value,{stream:true});
      const lines=tail.split('\n');tail=lines.pop();if(tail.length>2048)tail='';
      for(const l of lines)receive(l,obj);
    }
  }catch(e){message='序列埠讀取中斷，請重新連線。';}
  finally{obj.reader?.releaseLock();obj.reader=null;if(!obj.closed&&connection===obj)end(message,true);}
}
async function end(message='已中斷。可重新連線或切換到模擬。',bad=false){
  attempt++;clearInterval(ticker);ticker=null;const old=connection;connection=null;
  if(old)old.closed=true;settle();mode='off';active=null;reflect();status(message,bad);
  if(old?.kind==='BLE'){
    old.device.removeEventListener('gattserverdisconnected',old.lost);
    old.data?.removeEventListener('characteristicvaluechanged',old.onData);
    old.ack?.removeEventListener('characteristicvaluechanged',old.onAck);
    old.device.gatt.disconnect();
  }else if(old){try{await old.reader?.cancel();}catch(e){}try{await old.done;}catch(e){}try{await old.port.close();}catch(e){}}
}
el.connect.onclick=async()=>{
  if(!navigator.serial){status('這個瀏覽器不支援 Web Serial。用桌面 Chrome 或 Edge 在獨立分頁開啟。',true);return;}
  const token=++attempt;mode='wait';reflect();status('正在選擇序列埠…');
  try{
    const port=await navigator.serial.requestPort();
    if(token!==attempt)return;
    await port.open({baudRate:115200,bufferSize:16384});
    try{await port.setSignals({dataTerminalReady:true});}catch(e){if(token===attempt)status('無法設定 USB 控制訊號，嘗試讀取資料…');}
    if(token!==attempt){await port.close();return;}
    resetData();
    const obj={kind:'USB',port,reader:null,closed:false};connection=obj;obj.done=read(obj);
    status('等待 XIAO 韌體回覆…');send('GET');
  }catch(e){if(token===attempt&&mode==='wait')end(e.name==='NotFoundError'?'未選擇序列埠。':'開啟序列埠失敗。請關閉占用連接埠的程式後再試。',e.name!=='NotFoundError');}
};
el.ble.onclick=async()=>{
  if(!navigator.bluetooth){status('此環境不支援 Web Bluetooth。請用 Mac 或 Windows 的桌面 Chrome，直接開啟 HTTPS 網址。',true);return;}
  const token=++attempt;mode='wait';reflect();status('正在搜尋 XIAO IMU…');
  try{
    const ids=IMUBLE.ids;
    const device=await navigator.bluetooth.requestDevice({filters:[{services:[ids.service]}]});
    if(token!==attempt)return;
    const obj={kind:'BLE',device,closed:false};
    const current=()=>token===attempt&&connection===obj;
    obj.lost=()=>{if(current())end('藍牙裝置已中斷，請重新連線。',true);};
    device.addEventListener('gattserverdisconnected',obj.lost);
    connection=obj;
    const server=await device.gatt.connect();
    if(!current()){
      if(connection?.device!==device)device.gatt.disconnect();
      return;
    }
    const svc=await server.getPrimaryService(ids.service);
    if(!current())return;
    obj.ack=await svc.getCharacteristic(ids.ack);
    if(!current())return;
    obj.data=await svc.getCharacteristic(ids.data);
    if(!current())return;
    obj.command=await svc.getCharacteristic(ids.command);
    if(!current())return;
    const decoder=new TextDecoder();
    obj.onData=e=>{const line=IMUBLE.dataLine(e.target.value);if(line)receive(line,obj);};
    obj.onAck=e=>receive(decoder.decode(e.target.value),obj);
    obj.ack.addEventListener('characteristicvaluechanged',obj.onAck);
    obj.data.addEventListener('characteristicvaluechanged',obj.onData);
    await obj.ack.startNotifications();
    if(!current())return;
    await obj.data.startNotifications();
    if(!current())return;
    resetData();status('等待 XIAO 韌體回覆…');send('GET');
  }catch(e){
    if(token===attempt&&mode==='wait'){
      const cancelled=e.name==='NotFoundError';
      end(cancelled?'未選擇藍牙裝置。請確認板子有供電並已燒錄新版韌體。':'無法連上 XIAO。確認藍牙已開啟且裝置未被其他頁面連線。',!cancelled);
    }
  }
};
el.disconnect.onclick=()=>end();
navigator.serial?.addEventListener('disconnect',e=>{if(e.target===connection?.port)end('USB 裝置已拔除。',true);});
el.demo.onclick=()=>{
  resetData();mode='demo';showRange(4,500,true);reflect();status('正在使用模擬資料，量程切換不會寫入硬體。');
  let t=0;
  ticker=setInterval(()=>{
    const tt=t/1000, moving=Math.max(0,tt-1.6);
    const v=moving?[2.6*Math.sin(2.7*moving),1.5*Math.sin(4.3*moving),S.G+1.6*Math.sin(3.3*moving)]:[0,0,S.G];
    const factor=({2:.061,4:.122,8:.244,16:.488}[active.a])*S.G/1000;
    const raw=v.map(x=>Math.max(-32768,Math.min(32767,Math.round(x/factor))));
    packet(S.parse(['D',t,active.a,active.g,...raw,0,0,0].join(',')));t+=19;
  },19);
};
el.apply.onclick=()=>{
  if(mode==='demo'){showRange(Number(el.a.value),Number(el.g.value),true);status('模擬量程已切換：'+el.actual.textContent);}
  else if(mode==='live'){status('等待裝置確認量程…');send('SET');}
};
el.cal.onclick=()=>{E.reset();phase('正在重新校正，請先靜置。');};
el.zero.onclick=()=>{E.zero();phase('速度已手動歸零。');};
el.zupt.onchange=()=>{E.zupt=el.zupt.checked;};
el.pause.onclick=()=>{paused=paused?null:samples.slice();reflect();dirty=true;};
el.window.onchange=()=>{dirty=true;};document.querySelectorAll('.axis').forEach(a=>a.onchange=()=>{dirty=true;});
setInterval(()=>{if(mode==='live'&&performance.now()-rx>2500&&!pending){phase('暫未收到新資料。請檢查連線和開發板供電。');}},500);
el.csv.onclick=()=>{
  const csv=['elapsed_s,board_ax_m_s2,board_ay_m_s2,board_az_m_s2,aligned_vx_m_s,aligned_vy_m_s,aligned_vz_m_s,acc_range_g,gyro_range_dps,near_clip,segment_break'];
  for(const s of samples)csv.push([s.t.toFixed(3),...s.a.map(x=>x.toFixed(5)),...(s.v?s.v.map(x=>x.toFixed(5)):['','','']),s.ar,s.gr,Number(s.clip),Number(s.b)].join(','));
  const url=URL.createObjectURL(new Blob([csv.join('\n')],{type:'text/csv'})), a=document.createElement('a');a.href=url;a.download='xiao-imu-'+new Date().toISOString().slice(0,19).replaceAll(':','-')+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
for(const key of ['av','vv']){
  axes.forEach((a,i)=>{const e=document.createElement('span'), b=document.createElement('b');b.style.color=colors[i];b.textContent=a;e.append(b,document.createTextNode('—'));el[key].append(e);});
}
function values(where,v){for(let i=0;i<3;i++)where.children[i].lastChild.nodeValue=v?v[i].toFixed(2):'—';}
function draw(canvas,list,key,seconds){
  const dpr=Math.min(devicePixelRatio||1,2), w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h)return;
  if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);}
  const c=canvas.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);
  const sel=[...document.querySelectorAll('.axis')].map(a=>a.checked);
  const right=w-13,left=48,top=13,bottom=h-26;
  const end=list.at(-1)?.t??0, start=end-seconds, shown=list.filter(p=>p.t>=start);
  let max=key==='a'?12:.5;
  for(const p of shown)if(p[key])p[key].forEach((v,i)=>{if(sel[i])max=Math.max(max,Math.abs(v)*1.08);});
  const step=10**Math.floor(Math.log10(max/2)), lim=Math.ceil(max/(2*step))*2*step;
  const xx=t=>left+(t-start)/seconds*(right-left), yy=v=>top+(lim-v)/(lim*2)*(bottom-top);
  c.font='11px monospace';c.lineWidth=1;
  const grid=(x,y,x2,y2,em)=>{c.beginPath();c.strokeStyle=em?'#43566c':'#253447';c.moveTo(x,y);c.lineTo(x2,y2);c.stroke();};
  c.fillStyle='#b2bfd0';c.textAlign='right';
  for(let i=0;i<=4;i++){const n=(2-i)*lim/2,y=yy(n);grid(left,y,right,y,i===2);c.fillText(n.toFixed(lim<2?2:0),left-7,y+4);}
  c.textAlign='center';
  for(let i=0;i<=4;i++){const x=left+(right-left)*i/4;grid(x,top,x,bottom,false);c.fillText(((-1+i/4)*seconds).toFixed(seconds===5?1:Number.isInteger(seconds/4)?0:1)+'s',x,bottom+17);}
  c.save();c.beginPath();c.rect(left,top,right-left,bottom-top);c.clip();
  for(let ax=0;ax<3;ax++)if(sel[ax]){
    c.beginPath();c.strokeStyle=colors[ax];c.lineWidth=1.65;let prev=false;
    for(const p of shown){if(!p[key]){prev=false;continue;}const x=xx(p.t),y=yy(p[key][ax]);if(prev&&!p.b)c.lineTo(x,y);else c.moveTo(x,y);prev=true;}
    c.stroke();
  }
  c.restore();
  if(!shown.some(p=>p[key])){
    c.fillStyle='#b2bfd0';c.textAlign='center';c.fillText(list.length?'等待速度校正':'等待 IMU 資料',(left+right)/2,(top+bottom)/2-12);
  }
}
let rendered=0;
function frame(t){
  if(dirty&&t-rendered>=100){const data=paused||samples, last=data.at(-1);values(el.av,last?.a);values(el.vv,last?.v);
    const w=Number(el.window.value);draw(el.acc,data,'a',w);draw(el.vel,data,'v',w);dirty=false;rendered=t;}
  requestAnimationFrame(frame);
}
new ResizeObserver(()=>{dirty=true;}).observe(el.acc);new ResizeObserver(()=>{dirty=true;}).observe(el.vel);
reflect();requestAnimationFrame(frame);
