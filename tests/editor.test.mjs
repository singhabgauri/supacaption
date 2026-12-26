import test from "node:test";
test("single word replaces prior words and preserves timing after cuts",()=>{
  const rows=[{start:0,end:1,cut:true,caption:"Before"},
    {start:1,end:3,cut:false,caption:"Go🚀 now!",tokens:[{start:1,text:" Go🚀"},{start:1.35,text:" now!"}]}];
  for(const measure of [undefined,s=>s.length]){
    const cues=parseSrt(exportSrt(presentationRows(rows,"single",measure)),2);
    assert.deepEqual(cues.map(c=>[c.caption,c.start,c.end]),[["Go🚀",0,.35],["now!",.35,2]]);
  }
});
test("single word divides untimed words across an imported cue",()=>{
  const cues=presentationRows([{start:1,end:5,caption:"One two",cut:false}],"single");
  assert.deepEqual(cues.map(c=>[c.caption,c.start,c.end]),[["One",1,3],["two",3,5]]);
});
import assert from "node:assert/strict";
import {presentationRows,insertEmoji,captionSteps,reelRows,parseSrt,editedTime,skipCuts,exportSrt} from "../src/features/editor/editor.mjs";
const text="1\r\n00:00:01,000 --> 00:00:02,500\r\nFirst\r\n\r\n2\r\n00:00:02,500 --> 00:00:03,000\r\nSecond\r\n\r\n3\r\n00:00:04,000 --> 00:00:05,000\r\nThird";
test("round trip",()=>assert.equal(exportSrt(parseSrt(text,6)),text));
test("adjacent cuts preserve gaps and retime export",()=>{
  const rows=parseSrt(text,6);
  rows[0].cut=rows[1].cut=true;
  assert.equal(skipCuts(rows,1),3);
  assert.equal(editedTime(rows,6),4);
  assert.equal(exportSrt(rows),"1\r\n00:00:02,000 --> 00:00:03,000\r\nThird");
});
test("invalid times",()=>{
  assert.throws(()=>parseSrt(text,4));
  assert.throws(()=>parseSrt(text.replace("04,000","02,700"),6));
});
test("word reveals remain on the audio clock after a cut",()=>{
  const cue={start:3,end:5,caption:"Good morning",tokens:[{start:3,text:" Good"},{start:3.45,text:" morning"}]};
  const steps=parseSrt(exportSrt([{start:0,end:2,cut:true},cue]),3);
  assert.deepEqual(steps.map(s=>[s.start,s.end,s.caption]),[[1,1.45,"Good"],[1.45,3,"Good morning"]]);
  assert.equal(parseSrt(exportSrt([{...cue,caption:"Great morning"}]),5)[0].caption,"Great");
});

test("reels page long subtitles without dropping words",()=>{
  const caption="this is a long caption that needs more than two lines";
  const pages=reelRows([{start:1,end:7,caption}],s=>s.length);
  assert.ok(pages.length>1);
  assert.ok(pages.every(p=>p.caption.split("\n").length<=2));
  assert.equal(pages.map(p=>p.caption).join(" ").replaceAll("\n"," "),caption);
  assert.equal(pages.at(-1).end,7);
});
test("third line starts a new reel page at the word boundary",()=>{
  const tokens=["Wonderful"," captions"," continue"].map((text,start)=>({start,text}));
  const pages=reelRows([{start:0,end:3,caption:"Wonderful captions continue",tokens}],s=>s.length);
  assert.deepEqual(pages.map(p=>p.caption),["Wonderful","Wonderful\ncaptions","continue"]);
  assert.equal(pages[2].start,2);
});

test("emoji insertion retains spoken timing, export and reel layout",()=>{
  const row={start:0,end:2,cut:false,caption:"Go now",tokens:[{start:0,text:" Go"},{start:1,text:" now"}]};
  const edited=insertEmoji(row,2,"🚀");
  assert.deepEqual(captionSteps(edited).map(s=>[s.start,s.caption]),[[0,"Go🚀"],[1,"Go🚀 now"]]);
  assert.match(exportSrt(reelRows([edited],s=>s.length)),/Go🚀 now/);
  assert.equal(insertEmoji({caption:"Hi"},2,"❤️").caption,"Hi❤️");
});

test("movie subtitles show whole phrases and switching back preserves word times",()=>{
  const tokens=["Wonderful"," captions"," continue"].map((text,i)=>({start:i+1,text}));
  const rows=[{start:0,end:1,cut:true,caption:"Cut"},{start:1,end:4,caption:"Wonderful captions continue",tokens,cut:false}];
  const movie=presentationRows(rows,"subtitles");
  assert.deepEqual(parseSrt(exportSrt(movie),3),[{start:0,end:3,caption:rows[1].caption,cut:false}]);
  const reel=presentationRows(rows,"subtitles",s=>s.length);
  assert.deepEqual(reel.slice(1).map(r=>[r.start,r.end,r.caption]),[[1,3,"Wonderful\ncaptions"],[3,4,"continue"]]);
  assert.equal(parseSrt(exportSrt(presentationRows(rows,"words")),3).length,3);
});
import {placeCaption} from "../src/features/editor/layout.mjs";
import {positionedSubtitles} from "../src/features/editor/ass.mjs";
test("position respects edges and exports the selected center after cuts",()=>{
  assert.deepEqual(placeCaption({x:0,y:1},.5,.2),{x:.275,y:.875});
  const ass=positionedSubtitles([{cut:true,start:0,end:1},{start:1,end:3,x:.3,y:.2,size:.04,caption:"Hello"}],.56);
  assert.ok(ass.includes("0:00:00.00,0:00:02.00"));
  assert.ok(ass.includes("\\pos(168,200)"));
});
test("styled captions preserve color order, font, emphasis and outline",()=>{
  const ass=positionedSubtitles([{caption:"Test",x:.5,y:.5,start:0,end:1,size:.05}],1,
    {font:"Georgia",color:"#ffff00",outline:"#123456",italic:true,stroke:0});
  assert.ok(ass.includes("Georgia,60,&H0000ffff,&H00FFFFFF,&H00563412,&H00000000,-1,-1"));
  assert.ok(ass.includes("bord0.00"));
});
import {timedRuns} from "../src/features/editor/scenes.mjs";
import {defaults} from "../src/features/editor/style.mjs";

test("movie highlights follow timestamps and inherit caption and word overrides",()=>{
  const row={start:1,end:4,caption:"Go now",tokens:[{text:" Go",start:1},{text:" now",start:2.4}],
    appearance:{italic:true},wordStyles:{1:{color:"#abcdef"}}};
  const runs=timedRuns(row,"subtitles",null,{...defaults,highlight:true});
  assert.deepEqual(runs.map(r=>[r.start,r.end,r.active]),[[1,2.4,0],[2.4,4,1]]);
  assert.equal(runs[1].entry,1);
  assert.equal(runs[1].parts[0].style.color,defaults.color);
  assert.equal(runs[1].parts[1].style.color,"#abcdef");
  assert.ok(runs[1].parts.every(p=>p.style.italic));
});
test("single word styling uses the selected occurrence of repeated words",()=>{
  const row={start:0,end:2,caption:"Hi Hi",wordStyles:{1:{glow:true}}};
  const runs=timedRuns(row,"single",null,defaults);
  assert.deepEqual(runs.map(r=>r.parts[0].style.glow),[false,true]);
});
test("active background alone follows speech while text color stays unchanged",()=>{
  const row={start:0,end:2,caption:"Go now",tokens:[{text:"Go",start:0},{text:" now",start:.65}]};
  const runs=timedRuns(row,"subtitles",null,{...defaults,background:"active"});
  assert.deepEqual(runs.map(r=>[r.start,r.active]),[[0,0],[.65,1]]);
  assert.equal(runs[1].parts[1].style.highlight,false);
});

test("entire caption background takes precedence over a local word highlight",()=>{
  const row={start:0,end:2,caption:"Go now",wordStyles:{0:{background:"active"}}};
  assert.equal(timedRuns(row,"subtitles",null,{...defaults,background:"caption"}).length,1);
  assert.equal(timedRuns(row,"subtitles",null,defaults).length,2);
});
