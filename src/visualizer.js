import { instruments, instrumentFor, resolvePalette } from './instruments.js';
import { roleAt } from './arrangement.js';
export const partColors=['#a8e8bc','#a5cfe7','#d6bfec','#f1cc9a','#a1dbc8','#ebafae','#b5c3ee','#cce39a','#e9b9d9','#8ed7d7','#e0dcaa','#a5b8df','#c1dcae','#e7bba5','#beb3e6','#b3e7d8'];
const names=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
export const pitchName=p=>`${names[p%12]}${Math.floor(p/12)-1}`;
export function hitTest(hits,x,y){return hits.findLast(h=>x>=h.x&&x<=h.x+h.w&&y>=h.y&&y<=h.y+h.h);}
export function pianoLayout(note,time,width,height,range,span=12){
  const x=48+(note.start-time)/span*(width-66),y=height-42-(note.pitch-range.low+1)/(range.high-range.low+1)*(height-151);
  return {x,y,w:Math.max(3,note.duration/span*(width-66)),h:Math.max(3,(height-151)/(range.high-range.low+1)-1)};
}
export function createVisualizer(canvas,onIsolate){
  let hits=[],hover=null;
  canvas.addEventListener('pointermove',event=>{const r=canvas.getBoundingClientRect();hover=hitTest(hits,event.clientX-r.left,event.clientY-r.top);canvas.style.cursor=hover?'pointer':'default';canvas.title=hover?`${hover.label} · click to isolate this voice`:'';});
  canvas.addEventListener('pointerleave',()=>{hover=null;canvas.title='';});
  canvas.addEventListener('click',event=>{const r=canvas.getBoundingClientRect(),hit=hitTest(hits,event.clientX-r.left,event.clientY-r.top);if(hit)onIsolate(hit.channel);});
  return {draw({song,analysis,palette:paletteId,mix,mode,time,playing,now,reducedMotion}){
    const rect=canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,2),w=rect.width,h=rect.height;
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);}
    const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);hits=[];
    const palette=resolvePalette(paletteId),clock=reducedMotion?0:now/1000;
    const tint=paletteId==='nocturne'?'86,73,113':paletteId==='industrial'?'121,91,60':'64,115,88';
    ctx.fillStyle='#0c201e';ctx.fillRect(0,0,w,h);
    const glow=ctx.createRadialGradient(w*.72,h*.35,0,w*.65,h*.4,w*.8);glow.addColorStop(0,`rgba(${tint},.7)`);glow.addColorStop(1,'#091719');ctx.fillStyle=glow;ctx.fillRect(0,0,w,h);
    if(!song||!analysis)return;
    const solo=Object.values(mix).some(m=>m.solo),enabled=ch=>!mix[ch]?.mute&&(!solo||mix[ch]?.solo);
    const color=ch=>partColors[Math.max(0,song.parts.findIndex(p=>p.channel===ch))%partColors.length];
    const voiceName=(ch,program)=>{const p=song.parts.find(p=>p.channel===ch);const key=instrumentFor({channel:ch,program:program??(p.programs.length===1?p.programs[0]:song.notes.findLast(n=>n.channel===ch&&n.start<=time)?.program??p.programs[0])},analysis,palette,mix[ch]);return instruments[key]?.name||`${palette.kit} drums`;};
    if(mode==='piano'){
      const pitches=song.notes.filter(n=>n.channel!==9).map(n=>n.pitch);
      const min=pitches.reduce((m,p)=>Math.min(m,p),60),max=pitches.reduce((m,p)=>Math.max(m,p),72);
      const range={low:Math.max(0,Math.floor(min/12)*12-1),high:Math.min(127,Math.ceil(max/12)*12+1)};
      const span=w<600?8:12,origin=Math.max(0,time-span*.18);
      for(let p=range.low;p<=range.high;p++){
        const layout=pianoLayout({start:origin,duration:span,pitch:p},origin,w,h,range,span);
        ctx.fillStyle=[1,3,6,8,10].includes(p%12)?'#06131155':'#d5f8e505';ctx.fillRect(47,layout.y,w-65,layout.h+1);
        if(p%12===0){ctx.fillStyle='#a2bfb2';ctx.font='11px system-ui';ctx.fillText(pitchName(p),9,layout.y+layout.h);ctx.strokeStyle='#badac025';ctx.beginPath();ctx.moveTo(46,layout.y);ctx.lineTo(w-18,layout.y);ctx.stroke();}
      }
      ctx.font='11px system-ui';
      for(let s=Math.ceil(origin);s<origin+span;s++){const x=48+(s-origin)/span*(w-66);ctx.strokeStyle='#b6dbc118';ctx.beginPath();ctx.moveTo(x,108);ctx.lineTo(x,h-40);ctx.stroke();ctx.fillStyle='#a0b8aa';ctx.fillText(`${s}s`,x+3,104);}
      ctx.save();ctx.beginPath();ctx.rect(47,108,w-65,h-148);ctx.clip();
      for(const phrase of analysis.phrases){if(phrase.end<origin||phrase.start>origin+span)continue;const pi=song.parts.findIndex(p=>p.channel===phrase.channel),x=48+(phrase.start-origin)/span*(w-66);ctx.fillStyle=color(phrase.channel)+'55';ctx.fillRect(x,111+(pi%4)*3,(phrase.end-phrase.start)/span*(w-66),2);}
      for(const n of song.notes){
        if(n.start>origin+span)break;if(n.start+n.duration<origin)continue;
        const box=pianoLayout(n,origin,w,h,range,span),active=playing&&n.start<=time&&n.start+n.duration>=time;
        ctx.globalAlpha=enabled(n.channel)?active?1:.65:.12;ctx.fillStyle=color(n.channel);ctx.shadowColor=ctx.fillStyle;ctx.shadowBlur=active&&!reducedMotion?8:0;
        ctx.fillRect(box.x,box.y,box.w,box.h);ctx.shadowBlur=0;
        const clipped={x:Math.max(47,box.x),y:Math.max(108,box.y),w:Math.max(0,Math.min(w-18,box.x+box.w)-Math.max(47,box.x)),h:box.h};
        if(clipped.w>0)hits.push({...clipped,channel:n.channel,label:`${voiceName(n.channel,n.program)} · ${pitchName(n.pitch)}`});
      }
      ctx.globalAlpha=1;ctx.restore();const playX=48+(time-origin)/span*(w-66);ctx.strokeStyle='#d7f8df';ctx.beginPath();ctx.moveTo(playX,108);ctx.lineTo(playX,h-40);ctx.stroke();
    }else{
      for(let row=0;row<24;row++){
        ctx.beginPath();for(let x=0;x<w+8;x+=8){const nx=x/w,y=h*.77+row*5+Math.sin(nx*6+.4)*24+Math.sin(nx*11-row*.065)*14+Math.sin(nx*3+clock*.12)*6;if(x===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}
        ctx.strokeStyle=`rgba(145,207,166,${.12-row*.003})`;ctx.lineWidth=.7;ctx.stroke();
      }
      for(let i=0;i<50;i++){const x=((Math.sin(i*127.1)*43758.54%1+1)%1)*w,y=(((Math.cos(i*311.7)*17381.1%1+1)%1)*h-clock*(i%4+1)*.8+h*100)%h;ctx.fillStyle='#c5eaca33';ctx.fillRect(x,y,1,1);}
      const compact=w<600,startX=w*(compact?.13:.48),area=w*(compact?.75:.47),baseline=h*(compact?.79:.68);
      song.parts.forEach((part,i)=>{
        const x=startX+(i+.5)/song.parts.length*area,y=baseline+Math.sin(i*.8)*12,active=song.notes.filter(n=>n.channel===part.channel&&n.start<=time&&n.start+n.duration>=time);
        const role=roleAt(analysis,part.channel,time,mix[part.channel]?.role),name=voiceName(part.channel),pulse=playing?Math.min(1,active.length*.3):.1;
        ctx.globalAlpha=enabled(part.channel)?1:.22;ctx.strokeStyle=color(part.channel);ctx.fillStyle=color(part.channel);ctx.shadowColor=color(part.channel);ctx.shadowBlur=!reducedMotion?pulse*18:0;
        const radius=4+pulse*7;
        if(role==='bass'){ctx.beginPath();ctx.ellipse(x,y,radius*1.3,radius,0,0,Math.PI*2);ctx.stroke();}
        else if(role==='texture'||role==='harmony'){ctx.beginPath();ctx.ellipse(x,y,radius*.7,radius*1.8,.3,0,Math.PI*2);ctx.stroke();}
        else{ctx.beginPath();ctx.moveTo(x,y-radius);ctx.lineTo(x+radius*.7,y);ctx.lineTo(x,y+radius);ctx.lineTo(x-radius*.7,y);ctx.closePath();ctx.stroke();}
        hits.push({x:x-12,y:y-18,w:24,h:36,channel:part.channel,label:`${name} · channel ${part.channel+1}`});
        ctx.shadowBlur=0;
        for(const n of song.notes){
          if(n.start>time+6)break;if(n.channel!==part.channel||n.start+n.duration<time-.25)continue;
          const yy=y-(n.start-time)/6*(h*.49),xx=x+Math.sin(n.pitch*.2)*(compact?5:9),size=2+n.velocity*2;
          ctx.globalAlpha=enabled(part.channel)?n.start<=time?.85:.3:.08;
          if(['texture','harmony'].includes(role)){ctx.beginPath();ctx.moveTo(xx-size,yy);ctx.quadraticCurveTo(xx+size*3,yy-10,xx,yy-Math.min(55,n.duration*12));ctx.stroke();}
          else{ctx.beginPath();ctx.arc(xx,yy,size,0,Math.PI*2);ctx.fill();}
        }
        if(hover?.channel===part.channel){ctx.globalAlpha=1;ctx.font='12px system-ui';ctx.textAlign='center';ctx.fillText(name,Math.max(80,Math.min(w-80,x)),y+32);ctx.textAlign='left';}
      });ctx.globalAlpha=1;
    }
  }};
}
