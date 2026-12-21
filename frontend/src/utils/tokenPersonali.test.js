import { describe, it, expect } from 'vitest';
import {
  MAX_TOKEN_PERSONALI,
  NOME_TOKEN_MAX,
  urlDatiAllenamento,
  comandoCurlDatiAllenamento
} from './tokenPersonali.js';

describe('tokenPersonali helpers', () => {
  it('keeps expected limits matching the backend', () => {
    expect(MAX_TOKEN_PERSONALI).toBe(5);
    expect(NOME_TOKEN_MAX).toBe(60);
  });

  it('builds clean endpoint URLs without duplicate trailing slashes', () => {
    expect(urlDatiAllenamento('https://gym.example')).toBe('https://gym.example/api/v1/utenti/dati-allenamento');
    expect(urlDatiAllenamento('https://gym.example///')).toBe('https://gym.example/api/v1/utenti/dati-allenamento');
    expect(urlDatiAllenamento('')).toBe('/api/v1/utenti/dati-allenamento');
  });

  it('builds a ready-to-paste curl command with Bearer header', () => {
    expect(comandoCurlDatiAllenamento('https://gym.example')).toBe(
      'curl -H "Authorization: Bearer gm_ro_..." "https://gym.example/api/v1/utenti/dati-allenamento"'
    );
    expect(comandoCurlDatiAllenamento('https://gym.example', 'gm_ro_abc')).toBe(
      'curl -H "Authorization: Bearer gm_ro_abc" "https://gym.example/api/v1/utenti/dati-allenamento"' // gitleaks:allow
    );
  });
});
