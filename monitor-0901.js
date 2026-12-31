'use strict';
function tratar(s,line){
 const m=/^SENSRX,([0-9A-F]{8}),(\d+),([01]),([12]),(-?\d+),(-?\d+\.\d+),(\d+),(-?\d+),(-?\d+\.\d+),([01])$/.exec(line);
 if(!m)return;
 const [,id,n,v,t,r,z,ms,r1,z1]=m,seq=Number(n);
 if(!seq||seq>4294967295)return;
 if(id!==s.id) Object.assign(s,{id,max:0,total:0,gaps:0,dup:0,relay:0});
 const gap=s.max?Math.max(0,seq-s.max-1):0;
 const duplicate=seq<=s.max;
 if(duplicate)s.dup++;
 else {s.total++;s.max=seq;s.gaps+=gap}
 s.last=Date.now();
 if(v==='1')s.relay=s.last;
 const via=v==='1'?'Via 02':'Direta';
 const tempo=seq===1?'—':(+ms?ms+' ms':'Sem ACK');
 const evento=duplicate?'Duplicata':gap?'Lacuna de '+gap:t==='2'?'Recuperado':'Recebido';
 return {id,seq,via,t,r,z,tempo,evento,primeiro:v==='1'?r1+' dBm / '+z1+' dB':''};
}
if(typeof module!=='undefined')module.exports=tratar;
else {
 const el=id=>document.getElementById(id);
 const usb=el('usb'), estado=el('estado');
 let reader,s={},rows=[],heartbeat=0;
 function cards(values=[]){
  el('cards').replaceChildren(...['Recebidos únicos','Lacunas','Duplicatas','RSSI','SNR','RTT anterior'].map((name,i)=>{
   const box=document.createElement('div'),b=document.createElement('b');
   b.textContent=values[i]??'—';box.append(name,b);return box;
  }));
 }
 cards();
 function age(t){return Math.floor((Date.now()-t)/1000)}
 function refresh(){
  if(!reader)return;
  if(heartbeat && age(heartbeat)>9) estado.textContent='Sem resposta USB do gateway. Confira o cabo e a placa.';
  el('equip').textContent=(s.last?'SENS-01 · há '+age(s.last)+' s'+(age(s.last)>45?' (sem sinal recente)':''):'SENS-01 · aguardando')+
   '   |   SENS-02 · '+(s.relay?'última rota há '+age(s.relay)+' s':'ainda não observado');
 }
 setInterval(refresh,1000);
 function line(text){
  if(text.startsWith('ERRO')){estado.textContent=text;return}
  if(text.startsWith('SENSUSB,')){
   if(text!=='SENSUSB,3,RV09.0.1'){estado.textContent='Confira a porta. Selecione SENS-03 RV09.0.1.';return}
   heartbeat=Date.now();estado.textContent='SENS-03 · Gateway conectado';return;
  }
  const p=tratar(s,text);
  if(!p)return;
  const now=new Date();
  refresh();
  cards([s.total,s.gaps,s.dup,p.r+' dBm',p.z+' dB',p.tempo]);
  el('rota').textContent='Sessão '+p.id+' · '+(p.primeiro?'01 → 02 → 03 · Primeiro salto '+p.primeiro:'01 → 03 · Direta')+
    (p.seq>1?' · RTT referente à seq. '+(p.seq-1):'');
  const tr=document.createElement('tr');
  for(const value of [now.toLocaleTimeString('pt-BR'),p.seq,p.via,p.t,p.r+' / '+p.z,p.tempo,p.evento]){
   tr.insertCell().textContent=value;
  }
  el('log').prepend(tr);
  if(el('log').children.length>100)el('log').lastChild.remove();
  rows.push([now.toISOString(),...Object.values(p)].join(';'));
  if(rows.length>10000)rows.shift();
  el('csv').disabled=false;
 }
 el('csv').onclick=()=>{
  const a=document.createElement('a');
  a.download='SENS-LoRa.csv';
  a.href=URL.createObjectURL(new Blob(['\ufeffUTC;Sessao;Seq;Rota;Tentativa;RSSI;SNR;RTT_anterior;Evento;Primeiro_salto\r\n',rows.join('\r\n')],{type:'text/csv;charset=utf-8'}));
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
 };
 if(!navigator.serial){usb.disabled=true;estado.textContent='Use Chrome ou Edge no computador com Web Serial.'}
 usb.onclick=async()=>{
  if(reader){usb.disabled=true;await reader.cancel().catch(()=>{});return}
  let port,opened=false;
  usb.disabled=true;
  try{
   port=await navigator.serial.requestPort();
   await port.open({baudRate:115200});opened=true;
   reader=port.readable.getReader();
   s={};rows=[];heartbeat=0;cards();el('log').replaceChildren();el('csv').disabled=true;
   el('rota').textContent='Aguardando pacotes';refresh();
   estado.textContent='USB aberto. Aguardando SENS-03 RV09.0.1…';
   usb.textContent='Desconectar';usb.disabled=false;
   const dec=new TextDecoder();let pending='';
   while(true){
    const {value,done}=await reader.read();if(done)break;
    const lines=(pending+dec.decode(value,{stream:true})).split('\n');
    pending=lines.pop().slice(-512);
    for(const l of lines)line(l.trim());
   }
   estado.textContent='USB desconectado';
  }catch(e){
   estado.textContent=e.name==='NotFoundError'?'Seleção cancelada':'Falha USB. Feche outros monitores e reconecte. '+e.message;
  }finally{
   reader?.releaseLock();reader=null;
   if(opened)await port.close().catch(()=>{});
   usb.textContent='Conectar gateway';usb.disabled=false;
   el('equip').textContent='Monitor parado';
  }
 };
}
