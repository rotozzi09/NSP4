import type {
  AmpModel,
  ArpMode,
  ArpRate,
  DelayEffectType,
  DelayFilterMode,
  EffectsState,
  Mod1Type,
  Mod2Type,
  OrganModel,
  OrganState,
  OrganVibrato,
  PianoCategory,
  PianoLayerParams,
  PianoState,
  PianoTimbre,
  PianoTouch,
  ReverbType,
  RotarySpeed,
  SynthFilterType,
  SynthLayerParams,
  SynthLfoDest,
  SynthLfoWave,
  SynthState,
  SynthVibratoMode,
  SynthVoiceMode,
  SynthWave,
} from '../types/nord';
import { arpValueToRate } from './synthLayers';

// ---------------------------------------------------------------------------
// Hardware firmware OS v1.66 tables (from ymatrix1/nd-matrix-1 reference)
// ---------------------------------------------------------------------------

export const SPLIT_NOTE_TABLE = [36, 41, 48, 53, 60, 65, 72, 77, 84, 89, 96] as const;

export const ENV_ATTACK_MS_TABLE: readonly number[] = [
  0.5, 0.6, 0.7, 0.9, 1.1, 1.3, 1.5, 1.8, 2.1, 2.5, 3.0, 3.5, 4.0, 4.7, 5.5, 6.3, 7.3, 8.4, 9.7,
  11.0, 13.0, 14.0, 16.0, 19.0, 21.0, 24.0, 27.0, 31.0, 34.0, 39.0, 43.0, 49.0, 54.0, 61.0, 68.0,
  75.0, 84.0, 93.0, 103.0, 114.0, 126.0, 139.0, 153.0, 169.0, 186.0, 204.0, 224.0, 246.0, 269.0,
  295.0, 322.0, 352.0, 384.0, 419.0, 456.0, 496.0, 540.0, 586.0, 636.0, 690.0, 748.0, 810.0,
  876.0, 947.0, 1020.0, 1100.0, 1190.0, 1280.0, 1380.0, 1490.0, 1600.0, 1720.0, 1850.0, 1990.0,
  2130.0, 2280.0, 2450.0, 2620.0, 2810.0, 3000.0, 3210.0, 3430.0, 3660.0, 3910.0, 4170.0, 4450.0,
  4740.0, 5050.0, 5370.0, 5720.0, 6080.0, 6470.0, 6870.0, 7300.0, 7750.0, 8220.0, 8720.0, 9250.0,
  9800.0, 10000.0, 11000.0, 12000.0, 12000.0, 13000.0, 14000.0, 15000.0, 15000.0, 16000.0,
  17000.0, 18000.0, 19000.0, 20000.0, 21000.0, 22000.0, 24000.0, 25000.0, 26000.0, 27000.0,
  29000.0, 30000.0, 32000.0, 34000.0, 35000.0, 37000.0, 39000.0, 41000.0, 43000.0, 45000.0,
];

export const ENV_DECAY_MS_TABLE: readonly number[] = [
  3.0, 3.5, 4.0, 4.6, 5.3, 6.0, 6.9, 7.9, 9.0, 10.0, 12.0, 13.0, 15.0, 17.0, 19.0, 21.0, 23.0,
  26.0, 29.0, 33.0, 36.0, 41.0, 45.0, 50.0, 55.0, 61.0, 68.0, 75.0, 82.0, 91.0, 100.0, 110.0,
  120.0, 132.0, 144.0, 158.0, 173.0, 188.0, 206.0, 224.0, 244.0, 265.0, 288.0, 313.0, 340.0,
  368.0, 399.0, 432.0, 467.0, 505.0, 545.0, 588.0, 634.0, 683.0, 736.0, 792.0, 851.0, 915.0,
  983.0, 1050.0, 1130.0, 1210.0, 1300.0, 1390.0, 1490.0, 1590.0, 1700.0, 1820.0, 1940.0, 2070.0,
  2210.0, 2360.0, 2510.0, 2670.0, 2850.0, 3030.0, 3220.0, 3420.0, 3640.0, 3860.0, 4100.0, 4350.0,
  4610.0, 4890.0, 5180.0, 5490.0, 5810.0, 6150.0, 6500.0, 6880.0, 7270.0, 7680.0, 8110.0, 8570.0,
  9040.0, 9540.0, 10000.0, 11000.0, 11000.0, 12000.0, 12000.0, 13000.0, 14000.0, 14000.0,
  15000.0, 16000.0, 17000.0, 18000.0, 19000.0, 20000.0, 20000.0, 22000.0, 23000.0, 24000.0,
  25000.0, 26000.0, 27000.0, 29000.0, 30000.0, 31000.0, 33000.0, 34000.0, 36000.0, 38000.0,
  39000.0, 41000.0, 43000.0, 45000.0,
];

export const ENV_RELEASE_MS_TABLE = ENV_DECAY_MS_TABLE;

export const FILTER_CUTOFF_HZ_TABLE: readonly number[] = [
  14.0, 15.0, 15.0, 16.0, 17.0, 18.0, 19.0, 21.0, 22.0, 23.0, 24.0, 26.0, 27.0, 29.0, 31.0, 33.0,
  35.0, 37.0, 39.0, 41.0, 44.0, 46.0, 49.0, 52.0, 55.0, 58.0, 62.0, 65.0, 69.0, 73.0, 78.0, 82.0,
  87.0, 92.0, 98.0, 104.0, 110.0, 117.0, 123.0, 131.0, 139.0, 147.0, 156.0, 165.0, 175.0, 185.0,
  196.0, 208.0, 220.0, 233.0, 247.0, 262.0, 277.0, 294.0, 311.0, 330.0, 349.0, 370.0, 392.0,
  415.0, 440.0, 466.0, 494.0, 523.0, 554.0, 587.0, 622.0, 659.0, 698.0, 740.0, 784.0, 831.0,
  880.0, 932.0, 988.0, 1000.0, 1100.0, 1200.0, 1200.0, 1300.0, 1400.0, 1500.0, 1600.0, 1700.0,
  1800.0, 1900.0, 2000.0, 2100.0, 2200.0, 2300.0, 2500.0, 2600.0, 2800.0, 3000.0, 3100.0, 3300.0,
  3500.0, 3700.0, 4000.0, 4200.0, 4400.0, 4700.0, 5000.0, 5300.0, 5600.0, 5900.0, 6300.0, 6600.0,
  7000.0, 7500.0, 7900.0, 8400.0, 8900.0, 9400.0, 10000.0, 11000.0, 11000.0, 12000.0, 13000.0,
  14000.0, 16000.0, 18000.0, 19000.0, 21000.0, 24000.0, 26000.0, 29000.0, 32000.0,
];

export const LFO_RATE_HZ_TABLE: readonly number[] = [
  0.03, 0.03, 0.03, 0.04, 0.04, 0.04, 0.05, 0.05, 0.05, 0.06, 0.06, 0.07, 0.07, 0.08, 0.09, 0.09,
  0.1, 0.11, 0.12, 0.13, 0.14, 0.15, 0.16, 0.17, 0.19, 0.2, 0.22, 0.24, 0.26, 0.28, 0.3, 0.32,
  0.35, 0.38, 0.41, 0.44, 0.47, 0.51, 0.55, 0.6, 0.64, 0.7, 0.75, 0.81, 0.88, 0.95, 1.0, 1.1,
  1.2, 1.3, 1.4, 1.5, 1.6, 1.8, 1.9, 2.0, 2.2, 2.4, 2.6, 2.8, 3.0, 3.2, 3.5, 3.8, 4.1, 4.4, 4.8,
  5.2, 5.6, 6.0, 6.5, 7.0, 7.6, 8.2, 8.8, 9.5, 10.0, 11.0, 12.0, 13.0, 14.0, 15.0, 16.0, 18.0,
  19.0, 21.0, 22.0, 24.0, 26.0, 28.0, 30.0, 33.0, 35.0, 38.0, 41.0, 45.0, 48.0, 52.0, 56.0, 61.0,
  65.0, 71.0, 76.0, 82.0, 89.0, 96.0, 104.0, 112.0, 121.0, 131.0, 141.0, 153.0, 165.0, 178.0,
  192.0, 208.0, 224.0, 242.0, 262.0, 283.0, 305.0, 330.0, 356.0, 385.0, 415.0, 449.0, 484.0,
  523.0,
];

export const DELAY_TIME_MS: readonly number[] = [
  1500.0, 1420.0, 1360.0, 1300.0, 1250.0, 1200.0, 1150.0, 1110.0, 1070.0, 1030.0, 1000.0, 952.0,
  909.0, 870.0, 833.0, 790.0, 750.0, 732.0, 714.0, 698.0, 682.0, 667.0, 652.0, 638.0, 625.0,
  612.0, 600.0, 588.0, 577.0, 566.0, 556.0, 546.0, 541.0, 536.0, 531.0, 526.0, 522.0, 517.0,
  513.0, 508.0, 504.0, 500.0, 496.0, 492.0, 488.0, 484.0, 480.0, 476.0, 472.0, 469.0, 465.0,
  462.0, 458.0, 455.0, 451.0, 448.0, 444.0, 441.0, 438.0, 435.0, 432.0, 428.0, 423.0, 417.0,
  411.0, 405.0, 400.0, 395.0, 390.0, 385.0, 380.0, 375.0, 366.0, 357.0, 349.0, 341.0, 333.0,
  326.0, 319.0, 313.0, 306.0, 300.0, 289.0, 278.0, 268.0, 259.0, 250.0, 238.0, 227.0, 217.0,
  198.0, 188.0, 179.0, 170.0, 163.0, 156.0, 150.0, 144.0, 139.0, 134.0, 129.0, 125.0, 119.0,
  114.0, 109.0, 104.0, 99.0, 94.0, 83.0, 75.0, 68.0, 63.0, 58.0, 54.0, 50.0, 47.0, 44.0, 42.0,
  40.0, 37.0, 34.0, 31.0, 30.0, 28.0, 26.0, 24.0, 22.0, 20.0,
];

export const DELAY_SYNC_BEATS: readonly number[] = [
  2.0,
  1.5,
  4.0 / 3.0,
  8.0 / 7.0,
  1.0,
  0.75,
  2.0 / 3.0,
  4.0 / 7.0,
  0.5,
  0.375,
  1.0 / 3.0,
  2.0 / 7.0,
  0.25,
  1.0 / 6.0,
  0.125,
  1.0 / 12.0,
  0.0625,
];

export const ARP_RATE_TABLE: readonly number[] = [
  32, 32, 36, 40, 48, 52, 56, 60,
  68, 72, 76, 84, 88, 92, 96, 100,
  108, 112, 116, 120, 124, 128, 132, 136,
  140, 144, 148, 152, 156, 156, 160, 164,
  168, 172, 172, 176, 180, 184, 188, 188,
  192, 196, 200, 200, 204, 208, 212, 216,
  216, 220, 224, 228, 232, 236, 240, 244,
  248, 252, 256, 260, 264, 268, 276, 280,
  284, 292, 296, 304, 308, 316, 324, 332,
  340, 348, 356, 364, 372, 380, 392, 400,
  408, 420, 432, 440, 452, 464, 476, 488,
  504, 516, 532, 548, 564, 580, 596, 616,
  636, 656, 676, 700, 724, 752, 784, 820,
  856, 900, 944, 988, 1040, 1092, 1148, 1204,
  1264, 1324, 1392, 1456, 1524, 1596, 1668, 1744,
  1820, 1900, 1980, 2060, 2144, 2228, 2312, 2400,
];

const EQ_GAIN_DB_PER_COUNT = 0.25;

// ---------------------------------------------------------------------------
// Clavia ARM0 MurmurHash2 sound-name hash
// ---------------------------------------------------------------------------

const utf8Encoder = new TextEncoder();

/**
 * Computes Clavia Stage 4 OS v1.66 (`ARM0 @ 0x0a5a44`) preset sound-name hash
 * (MurmurHash2 with BE 4-byte chunks, seed = len, 0 -> 1).
 */
export function nordNameHash(stem: string): number {
  const M = 0x5bd1e995;
  const data = utf8Encoder.encode(stem);
  let h = data.length >>> 0;
  let i = 0;

  while (i + 4 <= data.length) {
    let k =
      ((data[i] << 24) |
        (data[i + 1] << 16) |
        (data[i + 2] << 8) |
        data[i + 3]) >>>
      0;
    k = Math.imul(k, M) >>> 0;
    k = (k ^ (k >>> 24)) >>> 0;
    k = Math.imul(k, M) >>> 0;
    h = Math.imul(h, M) >>> 0;
    h = (h ^ k) >>> 0;
    i += 4;
  }

  const rem = data.length - i;
  if (rem === 3) h = (h ^ (data[i + 2] << 16)) >>> 0;
  if (rem >= 2) h = (h ^ (data[i + 1] << 8)) >>> 0;
  if (rem >= 1) {
    h = (h ^ data[i]) >>> 0;
    h = Math.imul(h, M) >>> 0;
  }

  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, M) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  return h === 0 ? 1 : h >>> 0;
}

export function nordNameHashMatches(stem: string, target: number): boolean {
  if (!target) return false;
  return nordNameHash(stem) === (target >>> 0) || nordNameHash(stem.toUpperCase()) === (target >>> 0);
}

// ---------------------------------------------------------------------------
// Big-endian MSB-first BitReader (mirrors nord-core/src/cbin/bitstream.rs)
// ---------------------------------------------------------------------------

export class BitReader {
  private readonly data: Uint8Array;
  private bitPos = 0;
  private readonly totalBits: number;

  constructor(data: Uint8Array) {
    this.data = data;
    this.totalBits = data.length * 8;
  }

  setBitPos(pos: number): void {
    if (pos < 0 || pos > this.totalBits) {
      throw new Error(`CBIN bitPos out of range: ${pos} / ${this.totalBits}`);
    }
    this.bitPos = pos;
  }

  readBits(n: number): number {
    if (n === 0) return 0;
    if (this.bitPos + n > this.totalBits) {
      throw new Error(`CBIN readBits(${n}) overrun at ${this.bitPos} / ${this.totalBits}`);
    }
    let val = 0;
    for (let i = 0; i < n; i++) {
      const byteIdx = this.bitPos >>> 3;
      const bitIdx = 7 - (this.bitPos & 7);
      const bit = (this.data[byteIdx] >>> bitIdx) & 1;
      val = (val * 2 + bit) >>> 0;
      this.bitPos++;
    }
    return val >>> 0;
  }

  readBool(): boolean {
    return this.readBits(1) !== 0;
  }
}

function decodeSigned(raw: number, bits: number): number {
  const signBit = 1 << (bits - 1);
  const mask = (1 << bits) - 1;
  const masked = raw & mask;
  return (masked & signBit) !== 0 ? masked - (1 << bits) : masked;
}

function readMorphBase(r: BitReader, bitPos: number, width: number): number {
  r.setBitPos(bitPos);
  const base = r.readBits(width);
  // Skip 3 * (width + 1) morph delta bits
  r.setBitPos(bitPos + width + 3 * (width + 1));
  return base;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function readAscii(bytes: Uint8Array, start: number, len: number): string {
  let out = '';
  const end = Math.min(bytes.length, start + len);
  for (let i = start; i < end; i++) {
    const ch = bytes[i];
    if (ch >= 32 && ch <= 126) out += String.fromCharCode(ch);
  }
  return out;
}

// ---------------------------------------------------------------------------
// CBIN Header
// ---------------------------------------------------------------------------

export type CbinTag = 'ns4p' | 'ns4l' | 'ns4o' | 'ns4n' | 'ns4y' | 'ns4t' | 'npno' | 'nsmp';

export interface CbinHeader {
  formatVersion: number;
  tag: CbinTag;
  bankIndex: number;
  locationIndex: number;
  bankSlotLabel?: string;
  categoryId: number;
  schemaId: number;
  checksum: number;
  payload: Uint8Array;
}

export function formatBankSlotLabel(bankIndex: number, locationIndex: number): string {
  const bankLetter = String.fromCharCode(65 + Math.min(7, Math.max(0, bankIndex)));
  const progNum = (locationIndex % 48) + 1;
  const page = Math.floor((progNum - 1) / 8) + 1;
  const btn = ((progNum - 1) % 8) + 1;
  return `${bankLetter}:${page}${btn}`;
}

export function parseCbinHeader(bytes: Uint8Array): CbinHeader | null {
  if (bytes.length < 48) return null;
  if (readAscii(bytes, 0, 4) !== 'CBIN') return null;
  const tag = readAscii(bytes, 8, 4).trim() as CbinTag;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const formatVersion = view.getUint32(4, true);
  const bankIndex = view.getUint16(12, true);
  const locationIndex = view.getUint16(14, true);
  const categoryId = view.getUint32(16, true);
  const schemaId = view.getUint16(20, true);
  const checksum = view.getUint32(24, true);
  const bankSlotLabel =
    tag === 'ns4p' || tag === 'ns4l' ? formatBankSlotLabel(bankIndex, locationIndex) : undefined;

  return {
    formatVersion,
    tag,
    bankIndex,
    locationIndex,
    bankSlotLabel,
    categoryId,
    schemaId,
    checksum,
    payload: bytes.subarray(48),
  };
}

// ---------------------------------------------------------------------------
// FX Block Decoder (0x36, 55 bytes = 440 bits)
// ---------------------------------------------------------------------------

export interface DecodedFxBlock {
  hasAnyEnabled: boolean;
  delayMs: number;
  delaySyncBeats: number;
  effects: Omit<EffectsState, 'enabled'>;
}

function mapMod1Type(raw: number): { type: Mod1Type; variation: boolean } {
  const variation = (raw & 1) !== 0;
  switch (raw >> 1) {
    case 0:
      return { type: 'A-PAN', variation };
    case 1:
      return { type: 'TREM', variation };
    case 2:
      return { type: 'RM', variation };
    case 3:
      return { type: 'A-WAH', variation };
    case 4:
      return { type: 'WAH', variation };
    case 5:
      return { type: 'PUMP', variation };
    default:
      return { type: 'TREM', variation };
  }
}

function mapMod2Type(raw: number): { type: Mod2Type; variation: boolean } {
  const variation = (raw & 1) !== 0;
  switch (raw >> 1) {
    case 0:
      return { type: 'PHAS', variation };
    case 1:
      return { type: 'FLANG', variation };
    case 2:
      return { type: 'CHOR', variation };
    case 3:
      return { type: 'VIBE', variation };
    case 4:
      return { type: 'ENS', variation };
    case 5:
      return { type: 'SPIN', variation };
    default:
      return { type: 'CHOR', variation };
  }
}

function mapAmpMode(mode: number): { model: AmpModel; variation: boolean; ampSimOn: boolean } {
  switch (mode) {
    case 1:
      return { model: 'TWIN', variation: false, ampSimOn: true };
    case 2:
      return { model: 'TWIN', variation: true, ampSimOn: true };
    case 3:
      return { model: 'JC', variation: false, ampSimOn: true };
    case 4:
      return { model: 'JC', variation: true, ampSimOn: true };
    case 5:
      return { model: 'SMALL', variation: false, ampSimOn: true };
    case 6:
      return { model: 'SMALL', variation: true, ampSimOn: true };
    case 7:
      return { model: 'ROTARY', variation: false, ampSimOn: true };
    case 8:
      return { model: 'LP', variation: false, ampSimOn: true };
    case 9:
      return { model: 'HP', variation: false, ampSimOn: true };
    default:
      return { model: 'TWIN', variation: false, ampSimOn: false };
  }
}

function mapDelayFilter(type: number): DelayFilterMode {
  switch (type & 3) {
    case 1:
      return 'lp';
    case 2:
      return 'hp';
    case 3:
      return 'bp';
    default:
      return 'off';
  }
}

function mapDelayEffect(raw: number): { effect: DelayEffectType; variation: boolean } {
  const variation = (raw & 1) !== 0;
  switch (raw) {
    case 1:
    case 2:
      return { effect: 'CHOR', variation: raw === 2 };
    case 3:
    case 4:
      return { effect: 'VIBE', variation: raw === 4 };
    case 5:
    case 6:
      return { effect: 'ENS', variation: raw === 6 };
    case 7:
    case 8:
      return { effect: 'FLAM', variation: raw === 8 };
    case 9:
    case 10:
      return { effect: 'SPACE', variation: raw === 10 };
    default:
      return { effect: 'off', variation: false };
  }
}

function mapReverbModel(type4: number): { type: ReverbType; chorale: boolean } {
  const chorale = (type4 & 1) !== 0;
  switch (type4 >> 1) {
    case 0:
      return { type: 'SPRING', chorale };
    case 1:
      return { type: 'BOOTH', chorale };
    case 2:
      return { type: 'ROOM', chorale };
    case 3:
      return { type: 'STAGE', chorale };
    case 4:
      return { type: 'HALL', chorale };
    default:
      return { type: 'CATH', chorale };
  }
}

export function decodeFxBlock(slice: Uint8Array): DecodedFxBlock {
  if (slice.length < 55) {
    throw new Error(`FX block too short: ${slice.length} < 55`);
  }
  const r = new BitReader(slice.subarray(0, 55));
  r.setBitPos(8);
  const mod1Enabled = r.readBool();
  const mod1ClockSync = r.readBool();
  const mod1RateRaw = readMorphBase(r, 10, 7);
  const mod1AmtRaw = readMorphBase(r, 41, 7);
  r.setBitPos(72);
  const mod1TypeRaw = r.readBits(4);

  const mod2Enabled = r.readBool();
  const mod2RateRaw = readMorphBase(r, 77, 7);
  const mod2AmtRaw = readMorphBase(r, 108, 7);
  r.setBitPos(139);
  const mod2TypeRaw = r.readBits(4);

  const ampEnabled = r.readBool();
  const eqTrebleDb = decodeSigned(r.readBits(7), 7) * EQ_GAIN_DB_PER_COUNT;
  const eqMidDb = decodeSigned(r.readBits(7), 7) * EQ_GAIN_DB_PER_COUNT;
  const eqBassDb = decodeSigned(r.readBits(7), 7) * EQ_GAIN_DB_PER_COUNT;
  const eqMidFreqRaw = readMorphBase(r, 165, 7);
  const ampDriveRaw = readMorphBase(r, 196, 7);

  r.setBitPos(231);
  const compEnabled = r.readBool();
  const compAmount = r.readBits(7) / 127;
  const compFast = r.readBool();

  const delayEnabled = r.readBool();
  const delayClockSync = r.readBool();
  const dlyRateRaw = readMorphBase(r, 242, 14);
  const dlyMixRaw = readMorphBase(r, 301, 7);
  r.setBitPos(332);
  const delayMode = r.readBits(2);
  const delayPingPongBit = r.readBool();
  const delayFbFilterBit = r.readBool();
  const dlyFbRaw = readMorphBase(r, 336, 7);
  r.setBitPos(367);
  const delayFbFxType = r.readBits(4);

  const reverbEnabled = r.readBool();
  const reverbAmtRaw = readMorphBase(r, 372, 7);
  r.setBitPos(403);
  const reverbColor = r.readBits(2);
  const reverbTypeRaw = r.readBits(3);
  const ampTypeNew = r.readBits(9);

  const mod1 = mapMod1Type(mod1TypeRaw);
  const mod2 = mapMod2Type(mod2TypeRaw);
  const ampMode = mapAmpMode(ampTypeNew & 0x0f);
  const delayIdx = Math.min(127, (dlyRateRaw >>> 7) & 0x7f);
  const delayMs = DELAY_TIME_MS[delayIdx];
  const delaySyncIdx = Math.min(16, Math.floor((delayIdx * 17) / 128));
  const delaySyncBeats = DELAY_SYNC_BEATS[delaySyncIdx];
  const delayFilterMode = mapDelayFilter(((delayPingPongBit ? 1 : 0) << 1) | (delayFbFilterBit ? 1 : 0));
  const delayEffect = mapDelayEffect(delayFbFxType);

  const reverbType4 = ((reverbTypeRaw << 1) | ((ampTypeNew >>> 8) & 1)) & 0x0f;
  const reverb = mapReverbModel(reverbType4);

  const hasAnyEnabled =
    mod1Enabled || mod2Enabled || ampEnabled || delayEnabled || compEnabled || reverbEnabled;

  // Map 20..1500 ms onto 0..1 knob (or normalized sync ratio when mstClk is on)
  const delayTempoNorm = delayClockSync
    ? clamp01(1 - delayIdx / 127)
    : clamp01((delayMs - 20) / 1480);

  return {
    hasAnyEnabled,
    delayMs,
    delaySyncBeats,
    effects: {
      mod1: {
        enabled: mod1Enabled,
        type: mod1.type,
        rate: clamp01(mod1RateRaw / 127),
        amount: clamp01(mod1AmtRaw / 127),
        mstClk: mod1ClockSync,
        variation: mod1.variation,
      },
      mod2: {
        enabled: mod2Enabled,
        type: mod2.type,
        rate: clamp01(mod2RateRaw / 127),
        amount: clamp01(mod2AmtRaw / 127),
        variation: mod2.variation,
      },
      amp: {
        enabled: ampEnabled,
        model: ampMode.model,
        drive: clamp01(ampDriveRaw / 127),
        midFreq: clamp01(eqMidFreqRaw / 127),
        bass: clamp01(0.5 + eqBassDb / 30),
        mid: clamp01(0.5 + eqMidDb / 30),
        treble: clamp01(0.5 + eqTrebleDb / 30),
        variation: ampMode.variation,
      },
      delay: {
        enabled: delayEnabled,
        tempo: delayTempoNorm,
        feedback: clamp01(dlyFbRaw / 127),
        dryWet: clamp01(dlyMixRaw / 127),
        pingPong: (delayMode & 0b01) !== 0,
        analog: (delayMode & 0b10) !== 0,
        mstClk: delayClockSync,
        filterMode: delayFilterMode,
        effect: delayEffect.effect,
        variation: delayEffect.variation,
      },
      comp: {
        enabled: compEnabled,
        amount: clamp01(compAmount),
        fast: compFast,
      },
      reverb: {
        enabled: reverbEnabled,
        type: reverb.type,
        dryWet: clamp01(reverbAmtRaw / 127),
        bright: reverbColor > 0,
        chorale: reverb.chorale,
      },
    },
  };
}

// ---------------------------------------------------------------------------
// Organ Block Decoder (0x11, 135 bytes)
// ---------------------------------------------------------------------------

export interface DecodedOrganBlock {
  organ: OrganState;
  fx: DecodedFxBlock;
  octaveShiftA: number;
  octaveShiftB: number;
}

function decodeOrganModel(idx: number): OrganModel {
  switch (idx) {
    case 0:
      return 'B3';
    case 1:
      return 'Vox';
    case 2:
      return 'Farfisa';
    case 3:
      return 'Pipe1';
    case 5:
      return 'B3Bass';
    default:
      return 'Pipe2';
  }
}

function decodeVibratoType(idx: number, on: boolean): OrganVibrato {
  if (!on) return 'off';
  const map: OrganVibrato[] = ['V1', 'C1', 'V2', 'C2', 'V3', 'C3'];
  return map[Math.min(5, Math.max(0, idx))];
}

function unpackOrganLayer(r: BitReader, base: number) {
  r.setBitPos(base + 12);
  const octave = Math.max(-2, Math.min(2, decodeSigned(r.readBits(4), 4)));
  r.setBitPos(base + 17);
  const rawModel = r.readBits(3);
  const drawbars: number[] = [];
  for (let i = 0; i < 9; i++) {
    drawbars.push(Math.min(8, readMorphBase(r, base + 40 + i * 19, 4)));
  }
  r.setBitPos(base + 232);
  const vibratoOn = r.readBool();
  const percOn = r.readBool();
  const percThird = r.readBool();
  const percFast = r.readBool();
  const percSoft = r.readBool();
  return {
    model: decodeOrganModel(rawModel),
    octave,
    drawbars,
    vibratoOn,
    percOn,
    percThird,
    percFast,
    percSoft,
  };
}

export function decodeOrganPreset(
  slice: Uint8Array,
  sectionEnabled = true
): DecodedOrganBlock {
  if (slice.length < 135) {
    throw new Error(`Organ block too short: ${slice.length} < 135`);
  }
  const r = new BitReader(slice.subarray(0, 135));
  r.setBitPos(9);
  const enableI = r.readBits(2);
  const lvlA = readMorphBase(r, 14, 7) / 127;
  const lvlB = readMorphBase(r, 45, 7) / 127;
  r.setBitPos(80);
  const rotaryOn = r.readBool();
  const leslieBits = r.readBits(2);
  const rotarySpeed: RotarySpeed =
    leslieBits === 1 ? 'slow' : leslieBits === 3 ? 'fast' : 'stop';
  r.setBitPos(92);
  const rotaryDrive = clamp01(r.readBits(7) / 127);
  r.setBitPos(130);
  const vibratoType = Math.min(5, r.readBits(3));

  const layA = unpackOrganLayer(r, 144);
  const layB = unpackOrganLayer(r, 392);
  const fx = decodeFxBlock(slice.subarray(80, 135));

  const layerAOn = (enableI & 0x01) !== 0;
  const layerBOn = (enableI & 0x02) !== 0;
  const primary = !layerAOn && layerBOn ? layB : layA;

  return {
    organ: {
      enabled: sectionEnabled && (layerAOn || layerBOn),
      layerA: layerAOn,
      layerB: layerBOn,
      levelA: clamp01(lvlA),
      levelB: clamp01(lvlB),
      model: primary.model,
      drawbars: primary.drawbars,
      percussion: primary.percOn ? (primary.percThird ? '3rd' : '2nd') : 'off',
      percSoft: primary.percSoft,
      percFast: primary.percFast,
      vibrato: decodeVibratoType(vibratoType, primary.vibratoOn),
      rotaryOn,
      rotarySpeed,
      rotaryDrive,
    },
    fx,
    octaveShiftA: layA.octave,
    octaveShiftB: layB.octave,
  };
}

// ---------------------------------------------------------------------------
// Piano Block Decoder (0x0C, 147 bytes)
// ---------------------------------------------------------------------------

export interface DecodedPianoLayerInfo {
  enabled: boolean;
  level: number;
  octave: number;
  category: PianoCategory;
  modelId: number;
  variation: number;
  nameHash: number;
  timbre: PianoTimbre;
  touch: PianoTouch;
  stringRes: boolean;
  softRelease: boolean;
  pedalNoise: boolean;
  unison: number;
  dynComp: number;
}

export interface DecodedPianoBlock {
  piano: PianoState;
  layerAInfo: DecodedPianoLayerInfo;
  layerBInfo: DecodedPianoLayerInfo;
  fxA: DecodedFxBlock;
  fxB: DecodedFxBlock;
  resolvedModels: { A?: string; B?: string };
  unresolvedHashes: Array<{ layer: 'A' | 'B'; hash: number }>;
}

function mapPianoCategory(idx: number): PianoCategory {
  switch (idx) {
    case 0:
      return 'Grand';
    case 1:
      return 'Upright';
    case 2:
      return 'Electric';
    case 3:
      return 'Clav';
    case 4:
      return 'Digital';
    default:
      return 'Misc';
  }
}

function mapPianoTimbre(raw: number): PianoTimbre {
  switch (raw) {
    case 1:
      return 'soft';
    case 2:
      return 'mid';
    case 3:
    case 6:
    case 7:
      return 'bright';
    case 4:
      return 'dyno1';
    case 5:
      return 'dyno2';
    default:
      return 'none';
  }
}

function mapPianoTouch(raw: number): PianoTouch {
  if (raw === 0) return 'heavy';
  if (raw === 2) return 'light';
  return 'medium';
}

function unpackPianoLayer(
  r: BitReader,
  base: number,
  enabled: boolean,
  level: number
): DecodedPianoLayerInfo {
  r.setBitPos(base + 12);
  const octave = Math.max(-2, Math.min(2, decodeSigned(r.readBits(4), 4)));
  r.setBitPos(base + 18);
  const category = mapPianoCategory(r.readBits(3));
  const modelId = r.readBits(5);
  const variation = r.readBits(2);
  r.setBitPos(base + 28);
  const nameHash = r.readBits(32) >>> 0;
  const acousticLevel = r.readBits(2);
  const stringRes = (acousticLevel & 0x01) !== 0;
  const softRelease = (acousticLevel & 0x02) !== 0;
  const pedalNoise = r.readBool();
  const touch = mapPianoTouch(r.readBits(2));
  const unison = r.readBits(2);
  const dynComp = r.readBits(2);
  r.readBool(); // reserved
  const timbre = mapPianoTimbre(r.readBits(3));

  return {
    enabled,
    level,
    octave,
    category,
    modelId,
    variation,
    nameHash,
    timbre,
    touch,
    stringRes,
    softRelease,
    pedalNoise,
    unison,
    dynComp,
  };
}

export function decodePianoPreset(
  slice: Uint8Array,
  sectionEnabled = true,
  resolveSampleHash?: (hash: number, section: 'piano' | 'synth') => string | undefined
): DecodedPianoBlock {
  if (slice.length < 147) {
    throw new Error(`Piano block too short: ${slice.length} < 147`);
  }
  const r = new BitReader(slice.subarray(0, 147));
  r.setBitPos(9);
  const enableI = r.readBits(2);
  const lvlA = clamp01(readMorphBase(r, 14, 7) / 127);
  const lvlB = clamp01(readMorphBase(r, 45, 7) / 127);

  const infoA = unpackPianoLayer(r, 104, (enableI & 0x01) !== 0, lvlA);
  const infoB = unpackPianoLayer(r, 200, (enableI & 0x02) !== 0, lvlB);

  const fxA = decodeFxBlock(slice.subarray(37, 92));
  const fxB = decodeFxBlock(slice.subarray(92, 147));

  const resolvedModels: { A?: string; B?: string } = {};
  const unresolvedHashes: Array<{ layer: 'A' | 'B'; hash: number }> = [];

  const resolveLayerModelName = (layer: 'A' | 'B', info: DecodedPianoLayerInfo): string => {
    if (info.nameHash !== 0 && resolveSampleHash) {
      const match = resolveSampleHash(info.nameHash, 'piano');
      if (match) {
        resolvedModels[layer] = match;
        return match;
      }
    }
    if (info.enabled && info.nameHash !== 0) {
      unresolvedHashes.push({ layer, hash: info.nameHash });
    }
    return '';
  };

  const modelA = resolveLayerModelName('A', infoA);
  const modelB = resolveLayerModelName('B', infoB);

  const layerAParams: PianoLayerParams = {
    category: infoA.category,
    modelName: modelA,
    timbre: infoA.timbre,
  };
  const layerBParams: PianoLayerParams = {
    category: infoB.category,
    modelName: modelB,
    timbre: infoB.timbre,
  };

  const activeLayer = !infoA.enabled && infoB.enabled ? 'B' : 'A';
  const primary = activeLayer === 'B' ? infoB : infoA;
  const primaryParams = activeLayer === 'B' ? layerBParams : layerAParams;

  return {
    piano: {
      enabled: sectionEnabled && (infoA.enabled || infoB.enabled),
      layerA: infoA.enabled,
      layerB: infoB.enabled,
      levelA: lvlA,
      levelB: lvlB,
      category: primaryParams.category,
      modelName: primaryParams.modelName,
      timbre: primaryParams.timbre,
      softRelease: primary.softRelease,
      stringRes: primary.stringRes,
      kbTouch: primary.touch,
      unison: primary.unison,
      dynComp: primary.dynComp,
      pedNoise: primary.pedalNoise,
      activeLayer,
      layers: {
        A: layerAParams,
        B: layerBParams,
      },
    },
    layerAInfo: infoA,
    layerBInfo: infoB,
    fxA,
    fxB,
    resolvedModels,
    unresolvedHashes,
  };
}

// ---------------------------------------------------------------------------
// Synth Block Decoder (0x1E, 493 bytes)
// ---------------------------------------------------------------------------

export interface DecodedSynthLayerInfo {
  sampleId: number;
  octave: number;
  isOscMode: boolean;
  oscType: number;
  oscCategory: number;
  oscWave: number;
  resolvedSampleName?: string;
}

export interface DecodedSynthBlock {
  synth: SynthState;
  fxA: DecodedFxBlock;
  fxB: DecodedFxBlock;
  fxC: DecodedFxBlock;
  layersInfo: {
    A: DecodedSynthLayerInfo;
    B: DecodedSynthLayerInfo;
    C: DecodedSynthLayerInfo;
  };
  resolvedSamples: Partial<Record<'A' | 'B' | 'C', string>>;
  unresolvedHashes: Array<{ layer: 'A' | 'B' | 'C'; hash: number }>;
}

function mapSynthWave(
  isOscMode: boolean,
  oscType: number,
  oscCategory: number,
  oscWave: number
): SynthWave {
  if (!isOscMode) return 'saw';
  if (oscType === 1 || oscType === 2) return 'fm_bell';
  if (oscType === 3) {
    // WAVETABLE: category 0 bells/tines -> fm_bell, category 1/2 -> warm_pad/saw
    if (oscCategory === 0) return 'fm_bell';
    return 'warm_pad';
  }
  // Analog
  if ((oscCategory === 0 && oscWave === 0) || oscCategory === 4) return 'triangle';
  if ((oscCategory === 0 && oscWave === 1) || (oscCategory === 3 && oscWave === 0)) return 'triangle';
  if ((oscCategory === 0 && oscWave >= 3 && oscWave <= 5) || (oscCategory === 3 && oscWave === 2)) {
    return 'square';
  }
  if (oscCategory === 5 || oscCategory === 6) return 'supersaw';
  return 'saw';
}

function mapSynthFilterType(raw: number): SynthFilterType {
  switch (raw) {
    case 1:
    case 2:
      return 'lp24';
    case 4:
      return 'bp';
    case 5:
    case 6:
    case 7:
      return 'hp';
    default:
      return 'lp12';
  }
}

function mapSynthLfoShape(raw: number): SynthLfoWave {
  switch (raw) {
    case 1:
    case 2:
      return 'sawtooth';
    case 3:
      return 'square';
    case 4:
      return 'square';
    default:
      return 'triangle';
  }
}

function mapSynthLfoDest(raw: number): SynthLfoDest {
  switch (raw) {
    case 1:
      return 'osc_ctrl';
    case 2:
      return 'pitch';
    default:
      return 'filter';
  }
}

function mapSynthVibratoMode(raw: number): SynthVibratoMode {
  switch (raw) {
    case 1:
      return 'on';
    case 2:
      return 'dly';
    case 3:
      return 'whl';
    case 4:
      return 'at';
    case 5:
      return 'ped';
    default:
      return 'off';
  }
}

function mapSynthArpMode(dir: number): ArpMode {
  switch (dir & 3) {
    case 1:
      return 'down';
    case 2:
      return 'updown';
    case 3:
      return 'random';
    default:
      return 'up';
  }
}

function mapArpOctaves(rangeRaw: number): 1 | 2 | 3 | 4 {
  const oct = Math.round((Math.min(127, rangeRaw) / 127) * 3) + 1;
  return Math.max(1, Math.min(4, oct)) as 1 | 2 | 3 | 4;
}

function msToNormalizedKnob(ms: number, maxMs = 45000): number {
  if (ms <= 1) return 0;
  return clamp01(Math.log10(ms) / Math.log10(maxMs));
}

function unpackSynthLayerPair(
  r: BitReader,
  layerBase: number,
  soundBase: number,
  layerId: 'A' | 'B' | 'C',
  enabled: boolean,
  resolveSampleHash?: (hash: number, section: 'piano' | 'synth') => string | undefined
): {
  params: SynthLayerParams;
  info: DecodedSynthLayerInfo;
  unresolvedHash?: number;
} {
  r.setBitPos(layerBase + 8);
  const isOscMode = r.readBool();
  r.setBitPos(layerBase + 26);
  const sampleId = r.readBits(32) >>> 0;
  r.setBitPos(layerBase + 62);
  const octave = Math.max(-2, Math.min(2, decodeSigned(r.readBits(4), 4)));
  r.setBitPos(layerBase + 72);
  const vibratoRaw = r.readBits(3);
  r.setBitPos(layerBase + 77);
  const legato = r.readBool();
  const mono = r.readBool();
  r.setBitPos(layerBase + 81);
  const glideRaw = r.readBits(7);
  r.setBitPos(layerBase + 135);
  const arpEnabled = r.readBool();
  const _arpModeRaw = r.readBits(2);
  r.setBitPos(layerBase + 140);
  const arpRangeRaw = r.readBits(7);
  r.setBitPos(layerBase + 171);
  const arpDirection = r.readBits(2);
  r.readBool(); // zigzag
  const arpMstClk = r.readBool();
  const arpRateRaw = readMorphBase(r, layerBase + 175, 7);
  r.setBitPos(layerBase + 306);
  const unisonRaw = r.readBits(2);

  // 0x2F Sound block
  r.setBitPos(soundBase + 10);
  const oscType = r.readBits(2);
  r.setBitPos(soundBase + 15);
  const oscCategory = r.readBits(3);
  r.setBitPos(soundBase + 19);
  const oscWave = r.readBits(6);
  const oscCtrlRaw = readMorphBase(r, soundBase + 25, 7);

  r.setBitPos(soundBase + 123);
  const oscEnvToPitch = r.readBool();

  r.setBitPos(soundBase + 127);
  const lfoTarget = r.readBits(2);
  const lfoShape = r.readBits(3);
  const _lfoMstClk = r.readBool();
  const lfoRateRaw = readMorphBase(r, soundBase + 133, 7);
  const lfoAmtRaw = readMorphBase(r, soundBase + 164, 7);

  r.setBitPos(soundBase + 195);
  const atkRaw = Math.min(127, r.readBits(7));
  const dcyRaw = Math.min(127, r.readBits(7));
  const relRaw = Math.min(127, r.readBits(7));

  r.setBitPos(soundBase + 218);
  const filterTypeRaw = r.readBits(3);
  const fltFreqRaw = readMorphBase(r, soundBase + 221, 7);
  const fltResRaw = readMorphBase(r, soundBase + 252, 7);
  const fltEnvRaw = readMorphBase(r, soundBase + 287, 7);

  r.setBitPos(soundBase + 340);
  const filterOn = r.readBool();

  const samplesMode = !isOscMode;
  let presetName = '';
  let unresolvedHash: number | undefined;
  if (samplesMode && sampleId !== 0) {
    const matched = resolveSampleHash?.(sampleId, 'synth');
    if (matched) {
      presetName = matched;
    } else if (enabled) {
      unresolvedHash = sampleId;
    }
  }

  const arpRateNorm = clamp01(arpRateRaw / 127);
  const arpRate: ArpRate = arpValueToRate(arpRateNorm);
  const voiceMode: SynthVoiceMode = legato ? 'legato' : mono ? 'mono' : 'poly';

  const attackMs = ENV_ATTACK_MS_TABLE[atkRaw];
  const decayMs = ENV_DECAY_MS_TABLE[dcyRaw];
  const releaseMs = ENV_RELEASE_MS_TABLE[relRaw];

  const params: SynthLayerParams = {
    wave: mapSynthWave(isOscMode, oscType, oscCategory, oscWave),
    presetName,
    detune: (oscCtrlRaw / 127) * 10,
    cutoff: clamp01(fltFreqRaw / 127),
    resonance: clamp01(fltResRaw / 127),
    filterEnv: clamp01(fltEnvRaw / 127),
    attack: msToNormalizedKnob(attackMs),
    decay: msToNormalizedKnob(decayMs),
    release: msToNormalizedKnob(releaseMs),
    unison: clamp01(unisonRaw / 3),
    glide: clamp01(glideRaw / 127),
    arpEnabled,
    arpMode: mapSynthArpMode(arpDirection),
    arpRate,
    arpRateValue: arpRateNorm,
    arpMstClk,
    arpOctaves: mapArpOctaves(arpRangeRaw),
    samplesMode,
    kbHold: false,
    voiceMode,
    vibratoMode: mapSynthVibratoMode(vibratoRaw),
    lfoWave: mapSynthLfoShape(lfoShape),
    lfoRate: clamp01(lfoRateRaw / 127),
    lfoAmount: clamp01(lfoAmtRaw / 127),
    lfoDest: mapSynthLfoDest(lfoTarget),
    oscEnvToPitch,
    filterEnabled: filterOn,
    filterType: mapSynthFilterType(filterTypeRaw),
    filterEnvEnabled: fltEnvRaw > 0,
  };

  return {
    params,
    info: {
      sampleId,
      octave,
      isOscMode,
      oscType,
      oscCategory,
      oscWave,
      resolvedSampleName: presetName || undefined,
    },
    unresolvedHash,
  };
}

export function decodeSynthPreset(
  slice: Uint8Array,
  sectionEnabled = true,
  resolveSampleHash?: (hash: number, section: 'piano' | 'synth') => string | undefined
): DecodedSynthBlock {
  if (slice.length < 493) {
    throw new Error(`Synth block too short: ${slice.length} < 493`);
  }
  const r = new BitReader(slice.subarray(0, 493));
  r.setBitPos(10);
  const enableI = r.readBits(3);
  const lvlA = clamp01(readMorphBase(r, 18, 7) / 127);
  const lvlB = clamp01(readMorphBase(r, 49, 7) / 127);
  const lvlC = clamp01(readMorphBase(r, 80, 7) / 127);

  const layA = unpackSynthLayerPair(r, 248, 1472, 'A', (enableI & 0x01) !== 0, resolveSampleHash);
  const layB = unpackSynthLayerPair(r, 656, 1856, 'B', (enableI & 0x02) !== 0, resolveSampleHash);
  const layC = unpackSynthLayerPair(r, 1064, 2240, 'C', (enableI & 0x04) !== 0, resolveSampleHash);

  const fxA = decodeFxBlock(slice.subarray(328, 383));
  const fxB = decodeFxBlock(slice.subarray(383, 438));
  const fxC = decodeFxBlock(slice.subarray(438, 493));

  const layerAOn = (enableI & 0x01) !== 0;
  const layerBOn = (enableI & 0x02) !== 0;
  const layerCOn = (enableI & 0x04) !== 0;

  const activeLayer: 'A' | 'B' | 'C' = layerAOn ? 'A' : layerBOn ? 'B' : layerCOn ? 'C' : 'A';
  const primaryParams =
    activeLayer === 'B' ? layB.params : activeLayer === 'C' ? layC.params : layA.params;

  const resolvedSamples: Partial<Record<'A' | 'B' | 'C', string>> = {};
  if (layA.info.resolvedSampleName) resolvedSamples.A = layA.info.resolvedSampleName;
  if (layB.info.resolvedSampleName) resolvedSamples.B = layB.info.resolvedSampleName;
  if (layC.info.resolvedSampleName) resolvedSamples.C = layC.info.resolvedSampleName;

  const unresolvedHashes: Array<{ layer: 'A' | 'B' | 'C'; hash: number }> = [];
  if (layA.unresolvedHash) unresolvedHashes.push({ layer: 'A', hash: layA.unresolvedHash });
  if (layB.unresolvedHash) unresolvedHashes.push({ layer: 'B', hash: layB.unresolvedHash });
  if (layC.unresolvedHash) unresolvedHashes.push({ layer: 'C', hash: layC.unresolvedHash });

  return {
    synth: {
      enabled: sectionEnabled && (layerAOn || layerBOn || layerCOn),
      layerA: layerAOn,
      layerB: layerBOn,
      layerC: layerCOn,
      levelA: lvlA,
      levelB: lvlB,
      levelC: lvlC,
      activeLayer,
      layers: {
        A: layA.params,
        B: layB.params,
        C: layC.params,
      },
      ...primaryParams,
    },
    fxA,
    fxB,
    fxC,
    layersInfo: {
      A: layA.info,
      B: layB.info,
      C: layC.info,
    },
    resolvedSamples,
    unresolvedHashes,
  };
}

// ---------------------------------------------------------------------------
// Global Block Decoder (0x2C, 45 bytes) & Full Program (.ns4p/.ns4l)
// ---------------------------------------------------------------------------

export interface DecodedGlobalBlock {
  tempoBpm: number;
  splitEnabled: boolean;
  splitZoneEnabled: [boolean, boolean, boolean];
  splitPoints: [number, number, number];
  sectionEnableI: number;
  sectionEnableII: number;
}

export function decodeGlobalProgram(slice: Uint8Array): DecodedGlobalBlock {
  if (slice.length < 45) {
    throw new Error(`Global block too short: ${slice.length} < 45`);
  }
  const r = new BitReader(slice.subarray(0, 45));
  r.setBitPos(8);
  const splitEnabled = r.readBool();
  const splitZoneEnabled: [boolean, boolean, boolean] = [
    r.readBool(),
    r.readBool(),
    r.readBool(),
  ];
  const spIdx = (idx: number) => SPLIT_NOTE_TABLE[Math.min(SPLIT_NOTE_TABLE.length - 1, idx)];
  const splitPoints: [number, number, number] = [
    spIdx(r.readBits(4)),
    spIdx(r.readBits(4)),
    spIdx(r.readBits(4)),
  ];
  r.setBitPos(35);
  const tempoBpm = Math.max(40, Math.min(240, 30 + r.readBits(8)));
  r.setBitPos(284);
  const sectionEnableI = r.readBits(3);
  const sectionEnableII = r.readBits(3);

  return {
    tempoBpm,
    splitEnabled,
    splitZoneEnabled,
    splitPoints,
    sectionEnableI,
    sectionEnableII,
  };
}

export interface DecodedCbinPresetResult {
  kind: 'program' | 'organ' | 'piano' | 'synth';
  tag: CbinTag;
  name: string;
  slot?: string;
  bpm?: number;
  splitCount?: number;
  splitNote?: number;
  organ?: OrganState;
  piano?: PianoState;
  synth?: SynthState;
  effects?: EffectsState;
  fxFocus?: 'organ' | 'piano' | 'synth';
  resolvedSamplesCount: number;
  unresolvedHashesCount: number;
}

function choosePrimaryFx(candidates: Array<{ section: 'organ' | 'piano' | 'synth'; enabled: boolean; fx: DecodedFxBlock }>): {
  fxFocus: 'organ' | 'piano' | 'synth';
  effects: EffectsState;
} {
  const activeWithFx = candidates.find((c) => c.enabled && c.fx.hasAnyEnabled);
  const anyWithFx = candidates.find((c) => c.fx.hasAnyEnabled);
  const activeSec = candidates.find((c) => c.enabled);
  const chosen = activeWithFx ?? anyWithFx ?? activeSec ?? candidates[0];
  return {
    fxFocus: chosen.section,
    effects: {
      enabled: chosen.fx.hasAnyEnabled,
      ...chosen.fx.effects,
    },
  };
}

export function decodeCbinPresetFile(
  bytes: Uint8Array,
  fallbackName: string,
  resolveSampleHash?: (hash: number, section: 'piano' | 'synth') => string | undefined
): DecodedCbinPresetResult | null {
  const hdr = parseCbinHeader(bytes);
  if (!hdr) return null;

  if ((hdr.tag === 'ns4p' || hdr.tag === 'ns4l') && hdr.payload.length >= 820) {
    const global = decodeGlobalProgram(hdr.payload.subarray(0, 45));
    const orgOn = (global.sectionEnableI & 0b100) !== 0;
    const pnoOn = (global.sectionEnableI & 0b010) !== 0;
    const synOn = (global.sectionEnableI & 0b001) !== 0;

    const orgDecoded = decodeOrganPreset(hdr.payload.subarray(45, 180), orgOn);
    const pnoDecoded = decodePianoPreset(hdr.payload.subarray(180, 327), pnoOn, resolveSampleHash);
    const synDecoded = decodeSynthPreset(hdr.payload.subarray(327, 820), synOn, resolveSampleHash);

    const activeSplitZones = global.splitEnabled
      ? global.splitZoneEnabled.filter(Boolean).length
      : 0;
    const firstSplitNote =
      global.splitZoneEnabled.findIndex(Boolean) >= 0
        ? global.splitPoints[global.splitZoneEnabled.findIndex(Boolean)]
        : global.splitPoints[1];

    const primaryFx = choosePrimaryFx([
      {
        section: 'synth',
        enabled: synDecoded.synth.enabled,
        fx:
          synDecoded.synth.activeLayer === 'B'
            ? synDecoded.fxB
            : synDecoded.synth.activeLayer === 'C'
            ? synDecoded.fxC
            : synDecoded.fxA,
      },
      {
        section: 'piano',
        enabled: pnoDecoded.piano.enabled,
        fx: pnoDecoded.piano.activeLayer === 'B' ? pnoDecoded.fxB : pnoDecoded.fxA,
      },
      {
        section: 'organ',
        enabled: orgDecoded.organ.enabled,
        fx: orgDecoded.fx,
      },
    ]);

    const resolvedSamplesCount =
      Object.keys(pnoDecoded.resolvedModels).length +
      Object.keys(synDecoded.resolvedSamples).length;
    const unresolvedHashesCount =
      pnoDecoded.unresolvedHashes.length + synDecoded.unresolvedHashes.length;

    return {
      kind: 'program',
      tag: hdr.tag,
      name: fallbackName,
      slot: hdr.bankSlotLabel,
      bpm: global.tempoBpm,
      splitCount: activeSplitZones,
      splitNote: firstSplitNote,
      organ: orgDecoded.organ,
      piano: pnoDecoded.piano,
      synth: synDecoded.synth,
      effects: primaryFx.effects,
      fxFocus: primaryFx.fxFocus,
      resolvedSamplesCount,
      unresolvedHashesCount,
    };
  }

  if (hdr.tag === 'ns4o' && hdr.payload.length >= 135) {
    const orgDecoded = decodeOrganPreset(hdr.payload.subarray(0, 135), true);
    return {
      kind: 'organ',
      tag: hdr.tag,
      name: fallbackName,
      organ: orgDecoded.organ,
      effects: {
        enabled: orgDecoded.fx.hasAnyEnabled,
        ...orgDecoded.fx.effects,
      },
      fxFocus: 'organ',
      resolvedSamplesCount: 0,
      unresolvedHashesCount: 0,
    };
  }

  if (hdr.tag === 'ns4n' && hdr.payload.length >= 147) {
    const pnoDecoded = decodePianoPreset(hdr.payload.subarray(0, 147), true, resolveSampleHash);
    const fx = pnoDecoded.piano.activeLayer === 'B' ? pnoDecoded.fxB : pnoDecoded.fxA;
    return {
      kind: 'piano',
      tag: hdr.tag,
      name: fallbackName,
      piano: pnoDecoded.piano,
      effects: {
        enabled: fx.hasAnyEnabled,
        ...fx.effects,
      },
      fxFocus: 'piano',
      resolvedSamplesCount: Object.keys(pnoDecoded.resolvedModels).length,
      unresolvedHashesCount: pnoDecoded.unresolvedHashes.length,
    };
  }

  if (hdr.tag === 'ns4y' && hdr.payload.length >= 493) {
    const synDecoded = decodeSynthPreset(hdr.payload.subarray(0, 493), true, resolveSampleHash);
    const fx =
      synDecoded.synth.activeLayer === 'B'
        ? synDecoded.fxB
        : synDecoded.synth.activeLayer === 'C'
        ? synDecoded.fxC
        : synDecoded.fxA;
    return {
      kind: 'synth',
      tag: hdr.tag,
      name: fallbackName,
      synth: synDecoded.synth,
      effects: {
        enabled: fx.hasAnyEnabled,
        ...fx.effects,
      },
      fxFocus: 'synth',
      resolvedSamplesCount: Object.keys(synDecoded.resolvedSamples).length,
      unresolvedHashesCount: synDecoded.unresolvedHashes.length,
    };
  }

  return null;
}
