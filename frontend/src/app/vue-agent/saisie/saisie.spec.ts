import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type { StatutAgent } from '@pilote/shared';
import { ApiService } from '../../services/api.service';
import { Saisie } from './saisie';

describe('Saisie', () => {
  let envoyerMessage: ReturnType<typeof vi.fn>;
  let terminerAgent: ReturnType<typeof vi.fn>;

  const afficher = async (statut: StatutAgent) => {
    const f = TestBed.createComponent(Saisie);
    f.componentRef.setInput('agentId', 'a1');
    f.componentRef.setInput('statut', statut);
    await f.whenStable();
    f.detectChanges();
    return f;
  };
  const champ = (f: ComponentFixture<Saisie>) => f.nativeElement.querySelector('textarea') as HTMLTextAreaElement | null;
  const bouton = (f: ComponentFixture<Saisie>, texte: string) =>
    [...f.nativeElement.querySelectorAll('button')].find((b) => b.textContent?.trim() === texte) as HTMLButtonElement;
  const saisir = async (f: ComponentFixture<Saisie>, texte: string) => {
    champ(f)!.value = texte;
    champ(f)!.dispatchEvent(new Event('input'));
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
  };

  beforeEach(() => {
    envoyerMessage = vi.fn(async () => undefined);
    terminerAgent = vi.fn(async () => undefined);
    TestBed.configureTestingModule({
      imports: [Saisie],
      providers: [{ provide: ApiService, useValue: { envoyerMessage, terminerAgent } }],
    });
  });

  it('US4-AC1 : en attente d’une réponse, le champ de saisie est disponible', async () => {
    const f = await afficher('attente_reponse');
    await f.whenStable();
    expect(champ(f)?.disabled).toBe(false);
    expect(bouton(f, 'Terminer').disabled).toBe(false);
  });

  it('US4-AC2 : envoyer transmet le message et vide le champ', async () => {
    const f = await afficher('attente_reponse');
    await saisir(f, '  Plus court  ');
    bouton(f, 'Envoyer').click();
    await f.whenStable();
    f.detectChanges();
    await f.whenStable();
    expect(envoyerMessage).toHaveBeenCalledWith('a1', 'Plus court');
    expect(champ(f)!.value).toBe('');
  });

  it('US4-AC2 : « Envoyer » reste inactif tant que le message est vide', async () => {
    const f = await afficher('attente_reponse');
    expect(bouton(f, 'Envoyer').disabled).toBe(true);
    await saisir(f, '   ');
    expect(bouton(f, 'Envoyer').disabled).toBe(true);
  });

  it('US4-AC3 : « Terminer » termine l’agent ; un agent fini n’a plus de zone de saisie', async () => {
    const f = await afficher('attente_reponse');
    bouton(f, 'Terminer').click();
    await f.whenStable();
    expect(terminerAgent).toHaveBeenCalledWith('a1');
    f.componentRef.setInput('statut', 'termine');
    f.detectChanges();
    expect(champ(f)).toBeNull();
  });

  it.each([
    ['en_cours', 'fin de son tour'],
    ['en_file', 'attend son tour'],
    ['attente_permission', 'demande de permission'],
  ] as const)('US4-AC4 : envoi impossible quand l’agent est « %s »', async (statut, raison) => {
    const f = await afficher(statut);
    await f.whenStable();
    f.detectChanges();
    expect(champ(f)?.disabled).toBe(true);
    expect(bouton(f, 'Envoyer').disabled).toBe(true);
    expect(bouton(f, 'Terminer').disabled).toBe(true);
    expect(f.nativeElement.textContent).toContain(raison);
  });

  it('une erreur du serveur est affichée', async () => {
    envoyerMessage.mockRejectedValue(new Error("On ne peut répondre à l'agent qu'une fois son tour terminé."));
    const f = await afficher('attente_reponse');
    await saisir(f, 'x');
    bouton(f, 'Envoyer').click();
    await f.whenStable();
    f.detectChanges();
    expect(f.nativeElement.querySelector('[role="alert"]')?.textContent).toContain('tour terminé');
  });
});
