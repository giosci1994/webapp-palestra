// The PDF export of plans: the same rules as the Word one (who can download
// what, at most 10 plans, the order of the sessions), a PDF file in return.
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { avviaServer } from '../supporto/server.js';
import { prisma, svuotaDatabase } from '../supporto/database.js';
import { creaUtente, creaEsercizio, creaScheda, tokenPer } from '../supporto/dati.js';
import { testoDelPdf } from '../supporto/pdf.js';

let server;
let utente;
let panca;
let chestPress;

before(async () => { server = await avviaServer(); });
after(() => server.chiudi());
beforeEach(async () => {
  await svuotaDatabase();
  utente = await creaUtente();
  panca = await creaEsercizio({ nome: 'Bench Press', nomeIt: 'Panca piana' });
  chestPress = await creaEsercizio({ nome: 'Chest Press' });
});

const scarica = (percorso, { chi = utente, lingua = 'it' } = {}) =>
  server.richiesta('GET', percorso, { token: tokenPer(chi), lingua, grezzo: true });
const chiedi = (percorso, { chi = utente, lingua = 'it' } = {}) =>
  server.richiesta('GET', percorso, { token: tokenPer(chi), lingua });

describe('GET /schede/:id/pdf', () => {
  it('downloads the plan as a PDF, with its backup exercises, in the language of the request', async () => {
    const scheda = await creaScheda(utente, [panca], { titolo: 'Spinta più forte' });
    const voce = await prisma.esercizioScheda.findFirst({ where: { schedaId: scheda.id } });
    await prisma.alternativaEsercizioScheda.create({ data: { esercizioSchedaId: voce.id, esercizioId: chestPress.id, ordine: 0 } });

    const italiano = await scarica(`/schede/${scheda.id}/pdf`);
    assert.equal(italiano.stato, 200);
    assert.equal(italiano.intestazioni.get('content-type'), 'application/pdf');
    assert.equal(italiano.intestazioni.get('content-disposition'), 'attachment; filename="Spinta-piu-forte.pdf"');
    assert.equal(italiano.buffer.subarray(0, 5).toString(), '%PDF-');
    const testo = testoDelPdf(italiano.buffer);
    for (const atteso of ['Spinta più forte', 'Panca piana', 'Riserva: Chest Press', 'Note Tecniche', 'Pagina 1 di 1']) {
      assert.ok(testo.includes(atteso), atteso);
    }

    const inglese = testoDelPdf((await scarica(`/schede/${scheda.id}/pdf`, { lingua: 'en' })).buffer);
    for (const atteso of ['Bench Press', 'Backup: Chest Press', 'Technical Notes', 'Page 1 of 1']) {
      assert.ok(inglese.includes(atteso), atteso);
    }
  });

  it('someone else\'s personal plan is a 403, a missing one a 404, a global one can be downloaded', async () => {
    const altro = await creaUtente();
    const personale = await creaScheda(altro, [panca], { visibilita: 'PERSONALE' });
    const globale = await creaScheda(altro, [panca], { visibilita: 'GLOBALE' });

    assert.equal((await chiedi(`/schede/${personale.id}/pdf`)).stato, 403);
    assert.equal((await chiedi('/schede/987654/pdf')).stato, 404);
    assert.equal((await scarica(`/schede/${globale.id}/pdf`)).stato, 200);
  });
});

describe('GET /schede/pdf', () => {
  it('several plans in one PDF, as sessions in the requested order, with the given title', async () => {
    const prima = await creaScheda(utente, [panca], { titolo: 'Spinta' });
    const seconda = await creaScheda(utente, [], { titolo: 'Gambe' });

    const risposta = await scarica(`/schede/pdf?ids=${seconda.id},${prima.id}&titolo=${encodeURIComponent('Settimana A')}`);
    assert.equal(risposta.stato, 200);
    assert.equal(risposta.intestazioni.get('content-disposition'), 'attachment; filename="Settimana-A.pdf"');
    const testo = testoDelPdf(risposta.buffer);
    assert.ok(testo.includes('Settimana A'));
    assert.ok(testo.indexOf('Sessione 1: Gambe') < testo.indexOf('Sessione 2: Spinta'), testo);
    assert.ok(testo.includes('Questa scheda non contiene ancora esercizi.'));

    // Without a title the file is named after the number of sessions, like the Word one
    const senzaTitolo = await scarica(`/schede/pdf?ids=${prima.id},${seconda.id}`, { lingua: 'en' });
    assert.match(senzaTitolo.intestazioni.get('content-disposition'), /\.pdf"$/);
  });

  it('the same checks as the Word export: 400 on bad ids, too many or repeated plans; 403 and 404', async () => {
    const scheda = await creaScheda(utente, [panca]);
    for (const ids of ['', '0', 'abc', '99999999999', '1,2147483648', Array.from({ length: 11 }, (_, i) => i + 1).join(','), `${scheda.id},${scheda.id}`]) {
      assert.equal((await chiedi(`/schede/pdf?ids=${ids}`)).stato, 400, ids);
    }
    const inglese = await chiedi(`/schede/pdf?ids=${scheda.id},${scheda.id}`, { lingua: 'en' });
    assert.equal(inglese.corpo.messaggio, 'The same plan is listed more than once');

    const altro = await creaUtente();
    const personale = await creaScheda(altro, [], { visibilita: 'PERSONALE' });
    assert.equal((await chiedi(`/schede/pdf?ids=${scheda.id},${personale.id}`)).stato, 403);
    assert.equal((await chiedi(`/schede/pdf?ids=${scheda.id},987654`)).stato, 404);
  });
});
