// Two projected triangles overlap in a convex polygon. The separation
// between planes is linear inside it, so the minimum occurs at a vertex
// of that polygon — a projected corner or a crossing of two edges.
export function clearance(xyz, a, b, axis, sign, threshold, contact) {
  const d = axis,
    u = (axis + 1) % 3,
    v = (axis + 2) % 3;
  const x = (n) => xyz[3 * n + u],
    y = (n) => xyz[3 * n + v],
    z = (n) => xyz[3 * n + d] * sign;
  function corner(p, r, s, t, side) {
    const sx = x(s) - x(r),
      sy = y(s) - y(r),
      tx = x(t) - x(r),
      ty = y(t) - y(r);
    const det = sx * ty - sy * tx;
    if (Math.abs(det) < 1e-8) return;
    const dx = x(p) - x(r),
      dy = y(p) - y(r);
    const fs = (dx * ty - dy * tx) / det,
      ft = (sx * dy - sy * dx) / det,
      fr = 1 - fs - ft;
    if (fs < -1e-7 || ft < -1e-7 || fr < -1e-7) return;
    const gap = side * (fr * z(r) + fs * z(s) + ft * z(t) - z(p));
    if (gap < threshold) contact(gap, p, r, s, t, -side, side * fr, side * fs, side * ft);
  }
  function edge(p, q, r, s) {
    const dx = x(q) - x(p),
      dy = y(q) - y(p);
    const sx = x(s) - x(r),
      sy = y(s) - y(r);
    const det = dx * sy - dy * sx;
    if (Math.abs(det) < 1e-8) return;
    const tx = x(r) - x(p),
      ty = y(r) - y(p);
    const f = (tx * sy - ty * sx) / det,
      g = (tx * dy - ty * dx) / det;
    if (f <= 0 || f >= 1 || g <= 0 || g >= 1) return;
    const gap = z(r) * (1 - g) + z(s) * g - z(p) * (1 - f) - z(q) * f;
    if (gap < threshold) contact(gap, p, q, r, s, f - 1, -f, 1 - g, g);
  }
  const buckets = new Map();
  const cell = (n) => Math.floor(n / 28);
  // Use projected cells to keep the search local on long cuts.
  const cells = (idx, i) => [idx[i], idx[i + 1], idx[i + 2]];
  function spans(idx, i) {
    const [p, q, r] = cells(idx, i);
    const x1 = x(p),
      x2 = x(q),
      x3 = x(r),
      y1 = y(p),
      y2 = y(q),
      y3 = y(r);
    return {
      p,
      q,
      r,
      lo: Math.min(x1, x2, x3),
      hi: Math.max(x1, x2, x3),
      low: Math.min(y1, y2, y3),
      high: Math.max(y1, y2, y3),
      back: Math.min(z(p), z(q), z(r)),
      front: Math.max(z(p), z(q), z(r)),
    };
  }
  for (let i = 0; i < b.length; i += 3) {
    const t = spans(b, i);
    const end = cell(t.high);
    for (let k = cell(t.low); k <= end; k++)
      for (let h = cell(t.lo); h <= cell(t.hi); h++) {
        const j = k * 1024 + h;
        if (!buckets.has(j)) buckets.set(j, []);
        buckets.get(j).push(t);
      }
  }
  for (let i = 0; i < a.length; i += 3) {
    const s = spans(a, i);
    const end = cell(s.high);
    for (let k = cell(s.low); k <= end; k++)
      for (let h = cell(s.lo); h <= cell(s.hi); h++) {
        const j = k * 1024 + h;
        const list = buckets.get(j);
        if (!list) continue;
        for (const t of list) {
          if (
            t.back >= s.front + threshold ||
            s.lo > t.hi ||
            t.lo > s.hi ||
            s.high < t.low ||
            s.low > t.high ||
            cell(Math.max(s.lo, t.lo)) !== h ||
            cell(Math.max(s.low, t.low)) !== k
          )
            continue;
          const { p, q, r } = s,
            { p: l, q: m, r: n } = t;
          corner(p, l, m, n, 1);
          corner(q, l, m, n, 1);
          corner(r, l, m, n, 1);
          corner(l, p, q, r, -1);
          corner(m, p, q, r, -1);
          corner(n, p, q, r, -1);
          edge(p, q, l, m);
          edge(p, q, m, n);
          edge(p, q, n, l);
          edge(q, r, l, m);
          edge(q, r, m, n);
          edge(q, r, n, l);
          edge(r, p, l, m);
          edge(r, p, m, n);
          edge(r, p, n, l);
        }
      }
  }
}
