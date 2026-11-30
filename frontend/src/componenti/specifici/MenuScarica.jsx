// ============================================
// GymMaster — Download button with the format choice (PDF or Word)
// One button in the plan's header: the formats open in a small menu under it
// ============================================

import { useState, useEffect, useRef } from 'react';
import { FileText, FileType } from 'lucide-react';
import { useLingua } from '../../hooks/useLingua.js';

// The formats offered, in order: the PDF first, it opens on any phone
const FORMATI_DOCUMENTO = [
  { formato: 'pdf', nome: 'PDF', descrizione: 'dettaglioScheda.descrizionePdf', Icona: FileText },
  { formato: 'docx', nome: 'Word', descrizione: 'dettaglioScheda.descrizioneWord', Icona: FileType }
];

/**
 * @param {{ onScegli: (formato: 'pdf'|'docx') => void, scaricando: string|null, apertoAllInizio?: boolean }} props
 *   scaricando: the format being prepared, null when no download is running
 */
export default function MenuScarica({ onScegli, scaricando, apertoAllInizio = false }) {
  const { t } = useLingua();
  const [aperto, setAperto] = useState(apertoAllInizio);
  const menu = useRef(null);
  const pulsante = useRef(null);

  // Closes with Escape and with a tap outside it
  useEffect(() => {
    if (!aperto) return;
    const fuori = e => {
      if (!menu.current?.contains(e.target) && !pulsante.current?.contains(e.target)) setAperto(false);
    };
    const tasto = e => {
      if (e.key !== 'Escape') return;
      setAperto(false);
      pulsante.current?.focus();
    };
    document.addEventListener('pointerdown', fuori);
    document.addEventListener('keydown', tasto);
    menu.current?.querySelector('button')?.focus();
    return () => {
      document.removeEventListener('pointerdown', fuori);
      document.removeEventListener('keydown', tasto);
    };
  }, [aperto]);

  const scegli = formato => {
    setAperto(false);
    onScegli(formato);
  };

  return (
    <div className="relative">
      <button
        ref={pulsante}
        type="button"
        onClick={() => setAperto(v => !v)}
        disabled={scaricando !== null}
        title={t('dettaglioScheda.scaricaTitolo')}
        aria-haspopup="menu"
        aria-expanded={aperto}
        className="text-xs bg-[var(--accent-dim)] text-[var(--accent)] font-semibold px-2 py-1 rounded-[var(--raggio-sm)] hover:bg-[var(--accent-pieno)] hover:text-white transition-colors disabled:opacity-50"
      >
        {scaricando ? t('dettaglioScheda.preparo') : t('dettaglioScheda.scarica')}
      </button>
      {aperto && (
        <div
          ref={menu}
          role="menu"
          aria-label={t('dettaglioScheda.scaricaTitolo')}
          className="absolute right-0 top-full mt-1 z-20 w-52 p-1 flex flex-col gap-0.5 rounded-[var(--raggio-md)] border border-[var(--bordo)] bg-[var(--bg-secondario)] shadow-lg"
        >
          {FORMATI_DOCUMENTO.map(({ formato, nome, descrizione, Icona }) => (
            <button
              key={formato}
              type="button"
              role="menuitem"
              onClick={() => scegli(formato)}
              className="flex items-center gap-3 px-3 py-2 text-left rounded-[var(--raggio-sm)] hover:bg-[var(--bg-terziario)]"
            >
              <Icona size={18} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
              <span className="flex flex-col">
                <span className="text-sm font-semibold">{nome}</span>
                <span className="text-xs text-[var(--testo-terziario)]">{t(descrizione)}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
