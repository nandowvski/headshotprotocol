// Collateral shot: a mesma bala matou mais de um. Serve a qualquer modo: um contador por jogador, e cada kill dele passa por hit().
// shot vem no evento `hit` e no `killSure` (número da bala, dado em weapons.js); 0 = faca, granada, C4.
export function createCollateral() {
  let last = 0, n = 0;
  return {
    /** Mais um morto pela bala `shot`. Devolve true do segundo em diante. */
    hit(shot) { if (!shot) return false; if (shot !== last) { last = shot; n = 0; } return ++n > 1; },
    reset() { last = n = 0; },
  };
}
