/**
 * Schwerkraftzentrum vom Server (Biomregel-Fassung 12, TODO 2.12a): nur Anzeige (Schussvorhersage). Der Client übernimmt
 * es nur, wenn es aus endlichen Zahlen besteht (AGENTS.md §6: der Leitung nicht blind trauen).
 *
 * @module schwerkraftZentrum
 */
export function gueltigesZentrum(z) {
  if (!z || typeof z !== 'object') return null;
  const { x, y, kern } = z;
  return [x, y, kern].every(Number.isFinite) && kern > 0 ? { x, y, kern } : null;
}
