// Hourly tuition: pure helpers shared by the app and its tests.
//
// The price of each lesson is set in the database (tutoring_hourly_price), so
// every existing balance, allocation and parent-page sum keeps working on
// rate_charged exactly as before. This file only reads those prices back: it
// lays out invoices and termly summaries, and never decides what is owed.
(function (root) {
  'use strict';
  let plans = [], invoices = [];
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = n => '£' + Number(n || 0).toFixed(2);
  const round2 = n => Math.round(Number(n) * 100) / 100;

  function price(rate, minutes) { return round2(Number(rate) * Number(minutes) / 60); }

  function minutesLabel(m) {
    m = Number(m);
    if (!m) return '';
    if (m % 60) return `${m} min`;
    const h = m / 60;
    return h === 1 ? '1 hour' : `${h} hours`;
  }

  function timeLabel(t) {
    if (!t) return '';
    const [hh, mm] = String(t).split(':').map(Number);
    return `${hh % 12 || 12}${mm ? ':' + String(mm).padStart(2, '0') : ''}${hh < 12 ? 'am' : 'pm'}`;
  }

  function slotLabel(s) {
    return `${DAYS[Number(s.weekday)] || '?'} ${timeLabel(s.start)} · ${minutesLabel(s.minutes)}`.replace(/\s+·/, ' ·');
  }

  function dateLabel(iso) {
    return new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  }

  // The plan covering a date, latest start first. Ended plans still cover their own dates.
  function planFor(studentId, date) {
    const d = date || today();
    return plans
      .filter(p => p.student_id === studentId && p.starts_on <= d && (!p.ends_before || d < p.ends_before))
      .sort((a, b) => b.starts_on.localeCompare(a.starts_on))[0] || null;
  }
  // The arrangement a student is on now or about to start: active and not finished.
  function currentPlan(studentId) {
    const d = today();
    return plans
      .filter(p => p.student_id === studentId && p.status === 'active' && (!p.ends_before || d < p.ends_before))
      .sort((a, b) => b.starts_on.localeCompare(a.starts_on))[0] || null;
  }

  function monthRange(ym) {
    const [y, m] = ym.split('-').map(Number);
    const start = `${ym}-01`;
    const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    return { start, end };
  }

  // Every lesson in the period that an hourly plan priced, in date order. Taught lessons
  // are charged; a complimentary one is listed at £0 so the record shows it happened.
  //
  // With { upcoming: true } the month's booked lessons are included too, each
  // flagged, so a monthly invoice can be seen whole before its last lesson is
  // taught. They are priced like any other: the price is set when they are booked.
  function invoiceLines(lessons, studentId, start, end, opts) {
    const upcoming = !!(opts && opts.upcoming);
    return lessons
      .filter(l => l.student_id === studentId && l.lesson_date >= start && l.lesson_date <= end)
      .filter(l => l.hourly_plan_id || l.charge_overridden)
      .filter(l => l.status === 'completed' || (upcoming && l.status === 'scheduled')
        || (l.status === 'missed' && l.charge_overridden && Number(l.rate_charged) > 0))
      .sort((a, b) => (a.lesson_date + (a.start_time || '')).localeCompare(b.lesson_date + (b.start_time || '')))
      .map(l => {
        const plan = plans.find(p => p.id === l.hourly_plan_id) || null;
        const free = !!l.is_complimentary;
        return {
          date: l.lesson_date,
          start: l.start_time || null,
          minutes: l.billed_minutes || l.duration_minutes || null,
          rate: plan ? Number(plan.hourly_rate) : null,
          amount: free ? 0 : round2(l.rate_charged || 0),
          note: free ? 'Complimentary' : l.charge_overridden ? 'Agreed price' : (l.status === 'missed' ? 'Missed lesson' : ''),
          upcoming: l.status === 'scheduled',
        };
      });
  }

  // INV-202611-ZAC, then -2, -3 if more than one is raised for the same month.
  function invoiceNumber(studentName, ym, existing) {
    const tag = String(studentName || 'X').replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'X';
    const base = `INV-${ym.replace('-', '')}-${tag}`;
    const taken = new Set((existing || []).map(i => i.number));
    if (!taken.has(base)) return base;
    for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
  }

  // Lessons, attendance and progress notes over a stretch of time, for termly reports.
  function termSummary(lessons, studentId, start, end) {
    const rows = lessons
      .filter(l => l.student_id === studentId && l.lesson_date >= start && l.lesson_date <= end && l.status !== 'cancelled')
      .sort((a, b) => (a.lesson_date + (a.start_time || '')).localeCompare(b.lesson_date + (b.start_time || '')))
      .map(l => ({
        date: l.lesson_date, start: l.start_time || null, status: l.status,
        minutes: l.billed_minutes || l.duration_minutes || null, notes: l.tutor_notes || '',
      }));
    const taught = rows.filter(r => r.status === 'completed');
    return {
      rows,
      taught: taught.length,
      missed: rows.filter(r => r.status === 'missed').length,
      upcoming: rows.filter(r => r.status === 'scheduled').length,
      hours: round2(taught.reduce((s, r) => s + (Number(r.minutes) || 0), 0) / 60),
    };
  }

  const PRINT_CSS = `body{font:14px/1.5 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#15211f;margin:0;background:#fff}
    main{max-width:760px;margin:0 auto;padding:40px 36px}h1{font-size:26px;margin:0 0 4px;letter-spacing:-.02em}
    .muted{color:#596965}.top{display:flex;justify-content:space-between;gap:24px;align-items:flex-start;margin-bottom:28px}
    .box{border:1px solid #dfe7e3;border-radius:10px;padding:12px 14px;min-width:220px}.label{font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#87938f;font-weight:700;margin-bottom:4px}
    table{width:100%;border-collapse:collapse;margin:18px 0}th{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#87938f;text-align:left;border-bottom:2px solid #15211f;padding:8px 6px}
    td{padding:9px 6px;border-bottom:1px solid #dfe7e3;vertical-align:top}.num{text-align:right;font-variant-numeric:tabular-nums}
    .total td{border-bottom:0;font-weight:800;font-size:16px;border-top:2px solid #15211f}.bar{height:5px;background:#ffa500;border-radius:3px;margin-bottom:26px}
    .notes{white-space:pre-wrap}.actions{margin:24px 0}.actions button{font:inherit;font-weight:700;padding:10px 18px;border-radius:10px;border:0;background:#ffa500;cursor:pointer}
    @media print{.actions{display:none}main{padding:0}}
    @media screen and (max-width:600px){main{padding:20px 16px}.top{flex-direction:column;gap:14px;margin-bottom:14px}.box{min-width:0}body{font-size:13px}th,td{padding-left:3px;padding-right:3px}th{font-size:10px;letter-spacing:0}}`;

  // Invoice figures the way a person writes them: "£100", not "£100.00/hr"
  // (the column heading says it is per hour), and "1.5" hours, not "90 min".
  const wholeMoney = n => Number.isInteger(Number(n)) ? '£' + Number(n) : money(n);
  const hours = m => (m ? String(round2(Number(m) / 60)) : '');

  function invoiceHTML(inv) {
    const rows = (inv.lines || []).map(l => `<tr><td>${esc(dateLabel(l.date))}${l.start ? ' · ' + esc(timeLabel(l.start)) : ''}</td>
      <td class="num">${esc(hours(l.minutes) || '-')}</td><td class="num">${l.rate != null ? esc(wholeMoney(l.rate)) : '-'}</td>
      <td>${esc(l.note || '')}</td><td class="num">${esc(money(l.amount))}</td></tr>`).join('');
    // The address is one line in Settings; on the invoice each part gets its own line.
    const address = String(inv.tutor_address || '').split(/[\n,]/).map(x => x.trim()).filter(Boolean);
    const payTo = [inv.tutor_name, ...address, inv.tutor_email, inv.tutor_phone].filter(Boolean).map(esc).join('<br>');
    const billTo = [inv.payer_name || (inv.payer === 'council' ? 'Local authority' : 'Parent or guardian'),
      inv.payer_reference ? 'Ref: ' + inv.payer_reference : ''].filter(Boolean).map(esc).join('<br>');
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Invoice ${esc(inv.number)}</title><style>${PRINT_CSS}</style></head>
      <body><main><div class="bar"></div><div class="top"><div><h1>Invoice</h1><div class="muted">${inv.status === 'draft' ? 'Draft, not yet issued' : `${esc(inv.number)} · issued ${esc(dateLabel(String(inv.issued_at).slice(0, 10)))}`}</div>
      <div class="muted">Tuition for ${esc(inv.student_name)}, ${esc(dateLabel(inv.period_start))} to ${esc(dateLabel(inv.period_end))}</div></div>
      <div class="box"><div class="label">From</div>${payTo || '&nbsp;'}</div></div>
      <div class="box" style="display:inline-block"><div class="label">Bill to</div>${billTo}</div>
      <table><thead><tr><th>Lesson</th><th class="num">Length (hours)</th><th class="num">Rate per hour</th><th></th><th class="num">Charge</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="5" class="muted">No lessons in this period.</td></tr>'}
      <tr class="total"><td colspan="4">Total due</td><td class="num">${esc(money(inv.total))}</td></tr></tbody></table>
      ${inv.invoice_notes ? `<div class="label">Payment details</div><div class="notes">${esc(inv.invoice_notes)}</div>` : ''}
      ${inv.status === 'void' ? '<p style="color:#b3261e;font-weight:700">This invoice has been cancelled.</p>' : ''}
      </main></body></html>`;
  }

  // The same invoice as a real PDF, to send on WhatsApp or email. Drawn rather
  // than printed: a web app opened from an iPhone's Home Screen cannot print,
  // so its Print button did nothing at all. Takes the jsPDF class, returns the
  // document. Keep what it says in step with invoiceHTML above.
  function invoicePDF(inv, JsPDF) {
    const doc = new JsPDF({ unit: 'pt', format: 'a4' });
    const L = 48, R = 547, FOOT = 790;
    const INK = [21, 33, 31], MUTED = [89, 105, 101], FAINT = [135, 147, 143], RULE = [223, 231, 227];
    let y = 48;
    const put = (text, x, at, o = {}) => {
      doc.setFont('helvetica', o.bold ? 'bold' : 'normal'); doc.setFontSize(o.size || 10.5); doc.setTextColor(...(o.color || INK));
      doc.text(String(text), x, at, { align: o.align || 'left' });
    };
    const rule = (at, color, w) => { doc.setDrawColor(...color); doc.setLineWidth(w); doc.line(L, at, R, at); };
    const wrap = (text, w, size) => { doc.setFont('helvetica', 'normal'); doc.setFontSize(size || 10.5); return doc.splitTextToSize(String(text), w); };
    const room = need => { if (y + need > FOOT) { doc.addPage(); y = 60; return true; } return false; };

    doc.setFillColor(255, 165, 0); doc.rect(L, y, R - L, 4, 'F');
    y += 40;
    const top = y;
    put('Invoice', L, y, { bold: true, size: 22 });
    y += 20;
    put(inv.status === 'draft' ? 'Draft, not yet issued' : `${inv.number} · issued ${dateLabel(String(inv.issued_at).slice(0, 10))}`, L, y, { color: MUTED });
    wrap(`Tuition for ${inv.student_name}, ${dateLabel(inv.period_start)} to ${dateLabel(inv.period_end)}`, 290).forEach(t => { y += 15; put(t, L, y, { color: MUTED }); });

    const address = String(inv.tutor_address || '').split(/[\n,]/).map(x => x.trim()).filter(Boolean);
    let fy = top - 12;
    put('FROM', 365, fy, { bold: true, size: 8, color: FAINT });
    [inv.tutor_name, ...address, inv.tutor_email, inv.tutor_phone].filter(Boolean)
      .flatMap(t => wrap(t, R - 365)).forEach(t => { fy += 14; put(t, 365, fy); });

    y = Math.max(y, fy) + 30;
    put('BILL TO', L, y, { bold: true, size: 8, color: FAINT });
    [inv.payer_name || (inv.payer === 'council' ? 'Local authority' : 'Parent or guardian'),
      inv.payer_reference ? 'Ref: ' + inv.payer_reference : ''].filter(Boolean)
      .flatMap(t => wrap(t, 300)).forEach(t => { y += 14; put(t, L, y); });

    const C = { hours: 285, rate: 365, note: 380, amount: R };
    const heads = () => {
      put('LESSON', L, y, { bold: true, size: 8, color: FAINT });
      put('LENGTH (HOURS)', C.hours, y, { bold: true, size: 8, color: FAINT, align: 'right' });
      put('RATE PER HOUR', C.rate, y, { bold: true, size: 8, color: FAINT, align: 'right' });
      put('CHARGE', C.amount, y, { bold: true, size: 8, color: FAINT, align: 'right' });
      rule(y + 8, INK, 1.2); y += 26;
    };
    y += 36; heads();
    (inv.lines || []).forEach(l => {
      if (room(20)) heads();
      put(dateLabel(l.date) + (l.start ? ' · ' + timeLabel(l.start) : ''), L, y);
      put(hours(l.minutes) || '-', C.hours, y, { align: 'right' });
      put(l.rate != null ? wholeMoney(l.rate) : '-', C.rate, y, { align: 'right' });
      if (l.note) put(l.note, C.note, y, { size: 9, color: MUTED });
      put(money(l.amount), C.amount, y, { align: 'right' });
      rule(y + 9, RULE, 0.6); y += 25;
    });
    if (!(inv.lines || []).length) { put('No lessons in this period.', L, y, { color: MUTED }); y += 25; }
    room(30);
    rule(y - 16, INK, 1.2); y += 4;
    put('Total due', L, y, { bold: true, size: 13 });
    put(money(inv.total), C.amount, y, { bold: true, size: 13, align: 'right' });

    if (inv.invoice_notes) {
      const notes = wrap(inv.invoice_notes, R - L);
      y += 42; room(Math.min(notes.length, 8) * 15 + 15);
      put('PAYMENT DETAILS', L, y, { bold: true, size: 8, color: FAINT });
      notes.forEach(t => { y += 15; room(0); put(t, L, y); });
    }
    if (inv.status === 'void') { y += 34; room(0); put('This invoice has been cancelled.', L, y, { bold: true, color: [179, 38, 30] }); }
    return doc;
  }

  function termHTML(t) {
    const s = t.summary;
    const rows = s.rows.map(r => `<tr><td>${esc(dateLabel(r.date))}${r.start ? ' · ' + esc(timeLabel(r.start)) : ''}</td>
      <td>${esc({ completed: 'Taught', missed: 'Missed', scheduled: 'Upcoming' }[r.status] || r.status)}</td>
      <td>${esc(minutesLabel(r.minutes) || '-')}</td><td class="notes">${esc(r.notes)}</td></tr>`).join('');
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Progress summary · ${esc(t.student_name)}</title><style>${PRINT_CSS}</style></head>
      <body><main><div class="bar"></div><h1>Progress summary</h1>
      <div class="muted">${esc(t.student_name)} · ${esc(dateLabel(t.start))} to ${esc(dateLabel(t.end))}${t.tutor_name ? ' · ' + esc(t.tutor_name) : ''}</div>
      <p><b>${s.taught}</b> lesson${s.taught === 1 ? '' : 's'} taught (${s.hours} hours)${s.missed ? `, <b>${s.missed}</b> missed` : ''}.</p>
      <table><thead><tr><th>Lesson</th><th>Attendance</th><th>Length</th><th>Notes</th></tr></thead><tbody>${rows || '<tr><td colspan="4" class="muted">No lessons in this period.</td></tr>'}</tbody></table>
      <div class="actions"><button onclick="window.print()">Print or save as PDF</button></div></main></body></html>`;
  }

  root.TTHourly = {
    DAYS, today, price, minutesLabel, timeLabel, slotLabel, dateLabel, monthRange,
    invoiceLines, invoiceNumber, termSummary, invoiceHTML, invoicePDF, termHTML, planFor, currentPlan,
    set(p, i) { plans = p || []; invoices = i || []; },
    plans(id) { return plans.filter(p => p.student_id === id).sort((a, b) => a.starts_on.localeCompare(b.starts_on)); },
    invoices(id) { return invoices.filter(i => i.student_id === id).sort((a, b) => b.period_start.localeCompare(a.period_start) || String(b.issued_at).localeCompare(String(a.issued_at))); },
  };
  if (typeof module !== 'undefined') module.exports = root.TTHourly;
})(typeof window === 'undefined' ? globalThis : window);
