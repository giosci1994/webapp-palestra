// Toggleable app modules on the account (Utente.moduliSpenti): migration,
// strict key validation, alignment with gamificationAttiva, login, data export
// and preservation of stored data and other users' views.
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { avviaServer } from '../supporto/server.js';
import { prisma, svuotaDatabase } from '../supporto/database.js';
import { creaUtente, tokenPer } from '../supporto/dati.js';

let server;
let utente;

before(async () => { server = await avviaServer(); });
after(() => server.chiudi());
beforeEach(async () => {
  await svuotaDatabase();
  utente = await creaUtente({ password: 'Password123!', puntiEsperienza: 250 });
});

const aggiorna = (corpo, lingua) =>
  server.richiesta('PATCH', '/utenti/profilo', { token: tokenPer(utente), corpo, lingua });
const profilo = () =>
  server.richiesta('GET', '/utenti/profilo', { token: tokenPer(utente) });

describe('migration 20261214_moduli_utente', () => {
  it('applies the migration and adds moduli_spenti to utenti in PostgreSQL', async () => {
    const migrazioni = await prisma.$queryRaw`
      SELECT migration_name FROM _prisma_migrations WHERE migration_name = '20261214_moduli_utente'
    `;
    assert.equal(migrazioni.length, 1);

    const colonne = await prisma.$queryRaw`
      SELECT column_name, data_type, is_nullable
      FROM information_schema.columns
      WHERE table_name = 'utenti' AND column_name = 'moduli_spenti'
    `;
    assert.equal(colonne.length, 1);
    assert.equal(colonne[0].is_nullable, 'YES');
  });
});

describe('modules on the account', () => {
  it('a new account starts with all modules on (moduliSpenti null, gamificationAttiva true)', async () => {
    const { corpo } = await profilo();
    assert.equal(corpo.dati.moduliSpenti, null);
    assert.equal(corpo.dati.gamificationAttiva, true);
  });

  it('saves known disabled modules (as array or JSON text) and resets to null when all are re-enabled', async () => {
    const r1 = await aggiorna({ moduliSpenti: ['chat', 'affluenza'] });
    assert.equal(r1.stato, 200);
    assert.equal(r1.corpo.dati.moduliSpenti, '["affluenza","chat"]');
    assert.equal(r1.corpo.dati.gamificationAttiva, true);
    assert.equal((await profilo()).corpo.dati.moduliSpenti, '["affluenza","chat"]');

    const r2 = await aggiorna({ moduliSpenti: '["composizione","pianificazione"]' });
    assert.equal(r2.stato, 200);
    assert.equal(r2.corpo.dati.moduliSpenti, '["pianificazione","composizione"]');

    const r3 = await aggiorna({ moduliSpenti: [] });
    assert.equal(r3.stato, 200);
    assert.equal(r3.corpo.dati.moduliSpenti, null);
    assert.equal((await profilo()).corpo.dati.moduliSpenti, null);
  });

  it('refuses unknown module keys in the request language without modifying the account', async () => {
    await aggiorna({ moduliSpenti: ['affluenza'] });

    const itRes = await aggiorna({ moduliSpenti: ['affluenza', 'modulo_inventato'], nome: 'Cambiato' }, 'it');
    assert.equal(itRes.stato, 400);
    assert.equal(itRes.corpo.messaggio, 'I moduli disattivati devono essere un elenco di moduli validi');

    const enRes = await aggiorna({ moduliSpenti: '["unknown_module"]' }, 'en');
    assert.equal(enRes.stato, 400);
    assert.equal(enRes.corpo.messaggio, 'The disabled modules must be a list of known module keys');

    const salvato = await prisma.utente.findUnique({ where: { id: utente.id } });
    assert.equal(salvato.moduliSpenti, '["affluenza"]');
    assert.equal(salvato.nome, utente.nome);
  });

  it('keeps "classifiche" and gamificationAttiva aligned and controls leaderboard visibility', async () => {
    const altro = await creaUtente({ puntiEsperienza: 100 });

    // Turning off "classifiche" sets gamificationAttiva = false and hides the user from leaderboards
    const spegni = await aggiorna({ moduliSpenti: ['classifiche', 'chat'] });
    assert.equal(spegni.stato, 200);
    assert.equal(spegni.corpo.dati.gamificationAttiva, false);
    assert.equal(spegni.corpo.dati.moduliSpenti, '["classifiche","chat"]');

    const classificaSpenta = await server.richiesta('GET', '/gamification/leaderboard', { token: tokenPer(altro) });
    assert.equal(classificaSpenta.stato, 200);
    assert.equal(classificaSpenta.corpo.dati.classifica.some(u => u.id === utente.id), false);

    // Turning gamificationAttiva back on removes "classifiche" while keeping "chat" off
    const riaccendiDaFlag = await aggiorna({ gamificationAttiva: true });
    assert.equal(riaccendiDaFlag.stato, 200);
    assert.equal(riaccendiDaFlag.corpo.dati.gamificationAttiva, true);
    assert.equal(riaccendiDaFlag.corpo.dati.moduliSpenti, '["chat"]');

    const classificaAccesa = await server.richiesta('GET', '/gamification/leaderboard', { token: tokenPer(altro) });
    assert.equal(classificaAccesa.corpo.dati.classifica.some(u => u.id === utente.id), true);

    // Turning gamificationAttiva off adds "classifiche" back alongside "chat"
    const spegniDaFlag = await aggiorna({ gamificationAttiva: false });
    assert.equal(spegniDaFlag.stato, 200);
    assert.equal(spegniDaFlag.corpo.dati.moduliSpenti, '["classifiche","chat"]');

    // Re-enabling via moduliSpenti (removing "classifiche") sets gamificationAttiva = true
    const riaccendiDaModuli = await aggiorna({ moduliSpenti: [] });
    assert.equal(riaccendiDaModuli.stato, 200);
    assert.equal(riaccendiDaModuli.corpo.dati.gamificationAttiva, true);
    assert.equal(riaccendiDaModuli.corpo.dati.moduliSpenti, null);
  });

  it('comes with sign-in, aligns onboarding choices, exports as JSON array and preserves data and PT client view', async () => {
    const trainer = await creaUtente({ ruolo: 'PERSONAL_TRAINER', nome: 'Coach Marco' });
    await prisma.iscrizionePT.create({
      data: { utenteId: utente.id, trainerId: trainer.id, stato: 'ATTIVA' }
    });
    await prisma.misurazioneCorporea.create({
      data: { utenteId: utente.id, peso: 78.4 }
    });

    // User turns off "pt" and "composizione"
    await aggiorna({ moduliSpenti: ['pt', 'composizione'] });

    // Sign-in carries moduliSpenti for all devices
    const login = await server.richiesta('POST', '/auth/login', {
      corpo: { email: utente.email, password: 'Password123!' }
    });
    assert.equal(login.stato, 200);
    assert.equal(login.corpo.dati.utente.moduliSpenti, '["pt","composizione"]');

    // The PT still sees their client unchanged
    const clientiPt = await server.richiesta('GET', '/pt/clienti', { token: tokenPer(trainer) });
    assert.equal(clientiPt.stato, 200);
    assert.equal(clientiPt.corpo.dati.some(c => c.utente?.id === utente.id || c.id === utente.id), true);

    // Stored measurements and PT enrollment remain in the account and in the GDPR export
    const esporta = await server.richiesta('GET', '/utenti/esportazione', { token: tokenPer(utente) });
    assert.equal(esporta.stato, 200);
    assert.deepEqual(esporta.corpo.profilo.moduliSpenti, ['pt', 'composizione']);
    assert.equal(esporta.corpo.misurazioni.length, 1);
    assert.equal(esporta.corpo.personalTrainer.iscrizioni.length, 1);
  });
});
