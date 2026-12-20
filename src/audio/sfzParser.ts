import { buildSf2FromZones, Sf2PackZoneInput } from './sf2Writer';
import { decodeOggVorbisBytes } from './sf3Decoder';

export interface SfzRegionSpec {
  sample: string;
  keyLo: number;
  keyHi: number;
  rootKey: number;
  velLo: number;
  velHi: number;
  volumeDb: number;
  pan: number; // -1..1
  tuneCents: number;
  transposeSemi: number;
  loopMode: 0 | 1 | 3;
  loopStart: number;
  loopEnd: number;
  offset: number;
  end: number;
  attackSec: number;
  holdSec: number;
  decaySec: number;
  sustainLevel: number; // 0..1
  releaseSec: number;
  filterFcHz: number;
}

const NOTE_BASE: Record<string, number> = {
  c: 0,
  d: 2,
  e: 4,
  f: 5,
  g: 7,
  a: 9,
  b: 11,
};

export function parseSfzNote(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const s = raw.trim().toLowerCase();
  if (/^-?\d+$/.test(s)) {
    return Math.max(0, Math.min(127, parseInt(s, 10)));
  }
  const m = s.match(/^([a-g])([#b]?)(-?\d)$/);
  if (!m) return fallback;
  let semi = NOTE_BASE[m[1]];
  if (m[2] === '#') semi += 1;
  else if (m[2] === 'b') semi -= 1;
  const oct = parseInt(m[3], 10);
  return Math.max(0, Math.min(127, (oct + 1) * 12 + semi));
}

function parseNum(raw: string | undefined, fallback: number): number {
  if (raw === undefined) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function parseSectionOpcodes(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  const cleaned = text.replace(/\r/g, ' ');
  const keyMatches = Array.from(cleaned.matchAll(/([a-zA-Z_][a-zA-Z0-9_]*)=/g));
  for (let i = 0; i < keyMatches.length; i++) {
    const m = keyMatches[i];
    const key = m[1].toLowerCase();
    const valStart = (m.index ?? 0) + m[0].length;
    const valEnd = i + 1 < keyMatches.length ? (keyMatches[i + 1].index ?? cleaned.length) : cleaned.length;
    let val = cleaned.slice(valStart, valEnd).trim();
    if (val.startsWith('"') && val.endsWith('"') && val.length >= 2) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

export function parseSfzText(sfzText: string): SfzRegionSpec[] {
  // Strip // and /* */ comments while preserving paths with spaces
  const noBlock = sfzText.replace(/\/\*[\s\S]*?\*\//g, '');
  const noLine = noBlock
    .split(/\r?\n/)
    .map((line) => {
      const idx = line.indexOf('//');
      return idx >= 0 ? line.slice(0, idx) : line;
    })
    .join('\n');

  const tagRegex = /<\s*(control|global|master|group|region)\s*>/gi;
  const tokens: Array<{ tag: string; start: number; bodyStart: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = tagRegex.exec(noLine)) !== null) {
    tokens.push({ tag: m[1].toLowerCase(), start: m.index, bodyStart: m.index + m[0].length });
  }

  let defaultPath = '';
  let globalOps: Record<string, string> = {};
  let masterOps: Record<string, string> = {};
  let groupOps: Record<string, string> = {};
  const regions: SfzRegionSpec[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const bodyEnd = i + 1 < tokens.length ? tokens[i + 1].start : noLine.length;
    const ops = parseSectionOpcodes(noLine.slice(tok.bodyStart, bodyEnd));

    if (tok.tag === 'control') {
      if (ops.default_path) defaultPath = ops.default_path;
    } else if (tok.tag === 'global') {
      globalOps = { ...globalOps, ...ops };
      masterOps = {};
      groupOps = {};
    } else if (tok.tag === 'master') {
      masterOps = { ...ops };
      groupOps = {};
    } else if (tok.tag === 'group') {
      groupOps = { ...ops };
    } else if (tok.tag === 'region') {
      const merged = { ...globalOps, ...masterOps, ...groupOps, ...ops };
      if (!merged.sample) continue;

      const samplePath = `${defaultPath}${merged.sample}`.replace(/\\/g, '/').trim();
      const keyVal = merged.key !== undefined ? parseSfzNote(merged.key, 60) : undefined;
      const keyLo = keyVal ?? parseSfzNote(merged.lokey, 0);
      const keyHi = keyVal ?? parseSfzNote(merged.hikey, 127);
      const rootKey = keyVal ?? parseSfzNote(merged.pitch_keycenter, keyLo);

      const lmStr = (merged.loop_mode || '').toLowerCase();
      let loopMode: 0 | 1 | 3 = 0;
      if (lmStr === 'loop_continuous') loopMode = 1;
      else if (lmStr === 'loop_sustain') loopMode = 3;
      else if (merged.loop_start !== undefined && merged.loop_end !== undefined) loopMode = 1;

      regions.push({
        sample: samplePath,
        keyLo: Math.min(keyLo, keyHi),
        keyHi: Math.max(keyLo, keyHi),
        rootKey,
        velLo: Math.max(0, Math.min(127, Math.round(parseNum(merged.lovel, 0)))),
        velHi: Math.max(0, Math.min(127, Math.round(parseNum(merged.hivel, 127)))),
        volumeDb: parseNum(merged.volume, 0),
        pan: Math.max(-1, Math.min(1, parseNum(merged.pan, 0) / 100)),
        tuneCents: parseNum(merged.tune, 0),
        transposeSemi: Math.round(parseNum(merged.transpose, 0)),
        loopMode,
        loopStart: Math.max(0, Math.round(parseNum(merged.loop_start, 0))),
        loopEnd: Math.max(0, Math.round(parseNum(merged.loop_end, 0))),
        offset: Math.max(0, Math.round(parseNum(merged.offset, 0))),
        end: Math.max(0, Math.round(parseNum(merged.end, 0))),
        attackSec: Math.max(0.002, parseNum(merged.ampeg_attack, 0.002)),
        holdSec: Math.max(0, parseNum(merged.ampeg_hold, 0)),
        decaySec: Math.max(0.005, parseNum(merged.ampeg_decay, 0.005)),
        sustainLevel: Math.max(0, Math.min(1, parseNum(merged.ampeg_sustain, 100) / 100)),
        releaseSec: Math.max(0.01, parseNum(merged.ampeg_release, 0.12)),
        filterFcHz: Math.max(40, Math.min(19900, parseNum(merged.cutoff, 19900))),
      });
    }
  }

  return regions;
}

/**
 * Zero-dependency WAV PCM decoder (8-bit, 16-bit, 24-bit, 32-bit int/float).
 * Works identically in Chrome, WebView2, WKWebView, Safari, and Node.
 */
export function decodeWavBytes(
  bytes: Uint8Array
): { channelData: Float32Array[]; sampleRate: number } | null {
  if (bytes.length < 44) return null;
  const tag = (off: number) =>
    String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]);
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let audioFormat = 0;
  let numChannels = 0;
  let sampleRate = 44100;
  let bitsPerSample = 0;
  let dataOffset = -1;
  let dataSize = 0;

  let cursor = 12;
  while (cursor + 8 <= bytes.length) {
    const id = tag(cursor);
    const size = view.getUint32(cursor + 4, true);
    const start = cursor + 8;
    if (id === 'fmt ' && size >= 16 && start + 16 <= bytes.length) {
      audioFormat = view.getUint16(start, true);
      numChannels = view.getUint16(start + 2, true);
      sampleRate = view.getUint32(start + 4, true);
      bitsPerSample = view.getUint16(start + 14, true);
    } else if (id === 'data') {
      dataOffset = start;
      dataSize = Math.min(size, bytes.length - start);
      break;
    }
    cursor = start + size + (size & 1);
  }

  if (dataOffset < 0 || numChannels <= 0 || numChannels > 8 || bitsPerSample <= 0) return null;
  if (audioFormat !== 1 && audioFormat !== 3) return null;

  const bytesPerSample = bitsPerSample / 8;
  const frameSize = numChannels * bytesPerSample;
  if (frameSize <= 0) return null;
  const frameCount = Math.floor(dataSize / frameSize);
  if (frameCount <= 0) return null;

  const channelData: Float32Array[] = [];
  for (let ch = 0; ch < Math.min(2, numChannels); ch++) {
    channelData.push(new Float32Array(frameCount));
  }

  for (let i = 0; i < frameCount; i++) {
    const base = dataOffset + i * frameSize;
    for (let ch = 0; ch < channelData.length; ch++) {
      const p = base + ch * bytesPerSample;
      let val = 0;
      if (audioFormat === 3 && bitsPerSample === 32) {
        val = view.getFloat32(p, true);
      } else if (bitsPerSample === 16) {
        val = view.getInt16(p, true) / 32768.0;
      } else if (bitsPerSample === 24) {
        let s24 = bytes[p] | (bytes[p + 1] << 8) | (bytes[p + 2] << 16);
        if (s24 & 0x800000) s24 |= ~0xffffff;
        val = s24 / 8388608.0;
      } else if (bitsPerSample === 32) {
        val = view.getInt32(p, true) / 2147483648.0;
      } else if (bitsPerSample === 8) {
        val = (bytes[p] - 128) / 128.0;
      }
      channelData[ch][i] = Math.max(-1, Math.min(1, val));
    }
  }

  return { channelData, sampleRate: sampleRate || 44100 };
}

export async function decodeCompanionAudioBytes(
  fileName: string,
  bytes: Uint8Array
): Promise<{ channelData: Float32Array[]; sampleRate: number } | null> {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.wav')) {
    const wav = decodeWavBytes(bytes);
    if (wav) return wav;
  }
  if (lower.endsWith('.ogg')) {
    try {
      const ogg = await decodeOggVorbisBytes(bytes);
      if (ogg) return ogg;
    } catch {
      // fall through to browser decoder
    }
  }
  // Browser decodeAudioData fallback for .flac, .mp3, .aif, .aiff, or exotic WAV
  if (typeof window !== 'undefined' && (window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)) {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const tempCtx = new Ctor();
    try {
      const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      const decoded = await tempCtx.decodeAudioData(copy);
      const channelData: Float32Array[] = [];
      for (let ch = 0; ch < Math.min(2, decoded.numberOfChannels); ch++) {
        channelData.push(decoded.getChannelData(ch).slice());
      }
      return { channelData, sampleRate: decoded.sampleRate || 44100 };
    } catch {
      return null;
    } finally {
      tempCtx.close().catch(() => {});
    }
  }
  return null;
}

export async function buildSf2BytesFromSfz(options: {
  name: string;
  sfzText: string;
  resolveSampleFile: (sampleRelPath: string) => Promise<{ name: string; bytes: Uint8Array } | null>;
}): Promise<{ sf2Bytes: Uint8Array; regionCount: number; missingCount: number } | null> {
  const regions = parseSfzText(options.sfzText);
  if (regions.length === 0) return null;

  const decodedCache = new Map<string, { channelData: Float32Array[]; sampleRate: number } | null>();
  const packZones: Sf2PackZoneInput[] = [];
  let missingCount = 0;

  for (let i = 0; i < regions.length; i++) {
    const r = regions[i];
    const cacheKey = r.sample.toLowerCase();
    let audio = decodedCache.get(cacheKey);
    if (audio === undefined) {
      const found = await options.resolveSampleFile(r.sample);
      audio = found ? await decodeCompanionAudioBytes(found.name, found.bytes) : null;
      decodedCache.set(cacheKey, audio);
    }
    if (!audio || audio.channelData.length === 0) {
      missingCount++;
      continue;
    }

    const baseLen = audio.channelData[0].length;
    const sliceStart = Math.max(0, Math.min(baseLen - 1, r.offset));
    const sliceEnd = r.end > sliceStart && r.end <= baseLen ? r.end : baseLen;
    if (sliceEnd <= sliceStart) {
      missingCount++;
      continue;
    }

    const attenuationCb = r.volumeDb < 0 ? Math.min(1440, Math.round(-r.volumeDb * 10)) : 0;
    const adjLs = Math.max(0, r.loopStart - sliceStart);
    const adjLe = Math.max(0, Math.min(sliceEnd - sliceStart, r.loopEnd - sliceStart));
    const isStereo = audio.channelData.length >= 2;
    const baseName = r.sample.split('/').pop()?.replace(/\.[^.]+$/, '') || `R${i + 1}`;

    if (isStereo && Math.abs(r.pan) < 0.05) {
      packZones.push({
        name: `${baseName.slice(0, 17)}L`,
        pcm: audio.channelData[0].subarray(sliceStart, sliceEnd),
        sampleRate: audio.sampleRate,
        rootKey: r.rootKey,
        keyLo: r.keyLo,
        keyHi: r.keyHi,
        velLo: r.velLo,
        velHi: r.velHi,
        loopMode: r.loopMode,
        loopStart: adjLs,
        loopEnd: adjLe,
        pan: -1,
        attenuationCb,
        coarseTune: r.transposeSemi,
        fineTune: Math.round(r.tuneCents),
        filterFcHz: r.filterFcHz,
        attackSec: r.attackSec,
        holdSec: r.holdSec,
        decaySec: r.decaySec,
        sustainLevel: r.sustainLevel,
        releaseSec: r.releaseSec,
      });
      packZones.push({
        name: `${baseName.slice(0, 17)}R`,
        pcm: audio.channelData[1].subarray(sliceStart, sliceEnd),
        sampleRate: audio.sampleRate,
        rootKey: r.rootKey,
        keyLo: r.keyLo,
        keyHi: r.keyHi,
        velLo: r.velLo,
        velHi: r.velHi,
        loopMode: r.loopMode,
        loopStart: adjLs,
        loopEnd: adjLe,
        pan: 1,
        attenuationCb,
        coarseTune: r.transposeSemi,
        fineTune: Math.round(r.tuneCents),
        filterFcHz: r.filterFcHz,
        attackSec: r.attackSec,
        holdSec: r.holdSec,
        decaySec: r.decaySec,
        sustainLevel: r.sustainLevel,
        releaseSec: r.releaseSec,
      });
    } else {
      packZones.push({
        name: baseName,
        pcm: audio.channelData[0].subarray(sliceStart, sliceEnd),
        sampleRate: audio.sampleRate,
        rootKey: r.rootKey,
        keyLo: r.keyLo,
        keyHi: r.keyHi,
        velLo: r.velLo,
        velHi: r.velHi,
        loopMode: r.loopMode,
        loopStart: adjLs,
        loopEnd: adjLe,
        pan: r.pan,
        attenuationCb,
        coarseTune: r.transposeSemi,
        fineTune: Math.round(r.tuneCents),
        filterFcHz: r.filterFcHz,
        attackSec: r.attackSec,
        holdSec: r.holdSec,
        decaySec: r.decaySec,
        sustainLevel: r.sustainLevel,
        releaseSec: r.releaseSec,
      });
    }
  }

  if (packZones.length === 0) return null;
  const sf2Bytes = buildSf2FromZones(options.name, options.name, packZones);
  return { sf2Bytes, regionCount: packZones.length, missingCount };
}
