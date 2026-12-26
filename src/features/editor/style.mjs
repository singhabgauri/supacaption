export const defaults={
  background:"off",underlineColor:null,
  animation:"none",highlight:false,activeColor:"#ffdc36",gradient:false,gradientEnd:"#9a72ff",
  boxColor:"#161323",opacity:85,padding:20,radius:25,shadow:false,glow:false,
  effectColor:"#855cff",tracking:0,leading:120,align:"center",font:"Arial",color:"#ffffff",outline:"#000000",stroke:7.5,scale:100,bold:true,italic:false,underline:false,strike:false};
export const fonts=["Arial","Arial Narrow","Bahnschrift","Calibri","Cambria","Comic Sans MS","Consolas","Courier New","Georgia","Impact","Palatino Linotype","Segoe Print","Segoe Script","Segoe UI","Tahoma","Times New Roman","Trebuchet MS","Verdana"];
export function validFont(name){
  return typeof name==="string" && /^[\p{L}\p{M}\p{N} ._()+&'-]{1,100}$/u.test(name);
}
export function normalizeStyle(raw){
  const result={...defaults};
  for(const key of ["bold","italic","underline","strike"])
    if(typeof raw?.[key]==="boolean")result[key]=raw[key];
  for(const key of ["color","outline"])
    if(typeof raw?.[key]==="string" && /^#[0-9a-f]{6}$/i.test(raw[key]))result[key]=raw[key];
  if(validFont(raw?.font)) result.font=raw.font;
  if(Number.isFinite(raw?.stroke))result.stroke=Math.max(0,Math.min(15,raw.stroke));
  if(Number.isFinite(raw?.scale))result.scale=Math.max(60,Math.min(160,raw.scale));
  return result;
}
export function canvasFont(s){
  return (s.italic?"italic ":"")+(s.bold?"bold ":"")+'100px "'+s.font+'", sans-serif';
}
export function cssStyle(s){
  return {fontFamily:'"'+s.font+'", sans-serif',color:s.color,fontWeight:s.bold?700:400,
    fontStyle:s.italic?"italic":"normal",textDecoration:[s.underline?"underline":"",s.strike?"line-through":""].join(" ").trim()||"none",
    WebkitTextStroke:(s.stroke*2/100)+"em "+s.outline,paintOrder:"stroke fill",textShadow:"none"};
}


