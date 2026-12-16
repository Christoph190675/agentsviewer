// T032 — File d'attente des agents locaux (FR-033 à FR-035).

import { describe, expect, it, vi } from 'vitest';
import { Ordonnanceur } from '../../src/agents/ordonnanceur.js';

describe('Ordonnanceur', () => {
  it('démarre tout de suite tant que la limite n’est pas atteinte', () => {
    const o = new Ordonnanceur(2);
    const a = vi.fn();
    const b = vi.fn();
    expect(o.demander('a', a)).toBeNull();
    expect(o.demander('b', b)).toBeNull();
    expect(a).toHaveBeenCalledOnce();
    expect(b).toHaveBeenCalledOnce();
  });

  it('au-delà de la limite, met en file dans l’ordre d’arrivée et donne le rang', () => {
    const o = new Ordonnanceur(1);
    const b = vi.fn();
    o.demander('a', vi.fn());
    expect(o.demander('b', b)).toBe(1);
    expect(o.demander('c', vi.fn())).toBe(2);
    expect(b).not.toHaveBeenCalled();
    expect(o.enFile()).toEqual(['b', 'c']);
    expect([o.rang('b'), o.rang('c'), o.rang('a')]).toEqual([1, 2, null]);
  });

  it('libérer une place démarre le premier de la file et fait avancer les rangs', () => {
    const o = new Ordonnanceur(1);
    const b = vi.fn();
    const c = vi.fn();
    o.demander('a', vi.fn());
    o.demander('b', b);
    o.demander('c', c);
    o.liberer('a');
    expect(b).toHaveBeenCalledOnce();
    expect(c).not.toHaveBeenCalled();
    expect(o.rang('c')).toBe(1);
    expect(o.occupe('b')).toBe(true);
  });

  it('retirer un agent en file (arrêt) ne libère pas de place', () => {
    const o = new Ordonnanceur(1);
    const c = vi.fn();
    o.demander('a', vi.fn());
    o.demander('b', vi.fn());
    o.demander('c', c);
    o.liberer('b');
    expect(c).not.toHaveBeenCalled();
    expect(o.enFile()).toEqual(['c']);
  });

  it('un agent qui occupe déjà une place la garde pour un nouveau tour', () => {
    const o = new Ordonnanceur(1);
    const deuxieme = vi.fn();
    o.demander('a', vi.fn());
    expect(o.demander('a', deuxieme)).toBeNull();
    expect(deuxieme).toHaveBeenCalledOnce();
  });

  it('la limite doit être un entier ≥ 1', () => {
    expect(() => new Ordonnanceur(0)).toThrow();
  });
});
