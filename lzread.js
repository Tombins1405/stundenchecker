/* Lohnzettel lesen: alles direkt im Handy. Es wird nichts hochgeladen.
   Aus dem Text werden nur Zeilenbezeichnung und Menge in Stunden gelesen, nie Name, Adresse, Sozialversicherungsnummer oder Bankdaten. */
(function (root) {
  var MON = { 'jaenner': 1, 'januar': 1, 'februar': 2, 'maerz': 3, 'april': 4, 'mai': 5, 'juni': 6, 'juli': 7, 'august': 8, 'september': 9, 'oktober': 10, 'november': 11, 'dezember': 12 };
  function norm(s) { return String(s || '').toLowerCase().replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 'ss').replace(/[^a-z]/g, ''); }
  function normMon(s) { return String(s || '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss'); }
  // Bezeichnung -> Zeile im Lohnzettel-Abgleich. Reihenfolge zählt. null = nicht übernehmen.
  var REGELN = [
    [/telearbeit|homeoffice|^hopausch/, 'hoEuro'], // Telearbeitspauschale (Euro)
    [/feiertagsarbeit/, 'ftarbeit'],
    [/^(sonntags?|feiertags?|sonnundfeiertags?|sonnfeiertags?|sonnufeiertags?)zusch/, 'zuschlag'], // eigener Zuschlag für Sonn- und Feiertagsstunden
    [/zuschl|zusch|zuschlag/, null],
    [/lohnsteuer|sozialvers|brutto|netto|auszahlung|beitrag|kosten|sechstel|pendler|bemessung/, null],
    [/^monatlveranderung|^zeitausgleichveranderung|^zaveranderung/, 'zaKonto'], // Block „Zeitausgleich“ unten links: Veränderung des Kontos in diesem Monat
    [/urlaubsanspruch|urlaubsverbrauch|urlaubssaldo|urlaubsstand|resturlaub/, null], // Urlaubstage (Arbeitstage), keine Stunden
    [/^anfangsstand|^endsaldo|^anfangssaldo/, null], // Kontostände (Zeitausgleich und Urlaub) werden nicht als Stunden übernommen
    [/zs$/, null], // „Überstunden 50% ZS“: Zuschlag auf dieselben Stunden, zählt nicht noch einmal
    [/sonderurlaub/, 'sonder'],
    [/^uberstunden|^uberstd|^mehrarbeit|^ust/, 'ueber'],
    [/(feiertag|urlaub)\w*ds$|(feiertag|urlaub)\w*entgeltds|durchschnitt/, null], // auch „Urlaubsentgelt DS Std./3-Mo“ (Sage DPW) // „Feiertagsentgelt DS“ und „Urlaubsentgelt DS“: Zuschlag auf den Durchschnitt (Menge = Tage oder Einheiten, Satz = Aufschlag), keine Stunden
    [/feiertag/, 'feiertag'],
    [/urlaub/, 'urlaub'],
    [/krank|entgeltfortzahlung|krst/, 'krank'],
    [/pflege/, 'pflege'],
    [/diaten|aufwandsentsch|taggeld|tagesgeld|reisekosten|verpflegung|ubernacht|spesen|auslosung/, 'dStd'],
    [/^lohn$|^stundenlohn|^normalstunden|^arbeitszeit|^normalarbeitszeit|^gehalt|^lohn/, 'lohn']
  ];
  var NAMEN = { lohn: 'Lohn', ueber: 'Überstunden', feiertag: 'Feiertagslohn', ftarbeit: 'Feiertagsarbeit (gearbeitete Stunden am Feiertag)', zuschlag: 'Sonn- und Feiertagszuschlag (Stunden mit Zuschlag)', ueberHoch: 'davon Überstunden mit höherem Zuschlag (Sonntag, Feiertag)', urlaub: 'Urlaub', krank: 'Krankenstand', pflege: 'Pflegefreistellung', dStd: 'Diäten (Stunden)', dEuro: 'Diäten (Betrag in Euro)', hoEuro: 'Telearbeitspauschale (Euro)', zaSaldo: 'Zeitausgleich: Stand am Monatsende (Stunden)', rTag: 'Dienstreise: Tagesgeld (Euro)', rNacht: 'Dienstreise: Nächtigungsgeld (Euro)', rKm: 'Dienstreise: Kilometergeld (Euro)', sonder: 'Sonderurlaub', zaKonto: 'Zeitausgleich-Konto (Zuwachs)', urlaubSaldo: 'Resturlaub (Arbeitstage)' };
  function zahl(s) { return parseFloat(String(s).replace(/\./g, '').replace(',', '.')); }
  function monat(lines) {
    for (var i = 0; i < lines.length; i++) {
      var t = normMon(lines[i]), m = /(jaenner|januar|februar|maerz|april|mai|juni|juli|august|september|oktober|november|dezember)\s*(20\d\d)/.exec(t);
      if (m && /abrechnung|lohn|gehalt/.test(t)) return { y: +m[2], m: MON[m[1]] };
    }
    for (var j = 0; j < lines.length; j++) { var t2 = normMon(lines[j]), m2 = /(jaenner|januar|februar|maerz|april|mai|juni|juli|august|september|oktober|november|dezember)\s*(20\d\d)/.exec(t2); if (m2) return { y: +m2[2], m: MON[m2[1]] }; }
    for (var k = 0; k < lines.length; k++) { // Schreibweise 09/2026 oder 9.2026, nur in Zeilen über die Abrechnung
      var t3 = normMon(lines[k]); if (!/abrechnung|lohn|gehalt|monat|zeitraum/.test(t3)) continue;
      var m3 = /(?:^|\D)(0?[1-9]|1[0-2])\s*[\/.\-]\s*(20\d\d)(?!\d)/.exec(lines[k]); if (m3) return { y: +m3[2], m: +m3[1] };
    }
    return null;
  }
  // lines: Textzeilen. gelernt: { normierteBezeichnung: key|'-' } aus früheren bestätigten Lohnzetteln.
  // Bau-Lohnzettel mit Lohnart-Nummer vor der Bezeichnung und Zahlen ohne Komma („1000REGIELOHN 1735 1930“):
  // Einheit mit einer, Satz mit zwei Nachkommastellen (173,5 Stunden zu 19,30 €). Der Betrag ist oft abgedeckt, deshalb gilt die Zeile
  // als unsicher und der Nutzer bestätigt sie. Lesefehler der Texterkennung in der Lohnart-Nummer und in Bezeichnungen werden toleriert.
  var BAU = [
    [/R[EF]G[I1l]E?L[O0]HN|AKK[O0]RDL[O0]HN|LE[I1]STUNGSL[O0]HN/, 'Regielohn', 'lohn', 1],
    [/F[EF]?R?[I1]?ERT\.?\s?-?ENTG|FE[I1]ERTAGSENTG/, 'Feiertagsentgelt', 'feiertag', 1],
    [/EFZG-?\s?GRUNDL[O0]HN|KRANKENENTG/, 'Entgeltfortzahlung Krankheit (EFZG)', 'krank', 1],
    [/PFLEGEFRE[I1]ST/, 'Pflegefreistellung', 'pflege', 1],
    [/[UVW]ESTD\.?\s?-?ZUSCH|[ÜU]BERSTD\.?\s?-?ZUSCH/, 'Überstunden (Zuschlag 50 %)', 'ueber', 1],
    [/E[I1]NARBT/, 'Einarbeiten für Zeitausgleich', 'zaKonto', 1],
    [/K[O0]NSUM\s?ZA/, 'Zeitausgleich verbraucht', 'zaKonto', -1],
    [/AUSZAHLUNG\s?ZA/, 'Zeitausgleich ausbezahlt', 'zaKonto', -1],
    [/SCHLECHTWETTER/, 'Schlechtwetter', null, 1],
    [/PR[ÄA]M[I1]ENSTUND/, 'Prämienstunden', null, 1],
    [/[TM]AGGELD\s?KV|[TM]AGGELD\s?AUFZ/, 'Taggeld (Tage)', null, 1],
    [/FAHRGELD/, 'Fahrgeld (Tage)', null, 1]
  ];
  function bauZeilen(lines) {
    var out = [], treffer = 0;
    lines.forEach(function (ln) {
      var t = String(ln).toUpperCase(), hit = null;
      if (/,\d\d/.test(t)) { out.push(ln); return; } // Zeilen mit Komma liest der normale Leser
      for (var i = 0; i < BAU.length; i++) { var mm = BAU[i][0].exec(t); if (mm) { hit = [BAU[i], mm]; break; } }
      if (!hit) { out.push(ln); return; }
      var rest = t.slice(hit[1].index + hit[1][0].length).replace(/\d+\s?%/g, ' ').replace(/R\.?\s?50/g, ' ').replace(/DV|KV\+?\d*|PF\/FR|\bDS\b/g, ' ');
      var nums = rest.match(/\d+\s?-?/g); if (!nums) return;
      var ein = nums[0].trim(), neg = /-$/.test(ein), m = parseInt(ein, 10) / 10, satz = nums[1] ? parseInt(nums[1], 10) / 100 : null;
      if (!(m > 0) || m > 400) return;
      treffer++;
      if (neg && hit[0][2] !== 'zaKonto') m = -m;
      var v = hit[0][3] * m, menge = Math.abs(v).toFixed(2).replace('.', ',');
      out.push({ bau: true, label: hit[0][1], key: hit[0][2], text: hit[0][1] + (v < 0 ? ' - ' : ' ') + menge + (hit[0][2] ? ' h' : '') + (satz ? ' ' + satz.toFixed(2).replace('.', ',') : '') });
    });
    if (treffer < 2) return null; // nur bei einem echten Bau-Lohnzettel umstellen
    var r = out.map(function (x) { return typeof x === 'string' ? x : x.text; });
    r.foto = lines.foto; r.bau = out.filter(function (x) { return x && x.bau; }); return r;
  }
  // Lohnzettel ohne Kommas (z. B. AS/400-Lohnprogramme, die Kommastelle ist nur grau abgesetzt): „241584“ heißt 2.415,84 und „16800 h“ heißt 168,00 h.
  // Nur, wenn im ganzen Zettel keine Zahl mit Komma vorkommt (oder der Nutzer es so gelernt hat), und nur in Lohnzeilen:
  // Lohnart-Nummern vorne („3000 Gehalt“), Datum, Jahr, Postleitzahl, SV-Nummer, Personal- und Kostenstellen-Nummern bleiben, wie sie sind.
  var KOPF = /iban|bic\b|@|tel\.|sv-?nr|sv-?nummer|versicherungsn|geb\.|stra(ss|ß)e|\bstr\.|platz|gasse|weg\b|allee|lände|zeile\b|\bkai\b|\bring\b|gürtel|gmbh|\bkg\b|\bag\b|eintritt|austritt|ersteintr|datum|\bdn\b|\bdg\b|pers(onal)?\.?-?nr|personalnummer|kostenst|kst\b|abteil|tarif|bvk|beitragsgr|steuernr|uid|firmenbuch|seite|blatt|fortsetzung|telefon|fax|www|e-mail/i;
  // Summe der Bruttobezüge des Monats (nicht SV-/Lohnsteuer-Brutto, nicht Jahressummen, nicht das Grundgehalt)
  function bruttoSumme(lines) {
    var best = null, NUMB = '(\\d{1,3}(?:[. \\u00a0]\\d{3})+,\\d\\d|\\d+,\\d\\d)';
    var re = new RegExp('(?:^|[^a-zäöüß])(?:summe\\s+)?(brutto\\s*bez(?:ü|ue)ge|bruttobez(?:ü|ue)ge|brutto\\s+gesamt|gesamt\\s*brutto|bruttoentgelt\\s+gesamt|brutto)(?![a-zäöüß])([^\\d]{0,25}?)' + NUMB + '(?=\\s|$|€)', 'g');
    (lines || []).forEach(function (ln) {
      var t = String(ln).toLowerCase().replace(/\u00a0/g, ' ').trim(), m;
      re.lastIndex = 0;
      while ((m = re.exec(t))) { // „BRUTTO 5 182,71“ auch mitten in der Zeile (RZL: steht neben den SV-Bemessungen)
        var vor = t.slice(Math.max(0, m.index - 14), m.index + 1), zw = m[2];
        if (/(sv|lst|lohnsteuer|bem\.?|bemessung|jahres?|kumul\w*|bisher|steuerpfl\w*|sonderz\w*)[\s\-.:]*$/.test(vor) || /(sv|lst|jahr|kumul|bisher|netto|sonderz|bemessung)/.test(zw)) continue;
        var v = zahl(m[3].replace(/[ \u00a0]/g, '.')); if (v > 0 && (best === null || v > best)) best = v;
      }
    });
    return best;
  }
  function tsd(g) { g = g.replace(/^0+(?=\d)/, '') || '0'; return g.replace(/\B(?=(\d{3})+$)/g, '.'); } // 2415 → 2.415 (Tausenderpunkt wie auf normalen Lohnzetteln)
  function ohneKomma(lines, fmt) {
    var txt = lines.join('\n');
    if (fmt === 'komma') return { lines: lines, an: false };
    if (fmt !== 'ohneKomma') { if (/\d,\d{1,2}\b/.test(txt)) return { lines: lines, an: false }; if ((txt.match(/\b\d{3,}\b/g) || []).length < 5) return { lines: lines, an: false }; }
    var out = lines.map(function (ln) {
      var t = String(ln); if (KOPF.test(t) || /\d{1,2}\.\d{1,2}\.\d{2,4}/.test(t)) return t;
      if (/(jan|feb|m(a|ä)r|apr|mai|jun|jul|aug|sep|okt|nov|dez)[a-zä]*\.?\s+(19|20)\d{2}\b/i.test(t)) return t; // Monatszeile „Juni 2026“
      var nur = /^(\s*-?)(\d{3,})(\s*€?\s*)$/.exec(t); if (nur) return /^(19|20)\d{2}$/.test(nur[2]) ? t : nur[1] + tsd(nur[2].slice(0, -2)) + ',' + nur[2].slice(-2) + nur[3]; // Betrag allein in einer Zeile
      var mc = /^(\s*\d{1,6}\s+)?(.*?[A-Za-zÄÖÜäöüß]{2,}(?:[^\d]|\d{1,3}\s*%)*?)(\s+[\d\s\u00a0h€.\-]+)$/.exec(t); // [Lohnart-Nummer] Bezeichnung Zahlen…
      if (!mc) return t;
      var tail = mc[3].replace(/(\d)[ \u00a0](\d{2})(?=\s|$|€|h\b)/g, '$1$2') // grau abgesetzte Kommastelle als Lücke gelesen: „2415 84“
        .replace(/(^|[^\d.,])(\d{3,})(?=$|[^\d.,])/g, function (m0, a, d) { return a + tsd(d.slice(0, -2)) + ',' + d.slice(-2); });
      return (mc[1] || '') + mc[2] + tail;
    });
    out.foto = lines.foto; out.cells = lines.cells; // Foto-Merkmal und PDF-Zellen bleiben erhalten
    return { lines: out, an: true };
  }
  function parse(lines, gelernt) {
    gelernt = gelernt || {};
    var ok0 = ohneKomma(lines, gelernt['$format']); lines = ok0.lines;
    var bz = bauZeilen(lines), bauArt = {}; if (bz) { bz.bau.forEach(function (x) { bauArt[norm(x.label)] = x.key; }); lines = bz; }
    var zeilen = [], seen = {};
    lines.forEach(function (ln) {
      var m = /^(.*?)\s+([-−–‐‑‒﹣－]\s?)?(\d{1,3}(?:\.\d{3})*,\d{1,2}|\d+,\d{1,2})\s*([-−–‐‑‒﹣－]?)\s*(?:h|Std\.?)(?:\s|$)/i.exec(ln.trim());
      if (!m) return; var neg = !!(m[2] || m[4]); m = [m[0], m[1], m[3]]; /* „monatl. Veränderung -1,50 h“, „- 1,50 h“ oder „1,50- h“: das Minus gehört immer zur Zahl */
      var label = m[1].replace(/\s+/g, ' ').trim().replace(/^\d{1,6}\s+(?=[A-Za-zÄÖÜäöüß])/, ''), n = norm(label); // Lohnart-Nummer vorne gehört nicht zur Bezeichnung
      if (n.length < 3 || /^(bem|sv|lst|bv)/.test(n)) return;
      var key = null;
      if (gelernt[n] !== undefined) key = gelernt[n] === '-' ? null : gelernt[n];
      else if (bauArt[n] !== undefined) key = bauArt[n];
      else for (var i = 0; i < REGELN.length; i++) if (REGELN[i][0].test(n)) { key = REGELN[i][1]; break; }
      var konto = /^(anfangsstand|anfangssaldo|endsaldo|saldo|stand|monatlveranderung)$/.test(n); /* Zeilen aus dem Block „Zeitausgleich“ (Stunden) */
      if (konto && gelernt[n] === undefined && /^(endsaldo|saldo)$/.test(n)) key = 'zaSaldo'; /* Stand am Monatsende kommt in die Zeitausgleich-Kartei */
      if (key === null && gelernt[n] === undefined && /^(anfangs|endsaldo|urlaubsanspruch|urlaubsverbrauch|urlaubssaldo|resturlaub)/.test(n)) return; // Kontostände zeigt die App nicht als Zeile
      var menge = zahl(m[2]); if (isNaN(menge)) return; if (neg) menge = -Math.abs(menge); // „monatl. Veränderung -5,00 h“ ist ein Abzug vom Konto
      if (key === 'zaKonto' || bauArt[n] !== undefined) { label = label.replace(/\s*[-−–]\s*$/, ''); n = norm(label); }
      if ((key === 'zaSaldo' || key === null || key === 'zaKonto') && konto) { label = 'Zeitausgleich: ' + label.replace(/\s*[-−–]\s*$/, '').replace(/\s*-\s*/g, '-'); } /* genauer benennen, woher die Zahl kommt */
      var dup = n + '|' + menge; if (seen[dup]) return; seen[dup] = 1;
      if (bauArt[n] !== undefined && key && zeilen.some(function (q) { return q.key === key; })) key = null; // dieselbe Art nur einmal
      var zl = { label: label, norm: n, menge: menge, key: key }; if (bauArt[n] !== undefined) { zl.unsicher = true; zl.nums = [String(menge).replace('.', ',')]; zl.pos = 0; }
      if (lines.foto) { var pr = rechenprobe(menge, ln.trim().slice(m[0].length)); if (pr) { zl.pruef = pr.ok; if (!pr.ok && pr.soll != null) zl.pruefSoll = pr.soll; } }
      zeilen.push(zl);
    });
    // Urlaubsstand in Arbeitstagen („End - Saldo 2,34 Arbeitstage“, „Resturlaub 2,34 Tage“): geht in die Urlaubskartei
    var us = false;
    lines.forEach(function (ln) { /* auch wenn Zeitausgleich (links) und Urlaub (rechts) in derselben Zeile stehen: „End - Saldo 35,50 h 0,00 End - Saldo 8,58 Arbeitstage“ */
      if (us) return; var t = String(ln).trim(), re = /(\d{1,3}(?:\.\d{3})*,\d{1,2}|\d+,\d{1,2})\s*(?:arbeitstag\w*|tage?\b)/gi, mu;
      while (!us && (mu = re.exec(t))) {
        var vor = t.slice(0, mu.index).replace(/^.*\d(?:[.,]\d+)?\s*(?:h\b|€)?\s*/, ''), nu = norm(vor);
        if (!/^(endsaldo|resturlaub|urlaubssaldo|urlaubsstand|restanspruch|saldo)$/.test(nu)) continue;
        var vu = zahl(mu[1]); if (isNaN(vu) || vu > 400) continue;
        us = true; zeilen.push({ label: 'Urlaub: ' + (nu === 'resturlaub' ? 'Resturlaub' : vor.replace(/\s*-\s*/g, '-').trim()) + ' (Arbeitstage)', norm: 'resturlaubarbeitstage', menge: vu, key: 'urlaubSaldo' });
      }
    });
    // Zeilen ohne „h“ (zum Beispiel „Lohn 160,00 13,34 2.134,82“): der Nutzer wählt einmal die Art und die Zahl, die App merkt es sich
    var NUM = /\d{1,3}(?:\.\d{3})*,\d{1,2}|\d+,\d{1,2}/g, PERS = /iban|bic\b|@|tel\.|sv-?nr|geb\.|stra(ss|ß)e|\bstr\.|platz|gasse|weg\b|allee|lände|zeile\b|\bkai\b|\bring\b|gürtel|gmbh|\bag\b/i, schon = {};
    zeilen.forEach(function (q) { schon[q.norm] = 1; });
    var kand = [], used = {};
    zeilen.forEach(function (q) { if (q.key) used[q.key] = 1; });
    lines.forEach(function (ln) {
      if (/€/.test(ln) || PERS.test(ln)) return;
      var nums = String(ln).match(NUM); if (!nums) return;
      var i0 = String(ln).search(NUM), neg0 = /[-−–‐‑‒﹣－]\s?$/.test(String(ln).slice(0, i0)), label = String(ln).slice(0, i0).replace(/^[\s\d.,:\-–/]+/, '').replace(/\s*[-−–‐‑‒﹣－]\s*$/, '').replace(/\s+/g, ' ').trim();
      if (!/[A-Za-zÄÖÜäöüß]{3}/.test(label) || label.length > 48 || /§/.test(label)) return; // Zeilen mit Paragraf sind Steuerangaben, keine Lohnzeilen
      var n = norm(label); if (n.length < 3 || schon[n] || /^(bem|sv|lst|bv)/.test(n)) return;
      var key = null, pos = 0, rk = null;
      if (gelernt[n] !== undefined) { if (gelernt[n] === '-') return; key = gelernt[n]; pos = gelernt['#' + n] | 0; if (pos >= nums.length || (gelernt['@' + n] !== undefined && gelernt['@' + n] !== nums.length)) pos = 0; }
      else if (bauArt[n] !== undefined) { key = bauArt[n]; rk = [null, key]; }
      else { for (var i = 0; i < REGELN.length; i++) if (REGELN[i][0].test(n)) { rk = REGELN[i]; break; } if (rk && rk[1] === null) return; }
      if (lines.foto && !rk && gelernt[n] === undefined) return; // Foto: nur Zeilen mit bekannter Bezeichnung, sonst entstehen Zeilen aus Lesefehlern
      var euroZ = rk && rk[1] === 'dStd' && /verpfleg|ubernacht|spesen|auslos/.test(n); if (euroZ && key === null && nums.length > 1) pos = nums.length - 1; // „12 Tage × 28,00 = 336,00“: der Betrag steht hinten
      var menge = zahl(nums[pos]); if (isNaN(menge)) return; if (neg0 && pos === 0) { menge = -menge; nums = nums.slice(); nums[0] = '-' + nums[0]; } /* „Service-Entgelt (e-card) -26,85“, „Veränderung -1,50“ */
      if (key === null && rk && rk[1] === 'hoEuro') { key = 'hoEuro'; pos = nums.length - 1; menge = zahl(nums[pos]); }
      if (key === null && rk && bauArt[n] === undefined) { if (rk[1] === 'dStd' && (nums.length === 1 || euroZ)) { key = 'dEuro'; } else if (menge <= 400) key = rk[1]; }
      if (gelernt['$reise'] && gelernt[n] === undefined && (key === 'dEuro' || key === 'dStd' || (!key && /kilometergeld|^kmgeld|kilometer|nachtig|nachtgeld|ubernacht|entfernungszul/.test(n)))) { key = /nacht|ubernacht|quartier|hotel/.test(n) ? 'rNacht' : /kilometer|kmgeld/.test(n) ? 'rKm' : 'rTag'; pos = nums.length - 1; menge = zahl(nums[pos]); } // Dienstreisen (Angestellte): Beträge in Euro, der Betrag steht hinten
      if (key && !(gelernt[n] !== undefined) && used[key]) key = null; // dieselbe Art nie zweimal vorbelegen
      if (key === null && gelernt[n] === undefined && (menge > 400 || /^summe/.test(n))) return; // Beträge und Summen sind nie Stunden
      if (key) used[key] = 1;
      var dup = n + '|' + nums.join(' '); if (schon[dup]) return; schon[dup] = 1;
      kand.push({ label: label, norm: n, menge: menge, key: key, nums: nums, pos: pos, unsicher: true });
    });
    kand.slice(0, 25).forEach(function (q) { zeilen.push(q); });
    // Sonderzahlungen (Urlaubszuschuss, Weihnachtsremuneration, 13./14. Gehalt): Zeile ohne Stunden, der Euro-Betrag steht am Zeilenende („Urlaubszuschuss 1 804,15“)
    var sonder = [];
    lines.forEach(function (ln) {
      var t = String(ln).trim(), mb = /(\d+(?:[. \u00a0]{1,3}\d{3})*,\d{2})\s*€?\s*$/.exec(t); if (!mb || PERS.test(t)) return;
      var lab = norm(t.slice(0, mb.index)), art = /^urlaubszuschuss|^urlaubsgeld|^urlaubsbeihilfe/.test(lab) ? 'urlaub' : /^weihnachts(remuneration|geld|zuwendung)|^weihnachtsgratifikation/.test(lab) ? 'weihnacht' : /^13(gehalt|monatsgehalt|monatslohn)|^dreizehnt/.test(lab) ? 'd13' : /^14(gehalt|monatsgehalt|monatslohn)|^vierzehnt/.test(lab) ? 'd14' : /^sonderzahlung/.test(lab) ? 'andere' : null;
      if (!art || /\d{1,3},\d{2}\s*h\b/i.test(t)) return;
      var b = zahl(mb[1].replace(/[ \u00a0]/g, '')); if (isNaN(b) || b <= 0) return;
      sonder.push({ art: art, betrag: b, label: t.slice(0, mb.index).replace(/\s+/g, ' ').trim() });
    });
    // Aufrollung / Nachverrechnung früherer Monate („Aufrollung 89,95“): steht sie unter NETTO, ist es ein Netto-Betrag
    var aufroll = null, nettoZ = -1;
    lines.forEach(function (ln, i) { if (/^\s*netto\b/i.test(String(ln))) nettoZ = i; });
    lines.forEach(function (ln, i) {
      if (aufroll) return; var t = String(ln).trim(); if (!/^(aufrollung|aufroll|nachverrechnung|nachzahlung vormonat)/i.test(t)) return;
      var mb = /(\d+(?:[. \u00a0]\d{3})*,\d{2})\s*€?\s*$/.exec(t), q = mb ? mb[1] : null;
      [i + 1, i - 1].forEach(function (j) { if (q || !lines[j]) return; var m2 = /^\s*-?(\d+(?:[. \u00a0]\d{3})*,\d{2})\s*€?\s*$/.exec(String(lines[j])); if (m2) q = m2[1]; });
      if (!q) return; var b = zahl(q.replace(/[ \u00a0]/g, '')); if (!(b > 0)) return;
      aufroll = { betrag: b, netto: nettoZ >= 0 && i > nettoZ };
    });
    // Stundensatz der Lohnzeile und Satz der Diätenzeile (Menge mal Satz muss den Betrag ergeben, sonst wird nichts übernommen)
    var saetze = {};
    lines.forEach(function (ln) {
      var t = String(ln).trim().replace(/^\d{1,6}\s+(?=[A-Za-zÄÖÜäöüß])/, ''), i0 = t.search(/\d/); if (i0 < 2) return;
      var lab = norm(t.slice(0, i0)), art = /^(lohn|grundlohn|stundenlohn|normallohn|gehalt)$/.test(lab) ? 'satz' : /^(diaten|diaeten|taggeld|tagesgeld|taggelder)/.test(lab) ? 'dSatz' : null; if (!art || saetze[art]) return;
      var nums = t.slice(i0).match(/\d{1,3}(?:[ .]\d{3})*[.,]\d{2,5}|\d+[.,]\d{2,5}/g); if (!nums || nums.length < 3) return;
      var z = nums.map(function (x) { return fotoZahl(x); }), me = z[0], sa = z[1], be = z[z.length - 1];
      if (me > 0 && sa > 0 && sa === Math.round(sa) && me !== Math.round(me)) { var tm = me; me = sa; sa = tm; } // Spalten vertauscht gelesen: Menge ist eine ganze Zahl (z. B. 88 h), der Satz hat Kommastellen (z. B. 14,38)
      if (ok0.an && me > 0 && sa > 0 && be > 0) [1, 100, 1000, 10000].some(function (dv) { if (sa / dv < 200 && Math.abs(me * sa / dv - be) <= 0.05) { sa = sa / dv; return true; } return false; }); // ohne Kommas: Satz mit mehr Nachkommastellen (14,3800) richtig stellen
      if (me > 0 && sa > 0 && sa < 200 && be > 0 && Math.abs(me * sa - be) <= 0.03) saetze[art] = Math.round(sa * 10000) / 10000;
    });
    return { monat: monat(lines), zeilen: zeilen, sonder: sonder, satz: saetze.satz || null, dSatz: saetze.dSatz || null, aufroll: aufroll, brutto: bruttoSumme(lines), ohneKomma: ok0.an, lines: lines };
  }
  // Aus pdf.js-Textstücken Zeilen bauen (gleiche Höhe = eine Zeile).
  function zeilenAus(items) {
    var rows = [];
    items.forEach(function (it) { if (!it.str || !it.str.trim()) return; var y = Math.round(it.transform[5] / 3) * 3, r = rows.filter(function (q) { return Math.abs(q.y - it.transform[5]) < 2.5; })[0]; if (!r) { r = { y: it.transform[5], p: [] }; rows.push(r); } r.p.push({ x: it.transform[4], s: it.str }); });
    rows.sort(function (a, b) { return b.y - a.y; });
    var cells = [];
    var lines = rows.map(function (r) { r.p.sort(function (a, b) { return a.x - b.x; }); cells.push(r.p.map(function (q) { return String(q.s).replace(/\s+/g, ' ').trim(); }).filter(Boolean)); return r.p.map(function (q) { return q.s; }).join(' ').replace(/\s+/g, ' ').trim(); });
    lines.cells = cells; return lines;
  }
  var libP = null;
  function ladeLib(basis) {
    if (libP) return libP;
    libP = new Promise(function (ok, fail) {
      if (root.pdfjsLib) return ok(root.pdfjsLib);
      var s = document.createElement('script'); s.src = (basis || '') + 'lib/pdf.js'; s.onload = function () { try { root.pdfjsLib.GlobalWorkerOptions.workerSrc = (basis || '') + 'lib/pdf.worker.js'; ok(root.pdfjsLib); } catch (e) { fail(e); } }; s.onerror = function () { libP = null; fail(new Error('lib')); };
      document.head.appendChild(s);
    });
    return libP;
  }
  // Datei lesen. fragePasswort(grund) liefert ein Promise mit dem Kennwort oder lehnt ab. Das Kennwort bleibt nur im Arbeitsspeicher.
  function lesePdf(buf, fragePasswort, basis, opt) {
    return ladeLib(basis).then(function (lib) {
      return new Promise(function (ok, fail) {
        var task = lib.getDocument({ data: buf.slice(0) });
        task.onPassword = function (cb, grund) { fragePasswort(grund === 2 ? 'falsch' : 'noetig').then(function (pw) { cb(pw); }, function () { fail(new Error('abgebrochen')); }); };
        task.promise.then(function (doc) {
          var all = [], allCells = [], p = Promise.resolve();
          var zellen = [];
          for (var i = 1; i <= doc.numPages; i++) (function (n) { p = p.then(function () { return doc.getPage(n).then(function (pg) { return pg.getTextContent().then(function (tc) { var zl = zeilenAus(tc.items); allCells = allCells.concat(zl.cells || []); all = all.concat(zl); if (n <= 3) zellen = zellen.concat(zellenPos(tc.items, pg, n - 1)); }); }); }); })(i);
          p.then(function () {
            all.cells = allCells; var o = { lines: all, zellen: zellen, hatText: all.join('').replace(/\s/g, '').length > 50 };
            if (!(opt && opt.bilder)) return ok(o);
            // Seiten gleich als Bilder mitgeben (zum Danebenhalten beim Prüfen); das Kennwort ist hier schon eingegeben. Klappt das nicht, geht es ohne Bilder weiter.
            seitenBilder(doc, 3, 1400).then(function (b) { o.bilder = b; ok(o); }, function () { ok(o); });
          }, fail);
        }, fail);
      });
    });
  }
  // Wo steht welches Wort auf der Seite? Für „Lohnzettel erklären“ (blaue Markierungen). Werte von 0 bis 1, oben links = 0/0.
  function zellenPos(items, pg, seite) {
    var vp = pg.getViewport({ scale: 1 }), out = [], r4 = function (v) { return Math.round(Math.max(0, Math.min(1, v)) * 10000) / 10000; };
    (items || []).forEach(function (it) {
      if (!it.str || !it.str.trim() || !it.transform) return;
      var h = Math.abs(it.height || it.transform[3] || 8), w = Math.abs(it.width || 0), x = it.transform[4], y = it.transform[5];
      var a = vp.convertToViewportPoint(x, y + h), b = vp.convertToViewportPoint(x + w, y - h * 0.22);
      out.push({ s: String(it.str).replace(/\s+/g, ' ').trim(), p: seite, x0: r4(Math.min(a[0], b[0]) / vp.width), y0: r4(Math.min(a[1], b[1]) / vp.height), x1: r4(Math.max(a[0], b[0]) / vp.width), y1: r4(Math.max(a[1], b[1]) / vp.height) });
    });
    return out;
  }
  function seitenBilder(doc, max, breite) {
    var out = [], chain = Promise.resolve(), n = Math.min(doc.numPages, max);
    for (var i = 1; i <= n; i++) (function (nr) {
      chain = chain.then(function () {
        return doc.getPage(nr).then(function (pg) {
          var v0 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: breite / v0.width });
          var c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
          var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
          return pg.render({ canvasContext: x, viewport: vp }).promise.then(function () {
            return new Promise(function (ok, fail) { c.toBlob(function (b) { if (b) { out.push(b); ok(); } else fail(new Error('bild')); }, 'image/jpeg', 0.85); });
          });
        });
      });
    })(i);
    return chain.then(function () { return out; });
  }
  // PDF-Seiten als Bilder in einen Behälter zeichnen (Vorschau). Auf jedem Gerät gleich, ohne das PDF-Fenster des Browsers.
  function zeigePdf(bytes, behaelter, breite, basis) {
    return ladeLib(basis).then(function (lib) {
      return lib.getDocument({ data: bytes.slice(0) }).promise.then(function (doc) {
        behaelter.innerHTML = '';
        var chain = Promise.resolve(), n = Math.min(doc.numPages, 3);
        for (var i = 1; i <= n; i++) (function (nr) {
          chain = chain.then(function () {
            return doc.getPage(nr).then(function (pg) {
              var v0 = pg.getViewport({ scale: 1 }), sc = (breite / v0.width) * (window.devicePixelRatio > 1 ? 2 : 1.5), vp = pg.getViewport({ scale: sc });
              var c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height); c.style.width = '100%'; c.style.height = 'auto'; c.style.display = 'block';
              behaelter.appendChild(c);
              return pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
            });
          });
        })(i);
        return chain;
      });
    });
  }

  // PDF-Seiten als JPG-Bilder (zum Senden, wenn ein Browser keine PDF-Dateien teilen kann, z. B. Samsung Internet). Liefert Blobs, höchstens 10 Seiten.
  function pdfBilder(bytes, breite, basis) {
    return ladeLib(basis).then(function (lib) {
      return lib.getDocument({ data: bytes.slice(0) }).promise.then(function (doc) {
        var out = [], chain = Promise.resolve(), n = Math.min(doc.numPages, 10);
        for (var i = 1; i <= n; i++) (function (nr) {
          chain = chain.then(function () {
            return doc.getPage(nr).then(function (pg) {
              var v0 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: (breite || 1240) / v0.width });
              var c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
              var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
              return pg.render({ canvasContext: x, viewport: vp }).promise.then(function () {
                return new Promise(function (ok, fail) { c.toBlob(function (b) { if (b) { out.push(b); ok(); } else fail(new Error('bild')); }, 'image/jpeg', 0.9); });
              });
            });
          });
        })(i);
        return chain.then(function () { return out; });
      });
    });
  }

  // Kopfdaten für die Einrichtung: Kollektivvertrag, Einstufung, Stundenlohn. Name, Adresse, SV-Nummer und Bankdaten werden nie gelesen.
  var KVMAP = [
    // genauere Fassungen zuerst: Angestellte und Arbeiter desselben Fachverbands haben eigene KVs
    [/(bauindustrie|baugewerbe).{0,40}angestellt|angestellt.{0,40}(bauindustrie|baugewerbe)/, 'bau_ang'],
    [/(metalltechnische industrie|metallindustrie|fahrzeugindustrie|elektro- und elektronikindustrie|eei).{0,40}angestellt|angestellt.{0,40}(metalltechnische industrie|metallindustrie)/, 'industrie_ang'],
    [/metallgewerbe.{0,40}angestellt|angestellt.{0,40}metallgewerbe/, 'metall_ang'],
    [/(gueterbefoerd|gueterbeford).{0,40}angestellt|angestellt.{0,40}(gueterbefoerd|gueterbeford)/, 'gueter_ang'],
    [/handel.{0,30}arbeiter|arbeiter.{0,30}handel/, 'handel_arb'],
    [/information und consulting|unternehmensberat|consulting/, 'ic_ang'], [/reisebuero/, 'reisebuero_ang'], [/immobilien/, 'immobilien_ang'], [/steuerberat|wirtschaftspruef/, 'steuerberatung_ang'],
    [/gueterbefoerd|güterbefördr|kraftfahr|spedition|transportgewerbe|gueterbeford/, 'gueter'],
    [/kleintransport|personenbefoerd|taxi/, 'klein'],
    [/handel/, 'handel'],
    [/bauindustrie|baugewerbe|bauhilfsgewerbe|baunebengewerbe|\bbau\b/, 'bau'],
    [/metall|kfz|fahrzeug/, 'metall'],
    [/gastgewerbe|hotel|gastronomie/, 'gastro'],
    [/sozialwirtschaft|swoe|swö|pflege|gesundheit/, 'sozial'],
    [/reinigung|denkmal|fassaden/, 'reinigung'],
    [/bewachung|sicherheit|security/, 'bewachung'],
    [/b(ae|ä)cker/, 'baecker'], [/konditor/, 'konditor'], [/privatbahn|besoldungsordnung|lokalbahn/, 'bahn_dbo'], [/eisenbahn|westbahn|\b(oe|ö)bb\b/, 'bahn'], [/fleischer|fleischhauer|metzger|fleischerei/, 'fleischer'], [/autobus|omnibus/, 'autobus'], [/taxi|personenbef(oe|ö)rderungsgewerbe/, 'taxi'], [/g(ae|ä)rtner|landschaftsg/, 'gaertner'], [/forstunternehm/, 'forst'], [/metalltechnische industrie.*arbeiter|arbeiter.*metalltechnische industrie/, 'metall_ind'], [/chemische industrie/, 'chemie'], [/papierindustrie/, 'papier'], [/textilindustrie/, 'textil'], [/post ag|österreichische post|oesterreichische post/, 'post'], [/(angestellte )?bei [aä]rzten|arztpraxis|ordination/, 'ordination_noe'], [/zahntechnik/, 'zahntechnik'], [/textilreinig|w(ae|ä)scher/, 'textilreinigung'], [/glaser/, 'glaser'], [/tapezierer/, 'tapezierer'], [/steinmetz|steinarbeiter/, 'steinmetz'], [/bodenleger/, 'bodenleger'], [/rauchfangkehrer/, 'rk_noe'], [/rauchfangkehrer[^\n]{0,80}wien/, 'rk_w'], [/rauchfangkehrer[^\n]{0,80}steiermark/, 'rk_stmk'], [/rauchfangkehrer[^\n]{0,80}k(ae|ä)rnten/, 'rk_ktn'], [/rauchfangkehrer[^\n]{0,80}salzburg/, 'rk_sbg'], [/rauchfangkehrer[^\n]{0,80}burgenland/, 'rk_bgld'], [/rauchfangkehrer[^\n]{0,80}ober(oe|ö)sterreich/, 'rk_ooe'], [/sch(ae|ä)dlingsbek/, 'schaedling'], [/kunststoffverarbeit/, 'kunststoff'], [/bauhilfsgewerbe|stuckateur|gipser/, 'bauhilfsgewerbe'], [/kosmetik|fu(ss|ß)pfleg|masseur/, 'kosmetik'], [/tankstell|garagen/, 'garage'], [/seilbahn|bergbahn|liftgesellschaft/, 'seilbahn'], [/reiseb(ü|ue)ro/, 'reisebuero_ang'], [/immobilien|hausverwalt/, 'immobilien_ang'], [/steuerberat|wirtschaftspr(ü|ue)f|wirtschaftstreuh/, 'steuerberatung_ang'], [/information und consulting|ingenieurb(ü|ue)ro|unternehmensberat/, 'ic_ang'], [/kuranstalt|rehabilitation|kurhaus|rehazentrum/, 'kur_reha'], [/agrarservice|agrarunternehm|lohnunternehm/, 'agrar'], [/rauchfangkehrer[^\\n]{0,80}tirol/, 'rk_t'], [/rauchfangkehrer[^\\n]{0,80}vorarlberg/, 'rk_vbg'], [/obst|gem(ü|ue)se|tiefk(ü|ue)hl/, 'lm_obst'], [/fleischwaren/, 'lm_fleisch'], [/getr(ä|ae)nke/, 'lm_getraenke'], [/kino|lichtspiel/, 'kino_w'], [/samariter|arbeiter-samariter/, 'asb_w'], [/rotes kreuz|rettungsdienst|grünes kreuz|krankentransport/, 'rettung_noe'], [/friseur/, 'friseur'],
    [/holzbau/, 'holzbau'], [/dachdecker/, 'dachdecker'], [/pflasterer/, 'pflasterer'], [/fliesenleger/, 'fliesenleger'],
    [/tischler|holzverarbeit/, 'tischler'], [/maler|lackierer|anstreicher/, 'maler'],
    [/werbung|marktkommunikation/, 'werbung_ang'], [/bank/, 'banken_ang'], [/versicherung/, 'versicherung_ang'], [/informationstechn|it-|edv/, 'it_ang'],
    [/industrie/, 'industrie_ang'], [/angestellte|gewerbe/, 'gewerbe_ang']
  ];
  function kopf(lines, LG, fmt) {
    var okk = ohneKomma(lines || [], fmt); lines = okk.lines;
    var out = { kv: null, paket: null, einstufung: '', stundenlohn: null, monatslohn: null, treffer: [] }, PERS = /iban|bic\b|@|tel\.|sv-?nr|sozialvers|geb\.|\bstr(asse|aße)?\b|platz|gasse|\bweg\b|gmbh|\bag\b/i;
    function iso(d, m, y) { d = +d; m = +m; y = +y; if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null; return y + '-' + (m < 10 ? '0' : '') + m + '-' + (d < 10 ? '0' : '') + d; }
    var DATUM = /(\d{1,2})\.(\d{1,2})\.(\d{4})/;
    var cl = (lines && lines.cells) || [];
    cl.forEach(function (cs) {
      for (var ci = 0; ci < cs.length - 1; ci++) {
        var lab = cs[ci].toLowerCase().replace(/\s+/g, ' ').replace(/[:\.]/g, ''), val = cs[ci + 1];
        if (/^(besch als|beschaeftigt als|beschäftigt als|verwendet als)$/.test(lab) && !out.beschaeftigt && val && !/\d{1,3}(?:\.\d{3})*,\d\d/.test(val) && !PERS.test(val)) { out.beschaeftigt = val.slice(0, 40); if (!out.einstufung) out.einstufung = val.slice(0, 60); if (!out.paket) { var nz = normMon(val); for (var qz = 0; qz < KVMAP.length; qz++) if (KVMAP[qz][0].test(nz)) { out.paket = KVMAP[qz][1]; break; } } }
        if (lab === 'tarifgruppe' && !out.tarifgruppe && /^[A-Za-z0-9\-\.]{1,12}$/.test(val)) out.tarifgruppe = val;
      }
    });
    cl.forEach(function (cs) {
      for (var cj = 0; cj < cs.length - 1; cj++) {
        var lb = cs[cj].toLowerCase().replace(/[:\.\s]+/g, ''), dm = DATUM.exec(cs[cj + 1]);
        if (!dm) continue;
        if (!out.eintritt && /^(eintritt|eintrittsdatum|eintrittam|eindatum)$/.test(lb)) out.eintritt = iso(dm[1], dm[2], dm[3]);
        if (!out.geb && /^(geb|gebdatum|geburtsdatum|geboren|gebam)$/.test(lb)) out.geb = iso(dm[1], dm[2], dm[3]);
      }
    });
    (lines || []).forEach(function (ln, li) {
      var t = String(ln).replace(/\s+/g, ' ').trim().replace(/^\d{3,5}\s+(?=[A-Za-zÄÖÜäöü])/, ''), lo = t.toLowerCase();
      if (!out.firma && li < 25 && !/iban|bic\b|@|www\.|sv-?nr/i.test(t)) {
        var mf = /(?:^|[:\s])((?:[A-ZÄÖÜ&][\wÄÖÜäöüß&\.\-]*\s){1,5}?(?:GmbH(?:\s*&\s*Co\.?\s*KG)?|Ges\.?\s?m\.?\s?b\.?\s?H\.?|KG|OG|AG|e\.\s?U\.))(?=\s|,|$)/.exec(t);
        if (mf && mf[1].length <= 60) out.firma = mf[1].replace(/\s+/g, ' ').trim();
      }
      if (!out.kv && /kollektivvertrag|\bkv\b/.test(lo) && !PERS.test(t)) {
        var rest = t.replace(/^.*?(kollektivvertrag|\bkv\b)\s*[:\-]?\s*/i, '').slice(0, 80);
        if (rest && !/\d{4,}/.test(rest)) { out.kv = rest; var n = normMon(rest); for (var i = 0; i < KVMAP.length; i++) if (KVMAP[i][0].test(n)) { out.paket = KVMAP[i][1]; out.kvZeile = true; break; } }
      }
      var me2 = /(?:^|\s)(?:eintritt(?:sdatum)?|ein\.?\s*datum)\s*[:\-]?\s*(\d{1,2})\.(\d{1,2})\.(\d{4})/i.exec(t); if (me2 && !out.eintritt) out.eintritt = iso(me2[1], me2[2], me2[3]);
      var mg2 = /(?:^|\s)(?:geb\.?(?:urts)?\s*(?:datum|dat\.?)?|geboren(?:\s+am)?)\s*[:\-]?\s*(\d{1,2})\.(\d{1,2})\.(\d{4})/i.exec(t); if (mg2 && !out.geb) out.geb = iso(mg2[1], mg2[2], mg2[3]);
      var mn = /^DN:?\s*\d+\s+([A-Za-zÄÖÜäöüß\-]{2,25})\s+([A-Za-zÄÖÜäöüß\-]{2,30})(?=\s|$)/.exec(t);
      if (mn && !out.vorname) { out.vorname = mn[1]; out.nachname = mn[2].charAt(0).toUpperCase() + mn[2].slice(1).toLowerCase(); }
      var mb = /(?:^|\s)(besch\.?\s*als|beschaeftigt\s+als|beschäftigt\s+als|verwendet\s+als)\s*[:\-]?\s+(.{2,40}?)(?=\s+(?:LSt|AV\b|AE\b|Pendler|Pendl|FA\b|Familien|Kinder|Freibetrag|SV\b|IBAN)|$)/i.exec(t);
      if (mb && !PERS.test(t) && !/\d{1,3}(?:\.\d{3})*,\d\d/.test(mb[2])) {
        out.beschaeftigt = mb[2].trim();
        if (!out.einstufung) out.einstufung = mb[2].trim().slice(0, 60);
        if (!out.paket) { var nb = normMon(mb[2]); for (var q = 0; q < KVMAP.length; q++) if (KVMAP[q][0].test(nb)) { out.paket = KVMAP[q][1]; break; } }
      }
      var mt = /(?:^|\s)tarifgruppe\s*[:\-]?\s+([A-Za-z0-9\-\.]{1,12})(?:\s|$)/i.exec(t);
      if (mt) out.tarifgruppe = mt[1];
      if (!out.einstufung || (out.beschaeftigt && out.einstufung === out.beschaeftigt.slice(0, 60) && !out.einstExpl)) {
        var me = /^(einstufung|lohngruppe|verwendungsgruppe|beschaeftigungsgruppe|beschäftigungsgruppe|gehaltsgruppe|entlohnungsgruppe|lohnstufe|kategorie|gruppe)\b\s*[:\-]?\s*(.{1,40})$/i.exec(t);
        if (me && !PERS.test(t) && !/\d{1,3}(?:\.\d{3})*,\d\d/.test(me[2])) { out.einstufung = (me[1] + ' ' + me[2]).replace(/\s+/g, ' ').trim().slice(0, 60); out.einstExpl = true; }
      }
      if (!out.wst) {
        var mw = /(?:^|\s)(?:wochenstunden|wochenstd\.?|wochenarbeitszeit|w(?:ö|oe)chentl(?:\.|iche)?\s*arbeitszeit|std\.?\s*\/\s*woche|stunden\s*\/\s*woche|stunden\s+pro\s+woche|besch(?:ä|ae)ftigungsausma(?:ß|ss)|ausma(?:ß|ss))\s*[:\-]?\s*(\d{1,2}(?:[,\.]\d{1,2})?)(?:\s*(?:std|stunden|h)\b)?(?!\s*%)(?!\d)/i.exec(t);
        if (mw) { var wv = zahl(mw[1].replace('.', ',')); if (wv >= 1 && wv <= 60) out.wst = wv; }
      }
      if (out.stundenlohn === null) {
        var ms = /^(stundenlohn|grundlohn|stundensatz|lohn)\b[^\d€]{0,30}?(\d{1,3}(?:\.\d{3})*,\d{1,4})/i.exec(t);
        if (ms) { var v = zahl(ms[2]); if (v >= 5 && v <= 80) out.stundenlohn = v; else if (v >= 500 && v <= 20000 && /^(grundlohn|lohn)$/i.test(ms[1]) && out.monatslohn === null) out.monatslohn = v; }
      }
      if (out.stundenlohn === null && /^(lohn|stundenlohn|normalstunden|normalarbeitszeit|arbeitszeit|grundlohn|normallohn)\b/i.test(t) && !/zuschl|uberst|überst|mehr/i.test(t)) {
        var ns = t.match(/\d{1,3}(?:\.\d{3})*,\d{1,4}/g) || [];
        if (ns.length >= 3) { var a = zahl(ns[0]), r = zahl(ns[1]), c = zahl(ns[2]); if (r >= 5 && r <= 80 && Math.abs(a * r - c) <= Math.max(1, c * 0.01)) out.stundenlohn = r; }
        else if (ns.length === 2) { var r2 = zahl(ns[1]); if (r2 >= 5 && r2 <= 80 && zahl(ns[0]) > 20) out.stundenlohn = r2; }
      }
      if (out.monatslohn === null) {
        var mm = /^(monatslohn|monatsgehalt|gehalt|grundgehalt|bruttogehalt|grundbezug|monatsbezug)\b[^\d€]{0,30}?(\d{1,3}(?:\.\d{3})*,\d\d)/i.exec(t);
        if (mm) { var v2 = zahl(mm[2]); if (v2 >= 500 && v2 <= 20000) out.monatslohn = v2; }
      }
    });
    if (LG && (out.stundenlohn !== null || out.monatslohn !== null)) {
      Object.keys(LG).forEach(function (pk) {
        if (out.paket && out.paket !== pk && pk.indexOf(out.paket + '_') !== 0) return; // auch Bundesland-Fassungen desselben KV (z. B. fleischer_t)
        LG[pk].gruppen.forEach(function (g) { var tabs = [g.l]; (LG[pk].folgt || []).forEach(function (f) { if (f.gruppen && f.gruppen[g.id]) tabs.push(f.gruppen[g.id]); }); tabs.forEach(function (tab) { tab.forEach(function (val, si) {
          if (val == null) return;
          var hit = g.m ? (out.monatslohn !== null && Math.abs(out.monatslohn - val) < 0.005) : (out.stundenlohn !== null && Math.abs(out.stundenlohn - val) < 0.005);
          if (hit && !out.treffer.some(function (t0) { return t0.paket === pk && t0.lg === g.id && t0.ls === (LG[pk].stufen && g.l.length > 1 ? si : null); })) out.treffer.push({ paket: pk, lg: g.id, name: g.name, ls: LG[pk].stufen && g.l.length > 1 ? si : null, lehrling: !!g.lehrling });
        }); }); });
      });
    }
    out.ohneKomma = okk.an;
    return out;
  }
  /* ------------------------------------------------------------ Lohnzettel vom Foto */
  // Zahl aus der Texterkennung: „2 415,84“, „294.79“, „14,3800“
  function fotoZahl(t) { t = String(t).replace(/\s/g, ''); var i = Math.max(t.lastIndexOf(','), t.lastIndexOf('.')); if (i < 0) return parseFloat(t); return parseFloat(t.slice(0, i).replace(/[.,]/g, '') + '.' + t.slice(i + 1)); }
  // Rechenprobe: Menge mal Satz muss den Betrag ergeben. So fallen Lesefehler bei Zahlen auf.
  function rechenprobe(menge, rest) {
    var nums = String(rest || '').match(/\d{1,3}(?:[ .]\d{3})*[.,]\d{2,5}|\d+[.,]\d{2,5}/g); if (!nums || nums.length < 2) return null;
    var satz = fotoZahl(nums[0]), betrag = fotoZahl(nums[nums.length - 1]);
    if (!(satz > 0) || !(betrag > 0) || isNaN(menge)) return null;
    if (Math.abs(menge * satz - betrag) <= 0.03) return { ok: true };
    var soll = Math.round(betrag / satz * 100) / 100;
    return { ok: false, soll: Math.abs(soll * satz - betrag) <= 0.03 && Math.abs(soll * 4 - Math.round(soll * 4)) < 0.001 ? soll : null };
  }
  function lev(a, b) { var m = a.length, n = b.length, d = [], i, j; if (Math.abs(m - n) > 2) return 9; for (i = 0; i <= m; i++) d[i] = [i]; for (j = 0; j <= n; j++) d[0][j] = j; for (i = 1; i <= m; i++) for (j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1)); return d[m][n]; }
  var FOTO_WORT = ['Lohn', 'Gehalt', 'Überstunden', 'Grundlohn', 'Feiertagslohn', 'Feiertagsentgelt', 'Urlaubsentgelt', 'Urlaubszuschuss', 'Weihnachtsremuneration', 'Weihnachtsgeld', 'Sonderzahlung', 'Diäten', 'Taggeld', 'Krankenentgelt', 'Krankenstand', 'Zeitausgleich', 'Mehrarbeit', 'Pflegefreistellung', 'Sonderurlaub', 'Normalstunden', 'Aufwandsentschädigung', 'Anfangsstand', 'Urlaubsanspruch', 'Arbeitstage', 'Eintritt', 'Tarifgruppe'];
  var FOTO_NORM = FOTO_WORT.map(norm);
  function fotoWort(w) {
    var n = norm(w); if (n.length < 5) return w;
    var best = -1, bd = 9;
    for (var i = 0; i < FOTO_NORM.length; i++) { if (FOTO_NORM[i] === n) return w; var d = lev(n, FOTO_NORM[i]); if (d < bd) { bd = d; best = i; } }
    return best >= 0 && bd <= (n.length >= 10 ? 2 : 1) ? FOTO_WORT[best] : w;
  }
  // Rohtext der Texterkennung in saubere Zeilen: Leerzeichen, typische Lesefehler in Bezeichnungen und bei Stundenzahlen.
  function fotoZeilen(text) {
    var out = [];
    String(text || '').split(/\r?\n/).forEach(function (ln) {
      var t = ln.replace(/[|_]{1,}/g, ' ').replace(/\s+/g, ' ').trim(); if (t.length < 3) return;
      t = t.replace(/(\d)[.,](\d\d)\s?[hH](?=\s|$)/g, '$1,$2 h'); // „8.00h“ -> „8,00 h“
      if (/\d[.,]\d\d/.test(t)) { var i0 = t.search(/\d/); t = t.slice(0, i0).replace(/[A-Za-zÄÖÜäöüß]{5,}/g, fotoWort) + t.slice(i0); }
      out.push(t);
    });
    out.foto = true; return out;
  }
  // Bild für die Texterkennung vorbereiten: verkleinern, Graustufen, Schatten und graue Flächen ausgleichen, Kontrast anheben.
  function fotoVorbereiten(quelle, bw, bh, opt) {
    opt = opt || {};
    var lang = Math.max(bw, bh), sc = lang > 2400 ? 2400 / lang : (opt.gitter && lang < 2000 ? 2000 / lang : 1), w = Math.round(bw * sc), h = Math.round(bh * sc);
    var c = document.createElement('canvas'); c.width = w; c.height = h; var cx = c.getContext('2d', { willReadFrequently: true });
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, w, h); cx.drawImage(quelle, 0, 0, w, h);
    var id = cx.getImageData(0, 0, w, h), px = id.data, g = new Uint8Array(w * h), i, x, y;
    for (i = 0; i < w * h; i++) g[i] = (px[i * 4] * 77 + px[i * 4 + 1] * 150 + px[i * 4 + 2] * 29) >> 8;
    var Z = 16, gw = Math.ceil(w / Z), gh = Math.ceil(h / Z), bg = new Float32Array(gw * gh), tmp = new Float32Array(gw * gh);
    for (y = 0; y < h; y++) { var gy = (y / Z) | 0; for (x = 0; x < w; x++) { var k = gy * gw + ((x / Z) | 0), v = g[y * w + x]; if (v > bg[k]) bg[k] = v; } }
    function pass(src, dst, fn, r) { for (var yy = 0; yy < gh; yy++) for (var xx = 0; xx < gw; xx++) { var acc = fn === 'max' ? 0 : 0, n = 0; for (var dy = -r; dy <= r; dy++) { var y2 = yy + dy; if (y2 < 0 || y2 >= gh) continue; for (var dx = -r; dx <= r; dx++) { var x2 = xx + dx; if (x2 < 0 || x2 >= gw) continue; var q = src[y2 * gw + x2]; if (fn === 'max') { if (q > acc) acc = q; } else { acc += q; n++; } } } dst[yy * gw + xx] = fn === 'max' ? acc : acc / n; } }
    pass(bg, tmp, 'max', 2); pass(tmp, bg, 'avg', 2); pass(bg, tmp, 'avg', 2); bg = tmp;
    for (y = 0; y < h; y++) {
      var fy = Math.min(gh - 1.001, Math.max(0, y / Z - 0.5)), y0 = fy | 0, wy = fy - y0, y1 = Math.min(gh - 1, y0 + 1);
      for (x = 0; x < w; x++) {
        var fx = Math.min(gw - 1.001, Math.max(0, x / Z - 0.5)), x0 = fx | 0, wx = fx - x0, x1 = Math.min(gw - 1, x0 + 1);
        var b = (bg[y0 * gw + x0] * (1 - wx) + bg[y0 * gw + x1] * wx) * (1 - wy) + (bg[y1 * gw + x0] * (1 - wx) + bg[y1 * gw + x1] * wx) * wy;
        var nv = g[y * w + x] / Math.max(b, 1) * 255; nv = (nv - 110) * 255 / 125; nv = nv < 0 ? 0 : nv > 255 ? 255 : nv;
        var o = (y * w + x) * 4; px[o] = px[o + 1] = px[o + 2] = nv; px[o + 3] = 255;
      }
    }
    if (opt.gitter) gitterWeg(px, w, h);
    cx.putImageData(id, 0, 0);
    return new Promise(function (ok, fail) { c.toBlob(function (bl) { if (!bl) { fail(new Error('Bild')); return; } var fr = new FileReader(); fr.onload = function () { ok(new Uint8Array(fr.result)); }; fr.onerror = fail; fr.readAsArrayBuffer(bl); }, 'image/png'); });
  }
  // Tabellenlinien (Dienstplan-Raster) entfernen: lange waagrechte und senkrechte Striche weiß machen, Schrift bleibt
  function gitterWeg(px, w, h) {
    var dunkel = function (i) { return px[i * 4] < 140; }, weg = new Uint8Array(w * h), x, y, a, L = 0, colRun = new Int32Array(w);
    var minH = Math.max(40, Math.round(w * 0.25));
    for (y = 0; y < h; y++) { a = -1; for (x = 0; x <= w; x++) { var dk = x < w && dunkel(y * w + x); if (dk && a < 0) a = x; if (!dk && a >= 0) { if (x - a >= minH) for (var k = a; k < x; k++) weg[y * w + k] = 1; a = -1; } } }
    for (x = 0; x < w; x++) { var r = 0, best = 0; for (y = 0; y < h; y++) { if (dunkel(y * w + x)) { r++; if (r > best) best = r; } else r = 0; } colRun[x] = best; if (best > L) L = best; }
    if (L >= h * 0.15 && L >= 40) {
      var minV = Math.max(40, Math.round(L * 0.5));
      for (x = 0; x < w; x++) { if (colRun[x] < minV) continue; a = -1; for (y = 0; y <= h; y++) { var dv = y < h && dunkel(y * w + x); if (dv && a < 0) a = y; if (!dv && a >= 0) { if (y - a >= minV) for (var k2 = a; k2 < y; k2++) weg[k2 * w + x] = 1; a = -1; } } }
    }
    for (var i = 0; i < w * h; i++) if (weg[i]) { px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = 255; }
  }
  function bildLaden(file) {
    if (root.createImageBitmap) return root.createImageBitmap(file, { imageOrientation: 'from-image' }).then(function (b) { return { q: b, w: b.width, h: b.height }; }, function () { return bildLadenImg(file); });
    return bildLadenImg(file);
  }
  function bildLadenImg(file) { return new Promise(function (ok, fail) { var u = URL.createObjectURL(file), im = new Image(); im.onload = function () { ok({ q: im, w: im.naturalWidth, h: im.naturalHeight }); setTimeout(function () { URL.revokeObjectURL(u); }, 1000); }; im.onerror = function () { URL.revokeObjectURL(u); fail(new Error('Bild')); }; im.src = u; }); }
  var ocrW = null, ocrNr = 0, ocrWait = {};
  function ocrVoll(bytes, basis) { return ocrText(bytes, basis, true); } // { text, tsv, winkel }
  // Wörter aus der Texterkennung (TSV) zu Zellen mit Stelle zusammenfassen: nahe Wörter einer Zeile = ein Begriff, große Lücke = neue Spalte.
  // Werte von 0 bis 1 bezogen auf das Foto; die kleine Geraderückung der Texterkennung wird zurückgedreht.
  function tsvZellen(tsv, seite, winkel) {
    var rows = String(tsv || '').split(/\r?\n/), W = 0, H = 0, woerter = [];
    rows.forEach(function (r) {
      var c = r.split('\t'); if (c.length < 12) return; var lv = +c[0];
      if (lv === 1) { W = +c[8]; H = +c[9]; return; }
      if (lv !== 5) return; var tx = c.slice(11).join(' ').trim(); if (!tx || +c[10] < 15) return;
      woerter.push({ k: c[2] + '.' + c[3] + '.' + c[4], x: +c[6], y: +c[7], w: +c[8], h: +c[9], t: tx });
    });
    if (!W || !H || !woerter.length) return [];
    var zl = {}, ord = []; woerter.forEach(function (o) { if (!zl[o.k]) { zl[o.k] = []; ord.push(o.k); } zl[o.k].push(o); });
    var cos = Math.cos(winkel || 0), sin = Math.sin(winkel || 0), cx = W / 2, cy = H / 2;
    var zur = function (x, y) { if (!winkel) return [x, y]; var dx = x - cx, dy = y - cy; return [cx + dx * cos + dy * sin, cy - dx * sin + dy * cos]; };
    var out = [], r4 = function (v) { return Math.round(Math.max(0, Math.min(1, v)) * 10000) / 10000; };
    ord.forEach(function (k) {
      var ws = zl[k].sort(function (a, b) { return a.x - b.x; }), hs = ws.map(function (o) { return o.h; }).sort(function (a, b) { return a - b; }), mh = hs[(hs.length / 2) | 0] || 10, grp = [];
      ws.forEach(function (o) { var g = grp[grp.length - 1], zahlA = /\d/.test(o.t); if (g && o.x - (g.x + g.w) < mh * 0.9 && !(zahlA && g.zahl === false && o.x - (g.x + g.w) > mh * 0.5)) { g.t += ' ' + o.t; g.w = o.x + o.w - g.x; g.y = Math.min(g.y, o.y); g.h = Math.max(g.y + g.h, o.y + o.h) - g.y; if (zahlA === false) g.zahl = false; } else grp.push({ x: o.x, y: o.y, w: o.w, h: o.h, t: o.t, zahl: zahlA }); });
      grp.forEach(function (g) {
        var t = g.t.replace(/(\d)[.,](\d\d)\s?[hH](?=\s|$)/g, '$1,$2 h'); if (!/^\s*[-−–+]?\d/.test(t)) t = t.replace(/[A-Za-zÄÖÜäöüß]{5,}/g, fotoWort);
        var a = zur(g.x, g.y), b = zur(g.x + g.w, g.y + g.h), c2 = zur(g.x + g.w, g.y), d2 = zur(g.x, g.y + g.h);
        var xs = [a[0], b[0], c2[0], d2[0]], ys = [a[1], b[1], c2[1], d2[1]];
        out.push({ s: t, p: seite, x0: r4(Math.min.apply(null, xs) / W), y0: r4(Math.min.apply(null, ys) / H), x1: r4(Math.max.apply(null, xs) / W), y1: r4(Math.max.apply(null, ys) / H) });
      });
    });
    return out;
  }
  function ocrText(bytes, basis, voll) {
    return new Promise(function (ok, fail) {
      try {
        if (!ocrW) { ocrW = new Worker((basis || '') + 'lib/ocr/worker.js'); ocrW.onmessage = function (ev) { var d = ev.data || {}, w = ocrWait[d.id]; if (!w) return; delete ocrWait[d.id]; if (d.ok) w[0](w[2] ? d : d.text); else w[1](new Error(d.msg || 'Texterkennung')); }; ocrW.onerror = function (e) { Object.keys(ocrWait).forEach(function (k) { ocrWait[k][1](new Error('Texterkennung konnte nicht starten')); }); ocrWait = {}; ocrW = null; }; }
        var id = ++ocrNr; ocrWait[id] = [ok, fail, !!voll]; ocrW.postMessage({ id: id, bytes: bytes }, [bytes.buffer]);
      } catch (e) { fail(e); }
    });
  }
  // Ein oder mehrere Fotos (Seiten desselben Lohnzettels) lesen. Alles bleibt auf dem Gerät.
  function leseFotos(files, basis) {
    var all = [], zellen = [], p = Promise.resolve();
    Array.prototype.forEach.call(files, function (f, nr) { p = p.then(function () { return bildLaden(f); }).then(function (b) { return fotoVorbereiten(b.q, b.w, b.h); }).then(function (by) { return ocrVoll(by, basis); }).then(function (r) { all = all.concat(fotoZeilen(r.text)); try { zellen = zellen.concat(tsvZellen(r.tsv, nr, r.winkel)); } catch (e) { } }); });
    return p.then(function () { all.foto = true; all.cells = []; return { lines: all, zellen: zellen, foto: true, hatText: all.join('').replace(/\s/g, '').length > 50 }; });
  }
  // Eingescanntes PDF (ohne Text): Seiten als Bild zeichnen und wie ein Foto lesen.
  function lesePdfBild(buf, fragePasswort, basis) {
    return ladeLib(basis).then(function (lib) {
      return new Promise(function (ok, fail) {
        var task = lib.getDocument({ data: buf.slice(0) });
        task.onPassword = function (cb, grund) { fragePasswort(grund === 2 ? 'falsch' : 'noetig').then(function (pw) { cb(pw); }, function () { fail(new Error('abgebrochen')); }); };
        task.promise.then(function (doc) {
          var all = [], zellen = [], p = Promise.resolve(), n = Math.min(doc.numPages, 4);
          for (var i = 1; i <= n; i++) (function (nr) {
            p = p.then(function () { return doc.getPage(nr); }).then(function (pg) {
              var v0 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: 2400 / Math.max(v0.width, v0.height) });
              var c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
              return pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise.then(function () { return fotoVorbereiten(c, c.width, c.height); });
            }).then(function (by) { return ocrVoll(by, basis); }).then(function (r) { all = all.concat(fotoZeilen(r.text)); if (nr <= 3) try { zellen = zellen.concat(tsvZellen(r.tsv, nr - 1, r.winkel)); } catch (e) { } });
          })(i);
          p.then(function () { all.foto = true; all.cells = []; ok({ lines: all, zellen: zellen, foto: true, hatText: all.join('').replace(/\s/g, '').length > 50 }); }, fail);
        }, fail);
      });
    });
  }
  // Rohtext für andere Zwecke (z. B. Dienstplan): Fotos oder PDF, alles auf dem Gerät
  function leseRoh(files, basis, opt) {
    var teile = [], p = Promise.resolve();
    Array.prototype.forEach.call(files, function (f) {
      p = p.then(function () {
        if (/pdf/i.test(f.type || '') || /\.pdf$/i.test(f.name || '')) {
          return f.arrayBuffer().then(function (buf) { var nein = function () { return Promise.reject(new Error('Kennwort')); }; return lesePdf(buf, nein, basis).then(function (o) { return o.hatText ? o : lesePdfBild(buf, nein, basis); }); }).then(function (o) { teile.push(o.lines.join('\n')); });
        }
        return bildLaden(f).then(function (b) { return fotoVorbereiten(b.q, b.w, b.h, opt); }).then(function (by) { return ocrText(by, basis); }).then(function (t) { teile.push(t); });
      });
    });
    return p.then(function () { return teile.join('\n'); });
  }
  // Lohnverrechnungsprogramm erkennen (steht meist in der Fuß- oder Kopfzeile); nur der Name, sonst nichts
  var PROG = [[/\bbmd\b|\bntcs\b/i, 'BMD'], [/\brzl\b/i, 'RZL'], [/\bdatev\b/i, 'DATEV'], [/sage\s*dpw|sagedpw|\bdpw\b/i, 'Sage DPW'], [/infoniqa/i, 'Infoniqa'],
    [/successfactors|\bsap\b/i, 'SAP'], [/p\s*&\s*i\s+loga|\bloga\b/i, 'P&I LOGA'], [/\badp\b/i, 'ADP'], [/personio/i, 'Personio'], [/lexware/i, 'Lexware'],
    [/agenda[\s\-]*(lohn|software)/i, 'Agenda'], [/addison/i, 'Addison'], [/edlohn|eurodata/i, 'eurodata'], [/winline|mesonic/i, 'Mesonic WinLine'], [/abacus/i, 'Abacus'], [/workday/i, 'Workday']];
  function programm(lines) { var t = (lines || []).map(String).join(' \n '); for (var i = 0; i < PROG.length; i++) if (PROG[i][0].test(t)) return PROG[i][1]; return null; }
  var api = { tsvZellen: tsvZellen, programm: programm, leseRoh: leseRoh, bauZeilen: bauZeilen, fotoZeilen: fotoZeilen, leseFotos: leseFotos, lesePdfBild: lesePdfBild, rechenprobe: rechenprobe, kopf: kopf,  zeigePdf: zeigePdf, pdfBilder: pdfBilder, parse: parse, norm: norm, zahl: zahl, NAMEN: NAMEN, zeilenAus: zeilenAus, lesePdf: lesePdf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.StundenLz = api;
})(typeof window !== 'undefined' ? window : globalThis);
