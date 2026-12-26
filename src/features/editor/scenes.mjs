import {captionSteps,presentationRows} from "./editor.mjs";
import {canvasFont} from "./style.mjs";

export function timedRuns(row,mode,measure,style){
  const base={...style,...row.appearance};
  const words=presentationRows([row],"single");
  const cues=presentationRows([row],mode,measure).flatMap(captionSteps);
  const result=[];
  for(const cue of cues){
    const count=cue.caption.trim().split(/\s+/).length;
    const current=Math.max(0,words.findLastIndex(w=>w.start<=cue.start));
    const first=mode==="words" ? Math.max(0,current-count+1) : current;
    const parts=cue.caption.trim().split(/\s+/).map((text,i)=>({
      text,style:{...base,...row.wordStyles?.[first+i]},index:first+i
    }));
    const changes=parts.some(p=>p.style.highlight || (base.background!=="caption" && p.style.background==="active"))
      ? words.filter(w=>w.start>cue.start && w.start<cue.end).map(w=>w.start):[];
    const times=[cue.start,...changes,cue.end];
    for(let i=0;i<times.length-1;i++){
      result.push({...cue,start:times[i],end:times[i+1],entry:cue.start,until:cue.end,
        active:words.findLastIndex(w=>w.start<=times[i]),parts,base});
    }
  }
  return result;
}

function font(ctx,s){
  ctx.font=canvasFont(s);
  ctx.letterSpacing=s.tracking+"px";
}

export function buildScenes(rows,ratio,mode,style){
  const ctx=document.createElement("canvas").getContext("2d");
  const portrait=ratio<1;
  const unit=portrait?ratio*.075:.066;
  const scenes=[],subtitles=[];
  for(const row of rows){
    const base={...style,...row.appearance};
    font(ctx,base);
    const measure=portrait?text=>ctx.measureText(text).width*base.scale/10000:null;
    subtitles.push(...presentationRows([row],mode,measure));
    if(!row.caption.trim())continue;
    const runs=timedRuns({...row,cut:false},mode,measure,style);
    for(const cue of runs){
      let cursor=0;
      const lines=[];
      for(const paragraph of cue.caption.trim().split("\n")){
        let line={items:[],width:0,height:0};
        lines.push(line);
        for(const text of paragraph.trim().split(/\s+/)){
          const part=cue.parts[cursor++];
          const s=part.style;
          font(ctx,s);
          const size=unit*s.scale/100;
          const width=ctx.measureText(text).width*size/100;
          const space=ctx.measureText(" ").width*size/100;
          if(!portrait && line.items.length && line.width+space+width>ratio*.84){
            line={items:[],width:0,height:0};
            lines.push(line);
          }
          if(line.items.length) line.width+=space;
          line.items.push({...part,x:line.width,size,width});
          line.width+=width;
          line.height=Math.max(line.height,size*base.leading/100);
        }
      }
      const items=lines.flatMap(l=>l.items);
      const boxPad=base.background==="caption"
        ? Math.max(...items.map(item=>item.size))*base.padding/100
        : Math.max(0,...items.map(item=>item.style.background==="active"?item.size*item.style.padding/100:0));
      // Reserve the largest highlight across the cue so the text stays put as speech advances.
      const pad=Math.max(...lines.map(l=>l.height))*.3+boxPad;
      const width=Math.max(...lines.map(l=>l.width))+2*pad;
      const height=lines.reduce((a,l)=>a+l.height,0)+2*pad;
      const fit=Math.min(1,.95*ratio/width,.95/height);
      scenes.push({...cue,lines,pad,boxPad,fit,rawWidth:width,rawHeight:height,
        width:width*fit/ratio,height:height*fit,cut:row.cut});
    }
  }
  return {scenes,subtitles};
}

function box(ctx,s,x,y,w,h){
  ctx.save();
  ctx.globalAlpha*=s.opacity/100;
  ctx.fillStyle=s.boxColor;
  ctx.beginPath();
  ctx.roundRect(x,y,w,h,h*s.radius/100);
  ctx.fill();
  ctx.restore();
}

export function paint(ctx,cue,time,pixels){
  const {base,rawWidth:w,rawHeight:h,pad}=cue;
  ctx.save();
  ctx.scale(pixels*cue.fit,pixels*cue.fit);
  const elapsed=Math.max(0,time-cue.entry);
  const progress=Math.min(1,elapsed/Math.min(.22,(cue.until-cue.entry)*.5));
  const ease=1-(1-progress)**3;
  if(base.animation==="fade")ctx.globalAlpha=progress;
  if(base.animation==="rise"){
    ctx.globalAlpha=ease;
    ctx.translate(0,pad*(1-ease));
  }
  if(base.animation==="pop"){
    const scale=.7+.3*ease;
    ctx.translate(w*(1-scale)/2,h*(1-scale)/2);
    ctx.scale(scale,scale);
  }
  const inset=pad-cue.boxPad;
  if(base.background==="caption")box(ctx,base,inset,inset,w-2*inset,h-2*inset);
  // Paint backgrounds before any text so a large highlight cannot cover the preceding line.
  let top=pad;
  for(const line of cue.lines){
    const left=base.align==="left"?pad:base.align==="right"?w-pad-line.width:(w-line.width)/2;
    const active=base.background!=="caption" && line.items.find(item=>item.index===cue.active && item.style.background==="active");
    if(active){
      const margin=active.size*active.style.padding/100;
      const height=active.size+2*margin;
      box(ctx,active.style,
        left+active.x-margin,top+(line.height-height)/2,active.width+2*margin,height);
    }
    top+=line.height;
  }
  top=pad;
  for(const line of cue.lines){
    const left=base.align==="left"?pad:base.align==="right"?w-pad-line.width:(w-line.width)/2;
    for(const item of line.items){
      const {style:s,size,text}=item;
      ctx.save();
      ctx.translate(left+item.x,top+line.height/2);
      ctx.scale(size/100,size/100);
      font(ctx,s);
      ctx.textBaseline="middle";
      ctx.lineJoin="round";
      const width=item.width*100/size;
      if(s.shadow){
        ctx.shadowOffsetY=size*pixels*cue.fit*.09;
        ctx.shadowBlur=size*pixels*cue.fit*.11;
        ctx.shadowColor="#000d";
      }
      if(s.glow){
        ctx.shadowColor=s.effectColor;
        ctx.shadowBlur=size*pixels*cue.fit*.23;
      }
      if(s.stroke){
        ctx.lineWidth=s.stroke*2;
        ctx.strokeStyle=s.outline;
        ctx.strokeText(text,0,0);
      }
      let fill=s.color;
      if(s.highlight && item.index===cue.active)fill=s.activeColor;
      else if(s.gradient){
        fill=ctx.createLinearGradient(0,-40,0,40);
        fill.addColorStop(0,s.color);
        fill.addColorStop(1,s.gradientEnd);
      }
      ctx.fillStyle=fill;
      ctx.fillText(text,0,0);
      if(s.strike)ctx.fillRect(0,-3,width,5);
      if(s.underline){
        ctx.fillStyle=s.underlineColor??fill;
        ctx.fillRect(0,45,width,5);
      }
      ctx.restore();
    }
    top+=line.height;
  }
  ctx.restore();
}

