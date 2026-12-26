// server side api route
//returns the transcribed text and the generated srt data
import OpenAI from "openai"; //You're importing the OpenAI SDK.

const openai = new OpenAI({              //creating an OpenAI client.
  apiKey: process.env.OPENAI_API_KEY,    //server side env congif
});

// Convert seconds → SRT timestamp because srt has time format hh:mm:ss,ms
function toSrtTime(sec) {
  const ms = Math.floor((sec % 1) * 1000);
  const s = Math.floor(sec) % 60;
  const m = Math.floor(sec / 60) % 60;
  const h = Math.floor(sec / 3600);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(ms).padStart(3,"0")}`;
}

// Break text into ~45 char chunks (so it's not 1 big line)
function chunkText(text, maxLen = 45) {
  const words = text.trim().split(/\s+/);
  let line = "";
  const chunks = [];

  for (const w of words) {
    if ((line + " " + w).trim().length > maxLen) {
      chunks.push(line.trim());
      line = w;
    } else {
      line += " " + w;
    }
  }
  if (line) chunks.push(line.trim());
  return chunks;
}

export async function POST(req) {    //main api handler
  try {
    const formData = await req.formData();    //req.formData() reads the multipart form data from the request, read the uplaoded file
    const file = formData.get("file");  //gets uplaoded file from the form data, this is the video file that user uploaded

    if (!file) {    //if no file, return the error
      return new Response(
        JSON.stringify({ error: "No file uploaded" }),
        { status: 400 }
      );
    }

    // Normalize incoming file to a Buffer or stream compatible with the SDK
    let fileForUpload = file;
    try {
      if (file && typeof file.arrayBuffer === "function") {       //convert file to buffer, because openai sdk needs a buffer or stream
        const ab = await file.arrayBuffer();
        fileForUpload = Buffer.from(ab);
        console.log("Received file converted to Buffer, size:", fileForUpload.length);
      } else if (file && typeof file.stream === "function") {
        // Some runtimes provide a stream() method
        fileForUpload = file.stream();
        console.log("Received file as stream");
      }
    } catch (convErr) {
      console.warn("File normalization failed, sending original file to SDK:", convErr);
      fileForUpload = file;
    }

    // Use verbose_json(need more than text, need segments and timestamps) so we can build custom SRT(sending the video to whisper) 
    const jsonResp = await openai.audio.transcriptions.create({  //calling open ai's transctiption api
      file: fileForUpload,
      model: "whisper-1",
      response_format: "verbose_json",  //beacuse we want more thann just text, we needs segments and timestamps 
      temperature: 0,
    });

    let srtBlocks = [];
    let counter = 1;

    for (const seg of jsonResp.segments) {
      const chunks = chunkText(seg.text, 45);
      const totalDuration = seg.end - seg.start;
      const chunkDuration = totalDuration / chunks.length;

      chunks.forEach((chunk, idx) => {
        const start = toSrtTime(seg.start + idx * chunkDuration);
        const end = toSrtTime(seg.start + (idx + 1) * chunkDuration);
        srtBlocks.push(`${counter++}\n${start} --> ${end}\n${chunk}\n`);
      });
    }

    // Join with Windows-style newlines (FFmpeg prefers CRLF)
    let srt = srtBlocks.join("\n").replace(/\r?\n/g, "\r\n");  //This combines all subtitle blocks into one SRT string.

    // Debug preview
    console.log("Generated SRT Preview:\n", srt.split("\r\n").slice(0, 20).join("\r\n"));

    // Transcript for preview in UI
    const transcript = jsonResp.text || "";

    return new Response(
      JSON.stringify({ text: transcript, srt }),
      { status: 200 }
    );
  } catch (err) {
    console.error("Transcription error:", err);
    return new Response(
      JSON.stringify({ error: err.message }),
      { status: 500 }
    );
  }
}
