// Owed claim engine: reads a shop's claims, applies each payer's rules,
// works out what is owed, and writes the resubmission, appeal or demand for each one.
// Works in the browser (window.Owed) and in Node (module.exports).
(function (root) {
  "use strict";

  // ---------- payer rules ----------
  // Every rule says where it came from. "confirm" means: take the real number from the shop's
  // own servicer/contractor agreement before we rely on it; until then we use a cautious default.
  const PAYERS = {
    "HomeServe": { kind: "home warranty", submitDays: 90, appealDays: null, payTermsDays: 30,
      source: "HomeServe contractor blog: invoice within 90 days of completion, net 30", sourceUrl: "https://contractorblog.homeserveusa.com/blog/how-fast-does-homeserve-pay-its-contractors" },
    "LG": { kind: "manufacturer", portal: "LG GSFS", submitDays: null, holdDays: 30, payTermsDays: 30,
      source: "Servicers report LG claims left on Hold for 30 days are rejected for good. Confirm in your LG servicer agreement.", confirm: true },
    "Rely Home": { kind: "home warranty", submitDays: 30, payTermsDays: 30,
      source: "Contractors report Rely Home invoices lapse and become void after a month. Confirm in your agreement.", confirm: true },
    "Whirlpool": { kind: "manufacturer", portal: "ServicePower / ServiceBench", rejectCodes: "servicepower", submitDays: null, payTermsDays: 30,
      source: "Reject codes from ServicePower ClaimWorks. Submission window: confirm in your servicer agreement (code 81 = past submittal date).", sourceUrl: "https://claimworks.servicepower.com/LANSA/ENG/RC1.HTM", confirm: true },
    "GE Appliances": { kind: "manufacturer", portal: "ServicePower / ServiceBench", rejectCodes: "servicepower", submitDays: null, payTermsDays: 30,
      source: "Reject codes from ServicePower ClaimWorks. Submission window: confirm in your servicer agreement.", sourceUrl: "https://claimworks.servicepower.com/LANSA/ENG/RC1.HTM", confirm: true },
    "Samsung": { kind: "manufacturer", portal: "Samsung GSPN", submitDays: null, payTermsDays: 30, source: "Confirm windows in your Samsung servicer agreement.", confirm: true },
    "American Home Shield": { kind: "home warranty", portal: "AHS contractor portal", submitDays: null, payTermsDays: 30, source: "Confirm windows and rates in your AHS contractor agreement.", confirm: true },
    "Choice Home Warranty": { kind: "home warranty", submitDays: null, payTermsDays: 30, source: "Confirm in your agreement.", confirm: true },
    "First American": { kind: "home warranty", submitDays: null, payTermsDays: 30, source: "Confirm in your agreement.", confirm: true },
    "Cinch": { kind: "home warranty", portal: "ServiceBench (some brands)", submitDays: null, payTermsDays: 30, source: "Confirm in your agreement.", confirm: true },
    "Fidelity": { kind: "home warranty", submitDays: null, payTermsDays: 30, source: "Confirm in your agreement.", confirm: true },
    "Old Republic": { kind: "home warranty", submitDays: null, payTermsDays: 30, source: "Confirm in your agreement.", confirm: true },
  };
  const DEFAULT_WINDOW = 30; // cautious default when a payer's window isn't confirmed yet

  // ---------- ServicePower / ServiceBench reject codes ----------
  // Grouped by what it takes to get paid. Source: ServicePower ClaimWorks reject code table.
  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  const RC = {};
  const put = (codes, group) => codes.forEach((c) => (RC[c] = group));
  put([...range(1, 56), 59, 77, 78, 79, 80, 92, 95, 100, 106, 107, 112, 113, 114, 115, 117, 129, 143, 145, 182, 208, 267], "fix");
  put([57, 72, 74, 89, 90, 94, 97, 98, 103, 104, 110, 111, 136, 144, 152, 165, 242], "auth");
  put([81, 91, 127, 99, 183], "late");
  put([93], "proof");
  put([82, 83, 84, 85, 86, 87, 88, 148, 153, 120], "wait");
  put([132, 268, 73], "wrongPayer");
  put([68, 69, 70, 75, 76, 109, 130, 131, 147, 241, 269, 124, 96], "dead");
  const RC_TEXT = {
    1: "Blank claim number", 3: "Blank model number", 4: "Blank serial number", 5: "Blank purchase date", 7: "Blank complete date",
    10: "Blank complaint/failure code", 17: "Blank complaint description", 18: "Blank repair description", 26: "Blank part quantity", 27: "Blank part number",
    32: "Blank parts invoice number", 33: "Blank defective part number", 37: "Invalid model number", 38: "Invalid serial number", 39: "Invalid purchase date",
    52: "Invalid part number", 53: "Invalid part for product", 57: "Authorization/call number not on file", 59: "Invalid dispatch data",
    68: "Claim already paid", 72: "Inactive model number", 74: "Servicer not authorized for repair", 75: "Out of labor warranty",
    76: "Out of parts and labor warranty", 81: "Past submittal date", 82: "Claim total over manufacturer limit", 88: "Labor over manufacturer limit",
    89: "Repair not covered in warranty", 91: "Turnaround time over limit", 92: "Service performed requires parts", 93: "Proof of purchase required",
    97: "Part requires pre-approval", 104: "Invalid authorization data", 107: "Blank time spent on repair", 110: "Mileage over limit",
    120: "Pending part return", 132: "Covered under manufacturer warranty", 136: "Call number cancelled", 144: "Call number required",
    148: "Audit review", 267: "Invalid model/serial combination",
  };

  // ---------- helpers ----------
  const DAY = 86400000;
  const toDate = (s) => { if (!s) return null; const [y, m, d] = String(s).slice(0, 10).split("-").map(Number); return y ? new Date(y, m - 1, d) : null; };
  const days = (a, b) => Math.round((b - a) / DAY);
  const money = (n) => "$" + (Math.round((n || 0) * 100) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const num = (v) => { const x = parseFloat(String(v ?? "").replace(/[$,]/g, "")); return isNaN(x) ? 0 : x; };

  function payerRules(name, shopTerms) {
    const base = PAYERS[name] || { kind: "other", submitDays: null, payTermsDays: 30, source: "Unknown payer. Add its terms.", confirm: true };
    const t = (shopTerms && shopTerms[name]) || {};
    return { name, ...base, ...t, confirm: t.submitDays != null ? false : base.confirm };
  }

  // ---------- analysis of one claim ----------
  function analyze(c, opts = {}) {
    const today = opts.today ? toDate(opts.today) : new Date(new Date().toDateString());
    const shop = opts.shop || {};
    const P = payerRules(c.payer, opts.terms);
    const billed = num(c.billed), paid = num(c.paid);
    const status = String(c.status || "").toLowerCase().trim();
    const completed = toDate(c.completed_date), submitted = toDate(c.submitted_date);
    const age = completed ? days(completed, today) : null;
    const window = P.submitDays ?? P.appealDays ?? DEFAULT_WINDOW;
    const code = c.reject_code ? parseInt(c.reject_code, 10) : null;
    const group = code != null && P.rejectCodes === "servicepower" ? RC[code] : null;
    const R = { id: c.claim_id, payer: c.payer, rules: P, billed, paid, owed: 0, type: "ok", action: "", why: "", steps: [], evidence: [], letter: "", deadline: null, daysLeft: null, priority: 9, age };

    // Deadline: from the event that starts the clock.
    const clockStart = submitted || completed;
    if (clockStart) { R.deadline = new Date(clockStart.getTime() + window * DAY); R.daysLeft = days(today, R.deadline); }

    const lines = [["Labor", num(c.labor_billed), num(c.labor_paid)], ["Parts", num(c.parts_billed), num(c.parts_paid)], ["Trip / diagnostic", num(c.trip_billed), num(c.trip_paid)]]
      .filter(([, b]) => b > 0).map(([k, b, p]) => ({ item: k, billed: b, paid: p, short: Math.max(0, b - p) }));

    if (status === "paid" && paid >= billed - 0.005) { R.type = "ok"; R.action = "Paid in full"; return R; }

    if ((status === "paid" || status === "short paid" || status === "short-paid") && paid < billed) {
      R.type = "short"; R.owed = billed - paid;
      R.action = "Dispute the short pay";
      const shorts = lines.filter((l) => l.short > 0.005);
      R.why = shorts.length ? shorts.map((l) => `${l.item}: billed ${money(l.billed)}, paid ${money(l.paid)}`).join("; ") : `Billed ${money(billed)}, paid ${money(paid)}.`;
      R.steps = ["Pull the authorization and the rate sheet in your agreement for this payer.", "Send the dispute below through the payer's portal or claims email, citing the authorization number.", "Follow up every 7 days until it's paid or they put the reason in writing."];
      R.evidence = ["Authorization / dispatch number", "Your agreed rate sheet for this payer", "Itemized invoice", "Parts invoice from your distributor (if parts were cut)", "Tech notes and photos"];
      R.letter = letters.short(c, R, shorts, shop);
      R.priority = 2;
    } else if (["denied", "rejected", "reject"].includes(status)) {
      R.owed = billed;
      const g = group || guessGroup(c.reject_reason);
      R.rejectText = code != null ? `${code}${RC_TEXT[code] ? " - " + RC_TEXT[code] : ""}` : (c.reject_reason || "no reason given");
      if (g === "fix") {
        R.type = "fix"; R.action = "Correct and resubmit";
        R.why = `Rejected for a paperwork error (${R.rejectText}). Nothing is wrong with the repair. Fix the field and it gets paid.`;
        R.steps = ["Correct the field named in the reject.", "Check model and serial against the data plate photo.", "Resubmit the same claim number in the portal."];
        R.evidence = ["Data plate photo (model and serial)", "Parts invoice", "Tech notes"];
        R.letter = letters.resubmit(c, R, shop); R.priority = 1;
      } else if (g === "auth") {
        R.type = "auth"; R.action = "Get the authorization, then resubmit";
        R.why = `Rejected for a missing or mismatched authorization (${R.rejectText}). Call for the authorization number, attach it, resubmit.`;
        R.steps = ["Call the payer's servicer line and ask for the authorization or call number for this job.", "Make sure model and serial on the claim match the authorization exactly.", "Resubmit with the number in the authorization field."];
        R.evidence = ["Dispatch record", "Call log showing who authorized the work", "Data plate photo"];
        R.letter = letters.auth(c, R, shop); R.priority = 2;
      } else if (g === "late") {
        R.type = "late"; R.action = "Ask for consideration";
        R.why = `Rejected as late (${R.rejectText}). Payers do pay late claims on request when the delay wasn't the shop's fault or was short.`;
        R.steps = ["Write down why it was late (parts backorder, portal outage, customer reschedule).", "Send the consideration request below.", "If refused, ask for the refusal in writing and log it."];
        R.evidence = ["Parts backorder notice or tracking", "Dates of every customer contact", "Portal error screenshots if any"];
        R.letter = letters.late(c, R, shop); R.priority = 3;
      } else if (g === "proof") {
        R.type = "proof"; R.action = "Attach proof of purchase and resubmit";
        R.why = "Rejected only because the bill of sale wasn't attached.";
        R.steps = ["Get the bill of sale from the customer (text them a photo request).", "Attach and resubmit."];
        R.evidence = ["Bill of sale / receipt"]; R.letter = letters.resubmit(c, R, shop); R.priority = 1;
      } else if (g === "wait") {
        R.type = "wait"; R.action = "Under payer review: chase";
        R.why = `The payer is reviewing it (${R.rejectText}). These stall unless someone asks.`;
        R.steps = ["Send the status request below.", "Call if no answer in 7 days."]; R.evidence = ["Claim number", "Submission date"];
        R.letter = letters.chase(c, R, shop); R.priority = 4;
      } else if (g === "wrongPayer") {
        R.type = "redirect"; R.action = "File with the right payer";
        R.why = `This payer says someone else covers it (${R.rejectText}). File the same job with the manufacturer or the dealer.`;
        R.steps = ["File a new claim with the manufacturer (or the dealer for stock repairs).", "Use this reject as proof you filed on time."];
        R.evidence = ["This rejection notice", "Original claim"]; R.letter = ""; R.priority = 3;
      } else if (g === "dead") {
        R.type = "dead"; R.owed = 0; R.action = "Not recoverable from this payer";
        R.why = `Rejected for a reason that won't change on resubmission (${R.rejectText}). Bill the customer if your terms allow, or write it off.`;
        R.priority = 8;
      } else {
        R.type = "review"; R.action = "Read the denial and appeal";
        R.why = `Denied: ${R.rejectText}. A person reads this one before we send anything.`;
        R.steps = ["Read the full denial.", "Decide: fix and resubmit, or appeal with evidence."]; R.evidence = ["Denial notice", "Tech notes and photos"];
        R.letter = letters.appeal(c, R, shop); R.priority = 3;
      }
    } else if (["hold", "on hold", "pending", "submitted", "open"].includes(status)) {
      R.owed = billed;
      const holdLimit = P.holdDays;
      const since = submitted ? days(submitted, today) : age;
      if (holdLimit && since != null) { R.deadline = new Date((submitted || completed).getTime() + holdLimit * DAY); R.daysLeft = days(today, R.deadline); }
      R.type = "stalled"; R.action = holdLimit ? `On hold: clear it before day ${holdLimit}` : "Chase payment";
      R.why = holdLimit ? `${P.name} rejects claims left on hold for ${holdLimit} days. It has been ${since} days.` : `Submitted ${since ?? "?"} days ago and not paid.`;
      R.steps = ["Open the claim in the portal and read the hold reason.", "Answer it the same day.", "Send the status request below."];
      R.evidence = ["Claim number", "Anything the hold reason asks for"];
      R.letter = letters.chase(c, R, shop); R.priority = holdLimit ? 1 : 4;
    } else if (status === "approved" || status === "approved unpaid") {
      R.owed = billed - paid;
      const since = submitted ? days(submitted, today) : age;
      R.type = since != null && since > (P.payTermsDays || 30) ? "late-pay" : "stalled";
      R.action = R.type === "late-pay" ? "Demand payment (past terms)" : "Waiting on payment";
      R.why = `Approved ${since ?? "?"} days ago. Terms are net ${P.payTermsDays || 30}.`;
      R.steps = ["Send the payment demand below.", "Call accounts payable in 7 days."]; R.evidence = ["Approval notice", "Invoice"];
      R.letter = letters.demand(c, R, shop); R.priority = R.type === "late-pay" ? 2 : 5;
    } else if (status === "not submitted" || status === "unbilled") {
      R.owed = billed; R.type = "unbilled"; R.action = "Submit now";
      R.why = `Finished ${age ?? "?"} days ago and never submitted.`;
      R.steps = ["Submit today with full paperwork."]; R.evidence = ["Invoice", "Data plate photo", "Tech notes"];
      R.priority = 1;
    }
    if (R.daysLeft != null && R.daysLeft < 0 && ["fix", "auth", "proof", "unbilled", "stalled"].includes(R.type)) {
      R.why += ` The ${P.confirm ? "assumed " : ""}${window}-day window may have passed; ask for consideration instead.`;
      R.priority = Math.min(R.priority, 3);
    }
    if (["late-pay", "dead", "ok", "wait", "redirect", "late"].includes(R.type) || (R.type === "stalled" && !P.holdDays)) { R.deadline = null; R.daysLeft = null; }
    if (R.daysLeft != null && R.daysLeft >= 0 && R.daysLeft <= 7 && R.owed > 0) R.priority = 0;
    return R;
  }

  function guessGroup(reason) {
    const r = String(reason || "").toLowerCase();
    if (!r) return null;
    if (/serial|model|blank|missing|invalid|incorrect|photo|data plate|description/.test(r)) return "fix";
    if (/auth|call number|pre-?approv|not authorized/.test(r)) return "auth";
    if (/late|past|submittal|timely|expired/.test(r)) return "late";
    if (/proof of purchase|receipt|bill of sale/.test(r)) return "proof";
    if (/review|audit/.test(r)) return "wait";
    if (/manufacturer warranty|covered under mfg/.test(r)) return "wrongPayer";
    if (/pre-?existing|maintenance|misuse|abuse|code violation|wear and tear|not a covered failure/.test(r)) return null; // contestable: a person writes the appeal
    if (/out of warranty|not covered|no coverage|contract not in effect|duplicate|already paid/.test(r)) return "dead";
    return null;
  }

  // ---------- letters, in a shop owner's voice ----------
  const sig = (shop) => `${shop.owner || "[Owner name]"}\n${shop.name || "[Shop name]"}${shop.servicerId ? "\nServicer #" + shop.servicerId : ""}${shop.phone ? "\n" + shop.phone : ""}`;
  const head = (c) => `Claim ${c.claim_id}${c.auth ? " · Authorization " + c.auth : ""}${c.customer ? " · Customer " + c.customer : ""}${c.completed_date ? " · Completed " + c.completed_date : ""}`;
  const letters = {
    short: (c, R, shorts, shop) => `Subject: Short payment on claim ${c.claim_id}\n\n${head(c)}\n\nYou authorized this repair and we completed it. We billed ${money(R.billed)} and were paid ${money(R.paid)}, which leaves ${money(R.owed)} unpaid.\n\n${shorts.length ? shorts.map((l) => `- ${l.item}: billed ${money(l.billed)}, paid ${money(l.paid)}, short ${money(l.short)}`).join("\n") + "\n\n" : ""}These amounts are at the rates in our servicer agreement with you. The itemized invoice${shorts.some((l) => l.item === "Parts") ? " and our distributor's parts invoice are" : " is"} attached.\n\nPlease pay the remaining ${money(R.owed)}, or tell us in writing which line you are disputing and the section of our agreement you're relying on.\n\nThank you,\n${sig(shop)}`,
    resubmit: (c, R, shop) => `Resubmission note for claim ${c.claim_id}\n\n${head(c)}\n\nCorrected: ${R.rejectText}.\n${c.model ? "Model: " + c.model + "\n" : ""}${c.serial ? "Serial: " + c.serial + "\n" : ""}Data plate photo and invoice attached. Same repair, same claim, corrected field. Please process for ${money(R.billed)}.\n\n${sig(shop)}`,
    auth: (c, R, shop) => `Subject: Authorization for claim ${c.claim_id}\n\n${head(c)}\n\nThis claim was rejected for ${R.rejectText}. The work was dispatched to us and completed on ${c.completed_date || "[date]"}. Please send the authorization number for this job, or confirm the one on file, so we can resubmit for ${money(R.billed)}.\n\n${sig(shop)}`,
    late: (c, R, shop) => `Subject: Request for consideration, claim ${c.claim_id}\n\n${head(c)}\n\nThis claim was rejected as late. The repair was completed on ${c.completed_date || "[date]"} and was submitted on ${c.submitted_date || "[date]"}. The delay was caused by [parts backorder / portal outage / customer reschedule], documentation attached.\n\nThe repair was covered and done right. We're asking you to process it for ${money(R.billed)}.\n\n${sig(shop)}`,
    chase: (c, R, shop) => `Subject: Status of claim ${c.claim_id}\n\n${head(c)}\n\nWe submitted this claim on ${c.submitted_date || "[date]"} for ${money(R.billed)} and it hasn't been paid. Please tell us what you need to release it, or the date it will be paid.\n\n${sig(shop)}`,
    demand: (c, R, shop) => `Subject: Payment past terms, claim ${c.claim_id}\n\n${head(c)}\n\nYou approved this claim for ${money(R.billed)}. It is now past your net ${R.rules.payTermsDays || 30} terms and still unpaid. Please pay ${money(R.owed)} this week, or tell us the payment date.\n\n${sig(shop)}`,
    appeal: (c, R, shop) => `Subject: Appeal of denial, claim ${c.claim_id}\n\n${head(c)}\n\nThis claim was denied for: ${R.rejectText}. We disagree. [One sentence on why the repair was covered.] Photos, tech notes and the invoice are attached. Please reverse the denial and pay ${money(R.billed)}, or explain the denial with the section of the agreement it rests on.\n\n${sig(shop)}`,
  };

  // ---------- portfolio ----------
  function summarize(claims, opts = {}) {
    const fee = opts.feeRate ?? 0.25;
    const results = claims.map((c) => ({ claim: c, r: analyze(c, opts) }));
    const open = results.filter((x) => x.r.owed > 0 && !["recovered", "lost"].includes(x.claim.owed_status));
    const recovered = results.reduce((a, x) => a + num(x.claim.recovered_amount), 0);
    const byPayer = {}, buckets = { "0-30": 0, "31-60": 0, "61-90": 0, "90+": 0 };
    for (const x of open) {
      byPayer[x.r.payer] = (byPayer[x.r.payer] || 0) + x.r.owed;
      const a = x.r.age ?? 0; buckets[a <= 30 ? "0-30" : a <= 60 ? "31-60" : a <= 90 ? "61-90" : "90+"] += x.r.owed;
    }
    return {
      results, owedOpen: open.reduce((a, x) => a + x.r.owed, 0), countOpen: open.length,
      dueThisWeek: open.filter((x) => x.r.daysLeft != null && x.r.daysLeft >= 0 && x.r.daysLeft <= 7).length,
      recovered, fee: recovered * fee, shopKeeps: recovered * (1 - fee), byPayer, buckets,
    };
  }

  // ---------- CSV ----------
  function parseCSV(text) {
    const rows = []; let row = [], f = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; }
      else if (ch === '"') q = true;
      else if (ch === ",") { row.push(f); f = ""; }
      else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(f); rows.push(row); row = []; f = ""; }
      else f += ch;
    }
    if (f || row.length) { row.push(f); rows.push(row); }
    const clean = rows.filter((r) => r.some((x) => x.trim()));
    if (!clean.length) return [];
    const ALIAS = { claim: "claim_id", "claim #": "claim_id", "claim number": "claim_id", "claim_id": "claim_id", company: "payer", "warranty company": "payer", manufacturer: "payer",
      "amount billed": "billed", invoice: "billed", "amount paid": "paid", "reject code": "reject_code", "denial reason": "reject_reason", reason: "reject_reason",
      "completed": "completed_date", "complete date": "completed_date", "submitted": "submitted_date", "submit date": "submitted_date", "authorization": "auth", "auth #": "auth" };
    const hdr = clean[0].map((h) => { const k = h.trim().toLowerCase(); return ALIAS[k] || k.replace(/\s+/g, "_"); });
    return clean.slice(1).map((r) => Object.fromEntries(hdr.map((h, i) => [h, (r[i] ?? "").trim()])));
  }
  const COLUMNS = ["claim_id", "payer", "customer", "auth", "completed_date", "submitted_date", "status", "billed", "paid", "reject_code", "reject_reason", "model", "serial", "labor_billed", "labor_paid", "parts_billed", "parts_paid", "trip_billed", "trip_paid", "owed_status", "recovered_amount", "notes"];
  function toCSV(claims) {
    const e = (v) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    return [COLUMNS.join(","), ...claims.map((c) => COLUMNS.map((k) => e(c[k])).join(","))].join("\n");
  }

  const api = { PAYERS, RC, RC_TEXT, analyze, summarize, parseCSV, toCSV, COLUMNS, money };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Owed = api;
})(typeof window !== "undefined" ? window : globalThis);
