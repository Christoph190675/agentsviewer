import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import type { StatutAgent } from '@pilote/shared';
import { ApiService } from '../../services/api.service';
import { BoutonSuppression } from './suppression';

describe('BoutonSuppression', () => {
  let supprimerAgent: ReturnType<typeof vi.fn>;
  let reponse: boolean;
  let naviguer: ReturnType<typeof vi.spyOn>;

  const afficher = async (statut: StatutAgent) => {
    const f = TestBed.createComponent(BoutonSuppression);
    f.componentRef.setInput('agentId', 'a1');
    f.componentRef.setInput('statut', statut);
    await f.whenStable();
    f.detectChanges();
    return f;
  };
  const bouton = (f: ComponentFixture<BoutonSuppression>) =>
    f.nativeElement.querySelector('button') as HTMLButtonElement | null;

  beforeEach(() => {
    supprimerAgent = vi.fn(async () => undefined);
    reponse = true;
    TestBed.configureTestingModule({
      imports: [BoutonSuppression],
      providers: [
        provideRouter([]),
        { provide: ApiService, useValue: { supprimerAgent } },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of(reponse) }) } },
      ],
    });
    naviguer = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  it.each(['termine', 'arrete', 'erreur', 'interrompu'] as const)(
    'US8-AC3 : agent « %s » → suppression confirmée puis retour au tableau de bord',
    async (statut) => {
      const f = await afficher(statut);
      bouton(f)!.click();
      await f.whenStable();
      expect(supprimerAgent).toHaveBeenCalledWith('a1');
      expect(naviguer).toHaveBeenCalledWith(['/']);
    },
  );

  it('US8-AC3 : sans confirmation, rien n’est supprimé', async () => {
    reponse = false;
    const f = await afficher('termine');
    bouton(f)!.click();
    await f.whenStable();
    expect(supprimerAgent).not.toHaveBeenCalled();
  });

  it.each(['en_cours', 'en_file', 'attente_permission', 'attente_reponse'] as const)(
    'US8-AC3 : agent « %s » → « Supprimer » n’est pas proposé',
    async (statut) => {
      expect(bouton(await afficher(statut))).toBeNull();
    },
  );
});
