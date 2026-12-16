import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApiService, ErreurServeur } from './api.service';

describe('ApiService', () => {
  let api: ApiService;
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(ApiService);
    http = TestBed.inject(HttpTestingController);
  });

  it('lance un agent par POST /api/agents', async () => {
    const promesse = api.lancerAgent({ definitionId: 'd1', tache: 't' });
    const req = http.expectOne('/api/agents');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ definitionId: 'd1', tache: 't' });
    req.flush({ id: 'a1' });
    expect(await promesse).toEqual({ id: 'a1' });
  });

  it('transforme une erreur du serveur en ErreurServeur lisible', async () => {
    const promesse = api.lancerAgent({ definitionId: 'd1', tache: 't' });
    http
      .expectOne('/api/agents')
      .flush(
        { code: 'dossier_introuvable', message: 'Le dossier de travail « C:\\x » n’existe plus.' },
        { status: 422, statusText: 'Unprocessable' },
      );
    await expect(promesse).rejects.toBeInstanceOf(ErreurServeur);
    await expect(promesse).rejects.toMatchObject({ statut: 422, erreur: { code: 'dossier_introuvable' } });
  });

  it('serveur injoignable → message explicite', async () => {
    const promesse = api.listerAgents();
    http.expectOne('/api/agents').error(new ProgressEvent('error'), { status: 0 });
    await expect(promesse).rejects.toMatchObject({ message: 'Serveur injoignable.' });
  });
});
