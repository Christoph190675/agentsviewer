// Écran des définitions d'agents (US6) : liste, création, modification, suppression confirmée.

import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import type { Definition, ModeleDisponible, OutilPropose } from '@pilote/shared';
import { ApiService, ErreurServeur } from '../services/api.service';
import { EvenementsService } from '../services/evenements.service';
import { confirmer } from '../outils/confirmation';
import { ChampsDefinition, copier, valeursVides, type ErreursChamps, type ValeursDefinition } from './champs-definition';

@Component({
  selector: 'app-definitions',
  imports: [MatButtonModule, ChampsDefinition],
  template: `
    <h1>Définitions d'agents</h1>
    <div class="ecran">
      <section class="liste">
        <button mat-flat-button type="button" (click)="nouvelle()">Nouvelle définition</button>
        @if (definitions().length === 0) {
          <p class="vide">Aucune définition pour l'instant.</p>
        }
        <ul>
          @for (d of definitions(); track d.id) {
            <li [class.choisie]="enEdition() === d.id" [attr.data-id]="d.id">
              <button type="button" class="nom" (click)="modifier(d)">{{ d.nom }}</button>
              <span class="modele">{{ d.modele.fournisseur === 'ollama' ? 'Local' : 'Claude' }} · {{ d.modele.nom }}</span>
              <button mat-button type="button" class="supprimer" (click)="supprimer(d)">Supprimer</button>
            </li>
          }
        </ul>
      </section>

      @if (valeurs(); as v) {
        <section class="formulaire">
          <h2>{{ enEdition() ? 'Modifier la définition' : 'Nouvelle définition' }}</h2>
          <app-champs-definition [valeurs]="v" [outilsProposes]="outils()" [modeles]="modeles()" [erreurs]="erreurs()" />
          @if (erreur(); as message) {
            <p class="erreur" role="alert">{{ message }}</p>
          }
          <div class="actions">
            <button mat-flat-button type="button" [disabled]="envoi()" (click)="enregistrer()">Enregistrer</button>
            <button mat-button type="button" (click)="annuler()">Annuler</button>
          </div>
        </section>
      }
    </div>
  `,
  styles: `
    .ecran { display: grid; grid-template-columns: minmax(220px, 1fr) 2fr; gap: 24px; align-items: start; }
    ul { list-style: none; padding: 0; margin: 12px 0; }
    li { display: flex; align-items: center; gap: 8px; padding: 4px 8px; border-radius: 8px; }
    li.choisie { background: var(--mat-sys-secondary-container); }
    .nom { background: none; border: none; font: inherit; cursor: pointer; text-align: left; padding: 0; font-weight: 500; }
    .modele { color: var(--mat-sys-on-surface-variant); font-size: 12px; flex: 1; }
    .supprimer { color: var(--mat-sys-error); }
    .vide { color: var(--mat-sys-on-surface-variant); }
    .actions { display: flex; gap: 8px; }
    .erreur { color: var(--mat-sys-error); }
  `,
})
export class Definitions implements OnInit {
  private readonly api = inject(ApiService);
  private readonly dialogue = inject(MatDialog);

  protected readonly definitions = signal<Definition[]>([]);
  protected readonly outils = signal<OutilPropose[]>([]);
  protected readonly modeles = signal<ModeleDisponible[]>([]);
  /** Valeurs du formulaire ouvert, ou null si aucun. */
  protected readonly valeurs = signal<ValeursDefinition | null>(null);
  /** Identifiant de la définition modifiée, ou null pour une création. */
  protected readonly enEdition = signal<string | null>(null);
  protected readonly erreurs = signal<ErreursChamps>({});
  protected readonly erreur = signal<string | null>(null);
  protected readonly envoi = signal(false);

  constructor() {
    inject(EvenementsService)
      .evenements.pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe((e) => {
        if (e.type === 'definitions_modifiees') void this.charger();
      });
  }

  async ngOnInit(): Promise<void> {
    try {
      const [outils] = await Promise.all([this.api.listerOutils(), this.charger()]);
      this.outils.set(outils);
      // La liste des modèles interroge Ollama : elle ne bloque pas l'écran.
      void this.api.listerModeles().then((m) => this.modeles.set(m), () => undefined);
    } catch (e) {
      this.erreur.set(e instanceof Error ? e.message : String(e));
    }
  }

  private async charger(): Promise<void> {
    this.definitions.set(await this.api.listerDefinitions());
  }

  protected nouvelle(): void {
    this.ouvrir(null, valeursVides());
  }

  protected modifier(d: Definition): void {
    this.ouvrir(d.id, copier(d));
  }

  protected annuler(): void {
    this.valeurs.set(null);
    this.enEdition.set(null);
  }

  private ouvrir(id: string | null, valeurs: ValeursDefinition): void {
    this.enEdition.set(id);
    this.valeurs.set(valeurs);
    this.erreurs.set({});
    this.erreur.set(null);
  }

  protected async enregistrer(): Promise<void> {
    const v = this.valeurs();
    if (!v) return;
    this.envoi.set(true);
    this.erreurs.set({});
    this.erreur.set(null);
    const saisie = { ...v, maxEtapesParTour: v.maxEtapesParTour || null };
    try {
      const id = this.enEdition();
      if (id) await this.api.modifierDefinition(id, saisie);
      else await this.api.creerDefinition(saisie);
      await this.charger();
      this.annuler();
    } catch (e) {
      if (e instanceof ErreurServeur && e.erreur.champs) this.erreurs.set(e.erreur.champs as ErreursChamps);
      this.erreur.set(e instanceof Error ? e.message : String(e));
    } finally {
      this.envoi.set(false);
    }
  }

  protected async supprimer(d: Definition): Promise<void> {
    const ok = await confirmer(this.dialogue, {
      titre: 'Supprimer la définition ?',
      message: `« ${d.nom} » ne sera plus proposée au lancement. Les agents déjà lancés avec elle restent consultables.`,
      action: 'Supprimer',
    });
    if (!ok) return;
    try {
      await this.api.supprimerDefinition(d.id);
      if (this.enEdition() === d.id) this.annuler();
      await this.charger();
    } catch (e) {
      this.erreur.set(e instanceof Error ? e.message : String(e));
    }
  }
}
