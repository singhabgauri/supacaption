import {writeLayers} from "./layers.mjs";
import {positionedSubtitles} from "@/features/editor/ass.mjs";
import {existsSync} from "node:fs";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {mkdtemp,rm,writeFile,readFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {exportSrt} from "@/features/editor/editor.mjs";

let busy=false;
const failure=(error,status=400)=>Response.json({error},{status});

export async function POST(request){
  const host=request.headers.get("host");
  if(!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ||
     request.headers.get("origin")!=="http://"+host)
    return failure("Use the local editor at http://127.0.0.1:3010.",403);
  if(busy)return failure("A local job is running. Try again shortly.",409);
  const size=Number(request.headers.get("content-length"));
  if(!size || size>256*1024*1024)return failure("Choose a video below 256 MB.",413);
  busy=true;
  let cwd;
  try{
    const data=await request.formData();
    const video=data.get("video");
    const action=data.get("action");
    if(!(video instanceof File) || !video.size || !["transcribe","export","listen"].includes(action))
      return failure("Select a video first.");
    cwd=await mkdtemp(path.join(tmpdir(),"supastudio-"));
    await writeFile(path.join(cwd,"source"),video.stream());
    if(action==="export" || action==="listen"){
      const noise=data.get("noise") ?? "off";
      if(!["off","light","balanced","strong","voice"].includes(noise))return failure("Unknown noise reduction level.");
      if(noise==="voice" && !existsSync(path.resolve("models/gtcrn_simple.onnx")))
        return failure("Voice isolation needs a one-time download. Run worker/setup_voice.py with the project Python.");
      if(noise!=="off")await writeFile(path.join(cwd,"noise.txt"),noise);
    }
    if(action==="export"){
      const rows=JSON.parse(data.get("rows"));
      const ratio=Number(data.get("portrait"));
      if(ratio>0 && ratio<1) await writeFile(path.join(cwd,"portrait"),String(ratio));
      let last=0;
      if(!Array.isArray(rows) || !rows.every(r=>{
        if(!Number.isFinite(r.start)||!Number.isFinite(r.end)||r.start<last||r.end<=r.start||
           typeof r.cut!=="boolean"||typeof r.caption!=="string")return false;
        last=r.end;return true;
      }))return failure("Invalid caption timing.");
      const kept=rows.filter(r=>!r.cut && r.caption.trim());
      if(!kept.length)return failure("Keep at least one caption.");
      const aspect=Number(data.get("aspect"));
      if(data.has("overlay")) await writeLayers(data,cwd);
      else if(aspect>0 && aspect<=100 && kept.every(r=>[r.x,r.y,r.size].every(v=>Number.isFinite(v)&&v>=0&&v<=1))){
        await writeFile(path.join(cwd,"captions.ass"),positionedSubtitles(rows,aspect,JSON.parse(data.get("style")||"{}")));
      }
      const cuts=rows.filter(r=>r.cut).map(r=>[r.start,r.end]);
      if(cuts.length>100)return failure("Export supports up to 100 cuts.");
      await writeFile(path.join(cwd,"cuts.json"),JSON.stringify(cuts));
      await writeFile(path.join(cwd,"captions.srt"),exportSrt(rows.filter(r=>r.cut||r.caption.trim())));
    }
    const python=process.platform==="win32" ? path.resolve(".venv",existsSync(".venv/python.exe")?"python.exe":"Scripts/python.exe") : path.resolve(".venv/bin/python");
    const {stdout}=await promisify(execFile)(python,[path.resolve("worker/media.py"),action],
      {cwd,windowsHide:true,timeout:1800000,maxBuffer:8000000});
    if(action==="transcribe"){
      const rows=JSON.parse(stdout);
      return rows.length?Response.json(rows):failure("No speech detected. Try importing an SRT.",422);
    }
    return new Response(await readFile(path.join(cwd,"edited.mp4")),{headers:{
      "Content-Type":"video/mp4","Cache-Control":"no-store",
      "Content-Disposition":'attachment; filename="edited.mp4"'
    }});
  }catch(e){
    console.error("Local media job failed",e.code,e.stderr?.slice(0,500));
    return failure(actionMessage(e),500);
  }finally{
    busy=false;
    if(cwd)await rm(cwd,{recursive:true,force:true,maxRetries:3});
  }
}

function actionMessage(e){
  if(e.code==="ENOENT")return "Local worker missing. Follow the setup steps in README.";
  if(e.killed)return "Processing timed out. Try a shorter clip.";
  return "Processing failed. Check the local worker setup and try an MP4 with audio.";
}






