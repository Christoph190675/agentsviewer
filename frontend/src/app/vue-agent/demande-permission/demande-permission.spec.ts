import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { ApiService, ErreurServeur } from '../../services/api.service';
import { DemandePermissionCarte } from './demande-permission';

describe('DemandePermissionCarte', () => {
  let deciderPermission: ReturnType<typeof vi.fn>;

  const afficher = async () => {
    const f = TestBed.createComponent(DemandePermissionCarte);
    f.componentRef.setInput('agentId', 'a1');
    f.componentRef.setInput('demande', {
      demandeId: 'd1',
      outil: 'Write',
      parametres: { file_path: 'C:\\travail\\sortie.md', content: 'Résumé complet' },
    });
    await f.whenStable();
    f.detectChanges();
    return f;
  };
  const bouton = (f: ComponentFixture<DemandePermissionCarte>, texte: string) =>
    [...f.nativeElement.querySelectorAll('button')].find((b) => b.textContent?.trim() === texte) as HTMLButtonElement;
  const saisirMotif = async (f: ComponentFixture<DemandePermissionCarte>, motif: string) => {
    const t = f.nativeElement.querySelector('textarea') as HTMLTextAreaElement;
    t.value = motif;
    t.dispatchEvent(new Event('input'));
    f.detectChanges();
    await f.whenStable();
  };

  beforeEach(() => {
    deciderPermission = vi.fn(async () => ({ ignoree: false }));
    TestBed.configureTestingModule({
      imports: [DemandePermissionCarte],
      providers: [{ provide: ApiService, useValue: { deciderPermission } }],
    });
  });

  it('US3-AC1 : affiche l’outil, ses paramètres complets et les trois actions', async () => {
    const f = await afficher();
    const texte = f.nativeElement.textContent as string;
    expect(texte).toContain('Write');
    expect(texte).toContain('"content": "Résumé complet"');
    expect(texte).toContain('"file_path": "C:\\\\travail\\\\sortie.md"');
    expect(bouton(f, 'Autoriser')).toBeTruthy();
    expect(bouton(f, 'Toujours autoriser cet outil pour cet agent')).toBeTruthy();
    expect(bouton(f, 'Refuser')).toBeTruthy();
  });

  it('US3-AC2 : « Autoriser » envoie la décision pour cette fois et bloque les boutons', async () => {
    const f = await afficher();
    bouton(f, 'Autoriser').click();
    await f.whenStable();
    f.detectChanges();
    expect(deciderPermission).toHaveBeenCalledWith('a1', 'd1', { decision: 'autoriser_une_fois' });
    expect(bouton(f, 'Refuser').disabled).toBe(true);
  });

  it('US3-AC3 : « Refuser » envoie le motif s’il est saisi', async () => {
    const f = await afficher();
    await saisirMotif(f, '  Pas dans ce fichier  ');
    bouton(f, 'Refuser').click();
    await f.whenStable();
    expect(deciderPermission).toHaveBeenCalledWith('a1', 'd1', { decision: 'refuser', motif: 'Pas dans ce fichier' });
  });

  it('US3-AC3 : « Refuser » sans motif', async () => {
    const f = await afficher();
    bouton(f, 'Refuser').click();
    await f.whenStable();
    expect(deciderPermission).toHaveBeenCalledWith('a1', 'd1', { decision: 'refuser' });
  });

  it('US3-AC7 : « Toujours autoriser cet outil pour cet agent »', async () => {
    const f = await afficher();
    await saisirMotif(f, 'ignoré si on autorise');
    bouton(f, 'Toujours autoriser cet outil pour cet agent').click();
    await f.whenStable();
    expect(deciderPermission).toHaveBeenCalledWith('a1', 'd1', { decision: 'autoriser_pour_la_suite' });
  });

  it('une erreur du serveur est affichée et les boutons redeviennent actifs', async () => {
    deciderPermission.mockRejectedValue(new ErreurServeur({ code: 'introuvable', message: 'Demande introuvable.' }, 404));
    const f = await afficher();
    bouton(f, 'Autoriser').click();
    await f.whenStable();
    f.detectChanges();
    expect(f.nativeElement.querySelector('[role="alert"]')?.textContent).toContain('Demande introuvable.');
    expect(bouton(f, 'Autoriser').disabled).toBe(false);
  });
});
