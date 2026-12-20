import { OggVorbisDecoder } from '@wasm-audio-decoders/ogg-vorbis';
import {
  collectSf2Chunks,
  ParsedSf2,
  parseSf2WithSamples,
  readFourCC,
  readSf2SampleHeaders,
  sf2Store,
  Sf2SampleHeader,
} from './sf2Parser';

let sharedDecoderPromise: Promise<OggVorbisDecoder> | null = null;

async function getOggDecoder(): Promise<OggVorbisDecoder> {
  if (!sharedDecoderPromise) {
    sharedDecoderPromise = (async () => {
      const dec = new OggVorbisDecoder();
      await dec.ready;
      return dec;
    })();
  }
  return sharedDecoderPromise;
}

export async function decodeOggVorbisBytes(
  oggBytes: Uint8Array
): Promise<{ channelData: Float32Array[]; sampleRate: number } | null> {
  if (oggBytes.length < 28 || readFourCC(oggBytes, 0) !== 'OggS') {
    return null;
  }
  const decoder = await getOggDecoder();
  await decoder.reset();
  const decoded = await decoder.decodeFile(oggBytes);
  if (!decoded || !decoded.channelData || decoded.channelData.length === 0 || decoded.samplesDecoded <= 0) {
    return null;
  }
  return {
    channelData: decoded.channelData,
    sampleRate: decoded.sampleRate || 44100,
  };
}

/**
 * Decodes a SoundFont 3 (.sf3) file whose `smpl` chunk contains Ogg Vorbis streams
 * (sampleType & 0x10) into a standard uncompressed ParsedSf2 registered in sf2Store.
 * Per the FluidSynth / MuseScore SF3 spec:
 *  - For compressed samples, sh.start & sh.end are BYTE offsets relative to smpl.offset
 *  - sh.loopStart & sh.loopEnd are SAMPLE offsets relative to the decoded sample start
 */
export async function decodeSf3ToParsedSf2(
  sourceId: string,
  bytes: Uint8Array
): Promise<ParsedSf2 | null> {
  const existing = sf2Store.getBank(sourceId);
  if (existing && !existing.isCompressedSf3) {
    return existing;
  }

  const chunks = collectSf2Chunks(bytes);
  if (!chunks || !chunks.smpl || !chunks.pdta.shdr) return null;

  const smpl = chunks.smpl;
  const origHeaders = readSf2SampleHeaders(bytes, chunks.pdta.shdr);
  if (origHeaders.length === 0) return null;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const segments: Float32Array[] = [];
  const rewrittenHeaders: Sf2SampleHeader[] = [];
  let cursor = 0;
  let decodedOggCount = 0;
  let failedOggCount = 0;

  for (let i = 0; i < origHeaders.length; i++) {
    const sh = origHeaders[i];
    const isOgg = (sh.sampleType & 0x0010) !== 0;

    if (isOgg) {
      const byteStart = Math.max(0, Math.min(smpl.size, sh.start));
      const byteEnd = Math.max(byteStart, Math.min(smpl.size, sh.end));
      const slice = bytes.subarray(smpl.offset + byteStart, smpl.offset + byteEnd);

      try {
        const dec = await decodeOggVorbisBytes(slice);
        if (dec && dec.channelData[0].length > 0) {
          const mono = dec.channelData[0];
          const newStart = cursor;
          const newEnd = cursor + mono.length;
          segments.push(mono);
          cursor = newEnd;
          decodedOggCount++;

          const relLs = sh.loopStart;
          const relLe = sh.loopEnd;
          rewrittenHeaders.push({
            ...sh,
            start: newStart,
            end: newEnd,
            loopStart: relLe > relLs && relLs >= 0 && relLe <= mono.length ? newStart + relLs : newStart,
            loopEnd: relLe > relLs && relLs >= 0 && relLe <= mono.length ? newStart + relLe : newEnd,
            sampleRate: dec.sampleRate || sh.sampleRate || 44100,
            sampleType: sh.sampleType & ~0x0010,
          });
          continue;
        }
      } catch {
        failedOggCount++;
      }

      // Preserve index alignment even if a single Ogg sample is corrupt
      rewrittenHeaders.push({
        ...sh,
        start: cursor,
        end: cursor,
        loopStart: cursor,
        loopEnd: cursor,
        sampleType: sh.sampleType & ~0x0010,
      });
    } else {
      // Uncompressed 16-bit PCM sample inside mixed SF2/SF3 container
      const sStart = Math.max(0, sh.start);
      const sEnd = Math.max(sStart, sh.end);
      const byteStart = sStart * 2;
      const byteEnd = Math.min(smpl.size, sEnd * 2);
      const count = Math.max(0, Math.floor((byteEnd - byteStart) / 2));

      if (count > 0) {
        const arr = new Float32Array(count);
        for (let k = 0; k < count; k++) {
          arr[k] = view.getInt16(smpl.offset + byteStart + k * 2, true) / 32768.0;
        }
        const newStart = cursor;
        const newEnd = cursor + count;
        segments.push(arr);
        cursor = newEnd;

        const relLs = sh.loopStart >= sStart ? sh.loopStart - sStart : 0;
        const relLe = sh.loopEnd >= sStart ? sh.loopEnd - sStart : 0;
        rewrittenHeaders.push({
          ...sh,
          start: newStart,
          end: newEnd,
          loopStart: relLe > relLs && relLe <= count ? newStart + relLs : newStart,
          loopEnd: relLe > relLs && relLe <= count ? newStart + relLe : newEnd,
        });
      } else {
        rewrittenHeaders.push({
          ...sh,
          start: cursor,
          end: cursor,
          loopStart: cursor,
          loopEnd: cursor,
        });
      }
    }
  }

  if (cursor === 0 || (decodedOggCount === 0 && failedOggCount > 0)) {
    return null;
  }

  const samples = new Float32Array(cursor);
  let pos = 0;
  for (const seg of segments) {
    samples.set(seg, pos);
    pos += seg.length;
  }

  const parsed = parseSf2WithSamples(sourceId, bytes, chunks, samples, rewrittenHeaders, false);
  if (parsed) {
    sf2Store.setBank(sourceId, parsed);
  }
  return parsed;
}
