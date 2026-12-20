import { RestoreEntry } from '../types/nord';

function normalizeRelPath(raw: string): string {
  const parts = raw.replace(/\\/g, '/').split('/');
  const resolved: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      resolved.pop();
    } else {
      resolved.push(part);
    }
  }
  return resolved.join('/').toLowerCase();
}

export function isCompanionAudioFileName(name: string): boolean {
  return /\.(wav|flac|ogg|mp3|aif|aiff)$/i.test(name);
}

/**
 * Lightweight off-React registry holding OS File handles (zero RAM cost!)
 * so importing folders with hundreds of .sf2/.sf3/.sfz/.npno files never crashes WebView/React.
 */
class TimbreFileStore {
  private filesById = new Map<string, File>();
  private baseDirById = new Map<string, string>();
  private companionByPath = new Map<string, File>();
  private companionByBaseName = new Map<string, File>();
  private bytesCache = new Map<string, Uint8Array>();
  private readonly maxCachedFiles = 12;

  public registerFile(key: string, file: File): void {
    if (!key) return;
    this.filesById.set(key, file);
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || '';
    if (rel) {
      const norm = normalizeRelPath(rel);
      const slashIdx = norm.lastIndexOf('/');
      this.baseDirById.set(key, slashIdx >= 0 ? norm.slice(0, slashIdx) : '');
    }
  }

  public registerCompanionFile(file: File): void {
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    const norm = normalizeRelPath(rel);
    if (norm) {
      this.companionByPath.set(norm, file);
    }
    const base = file.name.toLowerCase();
    if (!this.companionByBaseName.has(base)) {
      this.companionByBaseName.set(base, file);
    }
  }

  public findCompanionFile(entry: RestoreEntry, sampleRef: string): File | undefined {
    const key = entry.sf2SourceId || entry.fileKey || entry.id;
    const baseDir =
      this.baseDirById.get(key) ??
      (entry.fileKey ? this.baseDirById.get(entry.fileKey) : undefined) ??
      '';
    const cleanRef = sampleRef.replace(/\\/g, '/').trim();
    const combined = normalizeRelPath(baseDir ? `${baseDir}/${cleanRef}` : cleanRef);
    const exact = this.companionByPath.get(combined);
    if (exact) return exact;

    const directNorm = normalizeRelPath(cleanRef);
    const direct = this.companionByPath.get(directNorm);
    if (direct) return direct;

    // Suffix match (handles root folder name prefix mismatch)
    for (const [k, f] of this.companionByPath.entries()) {
      if (k.endsWith(`/${directNorm}`) || k === directNorm) {
        return f;
      }
    }

    const baseName = cleanRef.split('/').pop()?.toLowerCase();
    return baseName ? this.companionByBaseName.get(baseName) : undefined;
  }

  public async readCompanionBytes(
    entry: RestoreEntry,
    sampleRef: string
  ): Promise<{ name: string; bytes: Uint8Array } | null> {
    const file = this.findCompanionFile(entry, sampleRef);
    if (!file) return null;
    const buf = await file.arrayBuffer();
    return { name: file.name, bytes: new Uint8Array(buf) };
  }

  public getFile(key: string): File | undefined {
    return this.filesById.get(key);
  }

  public remove(key: string): void {
    this.filesById.delete(key);
    this.baseDirById.delete(key);
    this.bytesCache.delete(key);
  }

  public clear(): void {
    this.filesById.clear();
    this.baseDirById.clear();
    this.companionByPath.clear();
    this.companionByBaseName.clear();
    this.bytesCache.clear();
  }

  public async readBytesForEntry(entry: RestoreEntry): Promise<Uint8Array | null> {
    if (entry.rawBytes && entry.rawBytes.length > 0) {
      return entry.rawBytes;
    }
    const key = entry.sf2SourceId || entry.fileKey || entry.id;
    const cached = this.bytesCache.get(key);
    if (cached) {
      this.bytesCache.delete(key);
      this.bytesCache.set(key, cached);
      return cached;
    }

    const file =
      this.filesById.get(key) ??
      (entry.fileKey ? this.filesById.get(entry.fileKey) : undefined) ??
      this.filesById.get(entry.id);
    if (!file) return null;

    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);

    if (entry.format === 'sf2' || entry.format === 'sf3') {
      this.bytesCache.set(key, bytes);
      while (this.bytesCache.size > this.maxCachedFiles) {
        const oldestKey = this.bytesCache.keys().next().value;
        if (oldestKey === undefined) break;
        this.bytesCache.delete(oldestKey);
      }
    }

    return bytes;
  }
}

export const timbreFileStore = new TimbreFileStore();
