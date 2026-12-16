// Vue d'un agent (US1) : conversation en temps réel, appels d'outils et résultats, activité.

import { Component, OnDestroy, computed, effect, inject, input, signal } from '@angular/core';
import { JsonPipe } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { estActif, type ElementConversation } from '@pilote/shared';
import { AgentsStore } from '../services/agents.store';
import { ecart, formaterDuree } from '../outils/duree';
import { libelleStatut } from '../tableau-de-bord/tableau-de-bord';
import { Saisie } from './saisie/saisie';
import { BoutonArret } from './arret/arret';
import { BoutonSuppression } from './suppression/suppression';
import { DemandePermissionCarte, type DemandeAffichee } from './demande-permission/demande-permission';

/** Au-delà, un résultat d'outil est replié (US1-AC3). */
export const SEUIL_REPLI_CARACTERES = 600;
export const SEUIL_REPLI_LIGNES = 12;

export function estLong(texte: string): boolean {
  return texte.length > SEUIL_REPLI_CARACTERES || texte.split('\n').length > SEUIL_REPLI_LIGNES;
}

@Component({
  selector: 'app-vue-agent',
  imports: [JsonPipe, MatButtonModule, MatProgressBarModule, DemandePermissionCarte, Saisie, BoutonArret, BoutonSuppression],
  templateUrl: './vue-agent.html',
  styleUrl: './vue-agent.scss',
})
export class VueAgent implements OnDestroy {
  private readonly store = inject(AgentsStore);
  /** Identifiant de l'agent, lié au paramètre de route :id. */
  readonly id = input.required<string>();

  protected readonly ouvert = this.store.ouvert;
  protected readonly erreurChargement = this.store.erreurChargement;
  protected readonly libelleStatut = libelleStatut;
  protected readonly deplies = signal(new Set<number>());
  /** Horloge de l'affichage, rafraîchie chaque seconde pour les durées. */
  protected readonly maintenant = signal(new Date());
  private readonly minuterie = setInterval(() => this.maintenant.set(new Date()), 1000);

  protected readonly agent = computed(() => this.ouvert()?.agent ?? null);
  protected readonly elements = computed(() => this.ouvert()?.elements ?? []);
  protected readonly actif = computed(() => {
    const a = this.agent();
    return a !== null && estActif(a.statut);
  });
  protected readonly travaille = computed(() => this.agent()?.statut === 'en_cours');

  /**
   * Demande de permission encore sans décision (US3-AC1). Déduite de la conversation : elle
   * disparaît dès qu'une « decision_permission » arrive, quel que soit l'onglet qui a décidé.
   */
  protected readonly demandeEnAttente = computed<DemandeAffichee | null>(() => {
    if (this.agent()?.statut !== 'attente_permission') return null;
    const decidees = new Set(
      this.elements().flatMap((e) => (e.type === 'decision_permission' ? [e.demandeId] : [])),
    );
    const d = [...this.elements()].reverse().find((e) => e.type === 'demande_permission');
    return d && d.type === 'demande_permission' && !decidees.has(d.demandeId) ? d : null;
  });

  protected readonly libellesDecision: Record<string, string> = {
    autorisee_une_fois: 'Autorisé pour cette fois',
    autorisee_pour_la_suite: 'Autorisé pour la suite de cet agent',
    refusee: 'Refusé',
  };

  /** Durée totale : depuis le lancement, figée à la fin (FR-017). */
  protected readonly dureeTotale = computed(() => {
    const a = this.agent();
    return a ? formaterDuree(ecart(a.lanceLe, a.finiLe ?? this.maintenant())) : '';
  });

  /** Début du tour en cours : dernier message de l'utilisateur (FR-009). */
  protected readonly dureeTour = computed(() => {
    const debut = [...this.elements()].reverse().find((e) => e.type === 'message_utilisateur');
    return debut ? formaterDuree(ecart(debut.horodatage, this.maintenant())) : '';
  });

  /** Temps écoulé depuis la dernière activité (FR-009, US1-AC4). */
  protected readonly derniereActivite = computed(() => {
    const dernier = this.elements().at(-1);
    return dernier ? formaterDuree(ecart(dernier.horodatage, this.maintenant())) : '';
  });

  constructor() {
    effect(() => void this.store.ouvrir(this.id()));
  }

  ngOnDestroy(): void {
    clearInterval(this.minuterie);
    this.store.fermer();
  }

  protected estLong(e: ElementConversation): boolean {
    return e.type === 'resultat_outil' && estLong(e.texte);
  }

  protected basculer(seq: number): void {
    this.deplies.update((s) => {
      const copie = new Set(s);
      if (!copie.delete(seq)) copie.add(seq);
      return copie;
    });
  }

  protected apercu(texte: string): string {
    return texte.split('\n').slice(0, SEUIL_REPLI_LIGNES).join('\n').slice(0, SEUIL_REPLI_CARACTERES);
  }

  protected formaterDuree = formaterDuree;
}
