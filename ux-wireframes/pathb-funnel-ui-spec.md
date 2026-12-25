# Path B Funnel UI Spec — Quiz Landing, Trial Signup, Referral Loop
**Author:** UX Designer | **Ticket:** FIR-277 | **Date:** 2026-12-25 | **Status:** Ready for CTO handoff
**Reference:** CMO Path B Pivot Plan, Phase 1 Funnel Optimization | **Design system:** ux-design-system/design-system.md

---

## 0. Scope + Funnel Overview

Path B (product-led growth) funnel and its conversion targets (CMO plan, Q1 2027):

| Stage | Surface | Target | Owner after handoff |
|---|---|---|---|
| Attract → Quiz | Landing page `/` + Quiz `/quiz` | 500 quiz completions | Engineering |
| Quiz → Trial | Result page `/quiz/result/:token` → trial signup | 200 trial starts | Engineering |
| Trial → Referral | Referral loop (invite 1 mom, both get 2 weeks free) | 50 referral conversions | Engineering |
| Trial → Paid | MammaSync Plus $20/mo after 6-week free trial | 5,000 users / $7K MRR by Jun 2027 | Engineering |

Existing implementations this spec **upgrades** (all currently untracked in the repo, with known typecheck errors in QuizResultPage/SharePrompt/PricingPage — separate fix, not this spec's scope):
- `apps/web/src/pages/LandingPage.tsx` (133 lines) — Path-A framing ("join the waitlist")
- `apps/web/src/pages/QuizPage.tsx` (292 lines) — 14-question quiz + safety screen (KEEP, minor deltas only)
- `apps/web/src/pages/QuizResultPage.tsx` — archetype result + trial-start hook already wired (`trial_started`, `/onboarding?trial=`)
- `apps/web/src/components/SharePrompt.tsx`, `apps/web/src/pages/PricingPage.tsx` — exist, need the referral + trial-end states below

**Non-negotiable tone rules (apply to every surface):** no false urgency, no fake scarcity/countdowns, no guilt copy, no auto-checked boxes, no credit card required to start a trial, crisis resources reachable from every funnel surface (footer + crisis panel where mood content appears). Educational framing only — never "diagnose", "detect", or "treatment".

---

## 1. Landing Page `/` — Path B v2

Layout (mobile-first, max-w-5xl like current):

```
┌─────────────────────────────────────────┐
│ firstweeks        [Sign in] [Free quiz] │  header (unchanged)
├─────────────────────────────────────────┤
│ pill: Built for the fourth trimester    │
│ H1: The first weeks are hard.           │
│     You shouldn't have to guess alone.  │  (keep — validated voice)
│ sub: personalized support for sleep,    │
│      feeding, healing, mood.            │
│ [Start the free 5-minute quiz →]        │  primary CTA → /quiz
│ [See how the free trial works]          │  secondary CTA → #trial (anchor)
│ microcopy: No account needed for the    │
│ quiz. Educational, not medical advice.  │
├─────────────────────────────────────────┤
│ 3 benefit cards (keep existing copy,    │
│ swap card 2 CTA line to trial framing)  │
├─────────────────────────────────────────┤
│ How it works — 3 steps (REWRITE step 3) │
│  1. Take the free quiz — no account.    │
│  2. Get your result + 3 things to try.  │
│  3. Start your free 6 weeks of daily    │
│     check-ins (MammaSync Plus).         │
├─────────────────────────────────────────┤
│ NEW: #trial section — "Your first six   │  see §3 for full spec
│ weeks are on us" trial explainer card   │
├─────────────────────────────────────────┤
│ NEW: FAQ (3-5 items, SEO, <details>)    │  "Is this medical advice?"
├─────────────────────────────────────────┤
│ Crisis section (KEEP exactly as built)  │
├─────────────────────────────────────────┤
│ SiteFooter (keep; footer links unchanged)│
└─────────────────────────────────────────┘
```

Deltas from current build:
1. Primary CTA copy: "Take the free quiz" → **"Start the free 5-minute quiz"**; secondary CTA added → `#trial` anchor (trial explainer).
2. `steps[2]` rewrite (waitlist → trial). Trial explainer section per §3.3.
3. Add FAQ section (SEO for organic channel): `<details>` accordions, questions: Is Firstweeks medical advice? / What happens when the free trial ends? / What do you do with my answers? / I'm struggling right now — where do I get help? (crisis links inline).
4. Keep `landing_viewed` event; add `trial_section_viewed` (IntersectionObserver, once/session).

## 2. Quiz `/quiz` — KEEP, 3 minor deltas

Current build is correct (one question per screen, tap-to-advance, skip available, progress bar, safety screen on self-harm item). Deltas:
1. **Autosave + resume:** persist `answers + index` to `sessionStorage` (no PII beyond quiz answers); on return to `/quiz`, prompt: "Pick up where you left off?" — "Resume" / "Start over". Quietly expires after 7 days.
2. **Entry state with trial promise (optional but recommended):** before Q1, one screen: "14 short questions, about 5 minutes. Your answers personalize your result and your free trial plan. Skip anything. Your answers stay private." CTA "Let's begin". Reduces cold-start drop on Q1.
3. **Completion transition:** replace instant navigate with the existing "Building your result…" spinner (already present) — keep ≥800ms so the result doesn't feel like a flash.

Keep `quiz_started` / `quiz_question_answered` / `safety_resource_shown`; add `quiz_completed` on submit success (missing today), `quiz_resumed`.

## 3. Result → Free Trial Signup

### 3.1 Result page `/quiz/result/:token`
Keep: archetype read, 3 weekly suggestions, share prompt (post-quiz share ask stays **once, dismissible**, copy softened — see §4.3). Upgrade the trial module:

```
┌─────────────────────────────────────────┐
│ Card: Your recovery plan, every day     │
│ For 6 weeks, MammaSync Plus sends your  │
│ personalized daily check-in, tracks     │
│ sleep/feeding/healing/mood patterns,    │
│ and knows when to point you to extra    │
│ support.                                │
│ ✓ Free for 6 full weeks                 │
│ ✓ No credit card needed                 │
│ ✓ We remind you 3 days before it ends   │
│ [Start my free 6 weeks]                 │
│ link: See what's included →  /pricing   │
└─────────────────────────────────────────┘
```
- Fires `trial_offer_viewed`; CTA fires `trial_offer_clicked`.

### 3.2 Trial signup (auth modal or `/signup?trial=plus`)
Minimal fields — email + password (or continue-with-email magic link if CTO prefers), + optional first name. NO payment fields. Screen copy:

- H1: "Start your free 6 weeks"
- Bullet list (3 items above, verbatim — they are the anti-dark-pattern contract)
- Consent line (single, plain): "By continuing you agree to the Terms and acknowledge the Privacy Policy." Links, no checkbox needed for ToS at signup if legal agrees; otherwise ONE unchecked checkbox with neutral label.
- Button: "Create my account". Sub-line: "Already have an account? Sign in."
- Fires `signup_started` / `trial_started { tier:'plus', trial:true }`.

### 3.3 Trial explainer (landing `#trial` + pricing cross-ref)
One card, three rows, plain language:
1. "Free for 6 weeks — full MammaSync Plus, nothing gated."
2. "After that it's $20/month — cancel anytime, in two taps, no email required." (link to /pricing)
3. "3 days before your trial ends we'll show a reminder in the app and send one email. If you do nothing, we do NOT auto-charge — the trial simply ends and you keep your data in read-only free mode."
   > **This third row is the trust Differentiator.** Free-tier read-only after trial = no forced conversion, no data hostage. Engineering note: requires a free tier on the billing model; if CTO cannot ship free tier by launch, the copy must instead say "we'll ask before charging you — nothing happens automatically."

## 4. Referral Loop — "invite one mom, both get 2 weeks free"

### 4.1 Mechanics (product contract)
- Every user has a permanent referral link/code: `/{referral-code}` style share URL with `?ref=` param persisted through quiz → signup.
- **Reward:** when the referred user completes signup (trial start), the SENDER gets +14 days (trial extension or $ credit if already paid), and the RECEIVER gets +14 days added to their trial. Both sides stated plainly.
- Cap: sender can earn up to 10 referral bonuses (12 weeks of Plus free max) — prevents farming, stated in FAQ ("So it stays fair, rewards cap at 10 friends per account").
- No milestones, no tiers, no countdowns, no "friends who joined" surveillance beyond count of rewards earned.

### 4.2 Surfaces
1. **Result page (soft):** one line under the trial card — "Know another new mom? You'll both get 2 extra weeks free — after you start your trial." (link, not modal; only after trial started)
2. **In-app referral card** (dashboard + settings): shows personal link, copy button, native share sheet (reuse existing `SharePrompt` component after fixing its key errors), rewards-earned count: "2 friends joined — 4 weeks of Plus added".
3. **Referred-landing state:** arriving via `/r/:code` (or `?ref=`) → landing page renders a one-line trust strip under the pill: "Your friend {firstName} thought this might help. Your free trial gets 2 extra weeks." No fake personalization beyond first name the sender chose to include (sender picks a preset "note" — 3 options, optional; no free-text to keep PHI/abuse risk out).

### 4.3 Copy guardrails
- Post-quiz share ask (existing `window.confirm` in QuizResultPage) — REWRITE as in-page card, not confirm(): "Share your result with a mom who might need it? Your result stays private — only the link is shared." Buttons: "Share link" / "Maybe later". Shown once per user, dismissible forever.
- Never: "Only 2 left!", "Your friends are waiting", streak-guilt, or reward expiration timers.
- Fires: `referral_link_copied`, `referral_share_opened`, `referred_visit {code}`, `referral_converted {senderId}` (server-side truth; client events only for funnel debug).

## 5. Trial → Paid Conversion Touchpoints
1. **Trial banner (in-app):** appears from day 38 (D-3): "Your free 6 weeks end Thursday. After that, Plus is $20/mo — or your data stays in free mode. [Keep Plus] [What changes]". Dismissible daily, never blocks a check-in.
2. **D-3 email** (one): same copy as banner + reminder "no card on file, nothing auto-charges".
3. **Trial-end day:** full-width one-time card above check-in: "Your 6 free weeks ended. Your history is safe. Free mode: check-ins still work; patterns/insights pause." [Restart Plus] [Continue free].
4. `/pricing` (exists, fix router/type errors separately): 2 tiers max, $20/mo Plus emphasized, annual optional if billing supports it; cancel-flow copy "Two taps in Settings → Subscription. No email, no call."

## 6. Analytics → CMO Metrics Mapping
| CMO metric | Event (server truth where possible) |
|---|---|
| Quiz completions (500) | `quiz_completed` |
| Trial starts (200) | `trial_started` |
| Referral conversions (50) | `referral_converted` |
| Funnel debug | `landing_viewed`, `trial_offer_viewed/clicked`, `signup_started`, `referral_link_copied`, `referred_visit` |

No PII in event payloads (source + archetype/anonymous ids only) — same rule as the waitlist screener.

## 7. Engineering Acceptance Checklist (CTO)
1. Landing: new CTA copy + `#trial` section + FAQ + `trial_section_viewed` event.
2. Quiz: sessionStorage autosave + resume prompt; `quiz_completed` event; entry state screen.
3. Result: trial card (§3.1) with 3 verbatim trust bullets; `trial_offer_viewed/clicked`.
4. Signup: no payment fields; `trial_started {trial:true}`; ToS handling per §3.2.
5. Referral: `?ref=`/`/r/:code` capture → signup persistence; referral card + SharePrompt fix; reward grant server-side (+14d both sides, cap 10); `referral_converted` server event.
6. Billing states: D-3 banner, D-3 email, trial-end free/read-only mode (or pre-charge consent variant per §3.3 note).
7. Crisis section + footer crisis links present on ALL new surfaces; no `confirm()` dialogs anywhere in the funnel.
8. `tsc --noEmit` green for all touched files (existing 14 pre-existing errors in SharePrompt/PricingPage/QuizResultPage must be fixed when those files are touched here).

## 8. Out of Scope (this ticket)
Quiz content/copy changes (14 questions frozen until clinical review), paid tier pricing changes, email tooling choice (CMO), A/B framework (post-launch), native share target on Android app (mobile app later).
