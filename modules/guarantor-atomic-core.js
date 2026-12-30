/* Pure preparation for a cloud guarantor transaction. This does not write or
   approve anything; the database must independently verify all inputs and apply
   its own concurrency guard. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AYMGuarantorAtomicCore = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  function fail(code) { return { ok: false, error: code }; }
  function norm(s) { return String(s || '').trim().replace(/\s+/g, ' ').toLowerCase(); }
  function prepare(snapshot, row, checkEligibility) {
    if (!snapshot || !row || row.form_type !== 'guarantor_change' || !row.id || !row.party_ref) return fail('invalid_request');
    if (row.status !== 'pending' && row.status !== 'reviewing' && row.status !== 'approved') return fail('invalid_status');
    if (!Array.isArray(snapshot.parties) || !Array.isArray(snapshot.moduleRecords) || !Array.isArray(snapshot.loanForms)) return fail('invalid_snapshot');
    if (typeof checkEligibility !== 'function') return fail('eligibility_unavailable');
    const data = row.payload && row.payload.form_data;
    if (!data || !data.loanRecordId || !Array.isArray(data.oldGuarantors) || !Array.isArray(data.newGuarantors)) return fail('invalid_details');
    const records = snapshot.moduleRecords.filter(r => r && String(r.id) === String(data.loanRecordId));
    if (records.length !== 1 || String(records[0].partyId) !== String(row.party_ref)) return fail('loan_identity');
    const record = records[0];
    const forms = snapshot.loanForms.filter(f => f && String(f.moduleRecordId) === String(record.id));
    if (forms.length !== 1 || !Array.isArray(forms[0].guarantors)) return fail('loan_form_identity');
    const loanForm = forms[0];
    const selected = data.oldGuarantors.reduce((out, old, i) => {
      if (old && old.replace === true) out.push({ index: i, old });
      return out;
    }, []);
    if (!selected.length || selected.length !== data.newGuarantors.length) return fail('replacement_count');
    if (selected.some(({index, old}) => !loanForm.guarantors[index] || !norm(old.name) || norm(old.name) !== norm(loanForm.guarantors[index].name))) return fail('stale_guarantors');
    const candidates = [], seen = new Set();
    for (const replacement of data.newGuarantors) {
      const repId = replacement && replacement.partyId ? String(replacement.partyId).trim() : '';
      const name = norm(replacement && replacement.name);
      if ((!repId && !name)) return fail('duplicate_or_empty_candidate');
      const matches = repId
        ? snapshot.parties.filter(p => p && p.id && String(p.id) === repId)
        : snapshot.parties.filter(p => p && norm(p.name) === name && p.id);
      if (matches.length !== 1) return fail('ambiguous_candidate');
      const matchId = String(matches[0].id);
      if (seen.has(matchId) || (name && seen.has('n:' + name))) return fail('duplicate_or_empty_candidate');
      seen.add(matchId);
      if (name) seen.add('n:' + name);
      if (matchId === String(record.partyId)) return fail('borrower_candidate');
      candidates.push(matches[0]);
    }
    for (let i = 0; i < candidates.length; i++) {
      const otherIds = candidates.filter((_, j) => j !== i).map(p => p.id);
      let check;
      try { check = checkEligibility(snapshot, candidates[i], record, otherIds); }
      catch (_) { return fail('eligibility_unavailable'); }
      if (!check || check.available !== true) return fail('candidate_unavailable');
    }
    const guarantors = loanForm.guarantors.map(g => Object.assign({}, g));
    selected.forEach(({index}, i) => {
      guarantors[index] = {
        name: String(candidates[i].name).trim(),
        mobile: String(candidates[i].mobile || ''),
        address: String(candidates[i].address || ''),
        partyId: candidates[i].id
      };
    });
    return {ok:true, recordId:record.id, loanFormId:loanForm.id, guarantors};
  }
  return {prepare};
});
