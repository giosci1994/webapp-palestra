// The effort scale saved on the account (Utente.scalaSforzo): chosen in Profile,
// null = default ("rpe"), returned with profile, sign-in and data export.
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
  utente = await creaUtente({ password: 'Password123!' });
});

const aggiorna = (corpo, lingua) => server.richiesta('PATCH', '/utenti/profilo', { token: tokenPer(utente), corpo, lingua });
const profilo = () => server.richiesta('GET', '/utenti/profilo', { token: tokenPer(utente) });

describe('migration 20261102_scala_sforzo_utente', () => {
  it('applies the migration and adds scala_sforzo to utenti in PostgreSQL', async () => {
    const migrazioni = await prisma.$queryRaw`
      SELECT migration_name FROM _prisma_migrations WHERE migration_name = '20261102_scala_sforzo_utente'
    `;
    assert.equal(migrazioni.length, 1);

    const colonne = await prisma.$queryRaw`
      SELECT column_name, data_type, is_nullable
      FROM information_schema.columns
      WHERE table_name = 'utenti' AND column_name = 'scala_sforzo'
    `;
    assert.equal(colonne.length, 1);
    assert.equal(colonne[0].is_nullable, 'YES');
  });
});

describe('effort scale on the account', () => {
  it('a new account starts with null (default RPE)', async () => {
    assert.equal((await profilo()).corpo.dati.scalaSforzo, null);
  });

  it('saves "rir", "rpe" and null from Profile and returns them on profile', async () => {
    const rRir = await aggiorna({ scalaSforzo: 'rir' });
    assert.equal(rRir.stato, 200);
    assert.equal(rRir.corpo.dati.scalaSforzo, 'rir');
    assert.equal((await profilo()).corpo.dati.scalaSforzo, 'rir');

    const rRpe = await aggiorna({ scalaSforzo: 'rpe' });
    assert.equal(rRpe.stato, 200);
    assert.equal(rRpe.corpo.dati.scalaSforzo, 'rpe');
    assert.equal((await profilo()).corpo.dati.scalaSforzo, 'rpe');

    const rNull = await aggiorna({ scalaSforzo: null });
    assert.equal(rNull.stato, 200);
    assert.equal(rNull.corpo.dati.scalaSforzo, null);
    assert.equal((await profilo()).corpo.dati.scalaSforzo, null);
  });

  it('an unsupported scale is refused in the request language, and nothing changes', async () => {
    await aggiorna({ scalaSforzo: 'rir' });
    const it_ = await aggiorna({ scalaSforzo: 'borg', nome: 'Cambiato' }, 'it');
    const en = await aggiorna({ scalaSforzo: 'borg' }, 'en');
    assert.equal(it_.stato, 400);
    assert.equal(it_.corpo.messaggio, 'Scala di sforzo non supportata: usa rpe, rir, oppure null per quella predefinita (rpe)');
    assert.equal(en.stato, 400);
    assert.equal(en.corpo.messaggio, 'Unsupported effort scale: use rpe, rir, or null for default (rpe)');

    const salvato = await prisma.utente.findUnique({ where: { id: utente.id } });
    assert.deepEqual([salvato.scalaSforzo, salvato.nome], ['rir', utente.nome]);
  });

  it('an update without scalaSforzo leaves it as it is', async () => {
    await aggiorna({ scalaSforzo: 'rir' });
    await aggiorna({ nome: 'Altro nome' });
    assert.equal((await profilo()).corpo.dati.scalaSforzo, 'rir');
  });

  it('comes with the user at sign-in and is included in the JSON data export', async () => {
    await aggiorna({ scalaSforzo: 'rir' });

    const login = await server.richiesta('POST', '/auth/login', {
      corpo: { email: utente.email, password: 'Password123!' }
    });
    assert.equal(login.stato, 200);
    assert.equal(login.corpo.dati.utente.scalaSforzo, 'rir');

    const esporta = await server.richiesta('GET', '/utenti/esportazione', { token: tokenPer(utente) });
    assert.equal(esporta.stato, 200);
    assert.equal(esporta.corpo.profilo.scalaSforzo, 'rir');
  });
});
