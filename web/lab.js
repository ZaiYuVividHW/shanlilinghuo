'use strict';
(()=>{
 const names={orbit:'山脊环视',zoom:'连续拉近',close:'极近景',all:'全程'};
 let result=null;
 function exportFile(png,data){
  if(window.YanGPS?.saveReport){YanGPS.saveReport(png,png?data.split(',')[1]:data);return}
  const a=document.createElement('a');
  a.download='YanShan-'+Date.now()+(png?'.png':'.json');
  a.href=png?data:URL.createObjectURL(new Blob([data],{type:'application/json'}));
  a.click();if(!png)setTimeout(()=>URL.revokeObjectURL(a.href),15000)
 }
 $('snap').onclick=async()=>{
  closePanels();
  try{$('preview').src=await YanBench.capture();$('snapshot').showModal()}catch(e){notify(e.message)}
 };
 $('snapshot').onclose=()=>$('preview').removeAttribute('src');
 $('exportShot').onclick=()=>exportFile(true,$('preview').src);
 $('perf').onclick=()=>{closePanels();$('lab').showModal()};
 $('exportLog').onclick=()=>exportFile(false,JSON.stringify(result,null,2));
 $('cancelTest').onclick=YanBench.stop;
 async function play(mode){
  $('lab').close();$('running').hidden=false;
  $('hud').inert=true;
  const panel=$('numbers');
  panel.replaceChildren();$('exportLog').hidden=true;
  try{
   result=await YanBench.run(mode,(name)=>{$('running').firstElementChild.firstElementChild.textContent='回放中 · '+names[name]});
   const {info,summary,errors}=result;
   const label=document.createElement('p');label.textContent=(mode==='clear'?'关闭雾气':'开启雾气')+' · '+info.size.join(' × ')+' · '+(errors.length?'有加载错误，建议重测':'180 帧');
   panel.append(label);
   const table=document.createElement('table');
   function row(values){const tr=table.insertRow();for(const v of values)tr.insertCell().textContent=v}
   row(['场景','FPS','P95 毫秒','超 50 毫秒']);
   for(const [k,s] of Object.entries(summary))row([names[k],s.fps,s.p95Ms,s.over50]);
   panel.append(table);$('exportLog').hidden=false;
   try{localStorage.setItem('yan-last-run',JSON.stringify(result))}catch{}
  }catch(e){panel.textContent=e.message}
  finally{$('running').hidden=true;$('hud').inert=false;$('lab').showModal()}
 }
 $('standard').onclick=()=>play('standard');
 $('clearRun').onclick=()=>play('clear');
 try{result=JSON.parse(localStorage.getItem('yan-last-run'));if(result?.samples){
  $('exportLog').hidden=false;$('numbers').textContent='上次记录 · '+new Date(result.info.timestamp).toLocaleString()
 }}catch{}
 document.addEventListener('keydown',e=>{if(YanBench.busy){e.stopImmediatePropagation();e.preventDefault();if(e.key==='Escape')YanBench.stop()}},true);
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&YanBench.busy)YanBench.stop()});
})();
