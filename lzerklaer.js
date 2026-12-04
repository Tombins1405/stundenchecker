/* Lohnzettel erklären: findet bekannte Begriffe auf dem eingelesenen Lohnzettel (mit Position auf der Seite),
   holt die Zahlen dazu und liefert Erklärung, Rechengang und Vergleich. Alles läuft nur auf dem Gerät.
   Texte sind deutsch und werden in der App über die Übersetzung geschickt (t(text, [werte])).
   Rechtsstand 2026, Quellen stehen bei jedem Eintrag. */
(function (root) {
  'use strict';
  function norm(s) { return String(s || '').toLowerCase().replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 'ss').replace(/[.:]/g, '').replace(/\s+/g, ' ').trim(); }
  var NUM = /^[-−–+]?\s?\d{1,3}(?:[ . ]\d{3})*,\d{1,5}-?$|^[-−–+]?\d+,\d{1,5}-?$|^[-−–+]?\d+-?$/;
  function zahl(s) { s = String(s).replace(/ /g, ' ').trim(); var neg = /^[-−–]/.test(s) || /-$/.test(s); s = s.replace(/[-−–+]/g, '').replace(/[ .]/g, '').replace(',', '.'); var v = parseFloat(s); return isNaN(v) ? null : (neg ? -v : v); }
  function istZahl(s) { return NUM.test(String(s).replace(/ /g, ' ').trim()); }
  function istEinheit(s) { return /^(h|std\.?|stunden|%|€|eur|arbeitstage|at|tage?|kt)$/i.test(String(s).trim()); }
  function r2(v) { return Math.round(v * 100) / 100; }
  // Zahlen und Einheiten aus einem Text holen. rest = übriger Text (dann ist es keine reine Zahlen-Zelle)
  var TOK = /[-−–+]?\d{1,3}(?:[ .\u00a0]\d{3})+,\d{1,5}-?|[-−–+]?\d+,\d{1,5}-?|[-−–+]?\d+-?/g;
  function zerlege(s) {
    s = String(s || '').replace(/\u00a0/g, ' '); var vals = [], einh = [], rest = s.replace(TOK, function (m) { vals.push(zahl(m)); return ' '; });
    rest = rest.replace(/\b(h|std\.?|stunden|arbeitstage|tage?|at)\b|%|€|eur\b/gi, function (m) { einh.push(m); return ' '; }).replace(/[\s()]+/g, '').trim();
    return { vals: vals, einh: einh, rest: rest };
  }

  // Begriffe. Reihenfolge zählt: das Genauere zuerst. q = Quelle.
  var B = [
    { id: 'ueZ', re: /(uberst\w*|ust|mehrarbeit)\s*(\d+\s*%|zuschl|zs\b)|zuschlag\w*\s*(uberst|ust)|68\s*\(?\s*2|^(50|100)\s*%/, titel: 'Überstundenzuschlag',
      t: ['Aufschlag auf deinen Stundenlohn für jede Überstunde. Laut Arbeitszeitgesetz sind das mindestens 50 %.', 'Steuerfrei sind 2026 die Zuschläge für die ersten 15 Überstunden im Monat, höchstens 170 €. Der Rest wird normal versteuert. Deshalb stehen die Zuschläge oft in zwei Zeilen.'],
      q: '§ 10 Arbeitszeitgesetz, § 68 Abs. 2 und § 124b Z 440 EStG', calc: 'mal', vgl: null },
    { id: 'ftArb', re: /feiertagsarbeit/, titel: 'Feiertagsarbeit',
      t: ['Bezahlung für Arbeit an einem Feiertag, zusätzlich zum Feiertagsentgelt.', 'Zusammen mit Schmutz-, Erschwernis- und Gefahrenzulagen sowie Sonntags-, Feiertags- und Nachtzuschlägen sind bis 400 € im Monat steuerfrei.'],
      q: '§ 9 Abs. 5 Arbeitsruhegesetz, § 68 Abs. 1 EStG', calc: 'mal' },
    { id: 'ueG', re: /^(uberst\w*|ust|mehrarbeit|mehrstunden)\b/, titel: 'Überstunden',
      t: ['Die Überstunden selbst, bezahlt mit deinem normalen Stundenlohn. Der Aufschlag dafür steht in einer eigenen Zeile.'], q: '§ 10 Arbeitszeitgesetz', calc: 'mal', vgl: 'ueber' },
    { id: 'zaVer', re: /veranderung/, titel: 'Veränderung im Monat',
      t: ['Wie sich das Konto in diesem Monat verändert hat. Plus heißt: dazugekommen. Minus heißt: genommen oder ausbezahlt.'], calc: 'wert' },
    { id: 'stand', re: /^(anfangsstand|anfangssaldo|vortrag|ubertrag)/, titel: 'Anfangsstand',
      t: ['Stand des Kontos am Monatsanfang, also der Übertrag vom Vormonat.'], calc: 'wert' },
    { id: 'saldo', re: /^(end\s*-?\s*saldo|endstand|saldo|stand monatsende|resturlaub)/, titel: 'End-Saldo',
      t: ['Stand des Kontos am Monatsende, also was nach diesem Monat übrig ist.'], calc: 'saldo' },
    { id: 'uAnspr', re: /urlaubsanspruch|anspruch/, titel: 'Urlaubsanspruch',
      t: ['Neuer Urlaub, der in diesem Monat dazukommt. Bei 5 Wochen im Jahr sind das bei einer 5-Tage-Woche 25 Arbeitstage, also 25 ÷ 12 = 2,08 Tage pro Monat.'], q: '§ 2 Urlaubsgesetz', calc: 'wert' },
    { id: 'uVerbr', re: /verbrauch/, titel: 'Urlaubsverbrauch', t: ['Urlaubstage, die du in diesem Monat genommen hast.'], calc: 'wert' },
    { id: 'zaKopf', re: /^zeitausgleich$/, titel: 'Zeitausgleich-Konto',
      t: ['Hier stehen Stunden, die du nicht ausbezahlt bekommst, sondern später als Freizeit nimmst. Die App vergleicht das mit deiner Aufzeichnung.'], calc: null },
    { id: 'uKopf', re: /^urlaub$/, titel: 'Urlaubskonto', t: ['Dein Urlaub in Arbeitstagen: was du hattest, was dazukam, was du genommen hast und was übrig ist.'], q: '§ 2 Urlaubsgesetz', calc: null },
    { id: 'sonder', re: /urlaubszuschuss|urlaubsbeihilfe|urlaubsgeld|weihnachtsrem\w*|weihnachtsgeld|weihnachtszuwendung|^1[34]\s?\w*\s?(gehalt|bezug|monatsgehalt)|sonderzahlung/, titel: 'Sonderzahlung',
      t: ['Urlaubszuschuss und Weihnachtsremuneration (13. und 14. Gehalt) gibt es nicht per Gesetz, sondern laut Kollektivvertrag oder Arbeitsvertrag.', 'Sie werden günstiger besteuert: die ersten 620 € sind steuerfrei, darüber 6 %, solange sie im Jahressechstel bleiben.'],
      q: '§ 67 Abs. 1 EStG', calc: 'sonder' },
    { id: 'lohn', re: /^(lohn|grundlohn|stundenlohn|normalstunden|normallohn|monatslohn|gehalt|grundgehalt|monatsgehalt|regielohn|zeitlohn)$|^lohn(?=\s|$)/, titel: 'Lohn',
      t: ['Deine bezahlten Normalstunden mal deinem Stundenlohn.'], calc: 'mal', vgl: 'lohn' },
    { id: 'feiertag', re: /^feiertag\w*/, titel: 'Feiertagsentgelt',
      t: ['Bezahlung für Feiertage, an denen du frei hast. Du bekommst so viel, wie wenn du gearbeitet hättest. Deshalb kann der Stundensatz höher sein als dein normaler Lohn.'], q: '§ 9 Abs. 1 Arbeitsruhegesetz', calc: 'mal', vgl: 'feiertag' },
    { id: 'urlaubE', re: /^urlaub\w*(entgelt|lohn|std|stunden)|^urlaubsentg/, titel: 'Urlaubsentgelt',
      t: ['Bezahlung für deine Urlaubstage. Du bekommst so viel, wie wenn du gearbeitet hättest. Regelmäßige Überstunden zählen dazu, deshalb ist der Stundensatz oft höher als dein normaler Lohn.'], q: '§ 6 Urlaubsgesetz', calc: 'mal', vgl: 'urlaub' },
    { id: 'krank', re: /krank|entgeltfortz/, titel: 'Krankenentgelt',
      t: ['Bezahlung im Krankenstand. Wie lange voll bezahlt wird, hängt davon ab, wie lange du schon in der Firma bist.'], q: '§ 2 Entgeltfortzahlungsgesetz', calc: 'mal', vgl: 'krank' },
    { id: 'diaet', re: /diaten|taggeld|tagesgeld|aufwandsentsch\w*|reisekost\w*|nachtigung|verpflegung/, titel: 'Diäten (Tagesgeld)',
      t: ['Ersatz für Mehrkosten unterwegs, zum Beispiel fürs Essen. Das ist kein Lohn: bis zu den gesetzlichen Grenzen ist es steuer- und sozialversicherungsfrei. Deshalb steht es meist extra neben dem Brutto.', 'Wie viel dir zusteht, regelt dein Kollektivvertrag.'],
      q: '§ 26 Z 4 und § 3 Abs. 1 Z 16b EStG', calc: 'mal', vgl: 'dStd' },
    { id: 'svBem', re: /bem\w*\s*-?\s*sv|sv\s*-?\s*bem\w*|beitragsgrundlage/, titel: 'Bemessung Sozialversicherung',
      t: ['Der Betrag, von dem die Sozialversicherung berechnet wird. „lfd.“ heißt laufender Lohn, „SZ“ heißt Sonderzahlungen.'], calc: 'wert' },
    { id: 'lstBem', re: /bem\w*\s*-?\s*lst|lst\s*-?\s*bem\w*|bemessung\w*\s*lohnsteuer/, titel: 'Bemessung Lohnsteuer',
      t: ['Der Betrag, von dem die Lohnsteuer berechnet wird: Brutto minus Sozialversicherung und steuerfreie Teile.'], calc: 'wert' },
    { id: 'sv', re: /^sv\b|sozialvers\w*|sv-?beitrag|dn-?anteil/, titel: 'Sozialversicherung',
      t: ['Dein Anteil an Kranken-, Pensions- und Arbeitslosenversicherung, dazu Arbeiterkammerumlage und Wohnbauförderung. Beim laufenden Lohn sind das normal 18,07 %.', 'Bei kleinerem Einkommen ist der Anteil für die Arbeitslosenversicherung geringer. 2026: bis 2.225 € 0 %, bis 2.427 € 1 %, bis 2.630 € 2 %, darüber 2,95 %.', 'Bei Sonderzahlungen fallen Arbeiterkammerumlage und Wohnbauförderung weg, dort sind es normal 17,07 %.'],
      q: 'WKO Beitragswesen 2026, § 2a Arbeitsmarktpolitik-Finanzierungsgesetz', calc: 'sv' },
    { id: 'lst', re: /lohnsteuer|^lst\b/, titel: 'Lohnsteuer',
      t: ['Steuer auf deinen Lohn. Der laufende Lohn wird nach dem Steuertarif besteuert, abzüglich Absetzbeträgen.', 'Sonderzahlungen: nach Abzug der Sozialversicherung sind die ersten 620 € steuerfrei, darüber 6 %.'], q: '§ 33 und § 67 EStG', calc: 'lst' },
    { id: 'brutto', re: /^brutto|bruttobez\w*|gesamtbrutto|summe brutto/, titel: 'Brutto',
      t: ['Alles, was du in diesem Monat verdient hast, vor allen Abzügen. Diäten und andere steuerfreie Ersätze stehen meist extra.'], calc: 'brutto' },
    { id: 'netto', re: /^netto|nettobez\w*|nettolohn/, titel: 'Netto', t: ['Brutto minus Sozialversicherung und Lohnsteuer.'], calc: 'wert' },
    { id: 'ausz', re: /auszahlung|uberweis\w*/, titel: 'Auszahlung', t: ['Was auf dein Konto kommt: Netto plus steuerfreie Ersätze wie Diäten, minus sonstige Abzüge wie e-card, Vorschuss oder Gewerkschaftsbeitrag.'], calc: 'wert' },
    { id: 'ecard', re: /service-?\s?entgelt|e-?\s?card/, titel: 'Service-Entgelt e-card', t: ['Gebühr für deine e-card. Sie wird jedes Jahr im November für das nächste Jahr vom Lohn abgezogen.'], q: '§ 31c ASVG', calc: 'wert' },
    { id: 'bvk', re: /bv-?\s?kasse|bvk|mitarbeitervorsorge|vorsorgekasse/, titel: 'Vorsorgekasse (Abfertigung neu)', t: ['Die Firma zahlt zusätzlich 1,53 % deines Bruttos in deine Vorsorgekasse. Das wird dir nicht abgezogen.'], q: '§ 6 Betriebliches Mitarbeiter- und Selbständigenvorsorgegesetz', calc: 'wert' },
    { id: 'gew', re: /gewerkschaft|ogb/, titel: 'Gewerkschaftsbeitrag', t: ['Nur wenn du Mitglied bist und der Abzug vom Lohn vereinbart ist. Dann senkt er schon hier deine Lohnsteuer.'], q: '§ 16 Abs. 1 Z 3 und § 62 EStG', calc: 'wert' },
    { id: 'pend', re: /pendler/, titel: 'Pendlerpauschale und Pendlereuro', t: ['Sie senken deine Lohnsteuer, wenn du sie bei der Firma beantragt hast (Formular L 34 EDV). Sie erhöhen nicht das Brutto.'], q: '§ 16 Abs. 1 Z 6 und § 33 Abs. 5 EStG', calc: 'wert' },
    { id: 'fabo', re: /familienbonus|fabo/, titel: 'Familienbonus Plus', t: ['Senkt deine Lohnsteuer für Kinder, wenn du ihn bei der Firma beantragt hast (Formular E 30).'], q: '§ 33 Abs. 3a EStG', calc: 'wert' },
    { id: 'sechstel', re: /sechstel/, titel: 'Jahressechstel', t: ['Grenze für die günstige Besteuerung der Sonderzahlungen: ein Sechstel deiner laufenden Bezüge im Jahr. Was darüber liegt, wird normal versteuert.'], q: '§ 67 Abs. 2 EStG', calc: 'wert' },
    { id: 'einst', re: /besch\w*\s*als|tarifgruppe|lohngruppe|lohnkategorie|verwendungsgruppe|beschaftigungsgruppe|einstufung/, titel: 'Einstufung', t: ['Deine Einstufung im Kollektivvertrag. Sie bestimmt deinen Mindestlohn.'], calc: 'einst' },
    { id: 'akonto', re: /akonto|vorschuss|anzahlung/, titel: 'Vorschuss', t: ['Wurde dir schon vorher ausbezahlt und wird hier abgezogen.'], calc: 'wert' },
    { id: 'aufroll', re: /aufroll\w*|nachverrechn\w*|nachzahlung/, titel: 'Aufrollung', t: ['Nachverrechnung für einen früheren Monat. Die App rechnet sie dem richtigen Monat zu, du findest sie bei „Nachzahlungen und Korrekturen“.'], calc: 'wert' },
    { id: 'dg', re: /^(db|dz|dza|kommst)$|dienstgeberbeitrag|kommunalsteuer/, titel: 'Abgabe der Firma', t: ['Zahlt die Firma zusätzlich. Das wird dir nicht abgezogen.'], calc: 'wert' },
    { id: 'praemie', re: /pramie|zulage/, titel: 'Prämie oder Zulage', t: ['Wie vereinbart, laut Vertrag oder Kollektivvertrag. Prüfe, ob Menge und Satz zu deiner Aufzeichnung passen.'], calc: 'mal' }
  ];

  function zeilen(zellen) { // Zellen je Seite in Zeilen gruppieren (gleiche Höhe)
    var rows = [];
    zellen.forEach(function (c, i) {
      var cy = (c.y0 + c.y1) / 2, hh = Math.max(0.004, (c.y1 - c.y0) * 0.6);
      var r = rows.filter(function (q) { return q.p === c.p && Math.abs(q.cy - cy) < hh; })[0];
      if (!r) { r = { p: c.p, cy: cy, c: [] }; rows.push(r); } r.c.push(i);
    });
    rows.forEach(function (r) { r.c.sort(function (a, b) { return zellen[a].x0 - zellen[b].x0; }); });
    rows.sort(function (a, b) { return a.p - b.p || a.cy - b.cy; });
    return rows;
  }
  function box(zellen, ids) { var b = null; ids.forEach(function (i) { var c = zellen[i]; if (!b) b = { p: c.p, x0: c.x0, y0: c.y0, x1: c.x1, y1: c.y1 }; else { b.x0 = Math.min(b.x0, c.x0); b.y0 = Math.min(b.y0, c.y0); b.x1 = Math.max(b.x1, c.x1); b.y1 = Math.max(b.y1, c.y1); } }); return b; }
  // Begriff in einer Zelle? Zahlen am Ende der Zelle („Lohn 168,00“) werden abgetrennt.
  function treffer(txt) {
    var lab = String(txt).replace(/\s[-−–+]?\d[\d .,]*-?\s*(h|%|€|std\.?)?\s*$/i, '').trim(), n = norm(lab); if (n.length < 2 || istZahl(lab) || /abrechnung|lohnzettel|gehaltszettel|seite \d/.test(n)) return null;
    for (var i = 0; i < B.length; i++) if (B[i].re.test(n)) return { b: B[i], lab: lab };
    return null;
  }
  // Werte zum Begriff: rechts daneben in derselben Zeile, sonst direkt darunter (Tabelle mit Spaltenköpfen)
  function werte(zellen, rows, ri, pos, eigen) {
    var r = rows[ri], ids = [], vals = [], einh = [], j;
    var z0 = zerlege(String(zellen[r.c[pos]].s).slice(eigen.length)); if (!z0.rest) { vals = vals.concat(z0.vals); einh = einh.concat(z0.einh); }
    for (j = pos + 1; j < r.c.length; j++) {
      var z = zerlege(zellen[r.c[j]].s); if (z.rest) break;
      vals = vals.concat(z.vals); einh = einh.concat(z.einh); ids.push(r.c[j]);
    }
    if (vals.length) return { v: vals, ids: ids, einh: einh };
    // darunter: nächste Zeile derselben Seite, Zahl mit überlappender Breite
    var c0 = zellen[r.c[pos]], n = rows[ri + 1];
    if (n && n.p === r.p && n.cy - r.cy < (c0.y1 - c0.y0) * 3.2) {
      var best = null, bd = 9;
      n.c.forEach(function (k) { var c = zellen[k], zz = zerlege(c.s); if (zz.rest || zz.vals.length !== 1) return; var ov = Math.min(c.x1, c0.x1) - Math.max(c.x0, c0.x0), mid = Math.abs((c.x0 + c.x1) / 2 - (c0.x0 + c0.x1) / 2); if (ov > -0.01 && mid < bd) { bd = mid; best = k; } });
      if (best !== null) return { v: zerlege(zellen[best].s).vals, ids: [best], einh: [], unten: true };
    }
    return { v: [], ids: [], einh: einh };
  }
  var art = function (n) { return /urlaub/.test(n) ? 'urlaub' : /weihnacht/.test(n) ? 'weihnacht' : /^13/.test(n) ? '13' : /^14/.test(n) ? '14' : null; };

  // Hauptfunktion. ctx: { t(text, werte) übersetzt, eur(v), fh(v), app: {lohn, ueber, dStd, …} Stunden laut Aufzeichnung,
  //   stundenlohn, kvStd, kvDiaet, kvName, sonderKv: {urlaub, weihnacht}, brutto: { aufz, sonder } }
  function finde(zellen, ctx) {
    ctx = ctx || {}; var t = ctx.t || function (s, w) { return String(s).replace(/\{(\d)\}/g, function (m, i) { return w && w[i] != null ? w[i] : m; }); };
    var eur = ctx.eur || function (v) { return '€ ' + r2(v).toFixed(2).replace('.', ','); }, fz = ctx.fz || function (v) { return String(r2(v)).replace('.', ','); };
    var rows = zeilen(zellen || []), out = [], benutzt = {};
    rows.forEach(function (r, ri) {
      r.c.forEach(function (ci, pos) {
        if (benutzt[ci]) return; var c = zellen[ci], h = treffer(c.s); if (!h) return;
        var w = werte(zellen, rows, ri, pos, h.lab); benutzt[ci] = 1; w.ids.forEach(function (k) { benutzt[k] = 1; });
        out.push({ b: h.b, lab: h.lab, n: norm(h.lab), v: w.v, einh: w.einh, unten: !!w.unten, box: box(zellen, [ci]), wbox: w.ids.length ? box(zellen, w.ids) : null, cy: r.cy, x0: c.x0, x1: c.x1, p: r.p });
      });
    });
    // Konten (Zeitausgleich, Urlaub): Anfangsstand + Veränderung = End-Saldo in derselben Spalte prüfen
    function nahOben(m, id) { var best = null; out.forEach(function (o) { if (o.b.id === id && o.p === m.p && o.cy < m.cy && Math.abs(o.x0 - m.x0) < 0.08 && (!best || o.cy > best.cy)) best = o; }); return best; }
    function nahZeile(m, id, filt) { var best = null; out.forEach(function (o) { if (o.b.id === id && o.p === m.p && Math.abs(o.cy - m.cy) < 0.004 && (!filt || filt(o))) best = o; }); return best; }
    var res = [];
    var mehr = function (a, b) { return a > b + 0.005 ? 1 : a < b - 0.005 ? -1 : 0; };
    out.forEach(function (m, i) {
      var b = m.b, v = m.v, txt = [], rg = [], vg = [], ok = null;
      b.t.forEach(function (s) { txt.push(t(s)); });
      var einh = m.einh.join(' ').toLowerCase(), stdE = /h|std/.test(einh), tageE = /tag|at/.test(einh) || /arbeitstag/.test(m.n);
      if (b.calc === 'mal' && v.length >= 3) {
        var me = v[0], sa = v[v.length - 2], be = v[v.length - 1];
        if (me && sa) { var pr = r2(me * sa); ok = Math.abs(pr - be) <= 0.03; rg.push(t('{0} × {1} = {2}', [fz(me) + (stdE || b.vgl ? ' h' : ''), eur(sa), eur(pr)]) + ' ' + (ok ? t('✓ stimmt') : t('auf dem Lohnzettel {0}', [eur(be)]))); }
        if (b.id === 'ueZ' && ctx.stundenlohn && sa) { var pz = Math.round(sa / ctx.stundenlohn * 100); if (pz > 0 && pz <= 200) rg.push(t('Zuschlag je Stunde {0} = {1} % von deinem Stundenlohn {2}', [eur(sa), pz, eur(ctx.stundenlohn)])); }
      } else if (b.calc === 'mal' && v.length === 2) { rg.push(t('{0} × {1}', [fz(v[0]) + (stdE ? ' h' : ''), eur(v[1])])); }
      if (b.vgl && ctx.app && ctx.app[b.vgl] != null && v.length) {
        var ist = v[0], ap = ctx.app[b.vgl], d = mehr(ist, ap);
        vg.push(t('Deine Aufzeichnung: {0} h, Lohnzettel: {1} h', [fz(ap), fz(ist)]) + ' · ' + (d === 0 ? t('✓ gleich') : d > 0 ? t('Lohnzettel hat {0} h mehr', [fz(r2(ist - ap))]) : t('Lohnzettel hat {0} h weniger', [fz(r2(ap - ist))])));
      }
      if (b.id === 'lohn' && ctx.kvStd && v.length >= 2) { var sl = v[v.length - 2]; vg.push(t('Kollektivvertrag mindestens {0} je Stunde, du bekommst {1}', [eur(ctx.kvStd), eur(sl)]) + ' · ' + (sl >= ctx.kvStd - 0.005 ? t('✓ passt') : t('zu wenig'))); if (sl < ctx.kvStd - 0.005) ok = false; }
      if (b.id === 'diaet' && ctx.kvDiaet && v.length >= 2) { var ds = v[v.length - 2]; vg.push(t('Kollektivvertrag: {0} je Stunde, auf dem Lohnzettel {1}', [eur(ctx.kvDiaet), eur(ds)]) + ' · ' + (ds >= ctx.kvDiaet - 0.005 ? t('✓ passt') : t('zu wenig'))); if (ctx.kvDiaetText) txt.push(t(ctx.kvDiaetText)); }
      if (b.calc === 'saldo' && v.length) {
        var an = nahOben(m, 'stand'), ve = nahOben(m, 'zaVer'), ua = nahOben(m, 'uAnspr'), uv = nahOben(m, 'uVerbr');
        if (an && an.v.length && !ve && ua && ua.v.length) { // Urlaub: Anfangsstand + Anspruch − Verbrauch
          var ver = uv && uv.v.length ? Math.abs(uv.v[0]) : 0, su2 = r2(an.v[0] + ua.v[0] - ver); ok = Math.abs(su2 - v[0]) < 0.01;
          rg.push((ver ? t('{0} + {1} − {2} = {3}', [fz(an.v[0]), fz(ua.v[0]), fz(ver), fz(su2)]) : t('{0} + {1} = {2}', [fz(an.v[0]), fz(ua.v[0]), fz(su2)])) + ' ' + (ok ? t('✓ stimmt') : t('auf dem Lohnzettel {0}', [fz(v[0])])));
          txt.push(t('Beim Urlaub: Arbeitstage, die du noch frei nehmen kannst.'));
        }
        if (an && ve && an.v.length && ve.v.length) { var su = r2(an.v[0] + ve.v[0]); ok = Math.abs(su - v[0]) < 0.01; rg.push(t('{0} + ({1}) = {2}', [fz(an.v[0]), fz(ve.v[0]), fz(su)]) + ' ' + (ok ? t('✓ stimmt') : t('auf dem Lohnzettel {0}', [fz(v[0])]))); }
        if (stdE || /zeit/.test(m.n)) txt.push(t('Beim Zeitausgleich: Stunden, die du noch als Freizeit nehmen kannst. Ein Minus heißt, du hast mehr genommen als angespart.'));
      }
      if (b.id === 'zaVer' && v.length) rg.push(v[0] < 0 ? t('Minus {0}: in diesem Monat weniger auf dem Konto', [fz(-v[0])]) : t('Plus {0}: in diesem Monat dazugekommen', [fz(v[0])]));
      if (b.calc === 'sonder') {
        var a = art(m.n), kv = ctx.sonderKv && (a === 'urlaub' || a === '13' ? ctx.sonderKv.urlaub : a === 'weihnacht' || a === '14' ? ctx.sonderKv.weihnacht : null), be2 = v.length ? v[v.length - 1] : null;
        if (kv) {
          rg.push(t('{0} × KV-Wochenlohn {1} + 25 % = {2} für ein ganzes Jahr ({3}).', [fz(kv.wochen), eur(kv.woche), eur(kv.voll), kv.quelle]));
          if (kv.anteil < 1) rg.push(t('Anteilig {0} % (vom Eintritt bis zum Stichtag {1}) = {2}', [fz(Math.round(kv.anteil * 1000) / 10), kv.stichtagText || kv.stichtag, eur(kv.soll)]));
          if (be2 != null) { var dk = r2(be2 - kv.soll); vg.push(t('Laut Kollektivvertrag mindestens {0}, auf dem Lohnzettel {1}', [eur(kv.soll), eur(be2)]) + ' · ' + (dk < -0.5 ? t('es fehlen {0}', [eur(-dk)]) : dk > 0.5 ? t('{0} mehr als laut Kollektivvertrag', [eur(dk)]) : t('✓ passt'))); ok = dk >= -0.5; }
        }
      }
      if (b.calc === 'sv' && v.length) {
        var sz = /sz|sonder/.test(m.n), bem = nahZeile(m, 'svBem', function (o) { return /sz|sonder/.test(o.n) === sz; }), sv = Math.abs(v[v.length - 1]);
        if (bem && bem.v.length && bem.v[0] > 0) {
          var pz2 = Math.round(sv / bem.v[0] * 10000) / 100; rg.push(t('{0} von {1} = {2} %', [eur(sv), eur(bem.v[0]), fz(pz2)]));
          var stufen = sz ? [[17.07, '2,95 %'], [16.12, '2 %'], [15.12, '1 %'], [14.12, '0 %']] : [[18.07, '2,95 %'], [17.12, '2 %'], [16.12, '1 %'], [15.12, '0 %']], hit = stufen.filter(function (s) { return Math.abs(s[0] - pz2) < 0.03; })[0];
          if (hit) { rg.push(t('Das passt genau: Arbeitslosenversicherung {0} bei diesem Betrag.', [hit[1]])); ok = true; }
        }
      }
      if (b.calc === 'lst' && v.length && /sz|sonder/.test(m.n)) { // Lohnsteuer auf Sonderzahlungen: (Sonderzahlung − SV darauf − 620 €) × 6 %
        var szs = 0; out.forEach(function (o) { if (o.b.id === 'sonder' && o.v.length) szs += o.v[o.v.length - 1]; });
        var svz = null; out.forEach(function (o) { if (o.b.id === 'sv' && /sz|sonder/.test(o.n) && o.v.length) svz = Math.abs(o.v[o.v.length - 1]); });
        if (szs > 0 && svz !== null) { var ls = r2(Math.max(0, szs - svz - 620) * 0.06), lv = Math.abs(v[v.length - 1]); ok = Math.abs(ls - lv) < 0.05; rg.push(t('({0} − {1} − 620 €) × 6 % = {2}', [eur(szs), eur(svz), eur(ls)]) + ' ' + (ok ? t('✓ stimmt') : t('auf dem Lohnzettel {0}', [eur(lv)]))); }
      }
      if (b.calc === 'brutto' && ctx.brutto && v.length) {
        var bz = ctx.brutto, sum = r2(bz.aufz + (bz.sonder || 0)), bv = v[v.length - 1];
        rg.push(bz.sonder ? t('Deine Aufzeichnung {0} + Sonderzahlungen {1} = {2}', [eur(bz.aufz), eur(bz.sonder), eur(sum)]) : t('Deine Aufzeichnung {0}', [eur(bz.aufz)]));
        var db = r2(bv - sum); vg.push(Math.abs(db) < 0.5 ? t('✓ gleich wie auf dem Lohnzettel') : t('Unterschied zum Lohnzettel: {0}', [(db > 0 ? '+' : '−') + eur(Math.abs(db))]));
      }
      if (b.calc === 'einst' && ctx.kvStd) vg.push(t('Laut deinen Einstellungen: {0}. Mindestlohn {1} je Stunde.', [ctx.kvName || '', eur(ctx.kvStd)]));
      res[i] = { id: 'm' + i, art: b.id, titel: t(b.titel), lab: m.lab, werte: v, text: txt, rechnung: rg, vergleich: vg, ok: ok, quelle: b.q || '', box: m.box, wbox: m.wbox, p: m.p };
    });
    return res;
  }
  // Für Fotos ohne Positionen: Textzeilen wie Zellen behandeln (ohne Markierung auf dem Bild)
  function ausZeilen(lines) { return (lines || []).map(function (s, i) { return { s: String(s), p: 0, x0: 0, x1: 1, y0: i / 1000, y1: i / 1000 + 0.0008 }; }); }
  var api = { finde: finde, ausZeilen: ausZeilen, BEGRIFFE: B, norm: norm };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.StundenErkl = api;
})(typeof window !== 'undefined' ? window : globalThis);
