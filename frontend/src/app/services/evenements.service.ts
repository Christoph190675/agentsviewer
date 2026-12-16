// Seul point d'accès au WebSocket /ws (constitution V) : reçoit les événements du serveur,
// se reconnecte seul après une coupure (délai croissant plafonné à 5 s).

import { Injectable, InjectionToken, OnDestroy, inject, signal } from '@angular/core';
import { Subject } from 'rxjs';
import type { Evenement } from '@pilote/shared';

/** Fabrique de WebSocket, remplaçable dans les tests. */
export const FABRIQUE_WEBSOCKET = new InjectionToken<(url: string) => WebSocket>('FABRIQUE_WEBSOCKET', {
  providedIn: 'root',
  factory: () => (url: string) => new WebSocket(url),
});

export const DELAI_RECONNEXION_MAX_MS = 5_000;

@Injectable({ providedIn: 'root' })
export class EvenementsService implements OnDestroy {
  private readonly fabrique = inject(FABRIQUE_WEBSOCKET);
  private socket: WebSocket | null = null;
  private delai = 500;
  private minuterie: ReturnType<typeof setTimeout> | null = null;
  private detruit = false;

  /** Vrai tant que le WebSocket est ouvert. */
  readonly connecte = signal(false);
  /** Vrai dès qu'une connexion a été perdue et pas encore rétablie (bandeau). */
  readonly connexionPerdue = signal(false);
  readonly evenements = new Subject<Evenement>();

  demarrer(): void {
    if (this.socket || this.detruit) return;
    const protocole = location.protocol === 'https:' ? 'wss' : 'ws';
    const socket = this.fabrique(`${protocole}://${location.host}/ws`);
    this.socket = socket;
    socket.onopen = () => {
      this.delai = 500;
      this.connecte.set(true);
      this.connexionPerdue.set(false);
    };
    socket.onmessage = (m: MessageEvent<string>) => {
      try {
        this.evenements.next(JSON.parse(m.data) as Evenement);
      } catch {
        // Message illisible : ignoré.
      }
    };
    socket.onclose = () => {
      this.socket = null;
      this.connecte.set(false);
      if (this.detruit) return;
      this.connexionPerdue.set(true);
      this.minuterie = setTimeout(() => this.demarrer(), this.delai);
      this.delai = Math.min(this.delai * 2, DELAI_RECONNEXION_MAX_MS);
    };
  }

  ngOnDestroy(): void {
    this.detruit = true;
    if (this.minuterie) clearTimeout(this.minuterie);
    this.socket?.close();
  }
}
