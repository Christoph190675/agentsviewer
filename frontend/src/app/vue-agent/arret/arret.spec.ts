import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import type { StatutAgent } from '@pilote/shared';
import { ApiService } from '../../services/api.service';
import { BoutonArret } from './arret';

describe('BoutonArret', () => {
  let arreterAgent: ReturnType<typeof vi.fn>;
  let reponseDialogue: boolean;
  let ouvrir: ReturnType<typeof vi.fn>;

  const afficher = async (statut: StatutAgent) => {
    const f = TestBed.createComponent(BoutonArret);
    f.componentRef.setInput('agentId', 'a1');
    f.componentRef.setInput('statut', statut);
    await f.whenStable();
    f.detectChanges();
    return f;
  };
  const bouton = (f: ComponentFixture<BoutonArret>) =>
    f.nativeElement.querySelector('button') as HTMLButtonElement | null;

  beforeEach(() => {
    arreterAgent = vi.fn(async () => undefined);
    reponseDialogue = true;
    ouvrir = vi.fn(() => ({ afterClosed: () => of(reponseDialogue) }));
    TestBed.configureTestingModule({
      imports: [BoutonArret],
      providers: [
        { provide: ApiService, useValue: { arreterAgent } },
        { provide: MatDialog, useValue: { open: ouvrir } },
      ],
    });
  });

  it.each(['en_cours', 'en_file', 'attente_permission', 'attente_reponse'] as const)(
    'US5-AC1 : agent « %s » → « Arrêter » demande confirmation puis arrête l’agent',
    async (statut) => {
      const f = await afficher(statut);
      bouton(f)!.click();
      await f.whenStable();
      expect(ouvrir).toHaveBeenCalledOnce();
      expect(ouvrir.mock.calls[0]![1]).toMatchObject({ data: { titre: "Arrêter l'agent ?", action: 'Arrêter' } });
      expect(arreterAgent).toHaveBeenCalledWith('a1');
    },
  );

  it('US5-AC1 : sans confirmation, rien n’est envoyé', async () => {
    reponseDialogue = false;
    const f = await afficher('en_cours');
    bouton(f)!.click();
    await f.whenStable();
    expect(arreterAgent).not.toHaveBeenCalled();
  });

  it.each(['termine', 'arrete', 'erreur', 'interrompu'] as const)(
    'US5-AC3 : agent « %s » → « Arrêter » n’est pas proposé',
    async (statut) => {
      const f = await afficher(statut);
      expect(bouton(f)).toBeNull();
    },
  );
});
