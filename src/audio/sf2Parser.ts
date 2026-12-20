export interface Sf2PresetSummary {
  bank: number;
  preset: number;
  name: string;
}

export interface Sf2Zone {
  keyLo: number;
  keyHi: number;
  velLo: number;
  velHi: number;
  sampleId: number;
  sampleRate: number;
  start: number;
  end: number;
  loopStart: number;
  loopEnd: number;
  sampleModes: number; // 0=none, 1=continuous, 3=loop while held
  rootKey: number;
  coarseTune: number;
  fineTune: number;
  chCorrection: number;
  scaleTuning: number;
  attenuationGain: number;
  pan: number; // -1..1
  filterFcHz: number;
  filterQDb: number;
  attackSec: number;
  holdSec: number;
  decaySec: number;
  sustainLevel: number; // 0..1
  releaseSec: number;
}

export interface ParsedSf2Preset {
  bank: number;
  preset: number;
  name: string;
  zones: Sf2Zone[];
}

export interface Sf2SampleHeader {
  name: string;
  start: number;
  end: number;
  loopStart: number;
  loopEnd: number;
  sampleRate: number;
  originalPitch: number;
  correction: number;
  sampleLink: number;
  sampleType: number;
}

export interface ParsedSf2 {
  sourceId: string;
  bankName: string;
  samples: Float32Array;
  sampleHeaders: Sf2SampleHeader[];
  presets: ParsedSf2Preset[];
  isCompressedSf3: boolean;
}

interface RawGenMap {
  [oper: number]: number;
}

const GEN_START_ADDRS_OFFSET = 0;
const GEN_END_ADDRS_OFFSET = 1;
const GEN_STARTLOOP_ADDRS_OFFSET = 2;
const GEN_ENDLOOP_ADDRS_OFFSET = 3;
const GEN_START_ADDRS_COARSE_OFFSET = 4;
const GEN_INITIAL_FILTER_FC = 8;
const GEN_INITIAL_FILTER_Q = 9;
const GEN_END_ADDRS_COARSE_OFFSET = 12;
const GEN_PAN = 17;
const GEN_ATTACK_VOL_ENV = 34;
const GEN_HOLD_VOL_ENV = 35;
const GEN_DECAY_VOL_ENV = 36;
const GEN_SUSTAIN_VOL_ENV = 37;
const GEN_RELEASE_VOL_ENV = 38;
const GEN_INSTRUMENT = 41;
const GEN_KEY_RANGE = 43;
const GEN_VEL_RANGE = 44;
const GEN_STARTLOOP_ADDRS_COARSE_OFFSET = 45;
const GEN_INITIAL_ATTENUATION = 48;
const GEN_ENDLOOP_ADDRS_COARSE_OFFSET = 50;
const GEN_COARSE_TUNE = 51;
const GEN_FINE_TUNE = 52;
const GEN_SAMPLE_ID = 53;
const GEN_SAMPLE_MODES = 54;
const GEN_SCALE_TUNING = 56;
const GEN_OVERRIDING_ROOT_KEY = 58;

export function readFourCC(bytes: Uint8Array, offset: number): string {
  if (offset + 4 > bytes.length) return '';
  return String.fromCharCode(
    bytes[offset],
    bytes[offset + 1],
    bytes[offset + 2],
    bytes[offset + 3]
  );
}

export function readFixedString(bytes: Uint8Array, start: number, maxLen: number): string {
  let end = start;
  const limit = Math.min(bytes.length, start + maxLen);
  while (end < limit && bytes[end] !== 0) end++;
  let out = '';
  for (let i = start; i < end; i++) {
    const c = bytes[i];
    if (c >= 32 && c <= 126) out += String.fromCharCode(c);
  }
  return out.trim();
}

export function toInt16(u16: number): number {
  return u16 >= 0x8000 ? u16 - 0x10000 : u16;
}

export function timecentToSec(tc: number, minSec = 0.001): number {
  if (tc <= -12000) return minSec;
  const clamped = Math.max(-12000, Math.min(8000, tc));
  return Math.max(minSec, Math.pow(2, clamped / 1200));
}

export function absCentToHz(cents: number): number {
  const clamped = Math.max(1500, Math.min(13500, cents));
  return 8.1757989156 * Math.pow(2, clamped / 1200);
}

export interface RiffChunkSpan {
  offset: number;
  size: number;
}

export interface Sf2ChunkMap {
  bankName: string;
  majorVersion: number;
  smpl?: RiffChunkSpan;
  sm24?: RiffChunkSpan;
  pdta: Record<string, RiffChunkSpan>;
}

export function collectSf2Chunks(bytes: Uint8Array): Sf2ChunkMap | null {
  if (bytes.length < 12) return null;
  if (readFourCC(bytes, 0) !== 'RIFF' || readFourCC(bytes, 8) !== 'sfbk') {
    return null;
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let bankName = '';
  let majorVersion = 2;
  let smpl: RiffChunkSpan | undefined;
  let sm24: RiffChunkSpan | undefined;
  const pdta: Record<string, RiffChunkSpan> = {};

  let cursor = 12;
  while (cursor + 8 <= bytes.length) {
    const id = readFourCC(bytes, cursor);
    const size = view.getUint32(cursor + 4, true);
    const payloadStart = cursor + 8;
    const payloadEnd = Math.min(bytes.length, payloadStart + size);

    if (id === 'LIST' && payloadStart + 4 <= payloadEnd) {
      const listType = readFourCC(bytes, payloadStart);
      let sub = payloadStart + 4;
      while (sub + 8 <= payloadEnd) {
        const subId = readFourCC(bytes, sub);
        const subSize = view.getUint32(sub + 4, true);
        const subStart = sub + 8;
        const subEnd = Math.min(payloadEnd, subStart + subSize);
        if (listType === 'INFO') {
          if (subId === 'INAM') {
            bankName = readFixedString(bytes, subStart, subEnd - subStart);
          } else if (subId === 'ifil' && subEnd - subStart >= 2) {
            majorVersion = view.getUint16(subStart, true);
          }
        } else if (listType === 'sdta') {
          if (subId === 'smpl') smpl = { offset: subStart, size: subEnd - subStart };
          else if (subId === 'sm24') sm24 = { offset: subStart, size: subEnd - subStart };
        } else if (listType === 'pdta') {
          pdta[subId] = { offset: subStart, size: subEnd - subStart };
        }
        const padded = subSize + (subSize & 1);
        if (padded <= 0 && subSize === 0) {
          sub += 8;
        } else {
          sub += 8 + padded;
        }
      }
    }

    const paddedSize = size + (size & 1);
    cursor += 8 + paddedSize;
  }

  return { bankName, majorVersion, smpl, sm24, pdta };
}

export function extractSf2Info(bytes: Uint8Array): {
  bankName?: string;
  presets: Sf2PresetSummary[];
  isCompressedSf3: boolean;
} {
  const chunks = collectSf2Chunks(bytes);
  if (!chunks || !chunks.pdta.phdr) {
    return { presets: [], isCompressedSf3: false };
  }

  const isCompressedSf3 =
    chunks.majorVersion >= 3 ||
    Boolean(chunks.smpl && chunks.smpl.size >= 4 && readFourCC(bytes, chunks.smpl.offset) === 'OggS');

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const phdr = chunks.pdta.phdr;
  const count = Math.floor(phdr.size / 38);
  const presets: Sf2PresetSummary[] = [];

  for (let i = 0; i < count - 1; i++) {
    const base = phdr.offset + i * 38;
    const name = readFixedString(bytes, base, 20);
    if (!name || name === 'EOP') continue;
    const preset = view.getUint16(base + 20, true);
    const bank = view.getUint16(base + 22, true);
    presets.push({ bank, preset, name });
  }

  presets.sort((a, b) => (a.bank !== b.bank ? a.bank - b.bank : a.preset - b.preset));
  return {
    bankName: chunks.bankName || undefined,
    presets,
    isCompressedSf3,
  };
}

/**
 * Fast, near-zero-RAM SF2/SF3 header & preset scanner for large folder imports.
 * Walks RIFF/LIST chunk headers via File.slice() and skips the giant `sdta`/`smpl`
 * audio payload so inspecting a 200 MB SoundFont uses < 256 KB of RAM.
 */
export async function extractSf2InfoFromFile(file: File): Promise<{
  bankName?: string;
  presets: Sf2PresetSummary[];
  isCompressedSf3: boolean;
}> {
  const fileSize = file.size;
  if (fileSize < 24) {
    return { presets: [], isCompressedSf3: false };
  }

  const readSlice = async (start: number, length: number): Promise<Uint8Array> => {
    const end = Math.min(fileSize, start + Math.max(0, length));
    const buf = await file.slice(start, end).arrayBuffer();
    return new Uint8Array(buf);
  };

  const head = await readSlice(0, 12);
  if (readFourCC(head, 0) !== 'RIFF' || readFourCC(head, 8) !== 'sfbk') {
    return { presets: [], isCompressedSf3: false };
  }

  let bankName: string | undefined;
  let isCompressedSf3 = false;
  const presets: Sf2PresetSummary[] = [];

  let cursor = 12;
  let guard = 0;
  while (cursor + 8 <= fileSize && guard < 64) {
    guard++;
    const chHdr = await readSlice(cursor, 12);
    if (chHdr.length < 8) break;
    const chView = new DataView(chHdr.buffer, chHdr.byteOffset, chHdr.byteLength);
    const id = readFourCC(chHdr, 0);
    const size = chView.getUint32(4, true);
    const payloadStart = cursor + 8;
    const payloadEnd = Math.min(fileSize, payloadStart + size);

    if (id === 'LIST' && chHdr.length >= 12) {
      const listType = readFourCC(chHdr, 8);
      if (listType === 'INFO' && size <= 1024 * 1024) {
        const infoBytes = await readSlice(payloadStart + 4, payloadEnd - (payloadStart + 4));
        const infoView = new DataView(infoBytes.buffer, infoBytes.byteOffset, infoBytes.byteLength);
        let sub = 0;
        while (sub + 8 <= infoBytes.length) {
          const subId = readFourCC(infoBytes, sub);
          const subSize = infoView.getUint32(sub + 4, true);
          if (subId === 'INAM' && subSize > 0 && sub + 8 + subSize <= infoBytes.length) {
            bankName = readFixedString(infoBytes, sub + 8, subSize) || undefined;
          } else if (subId === 'ifil' && subSize >= 2 && sub + 10 <= infoBytes.length) {
            if (infoView.getUint16(sub + 8, true) >= 3) {
              isCompressedSf3 = true;
            }
          }
          sub += 8 + subSize + (subSize & 1);
        }
      } else if (listType === 'sdta') {
        let sub = payloadStart + 4;
        let subGuard = 0;
        while (sub + 8 <= payloadEnd && subGuard < 16) {
          subGuard++;
          const sh = await readSlice(sub, 16);
          if (sh.length < 8) break;
          const shView = new DataView(sh.buffer, sh.byteOffset, sh.byteLength);
          const subId = readFourCC(sh, 0);
          const subSize = shView.getUint32(4, true);
          if (subId === 'smpl') {
            if (sh.length >= 12 && readFourCC(sh, 8) === 'OggS') {
              isCompressedSf3 = true;
            }
            break;
          }
          const subPad = subSize + (subSize & 1);
          if (subPad <= 0) break;
          sub += 8 + subPad;
        }
      } else if (listType === 'pdta') {
        let sub = payloadStart + 4;
        let subGuard = 0;
        while (sub + 8 <= payloadEnd && subGuard < 32) {
          subGuard++;
          const sh = await readSlice(sub, 8);
          if (sh.length < 8) break;
          const shView = new DataView(sh.buffer, sh.byteOffset, sh.byteLength);
          const subId = readFourCC(sh, 0);
          const subSize = shView.getUint32(4, true);
          if (subId === 'phdr' && subSize >= 38 && subSize <= 2 * 1024 * 1024) {
            const phdrBytes = await readSlice(sub + 8, subSize);
            const phdrView = new DataView(phdrBytes.buffer, phdrBytes.byteOffset, phdrBytes.byteLength);
            const count = Math.floor(phdrBytes.length / 38);
            for (let i = 0; i < count - 1; i++) {
              const base = i * 38;
              const name = readFixedString(phdrBytes, base, 20);
              if (!name || name === 'EOP') continue;
              const preset = phdrView.getUint16(base + 20, true);
              const bank = phdrView.getUint16(base + 22, true);
              presets.push({ bank, preset, name });
            }
            break;
          }
          sub += 8 + subSize + (subSize & 1);
        }
      }
    }

    const paddedSize = size + (size & 1);
    if (paddedSize <= 0) break;
    cursor += 8 + paddedSize;
  }

  presets.sort((a, b) => (a.bank !== b.bank ? a.bank - b.bank : a.preset - b.preset));
  return { bankName, presets, isCompressedSf3 };
}

export function readSf2SampleHeaders(bytes: Uint8Array, shdrSpan: RiffChunkSpan): Sf2SampleHeader[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const shdrCount = Math.floor(shdrSpan.size / 46);
  const sampleHeaders: Sf2SampleHeader[] = [];
  for (let i = 0; i < Math.max(0, shdrCount - 1); i++) {
    const base = shdrSpan.offset + i * 46;
    sampleHeaders.push({
      name: readFixedString(bytes, base, 20),
      start: view.getUint32(base + 20, true),
      end: view.getUint32(base + 24, true),
      loopStart: view.getUint32(base + 28, true),
      loopEnd: view.getUint32(base + 32, true),
      sampleRate: view.getUint32(base + 36, true) || 44100,
      originalPitch: bytes[base + 40],
      correction: view.getInt8(base + 41),
      sampleLink: view.getUint16(base + 42, true),
      sampleType: view.getUint16(base + 44, true),
    });
  }
  return sampleHeaders;
}

export function parseSf2WithSamples(
  sourceId: string,
  bytes: Uint8Array,
  chunks: Sf2ChunkMap,
  samples: Float32Array,
  sampleHeaders: Sf2SampleHeader[],
  isCompressedSf3: boolean
): ParsedSf2 | null {
  const { pdta, bankName } = chunks;
  if (!pdta.phdr || !pdta.pbag || !pdta.pgen || !pdta.inst || !pdta.ibag || !pdta.igen || !pdta.shdr) {
    return null;
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  const readBags = (span: RiffChunkSpan) => {
    const count = Math.floor(span.size / 4);
    const out: number[] = new Array(count);
    for (let i = 0; i < count; i++) {
      out[i] = view.getUint16(span.offset + i * 4, true);
    }
    return out;
  };

  const readGens = (span: RiffChunkSpan) => {
    const count = Math.floor(span.size / 4);
    const opers = new Uint16Array(count);
    const vals = new Uint16Array(count);
    for (let i = 0; i < count; i++) {
      opers[i] = view.getUint16(span.offset + i * 4, true);
      vals[i] = view.getUint16(span.offset + i * 4 + 2, true);
    }
    return { opers, vals, count };
  };

  const pbags = readBags(pdta.pbag);
  const pgens = readGens(pdta.pgen);
  const ibags = readBags(pdta.ibag);
  const igens = readGens(pdta.igen);

  const instSpan = pdta.inst;
  const instCount = Math.floor(instSpan.size / 22);
  const instHeaders: Array<{ name: string; bagNdx: number }> = [];
  for (let i = 0; i < instCount; i++) {
    const base = instSpan.offset + i * 22;
    instHeaders.push({
      name: readFixedString(bytes, base, 20),
      bagNdx: view.getUint16(base + 20, true),
    });
  }

  interface InstZoneRaw {
    keyLo: number;
    keyHi: number;
    velLo: number;
    velHi: number;
    gens: RawGenMap;
    sampleId: number;
  }

  const instZonesByIdx: InstZoneRaw[][] = [];
  for (let i = 0; i < Math.max(0, instHeaders.length - 1); i++) {
    const bStart = instHeaders[i].bagNdx;
    const bEnd = instHeaders[i + 1].bagNdx;
    const zones: InstZoneRaw[] = [];
    let globalGens: RawGenMap | null = null;

    for (let b = bStart; b < bEnd && b + 1 < ibags.length; b++) {
      const gStart = ibags[b];
      const gEnd = Math.min(igens.count, ibags[b + 1]);
      const localGens: RawGenMap = {};
      let sampleId = -1;

      for (let g = gStart; g < gEnd; g++) {
        const op = igens.opers[g];
        const raw = igens.vals[g];
        if (op === GEN_SAMPLE_ID) {
          sampleId = raw;
        } else {
          localGens[op] = raw;
        }
      }

      if (b === bStart && sampleId < 0) {
        globalGens = localGens;
        continue;
      }

      if (sampleId < 0 || sampleId >= sampleHeaders.length) continue;

      const merged: RawGenMap = { ...(globalGens ?? {}), ...localGens };
      const kr = merged[GEN_KEY_RANGE];
      const vr = merged[GEN_VEL_RANGE];
      zones.push({
        keyLo: kr !== undefined ? kr & 0xff : 0,
        keyHi: kr !== undefined ? (kr >> 8) & 0xff : 127,
        velLo: vr !== undefined ? vr & 0xff : 0,
        velHi: vr !== undefined ? (vr >> 8) & 0xff : 127,
        gens: merged,
        sampleId,
      });
    }
    instZonesByIdx.push(zones);
  }

  const phdrSpan = pdta.phdr;
  const phdrCount = Math.floor(phdrSpan.size / 38);
  const presets: ParsedSf2Preset[] = [];

  for (let p = 0; p < Math.max(0, phdrCount - 1); p++) {
    const base = phdrSpan.offset + p * 38;
    const name = readFixedString(bytes, base, 20);
    const presetNum = view.getUint16(base + 20, true);
    const bankNum = view.getUint16(base + 22, true);
    const pBagStart = view.getUint16(base + 24, true);
    const pBagEnd = view.getUint16(base + 38 + 24, true);

    if (!name || name === 'EOP') continue;

    const zones: Sf2Zone[] = [];
    let pGlobalGens: RawGenMap | null = null;

    for (let b = pBagStart; b < pBagEnd && b + 1 < pbags.length; b++) {
      const gStart = pbags[b];
      const gEnd = Math.min(pgens.count, pbags[b + 1]);
      const localPGens: RawGenMap = {};
      let instIdx = -1;

      for (let g = gStart; g < gEnd; g++) {
        const op = pgens.opers[g];
        const raw = pgens.vals[g];
        if (op === GEN_INSTRUMENT) {
          instIdx = raw;
        } else {
          localPGens[op] = raw;
        }
      }

      if (b === pBagStart && instIdx < 0) {
        pGlobalGens = localPGens;
        continue;
      }

      if (instIdx < 0 || instIdx >= instZonesByIdx.length) continue;

      const mergedPGens: RawGenMap = { ...(pGlobalGens ?? {}), ...localPGens };
      const pKr = mergedPGens[GEN_KEY_RANGE];
      const pVr = mergedPGens[GEN_VEL_RANGE];
      const pKeyLo = pKr !== undefined ? pKr & 0xff : 0;
      const pKeyHi = pKr !== undefined ? (pKr >> 8) & 0xff : 127;
      const pVelLo = pVr !== undefined ? pVr & 0xff : 0;
      const pVelHi = pVr !== undefined ? (pVr >> 8) & 0xff : 127;

      const getPAdd = (op: number) =>
        mergedPGens[op] !== undefined ? toInt16(mergedPGens[op]) : 0;

      for (const iz of instZonesByIdx[instIdx]) {
        const keyLo = Math.max(pKeyLo, iz.keyLo);
        const keyHi = Math.min(pKeyHi, iz.keyHi);
        const velLo = Math.max(pVelLo, iz.velLo);
        const velHi = Math.min(pVelHi, iz.velHi);
        if (keyLo > keyHi || velLo > velHi) continue;

        const sh = sampleHeaders[iz.sampleId];
        if (!sh) continue;
        if ((sh.sampleType & 0x0010) !== 0) continue;

        const getI = (op: number, def = 0) =>
          iz.gens[op] !== undefined ? toInt16(iz.gens[op]) : def;

        const startOff =
          getI(GEN_START_ADDRS_OFFSET, 0) + getI(GEN_START_ADDRS_COARSE_OFFSET, 0) * 32768;
        const endOff =
          getI(GEN_END_ADDRS_OFFSET, 0) + getI(GEN_END_ADDRS_COARSE_OFFSET, 0) * 32768;
        const loopStartOff =
          getI(GEN_STARTLOOP_ADDRS_OFFSET, 0) +
          getI(GEN_STARTLOOP_ADDRS_COARSE_OFFSET, 0) * 32768;
        const loopEndOff =
          getI(GEN_ENDLOOP_ADDRS_OFFSET, 0) +
          getI(GEN_ENDLOOP_ADDRS_COARSE_OFFSET, 0) * 32768;

        const effStart = Math.max(0, Math.min(samples.length, sh.start + startOff));
        const effEnd = Math.max(0, Math.min(samples.length, sh.end + endOff));
        if (effEnd <= effStart) continue;

        const effLoopStart = sh.loopStart + loopStartOff;
        const effLoopEnd = sh.loopEnd + loopEndOff;

        const overrideRoot =
          iz.gens[GEN_OVERRIDING_ROOT_KEY] !== undefined
            ? toInt16(iz.gens[GEN_OVERRIDING_ROOT_KEY])
            : -1;
        const rootKey =
          overrideRoot >= 0 && overrideRoot <= 127
            ? overrideRoot
            : sh.originalPitch <= 127
            ? sh.originalPitch
            : 60;

        const coarseTune = getI(GEN_COARSE_TUNE, 0) + getPAdd(GEN_COARSE_TUNE);
        const fineTune = getI(GEN_FINE_TUNE, 0) + getPAdd(GEN_FINE_TUNE);
        const scaleTuning = Math.max(0, getI(GEN_SCALE_TUNING, 100) + getPAdd(GEN_SCALE_TUNING));
        const attenuationCb = Math.max(
          0,
          Math.min(1440, getI(GEN_INITIAL_ATTENUATION, 0) + getPAdd(GEN_INITIAL_ATTENUATION))
        );
        const attenuationGain = Math.pow(10, -attenuationCb / 200);
        const panRaw = Math.max(-500, Math.min(500, getI(GEN_PAN, 0) + getPAdd(GEN_PAN)));
        const pan = panRaw / 500;

        const filterFcCents = getI(GEN_INITIAL_FILTER_FC, 13500) + getPAdd(GEN_INITIAL_FILTER_FC);
        const filterFcHz = absCentToHz(filterFcCents);
        const filterQDb = Math.max(0, (getI(GEN_INITIAL_FILTER_Q, 0) + getPAdd(GEN_INITIAL_FILTER_Q)) * 0.1);

        const attackSec = timecentToSec(getI(GEN_ATTACK_VOL_ENV, -12000) + getPAdd(GEN_ATTACK_VOL_ENV), 0.002);
        const holdSec = timecentToSec(getI(GEN_HOLD_VOL_ENV, -12000) + getPAdd(GEN_HOLD_VOL_ENV), 0);
        const decaySec = timecentToSec(getI(GEN_DECAY_VOL_ENV, -12000) + getPAdd(GEN_DECAY_VOL_ENV), 0.005);
        const sustainCb = Math.max(
          0,
          Math.min(1000, getI(GEN_SUSTAIN_VOL_ENV, 0) + getPAdd(GEN_SUSTAIN_VOL_ENV))
        );
        const sustainLevel = sustainCb >= 980 ? 0.001 : Math.pow(10, -sustainCb / 200);
        const releaseSec = timecentToSec(getI(GEN_RELEASE_VOL_ENV, -12000) + getPAdd(GEN_RELEASE_VOL_ENV), 0.02);

        const sampleModes = (iz.gens[GEN_SAMPLE_MODES] ?? 0) & 0x3;
        const validLoop =
          (sampleModes === 1 || sampleModes === 3) &&
          effLoopEnd > effLoopStart &&
          effLoopStart >= effStart &&
          effLoopEnd <= effEnd;

        zones.push({
          keyLo,
          keyHi,
          velLo,
          velHi,
          sampleId: iz.sampleId,
          sampleRate: sh.sampleRate,
          start: effStart,
          end: effEnd,
          loopStart: validLoop ? effLoopStart : effStart,
          loopEnd: validLoop ? effLoopEnd : effEnd,
          sampleModes: validLoop ? sampleModes : 0,
          rootKey,
          coarseTune,
          fineTune,
          chCorrection: sh.correction,
          scaleTuning,
          attenuationGain,
          pan,
          filterFcHz,
          filterQDb,
          attackSec,
          holdSec,
          decaySec,
          sustainLevel,
          releaseSec,
        });
      }
    }

    presets.push({
      bank: bankNum,
      preset: presetNum,
      name,
      zones,
    });
  }

  return {
    sourceId,
    bankName,
    samples,
    sampleHeaders,
    presets,
    isCompressedSf3,
  };
}

export function parseSf2(sourceId: string, bytes: Uint8Array): ParsedSf2 | null {
  const chunks = collectSf2Chunks(bytes);
  if (!chunks || !chunks.smpl || !chunks.pdta.shdr) return null;
  const { smpl, sm24 } = chunks;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sampleHeaders = readSf2SampleHeaders(bytes, chunks.pdta.shdr);

  const hasCompressedSample = sampleHeaders.some((h) => (h.sampleType & 0x0010) !== 0);
  const isCompressedSf3 =
    chunks.majorVersion >= 3 ||
    hasCompressedSample ||
    (smpl.size >= 4 && readFourCC(bytes, smpl.offset) === 'OggS');

  const sampleCount = Math.floor(smpl.size / 2);
  const samples = new Float32Array(isCompressedSf3 ? 0 : sampleCount);
  if (!isCompressedSf3) {
    const has24 = sm24 && sm24.size >= sampleCount;
    for (let i = 0; i < sampleCount; i++) {
      const s16 = view.getInt16(smpl.offset + i * 2, true);
      if (has24 && sm24) {
        const lsb = bytes[sm24.offset + i];
        const s24 = (s16 << 8) | lsb;
        samples[i] = s24 / 8388608.0;
      } else {
        samples[i] = s16 / 32768.0;
      }
    }
  }

  return parseSf2WithSamples(sourceId, bytes, chunks, samples, sampleHeaders, isCompressedSf3);
}

class Sf2RuntimeStore {
  private banks = new Map<string, ParsedSf2>();
  private audioBuffers = new Map<string, Map<string, AudioBuffer>>();
  private readonly maxCachedBanks = 12;

  public setBank(sourceId: string, parsed: ParsedSf2): void {
    this.banks.delete(sourceId);
    this.audioBuffers.delete(sourceId);
    this.banks.set(sourceId, parsed);
    while (this.banks.size > this.maxCachedBanks) {
      const oldestKey = this.banks.keys().next().value;
      if (oldestKey === undefined) break;
      this.banks.delete(oldestKey);
      this.audioBuffers.delete(oldestKey);
    }
  }

  public register(sourceId: string, bytes: Uint8Array): ParsedSf2 | null {
    const existing = this.banks.get(sourceId);
    if (existing) {
      this.banks.delete(sourceId);
      this.banks.set(sourceId, existing);
      return existing;
    }
    const parsed = parseSf2(sourceId, bytes);
    if (parsed && !parsed.isCompressedSf3) {
      this.setBank(sourceId, parsed);
    }
    return parsed;
  }

  public getBank(sourceId: string): ParsedSf2 | undefined {
    const bank = this.banks.get(sourceId);
    if (bank) {
      this.banks.delete(sourceId);
      this.banks.set(sourceId, bank);
    }
    return bank;
  }

  public findMatchingZones(
    sourceId: string,
    bank: number,
    preset: number,
    midiNote: number,
    velocity127: number
  ): { sf2: ParsedSf2; zones: Sf2Zone[] } | null {
    const sf2 = this.getBank(sourceId);
    if (!sf2 || sf2.presets.length === 0) return null;

    const targetPreset = sf2.presets.find((p) => p.bank === bank && p.preset === preset);
    if (!targetPreset) {
      return null;
    }

    let zones = targetPreset.zones.filter(
      (z) =>
        midiNote >= z.keyLo &&
        midiNote <= z.keyHi &&
        velocity127 >= z.velLo &&
        velocity127 <= z.velHi
    );

    if (zones.length === 0) {
      let bestVelDist = 10000;
      const matched: Sf2Zone[] = [];
      for (const z of targetPreset.zones) {
        if (midiNote < z.keyLo || midiNote > z.keyHi) continue;
        const dVel =
          velocity127 < z.velLo
            ? z.velLo - velocity127
            : velocity127 > z.velHi
            ? velocity127 - z.velHi
            : 0;
        if (dVel < bestVelDist) {
          bestVelDist = dVel;
          matched.length = 0;
          matched.push(z);
        } else if (dVel === bestVelDist) {
          matched.push(z);
        }
      }
      zones = matched;
    }

    if (zones.length === 0 && targetPreset.zones.length > 0) {
      let bestKeyDist = 10000;
      let bestVelDist = 10000;
      const matched: Sf2Zone[] = [];
      for (const z of targetPreset.zones) {
        const dKey =
          midiNote < z.keyLo ? z.keyLo - midiNote : midiNote > z.keyHi ? midiNote - z.keyHi : 0;
        const dVel =
          velocity127 < z.velLo
            ? z.velLo - velocity127
            : velocity127 > z.velHi
            ? velocity127 - z.velHi
            : 0;
        if (dKey < bestKeyDist || (dKey === bestKeyDist && dVel < bestVelDist)) {
          bestKeyDist = dKey;
          bestVelDist = dVel;
          matched.length = 0;
          matched.push(z);
        } else if (dKey === bestKeyDist && dVel === bestVelDist) {
          matched.push(z);
        }
      }
      zones = matched;
    }

    if (zones.length === 0) return null;
    return { sf2, zones };
  }

  public getSampleAudioBuffer(
    ctx: AudioContext,
    sf2: ParsedSf2,
    zone: Sf2Zone
  ): AudioBuffer | null {
    let bankBuffers = this.audioBuffers.get(sf2.sourceId);
    if (!bankBuffers) {
      bankBuffers = new Map<string, AudioBuffer>();
      this.audioBuffers.set(sf2.sourceId, bankBuffers);
    }

    const bufferKey = `${zone.sampleId}:${zone.start}:${zone.end}`;
    const cached = bankBuffers.get(bufferKey);
    if (cached) return cached;

    const length = zone.end - zone.start;
    if (length <= 0 || zone.end > sf2.samples.length) return null;

    const safeRate = Math.max(8000, Math.min(192000, zone.sampleRate || 44100));
    const buf = ctx.createBuffer(1, length, safeRate);
    buf.getChannelData(0).set(sf2.samples.subarray(zone.start, zone.end));
    bankBuffers.set(bufferKey, buf);
    return buf;
  }
}

export const sf2Store = new Sf2RuntimeStore();
