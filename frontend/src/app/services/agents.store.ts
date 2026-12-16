// État affiché, alimenté uniquement par ApiService et EvenementsService (constitution V).
// - liste des agents : remplacée par chaque « instantane », mise à jour par les événements ;
// - agent ouvert : chargé par REST, puis complété par les « element_ajoute » (dédoublonnage par
//   seq, rechargement si un trou est détecté).

import { Injectable, inject, signal } from '@angular/core';
import type { Agent, AgentResume, ElementConversation, Evenement } from '@pilote/shared';
import { ApiService } from './api.service';
import { EvenementsService } from './evenements.service';

export interface AgentOuvert {
  agent: Agent;
  elements: ElementConversation[];
}

@Injectable({ providedIn: 'root' })
export class AgentsStore {
  private readonly api = inject(ApiService);
  private readonly evenements = inject(EvenementsService);
  private idOuvert: string | null = null;

  readonly agents = signal<AgentResume[]>([]);
  readonly ouvert = signal<AgentOuvert | null>(null);
  readonly erreurChargement = signal<string | null>(null);

  constructor() {
    this.evenements.evenements.subscribe((e) => this.appliquer(e));
    this.evenements.demarrer();
  }

  async ouvrir(id: string): Promise<void> {
    this.idOuvert = id;
    this.ouvert.set(null);
    await this.recharger();
  }

  fermer(): void {
    this.idOuvert = null;
    this.ouvert.set(null);
  }

  private async recharger(): Promise<void> {
    const id = this.idOuvert;
    if (!id) return;
    try {
      const detail = await this.api.detailAgent(id);
      if (this.idOuvert !== id) return;
      this.ouvert.set({ agent: detail.agent, elements: detail.elements });
      this.erreurChargement.set(null);
    } catch (e) {
      this.erreurChargement.set(e instanceof Error ? e.message : String(e));
    }
  }

  appliquer(e: Evenement): void {
    switch (e.type) {
      case 'instantane':
        this.agents.set(e.agents);
        void this.recharger(); // resynchronisation après (re)connexion
        return;
      case 'agent_cree':
        this.agents.update((liste) => [e.agent, ...liste.filter((a) => a.id !== e.agent.id)]);
        return;
      case 'agent_mis_a_jour': {
        this.agents.update((liste) => liste.map((a) => (a.id === e.agent.id ? e.agent : a)));
        const o = this.ouvert();
        if (o && o.agent.id === e.agent.id) {
          this.ouvert.set({
            ...o,
            agent: {
              ...o.agent,
              statut: e.agent.statut,
              finiLe: e.agent.finiLe,
              rangFile: e.agent.rangFile,
              debutTourLe: e.agent.debutTourLe,
            },
          });
        }
        return;
      }
      case 'agent_supprime':
        this.agents.update((liste) => liste.filter((a) => a.id !== e.agentId));
        if (this.ouvert()?.agent.id === e.agentId) {
          this.ouvert.set(null);
          this.erreurChargement.set('Cet agent a été supprimé.');
        }
        return;
      case 'element_ajoute': {
        const o = this.ouvert();
        if (!o || o.agent.id !== e.agentId) return;
        const dernier = o.elements.at(-1)?.seq ?? 0;
        if (e.element.seq <= dernier) return; // déjà connu
        if (e.element.seq > dernier + 1) {
          void this.recharger(); // trou : on recharge tout
          return;
        }
        this.ouvert.set({ ...o, elements: [...o.elements, e.element] });
        return;
      }
      case 'definitions_modifiees':
        return;
    }
  }
}
