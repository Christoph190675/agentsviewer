// Diffusion des événements à toutes les interfaces connectées (contracts/evenements-ws.md).

import type { Evenement } from '@pilote/shared';

export interface Client {
  envoyer(evenement: Evenement): void;
}

export class Diffuseur {
  private readonly clients = new Set<Client>();

  ajouter(client: Client): () => void {
    this.clients.add(client);
    return () => this.clients.delete(client);
  }

  diffuser(evenement: Evenement): void {
    for (const client of this.clients) {
      try {
        client.envoyer(evenement);
      } catch {
        // Un client déconnecté ne doit pas empêcher les autres de recevoir l'événement.
        this.clients.delete(client);
      }
    }
  }

  get nombreClients(): number {
    return this.clients.size;
  }
}
