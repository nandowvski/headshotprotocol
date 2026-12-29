// Letras de estêncil para pinturas e placas dos mapas.
// Letras em traços, numa caixa de 4 x 6; as curvas viram chanfros, como em estêncil.
const FONT = {
  A: ['0,0 0,4.6 1.4,6 2.6,6 4,4.6 4,0', '0,2.6 4,2.6'], B: ['0,0 0,6 3,6 4,5 4,4 3,3.1 0,3.1', '3,3.1 4,2.2 4,1 3,0 0,0'], C: ['4,6 1,6 0,5 0,1 1,0 4,0'], D: ['0,0 0,6 2.8,6 4,4.8 4,1.2 2.8,0 0,0'], E: ['4,6 0,6 0,0 4,0', '0,3 3.2,3'],
  F: ['4,6 0,6 0,0', '0,3 3.2,3'], G: ['4,6 1,6 0,5 0,1 1,0 4,0 4,3 2.4,3'], H: ['0,0 0,6', '4,0 4,6', '0,3 4,3'], I: ['2,0 2,6'], K: ['0,0 0,6', '4,6 0,2.6', '1.3,3.6 4,0'], L: ['0,6 0,0 4,0'], V: ['0,6 2,0 4,6'], M: ['0,0 0,6 2,3.4 4,6 4,0'], N: ['0,0 0,6 4,0 4,6'], O: ['1,0 0,1 0,5 1,6 3,6 4,5 4,1 3,0 1,0'],
  P: ['0,0 0,6 3,6 4,5 4,3.9 3,2.9 0,2.9'], Q: ['1,0 0,1 0,5 1,6 3,6 4,5 4,1 3,0 1,0', '2.6,1.6 4.2,-0.2'], R: ['0,0 0,6 3,6 4,5 4,3.9 3,2.9 0,2.9', '2,2.9 4,0'], S: ['4,6 1,6 0,5 0,4 1,3 3,3 4,2 4,1 3,0 0,0'], T: ['0,6 4,6', '2,6 2,0'], U: ['0,6 0,1 1,0 3,0 4,1 4,6'],
  X: ['0,0 4,6', '0,6 4,0'], Y: ['0,6 2,3.2 4,6', '2,3.2 2,0'], '>': ['0,3 4,3', '2.2,4.9 4.1,3 2.2,1.1'], '<': ['4,3 0,3', '1.8,4.9 -0.1,3 1.8,1.1'], "'": ['1.4,7 2.8,8'], '^': ['2,0 2,6', '0.2,4 2,6.1 3.8,4'],
};
export function text(str, h, bold = 0.9) { // h = altura em metros; devolve polígonos centrados
  const k = h / 6, out = [], adv = (c) => (c === ' ' ? 3 : c === 'I' ? 3.4 : c === "'" ? 0 : 5.6);
  let u = -([...str].reduce((s, c) => s + adv(c), 0) - 1.6) / 2;
  for (const c of str) {
    for (const st of FONT[c] ?? []) {
      const p = st.split(' ').map((q) => q.split(',').map(Number)), t = bold / 2;
      const off = c === "'" ? u - 5.6 : c === 'I' ? u - 1.1 : u, n = p.length, ring = n > 2 && p[0][0] === p[n - 1][0] && p[0][1] === p[n - 1][1];
      const dir = (i) => { const [ax, ay] = p[i], [bx, by] = p[i + 1], l = Math.hypot(bx - ax, by - ay); return [(bx - ax) / l, (by - ay) / l]; };
      const edge = (i) => { // os dois lados do traço no ponto i, em meia-esquadria nas dobras
        const a = i > 0 ? dir(i - 1) : ring ? dir(n - 2) : null, b = i < n - 1 ? dir(i) : ring ? dir(0) : null, d = a ?? b;
        let mx = -d[1] * t, my = d[0] * t, ex = 0, ey = 0;
        if (a && b) { const k = t / Math.max(0.35, 1 + a[0] * b[0] + a[1] * b[1]); mx = (-a[1] - b[1]) * k; my = (a[0] + b[0]) * k; } else { ex = d[0] * (a ? t : -t) * 0.9; ey = d[1] * (a ? t : -t) * 0.9; }
        return [[p[i][0] + mx + ex, p[i][1] + my + ey], [p[i][0] - mx + ex, p[i][1] - my + ey]];
      };
      for (let i = 1; i < n; i++) { const a = edge(i - 1), b = edge(i); out.push([a[1], b[1], b[0], a[0]].map(([q, w]) => [(q + off) * k, (w - 3) * k])); }
    }
    u += adv(c);
  }
  return out;
}
