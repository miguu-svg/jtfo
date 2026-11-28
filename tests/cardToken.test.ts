import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { CARD_TOKEN, cardToken, sameToken, sha256Hex } from '../src/live/cardToken';

describe('Kartenschlüssel', () => {
  it('rechnet SHA-256 wie Node', () => {
    for (const t of ['', 'abc', 'ä ö ü ß – Spielstand', 'x'.repeat(55), 'y'.repeat(56), 'z'.repeat(64), 'q'.repeat(1000)]) {
      expect(sha256Hex(t)).toBe(createHash('sha256').update(t, 'utf8').digest('hex'));
    }
  });
  it('gilt nur für ein Spiel und einen Schreibschlüssel', () => {
    const k = '0123456789abcdef0123456789abcdef';
    const t = cardToken(k, 'T1:g0:0-1');
    expect(t).toMatch(CARD_TOKEN);
    expect(cardToken(k, 'T1:g0:0-2')).not.toBe(t);
    expect(cardToken('ffffffffffffffffffffffffffffffff', 'T1:g0:0-1')).not.toBe(t);
    expect(sameToken(t, cardToken(k, 'T1:g0:0-1'))).toBe(true);
    expect(sameToken(t, t.slice(0, 11) + (t[11] === '0' ? '1' : '0'))).toBe(false);
  });
});
