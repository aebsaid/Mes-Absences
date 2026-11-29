/* Règles de calcul, sans accès à l'écran (testables avec Node). Dates : "AAAA-MM-JJ". */
(function (root) {
  'use strict';
  const pad = n => String(n).padStart(2, '0');
  const iso = d => d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  const parse = s => new Date(s + 'T00:00:00Z');
  const addDays = (s, n) => { const d = parse(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
  const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(parse(s)) && iso(parse(s)) === s;
  const round = n => Math.round(n * 100) / 100;

  function easter(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
    const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
    return y + '-' + pad(month) + '-' + pad(day);
  }

  const cache = {};
  function holidays(y) {
    if (cache[y]) return cache[y];
    const p = easter(y);
    return (cache[y] = {
      [y + '-01-01']: "Jour de l'an",
      [addDays(p, 1)]: 'Lundi de Pâques',
      [y + '-05-01']: 'Fête du Travail',
      [y + '-05-08']: 'Victoire 1945',
      [addDays(p, 39)]: 'Ascension',
      [addDays(p, 50)]: 'Lundi de Pentecôte',
      [y + '-07-14']: 'Fête nationale',
      [y + '-08-15']: 'Assomption',
      [y + '-11-01']: 'Toussaint',
      [y + '-11-11']: 'Armistice 1918',
      [y + '-12-25']: 'Noël'
    });
  }
  const holidayName = s => holidays(+s.slice(0, 4))[s] || null;

  function isWorkDay(s, settings) {
    const wd = parse(s).getUTCDay();
    if (wd === 0 || wd === 6) return false;
    const h = holidayName(s);
    if (!h) return true;
    return h === 'Lundi de Pentecôte' && !!(settings && settings.pentecoteTravaillee);
  }

  /* Demi-journées occupées : [{date, am, pm}], jours travaillés uniquement.
     startPm : l'absence commence l'après-midi. endAm : elle finit à midi. */
  function slots(a, settings) {
    const out = [];
    if (!isDate(a.start) || !isDate(a.end) || a.end < a.start) return out;
    for (let d = a.start; d <= a.end; d = addDays(d, 1)) {
      if (!isWorkDay(d, settings)) continue;
      const am = !(d === a.start && a.startPm);
      const pm = !(d === a.end && a.endAm);
      if (am || pm) out.push({ date: d, am, pm });
    }
    return out;
  }
  const countDays = (a, settings, from, to) => slots(a, settings)
    .filter(s => (!from || s.date >= from) && (!to || s.date <= to))
    .reduce((n, s) => n + (s.am ? 0.5 : 0) + (s.pm ? 0.5 : 0), 0);

  function findOverlap(candidate, list, settings) {
    if (candidate.status === 'refuse') return null;
    const mine = new Map(slots(candidate, settings).map(s => [s.date, s]));
    return list.find(a => a.id !== candidate.id && a.status !== 'refuse' &&
      slots(a, settings).some(s => { const m = mine.get(s.date); return m && ((m.am && s.am) || (m.pm && s.pm)); })) || null;
  }

  const periodStart = s => { const y = +s.slice(0, 4); return (s.slice(5) >= '06-01' ? y : y - 1) + '-06-01'; };
  const monthEnd = (y, m) => iso(new Date(Date.UTC(y, m, 0))); // m : 1-12

  /* Solde d'un type à la date asOf.
     Départ + acquisitions en fin de mois + ajustements - absences, depuis settings.startDate.
     Les absences consomment d'abord le reliquat le plus ancien. */
  function balance(type, data, asOf) {
    const st = data.settings, begin = st.startDate;
    let old = type.initialOld || 0, cur = type.initialCurrent || 0, pending = 0;
    let acquired = 0, taken = 0;
    const events = [];
    const rate = type.monthlyRate || 0;
    let y = +begin.slice(0, 4), m = +begin.slice(5, 7);
    while (monthEnd(y, m) <= asOf) {
      events.push({ date: monthEnd(y, m), order: 1, add: rate });
      if (++m > 12) { m = 1; y++; }
    }
    (data.adjustments || []).filter(j => j.typeId === type.id && j.date >= begin && j.date <= asOf)
      .forEach(j => events.push({ date: j.date, order: 0, add: j.days }));
    data.absences.filter(a => a.typeId === type.id && a.status !== 'refuse').forEach(a => {
      slots(a, st).filter(s => s.date >= begin).forEach(s => {
        const n = (s.am ? 0.5 : 0) + (s.pm ? 0.5 : 0);
        if (a.status !== 'accepte') pending += n;
        else events.push({ date: s.date, order: 2, use: n });
      });
    });
    // Changements de période : 1er juin (report) ou 1er janvier (remise à zéro)
    for (let yr = +begin.slice(0, 4); yr <= +asOf.slice(0, 4) + 1; yr++) {
      const roll = yr + (type.resetYearly ? '-01-01' : '-06-01');
      if (roll > begin && roll <= asOf) events.push({ date: roll, order: -1, roll: true });
    }
    // Les absences acceptées à venir sont déduites dès maintenant
    events.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.order - b.order);
    const consume = n => {
      const fromOld = Math.min(Math.max(old, 0), n); old -= fromOld; cur -= n - fromOld;
    };
    let future = 0;
    for (const e of events) {
      if (e.use !== undefined) {
        if (e.date > asOf) future += e.use; else { consume(e.use); taken += e.use; }
      } else if (e.roll) {
        if (type.resetYearly) { old = 0; cur = Math.min(cur, 0); } else { old += cur; cur = 0; }
      } else { cur += e.add; acquired += e.add; }
    }
    consume(future);
    const available = old + cur;
    return {
      old: round(old), current: round(cur), available: round(available),
      acquired: round(acquired), taken: round(taken), planned: round(future),
      pending: round(pending), projected: round(available - pending)
    };
  }

  /* Rappels : demande à poser, justificatif maladie */
  function reminders(data, today, all) {
    const st = data.settings, out = [];
    for (const a of data.absences) {
      if (a.status === 'refuse') continue;
      const t = data.types.find(x => x.id === a.typeId);
      if (!t) continue;
      if (t.proof && !a.proofSent) {
        const due = addDays(a.start, 2);
        out.push({ kind: 'justificatif', id: a.id, from: a.start, date: a.start > today ? a.start : today, due,
          late: today > due, title: 'Justificatif à envoyer : ' + t.name });
      }
      if (!t.proof && a.status === 'prevu') {
        const when = addDays(a.start, -(st.requestLeadDays || 0));
        if (all || today >= when) out.push({ kind: 'demande', id: a.id, from: when, date: when > today ? when : today, due: a.start,
          late: today > a.start, title: 'Demande à poser : ' + t.name });
      }
    }
    return out.sort((a, b) => a.due < b.due ? -1 : 1);
  }

  /* Manque à gagner estimé : jours non rémunérés × heures par jour × tarif horaire.
     Accepté = confirmé ; Prévu et Demandé = en attente ; Refusé = ignoré. */
  const amount = (nbDays, settings) => round(nbDays * settings.hoursPerDay * settings.hourlyRate);
  function loss(data, from, to) {
    let days = 0, pendingDays = 0;
    for (const a of data.absences) {
      const t = data.types.find(x => x.id === a.typeId);
      if (!t || !t.unpaid || a.status === 'refuse') continue;
      const n = countDays(a, data.settings, from, to);
      if (a.status === 'accepte') days += n; else pendingDays += n;
    }
    return { days, pendingDays, hours: round(days * data.settings.hoursPerDay),
      amount: amount(days, data.settings), pendingAmount: amount(pendingDays, data.settings) };
  }

  function defaultData(today) {
    const type = (id, name, color, extra) => Object.assign({ id, name, color, hasBalance: false,
      monthlyRate: 0, initialOld: 0, initialCurrent: 0, resetYearly: false, proof: false, unpaid: false }, extra);
    return {
      version: 1,
      settings: { startDate: today.slice(0, 8) + '01', pentecoteTravaillee: false, requestLeadDays: 30,
        name: '', employer: '', notifications: false, hourlyRate: 0, hoursPerDay: 7 },
      types: [
        type('cp', 'Congés payés', '#1f6f5c', { hasBalance: true, monthlyRate: 25 / 12 }),
        type('rtt', 'RTT', '#3b5bdb', { hasBalance: true, monthlyRate: 10 / 12 }),
        type('recup', 'Récupération', '#7048a8', { hasBalance: true }),
        type('maladie', 'Maladie', '#c2410c', { proof: true }),
        type('sanssolde', 'Sans solde', '#6b7280', { unpaid: true }),
        type('famille', 'Événement familial', '#a61e4d'),
        type('formation', 'Formation', '#8a6d1d')
      ],
      absences: [], adjustments: []
    };
  }

  /* Contrôle d'un fichier de sauvegarde : renvoie une copie nettoyée ou lève une erreur. */
  function sanitize(raw, today) {
    const fail = () => { throw new Error('Fichier de sauvegarde non reconnu ou abîmé.'); };
    if (!raw || raw.version !== 1 || !Array.isArray(raw.types) || !Array.isArray(raw.absences) || !raw.settings) fail();
    const str = v => String(v == null ? '' : v).slice(0, 500);
    const num = v => Number.isFinite(+v) ? +v : 0;
    const id = v => /^[A-Za-z0-9_-]{1,40}$/.test(v) ? v : fail();
    const date = v => isDate(v) ? v : fail();
    const base = defaultData(today).settings, s = raw.settings;
    const types = raw.types.map(t => ({ id: id(t.id), name: str(t.name),
      color: /^#[0-9a-f]{6}$/i.test(t.color) ? t.color : '#6b7280', hasBalance: !!t.hasBalance,
      monthlyRate: num(t.monthlyRate), initialOld: num(t.initialOld), initialCurrent: num(t.initialCurrent),
      resetYearly: !!t.resetYearly, proof: !!t.proof,
      // Données d'avant cette option : seul « Sans solde » est non rémunéré
      unpaid: t.unpaid === undefined ? t.id === 'sanssolde' : !!t.unpaid }));
    const known = v => types.some(t => t.id === v) ? v : fail();
    return {
      version: 1,
      settings: { startDate: isDate(s.startDate) ? s.startDate : base.startDate,
        pentecoteTravaillee: !!s.pentecoteTravaillee, requestLeadDays: Math.max(0, num(s.requestLeadDays)),
        name: str(s.name), employer: str(s.employer), notifications: !!s.notifications,
        hourlyRate: Math.max(0, num(s.hourlyRate)),
        hoursPerDay: num(s.hoursPerDay) > 0 && num(s.hoursPerDay) <= 24 ? num(s.hoursPerDay) : base.hoursPerDay },
      types,
      absences: raw.absences.map(a => ({ id: id(a.id), typeId: known(a.typeId), start: date(a.start), end: date(a.end),
        startPm: !!a.startPm, endAm: !!a.endAm,
        status: ['prevu', 'demande', 'accepte', 'refuse'].includes(a.status) ? a.status : 'prevu',
        note: str(a.note), proofSent: !!a.proofSent })),
      adjustments: (Array.isArray(raw.adjustments) ? raw.adjustments : []).map(j => ({ id: id(j.id),
        typeId: known(j.typeId), date: date(j.date), days: num(j.days), note: str(j.note) }))
    };
  }

  const api = { addDays, isDate, parse, iso, easter, holidays, holidayName, isWorkDay, slots, countDays,
    findOverlap, periodStart, monthEnd, amount, loss, balance, reminders, defaultData, sanitize, round };
  if (typeof module !== 'undefined') module.exports = api; else root.Logic = api;
})(this);
