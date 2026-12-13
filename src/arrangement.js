// Preparación de ensayos, acompañamiento y comparación de dos cifrados.
function plannedVoicings(view){
  const inst=st.inst;
  if(inst==='bass')return [];
  const path=[],rows=[];
  const finish=()=>{
    let choice=0;
    const last=rows[rows.length-1];
    if(!last)return;
    for(let j=1;j<last.cost.length;j++)if(last.cost[j]<last.cost[choice])choice=j;
    for(let i=rows.length-1;i>=0;i--){
      const row=rows[i];path[row.index]=row.shapes[choice].index;choice=row.from[choice];
    }
    rows.length=0;
  };
  view.forEach((s,index)=>{
    if(s.q<0){finish();return;}
    const root=inst==='guitar'?(s.root-st.capo+12)%12:s.root;
    const shapes=(inst==='guitar'?guitarShapes(root,s.q):inst==='uke'?ukeShapes(root,s.q):pianoShapes(root,s.q))
      .map((shape,i)=>({...shape,index:i}));
    const selected=st.pos?.[inst+':'+root+':'+s.q];
    if(Number.isInteger(selected)&&shapes.length)shapes.splice(0,shapes.length,shapes[selected%shapes.length]);
    if(!shapes.length){finish();return;}
    const prev=rows[rows.length-1];
    if(prev&&view[prev.index].end+0.01<s.start)finish();
    const before=rows[rows.length-1],from=[];
    const cost=shapes.map((shape,i)=>{
      if(!before)return shape.cost;
      let best=Infinity;
      before.shapes.forEach((p,j)=>{
        let shared=0;
        if(shape.fr)shared=shape.fr.filter((f,k)=>f>0&&f===p.fr[k]).length;
        const move=Math.max(0,voicingDist(shape,p)-shared*0.55);
        const value=before.cost[j]+shape.cost+move*0.85;
        if(value<best){best=value;from[i]=j;}
      });
      return best;
    });
    rows.push({index,shapes,cost,from});
  });
  finish();
  return path;
}
function midiVoice(ctx,dest,m,at,length,volume,type='triangle'){
  const o=ctx.createOscillator(),g=ctx.createGain();
  o.type=type;o.frequency.value=440*2**((m-69)/12);
  const tail=Math.max(length,0.045);
  g.gain.setValueAtTime(0.001,at);
  g.gain.linearRampToValueAtTime(volume,at+0.013);
  g.gain.exponentialRampToValueAtTime(0.001,at+tail);
  o.connect(g).connect(dest);o.start(at);o.stop(at+tail+0.02);
  o.onended=()=>g.disconnect();
}
function bandAt(ctx,dest,chord,at,beatLength,beat,tracks){
  if(tracks.drum)midiVoice(ctx,dest,beat%2?87:42,at,0.055,beat%2?0.025:0.075,beat%2?'square':'sine');
  if(!chord||chord.q<0)return;
  const iv=QUAL[chord.q].iv,e=(chord.root+12)%12;
  if(tracks.bass)midiVoice(ctx,dest,36+e+(beat%4===2&&iv.includes(7)?7:0),at,beatLength*0.65,0.16,'triangle');
  if(tracks.piano&&beat%2===0)iv.filter(n=>n!==7||iv.length<4)
    .forEach(n=>midiVoice(ctx,dest,60+e+n,at,beatLength*1.4,0.05,'sine'));
  if(tracks.guitar){
    const shape=guitarShape(e,chord.q).fr;
    shape.forEach((f,i)=>{if(f>=0)midiVoice(ctx,dest,GT[i]+f,at+0.035+i*0.013,beatLength*0.55,0.04);});
  }
}
function bandGuide(chart,role='all'){
  const roles={bass:'Bajo',piano:'Piano',guitar:'Guitarra rítmica',guitar2:'Segunda guitarra',drum:'Percusión'};
  return [chart.title+' · '+(roles[role]||'Toda la banda'),chart.bpm?Math.round(chart.bpm)+' BPM · '+chart.meter:chart.meter,'',
    ...chart.segs.filter(g=>role==='drum'||g.q>=0).map(g=>{
      const time=stamp(g.s)+'–'+stamp(g.e);
      if(g.q<0)return time+'  Percusión: mantener el pulso';
      const Q=QUAL[g.q],sound=chordName(g.r,g.q,st.sp);
      const piano=Q.iv.filter(iv=>iv!==7||Q.iv.length<4).map(iv=>noteLabel((g.r+iv)%12,st.sp)).join(' ');
      const chord=(g.r-st.capo+12)%12,positions=guitarShapes(chord,g.q);
      const low=positions[0],high=positions.find(p=>p.pos>5&&p!==low)||positions[1]||low;
      const print=p=>p?p.fr.map(f=>f<0?'x':f).join('–'):'';
      const shape=chordName(chord,g.q,st.sp)+(st.capo?' (cejilla '+st.capo+')':'');
      const tasks={
        bass:noteLabel(g.r,st.sp)+' al entrar; quinta '+noteLabel((g.r+7)%12,st.sp)+' como apoyo si encaja',
        piano,
        guitar:shape+' '+print(low),
        guitar2:shape+' '+print(high),
        drum:'Mantén el pulso y acentúa el primer tiempo de cada compás'
      };
      if(!Q.iv.includes(7))tasks.bass=noteLabel(g.r,st.sp)+'; sigue la raíz del acorde';
      return time+'  '+sound+'  | '+Object.keys(roles).filter(id=>role==='all'||role===id)
        .map(id=>roles[id]+': '+tasks[id]).join(' | ');
    })].join('\n');
}
function candidates(features, span){
  const c=new Float64Array(12),bass=new Float64Array(12);
  for(const f of features||[]){
    const overlap=Math.min(f.e,span.e)-Math.max(f.s,span.s);
    if(overlap<=0||f.sil)continue;
    f.c.forEach((v,i)=>{c[i]+=overlap*v;bass[i]+=overlap*f.b[i];});
  }
  if(Math.max(...c)===0)return [];
  const scores=[],m=Math.max(...bass)||1;
  for(let r=0;r<12;r++){
    QUAL.forEach((q,i)=>{
      const notes=Array(12).fill(0);
      q.iv.forEach(n=>notes[(r+n)%12]=1);
      scores.push({r,q:i,score:corr(c,notes)*q.w+0.15*bass[r]/m});
    });
  }
  return scores.sort((a,b)=>b.score-a.score).filter(x=>x.score>0.25).slice(0,4);
}
function similarSpan(segs,origin){
  const i=segs.findIndex(g=>g.s<origin.e&&g.e>origin.s&&g.q>=0);
  if(i<1||i+1>=segs.length)return null;
  const a=segs[i-1],b=segs[i],c=segs[i+1];
  const same=(x,y)=>x.r===y.r&&x.q===y.q;
  return segs.find((g,j)=>j!==i&&j>0&&j+1<segs.length&&same(g,b)&&same(segs[j-1],a)&&same(segs[j+1],c)&&
    Math.abs((g.e-g.s)/(b.e-b.s)-1)<0.25&&Math.abs(j-i)>2)||null;
}
function compareCharts(a,b){
  // Alineamiento global de sucesiones, probando las doce transposiciones.
  const A=a.segs.filter(g=>g.q>=0).slice(0,250),B=b.segs.filter(g=>g.q>=0).slice(0,250);
  let best=null;
  if(!A.length||!B.length)return null;
  for(let shift=0;shift<12;shift++){
    const w=B.length+1,n=(A.length+1)*w;
    const scores=new Int16Array(n),from=new Uint8Array(n);
    const eq=(x,y)=>(x.r+shift)%12===y.r&&QUAL[x.q].fam===QUAL[y.q].fam;
    for(let i=0;i<=A.length;i++){
      for(let j=0;j<=B.length;j++){
        if(!i&&!j)continue;
        const index=i*w+j;
        const match=i&&j?scores[index-w-1]+(eq(A[i-1],B[j-1])?3:-3):-32768;
        const del=i?scores[index-w]-2:-32768,ins=j?scores[index-1]-2:-32768;
        scores[index]=Math.max(match,del,ins);from[index]=scores[index]===match?1:scores[index]===del?2:3;
      }
    }
    if(best&&best.score>=scores[n-1])continue;
    let i=A.length,j=B.length;
    const pairs=[];
    while(i||j){
      const move=from[i*w+j];
      if(move===1){i--;j--;pairs.push({a:A[i],b:B[j],same:eq(A[i],B[j])});}
      else if(move===2){i--;pairs.push({a:A[i]});}
      else{j--;pairs.push({b:B[j]});}
    }
    best={score:scores[n-1],shift:shift>6?shift-12:shift,pairs:pairs.reverse(),truncated:a.segs.length>250||b.segs.length>250};
  }
  return best;
}
function libraryItems(){
  const items=localRead('acv-library',[]);
  return Array.isArray(items)?items.filter(x=>x&&typeof x.id==='string'&&x.chart?.format==='acordes-en-vivo'&&Array.isArray(x.chart.segs)):[];
}
function saveLibrary(id,chart,source){
  if(!chart.segs.length){$('#libraryStatus').textContent='Primero detecta algún acorde.';return false;}
  const all=[{id,chart,source},...libraryItems().filter(x=>x.id!==id)].slice(0,30);
  const ok=localWrite('acv-library',all);
  $('#libraryStatus').textContent=ok?'Cifrado guardado en la biblioteca.':'No hay espacio para guardar este cifrado.';
  if(ok)renderLibrary();return ok;
}
function renderLibrary(){
  const list=libraryItems(),options=list.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.chart.title)+'</option>').join('');
  const a=$('#compareA').value,b=$('#compareB').value;
  $('#compareA').innerHTML=options;$('#compareB').innerHTML=options;
  if(list.some(x=>x.id===a))$('#compareA').value=a;
  if(list.some(x=>x.id===b))$('#compareB').value=b;
  else if(list.length>1)$('#compareB').selectedIndex=1;
  $('#compareRun').disabled=list.length<2;
  $('#libraryList').innerHTML=list.length?list.map((x,i)=>'<button class="btn" data-library="'+i+'">'+esc(x.chart.title)+'</button>').join(''):'<p class="sm">Aquí aparecerán los cifrados guardados.</p>';
}
$('#libraryList').addEventListener('click',e=>{
  const item=libraryItems()[+e.target.closest('[data-library]')?.dataset.library];
  if(!item)return;
  if(item.source==='youtube')document.dispatchEvent(new CustomEvent('library-youtube',{detail:item.id}));
  else if(item.source==='file')document.dispatchEvent(new CustomEvent('library-file',{detail:item}));
  else downloadData(songFileName(item.chart.title)+'.txt',chartText(item.chart),'text/plain;charset=utf-8');
});
$('#compareRun').addEventListener('click',()=>{
  const list=libraryItems(),A=list.find(x=>x.id===$('#compareA').value),B=list.find(x=>x.id===$('#compareB').value);
  const out=$('#compareResult');out.replaceChildren();
  if(!A||!B||A===B){$('#libraryStatus').textContent='Selecciona dos versiones distintas.';return;}
  const result=compareCharts(A.chart,B.chart);
  if(!result)return;
  const same=result.pairs.filter(p=>p.same).length;
  $('#libraryStatus').textContent='Coincidencias por sucesión: '+same+' de '+result.pairs.length+
    '. Transposición estimada de A a B: '+(result.shift>0?'+':'')+result.shift+' semitonos.'+
    (result.truncated?' Comparación limitada a los primeros 250 acordes.':'');
  for(const p of result.pairs.filter(x=>!x.same).slice(0,24)){
    const li=document.createElement('li');
    const label=g=>g?stamp(g.s)+' '+chordName(g.r,g.q,st.sp):'sin tramo comparable';
    li.textContent=label(p.a)+' → '+label(p.b);out.append(li);
  }
  if(!out.children.length){const li=document.createElement('li');li.textContent='La sucesión de acordes coincide.';out.append(li);}
});
renderLibrary();

function attachRhythm(panel,api){
  const ui=id=>panel.querySelector('[data-act="'+id+'"]');
  const keys=ui('key');
  for(let t=0;t<12;t++)for(const mode of ['mayor','menor']){
    const option=document.createElement('option');option.value=t+':'+mode;option.textContent=NOTES[t]+' '+mode;keys.append(option);
  }
  let origin=null;
  ui('origin').onclick=()=>{origin=api.time();ui('status').textContent='Primer tiempo marcado en '+stamp(origin)+'.';};
  ui('manual').onclick=()=>{
    const input=ui('bpm'),split=keys.value.split(':');
    if(input.value&&!input.reportValidity())return;
    api.manual({bpm:+input.value||null,key:keys.value?{tonic:+split[0],mode:split[1]}:null,meter:ui('meter').value,origin});
  };
  return setting=>{
    origin=setting?.origin??null;ui('bpm').value=setting?.bpm??'';
    keys.value=setting?.key?setting.key.tonic+':'+setting.key.mode:'';
    ui('meter').value=setting?.meter||'4/4';
  };
}
function pulseTimes(bpm,origin,dur,meter){
  const step=60/bpm*(meter==='6/8'?1/3:1);
  const first=((origin%step)+step)%step,out=[];
  for(let t=first;t<dur&&out.length<25000;t+=step)if(t>=0.005)out.push(t);
  return out;
}

$('#importChart').onclick=()=>$('#chartInput').click();
$('#chartInput').addEventListener('change',async e=>{
  const input=e.target,file=input.files[0];input.value='';
  if(!file)return;
  try{
    if(file.size>4*1024*1024)throw new Error('Archivo demasiado grande');
    const c=JSON.parse(await file.text());
    if(c?.format!=='acordes-en-vivo'||c.version!==1||!Array.isArray(c.segs)||c.segs.length>10000)throw new Error('Formato no compatible');
    const bpm=Number.isFinite(c.bpm)&&c.bpm>=30&&c.bpm<=300?c.bpm:null;
    const spans=c.segs.filter(g=>g&&Number.isFinite(g.s)&&Number.isFinite(g.e)&&g.e>g.s&&g.s>=0&&
      Number.isInteger(g.q)&&g.q>=-1&&g.q<QUAL.length&&(g.q<0||Number.isInteger(g.r)&&g.r>=0&&g.r<12))
      .map(g=>({s:g.s,e:g.e,r:g.q<0?-1:g.r,q:g.q,src:g.src==='user'?'user':'beat'})).sort((a,b)=>a.s-b.s);
    if(!spans.length)throw new Error('Cifrado vacío');
    const chart={format:'acordes-en-vivo',version:1,title:String(c.title||file.name).slice(0,180),bpm,
      meter:['3/4','4/4','6/8'].includes(c.meter)?c.meter:'4/4',segs:spans,lyrics:normalizeLyrics(Array.isArray(c.lyrics)?c.lyrics:[])};
    if(saveLibrary('chart:'+Date.now(),chart,'chart'))$('#libraryStatus').textContent='Respaldo importado. Puedes compararlo o descargar su cifrado.';
  }catch{$('#libraryStatus').textContent='El archivo no contiene un respaldo compatible de Acordes en vivo.';}
});

function voicingTip(a,b,ai,bi){
  if(!a||!b||a.q<0||b.q<0||ai==null||bi==null)return '';
  const inst=st.inst;
  if(inst==='piano'){
    const x=pianoShapes(a.root,a.q)[ai],y=pianoShapes(b.root,b.q)[bi];
    const notes=x?.notes.filter(n=>y?.notes.includes(n))||[];
    return notes.length?'Mantén estas notas con la mano derecha: '+notes.map(n=>noteLabel(n%12,st.sp)).join(', ')+'.':'';
  }
  const offset=inst==='guitar'?st.capo:0;
  const shapes=inst==='guitar'?guitarShapes:ukeShapes;
  const x=shapes((a.root-offset+12)%12,a.q)[ai],y=shapes((b.root-offset+12)%12,b.q)[bi];
  if(!x||!y)return '';
  const A=fingers(x.fr).res,B=fingers(y.fr).res;
  for(let i=0;i<x.fr.length;i++){
    if(x.fr[i]>0&&x.fr[i]===y.fr[i]&&A[i]===B[i]){
      return 'Puedes mantener el dedo '+A[i]+' en la cuerda '+(x.fr.length-i)+', traste '+x.fr[i]+'.';
    }
  }
  return '';
}
