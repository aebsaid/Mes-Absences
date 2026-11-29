(function () {
  'use strict';
  const L = Logic, X = Exports, KEY = 'mesAbsences', LOCK = 'mesAbsencesLock';
  const $ = s => document.querySelector(s);
  const view = $('#view'), dialog = $('#dialog');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const fr = s => s.split('-').reverse().join('/');
  const nb = n => L.round(n).toLocaleString('fr-FR');
  const eur = n => n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
  const STATUS = { prevu: 'Prévu', demande: 'Demandé', accepte: 'Accepté', refuse: 'Refusé' };

  let data, tab = 'home', month = today().slice(0, 7), filterYear = '', broken = false;
  function load() {
    const raw = localStorage.getItem(KEY);
    if (!raw) { data = L.defaultData(today()); return; }
    try { data = L.sanitize(JSON.parse(raw), today()); }
    catch (e) { broken = true; data = L.defaultData(today()); }
  }
  function save() {
    // Des données illisibles ne sont jamais écrasées : on en garde une copie.
    if (broken) { localStorage.setItem(KEY + '.secours', localStorage.getItem(KEY)); broken = false; }
    try { localStorage.setItem(KEY, JSON.stringify(data)); }
    catch (e) { toast("Enregistrement impossible : mémoire du téléphone pleine ou bloquée."); }
    syncReminders();
  }
  const typeOf = id => data.types.find(t => t.id === id);
  const days = a => L.countDays(a, data.settings);
  const period = a => (a.start === a.end ? fr(a.start) + (a.startPm ? ' (après-midi)' : a.endAm ? ' (matin)' : '')
    : fr(a.start) + (a.startPm ? ' après-midi' : '') + ' → ' + fr(a.end) + (a.endAm ? ' midi' : ''));
  const sorted = () => [...data.absences].sort((a, b) => a.start < b.start ? -1 : 1);

  let toastTimer;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 4000);
  }
  function open(html) { dialog.innerHTML = html; if (!dialog.open) dialog.showModal(); dialog.scrollTop = 0; }

  async function deliver(name, content, mime) {
    const file = new File([content], name, { type: mime });
    open(`<h3>Fichier prêt</h3><p>${esc(name)}</p><div class="buttons"><button class="primary" id="dl">Télécharger</button>` +
      (navigator.canShare && navigator.canShare({ files: [file] }) ? '<button id="share">Partager</button>' : '') +
      '<button id="close">Fermer</button></div>');
    $('#dl').onclick = () => {
      const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000); dialog.close();
    };
    if ($('#share')) $('#share').onclick = () => navigator.share({ files: [file] }).then(() => dialog.close()).catch(() => {});
    $('#close').onclick = () => dialog.close();
  }

  /* ---------- Écrans ---------- */
  const card = a => {
    const t = typeOf(a.typeId);
    return `<button class="card item" data-abs="${a.id}"><div class="row"><b><span class="dot" style="background:${t.color}"></span>${esc(t.name)}</b><span>${nb(days(a))} j${t.unpaid && data.settings.hourlyRate && a.status !== 'refuse' ? ' · −' + eur(L.amount(days(a), data.settings)) : ''}</span></div>
      <div class="muted">${period(a)} · ${STATUS[a.status]}${a.note ? ' · ' + esc(a.note) : ''}</div></button>`;
  };

  function lossSection(now) {
    if (!data.types.some(t => t.unpaid)) return '';
    const year = now.slice(0, 4), all = L.loss(data, year + '-01-01', year + '-12-31');
    const head = `<h2>Manque à gagner ${year}</h2>`;
    if (!data.settings.hourlyRate) return head + '<div class="card"><p class="muted">Indiquez votre tarif horaire pour estimer le coût des absences sans solde.</p><button data-go="settings">Indiquer mon tarif</button></div>';
    const months = [];
    for (let m = 1; m <= 12; m++) {
      const key = year + '-' + String(m).padStart(2, '0'), l = L.loss(data, key + '-01', L.monthEnd(+year, m));
      if (l.days || l.pendingDays) months.push(`<div class="row muted"><span>${L.parse(key + '-01').toLocaleDateString('fr-FR', { month: 'long', timeZone: 'UTC' })} · ${nb(l.days + l.pendingDays)} j</span>
        <span>${l.days ? eur(l.amount) : ''}${l.pendingDays ? (l.days ? ' + ' : '') + eur(l.pendingAmount) + ' en attente' : ''}</span></div>`);
    }
    return head + `<div class="card"><div class="row"><b>Accepté (${nb(all.days)} j · ${nb(all.hours)} h)</b><span class="big">${eur(all.amount)}</span></div>
      <div class="muted">En attente : ${eur(all.pendingAmount)}</div>${months.join('')}
      <p class="muted">Estimation : ${nb(data.settings.hoursPerDay)} h par jour × ${eur(data.settings.hourlyRate)} de l'heure.</p></div>`;
  }

  const screens = {
    home() {
      const now = today();
      const rem = L.reminders(data, now);
      const next = sorted().filter(a => a.end >= now && a.status !== 'refuse').slice(0, 5);
      const setup = localStorage.getItem(KEY) ? '' : `<div class="card warn"><b>Pour commencer</b><p>Indiquez vos soldes actuels (bulletin de paie) et vos taux d'acquisition.</p><button class="primary" data-go="settings">Régler mes soldes</button></div>`;
      return setup + (broken ? '<div class="card warn">Les données enregistrées sont illisibles. Restaurez une sauvegarde dans Réglages.</div>' : '') +
        (rem.length ? '<h2>À faire</h2>' + rem.map(r => `<div class="card warn"><b>${esc(r.title)}</b>
          <div class="${r.late ? 'bad' : 'muted'}">${r.late ? 'En retard — échéance' : 'Avant le'} ${fr(r.due)}</div>
          <div class="buttons">${r.kind === 'justificatif' ? `<button data-proof="${r.id}">Envoyé</button>` : `<button data-asked="${r.id}">Demande posée</button>`}
          <button data-cal="${r.id}" data-kind="${r.kind}">Ajouter à mon agenda</button></div></div>`).join('') : '') +
        `<h2>Soldes au ${fr(now)}</h2>` + data.types.filter(t => t.hasBalance).map(t => {
          const b = L.balance(t, data, now);
          return `<div class="card"><div class="row"><b><span class="dot" style="background:${t.color}"></span>${esc(t.name)}</b>
            <span class="big ${b.available < 0 ? 'bad' : ''}">${nb(b.available)}</span></div>
            <div class="muted">${t.resetYearly ? 'Année en cours ' + nb(b.current) : 'Reliquat ' + nb(b.old) + ' · période en cours ' + nb(b.current)}</div>
            <div class="muted">Déjà déduit à venir : ${nb(b.planned)} · en attente : ${nb(b.pending)} · solde si tout est accepté : <b>${nb(b.projected)}</b></div>
            <button class="link" data-adjust="${t.id}">Ajouter ou retirer des jours</button></div>`;
        }).join('') + lossSection(now) +
        '<h2>Prochaines absences</h2>' + (next.map(card).join('') || '<p class="muted">Aucune absence à venir. Touchez + pour en ajouter une.</p>');
    },
    calendar() {
      const [y, m] = month.split('-').map(Number);
      const first = month + '-01', offset = (L.parse(first).getUTCDay() + 6) % 7;
      const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const marks = {};
      data.absences.filter(a => a.status !== 'refuse').forEach(a => L.slots(a, data.settings).forEach(s => {
        const mk = marks[s.date] || (marks[s.date] = '');
        const bar = c => `<i class="${c}${a.status === 'accepte' ? '' : ' wait'}" style="background:${typeOf(a.typeId).color}"></i>`;
        marks[s.date] = mk + (s.am ? bar('am') : '') + (s.pm ? bar('pm') : '');
      }));
      let cells = 'lun mar mer jeu ven sam dim'.split(' ').map(d => `<span>${d}</span>`).join('') + '<span></span>'.repeat(offset);
      const hols = [];
      for (let i = 1; i <= count; i++) {
        const d = month + '-' + String(i).padStart(2, '0'), h = L.holidayName(d);
        if (h) hols.push(`${i} : ${h}`);
        cells += `<button data-day="${d}" aria-label="${fr(d)}" class="${L.isWorkDay(d, data.settings) ? '' : 'off'}${h ? ' hol' : ''}${d === today() ? ' today' : ''}">${i}${marks[d] || ''}</button>`;
      }
      const label = L.parse(first).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
      return `<div class="row"><button data-month="-1" aria-label="Mois précédent">‹</button><b>${label}</b><button data-month="1" aria-label="Mois suivant">›</button></div>
        <div class="card"><div class="cal">${cells}</div></div>
        <p class="muted">Barre du haut : matin. Barre du bas : après-midi. Barre pâle : pas encore accepté. Contour en tirets : jour férié.</p>
        ${hols.length ? '<p class="muted">Fériés — ' + hols.join(' · ') + '</p>' : ''}`;
    },
    list() {
      const years = [...new Set(data.absences.map(a => a.start.slice(0, 4)))].sort().reverse();
      if (!years.includes(filterYear)) filterYear = '';
      const items = sorted().reverse().filter(a => !filterYear || a.start.startsWith(filterYear));
      return `<label>Année<select id="year"><option value="">Toutes</option>${years.map(y => `<option ${y === filterYear ? 'selected' : ''}>${y}</option>`).join('')}</select></label>` +
        (items.map(card).join('') || '<p class="muted">Aucune absence enregistrée.</p>');
    },
    export() {
      const from = L.periodStart(today()), to = L.addDays((+from.slice(0, 4) + 1) + '-06-01', -1);
      const pending = sorted().filter(a => a.status === 'prevu' || a.status === 'demande');
      return `<div class="card"><h3>Relevé personnel</h3><label>Du<input type="date" id="from" value="${from}"></label><label>Au<input type="date" id="to" value="${to}"></label>
        <div class="buttons"><button class="primary" id="pdf">PDF</button><button id="xlsx">Excel</button></div></div>
        <div class="card"><h3>Demande de congé</h3>${pending.length ? `<label>Absence prévue ou demandée<select id="req">${pending.map(a => `<option value="${a.id}">${esc(typeOf(a.typeId).name)} — ${period(a)}</option>`).join('')}</select></label>
        <div class="buttons"><button class="primary" id="reqpdf">Créer le PDF à signer</button></div>` : '<p class="muted">Ajoutez une absence au statut « Prévu » ou « Demandé ».</p>'}</div>`;
    },
    settings() {
      const s = data.settings, lock = JSON.parse(localStorage.getItem(LOCK) || 'null');
      return `<h2>Soldes de départ</h2><form id="general" class="card">
        <label>Début du suivi (1er jour du mois qui suit votre dernier bulletin de paie)<input type="date" name="startDate" value="${s.startDate}" required></label>
        <p class="muted">Seules les absences à partir de cette date sont déduites. L'acquisition est ajoutée à chaque fin de mois.</p>
        <label>Mon nom (pour les PDF)<input name="name" value="${esc(s.name)}"></label>
        <label>Employeur ou responsable<input name="employer" value="${esc(s.employer)}"></label>
        <label>Tarif horaire en euros (pour les absences sans solde)<input type="number" min="0" step="any" inputmode="decimal" name="hourlyRate" value="${s.hourlyRate || ''}"></label>
        <label>Heures travaillées par jour (7 pour 35 h sur 5 jours)<input type="number" min="0.25" max="24" step="any" inputmode="decimal" name="hoursPerDay" value="${s.hoursPerDay}" required></label>
        <label>Me rappeler de poser une demande (jours avant le départ)<input type="number" min="0" max="365" name="requestLeadDays" value="${s.requestLeadDays}"></label>
        <label class="check"><input type="checkbox" name="pentecoteTravaillee" ${s.pentecoteTravaillee ? 'checked' : ''}>Je travaille le lundi de Pentecôte</label>
        <button class="primary">Enregistrer</button></form>
        <h2>Types d'absence, taux et soldes</h2>${data.types.map(t => `<button class="card item" data-type="${t.id}"><b><span class="dot" style="background:${t.color}"></span>${esc(t.name)}</b>
          <div class="muted">${t.hasBalance ? '+' + nb(t.monthlyRate) + ' j/mois · départ ' + nb(t.initialOld + t.initialCurrent) + ' j' : 'Sans solde suivi'}${t.proof ? ' · justificatif' : ''}${t.unpaid ? ' · non rémunéré' : ''}</div></button>`).join('')}
        <button data-type="">Ajouter un type</button>
        ${data.adjustments.length ? '<h2>Ajustements</h2>' + data.adjustments.map(j => `<div class="card row"><span>${fr(j.date)} · ${esc(typeOf(j.typeId).name)} · ${j.days > 0 ? '+' : ''}${nb(j.days)} j ${esc(j.note)}</span><button class="danger" data-deladj="${j.id}">Supprimer</button></div>`).join('') : ''}
        <h2>Rappels</h2><div class="card"><p class="muted">Les rappels s'affichent à l'ouverture. Application fermée, les notifications ne sont pas garanties : pour une alerte fiable, utilisez « Ajouter à mon agenda ».</p>
        <button id="notif">${s.notifications ? 'Désactiver les notifications' : 'Activer les notifications'}</button></div>
        <h2>Verrouillage</h2><div class="card"><p class="muted">Protège l'ouverture de l'application. Les données ne sont pas chiffrées.</p>
        <div class="buttons"><button id="pin">${lock ? 'Changer le code' : 'Définir un code'}</button>${lock ? '<button id="unpin">Retirer le code</button><button id="bio">' + (lock.cred ? "Désactiver l'empreinte" : "Activer l'empreinte") + '</button>' : ''}</div></div>
        <h2>Sauvegarde</h2><div class="card"><p class="muted">Vos données restent sur ce téléphone. Sauvegardez-les régulièrement hors du téléphone (le code de verrouillage n'est pas inclus).</p>
        <div class="buttons"><button class="primary" id="backup">Sauvegarder</button><button id="restore">Restaurer</button></div><input type="file" id="file" accept=".json,application/json" hidden></div>`;
    }
  };

  function render() {
    view.innerHTML = screens[tab]();
    document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    $('#add').hidden = tab === 'settings' || tab === 'export';
  }

  /* ---------- Formulaires ---------- */
  function absenceForm(a) {
    const isNew = !data.absences.some(x => x.id === a.id);
    open(`<form id="f"><h3>${isNew ? 'Nouvelle absence' : "Modifier l'absence"}</h3>
      <label>Type<select name="typeId">${data.types.map(t => `<option value="${t.id}" ${t.id === a.typeId ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
      <label>Du<input type="date" name="start" value="${a.start}" required></label>
      <label class="check"><input type="checkbox" name="startPm" ${a.startPm ? 'checked' : ''}>Commence l'après-midi</label>
      <label>Au<input type="date" name="end" value="${a.end}" required></label>
      <label class="check"><input type="checkbox" name="endAm" ${a.endAm ? 'checked' : ''}>Se termine à midi</label>
      <label>Statut<select name="status">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${k === a.status ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label>Note<input name="note" value="${esc(a.note)}" maxlength="500"></label>
      <label class="check" id="proofRow"><input type="checkbox" name="proofSent" ${a.proofSent ? 'checked' : ''}>Justificatif envoyé</label>
      <p id="count" aria-live="polite"></p>
      <div class="buttons"><button class="primary">Enregistrer</button><button type="button" id="close">Annuler</button>
      ${isNew ? '' : '<button type="button" id="ag">Agenda</button><button type="button" class="danger" id="del">Supprimer</button>'}</div></form>`);
    const f = $('#f');
    const read = () => { const e = f.elements; return { id: a.id, typeId: e.typeId.value, start: e.start.value, end: e.end.value,
      startPm: e.startPm.checked, endAm: e.endAm.checked, status: e.status.value, note: e.note.value.trim(), proofSent: e.proofSent.checked }; };
    const update = ev => {
      if (ev && ev.target.name === 'start' && f.elements.end.value < f.elements.start.value) f.elements.end.value = f.elements.start.value;
      const v = read();
      const cost = typeOf(v.typeId).unpaid && v.status !== 'refuse'
        ? (data.settings.hourlyRate ? ' · Manque à gagner estimé : ' + eur(L.amount(days(v), data.settings)) : ' · Tarif horaire à indiquer dans Réglages') : '';
      $('#count').textContent = 'Jours décomptés : ' + nb(days(v)) + cost;
      $('#proofRow').hidden = !typeOf(v.typeId).proof;
      // Un arrêt maladie ne se « demande » pas : il est enregistré comme accepté.
      if (ev && ev.target.name === 'typeId' && isNew) f.elements.status.value = typeOf(v.typeId).proof ? 'accepte' : 'prevu';
    };
    f.oninput = update; update();
    f.onsubmit = ev => {
      ev.preventDefault();
      const v = read();
      if (!L.isDate(v.start) || !L.isDate(v.end) || v.end < v.start) return alert('La date de fin doit suivre la date de début.');
      if (L.parse(v.end) - L.parse(v.start) > 1100 * 864e5) return alert('Une absence ne peut pas dépasser 3 ans.');
      if (!days(v)) return alert('Cette période ne contient aucun jour travaillé.');
      const other = L.findOverlap(v, data.absences, data.settings);
      if (other) return alert('Chevauchement avec : ' + typeOf(other.typeId).name + ', ' + period(other));
      data.absences = data.absences.filter(x => x.id !== v.id).concat(v);
      save(); dialog.close(); render();
      const t = typeOf(v.typeId);
      if (t.hasBalance && L.balance(t, data, today()).projected < 0) toast('Attention : le solde ' + t.name + ' devient négatif.');
    };
    $('#close').onclick = () => dialog.close();
    if (!isNew) {
      $('#ag').onclick = () => deliver('absence.ics', X.ics([{ uid: a.id, start: a.start, endExclusive: L.addDays(a.end, 1), title: typeOf(a.typeId).name }]), 'text/calendar');
      $('#del').onclick = () => { if (confirm('Supprimer cette absence ?')) { data.absences = data.absences.filter(x => x.id !== a.id); save(); dialog.close(); render(); } };
    }
  }
  const newAbsence = date => absenceForm({ id: uid(), typeId: data.types[0].id, start: date, end: date, startPm: false, endAm: false, status: 'prevu', note: '', proofSent: false });

  function typeForm(id) {
    const t = typeOf(id) || { id: uid(), name: '', color: '#0b7285', hasBalance: false, monthlyRate: 0, initialOld: 0, initialCurrent: 0, resetYearly: false, proof: false, unpaid: false };
    const num = (label, name) => `<label>${label}<input type="number" step="any" name="${name}" value="${L.round(t[name] * 1000) / 1000}"></label>`;
    open(`<form id="f"><h3>${id ? 'Modifier le type' : 'Nouveau type'}</h3>
      <label>Nom<input name="name" value="${esc(t.name)}" required maxlength="40"></label>
      <label>Couleur<input type="color" name="color" value="${t.color}"></label>
      <label class="check"><input type="checkbox" name="hasBalance" ${t.hasBalance ? 'checked' : ''}>Suivre un solde</label>
      <div id="bal">${num('Jours acquis par mois', 'monthlyRate')}${num('Solde de départ : reliquat des périodes précédentes', 'initialOld')}${num('Solde de départ : acquis sur la période en cours', 'initialCurrent')}
      <label class="check"><input type="checkbox" name="resetYearly" ${t.resetYearly ? 'checked' : ''}>Remettre à zéro chaque 1er janvier (sinon report sans limite)</label></div>
      <label class="check"><input type="checkbox" name="proof" ${t.proof ? 'checked' : ''}>Justificatif à envoyer (rappel)</label>
      <label class="check"><input type="checkbox" name="unpaid" ${t.unpaid ? 'checked' : ''}>Non rémunéré (calculer le manque à gagner)</label>
      <div class="buttons"><button class="primary">Enregistrer</button><button type="button" id="close">Annuler</button>${id ? '<button type="button" class="danger" id="del">Supprimer</button>' : ''}</div></form>`);
    const f = $('#f'), e = f.elements;
    const update = () => { $('#bal').hidden = !e.hasBalance.checked; };
    f.onchange = update; update();
    f.onsubmit = ev => {
      ev.preventDefault();
      if (!e.name.value.trim()) return alert('Donnez un nom à ce type.');
      // Un champ laissé tel quel conserve la valeur exacte (ex. 25/12 jours par mois).
      const val = n => e[n].value === e[n].defaultValue ? t[n] : (+e[n].value || 0);
      const v = { id: t.id, name: e.name.value.trim(), color: e.color.value, hasBalance: e.hasBalance.checked, monthlyRate: val('monthlyRate'),
        initialOld: val('initialOld'), initialCurrent: val('initialCurrent'), resetYearly: e.resetYearly.checked, proof: e.proof.checked, unpaid: e.unpaid.checked };
      const i = data.types.findIndex(x => x.id === v.id);
      if (i < 0) data.types.push(v); else data.types[i] = v;
      save(); dialog.close(); render();
    };
    $('#close').onclick = () => dialog.close();
    if (id) $('#del').onclick = () => {
      if (data.absences.some(a => a.typeId === id)) return alert('Ce type est utilisé par des absences : supprimez-les ou changez leur type.');
      if (data.types.length === 1) return alert('Gardez au moins un type.');
      if (!confirm('Supprimer ce type ?')) return;
      data.types = data.types.filter(x => x.id !== id);
      data.adjustments = data.adjustments.filter(j => j.typeId !== id);
      save(); dialog.close(); render();
    };
  }

  function adjustForm(typeId) {
    open(`<form id="f"><h3>${esc(typeOf(typeId).name)} : ajuster</h3>
      <label>Nombre de jours (négatif pour retirer)<input type="number" step="0.01" name="days" required></label>
      <label>Date<input type="date" name="date" value="${today()}" min="${data.settings.startDate}" max="${today()}" required></label>
      <label>Motif<input name="note" maxlength="200"></label>
      <div class="buttons"><button class="primary">Enregistrer</button><button type="button" id="close">Annuler</button></div></form>`);
    $('#f').onsubmit = ev => {
      ev.preventDefault(); const e = ev.target.elements;
      if (!+e.days.value) return alert('Indiquez un nombre de jours.');
      data.adjustments.push({ id: uid(), typeId, date: e.date.value, days: +e.days.value, note: e.note.value.trim() });
      save(); dialog.close(); render();
    };
    $('#close').onclick = () => dialog.close();
  }

  /* ---------- Exports ---------- */
  function report() {
    const from = $('#from').value, to = $('#to').value;
    if (!L.isDate(from) || !L.isDate(to) || to < from) { alert('Vérifiez les dates.'); return null; }
    const rows = sorted().map(a => ({ a, n: L.countDays(a, data.settings, from, to) })).filter(r => r.n > 0)
      .map(({ a, n }) => [typeOf(a.typeId).name, fr(a.start) + (a.startPm ? ' ap.-midi' : ''), fr(a.end) + (a.endAm ? ' midi' : ''), n, STATUS[a.status], a.note]);
    const balances = data.types.filter(t => t.hasBalance).map(t => {
      const b = L.balance(t, data, today());
      return [t.name, b.old, b.current, b.available, b.pending, b.projected];
    });
    const l = L.loss(data, from, to);
    const losses = data.settings.hourlyRate && (l.days || l.pendingDays)
      ? [['Accepté', l.days, l.hours, data.settings.hourlyRate, l.amount],
        ['En attente', l.pendingDays, L.round(l.pendingDays * data.settings.hoursPerDay), data.settings.hourlyRate, l.pendingAmount]] : [];
    return { from, to, rows, balances, losses };
  }
  const HEAD = ['Type', 'Début', 'Fin', 'Jours', 'Statut', 'Note'];
  const BHEAD = ['Type', 'Reliquat', 'En cours', 'Disponible', 'En attente', 'Prévisionnel'];
  const LHEAD = ['Sans solde', 'Jours', 'Heures', 'Tarif horaire (€)', 'Manque à gagner (€)'];
  function reportPdf() {
    const r = report(); if (!r) return;
    const w = [105, 80, 80, 40, 60, 130], bw = [145, 70, 70, 70, 70, 70];
    deliver(`releve-${r.from}-${r.to}.pdf`, X.pdf([
      { text: "Relevé d'absences", size: 18, bold: true }, { text: data.settings.name },
      { text: `Période du ${fr(r.from)} au ${fr(r.to)}` },
      { text: `Soldes au ${fr(today())}`, bold: true, gap: 14 }, { row: BHEAD, widths: bw, bold: true },
      ...r.balances.map(b => ({ row: b.map(v => typeof v === 'number' ? nb(v) : v), widths: bw })),
      { text: 'Absences (jours comptés sur la période)', bold: true, gap: 14 }, { row: HEAD, widths: w, bold: true },
      ...r.rows.map(row => ({ row: row.map(v => typeof v === 'number' ? nb(v) : v), widths: w })),
      ...(r.losses.length ? [{ text: 'Manque à gagner estimé', bold: true, gap: 14 }, { row: LHEAD, widths: [115, 60, 60, 110, 150], bold: true },
        ...r.losses.map(row => ({ row: row.map(v => typeof v === 'number' ? nb(v) : v), widths: [115, 60, 60, 110, 150] }))] : [])
    ]), 'application/pdf');
  }
  function reportXlsx() {
    const r = report(); if (!r) return;
    deliver(`releve-${r.from}-${r.to}.xlsx`, X.xlsx([{ name: 'Absences', rows: [HEAD, ...r.rows] }, { name: 'Soldes', rows: [BHEAD, ...r.balances] },
      ...(r.losses.length ? [{ name: 'Manque à gagner', rows: [LHEAD, ...r.losses] }] : [])]),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  }
  function requestPdf() {
    const a = data.absences.find(x => x.id === $('#req').value), t = typeOf(a.typeId), s = data.settings;
    const back = L.slots({ start: a.endAm ? a.end : L.addDays(a.end, 1), end: L.addDays(a.end, 20), startPm: !!a.endAm }, s)[0];
    deliver(`demande-${a.start}.pdf`, X.pdf([
      { text: s.name || 'Nom : ______________________' },
      { text: 'À l’attention de : ' + (s.employer || '______________________'), gap: 20 },
      { text: 'Fait le ' + fr(today()), gap: 10 },
      { text: 'Demande d’absence — ' + t.name, size: 16, bold: true, gap: 30 },
      { text: 'Madame, Monsieur,', gap: 20 },
      { text: `Je sollicite l’autorisation de m’absenter au titre de : ${t.name}.`, gap: 8 },
      { text: `Du ${fr(a.start)}${a.startPm ? ' (à partir de l’après-midi)' : ''} au ${fr(a.end)}${a.endAm ? ' (jusqu’à midi)' : ' inclus'}, soit ${nb(days(a))} jour(s) ouvré(s).`, gap: 8 },
      { text: back ? 'Reprise prévue le ' + fr(back.date) + (back.am ? '.' : ' après-midi.') : '' },
      { text: a.note ? 'Précision : ' + a.note : '', gap: 8 },
      { text: 'Je vous prie d’agréer, Madame, Monsieur, mes salutations distinguées.', gap: 16 },
      { text: 'Signature du salarié :', gap: 40 },
      { text: 'Décision :   [  ] Accordé      [  ] Refusé', gap: 60 },
      { text: 'Date et signature du responsable :', gap: 20 }
    ]), 'application/pdf');
  }

  /* ---------- Rappels ---------- */
  async function syncReminders() {
    if (!('caches' in window)) return;
    const list = data.settings.notifications ? L.reminders(data, today(), true).map(r => ({ id: r.kind + r.id, from: r.from, title: r.title, due: r.due })) : [];
    try {
      const c = await caches.open('rappels');
      await c.put('rappels.json', new Response(JSON.stringify(list)));
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && reg.active) reg.active.postMessage('check');
    } catch (e) { /* rappels visibles à l'écran dans tous les cas */ }
  }
  async function toggleNotifications() {
    const s = data.settings;
    if (!s.notifications) {
      if (!('Notification' in window) || await Notification.requestPermission() !== 'granted') return toast('Notifications refusées ou non disponibles.');
      s.notifications = true;
      try { const reg = await navigator.serviceWorker.ready; await reg.periodicSync.register('rappels', { minInterval: 12 * 3600e3 }); } catch (e) { /* non pris en charge */ }
    } else s.notifications = false;
    save(); render();
  }
  function addToCalendar(id, kind) {
    const r = L.reminders(data, today()).find(x => x.id === id && x.kind === kind);
    const day = r.date, end = L.addDays(day, 1), compact = d => d.replace(/-/g, '');
    const url = 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(r.title) + `&dates=${compact(day)}/${compact(end)}`;
    open(`<h3>Ajouter à mon agenda</h3><p>${esc(r.title)}, le ${fr(day)}</p><p class="muted">Google Agenda reçoit seulement le titre et la date. Vérifiez la notification de l'événement avant d'enregistrer.</p>
      <div class="buttons"><a href="${url}" target="_blank" rel="noopener"><button class="primary">Google Agenda</button></a><button id="ics">Fichier .ics</button><button id="close">Fermer</button></div>`);
    $('#ics').onclick = () => deliver('rappel.ics', X.ics([{ uid: kind + id, start: day, endExclusive: end, title: r.title }]), 'text/calendar');
    $('#close').onclick = () => dialog.close();
  }

  /* ---------- Verrouillage ---------- */
  const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b)));
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const random = n => crypto.getRandomValues(new Uint8Array(n));
  async function hash(pin, salt) {
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
    return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 200000 }, k, 256));
  }
  const getLock = () => JSON.parse(localStorage.getItem(LOCK) || 'null');
  function lockNow() {
    const lock = getLock(), box = $('#lock');
    if (!lock) return;
    if (dialog.open) dialog.close();
    document.querySelectorAll('header,main,nav,#add').forEach(e => { e.inert = true; e.style.visibility = 'hidden'; });
    box.hidden = false;
    box.innerHTML = `<h3>Application verrouillée</h3><form><input type="password" inputmode="numeric" autocomplete="off" aria-label="Code" maxlength="8">
      <div class="buttons"><button class="primary">Ouvrir</button>${lock.cred ? '<button type="button" id="usebio">Empreinte</button>' : ''}</div></form><p class="bad" id="err"></p>
      <button class="link" id="forgot">Code oublié</button>`;
    const unlock = () => { box.hidden = true; box.innerHTML = ''; document.querySelectorAll('header,main,nav,#add').forEach(e => { e.inert = false; e.style.visibility = ''; }); };
    let fails = 0;
    box.querySelector('form').onsubmit = async ev => {
      ev.preventDefault();
      const input = box.querySelector('input'), btn = box.querySelector('.primary');
      btn.disabled = true;
      if (await hash(input.value, unb64(lock.salt)) === lock.hash) return unlock();
      input.value = ''; $('#err').textContent = 'Code incorrect.';
      setTimeout(() => { btn.disabled = false; }, ++fails > 4 ? 30000 : 500);
    };
    if (lock.cred) $('#usebio').onclick = async () => {
      try {
        await navigator.credentials.get({ publicKey: { challenge: random(32), allowCredentials: [{ type: 'public-key', id: unb64(lock.cred) }], userVerification: 'required' } });
        unlock();
      } catch (e) { $('#err').textContent = 'Empreinte non reconnue, saisissez le code.'; }
    };
    $('#forgot').onclick = () => {
      if (!confirm('Seule solution : effacer TOUTES les données de ce téléphone. Vous pourrez ensuite restaurer une sauvegarde. Continuer ?')) return;
      localStorage.removeItem(KEY); localStorage.removeItem(KEY + '.secours'); localStorage.removeItem(LOCK);
      caches && caches.delete('rappels'); location.reload();
    };
  }
  function pinForm() {
    open(`<form id="f"><h3>Code de verrouillage</h3><label>Nouveau code (4 à 8 chiffres)<input type="password" inputmode="numeric" name="a" pattern="[0-9]{4,8}" required></label>
      <label>Confirmez<input type="password" inputmode="numeric" name="b" required></label>
      <div class="buttons"><button class="primary">Enregistrer</button><button type="button" id="close">Annuler</button></div></form>`);
    $('#f').onsubmit = async ev => {
      ev.preventDefault(); const e = ev.target.elements;
      if (e.a.value !== e.b.value) return alert('Les deux codes sont différents.');
      const salt = random(16);
      localStorage.setItem(LOCK, JSON.stringify(Object.assign(getLock() || {}, { salt: b64(salt), hash: await hash(e.a.value, salt) })));
      dialog.close(); render(); toast('Code enregistré.');
    };
    $('#close').onclick = () => dialog.close();
  }
  async function toggleBio() {
    const lock = getLock();
    if (lock.cred) delete lock.cred;
    else try {
      const c = await navigator.credentials.create({ publicKey: { challenge: random(32), rp: { name: 'Mes absences' },
        user: { id: random(16), name: 'moi', displayName: 'Moi' }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' } } });
      lock.cred = b64(c.rawId);
    } catch (e) { return toast("Empreinte non disponible sur cet appareil."); }
    localStorage.setItem(LOCK, JSON.stringify(lock)); render();
  }

  /* ---------- Événements ---------- */
  document.querySelector('nav').onclick = e => { if (e.target.dataset.tab) { tab = e.target.dataset.tab; render(); window.scrollTo(0, 0); } };
  $('#add').onclick = () => newAbsence(today());
  view.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset, find = id => data.absences.find(a => a.id === id);
    if (d.abs) absenceForm(find(d.abs));
    else if (d.go) { tab = d.go; render(); }
    else if (d.day) {
      const here = data.absences.filter(a => a.start <= d.day && a.end >= d.day);
      if (!here.length) return newAbsence(d.day);
      open(`<h3>${fr(d.day)}</h3>${here.map(card).join('')}<div class="buttons"><button class="primary" id="more">Ajouter</button><button id="close">Fermer</button></div>`);
      dialog.querySelectorAll('[data-abs]').forEach(x => { x.onclick = () => absenceForm(find(x.dataset.abs)); });
      $('#more').onclick = () => newAbsence(d.day); $('#close').onclick = () => dialog.close();
    }
    else if (d.month) { const x = L.parse(month + '-01'); x.setUTCMonth(x.getUTCMonth() + +d.month); month = L.iso(x).slice(0, 7); render(); }
    else if (d.proof) { find(d.proof).proofSent = true; save(); render(); }
    else if (d.asked) { find(d.asked).status = 'demande'; save(); render(); }
    else if (d.cal) addToCalendar(d.cal, d.kind);
    else if (d.adjust) adjustForm(d.adjust);
    else if (d.type !== undefined) typeForm(d.type);
    else if (d.deladj) { if (confirm('Supprimer cet ajustement ?')) { data.adjustments = data.adjustments.filter(j => j.id !== d.deladj); save(); render(); } }
    else if (b.id === 'pdf') reportPdf();
    else if (b.id === 'xlsx') reportXlsx();
    else if (b.id === 'reqpdf') requestPdf();
    else if (b.id === 'notif') toggleNotifications();
    else if (b.id === 'pin') pinForm();
    else if (b.id === 'unpin') { if (confirm('Retirer le verrouillage ?')) { localStorage.removeItem(LOCK); render(); } }
    else if (b.id === 'bio') toggleBio();
    else if (b.id === 'backup') deliver(`mes-absences-${today()}.json`, JSON.stringify(data, null, 1), 'application/json');
    else if (b.id === 'restore') $('#file').click();
  });
  view.addEventListener('change', async e => {
    if (e.target.id === 'year') { filterYear = e.target.value; render(); }
    if (e.target.id === 'file' && e.target.files[0]) {
      try {
        const next = L.sanitize(JSON.parse(await e.target.files[0].text()), today());
        if (!confirm(`Remplacer les données actuelles par cette sauvegarde (${next.absences.length} absences) ?`)) return;
        data = next; save(); render(); toast('Sauvegarde restaurée.');
      } catch (err) { alert('Fichier de sauvegarde non reconnu ou abîmé.'); }
    }
  });
  view.addEventListener('submit', e => {
    if (e.target.id !== 'general') return;
    e.preventDefault(); const f = e.target.elements, s = data.settings;
    if (!L.isDate(f.startDate.value) || f.startDate.value < '2000-01-01') return alert('Date de départ invalide.');
    Object.assign(s, { startDate: f.startDate.value, name: f.name.value.trim(), employer: f.employer.value.trim(),
      requestLeadDays: Math.max(0, +f.requestLeadDays.value || 0),
      hourlyRate: Math.max(0, +f.hourlyRate.value || 0), hoursPerDay: +f.hoursPerDay.value || 7, pentecoteTravaillee: f.pentecoteTravaillee.checked });
    save(); render(); toast('Réglages enregistrés.');
  });

  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now();
    else {
      if (Date.now() - hiddenAt > 60000 && $('#lock').hidden) lockNow();
      if (!dialog.open) render();
      syncReminders();
    }
  });

  load(); render(); lockNow();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(syncReminders).catch(() => {});
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  if (location.search === '?new' && $('#lock').hidden) newAbsence(today());
})();
