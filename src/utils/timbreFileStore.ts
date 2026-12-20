import { RestoreEntry } from '../types/nord';

/**
 * Lightweight off-React registry holding OS File handles (zero RAM cost!)
 * so importing folders with hundreds of .sf2/.npno files never crashes WebView/React.
 */
class TimbreFileStore {
  private filesById = new Map<string, File>();
  private bytesCache = new Map<string, Uint8Array>();
  private readonly maxCachedFiles = 6;

  public registerFile(key: string, file: File): void {
    if (!key) return;
    this.filesById.set(key, file);
  }

  public getFile(key: string): File | undefined {
    return this.filesById.get(key);
  }

  public remove(key: string): void {
    this.filesById.delete(key);
    this.bytesCache.delete(key);
  }

  public clear(): void {
    this.filesById.clear();
    this.bytesCache.clear();
  }

  public async readBytesForEntry(entry: RestoreEntry): Promise<Uint8Array | null> {
    if (entry.rawBytes && entry.rawBytes.length > 0) {
      return entry.rawBytes;
    }
    const key = entry.sf2SourceId || entry.fileKey || entry.id;
    const cached = this.bytesCache.get(key);
    if (cached) {
      // Refresh LRU position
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

    // Only LRU-cache playable SF2 banks up to maxCachedFiles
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
