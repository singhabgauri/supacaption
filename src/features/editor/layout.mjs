import {canvasFont,defaults} from "./style.mjs";
import {captionSteps} from "./editor.mjs";

export const defaultPosition={x:0.5,y:0.82};
const clamp=(v,pad)=>Math.max(pad,Math.min(1-pad,v));

export function placeCaption(position,width,height){
  return {x:clamp(position.x,Math.min(.5,width/2+.025)),
          y:clamp(position.y,Math.min(.5,height/2+.025))};
}

export function layoutCaptions(rows,ratio,style=defaults){
  const ctx=document.createElement("canvas").getContext("2d");
  ctx.font=canvasFont(style);
  const size=(ratio<1 ? ratio*.075 : .066)*style.scale/100;
  const width=text=>ctx.measureText(text).width/100*size/ratio;
  return rows.flatMap(row=>{
    if(row.cut)return [{...row,width:.88,height:size*1.16,size}];
    return captionSteps(row).map(step=>{
      const lines=[];
      for(const paragraph of step.caption.split("\n")){
        let line="";
        for(const word of paragraph.split(/\s+/)){
          const next=line ? line+" "+word : word;
          if(line && width(next)>.88){lines.push(line);line=word}
          else line=next;
        }
        lines.push(line);
      }
      const w=Math.max(...lines.map(width));
      const h=lines.length*size*1.16;
      const scale=Math.min(1,.89/(w||1),.86/h);
      return {...step,cut:false,caption:lines.join("\n"),width:w*scale,height:h*scale,size:size*scale};
    });
  });
}

