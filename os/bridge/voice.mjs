// Local voice: the Bridge keeps one Python worker (os/voice/voice_worker.py) alive for
// faster-whisper (ears) and Kokoro (voice). When Python or the packages aren't there, the HUD
// falls back to the browser's own speech, which uses the Windows voices already on the PC.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { OS_DIR } from "./config.mjs";
import { getKey, keysFile } from "./keys.mjs";

// Cloud voice, when the owner has saved keys (keys.mjs): Groq's Whisper listens, Gemini speaks.
// Audio goes to Groq and reply text to Google only while their key is set; local and browser voice stay the fallback.
const GROQ_STT = "https://api.groq.com/openai/v1/audio/transcriptions";
const GEMINI_TTS_MODELS = ["gemini-3.1-flash-tts-preview", "gemini-2.5-flash-preview-tts"];

async function groqTranscribe(key, audio, ext) {
  const form = new FormData();
  form.append("file", new Blob([audio], { type: ext === "wav" ? "audio/wav" : ext === "ogg" ? "audio/ogg" : ext === "m4a" ? "audio/mp4" : "audio/webm" }), "speech." + ext);
  form.append("model", "whisper-large-v3-turbo");
  form.append("language", "en");
  form.append("response_format", "json");
  const r = await fetch(GROQ_STT, { method: "POST", headers: { Authorization: "Bearer " + key }, body: form, signal: AbortSignal.timeout(30000) });
  if (!r.ok) return { ok: false, error: `Groq answered ${r.status}` + (r.status === 401 ? " (the key was refused; paste a fresh one in Voice settings)" : "") };
  const j = await r.json();
  return { ok: true, text: String(j.text || "").trim(), via: "groq" };
}

function wavFromPcm(pcm, rate = 24000) {   // Gemini returns raw 16-bit mono PCM at 24 kHz
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVE", 8); h.write("fmt ", 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

async function geminiSpeak(key, text, voiceName, model) {
  let last = "";
  for (const m of model ? [model] : GEMINI_TTS_MODELS) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
      method: "POST", headers: { "x-goog-api-key": key, "content-type": "application/json" }, signal: AbortSignal.timeout(45000),
      body: JSON.stringify({ contents: [{ parts: [{ text }] }],
        generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voiceName || "Charon" } } } } }) });
    if (r.status === 404) { last = `model ${m} not found`; continue; }   // model names move; try the next
    if (!r.ok) return { ok: false, error: `Gemini answered ${r.status}` + (r.status === 400 || r.status === 403 ? " (check the key in Voice settings)" : "") };
    const j = await r.json();
    const part = (((j.candidates || [])[0] || {}).content || {}).parts || [];
    const data = (part.find(p => p.inlineData) || {}).inlineData;
    if (!data) return { ok: false, error: "Gemini sent no audio" };
    const m2 = /rate=(\d+)/.exec(data.mimeType || "");
    return { ok: true, wav: wavFromPcm(Buffer.from(data.data, "base64"), m2 ? Number(m2[1]) : 24000), via: "gemini" };
  }
  return { ok: false, error: "Gemini: " + last };
}

let worker = null, seq = 0, pending = new Map(), status = null, buf = "";

function pythonCmd(cfg) {
  const tries = cfg.voice.python ? [cfg.voice.python] : (process.platform === "win32" ? ["py", "python"] : ["python3", "python"]);
  for (const p of tries) { const r = spawnSync(p, ["--version"], { encoding: "utf8", windowsHide: true }); if (r.status === 0) return p; }
  return null;
}

function start(cfg) {
  if (worker) return worker;
  const py = pythonCmd(cfg);
  if (!py) { status = { stt: false, tts: false, reason: "Python isn't installed" }; return null; }
  worker = spawn(py, [path.join(OS_DIR, "voice", "voice_worker.py")], {
    env: { ...process.env, PYREX_WHISPER_MODEL: cfg.voice.whisperModel, PYREX_KOKORO_VOICE: cfg.voice.kokoroVoice, PYTHONIOENCODING: "utf-8" }, windowsHide: true });
  worker.stdout.on("data", d => {
    buf += d; let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      try { const r = JSON.parse(line); const p = pending.get(r.id); if (p) { pending.delete(r.id); p(r); } } catch { /* ignore */ }
    }
  });
  worker.on("exit", () => { worker = null; for (const p of pending.values()) p({ ok: false, error: "voice worker stopped" }); pending.clear(); });
  return worker;
}

function call(cfg, msg, timeoutMs = 120000) {
  return new Promise(resolve => {
    const w = start(cfg); if (!w) return resolve({ ok: false, error: status.reason });
    const id = ++seq; pending.set(id, resolve);
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); resolve({ ok: false, error: "timed out" }); } }, timeoutMs);
    w.stdin.write(JSON.stringify({ id, ...msg }) + "\n");
  });
}

async function localStatus(cfg) {
  if (status && status.checked) return status;
  const r = await call(cfg, { op: "ping" }, 20000);
  status = { checked: true, stt: !!(r.ok && r.stt), tts: !!(r.ok && r.tts), reason: r.ok ? "" : r.error };
  return status;
}

// what listens and what speaks right now: cloud (keys set) first, then local Whisper/Kokoro, then the browser
export async function voiceStatus(cfg) {
  const groq = !!getKey("groq"), gemini = !!getKey("gemini"), eleven = !!(getKey("elevenlabs") && cfg.voice.elevenVoiceId), eng = cfg.voice.engine || "auto";
  const local = (groq && (gemini || eleven) && eng === "auto") ? { stt: false, tts: false } : await localStatus(cfg).catch(() => ({ stt: false, tts: false }));
  // the voice chosen in Settings → Voice wins when it's ready; otherwise the automatic order
  const pick = eng === "elevenlabs" && eleven ? "elevenlabs" : eng === "gemini" && gemini ? "gemini" : (eng === "kokoro" || eng === "piper") && local.tts ? eng : eng === "windows" ? "windows"
    : gemini ? "gemini" : eleven ? "elevenlabs" : local.tts ? "kokoro" : "windows";
  return { stt: groq || local.stt, tts: pick !== "windows", sttVia: groq ? "groq" : local.stt ? "whisper" : "browser",
    ttsVia: pick, engine: eng, reason: local.reason || "" };
}
// ---------- the voice files the person uploads (Settings → Voice): kept on this PC only, outside every repo ----------
// A Kokoro voice pack (.pt, a voice embedding: loaded as weights only, never as code), or a Piper voice model (.onnx
// with its .onnx.json). Pyrex speaks with it locally. Only voices the person owns or has permission to use.
export function voicesDir() { return path.join(path.dirname(keysFile()), "voices"); }
export function listVoices() {
  let f = []; try { f = fs.readdirSync(voicesDir()); } catch {}
  return f.filter(n => /\.(pt|onnx)$/i.test(n)).map(n => ({ name: n, kind: /\.pt$/i.test(n) ? "kokoro" : "piper", ready: /\.onnx$/i.test(n) ? f.includes(n + ".json") : true, size: (() => { try { return fs.statSync(path.join(voicesDir(), n)).size; } catch { return 0; } })() }));
}
export function saveVoice(name, buf) {
  const n = String(name || "").replace(/[^A-Za-z0-9._ -]/g, "").replace(/^\.+/, "").slice(0, 80);
  if (!/\.(pt|onnx|onnx\.json)$/i.test(n)) return { ok: false, error: "Pyrex takes a Kokoro voice pack (.pt) or a Piper voice model (.onnx and its .onnx.json). Other voice files (RVC .pth, ElevenLabs) are covered in Settings → Voice." };
  if (/\.pt$/i.test(n) && buf.length > 20e6) return { ok: false, error: "That's too big for a Kokoro voice pack (they're under 2 MB)." };
  if (/\.json$/i.test(n)) { try { JSON.parse(buf.toString("utf8")); } catch { return { ok: false, error: "That .onnx.json isn't valid JSON." }; } }
  if (/\.pt$/i.test(n) && buf.slice(0, 2).toString("hex") !== "504b") return { ok: false, error: "That isn't a PyTorch file." };   // .pt files are zip archives
  fs.mkdirSync(voicesDir(), { recursive: true }); fs.writeFileSync(path.join(voicesDir(), n), buf);
  return { ok: true, name: n, voices: listVoices() };
}
export function deleteVoice(name) { const n = String(name || ""); if (!listVoices().some(v => v.name === n) && !/\.onnx\.json$/.test(n)) return { ok: false, error: "No such voice." };
  try { fs.unlinkSync(path.join(voicesDir(), n)); } catch {} try { if (/\.onnx$/i.test(n)) fs.unlinkSync(path.join(voicesDir(), n + ".json")); } catch {} return { ok: true, voices: listVoices() }; }
async function elevenSpeak(key, voiceId, text) {
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=pcm_24000`, { method: "POST", signal: AbortSignal.timeout(45000),
    headers: { "xi-api-key": key, "content-type": "application/json" }, body: JSON.stringify({ text, model_id: "eleven_flash_v2_5" }) });
  if (!r.ok) return { ok: false, error: `ElevenLabs answered ${r.status}` };
  return { ok: true, wav: wavFromPcm(Buffer.from(await r.arrayBuffer()), 24000) };
}

export async function transcribe(cfg, audio, ext = "webm") {
  const gk = getKey("groq");
  if (gk) { const r = await groqTranscribe(gk, audio, ext).catch(e => ({ ok: false, error: "Groq: " + e.message })); if (r.ok || !(await localStatus(cfg)).stt) return r; }
  const f = path.join(os.tmpdir(), `pyrex-in-${Date.now()}.${ext}`);
  fs.writeFileSync(f, audio);
  const r = await call(cfg, { op: "stt", path: f });
  fs.rm(f, () => {});
  return r;
}

export async function speak(cfg, text) {
  const eng = cfg.voice.engine || "auto", ek = getKey("elevenlabs");
  if ((eng === "elevenlabs" || eng === "auto") && ek && cfg.voice.elevenVoiceId) { const r = await elevenSpeak(ek, cfg.voice.elevenVoiceId, text).catch(e => ({ ok: false, error: "ElevenLabs: " + e.message })); if (r.ok || eng === "elevenlabs") return r; }
  if (eng === "windows") return { ok: false, error: "Pyrex is set to the Windows voice." };
  const gk = eng === "kokoro" || eng === "piper" ? "" : getKey("gemini");
  if (gk) { const r = await geminiSpeak(gk, text, cfg.voice.geminiVoice, cfg.voice.geminiModel).catch(e => ({ ok: false, error: "Gemini: " + e.message })); if (r.ok || !(await localStatus(cfg)).tts) return r; }
  const out = path.join(os.tmpdir(), `pyrex-out-${Date.now()}.wav`);
  const v = cfg.voice.customVoice ? path.join(voicesDir(), cfg.voice.customVoice) : "";
  const r = await call(cfg, { op: "tts", text, out, voice: v && fs.existsSync(v) ? v : "", engine: eng === "piper" || /\.onnx$/i.test(v) ? "piper" : "kokoro" });
  if (!r.ok) return r;
  const wav = fs.readFileSync(out); fs.rm(out, () => {});
  return { ok: true, wav };
}

export function stopVoice() { if (worker) try { worker.kill(); } catch {} }
