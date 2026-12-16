// File asynchrone de messages : l'itérable passé en `prompt` au SDK (entrée en flux, research R2).

export class FileMessages<T> implements AsyncIterable<T> {
  private readonly enAttente: T[] = [];
  private lecteur: ((r: IteratorResult<T>) => void) | null = null;
  private fermee = false;

  pousser(valeur: T): void {
    if (this.fermee) return;
    if (this.lecteur) {
      const l = this.lecteur;
      this.lecteur = null;
      l({ value: valeur, done: false });
    } else {
      this.enAttente.push(valeur);
    }
  }

  fermer(): void {
    this.fermee = true;
    if (this.lecteur && this.enAttente.length === 0) {
      const l = this.lecteur;
      this.lecteur = null;
      l({ value: undefined, done: true });
    }
  }

  [Symbol.asyncIterator](): AsyncIterator<T> {
    return {
      next: () => {
        const valeur = this.enAttente.shift();
        if (valeur !== undefined) return Promise.resolve({ value: valeur, done: false });
        if (this.fermee) return Promise.resolve({ value: undefined, done: true });
        return new Promise((resoudre) => (this.lecteur = resoudre));
      },
      return: () => {
        this.fermer();
        return Promise.resolve({ value: undefined, done: true });
      },
    };
  }
}
