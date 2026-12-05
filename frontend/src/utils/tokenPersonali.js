// ============================================
// GymMaster — Personal read-only API token helpers
// ============================================

export const MAX_TOKEN_PERSONALI = 5;
export const NOME_TOKEN_MAX = 60;

/** Full URL of the read-only fitness JSON endpoint for external assistants/scripts. */
export function urlDatiAllenamento(origine = typeof window !== 'undefined' ? window.location.origin : '') {
  const base = String(origine || '').replace(/\/+$/, '');
  return `${base}/api/v1/utenti/dati-allenamento`;
}

/** Ready-to-run curl command showing how to pass the Bearer token. */
export function comandoCurlDatiAllenamento(origine, token = 'gm_ro_...') {
  return `curl -H "Authorization: Bearer ${token}" "${urlDatiAllenamento(origine)}"`;
}

/** Copies text to the clipboard, falling back to execCommand when Clipboard API is unavailable (e.g. non-HTTPS local preview). */
export async function copiaNegliAppunti(testo) {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(testo);
      return true;
    } catch {
      // Fall back to textarea selection below
    }
  }
  if (typeof document === 'undefined') return false;
  const area = document.createElement('textarea');
  area.value = testo;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  try {
    return document.execCommand('copy');
  } finally {
    area.remove();
  }
}
