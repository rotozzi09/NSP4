import { extractSf2Info, extractSf2InfoFromFile } from '../audio/sf2Parser';
import type { NativeTimbreScanItem } from '../audio/juceBridge';
import { timbreFileStore } from './timbreFileStore';
import {
  PianoCategory,
  PianoLayerId,
  RestoreArchiveData,
  RestoreEntry,
  TimbreCategory,
  TimbreFormat,
} from '../types/nord';

export interface TimbreCategoryMeta {
  id: TimbreCategory;
  label: string;
  shortLabel: string;
  folder: string;
  targetSection: 'piano' | 'synth' | 'organ';
  pianoLayer?: PianoLayerId;
  defaultPianoCat?: PianoCategory;
  routingHint: string;
}

export const TIMBRE_CATEGORIES: TimbreCategoryMeta[] = [
  {
    id: 'pianos-acusticos',
    label: 'Pianos Acústicos',
    shortLabel: 'P. Acúst.',
    folder: 'Piano/Pianos Acusticos',
    targetSection: 'piano',
    pianoLayer: 'A',
    defaultPianoCat: 'Grand',
    routingHint: 'P A',
  },
  {
    id: 'eps',
    label: "EP's",
    shortLabel: "EP's",
    folder: 'Piano/EPs',
    targetSection: 'piano',
    pianoLayer: 'B',
    defaultPianoCat: 'Electric',
    routingHint: 'P B',
  },
  {
    id: 'rhodes',
    label: 'Rhodes',
    shortLabel: 'Rhodes',
    folder: 'Piano/Rhodes',
    targetSection: 'piano',
    pianoLayer: 'B',
    defaultPianoCat: 'Electric',
    routingHint: 'P B',
  },
  {
    id: 'strings',
    label: 'Strings',
    shortLabel: 'Strings',
    folder: 'Sample/Strings',
    targetSection: 'synth',
    routingHint: 'S A/B/C',
  },
  {
    id: 'synth-lead',
    label: 'Synth / Lead',
    shortLabel: 'Synth/Lead',
    folder: 'Sample/Synth_Lead',
    targetSection: 'synth',
    routingHint: 'S A/B/C',
  },
  {
    id: 'pads',
    label: 'Pads',
    shortLabel: 'Pads',
    folder: 'Sample/Pads',
    targetSection: 'synth',
    routingHint: 'S A/B/C',
  },
  {
    id: 'guitar',
    label: 'Guitar',
    shortLabel: 'Guitar',
    folder: 'Sample/Guitar',
    targetSection: 'synth',
    routingHint: 'S A/B/C',
  },
  {
    id: 'organ',
    label: 'Organ',
    shortLabel: 'Organ',
    folder: 'Organ/Custom',
    targetSection: 'organ',
    routingHint: 'O R',
  },
];

const CATEGORY_MAP = new Map<TimbreCategory, TimbreCategoryMeta>(
  TIMBRE_CATEGORIES.map((c) => [c.id, c])
);

export function getTimbreCategoryMeta(cat: TimbreCategory): TimbreCategoryMeta {
  return CATEGORY_MAP.get(cat) ?? TIMBRE_CATEGORIES[0];
}

export function isSupportedTimbreFileName(name: string): boolean {
  return /\.(npno|nsmp4|nsmp3|nsmp|sf2|sf3|sfz|ns4p|ns4l|ns4y|ns4n|ns4o)$/i.test(name);
}

export function isNativeSampleBankFormat(format: TimbreFormat): boolean {
  return (
    format === 'sf2' ||
    format === 'sf3' ||
    format === 'sfz' ||
    format === 'npno' ||
    format === 'nsmp4' ||
    format === 'nsmp3' ||
    format === 'nsmp'
  );
}

export function inferPianoCategory(
  nameOrPath: string,
  timbreCategory?: TimbreCategory
): PianoCategory {
  const s = nameOrPath.toLowerCase();
  if (timbreCategory === 'eps' || timbreCategory === 'rhodes') {
    if (/dx7|fm\b|digital|mks/.test(s)) return 'Digital';
    if (/clav/.test(s)) return 'Clav';
    return 'Electric';
  }
  if (timbreCategory === 'pianos-acusticos') {
    if (/upright|bambino|amber|mellow|felt|rain|honky|queen|blueswede|black/.test(s)) {
      return 'Upright';
    }
    return 'Grand';
  }
  if (/clav/.test(s)) return 'Clav';
  if (/upright|bambino|amber|mellow|felt|rain|honky|queen|blueswede|black/.test(s)) return 'Upright';
  if (
    /ep\d|rhodes|wurl|suit|tine|mki|mkii|mkv|sparkle|nefertiti|stockholm|electric/.test(s) &&
    !/electric grand|cp80/.test(s)
  ) {
    return 'Electric';
  }
  if (/dx7|fm\b|digital|mks/.test(s)) return 'Digital';
  if (/cp80|harpsichord|marimba|celesta|misc|vibraphone/.test(s)) return 'Misc';
  return 'Grand';
}

export function inferTimbreCategoryFromEntry(entry: {
  archivePath: string;
  name: string;
  targetSection: RestoreEntry['targetSection'];
  timbreCategory?: TimbreCategory;
}): TimbreCategory | undefined {
  if (entry.timbreCategory) return entry.timbreCategory;
  if (entry.targetSection === 'program' || entry.targetSection === 'other') return undefined;

  const s = `${entry.archivePath} ${entry.name}`.toLowerCase();
  if (entry.targetSection === 'organ' || /\/organ\b|\borgan\b|orgao|órgão|\bb3\b|hammond|vox|farfisa/.test(s)) {
    return 'organ';
  }
  if (entry.targetSection === 'piano') {
    if (/rhodes|suit|tine|mki|mkii|mkv/.test(s)) return 'rhodes';
    if (/\/eps\b|\bep\d|\beps\b|wurl|electric|digital|dx7|mks|clav/.test(s) && !/electric grand|cp80/.test(s)) {
      return 'eps';
    }
    return 'pianos-acusticos';
  }
  if (/\/strings\b|\bstring|\bviol|\bcello|\borchestr/.test(s)) return 'strings';
  if (/\/guitar\b|\bguitar|guitarr|\bstrat|\bnylon|\bacoustic gtr|\bles paul/.test(s)) return 'guitar';
  if (/\/pads?\b|\bpad\b|\batmos|\bambient|\bshimmer/.test(s)) return 'pads';
  return 'synth-lead';
}

export function getPianoTargetLayerForEntry(entry: {
  archivePath: string;
  name: string;
  timbreCategory?: TimbreCategory;
}): PianoLayerId {
  if (entry.timbreCategory === 'pianos-acusticos') return 'A';
  if (entry.timbreCategory === 'eps' || entry.timbreCategory === 'rhodes') return 'B';
  const cat = inferPianoCategory(`${entry.archivePath} ${entry.name}`, entry.timbreCategory);
  if (cat === 'Electric' || cat === 'Digital' || cat === 'Clav') return 'B';
  return 'A';
}

const LFH_SIG = 0x04034b50;
const CDH_SIG = 0x02014b50;
const EOCD_SIG = 0x06054b50;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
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

function detectFormat(path: string): {
  format: TimbreFormat;
  targetSection: RestoreEntry['targetSection'];
} {
  const lower = path.toLowerCase();
  if (lower.endsWith('.ns4p') || lower.endsWith('.ns4l')) {
    return { format: 'ns4p', targetSection: 'program' };
  }
  if (lower.endsWith('.npno')) {
    return { format: 'npno', targetSection: 'piano' };
  }
  if (lower.endsWith('.nsmp4')) {
    return { format: 'nsmp4', targetSection: 'synth' };
  }
  if (lower.endsWith('.nsmp3')) {
    return { format: 'nsmp3', targetSection: 'synth' };
  }
  if (lower.endsWith('.nsmp')) {
    return { format: 'nsmp', targetSection: 'synth' };
  }
  if (lower.endsWith('.sf2')) {
    return { format: 'sf2', targetSection: 'piano' };
  }
  if (lower.endsWith('.sf3')) {
    return { format: 'sf3', targetSection: 'piano' };
  }
  if (lower.endsWith('.sfz')) {
    return { format: 'sfz', targetSection: 'synth' };
  }
  if (lower.endsWith('.ns4o')) {
    return { format: 'preset', targetSection: 'organ' };
  }
  if (lower.endsWith('.ns4n')) {
    return { format: 'preset', targetSection: 'piano' };
  }
  if (lower.endsWith('.ns4y')) {
    return { format: 'preset', targetSection: 'synth' };
  }
  return { format: 'preset', targetSection: 'other' };
}

function parseCbinTag(bytes: Uint8Array): { tag?: string; bank?: string } {
  if (bytes.length < 48) return {};
  const magic = readAscii(bytes, 0, 4);
  if (magic !== 'CBIN') return {};
  const tag = readAscii(bytes, 8, 4).trim();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const bankIdx = view.getUint16(12, true);
  const locIdx = view.getUint16(14, true);
  const bankChar = String.fromCharCode(65 + Math.min(7, bankIdx));
  const row = Math.floor(locIdx / 8) + 1;
  const col = (locIdx % 8) + 1;
  return {
    tag,
    bank: tag === 'ns4p' ? `${bankChar}:${row}${col}` : undefined,
  };
}

function countSfzRegions(text: string): number {
  const matches = text.match(/<region>/gi);
  return matches ? matches.length : 0;
}

function parseSoundFontName(bytes: Uint8Array): string | undefined {
  if (bytes.length < 24) return undefined;
  if (readAscii(bytes, 0, 4) !== 'RIFF' || readAscii(bytes, 8, 4) !== 'sfbk') {
    return undefined;
  }
  const limit = Math.min(bytes.length - 8, 2048);
  for (let i = 12; i < limit; i++) {
    if (readAscii(bytes, i, 4) === 'INAM') {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const size = view.getUint32(i + 4, true);
      if (size > 0 && i + 8 + size <= bytes.length) {
        return readAscii(bytes, i + 8, size).trim() || undefined;
      }
    }
  }
  return undefined;
}

function fileBaseName(path: string): string {
  const parts = path.split('/');
  const file = parts[parts.length - 1] || path;
  return file.replace(/\.[^.]+$/, '');
}

function makeSf2SourceId(fileName: string, bytes: Uint8Array): string {
  const headSlice = bytes.subarray(0, Math.min(4096, bytes.length));
  const hash = crc32(headSlice).toString(16);
  return `sf2-${fileBaseName(fileName).toLowerCase().replace(/[^a-z0-9]/g, '_')}-${bytes.length}-${hash}`;
}

function formatSingleSf2DisplayName(baseName: string, internalName: string): string {
  const normBase = baseName.toLowerCase().trim();
  const normInternal = internalName.toLowerCase().trim();
  if (!normInternal) return baseName;
  if (normInternal.includes(normBase)) return internalName;
  if (normBase.includes(normInternal)) return baseName;
  return `${baseName} · ${internalName}`;
}

function formatMultiSf2DisplayName(baseName: string, presetName: string, bank: number, preset: number): string {
  const cleanPreset = presetName.trim() || `#${preset + 1}`;
  const normBase = baseName.toLowerCase().trim();
  const normPreset = cleanPreset.toLowerCase();
  if (normPreset.includes(normBase)) return cleanPreset;
  const tag = bank > 0 ? `${bank}:${String(preset).padStart(3, '0')} ` : '';
  return `${baseName} · ${tag}${cleanPreset}`;
}

export function ensureUniqueEntryNames(
  newEntries: RestoreEntry[],
  existingEntries: RestoreEntry[] = []
): RestoreEntry[] {
  const used = new Set<string>();
  for (const e of existingEntries) {
    if (e.name) used.add(e.name.toLowerCase());
  }
  return newEntries.map((entry) => {
    const base = entry.name || 'Timbre';
    if (!used.has(base.toLowerCase())) {
      used.add(base.toLowerCase());
      return entry;
    }
    let counter = 2;
    let candidate = `${base} #${counter}`;
    while (used.has(candidate.toLowerCase())) {
      counter++;
      candidate = `${base} #${counter}`;
    }
    used.add(candidate.toLowerCase());
    return { ...entry, name: candidate };
  });
}

function buildSf2RestoreEntries(options: {
  idPrefix: string;
  archivePath: string;
  baseName: string;
  format: TimbreFormat;
  targetSection: RestoreEntry['targetSection'];
  timbreCategory?: TimbreCategory;
  bytes: Uint8Array;
  isAdded?: boolean;
}): RestoreEntry[] {
  const {
    idPrefix,
    archivePath,
    baseName,
    format,
    targetSection,
    timbreCategory,
    bytes,
    isAdded,
  } = options;
  const info = extractSf2Info(bytes);
  const sf2SourceId = makeSf2SourceId(archivePath, bytes);
  const presets = info.presets;

  if (presets.length <= 1) {
    const preset = presets[0];
    const internalName = preset?.name || info.bankName || '';
    const displayName = formatSingleSf2DisplayName(baseName, internalName);
    return [
      {
        id: idPrefix,
        archivePath,
        name: displayName,
        format,
        targetSection,
        timbreCategory,
        sizeBytes: bytes.length,
        isAdded,
        rawBytes: bytes,
        sf2SourceId,
        sf2Bank: preset?.bank ?? 0,
        sf2Preset: preset?.preset ?? 0,
      },
    ];
  }

  return presets.map((p, idx) => ({
    id: `${idPrefix}-p${p.bank}-${p.preset}-${idx}`,
    archivePath,
    name: formatMultiSf2DisplayName(baseName, p.name || '', p.bank, p.preset),
    format,
    targetSection,
    timbreCategory,
    bank: `${String(p.bank).padStart(3, '0')}:${String(p.preset).padStart(3, '0')}`,
    sizeBytes: bytes.length,
    isAdded,
    rawBytes: bytes,
    sf2SourceId,
    sf2Bank: p.bank,
    sf2Preset: p.preset,
    skipExport: idx > 0,
  }));
}

/**
 * Parses a Nord Stage 4 Restore / Bundle (.ns4b / .ns4 / .ns4pbundle) PKZIP archive.
 * Nord archives use compression method 0 (ZIP_STORED), allowing exact zero-dependency reading
 * and lossless re-packing when adding/removing entries.
 */
export function parseRestoreArchive(fileName: string, buffer: ArrayBuffer): RestoreArchiveData {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const decoder = new TextDecoder('utf-8', { fatal: false });

  // Locate End of Central Directory (EOCD)
  let eocdOffset = -1;
  const searchStart = Math.max(0, bytes.length - 65558);
  for (let i = bytes.length - 22; i >= searchStart; i--) {
    if (view.getUint32(i, true) === EOCD_SIG) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset < 0) {
    throw new Error('Arquivo inválido: estrutura PKZIP (.ns4b / .ns4) não encontrada.');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);

  const entries: RestoreEntry[] = [];
  let manifestXml = '';
  let productVersion = '';
  let cursor = cdOffset;

  for (let i = 0; i < totalEntries && cursor + 46 <= bytes.length; i++) {
    if (view.getUint32(cursor, true) !== CDH_SIG) break;
    const compMethod = view.getUint16(cursor + 10, true);
    const compSize = view.getUint32(cursor + 20, true);
    const uncompSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const entryPath = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLen));
    cursor += 46 + nameLen + extraLen + commentLen;

    if (entryPath.endsWith('/')) continue;

    let rawBytes: Uint8Array | undefined;
    if (
      compMethod === 0 &&
      localHeaderOffset + 30 <= bytes.length &&
      view.getUint32(localHeaderOffset, true) === LFH_SIG
    ) {
      const lfhNameLen = view.getUint16(localHeaderOffset + 26, true);
      const lfhExtraLen = view.getUint16(localHeaderOffset + 28, true);
      const dataStart = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;
      if (dataStart + compSize <= bytes.length) {
        rawBytes = bytes.slice(dataStart, dataStart + compSize);
      }
    }

    if (entryPath.toLowerCase() === 'meta.xml' && rawBytes) {
      manifestXml = decoder.decode(rawBytes);
      const verMatch = manifestXml.match(/product_version\s*=\s*["']([^"']+)["']/i);
      if (verMatch) productVersion = verMatch[1];
    }

    const { format, targetSection: detectedSection } = detectFormat(entryPath);
    const entryBaseName = fileBaseName(entryPath);
    const inferredCat = inferTimbreCategoryFromEntry({
      archivePath: entryPath,
      name: entryBaseName,
      targetSection: detectedSection,
    });
    const isNordSample =
      format === 'npno' || format === 'nsmp4' || format === 'nsmp3' || format === 'nsmp';
    const targetSection: RestoreEntry['targetSection'] =
      inferredCat === 'organ' &&
      (format === 'sf2' || format === 'sf3' || format === 'sfz' || format === 'nsmp4' || format === 'nsmp3' || format === 'nsmp')
        ? 'organ'
        : inferredCat &&
          detectedSection !== 'program' &&
          detectedSection !== 'other' &&
          (format === 'sf2' || format === 'sf3' || isNordSample)
        ? getTimbreCategoryMeta(inferredCat).targetSection
        : detectedSection;
    const cbin = rawBytes ? parseCbinTag(rawBytes) : {};
    const zonesCount =
      format === 'sfz' && rawBytes ? countSfzRegions(decoder.decode(rawBytes)) : undefined;

    if ((format === 'sf2' || format === 'sf3') && rawBytes) {
      const sf2Items = buildSf2RestoreEntries({
        idPrefix: `entry-${i}-${entryPath}`,
        archivePath: entryPath,
        baseName: entryBaseName,
        format,
        targetSection,
        timbreCategory: inferredCat,
        bytes: rawBytes,
      });
      entries.push(...sf2Items);
    } else {
      const sf2SourceId =
        isNordSample && rawBytes ? makeSf2SourceId(entryPath, rawBytes) : undefined;
      entries.push({
        id: `entry-${i}-${entryPath}`,
        archivePath: entryPath,
        name: entryBaseName,
        format,
        targetSection,
        timbreCategory: inferredCat,
        bank: cbin.bank,
        sizeBytes: uncompSize || compSize,
        cbinTag: cbin.tag,
        zonesCount,
        rawBytes,
        sf2SourceId,
        sf2Bank: sf2SourceId ? 0 : undefined,
        sf2Preset: sf2SourceId ? 0 : undefined,
      });
    }
  }

  return {
    fileName,
    productVersion: productVersion || 'NS4 Restore',
    manifestXml,
    totalBytes: bytes.length,
    entries: ensureUniqueEntryNames(entries),
  };
}

export function createEmptyRestoreArchive(): RestoreArchiveData {
  const manifestXml =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<backup file_version="1" backup_format_version="1" product_id="46" product_version="166" product_build="2934" product_content_version="0" manager_version="918" manager_build="1444"/>\n';
  const manifestBytes = new TextEncoder().encode(manifestXml);

  return {
    fileName: 'Custom Stage 4 Restore.ns4b',
    productVersion: '166',
    manifestXml,
    totalBytes: manifestBytes.length,
    entries: [
      {
        id: 'meta-xml',
        archivePath: 'meta.xml',
        name: 'meta',
        format: 'preset',
        targetSection: 'other',
        sizeBytes: manifestBytes.length,
        rawBytes: manifestBytes,
      },
    ],
  };
}

export function inspectTimbreEntries(
  fileName: string,
  buffer: ArrayBuffer,
  selectedCategory?: TimbreCategory
): RestoreEntry[] {
  const bytes = new Uint8Array(buffer);
  const { format, targetSection: detectedSection } = detectFormat(fileName);
  const cbin = parseCbinTag(bytes);
  const decoder = new TextDecoder('utf-8', { fatal: false });
  const baseName = fileBaseName(fileName);

  const meta = selectedCategory ? getTimbreCategoryMeta(selectedCategory) : undefined;
  const targetSection: RestoreEntry['targetSection'] =
    format === 'ns4p'
      ? 'program'
      : meta
      ? meta.targetSection
      : detectedSection;

  const timbreCategory: TimbreCategory | undefined =
    targetSection === 'program' || targetSection === 'other'
      ? undefined
      : selectedCategory ??
        inferTimbreCategoryFromEntry({
          archivePath: fileName,
          name: baseName,
          targetSection,
        });

  const folder =
    format === 'ns4p'
      ? 'Program/Bank G'
      : meta
      ? meta.folder
      : format === 'npno' || format === 'sf2' || format === 'sf3'
      ? 'Piano/Pianos Acusticos'
      : 'Sample/Synth_Lead';

  const archivePath = `${folder}/${fileName}`;
  const idBase = `added-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  if (format === 'sf2' || format === 'sf3') {
    return buildSf2RestoreEntries({
      idPrefix: idBase,
      archivePath,
      baseName,
      format,
      targetSection,
      timbreCategory,
      bytes,
      isAdded: true,
    });
  }

  const isNordSample =
    format === 'npno' || format === 'nsmp4' || format === 'nsmp3' || format === 'nsmp';
  let displayName = baseName;
  let zonesCount: number | undefined;
  if (format === 'sfz') {
    zonesCount = countSfzRegions(decoder.decode(bytes));
  } else {
    displayName = parseSoundFontName(bytes) || displayName;
  }
  const sf2SourceId = isNordSample ? makeSf2SourceId(archivePath, bytes) : undefined;

  return [
    {
      id: idBase,
      archivePath,
      name: displayName,
      format,
      targetSection,
      timbreCategory,
      bank: cbin.bank,
      sizeBytes: bytes.length,
      cbinTag: cbin.tag,
      zonesCount,
      isAdded: true,
      rawBytes: bytes,
      sf2SourceId,
      sf2Bank: sf2SourceId ? 0 : undefined,
      sf2Preset: sf2SourceId ? 0 : undefined,
    },
  ];
}

export function inspectSingleTimbreFile(
  fileName: string,
  buffer: ArrayBuffer,
  selectedCategory?: TimbreCategory
): RestoreEntry {
  return inspectTimbreEntries(fileName, buffer, selectedCategory)[0];
}

/**
 * Zero-RAM lazy file inspector for folder/file imports.
 * Registers the OS File handle in timbreFileStore and reads ONLY small header slices
 * so importing hundreds of large .sf2/.npno files never crashes the app.
 */
export async function inspectTimbreFileLazy(
  file: File,
  selectedCategory?: TimbreCategory
): Promise<RestoreEntry[]> {
  const fileName = file.name;
  const { format, targetSection: detectedSection } = detectFormat(fileName);
  const baseName = fileBaseName(fileName);
  const meta = selectedCategory ? getTimbreCategoryMeta(selectedCategory) : undefined;
  const targetSection: RestoreEntry['targetSection'] =
    format === 'ns4p'
      ? 'program'
      : meta
      ? meta.targetSection
      : detectedSection;

  const timbreCategory: TimbreCategory | undefined =
    targetSection === 'program' || targetSection === 'other'
      ? undefined
      : selectedCategory ??
        inferTimbreCategoryFromEntry({
          archivePath: fileName,
          name: baseName,
          targetSection,
        });

  const folder =
    format === 'ns4p'
      ? 'Program/Bank G'
      : meta
      ? meta.folder
      : format === 'npno' || format === 'sf2' || format === 'sf3'
      ? 'Piano/Pianos Acusticos'
      : 'Sample/Synth_Lead';

  const archivePath = `${folder}/${fileName}`;
  const idBase = `added-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  if (format === 'sf2' || format === 'sf3') {
    const sf2SourceId = `sf2-${baseName.toLowerCase().replace(/[^a-z0-9]/g, '_')}-${file.size}-${Math.abs(file.lastModified % 1000000)}`;
    timbreFileStore.registerFile(sf2SourceId, file);

    let info: { bankName?: string; presets: Array<{ bank: number; preset: number; name: string }>; isCompressedSf3: boolean } = {
      presets: [],
      isCompressedSf3: format === 'sf3',
    };
    try {
      info = await extractSf2InfoFromFile(file);
    } catch {
      // Keep single entry fallback even if header scan fails
    }

    const effectiveFormat: TimbreFormat = info.isCompressedSf3 ? 'sf3' : format;
    const presets = info.presets;
    if (presets.length <= 1) {
      const preset = presets[0];
      const internalName = preset?.name || info.bankName || '';
      const displayName = formatSingleSf2DisplayName(baseName, internalName);
      return [
        {
          id: idBase,
          archivePath,
          name: displayName,
          format: effectiveFormat,
          targetSection,
          timbreCategory,
          sizeBytes: file.size,
          isAdded: true,
          fileKey: sf2SourceId,
          sf2SourceId,
          sf2Bank: preset?.bank ?? 0,
          sf2Preset: preset?.preset ?? 0,
        },
      ];
    }

    return presets.map((p, idx) => ({
      id: `${idBase}-p${p.bank}-${p.preset}-${idx}`,
      archivePath,
      name: formatMultiSf2DisplayName(baseName, p.name || '', p.bank, p.preset),
      format: effectiveFormat,
      targetSection,
      timbreCategory,
      bank: `${String(p.bank).padStart(3, '0')}:${String(p.preset).padStart(3, '0')}`,
      sizeBytes: file.size,
      isAdded: true,
      fileKey: sf2SourceId,
      sf2SourceId,
      sf2Bank: p.bank,
      sf2Preset: p.preset,
      skipExport: idx > 0,
    }));
  }

  // Non-SF2 files: read only small header slice (256 bytes) for CBIN tags
  const fileKey = `file-${idBase}`;
  timbreFileStore.registerFile(fileKey, file);
  let cbin: { tag?: string; bank?: string } = {};
  let zonesCount: number | undefined;
  let sf2SourceId: string | undefined;
  const isNordSample =
    format === 'npno' || format === 'nsmp4' || format === 'nsmp3' || format === 'nsmp';
  try {
    if (format === 'sfz' && file.size < 4 * 1024 * 1024) {
      const text = await file.text();
      zonesCount = countSfzRegions(text);
      sf2SourceId = `sfz-${baseName.toLowerCase().replace(/[^a-z0-9]/g, '_')}-${file.size}-${Math.abs(file.lastModified % 1000000)}`;
      timbreFileStore.registerFile(sf2SourceId, file);
    } else {
      const headBuf = await file.slice(0, 256).arrayBuffer();
      cbin = parseCbinTag(new Uint8Array(headBuf));
      if (isNordSample) {
        sf2SourceId = `nord-${baseName.toLowerCase().replace(/[^a-z0-9]/g, '_')}-${file.size}-${Math.abs(file.lastModified % 1000000)}`;
        timbreFileStore.registerFile(sf2SourceId, file);
      }
    }
  } catch {
    // keep defaults
  }

  return [
    {
      id: idBase,
      archivePath,
      name: baseName,
      format,
      targetSection,
      timbreCategory,
      bank: cbin.bank,
      sizeBytes: file.size,
      cbinTag: cbin.tag,
      zonesCount,
      isAdded: true,
      fileKey,
      sf2SourceId,
      sf2Bank: sf2SourceId ? 0 : undefined,
      sf2Preset: sf2SourceId ? 0 : undefined,
    },
  ];
}

export function buildRestoreEntriesFromNativeScan(
  items: NativeTimbreScanItem[],
  selectedCategory?: TimbreCategory
): RestoreEntry[] {
  const result: RestoreEntry[] = [];
  const meta = selectedCategory ? getTimbreCategoryMeta(selectedCategory) : undefined;
  const now = Date.now();

  items.forEach((item, idx) => {
    const fileName = item.fileName || 'timbre';
    const baseName = item.baseName || fileBaseName(fileName);
    const { format: detectedFormat, targetSection: detectedSection } = detectFormat(fileName);
    const effectiveFormat: TimbreFormat =
      item.format === 'sf3' ? 'sf3' : detectedFormat;

    const targetSection: RestoreEntry['targetSection'] =
      effectiveFormat === 'ns4p'
        ? 'program'
        : meta
        ? meta.targetSection
        : detectedSection;

    const timbreCategory: TimbreCategory | undefined =
      targetSection === 'program' || targetSection === 'other'
        ? undefined
        : selectedCategory ??
          inferTimbreCategoryFromEntry({
            archivePath: item.relativePath || fileName,
            name: baseName,
            targetSection,
          });

    const folder =
      effectiveFormat === 'ns4p'
        ? 'Program/Bank G'
        : meta
        ? meta.folder
        : effectiveFormat === 'npno' || effectiveFormat === 'sf2' || effectiveFormat === 'sf3'
        ? 'Piano/Pianos Acusticos'
        : 'Sample/Synth_Lead';

    const archivePath = `${folder}/${item.relativePath || fileName}`;
    const idBase = `native-${now}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
    const sf2SourceId = item.sf2SourceId || idBase;

    if (effectiveFormat === 'sf2' || effectiveFormat === 'sf3') {
      const presets = item.presets ?? [];
      if (presets.length <= 1) {
        const preset = presets[0];
        const internalName = preset?.name || item.bankName || '';
        const displayName = formatSingleSf2DisplayName(baseName, internalName);
        result.push({
          id: idBase,
          archivePath,
          name: displayName,
          format: effectiveFormat,
          targetSection,
          timbreCategory,
          sizeBytes: item.sizeBytes,
          isAdded: true,
          sf2SourceId,
          sf2Bank: preset?.bank ?? 0,
          sf2Preset: preset?.preset ?? 0,
          nativePath: item.nativePath,
          skipExport: true,
        });
      } else {
        presets.forEach((p, pIdx) => {
          result.push({
            id: `${idBase}-p${p.bank}-${p.preset}-${pIdx}`,
            archivePath,
            name: formatMultiSf2DisplayName(baseName, p.name || '', p.bank, p.preset),
            format: effectiveFormat,
            targetSection,
            timbreCategory,
            bank: `${String(p.bank).padStart(3, '0')}:${String(p.preset).padStart(3, '0')}`,
            sizeBytes: item.sizeBytes,
            isAdded: true,
            sf2SourceId,
            sf2Bank: p.bank,
            sf2Preset: p.preset,
            nativePath: item.nativePath,
            skipExport: true,
          });
        });
      }
      return;
    }

    const isSampleBank =
      effectiveFormat === 'npno' ||
      effectiveFormat === 'nsmp4' ||
      effectiveFormat === 'nsmp3' ||
      effectiveFormat === 'nsmp' ||
      effectiveFormat === 'sfz';

    const displayName = item.bankName
      ? formatSingleSf2DisplayName(baseName, item.bankName)
      : baseName;

    result.push({
      id: idBase,
      archivePath,
      name: displayName,
      format: effectiveFormat,
      targetSection,
      timbreCategory,
      bank: item.bank,
      sizeBytes: item.sizeBytes,
      cbinTag: item.cbinTag,
      zonesCount: item.zonesCount,
      isAdded: true,
      sf2SourceId: isSampleBank ? sf2SourceId : undefined,
      sf2Bank: isSampleBank ? 0 : undefined,
      sf2Preset: isSampleBank ? 0 : undefined,
      nativePath: item.nativePath,
      skipExport: true,
    });
  });

  return result;
}

export async function buildRestoreArchiveBlobAsync(archive: RestoreArchiveData): Promise<Blob> {
  const hydratedEntries: RestoreEntry[] = [];
  for (const e of archive.entries) {
    if (e.skipExport) continue;
    if (e.rawBytes) {
      hydratedEntries.push(e);
    } else {
      const bytes = await timbreFileStore.readBytesForEntry(e);
      if (bytes) {
        hydratedEntries.push({ ...e, rawBytes: bytes });
      }
    }
  }
  return buildRestoreArchiveBlob({ ...archive, entries: hydratedEntries });
}

/**
 * Builds a valid ZIP_STORED (.ns4b) archive preserving untouched entries and appending
 * newly imported timbres so the resulting Restore can be reopened or exported.
 */
export function buildRestoreArchiveBlob(archive: RestoreArchiveData): Blob {
  const encoder = new TextEncoder();
  const seenPaths = new Set<string>();
  const validEntries = archive.entries.filter((e) => {
    if (e.skipExport || !e.rawBytes || e.rawBytes.length < 0) return false;
    if (seenPaths.has(e.archivePath)) return false;
    seenPaths.add(e.archivePath);
    return true;
  });

  const hasMeta = validEntries.some((e) => e.archivePath.toLowerCase() === 'meta.xml');
  const entriesToWrite: Array<{ path: string; data: Uint8Array }> = validEntries.map((e) => ({
    path: e.archivePath,
    data: e.rawBytes!,
  }));

  if (!hasMeta) {
    entriesToWrite.unshift({
      path: 'meta.xml',
      data: encoder.encode(
        archive.manifestXml ||
          '<?xml version="1.0" encoding="UTF-8"?>\n<backup file_version="1" backup_format_version="1" product_id="46" product_version="166"/>\n'
      ),
    });
  }

  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;

  for (const item of entriesToWrite) {
    const nameBytes = encoder.encode(item.path);
    const data = item.data;
    const sum = crc32(data);

    const lfh = new Uint8Array(30 + nameBytes.length);
    const lfhView = new DataView(lfh.buffer);
    lfhView.setUint32(0, LFH_SIG, true);
    lfhView.setUint16(4, 20, true); // version needed
    lfhView.setUint16(6, 0x0800, true); // UTF-8
    lfhView.setUint16(8, 0, true); // ZIP_STORED (0)
    lfhView.setUint16(10, 0, true);
    lfhView.setUint16(12, 0x0021, true);
    lfhView.setUint32(14, sum, true);
    lfhView.setUint32(18, data.length, true);
    lfhView.setUint32(22, data.length, true);
    lfhView.setUint16(26, nameBytes.length, true);
    lfhView.setUint16(28, 0, true);
    lfh.set(nameBytes, 30);

    const cdh = new Uint8Array(46 + nameBytes.length);
    const cdhView = new DataView(cdh.buffer);
    cdhView.setUint32(0, CDH_SIG, true);
    cdhView.setUint16(4, 20, true);
    cdhView.setUint16(6, 20, true);
    cdhView.setUint16(8, 0x0800, true);
    cdhView.setUint16(10, 0, true);
    cdhView.setUint16(12, 0, true);
    cdhView.setUint16(14, 0x0021, true);
    cdhView.setUint32(16, sum, true);
    cdhView.setUint32(20, data.length, true);
    cdhView.setUint32(24, data.length, true);
    cdhView.setUint16(28, nameBytes.length, true);
    cdhView.setUint16(30, 0, true);
    cdhView.setUint16(32, 0, true);
    cdhView.setUint16(34, 0, true);
    cdhView.setUint16(36, 0, true);
    cdhView.setUint32(38, 0, true);
    cdhView.setUint32(42, offset, true);
    cdh.set(nameBytes, 46);

    localChunks.push(lfh, data);
    centralChunks.push(cdh);
    offset += lfh.length + data.length;
  }

  const cdSize = centralChunks.reduce((acc, c) => acc + c.length, 0);
  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, EOCD_SIG, true);
  eocdView.setUint16(4, 0, true);
  eocdView.setUint16(6, 0, true);
  eocdView.setUint16(8, entriesToWrite.length, true);
  eocdView.setUint16(10, entriesToWrite.length, true);
  eocdView.setUint32(12, cdSize, true);
  eocdView.setUint32(16, offset, true);
  eocdView.setUint16(20, 0, true);

  const blobParts: BlobPart[] = [
    ...localChunks.map((u) => u.buffer as ArrayBuffer),
    ...centralChunks.map((u) => u.buffer as ArrayBuffer),
    eocd.buffer as ArrayBuffer,
  ];
  return new Blob(blobParts, { type: 'application/octet-stream' });
}
