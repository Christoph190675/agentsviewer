// Seul point d'appel HTTP du front (constitution V).

import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type {
  Agent,
  AgentResume,
  Definition,
  DecisionSaisie,
  DefinitionSaisie,
  DetailAgent,
  ErreurApi,
  LancementAgent,
  ModeleDisponible,
  OutilPropose,
} from '@pilote/shared';

/** Erreur renvoyée par le serveur, au format du contrat. */
export class ErreurServeur extends Error {
  constructor(readonly erreur: ErreurApi, readonly statut: number) {
    super(erreur.message);
  }
}

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);

  private async appel<T>(requete: Promise<T>): Promise<T> {
    try {
      return await requete;
    } catch (e) {
      if (e instanceof HttpErrorResponse) {
        const corps = e.error as Partial<ErreurApi> | null;
        if (corps && typeof corps.message === 'string' && typeof corps.code === 'string') {
          throw new ErreurServeur(corps as ErreurApi, e.status);
        }
        throw new ErreurServeur(
          { code: 'interne', message: e.status === 0 ? 'Serveur injoignable.' : `Erreur ${e.status}.` },
          e.status,
        );
      }
      throw e;
    }
  }

  listerAgents(): Promise<AgentResume[]> {
    return this.appel(firstValueFrom(this.http.get<AgentResume[]>('/api/agents')));
  }

  detailAgent(id: string): Promise<DetailAgent> {
    return this.appel(firstValueFrom(this.http.get<DetailAgent>(`/api/agents/${encodeURIComponent(id)}`)));
  }

  lancerAgent(lancement: LancementAgent): Promise<Agent> {
    return this.appel(firstValueFrom(this.http.post<Agent>('/api/agents', lancement)));
  }

  listerDefinitions(): Promise<Definition[]> {
    return this.appel(firstValueFrom(this.http.get<Definition[]>('/api/definitions')));
  }

  creerDefinition(saisie: DefinitionSaisie): Promise<Definition> {
    return this.appel(firstValueFrom(this.http.post<Definition>('/api/definitions', saisie)));
  }

  /** Décision sur une demande de permission ; `ignoree` si une décision a déjà été prise (FR-021). */
  async deciderPermission(agentId: string, demandeId: string, saisie: DecisionSaisie): Promise<{ ignoree: boolean }> {
    const url = `/api/agents/${encodeURIComponent(agentId)}/permissions/${encodeURIComponent(demandeId)}`;
    const r = await this.appel(firstValueFrom(this.http.post<{ ignoree?: boolean } | null>(url, saisie)));
    return { ignoree: r?.ignoree === true };
  }

  async envoyerMessage(agentId: string, texte: string): Promise<void> {
    await this.appel(firstValueFrom(this.http.post(`/api/agents/${encodeURIComponent(agentId)}/messages`, { texte })));
  }

  async terminerAgent(agentId: string): Promise<void> {
    await this.appel(firstValueFrom(this.http.post(`/api/agents/${encodeURIComponent(agentId)}/terminer`, null)));
  }

  async arreterAgent(agentId: string): Promise<void> {
    await this.appel(firstValueFrom(this.http.post(`/api/agents/${encodeURIComponent(agentId)}/arreter`, null)));
  }

  listerOutils(): Promise<OutilPropose[]> {
    return this.appel(firstValueFrom(this.http.get<OutilPropose[]>('/api/outils')));
  }

  modifierDefinition(id: string, saisie: DefinitionSaisie): Promise<Definition> {
    return this.appel(firstValueFrom(this.http.put<Definition>(`/api/definitions/${encodeURIComponent(id)}`, saisie)));
  }

  async supprimerDefinition(id: string): Promise<void> {
    await this.appel(firstValueFrom(this.http.delete(`/api/definitions/${encodeURIComponent(id)}`)));
  }

  listerModeles(): Promise<ModeleDisponible[]> {
    return this.appel(firstValueFrom(this.http.get<ModeleDisponible[]>('/api/modeles')));
  }

  async supprimerAgent(agentId: string): Promise<void> {
    await this.appel(firstValueFrom(this.http.delete(`/api/agents/${encodeURIComponent(agentId)}`)));
  }
}
