# Admin Full-Data Plan (owner-confirmed 2026-12-30)

goal: admin bina member login kiye har member ka saara data ek jagah dekhe;
har income type ka alag section; P2P me Main+Earning dono options.

## Step 0 — deploy pending Members panel (already built/tested locally)
- Members list: Total Income per member + 12 number tiles; detail modal me
  Profile/Referral + Money + income-by-stream.
- Verify: API tests, portal build already green; commit + VPS deploy + live smoke.

## Step 1 — backend additive data (no behaviour change to money logic)
- IncomeReports: period `all` (lifetime) support in getSummary/getByTypeMembers/getByTypeLedger.
- getMemberIncomeDetail += sponsorChain (upar tak, cycle-guarded), directCount,
  teamCount (descendants, visited-guarded BFS), recent deposits & withdrawals of member.

## Step 2 — member full page (new page, same admin layout)
- Route /admin/members/[id]: profile+wallet, sponsor chain, directs (tap -> unka page),
  team count, packages, wallet buckets, income breakdown lifetime, recent income,
  deposits, withdrawals. Bina View-As/member login.
- Members list + Income Monitoring rows: tap -> ye page (Link), modal nahi.

## Step 3 — Income Monitoring separate sections
- Upar 8 income-type section cards (lifetime totals, credited/blocked) — har card
  apne type ki member list + ledger kholta hai.
- Period: All Time / Monthly / Daily; auto-load (Load dabane ki zaroorat nahi).

## Step 4 — P2P Main/Earning both-side options (money logic, tests first)
- transferP2P params: senderWallet 'MAIN'|'EARNING', receiverWallet 'MAIN'|'EARNING'
  (default MAIN/MAIN = purana behaviour exactly).
- EARNING source: 5 earning buckets se waterfall debit (withdrawal order),
  double-entry balanced batch. EARNING destination: personalRoiWallet me credit
  (generic earning bucket) jismein double-entry credit bhi wahi account.
- Send page UI: "Bhejo kis se" + "Kiske wallet me jaye" dono toggles, confirm screen
  par dono dikhenge. Unit tests dono combos + insufficient + dedupe.

## Step 5 — final verify + deploy + live smoke (har step alag commit)
Rollback: har step alag commit hai; feature frontend-only steps revert safe hain.
P2P step me default MAIN/MAIN purana flow hai isliye rollback = purana UI.
