import { TestBed } from '@angular/core/testing';
import type { Evenement } from '@pilote/shared';
import { EvenementsService, FABRIQUE_WEBSOCKET } from './evenements.service';

/** Faux WebSocket piloté par le test. */
export class FauxSocket {
  static instances: FauxSocket[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((m: MessageEvent<string>) => void) | null = null;
  onclose: (() => void) | null = null;
  constructor(readonly url: string) {
    FauxSocket.instances.push(this);
  }
  ouvrir(): void {
    this.onopen?.();
  }
  recevoir(e: Evenement): void {
    this.onmessage?.({ data: JSON.stringify(e) } as MessageEvent<string>);
  }
  couper(): void {
    this.onclose?.();
  }
  close(): void {
    this.onclose?.();
  }
}

describe('EvenementsService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FauxSocket.instances = [];
    TestBed.configureTestingModule({
      providers: [{ provide: FABRIQUE_WEBSOCKET, useValue: (url: string) => new FauxSocket(url) as unknown as WebSocket }],
    });
  });
  afterEach(() => vi.useRealTimers());

  it('se connecte à /ws et relaie les événements reçus', () => {
    const service = TestBed.inject(EvenementsService);
    const recus: Evenement[] = [];
    service.evenements.subscribe((e) => recus.push(e));
    service.demarrer();
    const socket = FauxSocket.instances[0]!;
    expect(socket.url).toMatch(/^ws:\/\/.+\/ws$/);
    socket.ouvrir();
    expect(service.connecte()).toBe(true);
    socket.recevoir({ type: 'instantane', agents: [] });
    expect(recus).toEqual([{ type: 'instantane', agents: [] }]);
  });

  it('après une coupure, signale la perte de connexion et se reconnecte avec un délai croissant plafonné à 5 s', () => {
    const service = TestBed.inject(EvenementsService);
    service.demarrer();
    FauxSocket.instances[0]!.ouvrir();
    FauxSocket.instances[0]!.couper();
    expect(service.connexionPerdue()).toBe(true);
    const delais: number[] = [];
    for (let i = 0; i < 6; i++) {
      const avant = FauxSocket.instances.length;
      let ecoule = 0;
      while (FauxSocket.instances.length === avant) {
        vi.advanceTimersByTime(100);
        ecoule += 100;
      }
      delais.push(ecoule);
      FauxSocket.instances.at(-1)!.couper();
    }
    expect(delais).toEqual([500, 1000, 2000, 4000, 5000, 5000]);
    FauxSocket.instances.at(-1)!.ouvrir();
  });

  it('une reconnexion réussie efface le bandeau', () => {
    const service = TestBed.inject(EvenementsService);
    service.demarrer();
    FauxSocket.instances[0]!.couper();
    vi.advanceTimersByTime(500);
    FauxSocket.instances[1]!.ouvrir();
    expect(service.connexionPerdue()).toBe(false);
    expect(service.connecte()).toBe(true);
  });
});
