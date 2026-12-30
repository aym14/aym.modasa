/* AYM Loan Engine v2 — pure calculation core (Step 1 of the loan redesign,
   see LOAN-NEW-PROCESS-GU.md §3). This module writes nothing and reads no
   globals: same inputs always give the same schedule, on Admin, Party and
   in tests. All money is integer paise. Dates are 'YYYY-MM-DD' keys.

   Rules implemented:
   - penaltyBase 'remaining' (default, decision D1): a missed attempt is
     penalized on the UNPAID remainder of that installment only.
     penaltyBase 'full' keeps the legacy behaviour for comparison/migration.
   - penaltyCapAttempts: maximum penalized attempts per installment lineage
     (null = unlimited). Principal still moves to extensions after the cap.
   - A missed installment's unpaid remainder becomes an extension row due
     the next month; extensions are queued after the base schedule.
   - Principal payments allocate FIFO by date; a payment may carry
     targetKey ('lineage:attempt') to aim at one row explicitly.
   - Penalty payments carry penaltyKey and reduce that row's penalty.
   - Leftover principal payments beyond all principal credit penalties
     oldest first. Waivers reduce total penalty, floored at zero. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AYMLoanEngineV2 = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function fail(error) { return { ok: false, error: error }; }
  function isInt(v) { return Number.isInteger(v); }
  function roundHalfUp(x) {
    if (!Number.isFinite(x)) return 0;
    return x >= 0 ? Math.floor(x + 0.5 + 1e-9) : -Math.floor(-x + 0.5 + 1e-9);
  }

  function daysInMonth(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
  function keyOf(y, m, d) {
    return String(y).padStart(4, '0') + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  }
  function parseKey(k) {
    if (typeof k !== 'string') return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(k);
    if (!m) return null;
    var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return null;
    return { y: y, m: mo, d: d };
  }
  function isValidKey(k) { return !!parseKey(k); }
  function addDaysKey(k, days) {
    var p = parseKey(k);
    var t = new Date(Date.UTC(p.y, p.m - 1, p.d + days));
    return keyOf(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
  }
  function addMonthsKey(k, months) {
    var p = parseKey(k);
    var total = (p.y * 12 + (p.m - 1)) + months;
    var y = Math.floor(total / 12), m = (total % 12) + 1;
    return keyOf(y, m, Math.min(p.d, daysInMonth(y, m)));
  }
  function monthKeyPlus(k, months, day) {
    var p = parseKey(k);
    var total = (p.y * 12 + (p.m - 1)) + months;
    var y = Math.floor(total / 12), m = (total % 12) + 1;
    return keyOf(y, m, Math.min(day, daysInMonth(y, m)));
  }
  function minKey(a, b) { return a < b ? a : b; }

  /* First due date: loan day <= cutoffDay -> next month's dueDay,
     otherwise the month after. */
  function firstDueKey(loanDateKey, cutoffDay, dueDay) {
    var p = parseKey(loanDateKey);
    if (!p) return null;
    var months = p.d <= cutoffDay ? 1 : 2;
    return monthKeyPlus(loanDateKey, months, dueDay);
  }
  function assessKeyFor(dueKey, assessDay, graceDays) {
    var p = parseKey(dueKey);
    if (!p) return null;
    var base = keyOf(p.y, p.m, Math.min(assessDay, daysInMonth(p.y, p.m)));
    return addDaysKey(base, graceDays || 0);
  }

  function toPaise(rupees) {
    var n = Number(rupees);
    if (!Number.isFinite(n)) return null;
    return roundHalfUp(n * 100);
  }

  function buildBaseAmounts(principalPaise, installmentAmountPaise, installments) {
    if (!isInt(principalPaise) || !isInt(installmentAmountPaise) || !isInt(installments)) return fail('invalid_amounts');
    if (principalPaise <= 0 || installmentAmountPaise <= 0 || installments < 1) return fail('invalid_amounts');
    var last = principalPaise - (installments - 1) * installmentAmountPaise;
    if (last <= 0) return fail('slab_arithmetic');
    var amounts = [];
    for (var i = 0; i < installments; i++) amounts.push(i === installments - 1 ? last : installmentAmountPaise);
    return { ok: true, amounts: amounts };
  }


  /* Legacy allocation mode (Phase A of LOAN-STRUCTURE-DESIGN-GU.md): the
     pre-v2 register calculation, ported faithfully so loans booked before
     engineVersion 2 keep bit-identical amounts. Differences from FIFO mode:
     a principal payment made on/before the due day is aimed at that month's
     slot first (then FIFO), unpaid remainders become extensions discovered
     in assessment order (due month = first + attempt index), penalty is on
     the full original installment, generic penalty payments form a credit
     pool applied in schedule order. Registry loans use this mode through
     the calcRecordPenalty adapter; new v2 loans use FIFO above. */
  function calcLegacy(input, rule, asOfKey, baseAmounts, firstDue) {
    var penaltyPercent = Number(rule.penaltyPercent);
    var dueDay = rule.dueDay, assessDay = rule.assessDay, graceDays = rule.graceDays || 0;
    var capAttempts = (rule.penaltyCapAttempts === null || rule.penaltyCapAttempts === undefined) ? null : rule.penaltyCapAttempts;
    var first = parseKey(firstDue);
    if (!first) return fail('invalid_date');
    function monthDateKey(offsetMonths, dayNum) {
      var total = (first.y * 12 + (first.m - 1)) + offsetMonths;
      var y = Math.floor(total / 12), m = (total % 12) + 1;
      return addDaysKey(keyOf(y, m, 1), dayNum - 1);
    }
    var slotDueDay = Math.min(28, Math.max(1, dueDay));
    var principalPayments = [], targetedPaid = {}, genericPenaltyCents = 0, paidAmountPaise = 0;
    var rawPayments = Array.isArray(input.payments) ? input.payments : [];
    for (var pi = 0; pi < rawPayments.length; pi++) {
      var pay = rawPayments[pi];
      if (!pay || !isInt(pay.amountPaise) || pay.amountPaise <= 0 || !isValidKey(pay.dateKey)) return fail('invalid_payment');
      if (pay.dateKey > asOfKey) continue;
      paidAmountPaise += pay.amountPaise;
      if (pay.kind === 'penalty') {
        /* Faithful to legacy: only installmentNum === 0 with no key joins the
           generic credit pool; a missing installmentNum keys to "NaN:0" and
           never matches a row (the old behaviour, preserved on purpose). */
        if (pay.installmentNum === 0 && !pay.penaltyKey) genericPenaltyCents += pay.amountPaise;
        else {
          var pKey = pay.penaltyKey || (pay.installmentNum + ':0');
          targetedPaid[pKey] = (targetedPaid[pKey] || 0) + pay.amountPaise;
        }
      } else {
        principalPayments.push({ dateKey: pay.dateKey, amountPaise: pay.amountPaise, order: pi });
      }
    }
    principalPayments.sort(function (a, b) { return a.dateKey < b.dateKey ? -1 : a.dateKey > b.dateKey ? 1 : a.order - b.order; });
    var totalPrincipalCents = principalPayments.reduce(function (sum, pp) { return sum + pp.amountPaise; }, 0);
    var penaltyCredit = Math.max(0, totalPrincipalCents - input.principalPaise) + genericPenaltyCents;
    var waivedTotal = 0;
    var waivers = Array.isArray(input.waivers) ? input.waivers : [];
    for (var wi = 0; wi < waivers.length; wi++) {
      if (!waivers[wi] || !isInt(waivers[wi].amountPaise) || waivers[wi].amountPaise < 0) return fail('invalid_waiver');
      waivedTotal += waivers[wi].amountPaise;
    }
    var count = baseAmounts.length;
    var attempts = baseAmounts.map(function (amount, idx) {
      return { sourceNum: idx + 1, attempt: 0, originalAmount: amount, amount: amount, paidBefore: 0, parentNum: null, wasMissed: false, paidByDue: 0, nextNum: null };
    });
    var principalPaid = baseAmounts.map(function () { return 0; });
    var allocationsBySource = {};
    function applyPrincipalPayment(payment) {
      var remaining = payment.amountPaise;
      function payRoot(sourceNum) {
        var idx = sourceNum - 1;
        var amount = Math.min(remaining, attempts[idx].originalAmount - principalPaid[idx]);
        if (amount <= 0) return;
        principalPaid[idx] += amount;
        remaining -= amount;
        if (!allocationsBySource[sourceNum]) allocationsBySource[sourceNum] = [];
        allocationsBySource[sourceNum].push({ dateKey: payment.dateKey, amountPaise: amount });
      }
      var pd = parseKey(payment.dateKey);
      var slot = (pd.y - first.y) * 12 + (pd.m - first.m);
      if (pd.d <= slotDueDay && slot >= 0 && slot < count && attempts[slot]) payRoot(attempts[slot].sourceNum);
      for (var sourceNum = 1; sourceNum <= count && remaining > 0; sourceNum++) payRoot(sourceNum);
    }
    var paymentIndex = 0;
    for (var i = 0; i < attempts.length; i++) {
      var a = attempts[i];
      var assessmentStr = monthDateKey(i, assessDay + graceDays);
      if (assessmentStr > asOfKey) break;
      while (paymentIndex < principalPayments.length && principalPayments[paymentIndex].dateKey < assessmentStr) {
        applyPrincipalPayment(principalPayments[paymentIndex++]);
      }
      a.paidByDue = Math.min(a.amount, Math.max(0, principalPaid[a.sourceNum - 1] - a.paidBefore));
      a.wasMissed = a.amount > a.paidByDue;
      var penalized = capAttempts === null || a.attempt < capAttempts;
      if (a.wasMissed && penalized) {
        a.nextNum = attempts.length + 1;
        attempts.push({ sourceNum: a.sourceNum, attempt: a.attempt + 1, originalAmount: a.originalAmount, amount: a.amount - a.paidByDue, paidBefore: principalPaid[a.sourceNum - 1], parentNum: i + 1, wasMissed: false, paidByDue: 0, nextNum: null });
      }
    }
    while (paymentIndex < principalPayments.length) applyPrincipalPayment(principalPayments[paymentIndex++]);

    var schedule = [], totalPenalty = 0, totalAccrued = 0, totalPenaltyPaid = 0, overdueCount = 0, overdueCents = 0;
    for (var si = 0; si < attempts.length; si++) {
      var att = attempts[si];
      var dueKey = monthDateKey(si, dueDay);
      var assessKey = monthDateKey(si, assessDay + graceDays);
      var principalPaidNow = principalPaid[att.sourceNum - 1];
      var wasMissed = !!att.wasMissed;
      var paid = wasMissed ? att.paidByDue : Math.min(att.amount, Math.max(0, principalPaidNow - att.paidBefore));
      var carriedAmount = wasMissed ? att.amount - paid : 0;
      var paymentStart = att.paidBefore || 0, paymentEnd = paymentStart + paid;
      var paidOn = [], allocationOffset = 0;
      var allocs = allocationsBySource[att.sourceNum] || [];
      for (var ai = 0; ai < allocs.length; ai++) {
        var allocationEnd = allocationOffset + allocs[ai].amountPaise;
        var cents = Math.max(0, Math.min(paymentEnd, allocationEnd) - Math.max(paymentStart, allocationOffset));
        if (cents) {
          var existing = null;
          for (var oj = 0; oj < paidOn.length; oj++) if (paidOn[oj].dateKey === allocs[ai].dateKey) { existing = paidOn[oj]; break; }
          if (existing) existing.amountPaise += cents; else paidOn.push({ dateKey: allocs[ai].dateKey, amountPaise: cents });
        }
        allocationOffset = allocationEnd;
      }
      var penaltyKey = att.sourceNum + ':' + att.attempt;
      var installmentPenalty = roundHalfUp(att.originalAmount * penaltyPercent / 100);
      var accrued = wasMissed ? installmentPenalty : 0;
      var explicitPaid = Math.min(accrued, targetedPaid[penaltyKey] || 0);
      var automaticPaid = Math.min(accrued - explicitPaid, penaltyCredit);
      var penaltyPaid = explicitPaid + automaticPaid;
      penaltyCredit -= automaticPaid;
      totalAccrued += accrued;
      totalPenaltyPaid += penaltyPaid;
      totalPenalty += accrued - penaltyPaid;
      var isOverdueRow = wasMissed && principalPaidNow < att.originalAmount;
      if (att.attempt === 0 && assessKey <= asOfKey && principalPaidNow < att.originalAmount) {
        overdueCount++;
        overdueCents += att.originalAmount - principalPaidNow;
      }
      schedule.push({
        seq: si + 1, sourceNum: att.sourceNum, attempt: att.attempt, penaltyKey: penaltyKey, key: penaltyKey,
        isExtension: att.attempt > 0, parentNum: att.parentNum, nextNum: att.nextNum || null,
        dueKey: dueKey, assessKey: assessKey,
        amountPaise: att.amount, originalAmountPaise: att.originalAmount, allocatedPaise: paid,
        paidOn: paidOn, missedPaise: wasMissed ? 0 : att.amount - paid, carriedPaise: carriedAmount,
        wasMissed: wasMissed, installmentPenaltyPaise: installmentPenalty,
        accruedPaise: accrued, penaltyPaidPaise: penaltyPaid, penaltyDuePaise: accrued - penaltyPaid,
        isOverdue: isOverdueRow, isFuture: dueKey > asOfKey
      });
    }
    return {
      ok: true, legacy: true, schedule: schedule,
      accruedPaise: totalAccrued, penaltyPaidPaise: totalPenaltyPaid,
      penaltyDueBeforeWaiverPaise: totalPenalty, waivedPaise: waivedTotal,
      penaltyDuePaise: Math.max(0, totalPenalty - waivedTotal),
      overdueCount: overdueCount, overdueAmountPaise: overdueCents,
      paidAmountPaise: paidAmountPaise
    };
  }

  function calcLoan(input, rule, asOfKey) {
    if (!input || !rule || !isValidKey(asOfKey)) return fail('invalid_input');
    var built = buildBaseAmounts(input.principalPaise, input.installmentAmountPaise, input.installments);
    if (!built.ok) return fail(built.error);
    var penaltyPercent = Number(rule.penaltyPercent);
    var dueDay = rule.dueDay, cutoffDay = rule.cutoffDay, assessDay = rule.assessDay;
    var graceDays = rule.graceDays || 0;
    var penaltyBase = rule.penaltyBase === 'full' ? 'full' : 'remaining';
    var capAttempts = (rule.penaltyCapAttempts === null || rule.penaltyCapAttempts === undefined) ? null : rule.penaltyCapAttempts;
    if (!Number.isFinite(penaltyPercent) || penaltyPercent < 0 || penaltyPercent > 100) return fail('invalid_rule');
    if (!isInt(dueDay) || !isInt(cutoffDay) || !isInt(assessDay) || !isInt(graceDays)) return fail('invalid_rule');
    if (capAttempts !== null && (!isInt(capAttempts) || capAttempts < 0)) return fail('invalid_rule');

    var firstDue = input.firstDueKey || firstDueKey(input.loanDateKey, cutoffDay, dueDay);
    if (!isValidKey(firstDue)) return fail('invalid_date');
    if (rule.allocation === 'legacy') return calcLegacy(input, rule, asOfKey, built.amounts, firstDue);

    var payments = Array.isArray(input.payments) ? input.payments : [];
    var waivers = Array.isArray(input.waivers) ? input.waivers : [];
    var fifo = [], targeted = {}, penaltyPaidByKey = {};
    for (var pi = 0; pi < payments.length; pi++) {
      var pay = payments[pi];
      if (!pay || !isInt(pay.amountPaise) || pay.amountPaise <= 0 || !isValidKey(pay.dateKey)) return fail('invalid_payment');
      if (pay.dateKey > asOfKey) continue;
      var copy = { dateKey: pay.dateKey, remaining: pay.amountPaise, order: pi, targetKey: pay.targetKey || '' };
      if (pay.kind === 'penalty') {
        if (!pay.penaltyKey) return fail('invalid_payment');
        penaltyPaidByKey[pay.penaltyKey] = (penaltyPaidByKey[pay.penaltyKey] || 0) + pay.amountPaise;
      } else if (copy.targetKey) {
        (targeted[copy.targetKey] = targeted[copy.targetKey] || []).push(copy);
      } else {
        fifo.push(copy);
      }
    }
    fifo.sort(function (a, b) { return a.dateKey < b.dateKey ? -1 : a.dateKey > b.dateKey ? 1 : a.order - b.order; });
    var waivedTotal = 0;
    for (var wi = 0; wi < waivers.length; wi++) {
      if (!waivers[wi] || !isInt(waivers[wi].amountPaise) || waivers[wi].amountPaise < 0) return fail('invalid_waiver');
      waivedTotal += waivers[wi].amountPaise;
    }

    var queue = built.amounts.map(function (amount, idx) {
      return {
        key: (idx + 1) + ':0', lineage: idx + 1, attempt: 0, isExtension: false,
        dueKey: addMonthsKey(firstDue, idx), amountPaise: amount, lineageAmountPaise: amount, allocatedPaise: 0,
        wasMissed: false, penaltyPaise: 0, superseded: false, movedPaise: 0
      };
    });

    var ptr = 0, overpayPool = 0, extensions = 0;
    function allocFifo(row, windowEnd) {
      var room = row.amountPaise - row.allocatedPaise;
      while (room > 0 && ptr < fifo.length && fifo[ptr].dateKey <= windowEnd) {
        var take = Math.min(room, fifo[ptr].remaining);
        row.allocatedPaise += take; fifo[ptr].remaining -= take; room -= take;
        if (fifo[ptr].remaining === 0) ptr++;
      }
    }
    function allocTargeted(row) {
      var list = targeted[row.key] || [];
      for (var i = 0; i < list.length; i++) {
        var room = row.amountPaise - row.allocatedPaise;
        var take = Math.min(room, list[i].remaining);
        row.allocatedPaise += take; list[i].remaining -= take;
        if (list[i].remaining > 0) overpayPool += list[i].remaining;
      }
    }

    for (var qi = 0; qi < queue.length; qi++) {
      var row = queue[qi];
      var assess = assessKeyFor(row.dueKey, assessDay, graceDays);
      allocTargeted(row);
      allocFifo(row, minKey(assess, asOfKey));
      if (asOfKey >= assess && row.allocatedPaise < row.amountPaise) {
        row.wasMissed = true;
        var unpaid = row.amountPaise - row.allocatedPaise;
        var penalized = capAttempts === null || row.attempt < capAttempts;
        if (penalized) {
          var basePaise = penaltyBase === 'full' ? row.lineageAmountPaise : unpaid;
          row.penaltyBasePaise = basePaise;
          row.penaltyPaise = roundHalfUp(basePaise * penaltyPercent / 100);
        }
        if (extensions < 600) {
          row.superseded = true;
          row.movedPaise = unpaid;
          extensions++;
          queue.push({
            key: row.lineage + ':' + (row.attempt + 1), lineage: row.lineage, attempt: row.attempt + 1,
            isExtension: true, dueKey: addMonthsKey(row.dueKey, 1), amountPaise: unpaid,
            lineageAmountPaise: row.lineageAmountPaise,
            allocatedPaise: 0, wasMissed: false, penaltyPaise: 0, superseded: false, movedPaise: 0
          });
        }
      }
    }
    /* Flush payments dated after every assess date into earliest open rows. */
    for (var fi = 0; fi < queue.length; fi++) {
      var frow = queue[fi];
      if (frow.superseded) continue;
      allocFifo(frow, asOfKey);
    }
    while (ptr < fifo.length) { overpayPool += fifo[ptr].remaining; ptr++; }

    var principalPaid = 0, principalDue = 0, penaltyGross = 0, penaltyPaidApplied = 0;
    queue.forEach(function (row, idx) {
      row.seq = idx + 1;
      row.assessKey = assessKeyFor(row.dueKey, assessDay, graceDays);
      principalPaid += row.allocatedPaise;
      if (!row.superseded) principalDue += row.amountPaise - row.allocatedPaise;
      penaltyGross += row.penaltyPaise;
      var paidHere = Math.min(row.penaltyPaise, penaltyPaidByKey[row.key] || 0);
      row.penaltyPaidKeyPaise = paidHere;
      row.penaltyDuePaise = row.penaltyPaise - paidHere;
      penaltyPaidApplied += paidHere;
    });
    var waiveLeft = waivedTotal;
    queue.forEach(function (row) {
      if (waiveLeft <= 0) return;
      var wTake = Math.min(row.penaltyDuePaise, waiveLeft);
      row.penaltyDuePaise -= wTake;
      row.waivedPaise = wTake;
      waiveLeft -= wTake;
    });
    var creditLeft = overpayPool;
    queue.forEach(function (row) {
      if (creditLeft <= 0) return;
      var take = Math.min(row.penaltyDuePaise, creditLeft);
      row.penaltyDuePaise -= take;
      row.overpayCreditPaise = take;
      creditLeft -= take;
      penaltyPaidApplied += take;
    });
    var penaltyDue = 0;
    queue.forEach(function (row) { penaltyDue += row.penaltyDuePaise; });
    var totalDue = principalDue + penaltyDue;

    return {
      ok: true,
      schedule: queue,
      firstDueKey: firstDue,
      principalPaise: input.principalPaise,
      principalPaidPaise: principalPaid,
      principalDuePaise: principalDue,
      penaltyGrossPaise: penaltyGross,
      penaltyPaidPaise: penaltyPaidApplied,
      waivedPaise: waivedTotal,
      penaltyDuePaise: penaltyDue,
      totalDuePaise: totalDue,
      overpayCreditPaise: creditLeft,
      closed: principalDue === 0 && penaltyDue === 0 && principalPaid >= input.principalPaise
    };
  }

  return {
    calcLoan: calcLoan,
    buildBaseAmounts: buildBaseAmounts,
    firstDueKey: firstDueKey,
    assessKeyFor: assessKeyFor,
    addMonthsKey: addMonthsKey,
    addDaysKey: addDaysKey,
    isValidKey: isValidKey,
    toPaise: toPaise
  };
});
