import {writeFile} from "node:fs/promises";
import path from "node:path";

export async function writeLayers(data,cwd){
  const blob=data.get("overlay");
  const {y,frames}=JSON.parse(data.get("frames"));
  if(!Number.isInteger(y)||y<0||y>16384||!Array.isArray(frames)||!frames.length||frames.length>30000)
    throw Error("Invalid layer dimensions");
  const playlist=["ffconcat version 1.0"];
  let offset=0;
  for(const [i,{at,length}] of frames.entries()){
    if(!Number.isSafeInteger(at)||at<0||(i?at<=frames[i-1].at:at!==0)||
       !Number.isSafeInteger(length)||length<24||offset+length>blob.size)throw Error("Invalid layer frame");
    const bytes=Buffer.from(await blob.slice(offset,offset+length).arrayBuffer());
    if(bytes.readUInt32BE(0)!==0x89504e47||bytes.readUInt32BE(16)*bytes.readUInt32BE(20)>33554432)
      throw Error("Invalid caption image");
    const file="frame"+i+".png";
    await writeFile(path.join(cwd,file),bytes);
    playlist.push("file "+file,"option framerate 100");
    if(frames[i+1])playlist.push("duration "+((frames[i+1].at-at)/100).toFixed(2));
    offset+=length;
  }
  await writeFile(path.join(cwd,"layers.ffconcat"),playlist.join("\n")+"\n");
  await writeFile(path.join(cwd,"offset"),String(y));
}

