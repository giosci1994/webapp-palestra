// The progress photos (/foto-progressi): only their owner sees them, never the
// personal trainer, an admin, another user or an API token; the size, format
// and number limits; the ZIP file, the JSON export and the account deletion.
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { avviaServer } from '../supporto/server.js';
import { prisma, svuotaDatabase } from '../supporto/database.js';
import { creaUtente, tokenPer } from '../supporto/dati.js';
import { eliminaAccount } from '../../src/services/eliminazioneAccount.service.js';
import { FOTO_MASSIME, IMMAGINE_MASSIMA, MINIATURA_MASSIMA } from '../../src/services/fotoProgressi.service.js';
import { chiaveGiorno } from '../../src/utils/date.js';

/** The bytes of a fake JPEG of the given size: only its first and last bytes matter */
function jpeg(dimensione = 600, riempi = 1) {
  const byte = Buffer.alloc(dimensione, riempi);
  byte.set([0xff, 0xd8, 0xff], 0);
  byte.set([0xff, 0xd9], dimensione - 2);
  return byte;
}
const dataUrl = (byte, tipo = 'image/jpeg') => `data:${tipo};base64,${byte.toString('base64')}`;
const GRANDE = jpeg(900, 7);
const PICCOLA = jpeg(120, 9);
const foto = (dati = {}) => ({ data: '2026-12-01', immagine: dataUrl(GRANDE), miniatura: dataUrl(PICCOLA), ...dati });

let server;
let utente;
let altro;
let trainer;
let admin;

before(async () => { server = await avviaServer(); });
after(() => server.chiudi());
beforeEach(async () => {
  await svuotaDatabase();
  utente = await creaUtente({ nome: 'Giulia' });
  altro = await creaUtente({ nome: 'Marco' });
  trainer = await creaUtente({ nome: 'Coach Anna', ruolo: 'PERSONAL_TRAINER' });
  admin = await creaUtente({ nome: 'Admin', ruolo: 'SUPERADMIN' });
  await prisma.iscrizionePT.create({ data: { utenteId: utente.id, trainerId: trainer.id, stato: 'ATTIVA' } });
});

const chiedi = (metodo, percorso, corpo, { chi = utente, ...altre } = {}) =>
  server.richiesta(metodo, percorso, { token: tokenPer(chi), corpo, ...altre });
const aggiungi = async (dati, opzioni) => (await chiedi('POST', '/foto-progressi', foto(dati), opzioni)).corpo.dati;

describe('progress photos', () => {
  it('are added, listed newest first with the small image, and read in full size', async () => {
    const res = await chiedi('POST', '/foto-progressi', foto({ nota: '  Inizio  ' }));
    assert.equal(res.stato, 201);
    assert.equal(res.corpo.dati.nota, 'Inizio');
    assert.equal(res.corpo.dati.data, '2026-12-01');
    assert.ok(!('immagine' in res.corpo.dati));
    await aggiungi({ data: '2026-12-15' });
    await aggiungi({ data: '2026-11-01', nota: '' });

    const elenco = await chiedi('GET', '/foto-progressi');
    assert.deepEqual(elenco.corpo.dati.map(f => [f.data, f.nota]), [['2026-12-15', null], ['2026-12-01', 'Inizio'], ['2026-11-01', null]]);
    assert.deepEqual(Object.keys(elenco.corpo.dati[0]).sort(), ['data', 'id', 'miniatura', 'nota']);
    assert.equal(elenco.corpo.dati[0].miniatura, dataUrl(PICCOLA));
    assert.equal(elenco.intestazioni.get('cache-control'), 'no-store');

    const una = await chiedi('GET', `/foto-progressi/${res.corpo.dati.id}`);
    assert.equal(una.corpo.dati.immagine, dataUrl(GRANDE));
    assert.equal(una.intestazioni.get('cache-control'), 'no-store');
  });

  it('nobody else sees, deletes or finds out about them: another user, the trainer, an admin', async () => {
    const { id } = await aggiungi();
    for (const chi of [altro, trainer, admin]) {
      assert.equal((await chiedi('GET', `/foto-progressi/${id}`, undefined, { chi })).stato, 404, chi.nome);
      assert.equal((await chiedi('DELETE', `/foto-progressi/${id}`, undefined, { chi })).stato, 404, chi.nome);
      assert.deepEqual((await chiedi('GET', '/foto-progressi', undefined, { chi })).corpo.dati, [], chi.nome);
      assert.equal((await chiedi('GET', '/foto-progressi/esportazione', undefined, { chi })).stato, 404, chi.nome);
      // A user id in the query changes nothing
      assert.deepEqual((await chiedi('GET', `/foto-progressi?utenteId=${utente.id}`, undefined, { chi })).corpo.dati, [], chi.nome);
    }
    assert.equal((await server.richiesta('GET', '/foto-progressi')).stato, 401);
    assert.equal(await prisma.fotoProgresso.count(), 1);
  });

  it('are not in what the trainer and the admin read of the client', async () => {
    await aggiungi({ nota: 'nota-della-foto' });
    for (const [chi, percorso] of [
      [trainer, `/pt/clienti/${utente.id}`], [trainer, '/pt/clienti'], [trainer, `/misurazioni/cliente/${utente.id}`], [admin, '/utenti']
    ]) {
      const res = await chiedi('GET', percorso, undefined, { chi });
      assert.equal(res.stato, 200, percorso);
      assert.doesNotMatch(res.testo, /foto_?progress|nota-della-foto/i, percorso);
      assert.ok(!res.testo.includes(PICCOLA.toString('base64')), percorso);
    }
  });

  it('an API token cannot reach them, and does not get them from the fitness data', async () => {
    const { id } = await aggiungi({ nota: 'nota-della-foto' });
    for (const permessi of ['SOLA_LETTURA', 'LETTURA_SCRITTURA']) {
      const { corpo } = await chiedi('POST', '/utenti/token-personali', { nome: permessi, permessi });
      const token = corpo.dati.token;
      for (const [metodo, percorso] of [
        ['GET', '/foto-progressi'], ['GET', `/foto-progressi/${id}`], ['GET', '/foto-progressi/esportazione'],
        ['GET', '/misurazioni/../foto-progressi'], ['DELETE', `/foto-progressi/${id}`]
      ]) {
        assert.equal((await server.richiesta(metodo, percorso, { token })).stato, 403, `${permessi} ${metodo} ${percorso}`);
      }
      assert.equal((await server.richiesta('POST', '/foto-progressi', { token, corpo: foto() })).stato, 403);
      const dati = await server.richiesta('GET', '/utenti/dati-allenamento', { token });
      assert.equal(dati.stato, 200);
      assert.doesNotMatch(dati.testo, /fotoProgress|nota-della-foto/i);
    }
    assert.equal(await prisma.fotoProgresso.count(), 1);
  });

  it('refuses what is not a JPEG, whatever it says it is', async () => {
    const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
    for (const immagine of [
      undefined, null, 42, '', 'ciao', 'data:image/jpeg;base64,', 'data:image/jpeg;base64,%%%',
      dataUrl(png), dataUrl(png, 'image/png'), dataUrl(GRANDE, 'image/svg+xml'), dataUrl(Buffer.from('<svg onload=alert(1)>')),
      'https://example.com/foto.jpg', { x: 1 }
    ]) {
      for (const campo of ['immagine', 'miniatura']) {
        const res = await chiedi('POST', '/foto-progressi', foto({ [campo]: immagine }));
        assert.equal(res.stato, 400, `${campo} ${String(immagine).slice(0, 40)}`);
        assert.equal(res.corpo.messaggio, "La foto deve essere un'immagine JPEG");
      }
    }
    assert.equal(await prisma.fotoProgresso.count(), 0);
  });

  it('refuses a photo over 400 KB, and takes one of exactly 400 KB', async () => {
    const oltre = await chiedi('POST', '/foto-progressi', foto({ immagine: dataUrl(jpeg(IMMAGINE_MASSIMA + 3)) }));
    assert.equal(oltre.stato, 400);
    assert.equal(oltre.corpo.messaggio, 'La foto è troppo grande: al massimo 400 KB');
    assert.equal((await chiedi('POST', '/foto-progressi', foto({ miniatura: dataUrl(jpeg(MINIATURA_MASSIMA + 3)) }))).stato, 400);
    // Over the limit of the whole request, which is checked before
    const enorme = await chiedi('POST', '/foto-progressi', foto({ immagine: dataUrl(jpeg(1024 * 1024)) }));
    assert.equal(enorme.stato, 413);
    assert.equal(enorme.corpo.messaggio, 'La richiesta è troppo grande');
    assert.equal((await chiedi('POST', '/foto-progressi', foto({ immagine: dataUrl(jpeg(IMMAGINE_MASSIMA)) }))).stato, 201);
  });

  it('refuses a wrong or future date and a long note', async () => {
    for (const data of [undefined, null, 5, '', '01/12/2026', '2026-02-30', '2026-13-01', '1800-01-01', '2026-12-01T10:00:00Z']) {
      const res = await chiedi('POST', '/foto-progressi', foto({ data }));
      assert.equal(res.corpo.messaggio, 'La data della foto non è valida', String(data));
    }
    const domani = chiaveGiorno(new Date(Date.now() + 36 * 60 * 60 * 1000), 'Europe/Rome');
    const futuro = await chiedi('POST', '/foto-progressi', foto({ data: domani }), { fuso: 'Europe/Rome' });
    assert.equal(futuro.corpo.messaggio, 'La data della foto non può essere nel futuro');
    // Today is the user's, wherever they are
    for (const fuso of ['Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
      assert.equal((await chiedi('POST', '/foto-progressi', foto({ data: chiaveGiorno(new Date(), fuso) }), { fuso })).stato, 201, fuso);
    }
    assert.equal((await chiedi('POST', '/foto-progressi', foto({ nota: 'x'.repeat(201) }))).stato, 400);
    assert.equal((await chiedi('POST', '/foto-progressi', foto({ nota: 3 }))).stato, 400);
    assert.equal((await chiedi('POST', '/foto-progressi', foto({ nota: 'x\ud800' }))).stato, 400);
  });

  it('stops at the limit, even with two uploads together; others keep theirs', async () => {
    await prisma.fotoProgresso.createMany({
      data: Array.from({ length: FOTO_MASSIME - 1 }, () => ({ utenteId: utente.id, data: new Date('2026-01-01'), immagine: GRANDE, miniatura: PICCOLA }))
    });
    const esiti = await Promise.all([1, 2, 3].map(() => chiedi('POST', '/foto-progressi', foto())));
    assert.deepEqual(esiti.map(e => e.stato).sort(), [201, 409, 409]);
    assert.equal(esiti.find(e => e.stato === 409).corpo.codice, 'TROPPE_FOTO');
    assert.equal(await prisma.fotoProgresso.count(), FOTO_MASSIME);
    assert.equal((await chiedi('POST', '/foto-progressi', foto(), { chi: altro })).stato, 201);
  });

  it('is deleted by its owner', async () => {
    const { id } = await aggiungi();
    assert.equal((await chiedi('DELETE', `/foto-progressi/${id}`)).stato, 200);
    assert.equal((await chiedi('GET', `/foto-progressi/${id}`)).stato, 404);
    assert.equal((await chiedi('GET', '/foto-progressi/abc')).stato, 400);
  });

  it('come out in a ZIP file, one JPEG each, named after the day', async () => {
    assert.equal((await chiedi('GET', '/foto-progressi/esportazione')).corpo.messaggio, 'Non hai ancora foto dei progressi');
    await aggiungi({ data: '2026-12-01' });
    await aggiungi({ data: '2026-12-01', immagine: dataUrl(jpeg(700, 3)) });
    await aggiungi({ data: '2026-11-01' });
    await aggiungi({ data: '2026-10-01' }, { chi: altro });
    const res = await chiedi('GET', '/foto-progressi/esportazione', undefined, { grezzo: true });
    assert.equal(res.stato, 200);
    assert.equal(res.intestazioni.get('content-type'), 'application/zip');
    assert.match(res.intestazioni.get('content-disposition'), /filename="gymmaster-foto-\d{4}-\d{2}-\d{2}\.zip"/);
    assert.equal(res.intestazioni.get('cache-control'), 'no-store');
    const zip = await JSZip.loadAsync(res.buffer);
    assert.deepEqual(Object.keys(zip.files), ['2026-11-01.jpg', '2026-12-01.jpg', '2026-12-01-2.jpg']);
    assert.deepEqual(await zip.file('2026-12-01.jpg').async('nodebuffer'), GRANDE);
    assert.deepEqual(await zip.file('2026-12-01-2.jpg').async('nodebuffer'), jpeg(700, 3));
  });

  it('are in the JSON export only as dates and notes', async () => {
    await aggiungi({ nota: 'Inizio' });
    await aggiungi({ nota: 'di Marco' }, { chi: altro });
    const res = await chiedi('GET', '/utenti/esportazione');
    assert.deepEqual(res.corpo.fotoProgressi.map(f => [f.data.slice(0, 10), f.nota]), [['2026-12-01', 'Inizio']]);
    assert.deepEqual(Object.keys(res.corpo.fotoProgressi[0]).sort(), ['creatoIl', 'data', 'nota']);
  });

  it('go away with the account, and only that one\'s', async () => {
    await aggiungi();
    await aggiungi({}, { chi: altro });
    await eliminaAccount(utente.id);
    assert.deepEqual((await prisma.fotoProgresso.findMany()).map(f => f.utenteId), [altro.id]);
  });
});
