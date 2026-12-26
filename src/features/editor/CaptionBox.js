"use client";
import {useRef,useLayoutEffect} from "react";
import {paint} from "./scenes.mjs";
import {placeCaption} from "./layout.mjs";

export default function CaptionBox({cue,position,move,editing,time}){
  const drag=useRef(null);
  const canvas=useRef(null);
  const paintTime=editing || cue.base.animation==="none" ? cue.until : Math.min(time,cue.entry+.22);
  useLayoutEffect(()=>{
    const layer=canvas.current;
    const pixels=Math.min(1440,2048/(cue.rawWidth*cue.fit));
    layer.width=Math.ceil(cue.rawWidth*cue.fit*pixels);
    layer.height=Math.ceil(cue.height*pixels);
    paint(layer.getContext("2d"),cue,paintTime,pixels);
  },[cue,paintTime]);
  const {x,y}=placeCaption(position,cue.width,cue.height);
  function start(e){
    if(!editing || e.button!==0)return;
    const box=e.currentTarget;
    const bounds=box.parentElement.getBoundingClientRect();
    drag.current={dx:e.clientX-x*bounds.width,dy:e.clientY-y*bounds.height,bounds};
    box.setPointerCapture(e.pointerId);
    box.focus();
  }
  function update(e){
    if(!drag.current || !editing)return;
    const {dx,dy,bounds}=drag.current;
    move(placeCaption({x:(e.clientX-dx)/bounds.width,y:(e.clientY-dy)/bounds.height},cue.width,cue.height));
  }
  function nudge(e){
    const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if(!delta)return;
    e.preventDefault();
    const step=e.shiftKey ? .05 : .005;
    move(placeCaption({x:x+delta[0]*step,y:y+delta[1]*step},cue.width,cue.height));
  }
  return <div className={"captionBox"+(editing?" movable":"")} role={editing?"button":undefined}
    tabIndex={editing?0:undefined} aria-label={editing?"Drag captions or use arrow keys":undefined}
    onKeyDown={nudge} onPointerDown={start} onPointerMove={update} onLostPointerCapture={()=>{drag.current=null}}
    style={{left:x*100+"%",top:y*100+"%",width:cue.width*100+"%",height:cue.height*100+"%"}}><canvas ref={canvas} aria-label={cue.caption}/></div>
}





