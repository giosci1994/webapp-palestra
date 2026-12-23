// ============================================
// GymMaster — Progress photo resizing
// ============================================
//
// Done on the phone, before sending: a photo of several MB becomes a JPEG of
// about 250 KB, plus a small one for the gallery. Redrawing it on a canvas also
// leaves out what the camera writes inside the file, like where it was taken.

/** The longest side and the size to stay under (the server refuses more than 400 KB, and 40 KB for the small one) */
const GRANDE = { lato: 1080, massimo: 250 * 1024 };
const PICCOLA = { lato: 320, massimo: 30 * 1024 };
const QUALITA = [0.85, 0.75, 0.65, 0.5, 0.35];

/** The size to draw at: the longest side at most `lato`, never enlarged */
export function dimensioniRidotte(larghezza, altezza, lato) {
  const scala = Math.min(1, lato / Math.max(larghezza, altezza));
  return { larghezza: Math.max(1, Math.round(larghezza * scala)), altezza: Math.max(1, Math.round(altezza * scala)) };
}

/** The bytes of a data URL's content */
export function pesoDataUrl(dataUrl) {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  return (base64.length * 3) / 4 - (base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0);
}

/** The best quality that stays under `massimo` bytes, or null. `esporta(quality)` gives the data URL */
export function comprimi(esporta, massimo) {
  for (const qualita of QUALITA) {
    const dataUrl = esporta(qualita);
    if (dataUrl.startsWith('data:image/jpeg') && pesoDataUrl(dataUrl) <= massimo) return dataUrl;
  }
  return null;
}

function disegna(immagine, { lato, massimo }) {
  const { larghezza, altezza } = dimensioniRidotte(immagine.naturalWidth, immagine.naturalHeight, lato);
  const canvas = document.createElement('canvas');
  canvas.width = larghezza;
  canvas.height = altezza;
  const ctx = canvas.getContext('2d');
  // JPEG has no transparency: without this a transparent PNG gets a black background
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, larghezza, altezza);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(immagine, 0, 0, larghezza, altezza);
  const dataUrl = comprimi(q => canvas.toDataURL('image/jpeg', q), massimo);
  if (!dataUrl) throw new Error('Photo not compressed');
  return dataUrl;
}

/**
 * @param {File} file - a photo from the gallery or the camera
 * @returns {Promise<{ immagine: string, miniatura: string }>} two JPEG data URLs;
 *   rejects when the file is not an image the browser can read
 */
export async function riduciFoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const immagine = await new Promise((risolvi, rifiuta) => {
      const img = new Image();
      img.onload = () => risolvi(img);
      img.onerror = () => rifiuta(new Error('Photo not readable'));
      img.src = url;
    });
    return { immagine: disegna(immagine, GRANDE), miniatura: disegna(immagine, PICCOLA) };
  } finally {
    URL.revokeObjectURL(url);
  }
}
