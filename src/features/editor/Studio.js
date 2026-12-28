"use client";
import {useMemo,useEffect,useRef,useState} from "react";
import {insertEmoji,presentationRows,captionSteps,parseSrt,editedTime,skipCuts,exportSrt} from "./editor.mjs";
import "./studio.css";
import CaptionStyle from "./CaptionStyle";
import {defaults} from "./style.mjs";
import CaptionBox from "./CaptionBox";
import {defaultPosition} from "./layout.mjs";
import {buildScenes} from "./scenes.mjs";
import {addOverlays} from "./overlays.mjs";

const emojis="😀 😂 😍 😎 😭 🤩 😅 🤔 🥳 😮 🔥 🚀 🎉 💯 ✨ ⭐ ❤️ 💡 👏 👍".split(" ");

function clock(t) {
  return Math.floor(t/60)+":"+String(Math.floor(t%60)).padStart(2,"0");
}

export default function Studio(){
  const player=useRef(null);
  const stage=useRef(null);
  const [fullscreen,setFullscreen]=useState(false);
  useEffect(()=>{
    const update=()=>setFullscreen(document.fullscreenElement===stage.current);
    document.addEventListener("fullscreenchange",update);
    return ()=>document.removeEventListener("fullscreenchange",update);
  },[]);
  const [source,setSource]=useState("");
  const [name,setName]=useState("");
  const [rows,setRows]=useState([]);
  const [pickerRow,setPickerRow]=useState(null);
  const caret=useRef({});
  function addEmoji(row,i,emoji){
    const field=document.getElementById("caption-"+i);
    const pos=caret.current[i] ?? row.caption.length;
    setRows(rows.map(x=>x===row?insertEmoji(row,pos,emoji):x));
    setPickerRow(null);
    requestAnimationFrame(()=>{
      field.focus();
      field.setSelectionRange(pos+emoji.length,pos+emoji.length);
    });
  }
  const [time,setTime]=useState(0);
  const [duration,setDuration]=useState(0);
  const [error,setError]=useState("");
  const [preview,setPreview]=useState(true);
  const [outputCache,setOutputCache]=useState(null);
  const [noise,setNoise]=useState("off");
  const [cleanSource,setCleanSource]=useState("");
  const [compareOriginal,setCompareOriginal]=useState(false);
  const resume=useRef(null);
  useEffect(()=>()=>{if(cleanSource)URL.revokeObjectURL(cleanSource)},[cleanSource]);
  function rememberPlayback(){
    const video=player.current;
    if(!video)return;
    resume.current={time:video.currentTime,play:!video.paused};
    video.pause();
  }
  async function changeNoise(level){
    backToEditor();
    setError("");
    if(level==="off"){
      if(!compareOriginal)rememberPlayback();
      setCleanSource("");setCompareOriginal(false);setNoise(level);
      return;
    }
    const body=new FormData();
    body.append("video",fileRef.current);
    body.append("action","listen");
    body.append("noise",level);
    setJob("listen");
    try{
      const response=await fetch("/api/media",{method:"POST",body});
      if(!response.ok)throw Error((await response.json()).error);
      const url=URL.createObjectURL(await response.blob());
      rememberPlayback();
      setCleanSource(url);setCompareOriginal(false);setNoise(level);
    }catch(e){setError(e.message)}
    finally{setJob("")}
  }
  const [ratio,setRatio]=useState(null);
  const portrait=ratio>0 && ratio<1;
  const [mode,setMode]=useState("words");
  const [settings,setStyle]=useState(defaults);
  const style=useMemo(()=>({...defaults,...settings}),[settings]);
  const [scope,setScope]=useState("all");
  const [selected,setSelected]=useState(0);
  const [word,setWord]=useState(0);
  const target=rows[selected];
  const words=target?.caption.trim().split(/\s+/).filter(Boolean) || [];
  const wordIndex=Math.min(word,Math.max(0,words.length-1));
  const local=scope!=="all" && target;
  const individual=scope==="word" && local && words.length>0;
  const applied=local?{...style,...target.appearance,...(individual?target.wordStyles?.[wordIndex]:{})}:style;
  if(individual && (target.appearance?.background ?? style.background)==="caption") applied.background="caption";
  function updateStyle(next){
    if(next && Object.keys(next).every(key=>next[key]===applied[key]))return;
    if(!local){setStyle(next || defaults);return}
    const patch=next?Object.fromEntries(Object.entries(next).filter(([k,v])=>v!==applied[k])):{};
    setRows(rows.map((row,i)=>{
      if(i!==selected)return row;
      if(!individual)return {...row,appearance:next?{...row.appearance,...patch}:{}};
      const overrides={...row.wordStyles};
      if(next)overrides[wordIndex]={...overrides[wordIndex],...patch};
      else delete overrides[wordIndex];
      return {...row,wordStyles:overrides};
    }));
  }
  function selectTarget(i,index,level){
    setSelected(i);setWord(index);setScope(level);
    if(level==="all" || !rows[i] || !player.current)return;
    backToEditor();
    player.current.pause();
    if(rows[i].cut)setPreview(false);
    const units=presentationRows([{...rows[i],cut:false}],"single");
    const unit=units[level==="word"?index:units.length-1] || rows[i];
    player.current.currentTime=unit.start+(unit.end-unit.start)*.8;
  }
  const {scenes:layout,subtitles:displayRows}=useMemo(()=>ratio?
    buildScenes(rows,ratio,mode,style):{scenes:[],subtitles:[]},[rows,ratio,mode,style]);
  const [viewOutput,setShowOutput]=useState(false);
  const [position,setPosition]=useState(defaultPosition);
  const rendered=outputCache?.layout===layout && outputCache.position===position && outputCache.source===source && outputCache.noise===noise
    ? outputCache.url : "";
  const showOutput=viewOutput && !!rendered;
  const [placing,setPlacing]=useState(false);
  const positionRef=useRef(position);
  useEffect(()=>{positionRef.current=position},[position]);

  const visible=layout.find(c=>(!preview || !c.cut) && c.start<=time && c.end>time && c.caption.trim())
    || (placing && layout.find(c=>!c.cut && c.caption.trim()));

  const outputPlayer=useRef(null);
  useEffect(()=>()=>{if(rendered) URL.revokeObjectURL(rendered)},[rendered]);
  useEffect(()=>()=>{if(source) URL.revokeObjectURL(source)},[source]);

  useEffect(()=>{
    const video=player.current;
    if(!video || !displayRows.length) return;
    const track=Array.from(video.textTracks).find(t=>t.label==="SupaStudio") || video.addTextTrack("captions","SupaStudio");
    const fullscreen=()=>{
      const enabled=document.fullscreenElement===video;
      if(enabled){
        for(const cue of Array.from(track.cues || [])){
          cue.position=positionRef.current.x*100;
          cue.positionAlign="center";
          cue.line=Math.max(0,positionRef.current.y*100-4);
        }
      }
      track.mode=enabled?"showing":"hidden";
    };
    fullscreen();
    document.addEventListener("fullscreenchange",fullscreen);
    for(const row of displayRows){
      if(preview && row.cut) continue;
      for(const step of captionSteps(row)){
        if(!step.caption.trim()) continue;
        const text=step.caption.replaceAll("&","&amp;").replaceAll("<","&lt;");
        const cue=new VTTCue(step.start,step.end,text);
        cue.snapToLines=false;
        cue.line=80;
        track.addCue(cue);
      }
    }
    return ()=>{
      document.removeEventListener("fullscreenchange",fullscreen);
      track.mode="hidden";
      for(const cue of Array.from(track.cues || [])) track.removeCue(cue);
      track.mode="disabled";
    };
  },[source,rows,preview,displayRows]);

  useEffect(()=>{
    const video=player.current;
    if(!video) return;
    let id;
    function tick(){
      const t=video.currentTime;
      const next=preview ? skipCuts(rows,t) : t;
      if(next>t && !video.paused && !video.seeking) video.currentTime=next;
      setTime(video.currentTime);
      id=requestAnimationFrame(tick);
    }
    id=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(id);
  },[source,rows,preview]);

  const fileRef=useRef(null);
  const [job,setJob]=useState("");
  function download(url){
    const link=document.createElement("a");
    link.href=url;
    link.download="captioned.mp4";
    link.click();
  }
  async function processVideo(action,saveFile=false){
    if(action==="export"){
      setPlacing(false);
      player.current?.pause();
      if(rendered){
        setShowOutput(true);
        if(saveFile)download(rendered);
        return;
      }
    }
    setJob(action); setError("");
    const body=new FormData();
    body.append("video",fileRef.current);
    body.append("action",action);
    try{
      if(action==="export"){
        body.append("noise",noise);
        body.append("rows",JSON.stringify(rows.map(({caption,start,end,cut})=>({caption,start,end,cut}))));
        await addOverlays(body,layout,rows,position,player.current);
      }
      const response=await fetch("/api/media",{method:"POST",body});
      if(!response.ok)throw Error((await response.json()).error);
      if(action==="transcribe"){
        const captions=await response.json();
        setRows(captions);
        if(player.current?.paused && player.current.readyState>=1)
          player.current.currentTime=captions[0].start+0.01;
        setPreview(true);
      }else{
        const url=URL.createObjectURL(await response.blob());
        setOutputCache({url,layout,position,source,noise});
        setShowOutput(true);
        if(saveFile)download(url);
      }
    }catch(e){setError(e.message)}
    finally{setJob("")}
  }
  function pickVideo(file){
    setPickerRow(null); caret.current={}; setScope("all"); setSelected(0);setWord(0);
    setRatio(null);
    setNoise("off");
    setCleanSource("");setCompareOriginal(false);resume.current=null;
    setPlacing(false);
    setPosition(defaultPosition);
    fileRef.current=file;
    processVideo("transcribe");
    setName(file.name);
    setSource(URL.createObjectURL(file));
    setRows([]); setDuration(0); setTime(0); setError("");
  }
  async function loadSrt(file){
    const video=player.current;
    try{
      const parsed=parseSrt(await file.text(),duration);
      if(player.current!==video)return;
      video.pause(); video.currentTime=0;
      setPickerRow(null); caret.current={}; setScope("all"); setSelected(0);setWord(0);
      setRows(parsed); setError("");
    }catch(e){setError(e.message)}
  }
  function save(){
    const a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob([exportSrt(displayRows)],{type:"text/plain;charset=utf-8"}));
    a.download="edited.srt"; a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  }
  const active=rows.find(r=>time>=r.start && time<r.end);
  const output=editedTime(rows,duration);
  const canRender=!!ratio && !job && rows.some(r=>!r.cut && r.caption.trim());
  function backToEditor(){
    outputPlayer.current?.pause();
    setShowOutput(false);
  }
  function picker(label,accept,onPick,disabled=false){
    return <label className="pick">{label}<input type="file" accept={accept} disabled={disabled || !!job}
      onChange={e=>{const file=e.target.files[0];e.target.value="";if(file)onPick(file)}}/></label>
  }
  return <main className="studio">
    <header><strong><b>◩</b> SupaStudio</strong>
      {picker("Open video","video/*",pickVideo)}
      <button disabled={!rows.some(r=>!r.cut)} onClick={save}>Save SRT ↓</button>
      <button disabled={!canRender || showOutput} onClick={()=>processVideo("export")}>Preview MP4</button>
      <button className="accent" disabled={!canRender} onClick={()=>processVideo("export",true)}>Export MP4 ↓</button>
    </header>
    {job && <p role="status">{job==="export"?"Rendering edited MP4…":job==="listen"?"Preparing processed audio…":"Transcribing speech locally… You can play the video while you wait."}</p>}
    {error && <p role="alert">{error}</p>}
    <section>
      <article aria-label="Transcript">
        <div className="bar"><span>Transcript</span>{picker("Import SRT",".srt",loadSrt,!duration)}</div>
        {!rows.length && <div className="hint"><b>01</b> Open a local video<br/><b>02</b> Wait for captions or import SRT<br/><b>03</b> Cut lines and play the edit</div>}
        {rows.map((r,i)=><div className={"cue "+(r.cut?"removed ":"")+(active===r?"current":"")} key={i}>
          <button onClick={()=>{backToEditor();if(r.cut)setPreview(false);player.current.currentTime=r.start}}>{clock(r.start)} ▶</button>
          <input id={"caption-"+i} aria-label={"Caption "+(i+1)} disabled={r.cut || !!job} value={r.caption}
            onSelect={e=>{caret.current[i]=e.target.selectionStart}}
            onChange={e=>setRows(rows.map(x=>x===r?{...x,caption:e.target.value}:x))}/>
          <button disabled={r.cut || !!job} title="Insert emoji" aria-label={"Insert emoji in caption "+(i+1)}
            aria-expanded={pickerRow===i && !r.cut} onClick={()=>setPickerRow(pickerRow===i?null:i)}>😀</button>
          <button disabled={!!job} onClick={()=>setRows(rows.map(x=>x===r?{...x,cut:!x.cut}:x))}>{r.cut?"Restore":"Cut"}</button>
          {pickerRow===i && !r.cut && !job && <div className="emojiPicker" role="group" aria-label="Caption emoji"
            onKeyDown={e=>{if(e.key==="Escape")setPickerRow(null)}}>
            {emojis.map(emoji=><button key={emoji} onClick={()=>addEmoji(r,i,emoji)}>{emoji}</button>)}
            <small>Check Preview MP4 for the final look.</small>
          </div>}
        </div>)}
      </article>
      <aside className="viewer" aria-label="Video preview">
        <div className="bar"><span>{showOutput?"Final MP4 · "+name:name||"Preview"}</span>
          {showOutput ? <button onClick={backToEditor}>Back to editor</button> :
          <button onClick={()=>setPreview(!preview)}>{preview?"Edited":"Original"} ▾</button>}</div>
        <div ref={stage} className="stage">
        <div className="screen" style={ratio?{aspectRatio:String(ratio),width:"min(100%, "+(ratio*(fullscreen?100:55))+"vh)", "--caption-size":portrait?"7.5cqw":"6.6cqh"}:undefined}>
          {showOutput && <video ref={outputPlayer} src={rendered} controls playsInline/>}
          {source ? <video style={{
            "--cue-color":style.color,"--cue-font":'"'+style.font+'", sans-serif',
            "--cue-weight":style.bold?700:400,"--cue-style":style.italic?"italic":"normal",
            "--cue-size":"min("+(6.6*style.scale/100)+"vh,"+((portrait?7.5:6.6/(ratio||1))*style.scale/100)+"vw)",
            "--cue-decoration":[style.underline?"underline":"",style.strike?"line-through":""].join(" ").trim()||"none",
            "--cue-shadow":style.stroke?Array.from({length:12},(_,i)=>{
              const a=i*Math.PI/6,r=style.stroke/100;
              return Math.cos(a)*r+"em "+Math.sin(a)*r+"em 0 "+style.outline;
            }).join(","):"none"
          }} controlsList="nofullscreen" hidden={showOutput} key={source} ref={player} src={cleanSource && !compareOriginal ? cleanSource : source} controls={!placing} playsInline
            onLoadedMetadata={({target:v})=>{
              setDuration(v.duration);setRatio(v.videoWidth/v.videoHeight);
              const saved=resume.current;
              resume.current=null;
              if(saved){
                v.currentTime=Math.min(v.duration,saved.time);
                if(saved.play)v.play().catch(()=>{});
              }
            }}
            onError={()=>{
              if(cleanSource && !compareOriginal)setCompareOriginal(true);
              setError("Cannot play this file. Try an H.264 MP4.");
            }}/> :
            <div><b>▶</b><h1>Cut video by editing text.</h1><p>Your files stay on this device.</p>{picker("Choose a video","video/*",pickVideo)}</div>}
          {!showOutput && visible && <CaptionBox time={time} cue={visible} position={position} move={setPosition} editing={placing}/>}
        </div>
        {fullscreen && <button className="exitStage" onClick={()=>document.exitFullscreen()}>Exit fullscreen</button>}
        </div>
        {!showOutput && canRender && <div className="placement">
          <button onClick={()=>stage.current.requestFullscreen().catch(()=>setError("Fullscreen unavailable in this browser."))}>Fullscreen</button>
        </div>}
        {placing && !showOutput && <p>Drag the box to place all captions. Use arrow keys for small adjustments.</p>}
        {showOutput ? <p>Export MP4 downloads this exact file. Editing the transcript or cuts resets this preview.</p> : <>
        <div className="bar">Source {clock(time)} / {clock(duration)} <b>Edited length {clock(output)}</b></div>
        <div className="track">{rows.map((r,i)=><button key={i} title={r.caption} aria-label={"Seek to caption "+(i+1)} onClick={()=>player.current.currentTime=r.start}
          style={{left:r.start/duration*100+"%",width:(r.end-r.start)/duration*100+"%",background:r.cut?"#623843":"#7392ff"}}/>)}
          <i style={{left:(duration?time/duration*100:0)+"%"}}/></div>
        <p>Choose Preview MP4 to see the exact burned-in captions and cuts.</p>
        </>}
      </aside>
      <aside className="tools" aria-label="Editing tools">
        <div className="bar"><span>Editing tools</span></div>
        <label className="noiseControl">Noise reduction
          <select aria-label="Noise reduction" disabled={!!job || !source} value={noise}
            onChange={e=>changeNoise(e.target.value)}>
            <option value="off">Off</option>
            <option value="light">Light</option>
            <option value="balanced">Balanced</option>
            <option value="strong">Strong</option>
            <option value="voice">Voice isolation</option>
          </select>
        </label>
        {cleanSource && !showOutput && <div className="captionMode" style={{gridTemplateColumns:"1fr 1fr"}} role="group" aria-label="Compare audio">
          {[true,false].map(original=><button key={String(original)} disabled={!!job} aria-pressed={compareOriginal===original}
            onClick={()=>{if(original!==compareOriginal){rememberPlayback();setCompareOriginal(original)}}}>
            {original?"Original audio":"Processed audio"}
          </button>)}
        </div>}
        <p>{job==="listen"?"Preparing audio. The current track stays active until ready.":noise==="off"?"Try Voice isolation for speech with distracting background sounds.":
          compareOriginal && !showOutput?"Listening to original audio. Export uses processed audio.":"Processed audio is active in playback and export."}
          {noise==="strong" && " Strong filtering can soften voices."}
          {noise==="voice" && " Local AI isolates speech in mono. Music and other sounds may be suppressed."}</p>
        <h2>Caption display</h2>
        <div className="captionMode" role="group" aria-label="Caption display">
          <button disabled={job==="export"} aria-pressed={mode==="words"} onClick={()=>setMode("words")}>Word by word</button>
          <button disabled={job==="export"} aria-pressed={mode==="single"} onClick={()=>setMode("single")}>Single word</button>
          <button disabled={job==="export"} aria-pressed={mode==="subtitles"} onClick={()=>setMode("subtitles")}>Movie subtitles</button>
        </div>
        <p>{mode==="subtitles" ? "Show each full phrase as soon as it starts." :
            mode==="single" ? "Show only the current word. Timing is estimated when word timestamps are missing." :
          rows.length && !rows.some(r=>r.tokens?.length) ? "Imported SRT files use their own cue timing." :
          "Reveal words as they’re spoken."}</p>
        {!showOutput && canRender && <div className="placement">
          <button className={placing?"accent":""} onClick={()=>{player.current.pause();setPlacing(!placing)}}>
            {placing?"Done":"Move captions"}
          </button>
          <button onClick={()=>setPosition(defaultPosition)}>Reset position</button>
        </div>}
        <CaptionStyle value={applied} onChange={updateStyle} onReset={()=>updateStyle(null)} disabled={job==="export"} word={!!individual}>
          <div className="scope">
            <label>Apply to<select aria-label="Apply to" value={scope} onChange={e=>selectTarget(selected,wordIndex,e.target.value)}>
              <option value="all">All captions</option>
              <option disabled={!rows.length} value="caption">One caption</option>
              <option disabled={!rows.length} value="word">One word</option>
            </select></label>
            {local && <label>Caption<select aria-label="Caption" value={selected} onChange={e=>selectTarget(+e.target.value,0,scope)}>
              {rows.map((r,i)=><option key={i} value={i}>{i+1}. {r.caption.slice(0,42)}</option>)}
            </select></label>}
            {individual && <label>Word<select aria-label="Word" value={wordIndex} onChange={e=>selectTarget(selected,+e.target.value,scope)}>
              {words.map((text,i)=><option key={i} value={i}>{i+1}. {text}</option>)}
            </select></label>}
            {local && <small>Reset restores inherited styling for this selection.</small>}
          </div>
        </CaptionStyle>
      </aside>
    </section>
  </main>
}















