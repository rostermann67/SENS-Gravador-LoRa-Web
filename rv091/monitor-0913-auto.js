'use strict';
const routes=['Direta','Via 02','Alternada'];
const avg=(s,n)=>n?(s/n).toFixed(1):'—';
const pct=(a,b)=>b?avg(a*100,b)+'%':'—';
const perfil=c=>c.slice(0,3).join(' · ')+' · 4/'+c[3]+' · '+c[4]+' s';
const valid=c=>c.length===6&&c.every(Number.isInteger)&&[2,5,10].includes(c[0])&&c[1]>=7&&c[1]<=10&&[125,250].includes(c[2])&&c[3]>=5&&c[3]<=8&&c[4]>=15&&c[4]<=120&&c[5]>=0&&c[5]<=2;
function run(id,c){
 return {id,c,n:0,ok:0,dup:0,last:0,ms:0,acks:0,via:[0,0],got:[0,0],result:'Em curso',
 links:['01 → 03','01 → 02','02 → 03'].map(name=>({name,n:0,ok:0,min:Infinity,max:-Infinity,sum:0,snr:0}))};
}
function sample(l,ok,r,z){
 l.n++;
 if(!ok)return;
 l.ok++;l.sum+=r;l.snr+=z/4;l.min=Math.min(l.min,r);l.max=Math.max(l.max,r);
}
function update(s,x){
 if(x.length!==13||!x.every(Number.isInteger))return;
 const [seq,v,tx,first,rx,attempt,a,b,r,z,ms,node,relay]=x;
 if(seq<=s.last||![0,1].includes(v)||tx<0||tx>2||first< -1||first>2||rx<0||rx>2)return;
 s.last=seq;s.n++;s.via[v]++;
 if(rx){s.ok++;s.got[v]++;s.dup+=rx-1}
 if(ms){s.ms+=ms;s.acks++}
 const sent=first>0||rx>0;
 if(!v){
  if(tx||rx)sample(s.links[0],rx,r,z);
 }else{
  if(sent||(tx&&first===0))sample(s.links[1],sent,a,b);
  if(sent)sample(s.links[2],rx,r,z);
 }
 return {seq,v,tx,first,rx,attempt,a,b,r,z,ms,node,relay,sent,
  event:rx>1?'Duplicata':rx?attempt===2?'Recuperado':'Recebido':tx||sent?'Sem entrega':'Sem evidência de envio'};
}
if(typeof module!=='undefined')module.exports={run,update,valid};
else{
const $=id=>document.getElementById(id);
const fields=['Potência (dBm)','SF','BW (kHz)','CR','Intervalo (s)','Rota'].map((name,i)=>{
 const l=document.createElement('label'),e=document.createElement(i===4?'input':'select');
 l.textContent=name;l.append(e);$('form').append(l);
 if(i===4)Object.assign(e,{type:'number',min:15,max:120,value:15});
 else for(const n of [[2,5,10],[7,8,9,10],[125,250],[5,6,7,8],[],[2,0,1]][i])
  e.add(new Option(i===5?routes[n]:i===3?'4/'+n:n,n));
 return e;
});
const runs=new Map(),rows=[];
let s,port,reader,beat=0,paused=false,sending=false,init=true;
function row(arr){
 const tr=document.createElement('tr');
 for(const a of arr)tr.insertCell().textContent=a;
 return tr;
}
function draw(){
 $('metrics').replaceChildren(...[['Ciclos',s.n],['Únicos',s.ok],['Sem entrega',s.n-s.ok],['Duplicatas',s.dup],['Entrega',pct(s.ok,s.n)],['RTT médio',s.acks?avg(s.ms,s.acks)+' ms':'—']].map(([k,v])=>{
  const box=document.createElement('div'),b=document.createElement('b');b.textContent=v;box.append(k,b);return box;
 }));
 $('links').replaceChildren(...s.links.map(l=>row([l.name,l.ok+' / '+l.n,pct(l.ok,l.n),l.ok?l.min:'—',avg(l.sum,l.ok),l.ok?l.max:'—',avg(l.snr,l.ok)])));
 $('runs').replaceChildren(...Array.from(runs.values()).reverse().map(t=>row([t.id,perfil(t.c),routes[t.c[5]],...[0,1].map(i=>pct(t.got[i],t.via[i])+' ('+t.got[i]+'/'+t.via[i]+')'),t.acks?avg(t.ms,t.acks)+' ms':'—',t.result])));
}
let origin='',local=true;
const readings=new Map();
function changes(){
 $('diff').textContent=s&&fields.some((e,i)=>Number(e.value)!==s.c[i])?'Alterações pendentes. O intervalo ativo é '+s.c[4]+' s. Aplique o perfil ou ative a INT10 para usar os novos valores.':'';
}
fields.forEach(e=>e.oninput=changes);
let auto=false,ready=false;
let job=null,boot=null,persisted=false,netKnown=false;
const same=(a,b)=>a&&b&&a.every((v,i)=>v===b[i]);
function report(msg,ok=false){
 const el=$('progress');el.hidden=false;el.textContent=msg;
 if(el.style)el.style.background=ok?'#d9f5e9':'#fff4cf';
}
function stopJob(msg,ok=false){
 job=null;report(msg,ok);controls();
}
function cancelJob(msg){
 if(job)stopJob(msg+' · Salvamento não confirmado. Confira o estado salvo.');
}
function begin(c,network,change){
 $('mem').textContent='';
 if($('tempOnly').checked){
  report('Teste temporário · o estado salvo permanece igual.');return;
 }
 job={c,network,prev:s.id,id:change?null:s.id,boot,net:network||!local,accepted:!network,
   stage:'wait',until:Date.now()+Math.max(180000,(c[4]*3+50)*1000)};
 report('Aguardando o gateway · mantenha o USB conectado até confirmar a gravação.');
 controls();
}
function advance(p,net){
 if(!job)return;
 if(!auto||boot!==job.boot)return cancelJob('Memória indisponível ou gateway reiniciado');
 if(job.stage==='verify'){
  if(same(job.c,p)&&net===job.net)stopJob('Salvo no gateway · '+perfil(p)+' · '+routes[p[5]]+' · INT10 '+(net?'ativada':'desligada')+' após reiniciar.',true);
  else cancelJob('O perfil salvo diverge do solicitado');
  return;
 }
 if(job.stage!=='wait'||sending||!job.id||!s||s.id!==job.id||!same(job.c,s.c))return;
 if(!ready||s.result!=='Confirmado')return report('Aguardando 01, 02 e ACK · mantenha os três rádios ligados e o USB conectado.');
 if(job.net&&(!job.accepted||!job.ack&&(!persisted||job.network)))return report('Aguardando OK_REGISTRADO da INT10 · mantenha o USB conectado.');
 if(job.net===local||!netKnown||(!job.net&&net))return cancelJob('Estado do envio divergente');
 job.stage='writing';job.until=Date.now()+10000;
 report('Salvando no gateway · aguardando confirmação da memória…');
 send('SAVE912');
}
$('tempOnly').onchange=()=>{
 const temp=$('tempOnly').checked;
 $('enable').textContent=temp?'Testar envio sem salvar':'Salvar e ativar INT10';
 $('apply').textContent=temp?'Testar perfil sem salvar':'Aplicar e salvar perfil';
 $('guide').textContent=temp?'Teste temporário até reiniciar. Salvar depois grava o perfil e a rede ativos juntos.':'Escolha o perfil e use Salvar e ativar INT10 para configurar tudo. A memória do ESP32 não é criptografada.';
 $('auth').checked=false;controls();
};
function controls(){
 if(job&&(Date.now()>job.until||beat&&Date.now()-beat>8000)){
  cancelJob('Tempo de espera esgotado');return;
 }
 const off=!!job||!reader||!beat||Date.now()-beat>8000||sending;
 for(const id of ['save','setap','reset','offnet','scan'])$(id).disabled=off||!auto;
 $('save').disabled=off||!auto||!ready;
 $('scan').disabled=off||!auto||!local;
 const blocked=!$('tempOnly').checked&&(!auto||!netKnown);
 $('enable').disabled=off||blocked||!origin||!local||!s;
 $('tempOnly').disabled=!!job;
 fields.forEach(e=>e.disabled=!!job);
 $('apply').disabled=off||blocked||!s;
 $('pause').disabled=off;
 if(reader&&beat&&Date.now()-beat>8000)$('status').textContent='Gateway sem resposta USB';
}
setInterval(controls,1000);
function line(t){
 if(t.startsWith('AUTO912,')){
  const [,boots,why,sec,ok,net,ap,can,...p]=t.split(',').map(Number);
  if(!valid(p))return;
  auto=!!ok;ready=!!can;
  if(boot!==null&&boot!==boots){if(!job)$('progress').hidden=true;$('ack').textContent='';origin='';$('auth').checked=false;cancelJob('Gateway reiniciado')}
  boot=boots;persisted=!!net;
  const reason=['Inconclusivo','Energização / EN','Externo','Software','Falha interna','Watchdog de interrupção','Watchdog de tarefa','Watchdog','Despertar','Subtensão','SDIO'][why]||'Código '+why;
  $('diag').textContent='Inicializações '+boots+' · Último reset · '+reason+' · Ligado há '+Math.floor(sec/3600)+' h '+Math.floor(sec/60%60)+' min '+sec%60+' s';
  $('saved').textContent=ok?'Salvo · '+p[0]+' dBm · SF'+p[1]+' · '+p[2]+' kHz · 4/'+p[3]+' · '+p[4]+' s · '+['Direta','Via 02','Alternada'][p[5]]+' · INT10 '+(net?'ativada':'desligada')+' · Senha de manutenção '+(ap?'definida':'ausente'):'Falha na NVS';
  advance(p,!!net);controls();return;
 }
 if(t.startsWith('MEM912,')){
  if(job){
   if(job.stage==='writing'&&t==='MEM912,OK')job.stage='verify';
   else cancelJob('O gateway não confirmou a escrita');
   return;
  }
  $('progress').hidden=true;$('mem').textContent=({OK:'Salvo no gateway',REINICIO:'Reiniciando o gateway',ERRO:'Falha ao salvar. Confira a confirmação e a memória.'})[t.split(',')[1]];return;
 }
 if(/^SSID912,-?\d+,[A-F0-9]+$/.test(t)){
  const [,signal,hex]=t.split(',');
  const name=new TextDecoder().decode(Uint8Array.from(hex.match(/../g),b=>parseInt(b,16)));
  $('redes').append(new Option(name+' · '+signal+' dBm',name));return;
 }
 if(t.startsWith('SCAN912,')){$('found').textContent=t.endsWith('FIM')?$('redes').children.length+' redes · clique no campo Wi-Fi':'Falha na busca';return}

 if(t.startsWith('GW2,')){$('status').textContent='Gateway antigo. Grave as três placas com RV09.1.';return}
 if(t.startsWith('NET91,')){
  const [,code,why,count,version]=t.split(',');
  local=code==='LOCAL';netKnown=true;
  if(local)$('ack').textContent='';
  if(job&&code==='CONECTANDO')job.accepted=true;
  if(job&&['MEMORIA','REINICIE'].includes(code))cancelJob('Configuração recusada');
  $('net').textContent=({LOCAL:'Somente USB · envio desligado',WIFI:'Aguardando Wi-Fi',NTP:'Sincronizando relógio',PRONTO:'Wi-Fi e relógio prontos · confira o retorno da INT10',MEMORIA:'Falha de memória',REINICIE:'Reinicie antes de trocar a rede',CONECTANDO:'Conectando ao Wi-Fi'})[code]||code;
  if(version==='0911'||version==='0912'||version==='0913'){
   const hint=({'-1':'Falha ao iniciar o Wi-Fi',201:'Rede não encontrada. Confira o nome exato, o alcance e a banda 2,4 GHz',202:'Falha de autenticação. Confira a senha e o modo de segurança',203:'Associação recusada pelo roteador',204:'Tempo de negociação esgotado. Confira senha e sinal',15:'Falha na negociação da chave. Confira senha e sinal',200:'Perda de sinal do roteador',210:'Rede sem segurança compatível',211:'Modo de segurança incompatível',212:'Sinal insuficiente'})[why];
   if(code==='DHCP')$('net').textContent='Wi-Fi associado · aguardando endereço IP do roteador';
   if(code==='WIFI')$('net').textContent=(hint||'Aguardando Wi-Fi')+' · código '+why+' · tentativa '+count+' · nova tentativa a cada 25 s';
   if(code==='NTP')$('net').textContent='Wi-Fi conectado · aguardando hora pela internet (NTP)';
   $('net').textContent='03 RV09.1.'+version.slice(-1)+' · '+$('net').textContent;
  }else if(code==='WIFI')$('net').textContent+=' · Para ver o motivo, atualize somente o 03 para RV09.1.1.';
  if(!local)$('result').textContent='';
  return;
 }
 const m=t.split(','),k=m[1]+'-'+m[2];
 if(/^INT91,[A-F0-9]{8},\d+,[A-Z_]+$/.test(t)){
  const a=readings.get(k);
  if(a){a.status=m[3];if(a.cell)a.cell.textContent=m[3]}
  if(m[1]!==s?.id||local)return;
  if(job&&job.id===m[1]&&job.accepted&&['OK_REGISTRADO','OK_DUPLICADO'].includes(m[3]))job.ack=true;
  $('ack').textContent='Último retorno · '+k+' · '+m[3];
  return;
 }
 if(/^BMP91,[A-F0-9]{8},\d+,[A-F0-9]{8},-?\d+,\d+,[A-Z_]+$/.test(t)){
  const ok=+m[5]>=30000&&+m[5]<=110000&&+m[4]>=-400&&+m[4]<=850;
  const a={serial:m[3]==='00000000'?'':'LORA-'+m[3],temp:ok?(+m[4]/10).toFixed(1):'',press:ok?(+m[5]/100).toFixed(2):'',status:m[6]};
  readings.set(k,a);
  if(origin!==m[3])$('auth').checked=false;
  origin=ok?m[3]:'';
  $('temp').textContent=ok?a.temp.replace('.',',')+' °C':'—';
  $('press').textContent=ok?a.press.replace('.',',')+' hPa':'—';
  $('serial').textContent=a.serial||'—';
  $('sample').textContent=new Date().toLocaleTimeString('pt-BR')+' · '+k+' · '+(ok?'Medição recebida':a.serial?'BMP180 ausente ou leitura inválida':'Sem pacote');
  controls();return;
 }
 if(t.startsWith('ERRO')||t.startsWith('SENSUSB')){$('status').textContent=t+' · Confira a porta do SENS-03 RV09.1';return}
 const [type,id,...x]=t.split(',');
 if(!/^[0-9A-F]{8}$/.test(id))return;
 if(type==='GW91'&&x.length===11){
  const c=x.slice(1,7).map(Number),msg=x[7],mask=+x[8],pending=+x[9];
  if(!valid(c))return;
  beat=Date.now();paused=!!+x[10];controls();
  $('status').textContent='SENS-03 conectado · '+(paused?'Pausa após o ciclo atual':'Ciclo '+x[0]);
  $('pause').textContent=paused?'Retomar':'Pausar';
  if(init||msg==="RETORNO"){fields.forEach((e,i)=>e.value=c[i]);init=false}
  if(job){
   if(msg==='RETORNO'||msg==='INVALIDO'||job.id&&job.id!==id)cancelJob('Perfil rejeitado ou sessão alterada');
   else if(!job.id&&id!==job.prev&&same(job.c,c))job.id=id;
  }
  if(s?.id!==id){
   $('ack').textContent='';
   if(s&&msg==="RETORNO")s.result="Revertido";
   if(!runs.has(id))runs.set(id,run(id,c));
   s=runs.get(id);$('last').textContent='Aguardando ciclo completo';
   $('notice').textContent=msg==='RETORNO'?'Falha de confirmação. Perfil anterior restaurado.':'';
  }
  if(msg==='PAUSA'||paused)$('notice').textContent='Pausa confirmada · o ciclo em andamento pode terminar.';
  if(msg==='INICIAR')$('notice').textContent='Ensaio retomado.';
  if(msg==='FILA')$('notice').textContent='Perfil recebido. Aguardando início do próximo ensaio.';
  if(msg==='INVALIDO')$('notice').textContent='Perfil rejeitado pelo gateway.';
  $('current').textContent=id+' · '+c[0]+' dBm · SF'+c[1]+' · '+c[2]+' kHz · 4/'+c[3]+' · '+c[4]+' s · '+routes[c[5]];
  s.result=pending?'Validando':mask===7?'Confirmado':'Aguardando';
  $('confirm').textContent='Nesta sessão · 03 aplicado · 01 '+(mask&1?'confirmado':'pendente')+' · 02 '+(mask&2?'confirmado':'pendente')+' · ACK '+(mask&4?'confirmado':'pendente');
  changes();draw();return;
 }
 if(type!=='RX91'||!s||s.id!==id)return;
 const p=update(s,x.map(Number));if(!p)return;
 const now=new Date(),h=p.v&&p.sent,rr=p.rx?p.r+' / '+p.z/4:'—';
 const ack=p.ms?p.ms+' ms':p.tx?'Sem ACK':'Desconhecido';
 $('last').textContent='Seq. '+p.seq+' · '+routes[p.v]+' · 03 recebe '+rr+' dBm / dB'+(h?' · 01 → 02 '+p.a+' dBm / '+p.b/4+' dB':'')+' · '+ack;
 const reading=readings.get(k)||{};
 const tr=row([now.toLocaleTimeString('pt-BR'),id,p.seq,routes[p.v],p.tx||p.attempt||'—',rr,ack,p.event,reading.temp||'—',reading.press||'—']);
 reading.cell=tr.insertCell();reading.cell.textContent=reading.status||'—';$('log').prepend(tr);
 if($('log').children.length>100)$('log').lastChild.remove();
 rows.push([now.toISOString(),id,...s.c.slice(0,5),routes[s.c[5]],p.seq,routes[p.v],p.tx||'',p.first<0?'':p.first,p.rx,p.attempt||'',h?p.a:'',h?p.b/4:'',p.rx?p.r:'',p.rx?p.z/4:'',p.ms||'',p.node,p.relay,p.event,s.ok,s.n,pct(s.ok,s.n),...s.links.flatMap(l=>[l.ok,l.n,pct(l.ok,l.n),l.ok?l.min:'',avg(l.sum,l.ok),l.ok?l.max:''])]);
 $('csv').disabled=false;draw();
}
$('csv').onclick=()=>{
 const head=['UTC','Sessao','dBm','SF','BW_kHz','CR_den','Intervalo_s','Modo','Seq','Rota','TX_no','RX_02','RX_03','Tentativa_OK','RSSI_02','SNR_02','RSSI_03','SNR_03','RTT_ms','Visto01','Visto02','Evento','Unicos','Ciclos','Entrega',...['01_03','01_02','02_03'].flatMap(k=>['OK','Base','Entrega','Min','Media','Max'].map(n=>k+'_'+n)),'Resultado_sessao','Serial','Temp_C','Pressao_hPa','INT10'];
 const a=document.createElement('a');a.download='SENS-LoRa-'+Date.now()+'.csv';
 const csv=[head,...rows.map(r=>{const a=readings.get(r[1]+'-'+r[8])||{};return [...r,runs.get(r[1]).result,a.serial,a.temp,a.press,a.status]})].map(r=>r.join(';')).join('\r\n');
 a.href=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
};
async function send(cmd){
 let w;
 try{
  sending=true;controls();w=port.writable.getWriter();
  await w.write(new TextEncoder().encode(cmd+'\n'));
  if(cmd.startsWith('CFG ')||['PAUSA','INICIAR'].includes(cmd))$('notice').textContent='Comando enviado. Aguardando gateway.';
 }catch(e){cancelJob('Falha na comunicação USB');$('notice').textContent='Erro USB · '+e.message}
 finally{w?.releaseLock();sending=false;controls()}
}
$('enable').onclick=async()=>{
 const m=/^https:\/\/script\.google\.com\/macros\/s\/([A-Za-z0-9_-]{20,180})\/exec$/.exec($('url').value.trim());
 const values=[$('ssid').value,$('pass').value,m?.[1]||'',$('key').value,origin];
 if(!m||!origin||!$('auth').checked||!values[0]||values.some((x,i)=>/[\x00-\x1f]/.test(x)||new TextEncoder().encode(x).length>[32,63,180,128,8][i])){
  $('result').textContent='Confira o Wi-Fi, a URL /exec, o nó e a autorização.';return;
 }
 const c=fields.map(e=>Number(e.value));
 if(!valid(c)||!s){$('result').textContent='Confira o perfil e o intervalo.';return}
 const change=paused||!same(s.c,c);
 begin(c,true,change);
 $('pass').value=$('key').value='';$('auth').checked=false;
 $('result').textContent='Aguardando configuração do gateway…';
 await send((change?'CFG '+c.join(' ')+'\n':'')+'NET91\t'+values.join('\t'));
};
$('apply').onclick=()=>{
 const c=fields.map(e=>Number(e.value));
 if(!valid(c)){$('notice').textContent='Use intervalo inteiro entre 15 e 120 segundos.';return}
 if(!s)return;
 if(!$('tempOnly').checked&&!local&&!persisted&&!confirm('Também será salvo o envio temporário ativo à INT10. Continuar?'))return;
 begin(c,false,true);
 return send('CFG '+c.join(' '));
};
$('pause').onclick=()=>send(paused?'INICIAR':'PAUSA');
$('save').onclick=()=>{
 if(!s||fields.some((e,i)=>Number(e.value)!==s.c[i])){$('mem').textContent='Aplique as alterações antes de salvar.';return}
 if(confirm('Salvar o perfil ativo e '+(local?'manter a INT10 desligada':'retomar o envio autorizado à INT10 após cada reinício')+'?'))return send('SAVE912');
};
$('scan').onclick=()=>{$('redes').replaceChildren();$('found').textContent='Buscando…';return send('SCAN912')};
$('setap').onclick=()=>{
 const key=$('apkey').value;$('apkey').value='';
 if(!/^[!-~]{12,63}$/.test(key)){$('mem').textContent='Use 12 a 63 caracteres ASCII sem espaços.';return}
 return send('AP912 '+key)
};
$('offnet').onclick=()=>{if(confirm('Remover rede, autorização, URL e chave e reiniciar?'))return send('OFF912 CONFIRMO')};
$('reset').onclick=()=>{if(confirm('Apagar rede, autorização, senha de manutenção e perfil salvo do 03?'))return send('RESET912 CONFIRMO')};
if(typeof window!=='undefined')window.addEventListener('beforeunload',e=>{if(job){e.preventDefault();e.returnValue=''}});
const usb=$('usb');
if(!navigator.serial){usb.disabled=true;$('status').textContent='Web Serial indisponível · Use Chrome ou Edge no computador'}
usb.onclick=async()=>{
 if(reader){usb.disabled=true;await reader.cancel().catch(()=>{});return}
 usb.disabled=true;let opened=false;$('progress').hidden=true;$('tempOnly').checked=false;$('tempOnly').onchange();
 try{
  port=await navigator.serial.requestPort();
  await port.open({baudRate:115200});opened=true;
  reader=port.readable.getReader();init=true;
  $('status').textContent='USB aberto · aguardando SENS-03 RV09.1';
  usb.textContent='Desconectar';usb.disabled=false;
  const dec=new TextDecoder();let tail='';
  while(true){
   const {value,done}=await reader.read();if(done)break;
   const lines=(tail+dec.decode(value,{stream:true})).split('\n');
   tail=lines.pop().slice(-512);for(const l of lines)line(l.trim());
  }
  $('status').textContent='USB desconectado · dados anteriores preservados';
 }catch(e){$('status').textContent=e.name==='NotFoundError'?'Seleção cancelada':'Confira a porta USB · '+e.message}
 finally{
  cancelJob('USB desconectado');boot=null;netKnown=persisted=false;
  $('ack').textContent='';$('saved').textContent='';$('mem').textContent='';
  reader?.releaseLock();reader=null;auto=ready=false;beat=0;origin='';$('auth').checked=false;$('net').textContent='USB desconectado · último estado sem atualização';controls();
  if(opened)await port.close().catch(()=>{});
  usb.textContent='Conectar gateway';usb.disabled=false;
 }
};
}
