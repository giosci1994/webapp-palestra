// Frontend state and public view model for shared workout-plan links.

export function statoLinkCondiviso({ dati, errore }) {
  if (errore) return 'errore';
  return dati ? 'pronta' : 'caricamento';
}

export function puoCondividereScheda(scheda, utente) {
  return Boolean(scheda && utente && scheda.creatore?.id === utente.id);
}

export function modelloSchedaPubblica(dati) {
  return {
    titolo: dati.titolo,
    descrizione: dati.descrizione,
    livello: dati.livello,
    scadeIl: dati.scadeIl,
    esercizi: dati.esercizi.map(e => ({
      serieTarget: e.serieTarget,
      repTarget: e.repTarget,
      misura: e.misura,
      secondiTarget: e.secondiTarget,
      perLato: e.perLato,
      regolaProgressione: e.regolaProgressione,
      serieMax: e.serieMax,
      ordineEsecuzione: e.ordineEsecuzione,
      note: e.note,
      esercizio: { nome: e.esercizio.nome, nomeIt: e.esercizio.nomeIt }
    }))
  };
}

export function destinazioneDopoAccesso(location) {
  const da = location.state?.da;
  return typeof da === 'string' && da.startsWith('/condivisione/') ? da : null;
}
