import type { PhotoDisk } from '../src/store/photos';
import type { Photo } from '../src/types';

/** Stands in for the phone's storage. When `full`, nothing more can be saved. */
export function memoryDisk(start: Photo[] = []): PhotoDisk & { rows: Map<string, Photo>; full: boolean } {
  const rows = new Map(start.map(p => [p.id, p]));
  const disk = {
    rows, full: false,
    async all() { return [...rows.values()]; },
    async put(p: Photo) {
      if (disk.full) throw new DOMException('full', 'QuotaExceededError');
      rows.set(p.id, p);
    },
    async remove(ids: string[]) { ids.forEach(id => rows.delete(id)); },
    async clear() { rows.clear(); },
  };
  return disk;
}

/** The test browser cannot open a <dialog>. */
export function standInDialog(): void {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
}
