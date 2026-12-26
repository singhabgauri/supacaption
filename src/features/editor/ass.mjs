import {normalizeStyle} from "./style.mjs";
function assColor(hex){
  return "&H00"+hex.slice(5,7)+hex.slice(3,5)+hex.slice(1,3);
}
function timestamp(seconds){
  const n=Math.round(seconds*100);
  const pad=v=>String(v).padStart(2,"0");
  return Math.floor(n/360000)+":"+pad(Math.floor(n/6000)%60)+":"+pad(Math.floor(n/100)%60)+"."+pad(n%100);
}

export function positionedSubtitles(rows,ratio,style){
  const s=normalizeStyle(style);
  const flags=[s.bold,s.italic,s.underline,s.strike].map(on=>on?-1:0).join(",");
  const width=Math.round(1000*ratio);
  const lines=["[Script Info]","ScriptType: v4.00+","PlayResX: "+width,"PlayResY: 1000","WrapStyle: 2",
    "ScaledBorderAndShadow: yes","[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    "Style: Default,"+s.font+",60,"+assColor(s.color)+",&H00FFFFFF,"+assColor(s.outline)+",&H00000000,"+flags+",100,100,0,0,1,3,0,5,0,0,0,1",
    "[Events]","Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"];
  let removed=0;
  for(const row of rows){
    if(row.cut){removed+=row.end-row.start;continue}
    if(!row.caption.trim())continue;
    const x=Math.round(width*row.x),y=Math.round(1000*row.y);
    const size=Math.max(1,Math.round(1140*row.size));
    const tags="{\\an5\\pos("+x+","+y+")\\fs"+size+"\\bord"+(size*s.stroke/100).toFixed(2)+"}";
    const text=row.caption.replace(/[{}]/g,"").replaceAll("\\","＼").replace(/\r?\n/g,"\\N");
    lines.push("Dialogue: 0,"+timestamp(row.start-removed)+","+timestamp(row.end-removed)+",Default,,0,0,0,,"+tags+text);
  }
  return lines.join("\n")+"\n";
}

