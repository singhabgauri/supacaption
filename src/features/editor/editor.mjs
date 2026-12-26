function seconds(time) {
  const [h,m,s] = time.replace(",",".").split(":").map(Number);
  return h*3600+m*60+s;
}

export function parseSrt(text, duration) {
  let last = 0;
  return text.trim().split(/\r?\n\s*\r?\n/).map(block => {
    const lines = block.split(/\r?\n/);
    if (/^\d+$/.test(lines[0].trim())) lines.shift();
    const match = lines.shift()?.trim().match(/^(\d+:[0-5]\d:[0-5]\d[,.]\d{3})\s*-->\s*(\d+:[0-5]\d:[0-5]\d[,.]\d{3})$/);
    const caption = lines.join(" ").trim();
    if (!match || !caption) throw Error("Use an SRT file with timestamped captions.");
    const start = seconds(match[1]), end = seconds(match[2]);
    if (start < last || end <= start || end > duration + 0.05 || start >= duration)
      throw Error("Check for overlapping captions or timestamps outside this video.");
    last = end;
    return {start,end: Math.min(end,duration),caption,cut:false};
  });
}

export function editedTime(rows, time) {
  return rows.reduce((t,r) => r.cut ? t - Math.max(0,Math.min(time,r.end)-r.start) : t,time);
}

export function skipCuts(rows,time) {
  for (const r of rows) if (r.cut && time >= r.start && time < r.end) time = r.end;
  return time;
}

function stamp(time) {
  const ms = Math.round(time*1000);
  return [Math.floor(ms/3600000),Math.floor(ms/60000)%60,Math.floor(ms/1000)%60]
    .map(x=>String(x).padStart(2,"0")).join(":")+","+String(ms%1000).padStart(3,"0");
}

// Imported subtitles have cue timing only. Keep replacements on the original
// word boundaries when the editor changes spelling without adding words.
export function insertEmoji(row, index, emoji) {
  const caption = row.caption.slice(0,index)+emoji+row.caption.slice(index);
  const raw = row.tokens?.map(t=>t.text).join("");
  if (raw?.trim() !== row.caption) return {...row, caption};
  // Attach the symbol to the spoken word so it doesn't consume a timestamp.
  const position = index + raw.length - raw.trimStart().length;
  let offset = 0;
  let inserted = false;
  const tokens = row.tokens.map(token=>{
    const local = position-offset;
    offset += token.text.length;
    if (inserted || local>token.text.length) return token;
    inserted = true;
    return {...token,text:token.text.slice(0,local)+emoji+token.text.slice(local)};
  });
  return {...row,caption,tokens};
}

export function captionSteps(row) {
  const whole = [{start:row.start, end:row.end, caption:row.caption}];
  if (!row.tokens?.length) return whole;
  let tokens = row.tokens;
  if (tokens.map(t=>t.text).join("").trim() !== row.caption) {
    const words = row.caption.trim().split(/\s+/);
    if (words.length !== tokens.length) return whole;
    tokens = tokens.map((t,i)=>({...t,text:" "+words[i]}));
  }
  const steps = [];
  let caption = "";
  for (const token of tokens) {
    if (!Number.isFinite(token.start)) return whole;
    const last = steps.at(-1);
    const start = Math.max(row.start,token.start);
    caption += token.text;
    if (last && (start <= last.start || start >= row.end)) {
      last.caption = caption.trim();
      continue;
    }
    if (last) last.end = start;
    steps.push({start:last ? start : row.start,end:row.end,caption:caption.trim()});
  }
  return steps;
}

export function exportSrt(rows) {
  const blocks = [];
  let removed = 0;
  for (const row of rows) {
    if (row.cut) {
      removed += row.end-row.start;
      continue;
    }
    for (const step of captionSteps(row)) {
      if (!step.caption.trim()) continue;
      const range = stamp(step.start-removed)+" --> "+stamp(step.end-removed);
      blocks.push([blocks.length+1,range,step.caption].join("\r\n"));
    }
  }
  return blocks.join("\r\n\r\n");
}

export function presentationRows(rows, mode, measure) {
  if (mode === "single") {
    const singles=rows.flatMap(row=>{
      if (row.cut || !row.caption.trim()) return [row];
      let previous="";
      return captionSteps(row).flatMap(step=>{
        const added=step.caption.slice(previous.length).trim();
        previous=step.caption;
        if (!added) return [];
        // Imported subtitles and merged timestamps only have a shared interval.
        const words=added.split(/\s+/);
        const boundary=i=>i===words.length ? step.end :
          step.start+(step.end-step.start)*i/words.length;
        return words.map((caption,i)=>({
          caption,cut:false,start:boundary(i),end:boundary(i+1)
        }));
      });
    });
    return measure ? reelRows(singles,measure,true) : singles;
  }
  if (mode === "words") return measure ? reelRows(rows, measure) : rows;
  if (!measure) return rows.map(row=>({...row,tokens:undefined}));
  return reelRows(rows,measure,true);
}

// Measure in ems so wrapping is independent of the preview's pixel size.
export function reelRows(rows, measure, full=false) {
  const segments = new Intl.Segmenter(undefined,{granularity:"grapheme"});
  function linesFor(text) {
    const lines = [];
    let line = "";
    for (const word of text.trim().split(/\s+/)) {
      const candidate = line ? line+" "+word : word;
      if (measure(candidate)<=10) { line=candidate; continue; }
      if (line) lines.push(line);
      line=word;
      if (measure(word)>10) {
        line="";
        for (const {segment} of segments.segment(word)) {
          if (line && measure(line+segment)>10) { lines.push(line); line=""; }
          line+=segment;
        }
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  return rows.flatMap(row=>{
    if (row.cut || !row.caption.trim()) return [row];
    let shown=0;
    const result=[];
    for (const step of captionSteps(row)) {
      const lines=linesFor(step.caption);
      const pages=[];
      // Timed words start a fresh page when they would create a third line.
      // Imported cues without word timing share their duration across pages.
      const first=Math.min(shown,Math.floor((lines.length-1)/2));
      for(let i=first*2;i<lines.length;i+=2) pages.push(lines.slice(i,i+2).join("\n"));
      shown=Math.floor(lines.length/2);
      const boundary=i=>i===pages.length ? step.end : step.start+(step.end-step.start)*i/pages.length;
      pages.forEach((caption,i)=>{
        const cue={caption,cut:false,start:boundary(i),end:boundary(i+1)};
        const previous=result[first+i];
        if (full && previous) {
          previous.caption=caption;
          previous.end=cue.end;
        } else result.push(cue);
      });
    }
    return result;
  });
}


