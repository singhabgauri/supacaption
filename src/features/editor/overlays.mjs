import {editedTime} from "./editor.mjs";
import {placeCaption} from "./layout.mjs";
import {paint} from "./scenes.mjs";

// A fixed transparent strip keeps the PNG stream small and the frame size stable.
// Still captions need one image per change. Only entrances need extra frames.
export async function addOverlays(body,scenes,rows,position,video){
  const width=Math.ceil(video.videoWidth/2)*2,height=Math.ceil(video.videoHeight/2)*2;
  const kept=scenes.filter(c=>!c.cut);
  const placed=kept.map(c=>placeCaption(position,c.width,c.height));
  const y=Math.max(0,Math.floor(Math.min(...kept.map((c,i)=>placed[i].y-c.height/2))*height/2)*2);
  const end=Math.min(height,Math.ceil(Math.max(...kept.map((c,i)=>placed[i].y+c.height/2))*height/2)*2);
  const canvas=document.createElement("canvas");
  canvas.width=width;
  canvas.height=end-y;
  const ctx=canvas.getContext("2d");
  const frames=[],images=[];
  const budget=256*1024*1024-body.get("video").size-JSON.stringify(body.get("rows")).length-8192;
  let bytes=0;
  async function snapshot(time){
    const at=Math.round(time*100);
    if(frames.length && frames.at(-1).at===at){frames.pop();bytes-=images.pop().size}
    const image=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
    if(!image)throw Error("Unable to encode caption layer.");
    bytes+=image.size;
    if(bytes+frames.length*50>budget || frames.length>=30000)
      throw Error("The video and caption effects exceed the local export limit. Try a shorter clip or turn off entrance animations.");
    frames.push({at,length:image.size});
    images.push(image);
  }
  const clear=()=>ctx.clearRect(0,0,width,end-y);
  await snapshot(0);
  for(const [i,cue] of kept.entries()){
    const p=placed[i];
    const start=editedTime(rows,cue.start);
    const animEnd=Math.min(cue.end,cue.entry+Math.min(.22,(cue.until-cue.entry)*.5));
    const times=[cue.start];
    if(cue.base.animation!=="none" && animEnd>cue.start){
      for(let t=cue.start+.04;t<animEnd;t+=.04)times.push(t);
      if(animEnd<cue.end)times.push(animEnd);
    }
    for(const t of times){
      clear();
      ctx.save();
      ctx.translate((p.x-cue.width/2)*width,(p.y-cue.height/2)*height-y);
      paint(ctx,cue,t,height);
      ctx.restore();
      await snapshot(start+t-cue.start);
    }
    if(!kept[i+1] || kept[i+1].start>cue.end){
      clear();
      await snapshot(start+cue.end-cue.start);
    }
  }
  body.append("frames",JSON.stringify({y,frames}));
  body.append("overlay",new Blob(images),"layer.bin");
}
