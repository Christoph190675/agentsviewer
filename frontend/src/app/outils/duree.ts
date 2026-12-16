// Mise en forme des durées affichées (« 3 min 12 s », « 1 h 04 min »).

export function formaterDuree(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s} s`;
  const min = Math.floor(s / 60);
  if (min < 60) return `${min} min ${String(s % 60).padStart(2, '0')} s`;
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`;
}

export function ecart(depuis: string, jusqua: Date | string): number {
  const fin = typeof jusqua === 'string' ? Date.parse(jusqua) : jusqua.getTime();
  return fin - Date.parse(depuis);
}
