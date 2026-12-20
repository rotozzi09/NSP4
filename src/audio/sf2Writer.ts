/**
 * Minimal spec-compliant uncompressed SoundFont 2.01 (16-bit PCM) writer.
 * Used so decoded .sfz instruments play identically in both Web Audio and
 * the native JUCE C++ Sf2Engine via the exact same SF2 pipeline.
 */

export interface Sf2PackZoneInput {
  name: string;
  pcm: Float32Array;
  sampleRate: number;
  rootKey: number;
  keyLo: number;
  keyHi: number;
  velLo: number;
  velHi: number;
  loopMode: 0 | 1 | 3;
  loopStart: number;
  loopEnd: number;
  pan?: number; // -1..1
  attenuationCb?: number; // 0..1440
  coarseTune?: number;
  fineTune?: number;
  filterFcHz?: number;
  attackSec?: number;
  holdSec?: number;
  decaySec?: number;
  sustainLevel?: number; // 0..1
  releaseSec?: number;
}

const SAMPLE_PAD_FRAMES = 46;

function writeFourCC(target: Uint8Array, offset: number, tag: string): void {
  for (let i = 0; i < 4; i++) {
    target[offset + i] = tag.charCodeAt(i) & 0xff;
  }
}

function writeFixedAscii(target: Uint8Array, offset: number, text: string, len: number): void {
  const clean = text.slice(0, len - 1);
  for (let i = 0; i < clean.length; i++) {
    const code = clean.charCodeAt(i);
    target[offset + i] = code >= 32 && code <= 126 ? code : 32;
  }
}

function makeChunk(id: string, payload: Uint8Array): Uint8Array {
  const pad = payload.length & 1;
  const out = new Uint8Array(8 + payload.length + pad);
  writeFourCC(out, 0, id);
  const view = new DataView(out.buffer);
  view.setUint32(4, payload.length, true);
  out.set(payload, 8);
  return out;
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

function makeList(type: string, children: Uint8Array[]): Uint8Array {
  const typeBytes = new Uint8Array(4);
  writeFourCC(typeBytes, 0, type);
  return makeChunk('LIST', concatBytes([typeBytes, ...children]));
}

function secToTimecent(sec: number): number {
  const s = Math.max(0.001, Math.min(100, sec));
  return Math.max(-12000, Math.min(8000, Math.round(1200 * Math.log2(s))));
}

function hzToAbsCent(hz: number): number {
  const clamped = Math.max(20, Math.min(20000, hz));
  return Math.max(1500, Math.min(13500, Math.round(1200 * Math.log2(clamped / 8.1757989156))));
}

function clampI16(val: number): number {
  return Math.max(-32768, Math.min(32767, Math.round(val)));
}

function makeGen(op: number, val: number): Uint8Array {
  const out = new Uint8Array(4);
  const v = new DataView(out.buffer);
  v.setUint16(0, op, true);
  v.setInt16(2, clampI16(val), true);
  return out;
}

function makeRangeGen(op: number, lo: number, hi: number): Uint8Array {
  const out = new Uint8Array(4);
  const v = new DataView(out.buffer);
  v.setUint16(0, op, true);
  out[2] = Math.max(0, Math.min(127, Math.round(lo)));
  out[3] = Math.max(0, Math.min(127, Math.round(hi)));
  return out;
}

export function buildSf2FromZones(
  bankName: string,
  presetName: string,
  zones: Sf2PackZoneInput[]
): Uint8Array {
  const validZones = zones.filter((z) => z.pcm.length > 0);
  if (validZones.length === 0) {
    throw new Error('Nenhuma amostra PCM válida para empacotar em SF2.');
  }

  let totalSamples = 0;
  for (const z of validZones) {
    totalSamples += z.pcm.length + SAMPLE_PAD_FRAMES;
  }

  const smplPayload = new Uint8Array(totalSamples * 2);
  const smplView = new DataView(smplPayload.buffer);
  const shdrParts: Uint8Array[] = [];
  const ibagParts: Uint8Array[] = [];
  const igenParts: Uint8Array[] = [];

  let cursor = 0;
  let genIndex = 0;

  for (let i = 0; i < validZones.length; i++) {
    const z = validZones[i];
    const start = cursor;
    const len = z.pcm.length;
    for (let s = 0; s < len; s++) {
      const clamped = Math.max(-1, Math.min(1, z.pcm[s]));
      smplView.setInt16((start + s) * 2, clampI16(clamped * 32767), true);
    }
    const end = start + len;
    cursor = end + SAMPLE_PAD_FRAMES;

    const validLoop =
      (z.loopMode === 1 || z.loopMode === 3) &&
      z.loopEnd > z.loopStart &&
      z.loopStart >= 0 &&
      z.loopEnd <= len;
    const loopStart = validLoop ? start + z.loopStart : start;
    const loopEnd = validLoop ? start + z.loopEnd : end;

    const sh = new Uint8Array(46);
    const shV = new DataView(sh.buffer);
    writeFixedAscii(sh, 0, z.name || `Zone${i + 1}`, 20);
    shV.setUint32(20, start, true);
    shV.setUint32(24, end, true);
    shV.setUint32(28, loopStart, true);
    shV.setUint32(32, loopEnd, true);
    shV.setUint32(36, Math.max(8000, Math.min(192000, Math.round(z.sampleRate || 44100))), true);
    sh[40] = Math.max(0, Math.min(127, Math.round(z.rootKey)));
    shV.setInt8(41, 0);
    shV.setUint16(42, 0, true);
    shV.setUint16(44, 1, true); // monoSample
    shdrParts.push(sh);

    // Record ibag start index
    const ib = new Uint8Array(4);
    new DataView(ib.buffer).setUint16(0, genIndex, true);
    ibagParts.push(ib);

    const pushGen = (g: Uint8Array) => {
      igenParts.push(g);
      genIndex++;
    };

    pushGen(makeRangeGen(43, z.keyLo, z.keyHi)); // keyRange
    pushGen(makeRangeGen(44, z.velLo, z.velHi)); // velRange
    pushGen(makeGen(58, Math.max(0, Math.min(127, Math.round(z.rootKey))))); // overridingRootKey
    if (z.pan !== undefined && Math.abs(z.pan) > 0.001) {
      pushGen(makeGen(17, Math.max(-500, Math.min(500, Math.round(z.pan * 500)))));
    }
    if (z.attenuationCb !== undefined && z.attenuationCb > 0) {
      pushGen(makeGen(48, Math.max(0, Math.min(1440, Math.round(z.attenuationCb)))));
    }
    if (z.coarseTune) {
      pushGen(makeGen(51, z.coarseTune));
    }
    if (z.fineTune) {
      pushGen(makeGen(52, z.fineTune));
    }
    if (z.filterFcHz !== undefined && z.filterFcHz < 19500) {
      pushGen(makeGen(8, hzToAbsCent(z.filterFcHz)));
    }
    if (z.attackSec !== undefined && z.attackSec > 0.002) {
      pushGen(makeGen(34, secToTimecent(z.attackSec)));
    }
    if (z.holdSec !== undefined && z.holdSec > 0.001) {
      pushGen(makeGen(35, secToTimecent(z.holdSec)));
    }
    if (z.decaySec !== undefined && z.decaySec > 0.005) {
      pushGen(makeGen(36, secToTimecent(z.decaySec)));
    }
    if (z.sustainLevel !== undefined && z.sustainLevel < 0.999) {
      const cb = z.sustainLevel <= 0.001 ? 1000 : Math.min(1000, Math.round(-200 * Math.log10(z.sustainLevel)));
      pushGen(makeGen(37, cb));
    }
    if (z.releaseSec !== undefined && z.releaseSec > 0.005) {
      pushGen(makeGen(38, secToTimecent(z.releaseSec)));
    }
    if (validLoop) {
      pushGen(makeGen(54, z.loopMode));
    }
    pushGen(makeGen(53, i)); // sampleID (must be last)
  }

  // Terminators
  const eos = new Uint8Array(46);
  writeFixedAscii(eos, 0, 'EOS', 20);
  shdrParts.push(eos);

  const ibagEnd = new Uint8Array(4);
  new DataView(ibagEnd.buffer).setUint16(0, genIndex, true);
  ibagParts.push(ibagEnd);
  igenParts.push(makeGen(0, 0));

  const inst0 = new Uint8Array(22);
  writeFixedAscii(inst0, 0, presetName || 'SFZ', 20);
  const instEnd = new Uint8Array(22);
  writeFixedAscii(instEnd, 0, 'EOI', 20);
  new DataView(instEnd.buffer).setUint16(20, validZones.length, true);

  const pbag0 = new Uint8Array(4);
  const pbagEnd = new Uint8Array(4);
  new DataView(pbagEnd.buffer).setUint16(0, 1, true);
  const pgenData = concatBytes([makeGen(41, 0), makeGen(0, 0)]);

  const phdr0 = new Uint8Array(38);
  writeFixedAscii(phdr0, 0, presetName || 'SFZ', 20);
  const phdrEnd = new Uint8Array(38);
  writeFixedAscii(phdrEnd, 0, 'EOP', 20);
  new DataView(phdrEnd.buffer).setUint16(24, 1, true);

  const ifil = new Uint8Array(4);
  new DataView(ifil.buffer).setUint16(0, 2, true);
  new DataView(ifil.buffer).setUint16(2, 1, true);

  const inamStr = `${bankName || presetName || 'SFZ'}\0`;
  const inam = new Uint8Array(inamStr.length);
  for (let i = 0; i < inamStr.length; i++) inam[i] = inamStr.charCodeAt(i) & 0xff;

  const info = makeList('INFO', [makeChunk('ifil', ifil), makeChunk('INAM', inam)]);
  const sdta = makeList('sdta', [makeChunk('smpl', smplPayload)]);
  const pdta = makeList('pdta', [
    makeChunk('phdr', concatBytes([phdr0, phdrEnd])),
    makeChunk('pbag', concatBytes([pbag0, pbagEnd])),
    makeChunk('pmod', new Uint8Array(10)),
    makeChunk('pgen', pgenData),
    makeChunk('inst', concatBytes([inst0, instEnd])),
    makeChunk('ibag', concatBytes(ibagParts)),
    makeChunk('imod', new Uint8Array(10)),
    makeChunk('igen', concatBytes(igenParts)),
    makeChunk('shdr', concatBytes(shdrParts)),
  ]);

  const sfbk = new Uint8Array(4);
  writeFourCC(sfbk, 0, 'sfbk');
  return makeChunk('RIFF', concatBytes([sfbk, info, sdta, pdta]));
}
