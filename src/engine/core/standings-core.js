/*
 * JTFO Wertungs-Kern
 * ------------------
 * Diese Datei ist bewusst in ES5 geschrieben (var, function, keine Pfeilfunktionen,
 * keine Template-Strings): Sie wird von der Web-App importiert UND unverändert als
 * Dokument-JavaScript in das interaktive PDF eingebettet. Tabellen in App und PDF
 * entstehen damit garantiert aus derselben Logik.
 *
 * Rohergebnis (flache Liste, null = leer):
 *   goals: [heim, gast, entscheidHeim, entscheidGast]   Entscheid nur in der Finalrunde
 *   sets:  [s1h, s1g, s2h, s2g, s3h, s3g, ...]
 *   agg:   [spieleH, spieleG, saetzeH, saetzeG, punkteH, punkteG]
 *
 * Wertungskonfiguration sc:
 *   { type, win, draw, loss, allowDraw, setsToWin, ratio, tb: [Kriterien] }
 */

export function jtNum(v) {
  return typeof v === 'number' && v === v && v >= 0 ? v : null;
}

export function jtSign(x) {
  return x > 0 ? 1 : x < 0 ? -1 : 0;
}

/** Anzahl der Zählebenen je Ergebnisart. */
export function jtLevels(sc) {
  return sc.type === 'sets' ? 2 : sc.type === 'agg' ? 3 : 1;
}

/**
 * Prüft und normalisiert ein Rohergebnis.
 * Rückgabe null = unvollständig oder nicht wertbar, sonst
 * { lv: [[für, gegen], ...], out: 1 | 0 | -1 } aus Sicht des erstgenannten Teams.
 */
export function jtNorm(sc, raw, ko) {
  var r = raw || [];
  var out, i, x, y;
  if (sc.type === 'sets') {
    var max = sc.setsToWin * 2 - 1;
    var sa = 0, sb = 0, pa = 0, pb = 0;
    for (i = 0; i < max; i++) {
      if (sa >= sc.setsToWin || sb >= sc.setsToWin) break;
      x = jtNum(r[i * 2]);
      y = jtNum(r[i * 2 + 1]);
      if (x === null || y === null || x === y) continue;
      pa += x;
      pb += y;
      if (x > y) sa++; else sb++;
    }
    if (sa < sc.setsToWin && sb < sc.setsToWin) return null;
    return { lv: [[sa, sb], [pa, pb]], out: sa > sb ? 1 : -1 };
  }
  x = jtNum(r[0]);
  y = jtNum(r[1]);
  if (x === null || y === null) return null;
  out = jtSign(x - y);
  if (sc.type === 'agg') {
    if (out === 0 && (ko || !sc.allowDraw)) return null;
    return {
      lv: [[x, y], [jtNum(r[2]) || 0, jtNum(r[3]) || 0], [jtNum(r[4]) || 0, jtNum(r[5]) || 0]],
      out: out
    };
  }
  if (out === 0) {
    if (ko) {
      var dx = jtNum(r[2]), dy = jtNum(r[3]);
      if (dx === null || dy === null || dx === dy) return null;
      out = jtSign(dx - dy);
    } else if (!sc.allowDraw) {
      return null;
    }
  }
  return { lv: [[x, y]], out: out };
}

/** Summen je Team über die Spiele, an denen beide Gegner zur Teamliste gehören. */
export function jtStats(sc, teams, played) {
  var st = {}, i, k, m, A, B;
  for (i = 0; i < teams.length; i++) {
    st[teams[i]] = { t: teams[i], sp: 0, w: 0, d: 0, l: 0, pts: 0, pa: 0, f: [0, 0, 0], a: [0, 0, 0] };
  }
  for (i = 0; i < played.length; i++) {
    m = played[i];
    A = st[m.a];
    B = st[m.b];
    if (!A || !B) continue;
    A.sp++;
    B.sp++;
    for (k = 0; k < m.lv.length; k++) {
      A.f[k] += m.lv[k][0];
      A.a[k] += m.lv[k][1];
      B.f[k] += m.lv[k][1];
      B.a[k] += m.lv[k][0];
    }
    if (m.out > 0) {
      A.w++; B.l++;
      A.pts += sc.win; A.pa += sc.loss;
      B.pts += sc.loss; B.pa += sc.win;
    } else if (m.out < 0) {
      B.w++; A.l++;
      B.pts += sc.win; B.pa += sc.loss;
      A.pts += sc.loss; A.pa += sc.win;
    } else {
      A.d++; B.d++;
      A.pts += sc.draw; A.pa += sc.draw;
      B.pts += sc.draw; B.pa += sc.draw;
    }
  }
  return st;
}

/** Wert eines Kriteriums; größer = besser. s: alle Spiele, h: direkter Vergleich. */
export function jtCrit(key, s, h, man) {
  var n;
  if (key === 'pts') return s.pts;
  if (key === 'fewer') return -s.sp;
  if (key === 'wins') return s.w;
  if (key === 'h2hPts') return h.pts;
  if (key === 'bbConc') {
    n = s.f[0] - s.a[0];
    return n > 0 ? -s.a[0] : n < 0 ? s.f[0] : 0;
  }
  if (key === 'manual') return man > 0 ? -man : -9999;
  var lvl = Number(key.charAt(key.length - 1));
  var base = key.substring(0, key.length - 1);
  if (base === 'diff') return s.f[lvl] - s.a[lvl];
  if (base === 'for') return s.f[lvl];
  if (base === 'quot') return s.a[lvl] > 0 ? s.f[lvl] / s.a[lvl] : s.f[lvl] > 0 ? 1e9 : 0;
  if (base === 'h2hDiff') return h.f[lvl] - h.a[lvl];
  if (base === 'h2hFor') return h.f[lvl];
  return 0;
}

/**
 * Rangfolge einer Staffel.
 * Die Kriterien werden der Reihe nach angewandt; jedes teilt nur die Teams weiter auf,
 * die nach allen vorherigen Kriterien gleichauf liegen. Kriterien des direkten Vergleichs
 * rechnen ausschließlich mit den Spielen dieser gleichauf liegenden Teams untereinander.
 *
 * Zeile: { t, sp, w, d, l, pts, pa, f[], a[], rank, tied, dec }
 *   tied = nach allen Kriterien nicht entscheidbar (Entscheid der Turnierleitung nötig)
 *   dec  = Index des Kriteriums, das diese Platzierung zuletzt getrennt hat (-1 = keins)
 */
export function jtRank(sc, teams, played, manual) {
  var all = jtStats(sc, teams, played);
  var pos = {}, i;
  for (i = 0; i < teams.length; i++) pos[teams[i]] = i;
  var buckets = [{ m: teams.slice(), c: -1 }];
  var ci, bi, key, next, b, h, vals, order, cur, t;

  for (ci = 0; ci < sc.tb.length; ci++) {
    key = sc.tb[ci];
    next = [];
    for (bi = 0; bi < buckets.length; bi++) {
      b = buckets[bi];
      if (b.m.length < 2) { next.push(b); continue; }
      h = key.indexOf('h2h') === 0 ? jtStats(sc, b.m, played) : all;
      vals = {};
      for (i = 0; i < b.m.length; i++) {
        t = b.m[i];
        vals[t] = jtCrit(key, all[t], h[t], manual ? manual[t] : 0);
      }
      order = b.m.slice();
      order.sort(jtCmp(vals, pos));
      cur = [order[0]];
      var parts = [];
      for (i = 1; i < order.length; i++) {
        if (Math.abs(vals[order[i]] - vals[order[i - 1]]) > 1e-9) { parts.push(cur); cur = []; }
        cur.push(order[i]);
      }
      parts.push(cur);
      for (i = 0; i < parts.length; i++) {
        next.push({ m: parts[i], c: parts.length > 1 ? ci : b.c });
      }
    }
    buckets = next;
  }

  var rows = [], place = 1, row;
  for (bi = 0; bi < buckets.length; bi++) {
    b = buckets[bi];
    b.m.sort(jtCmp({}, pos));
    for (i = 0; i < b.m.length; i++) {
      row = all[b.m[i]];
      row.rank = place;
      row.tied = b.m.length > 1;
      row.dec = b.c;
      rows.push(row);
    }
    place += b.m.length;
  }
  return rows;
}

export function jtCmp(vals, pos) {
  return function (x, y) {
    var d = (vals[y] || 0) - (vals[x] || 0);
    if (Math.abs(d) > 1e-9) return d > 0 ? 1 : -1;
    return pos[x] - pos[y];
  };
}

/**
 * Wertet ein ganzes Turnier aus.
 * T: { sc, tn: [Teamnamen], gn: [Staffelnamen], groups: [[Teamindex]],
 *      gm: [{k, g, a, b}], ko: [{id, k, n, a, b}], places: [{p, ref}] }
 * getRaw(k) liefert das Rohergebnis zu einem Spielschlüssel.
 */
export function jtResolve(T, getRaw, manual) {
  var res = { tables: [], done: [], ko: {}, places: [], played: 0, total: T.gm.length + T.ko.length };
  var g, i, m, n, by = [], cnt = [];
  for (g = 0; g < T.groups.length; g++) { by.push([]); cnt.push(0); }
  for (i = 0; i < T.gm.length; i++) {
    m = T.gm[i];
    cnt[m.g]++;
    n = jtNorm(T.sc, getRaw(m.k), false);
    if (n) {
      by[m.g].push({ a: m.a, b: m.b, lv: n.lv, out: n.out });
      res.played++;
    }
  }
  for (g = 0; g < T.groups.length; g++) {
    res.tables.push(jtRank(T.sc, T.groups[g], by[g], manual));
    res.done.push(by[g].length === cnt[g]);
  }
  for (i = 0; i < T.ko.length; i++) {
    m = T.ko[i];
    var a = jtRef(res, m.a), b = jtRef(res, m.b), w = -1, l = -1;
    n = a >= 0 && b >= 0 ? jtNorm(T.sc, getRaw(m.k), true) : null;
    if (n) {
      w = n.out > 0 ? a : b;
      l = n.out > 0 ? b : a;
      res.played++;
    }
    res.ko[m.id] = { a: a, b: b, w: w, l: l };
  }
  for (i = 0; i < T.places.length; i++) {
    res.places.push({ p: T.places[i].p, t: jtRef(res, T.places[i].ref) });
  }
  return res;
}

/** Löst einen Verweis auf ("G0.1", "W:SF1", "L:SF1"); -1 = noch offen. */
export function jtRef(res, r) {
  var k = r.charAt(0);
  if (k === 'G') {
    var p = r.substring(1).split('.');
    var gi = Number(p[0]);
    if (!res.done[gi]) return -1;
    var row = res.tables[gi][Number(p[1]) - 1];
    if (!row || row.tied) return -1;
    return row.t;
  }
  var e = res.ko[r.substring(2)];
  if (!e) return -1;
  return k === 'W' ? e.w : e.l;
}

/** Platzhaltertext für einen noch offenen Teilnehmer. */
export function jtRefLabel(T, r) {
  var k = r.charAt(0), i;
  if (k === 'G') {
    var p = r.substring(1).split('.');
    return p[1] + '. ' + T.gn[Number(p[0])];
  }
  var id = r.substring(2);
  for (i = 0; i < T.ko.length; i++) {
    if (T.ko[i].id === id) return (k === 'W' ? 'Sieger ' : 'Verlierer ') + T.ko[i].n;
  }
  return r;
}

export function jtSigned(n) {
  return n > 0 ? '+' + n : '' + n;
}

/**
 * Alle berechneten Anzeigewerte eines Turniers als Schlüssel -> Text.
 *   <prefix>g<g>r<zeile>_<spalte>   Tabellenzellen (rk, nm, sp, w, d, l, v0.., d0.., pts)
 *   <prefix>k<koId>_a / _b          Teilnehmer der Finalrundenspiele
 *   <prefix>p<index>                Endplatzierung
 */
export function jtCells(T, res, prefix) {
  var c = {}, g, i, k, row, p, any, m, e;
  var nl = jtLevels(T.sc);
  for (g = 0; g < res.tables.length; g++) {
    any = false;
    for (i = 0; i < res.tables[g].length; i++) if (res.tables[g][i].sp > 0) any = true;
    for (i = 0; i < res.tables[g].length; i++) {
      row = res.tables[g][i];
      p = prefix + 'g' + g + 'r' + i + '_';
      c[p + 'rk'] = any ? row.rank + '.' + (row.tied && res.done[g] ? '*' : '') : '';
      c[p + 'nm'] = T.tn[row.t];
      c[p + 'sp'] = '' + row.sp;
      c[p + 'w'] = '' + row.w;
      c[p + 'd'] = '' + row.d;
      c[p + 'l'] = '' + row.l;
      for (k = 0; k < nl; k++) {
        c[p + 'v' + k] = row.f[k] + ':' + row.a[k];
        c[p + 'd' + k] = jtSigned(row.f[k] - row.a[k]);
      }
      c[p + 'pts'] = T.sc.ratio ? row.pts + ':' + row.pa : '' + row.pts;
    }
  }
  for (i = 0; i < T.ko.length; i++) {
    m = T.ko[i];
    e = res.ko[m.id];
    c[prefix + 'k' + m.id + '_a'] = e.a >= 0 ? T.tn[e.a] : jtRefLabel(T, m.a);
    c[prefix + 'k' + m.id + '_b'] = e.b >= 0 ? T.tn[e.b] : jtRefLabel(T, m.b);
  }
  for (i = 0; i < res.places.length; i++) {
    c[prefix + 'p' + i] = res.places[i].t >= 0 ? T.tn[res.places[i].t] : '';
  }
  return c;
}
