// Boîte de dialogue de confirmation (arrêt, suppression). Renvoie true si l'utilisateur confirme.

import { Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { firstValueFrom } from 'rxjs';

export interface DonneesConfirmation {
  titre: string;
  message: string;
  action: string;
}

@Component({
  selector: 'app-confirmation',
  imports: [MatDialogModule, MatButtonModule],
  template: `
    <h2 mat-dialog-title>{{ donnees.titre }}</h2>
    <mat-dialog-content>{{ donnees.message }}</mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" [mat-dialog-close]="false">Annuler</button>
      <button mat-flat-button type="button" class="confirmer" [mat-dialog-close]="true">{{ donnees.action }}</button>
    </mat-dialog-actions>
  `,
})
export class DialogueConfirmation {
  protected readonly donnees = inject<DonneesConfirmation>(MAT_DIALOG_DATA);
}

export async function confirmer(dialogue: MatDialog, donnees: DonneesConfirmation): Promise<boolean> {
  const ref = dialogue.open<DialogueConfirmation, DonneesConfirmation, boolean>(DialogueConfirmation, {
    data: donnees,
    autoFocus: 'dialog',
  });
  return (await firstValueFrom(ref.afterClosed())) === true;
}
