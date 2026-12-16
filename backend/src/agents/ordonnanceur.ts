// File d'attente des agents locaux (research R7, FR-033 à FR-035).
// Au plus `max` agents locaux dans un tour à la fois ; les autres attendent, servis dans l'ordre
// d'arrivée. Une place est prise au début d'un tour et rendue à la fin du tour, à l'arrêt ou à
// l'erreur. Les agents sur Claude ne passent pas par l'ordonnanceur.

export class Ordonnanceur {
  private readonly occupants = new Set<string>();
  private readonly file: { agentId: string; demarrer: () => void }[] = [];

  constructor(readonly max: number) {
    if (!Number.isInteger(max) || max < 1) throw new Error('La limite doit être un entier ≥ 1.');
  }

  /**
   * Demande une place pour un tour. Si une place est libre, `demarrer` est appelé tout de suite et
   * la méthode renvoie null ; sinon l'agent est mis en file et la méthode renvoie son rang (1, 2…).
   */
  demander(agentId: string, demarrer: () => void): number | null {
    if (this.occupants.has(agentId)) {
      demarrer();
      return null;
    }
    if (this.occupants.size < this.max) {
      this.occupants.add(agentId);
      demarrer();
      return null;
    }
    this.file.push({ agentId, demarrer });
    return this.file.length;
  }

  /** Rend la place de l'agent (ou le retire de la file) et démarre le suivant si une place se libère. */
  liberer(agentId: string): void {
    const i = this.file.findIndex((e) => e.agentId === agentId);
    if (i !== -1) this.file.splice(i, 1);
    if (!this.occupants.delete(agentId)) return;
    while (this.occupants.size < this.max && this.file.length > 0) {
      const suivant = this.file.shift()!;
      this.occupants.add(suivant.agentId);
      suivant.demarrer();
    }
  }

  rang(agentId: string): number | null {
    const i = this.file.findIndex((e) => e.agentId === agentId);
    return i === -1 ? null : i + 1;
  }

  enFile(): string[] {
    return this.file.map((e) => e.agentId);
  }

  occupe(agentId: string): boolean {
    return this.occupants.has(agentId);
  }
}
