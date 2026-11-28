export type SaveOutcome = 'saved' | 'declined' | 'unavailable';

interface Downloads {
  save(req: { filename: string; data: Blob }): Promise<{ status: string }>;
}

/**
 * Speichert eine erzeugte Datei.
 * Eigenständig im Browser: gewöhnlicher Download. Eingebettet als Claude-Artifact: Dort blockiert
 * die Ansicht direkte Downloads; die Datei geht über die Downloads-Schnittstelle der Plattform.
 */
export async function saveFile(filename: string, bytes: Uint8Array, mime = 'application/pdf'): Promise<SaveOutcome> {
  const blob = new Blob([bytes as BlobPart], { type: mime });
  const host = (window as unknown as { claude?: { use?: (name: string) => Promise<unknown> } }).claude;
  if (host && typeof host.use === 'function') {
    let dl: Downloads | null = null;
    try {
      dl = (await host.use('downloads')) as Downloads | null;
    } catch {
      dl = null;
    }
    if (!dl) return 'unavailable';
    try {
      await dl.save({ filename, data: blob });
      return 'saved';
    } catch (e) {
      return (e as { code?: string })?.code === 'declined' ? 'declined' : 'unavailable';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 15000);
  return 'saved';
}
