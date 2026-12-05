# Fulfillment playbook (target: delivered within 1 business day)

## 1. Intake (5 min)
Required from the contractor: job address, conditioned sq ft (or plans), year built, foundation type, where ducts run, photos of each elevation and the windows (or plans), equipment model(s) being quoted, program (NYS Clean Heat / Mass Save / permit), date needed.
Missing something? Reply once with a single list of what's missing. Never block on items that have a program default.

## 2. Build the take-off (AI, 10 min)
- From plans or photos: footprint, floors, ceiling heights, window and door areas per orientation, wall/ceiling/floor types.
- Run the LoadDesk estimator (site/estimator.js) as a sanity anchor.
- Look up the program design temperatures (NYS Clean Heat Weather Station Reference; must be within 5°F of default).

## 3. Enter in ACCA-approved software (CoolCalc Pro)
- Block load unless the program or utility needs floor-by-floor (Con Edison) or room-by-room for duct design.
- Indoor design: 70°F heating max 72°F, cooling min 75°F.
- Infiltration: program default ACH unless the contractor has a blower door number.
- Uninspectable insulation: program defaults. No safety factors.

## 4. Manual S selection
Select from the manufacturer's extended performance tables at the design conditions, not nominal tonnage or AHRI. For NYS Clean Heat: size each outdoor unit to the dominant load of the zones it serves; multi-zone = block load of the space served.

## 5. Human QA checklist (must pass before sending)
- [ ] Address, contractor and homeowner name correct on report
- [ ] Design temps within program tolerance; indoor temps within limits
- [ ] Sq ft and volume match plans/photos
- [ ] Window areas plausible (8 to 25% of wall)
- [ ] Heating Btu/h per sq ft and sq ft per ton within ±35% of LoadDesk estimate, or the difference is explained
- [ ] Selected equipment capacity at design conditions covers the load without oversizing beyond program limits
- [ ] No humidification, duct losses for ductless, or unsourced safety factors
- [ ] PDF opens, all pages present

## 6. Deliver
Email: Manual J PDF, Manual S selection sheet, one-page portal summary (heating load, cooling load, design temps, equipment capacity at design). Include a payment link (not for a free first job). Log the job in jobs.csv.

## 7. Revisions
If a program reviewer rejects or asks a question, revise free within 1 business day. Log the reason; every rejection becomes a QA checklist line.

## Rules
- Never invent site data. If it can't be seen or isn't given, use the program default and say so in the report notes.
- Never claim PE or ACCA certification. We aren't a PE firm.
