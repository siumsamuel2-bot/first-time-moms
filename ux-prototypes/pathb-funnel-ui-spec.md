# Path B Funnel UI Spec — Landing, Quiz, Trial, Referral

**Author:** UXDesigner | **Ticket:** [FIR-277](/FIR/issues/FIR-277) | **Version:** 1.0 (2026-12-25)
**References:** `CMO_PATH_B_PIVOT_PLAN.md` Phase 1, `marketing/PATH_B_PIVOT_EXECUTION_PLAN.md`, `ux-design-system/design-system.md`
**Status:** Ready for CTO handoff

---

## 0. Funnel Overview

```
Landing (/) ──> Quiz (/quiz, 14 questions, no account) ──> Result (/quiz/result/:token)
    │                                                            │
    │                                                   [trial offer module]
    │                                                            ▼
    │                                              Trial Signup (/trial/start)
    │                                                            │
    │                                                            ▼
    │                                              Onboarding (delivery profile, daily check-ins)
    │
    └──> Referral inbound (/r/:code → landing with welcome variant)

Referral loop (in-app): Referrals screen → share link → friend lands on /r/:code →
friend starts 6-week free trial → BOTH accounts credited +2 weeks
```

**Targets (CMO, Q1 2027):** 500 quiz completions · 200 trial starts · 50 referral conversions.
**North-star UX constraint:** calm, honest, no dark patterns. Every funnel screen must pass the
"3am test": readable one-handed, by a sleep-deprived mother, without anxiety-inducing framing.

---

## 1. Landing Page v2 (Path B) — `/`

Existing `LandingPage.tsx` is waitlist-era. Keep the shell (hero, benefits, how-it-works, crisis
section, `SiteFooter`); change the funnel framing.

### 1.1 Section order (top to bottom)

| # | Section | Content | Notes |
|---|---------|---------|-------|
| S1 | Header | wordmark + "Sign in" ghost + "Take the quiz" primary | unchanged |
| S2 | Hero | badge "For first-time moms in the fourth trimester"; H1 unchanged ("The first weeks are hard. You shouldn't have to guess alone."); sub: "…Start with a free five-minute quiz and get advice you can actually use this week."; CTA row: primary "Take the free quiz" → `/quiz`, secondary (outline) "Explore MammaSync Plus" → `/pricing`; trust line unchanged ("No account needed. Your answers stay private. Educational information, not medical advice.") | **Change:** secondary CTA swaps login link for pricing; login stays in header |
| S3 | Benefits | 3 cards (quiz / daily check-ins / escalation) | keep; update card 3 body: "…we point you to real, screened support" — unchanged |
| S4 | How it works | 3 steps — **update step 3**: "Start your free 6-week MammaSync Plus trial for daily check-ins, or share your result with a mom who needs it." | replaces "Join the waitlist" |
| S5 | Trial strip (NEW) | quiet card: "MammaSync Plus — free for 6 weeks. Personalized daily check-ins, recovery tracking, and guidance. Then $20/month. Cancel anytime. No card required to start." + ghost button "See what's included" → `/pricing` | single line of honest terms; no countdown, no urgency color |
| S6 | Referral whisper (NEW, optional) | one sentence under trial strip: "Know another new mom? You'll both get 2 extra weeks free." → links `/referrals` (requires account; if not signed in → signup with referral context) | must not be a modal, must not interrupt scroll |
| S7 | Crisis block | unchanged (988, PSI, 911) | keep verbatim |
| S8 | Footer | `SiteFooter` | unchanged |

### 1.2 Rules

- **No fake scarcity**: no "limited time", no countdown, no urgency colors on non-crisis elements.
- **No auto-play media**; reduced-motion respected (`prefers-reduced-motion` → disable `animate-fade-in`).
- SEO meta unchanged except description gains "free 6-week trial" phrasing only if ≤160 chars.
- Analytics: keep `landing_viewed`; add `trial_strip_visible` (once/visit), `pricing_from_landing`.

---

## 2. Quiz UI — `/quiz`

Existing `QuizPage.tsx` is **approved as the base** (progress bar, one-question-per-screen, skip,
back, safety screen on q10). Spec deltas only:

1. **Result loading state**: replace "Building your result…" text with a 1-line reassuring note:
   "One moment — putting your plan together." (keep spinner; no percentage, no fake steps).
2. **Abandon/resume**: answers persist to `sessionStorage` (`fw_quiz_v1`) and are restored on
   revisit within 30 days; restore silently (no modal). `quiz_resumed` event with index.
3. **Exit safety**: closing mid-quiz shows no intercept. On return, resume from last answered.
4. **Completion**: navigate to `/quiz/result/:token` (unchanged). Do **not** show any share
   prompt before the result is fully read (see §3.4).
5. Error state: keep inline alert, copy "Something went wrong. Your answers are safe — try again."
   Retry resubmits the same answers (no data loss).

---

## 3. Result Page — `/quiz/result/:token`

`QuizResultPage.tsx` needs structural fixes before Path B traffic. These are **blocking UX debts**:

### 3.1 Remove the blocking share confirm
Current code calls `window.confirm('Your personalized advice results might help a friend…')`
immediately after the result loads. **Delete it.** A system dialog on first read is jarring,
interrupts comprehension, and biases consent. Sharing moves to an explicit "Share this result"
button (see §5). Event `share_link_opened` fires from the button/SharePrompt only.

### 3.2 Layout (top to bottom)

| # | Section | Content |
|---|---------|---------|
| R1 | Result header | archetype label ("Sleep-Depleted", etc.) + result headline + summary |
| R2 | "Three things to try this week" | from result payload; numbered cards, actionable, no clinical alarm tone |
| R3 | Safety module (conditional) | if `result.safety`: crisis resources panel renders at top of page (before R1), care-first copy, 988/PSI/911; tracks `safety_resource_shown` (exists) |
| R4 | Trial offer (NEW) | see §3.3 |
| R5 | Email capture (keep) | "Get this plan as a weekly email" — email + consent checkbox, consent-first, unchanged API |
| R6 | Share (moved) | explicit "Share this result" ghost button → §5 share sheet |
| R7 | Crisis block | keep existing footer crisis section |

### 3.3 Trial offer module (R4) — the Path B conversion point

Card, calm variant (primary-50 bg, no red/amber):

- Title: "Keep this going with MammaSync Plus"
- Body: "Your result adapts daily. Try everything free for 6 weeks — then $20/month. No card
  required to start, cancel anytime."
- Primary button: "Start my free 6 weeks" → `/trial/start` (carries `token`, `source`, `archetype`)
- Secondary link: "Compare plans" → `/pricing`
- If user already has an account/session: button becomes "Open my trial" → `/` (app home).
- Event `trial_offer_visible` (once per result view), `trial_offer_clicked`.

### 3.4 State rules

- Invalid/expired token → existing error copy "This result link is no longer available." +
  button to retake quiz (`/quiz`). Never a dead end.
- Result page must render fully without JS share APIs (no `window.confirm`, no `navigator.share`
  in render path).

---

## 4. Trial Signup UI — `/trial/start` (NEW)

**Goal:** 200 trial starts in Q1 with zero dark patterns. **No payment method at signup.**

### 4.1 Step flow (3 screens max)

**T0 — Context screen** (skip if arriving from R4 with token; user already saw terms)
- "Your free trial: 6 weeks of MammaSync Plus."
- Bullet list (3 items max): daily check-ins shaped by your result · recovery tracking ·
  guidance + screened support when something looks concerning.
- Honest terms block (caption size, muted): "After 6 weeks it's $20/month. We'll email and
  remind you in-app 1 week before it starts. Cancel anytime — two taps, no call."
- Button: "Create my account" → T1.

**T1 — Account creation**
- Email + password (existing auth API). Copy: "This is how your plan remembers you."
- Below fold: link "Already have an account? Sign in" (returns to /trial/start, logged-in state).
- No marketing checkbox (email updates consent lives on result page R5 only).

**T2 — Personalize (3 quick fields, all optional, skippable)**
- Baby's birth date (helps schedule check-ins), feeding method (single select), "Anything you
  want Firstweeks to know?" (optional textarea, 280 char cap).
- Microcopy: "You can change all of this later in Settings."

**T3 — Confirmation**
- "You're set. Your trial runs through **{date +42 days}**."
- Secondary: "See your first check-in" → `/` (app). Referral invite card appears on first app
  load (§5.3), NOT as an interstitial here.

### 4.2 Trial lifecycle UX (in-app)

| Moment | Surface | Copy / behavior |
|--------|---------|-----------------|
| Day 0 | App banner (dismissible) | "Your 6-week trial is on. We'll remind you before it ends." |
| Day 28 (start of week 5) | Weekly email + in-app card | "3 weeks left in your trial. Here's what MammaSync Plus has done for you: {3 personalized stats}." |
| Day 35 | In-app card + email | "Your trial ends {date}. After that it's $20/month — cancel anytime in Settings → Plan." |
| Day 40 | Email only (if no card interaction) | same terms, no new urgency, no discount countdown |
| Day 42+ unpaid | App continues in **free tier** (read-only history + weekly digest), banner: "Trial ended — your data is safe. Upgrade for daily check-ins." | **Never lock/delete data; never nag more than once/day** |

- Cancel flow: Settings → Plan → "Cancel trial" → 1 confirm screen ("Your data stays available
  until {date}") → done. No retention modal, no "are you sure" maze.
- Events: `trial_started` (exists), `trial_reminder_seen`, `trial_converted`, `trial_cancelled`,
  `trial_expired_free`.

---

## 5. Referral Loop UI — "Invite 1 friend, get 2 weeks free"

**Reward rule (CMO plan):** referrer gets +2 weeks; referred friend gets +2 weeks on top of their
6-week trial (8 weeks total). Both credits apply automatically; no points, no tiers.

### 5.1 API contract needed (flag for CTO)

- `POST /api/referrals/invite` → creates single-use code bound to referrer account.
- `GET /r/:code` (public) → valid-code check; invalid/expired → landing with neutral note.
- `POST /api/referrals/claim` on trial start → credits both accounts (+14 days each).
- No PHI in codes or analytics; code is opaque, 10 chars.

### 5.2 Referrals screen — `/referrals` (in-app)

- Header: "Invite a mom who needs this."
- Explainer: "You both get 2 extra weeks free when she starts her trial. No rush — your link
  never expires."
- Referral link + code display; copy button; native share via Web Share API on mobile;
  `referral_share_opened`, `referral_link_copied` events.
- Status card (if used): "1 friend started her trial · 2 weeks added to your plan" — factual,
  celebratory but not streak/pressure framing.

### 5.3 Trigger moments (in-app, never blocking)

1. **First app load after trial start (T3)**: one-time card in home feed, dismissible.
2. **Post-quiz share (anonymous visitors)**: result page R6 button → share sheet; no reward copy
   for anonymous users (no account to credit) — copy is purely "share your result".
3. **7-day streak + positive-emotion + escalation-recovery triggers**: keep existing
   `SharePrompt` component; fix key mismatches (below). All prompts are one-tap dismiss and
   max once per trigger type per week.

### 5.4 Inbound referral landing — `/r/:code` (NEW)

- Valid code: landing page with S2 hero variant: badge "A friend thought this might help";
  everything else identical; CTA unchanged → `/quiz`.
- Invalid code: identical landing page, no badge, no error state (silent fallback; never make
  the visitor feel flagged).
- Event `referred_landing_viewed` (with code validity flag only).

### 5.5 Ethics guardrails

- Sharing is never required to access any content or feature (no gate).
- No public leaderboards, no "n friends left" mechanics.
- Copy never implies medical endorsement ("a friend thought this might help" — not "doctor
  recommended").
- Referred-trial terms shown identically to organic (§4.1 T0).

---

## 6. Known engineering debts to fold into this ticket's build (from `tsc --noEmit`, 14 errors)

1. `QuizResultPage.tsx`: remove `useRouter` import (not exported by react-router-dom) →
   `useNavigate`; `_capturing` naming; prop/variant type fixes.
2. `SharePrompt.tsx`: key mismatches (`'positive-emotion'` vs `positive_emotion`,
   `'post-quiz'` vs `postQuiz`, `'weekly-report'` vs `weekly_report`) — pick snake_case
   (matches `triggerReason: 'post-quiz'` event payloads → migrate to snake_case everywhere).
3. `PricingPage.tsx`: `useRouter` → `useNavigate`; `useMemo` import; optional `badge` access;
   Button `variant="link"` not in variant set → use `variant="ghost"` or extend variants.
4. Funnel pages must be routed: `/trial/start`, `/referrals`, `/r/:code` (new),
   `/pricing` verify route exists.

---

## 7. Analytics → CMO metrics map

| Funnel metric (CMO target) | Event(s) |
|---|---|
| Quiz completions (500 Q1) | `quiz_started` → `quiz_completed` (add on submit success) |
| Trial starts (200 Q1) | `trial_offer_clicked` → `trial_started` (exists; ensure `meta.tier='plus'`) |
| Referral conversions (50 Q1) | `referral_share_opened` → `referred_landing_viewed` → `trial_started` with `meta.referred=true` |
| Share prompts | `share_link_opened` (exists) with `triggerReason` snake_case |

All events fire client-side via existing `track()`; no PHI in any payload (ids are tokens).

---

## 8. Acceptance checklist (gates Path B launch)

- [ ] Landing v2: trial strip + referral whisper live; "Join the waitlist" copy gone from funnel paths
- [ ] Quiz: resume works after reload; no share prompt before result; loading copy updated
- [ ] Result: `window.confirm` removed; trial module renders with honest terms; safety module still leads when flagged
- [ ] Trial signup: 3-step flow complete; no payment method required; day-28/35/40 reminders scheduled; cancel = 2 taps
- [ ] Referral: `/r/:code` valid + invalid paths behave per spec; credits apply to both sides; `/referrals` screen live
- [ ] All 14 pre-existing tsc errors in SharePrompt/QuizResultPage/PricingPage resolved (CI green)
- [ ] Analytics events present per §7; no PHI in payloads
- [ ] 3am test pass: every new screen readable one-handed, no urgency colors, no intercepts
