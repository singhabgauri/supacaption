import {useState} from "react";
import {fonts,validFont} from "./style.mjs";

export default function CaptionStyle({value,onChange,disabled,word,onReset,children}){
  const [available,setAvailable]=useState(fonts);
  const [message,setMessage]=useState("");
  const change=(key,v)=>onChange({...value,[key]:v});
  async function discover(){
    if(!window.queryLocalFonts){
      setMessage("Enter an installed font name below. This browser cannot list local fonts.");
      return;
    }
    try{
      const families=(await window.queryLocalFonts()).map(f=>f.family).filter(validFont);
      setAvailable([...new Set([...fonts,...families])].sort());
      setMessage("Installed fonts added to the list.");
    }catch{setMessage("Font access unavailable. Enter a font name manually.")}
  }
  const toggle=(key,title)=><label key={key}><input type="checkbox" checked={!!value[key]} onChange={e=>change(key,e.target.checked)}/>{title}</label>;
  const color=(key,title)=><label>{title}<input type="color" value={value[key]??value.color} onChange={e=>change(key,e.target.value)}/></label>;
  const slider=(key,title,min,max)=><label>{title}<input type="range" min={min} max={max} value={value[key]} onChange={e=>change(key,+e.target.value)}/>{value[key]}%</label>;
  return <fieldset className="typePanel" disabled={disabled}>
    <div><strong>Caption style</strong><button onClick={onReset}>Reset</button></div>
    {children}
    <label>Font family
      <select aria-label="Font family" value={value.font} style={{fontFamily:value.font}} onChange={e=>change("font",e.target.value)}>
        {available.map(f=><option key={f} style={{fontFamily:f}}>{f}</option>)}
      </select>
    </label>
    <button onClick={discover}>Show installed fonts</button>
    {message && <small role="status">{message}</small>}
    {message && available.length===fonts.length && <form onSubmit={e=>{
      e.preventDefault();
      const name=e.currentTarget.elements.family.value.trim();
      if(validFont(name)){setAvailable([...new Set([...available,name])]);change("font",name)}
    }}><input name="family" aria-label="Installed font name" placeholder="Installed font name"/><button>Apply</button></form>}
    <div>{[["bold","B"],["italic","I"],["underline","U"],["strike","S"]].map(([key,text])=>
      <button key={key} title={key} aria-label={key} className={key} aria-pressed={value[key]} onClick={()=>change(key,!value[key])}>{text}</button>)}</div>
    <div>{[["color","Text"],["outline","Outline"]].map(([key,label])=>
      <label key={key}><input type="color" value={value[key]} onChange={e=>change(key,e.target.value)}/>{label}</label>)}</div>
    {value.underline && <div>
      {color("underlineColor","Underline color")}
      <button disabled={!value.underlineColor} onClick={()=>change("underlineColor",null)}>Match text</button>
    </div>}
    <label>Size <input type="range" min="60" max="160" step="5" value={value.scale} onChange={e=>change("scale",+e.target.value)}/>{value.scale}%</label>
    <label>Outline width <input type="range" min="0" max="15" step=".5" value={value.stroke} onChange={e=>change("stroke",+e.target.value)}/>{value.stroke}%</label>
    <label>Background
      <select aria-label="Background" value={value.background} disabled={word && value.background==="caption"}
        onChange={e=>change("background",e.target.value)}>
        <option value="off">Off</option>
        <option value="active">Active word</option>
        {!word || value.background==="caption" ? <option value="caption">Entire caption</option> : null}
      </select>
    </label>
    {word && value.background==="caption" ? <small>Change the entire background under One caption or All captions.</small> :
      value.background!=="off" && <>
        {color("boxColor","Background color")}
        {slider("opacity","Opacity",0,100)}
        {slider("padding","Padding",0,50)}
        {slider("radius","Corner radius",0,50)}
      </>}
    <details open>
      <summary>Motion &amp; emphasis</summary>
      {!word && <label>Entrance<select aria-label="Entrance" value={value.animation} onChange={e=>change("animation",e.target.value)}>
        <option value="none">None</option><option value="pop">Pop</option><option value="fade">Fade in</option><option value="rise">Rise</option>
      </select></label>}
      {toggle("highlight","Highlight active word")}
      {value.highlight && color("activeColor","Active color")}
      {value.highlight && <small>The active color takes priority over the gradient while the word is spoken.</small>}
      {toggle("gradient","Gradient text")}
      {value.gradient && color("gradientEnd","Bottom color")}
    </details>
    <details>
      <summary>Effects</summary>
      {toggle("shadow","Drop shadow")}
      {toggle("glow","Glow")}
      {value.glow && color("effectColor","Glow color")}
    </details>
    <details>
      <summary>Spacing &amp; alignment</summary>
      {slider("tracking","Letter spacing",-4,25)}
      {!word && <>
        {slider("leading","Line spacing",100,200)}
        <div>{["left","center","right"].map(key=><button key={key} aria-pressed={value.align===key} onClick={()=>change("align",key)}>{key}</button>)}</div>
      </>}
    </details>
  </fieldset>
}



