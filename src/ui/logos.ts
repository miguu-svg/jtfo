/**
 * Logos der Schulen für die Kabinenschilder.
 * Sie liegen getrennt vom Turnierstand im Browser (eigener Schlüssel), damit sie weder das
 * Rückgängig noch die Live-Übertragung belasten. Hochgeladene Bilder werden verkleinert (PNG).
 */
import { useSyncExternalStore } from 'react';

const KEY = 'jtfo-turnierplaner:logos';
const MAX_EDGE = 480;
const MAX_FILE = 12 * 1024 * 1024;

/** Schulname als Schlüssel: klein, ohne Rand- und Mehrfach-Leerzeichen. */
export const logoKey = (school: string): string =>
  String(school ?? '')
    .normalize('NFC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();

type Logos = Record<string, string>;
const listeners = new Set<() => void>();
let cache: Logos | null = null;

function read(): Logos {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Logos = {};
    Object.entries(parsed as Record<string, unknown>).forEach(([k, v]) => {
      if (typeof v === 'string' && /^data:image\/(png|jpe?g);base64,/i.test(v)) out[k] = v;
    });
    return out;
  } catch {
    return {};
  }
}

export function getLogos(): Logos {
  if (!cache) cache = read();
  return cache;
}

function write(next: Logos): boolean {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    return false; // Speicher voll oder gesperrt
  }
  cache = next;
  listeners.forEach((l) => l());
  return true;
}

if (typeof window !== 'undefined') {
  // Änderungen aus einem anderen Fenster übernehmen
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    cache = read();
    listeners.forEach((l) => l());
  });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const EMPTY: Logos = {};

export function useLogos(): Logos {
  return useSyncExternalStore(subscribe, getLogos, () => EMPTY);
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('bad_file'));
    };
    img.src = url;
  });
}

/**
 * Nimmt ein Bild (PNG, JPEG, SVG, WebP …) als Logo dieser Schule: auf höchstens 480 px Kante
 * verkleinert und als PNG gespeichert. Transparenz bleibt erhalten.
 */
export async function setLogoFromFile(school: string, file: File): Promise<'ok' | 'bad_file' | 'no_space'> {
  const key = logoKey(school);
  if (!key || !file || !/^image\//.test(file.type) || file.size > MAX_FILE) return 'bad_file';
  let img: HTMLImageElement;
  try {
    img = await loadImage(file);
  } catch {
    return 'bad_file';
  }
  // SVG ohne feste Größe meldet 0: dann eine quadratische Fläche annehmen
  const w0 = img.naturalWidth || MAX_EDGE;
  const h0 = img.naturalHeight || MAX_EDGE;
  const k = Math.min(1, MAX_EDGE / Math.max(w0, h0));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w0 * k));
  canvas.height = Math.max(1, Math.round(h0 * k));
  const ctx = canvas.getContext('2d');
  if (!ctx) return 'bad_file';
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  let url: string;
  try {
    url = canvas.toDataURL('image/png');
  } catch {
    return 'bad_file';
  }
  if (!/^data:image\/png;base64,/.test(url)) return 'bad_file';
  return write({ ...getLogos(), [key]: url }) ? 'ok' : 'no_space';
}

export function removeLogo(school: string): void {
  const key = logoKey(school);
  const cur = getLogos();
  if (!(key in cur)) return;
  const next = { ...cur };
  delete next[key];
  write(next);
}
