import { randomBytes } from 'node:crypto';
import {
  PUBLIC_QUIZ_QUESTIONS,
  type QuizResult,
  SAFETY_RESOURCES,
  scoreQuiz,
  validateQuizAnswers,
} from '@firstweeks/shared/rules/public-quiz.js';
import type { Prisma } from '@prisma/client';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { config } from '../config.js';
import { prisma } from '../utils/prisma.js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const ALLOWED_EVENTS = new Set([
  'landing_viewed',
  'quiz_started',
  'quiz_question_answered',
  'quiz_completed',
  'safety_resource_shown',
  'email_captured',
  'result_shared',
  'share_link_opened',
  'pricing_viewed',
  'trial_started',
]);

interface QuizSubmissionBody {
  answers?: unknown;
  consentEmail?: boolean;
  email?: string;
  source?: string;
  shareId?: string;
}

interface WaitlistBody {
  email?: string;
  consent?: boolean;
  source?: string;
  archetype?: string;
}

interface ShareBody {
  token?: string;
}

interface ShareLinkBody {
  source?: string;
  archetype?: string;
}

interface EventBody {
  name?: string;
  source?: string;
  archetype?: string;
  meta?: Record<string, unknown>;
}

interface ScreeningSubmissionBody {
  consented?: boolean;
  consentVersion?: string;
  answers?: unknown;
  source?: string;
}

const SCREENING_SUPPORT_RESOURCES = {
  crisisLine: { label: 'Call or text 988', phone: '988', sms: '988' },
  crisisTextLine: { label: 'Crisis Text Line', phone: '741741', sms: '741741', keyword: 'HOME' },
  psi: { label: 'Postpartum Support International helpline', phone: '1-800-944-4773' },
  emergency: { label: 'If you are in immediate danger, call 911', phone: '911' },
} as const;

const HARD_DISQUALIFIERS: Record<string, string> = {
  not_first_baby: 'This study is for first-time parents.',
  outside_window: "We can't confirm you're within the 0-12 week postpartum window.",
  no_remote_format: 'Not eligible for the remote video session format.',
  no_smartphone: 'This study requires a smartphone for the app-based pilot.',
};

function nextFwId(count: number): string {
  return `FW-WL-${String(count + 1).padStart(3, '0')}`;
}

const Q1_OPTIONS = new Set(['yes', 'no', 'prefer_not_to_say']);
const Q6_OPTIONS = new Set(['iphone', 'android', 'other', 'none']);
const Q11B_OPTIONS = new Set([0, 1, 2, 3]);
const Q22B_OPTIONS = new Set(['yes', 'no']);

const FREE_TEXT_MAX = 1000;

function weeksFromDob(dob: unknown): number | null {
  if (typeof dob !== 'string' || dob === 'not_sure') return null;
  const d = new Date(dob);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  const weeks = (now.getTime() - d.getTime()) / (7 * 24 * 60 * 60 * 1000);
  return Math.round(weeks);
}

function asNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

interface ScreenerResult {
  eligible: boolean;
  disqualified: boolean;
  disqualifyReason?: string;
  holdQueue: boolean;
  manualReview: boolean;
  safetyFlag: boolean;
  safetyPanelShown: boolean;
  humanReviewFlag: boolean;
  reviewDueAt?: Date;
  sameDayCall: boolean;
  piNotified: boolean;
  invalidAnswers: boolean;
  phq2?: number;
  gad2?: number;
  q11b?: number;
  q2bMismatch?: boolean;
  q22b?: boolean;
}

function evaluateScreener(answers: Record<string, unknown>): ScreenerResult {
  const q01 = answers.q01;
  const q1 = answers.q1;
  const q2Raw = answers.q2;
  const q2IsNotSure = q2Raw === 'not_sure';
  const q2 = asNumber(q2Raw);
  const q2b = answers.q2b;
  const q5 = asNumber(answers.q5);
  const q6 = answers.q6;
  const q8 = asNumber(answers.q8);
  const q9 = asNumber(answers.q9);
  const q10 = asNumber(answers.q10);
  const q11 = asNumber(answers.q11);
  const q11b = asNumber(answers.q11b);
  const q22b = answers.q22b;

  let disqualified = false;
  let disqualifyReason: string | undefined;
  const holdQueue = false;
  let manualReview = false;
  let safetyFlag = false;
  let safetyPanelShown = false;
  let humanReviewFlag = false;
  let reviewDueAt: Date | undefined;
  let sameDayCall = false;
  let piNotified = false;
  let phq2: number | undefined;
  let gad2: number | undefined;
  let q2bMismatch: boolean | undefined = false;
  let invalidAnswers = false;

  // Q0.1: consent-to-contact (required checkbox)
  if (q01 !== true) {
    return {
      eligible: false,
      disqualified: true,
      disqualifyReason: 'Research consent-to-contact not provided.',
      holdQueue: false,
      manualReview: false,
      safetyFlag: false,
      safetyPanelShown: false,
      humanReviewFlag: false,
      reviewDueAt: undefined,
      sameDayCall: false,
      piNotified: false,
      invalidAnswers: false,
    };
  }

  // Q1: first baby
  if (typeof q1 === 'string' && !Q1_OPTIONS.has(q1)) {
    disqualified = true;
    disqualifyReason = 'Invalid answer for Q1.';
  } else if (q1 === 'no') {
    disqualified = true;
    disqualifyReason = HARD_DISQUALIFIERS.not_first_baby;
  } else if (q1 === 'prefer_not_to_say') {
    manualReview = true;
  }

  // Q2: weeks postpartum (0-52). "not sure" → manual review, never auto-reject (§8).
  if (q2IsNotSure) {
    manualReview = true;
  } else if (q2 === null || q2 < 0 || q2 > 52) {
    disqualified = true;
    disqualifyReason = 'Invalid or out-of-range answer for Q2.';
  } else if (q2 > 12) {
    disqualified = true;
    disqualifyReason = HARD_DISQUALIFIERS.outside_window;
  }

  // Q2b: baby DOB cross-check vs Q2 (±1 week), never auto-reject
  if (q2b !== undefined && q2b !== 'not_sure' && q2 !== null) {
    const dobWeeks = weeksFromDob(q2b);
    if (dobWeeks !== null && Math.abs(dobWeeks - q2) > 1) {
      q2bMismatch = true;
      manualReview = true;
    }
  }

  // Q5: age gate 18-45
  if (q5 !== null && (q5 < 18 || q5 > 45)) {
    disqualified = true;
    disqualifyReason = 'Age outside eligible range (18-45).';
  }

  // Q6: smartphone gate
  if (typeof q6 === 'string' && !Q6_OPTIONS.has(q6)) {
    disqualified = true;
    disqualifyReason = 'Invalid answer for Q6.';
  } else if (q6 === 'other' || q6 === 'none') {
    disqualified = true;
    disqualifyReason = HARD_DISQUALIFIERS.no_smartphone;
  }

  // Q8-Q11 range validation (0-3 per item per instrument option sets).
  // Out-of-range values are rejected as INVALID_ANSWERS — never silently suppressed.
  for (const [_key, value] of [
    ['q8', q8],
    ['q9', q9],
    ['q10', q10],
    ['q11', q11],
  ] as [string, number | null][]) {
    if (value !== null && (value < 0 || value > 3)) {
      invalidAnswers = true;
      break;
    }
  }

  // Q8-Q11: PHQ-2 / GAD-2 server-side scoring
  if (!invalidAnswers && q8 !== null && q9 !== null) phq2 = q8 + q9;
  if (!invalidAnswers && q10 !== null && q11 !== null) gad2 = q10 + q11;

  const elevated = (phq2 ?? 0) >= 3 || (gad2 ?? 0) >= 3;
  if (elevated) {
    safetyFlag = true;
    safetyPanelShown = true;
    manualReview = true;
  }

  // Q11b: self-harm (PHQ-9 item 9)
  if (q11b !== null && q11b > 0) {
    safetyFlag = true;
    humanReviewFlag = true;
    sameDayCall = true;
    piNotified = true;
    reviewDueAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    disqualified = true;
    disqualifyReason = 'Care-first exit — support resources shown.';
    safetyPanelShown = true;
  }

  // Q11b must be a valid option if provided
  if (q11b !== null && !Q11B_OPTIONS.has(q11b)) {
    disqualified = true;
    disqualifyReason = 'Invalid answer for Q11b.';
  }

  return {
    eligible: !disqualified && !holdQueue && !manualReview && !invalidAnswers,
    disqualified,
    disqualifyReason,
    holdQueue,
    manualReview,
    safetyFlag,
    safetyPanelShown,
    humanReviewFlag,
    reviewDueAt,
    sameDayCall,
    piNotified,
    invalidAnswers,
    phq2,
    gad2,
    q11b: q11b ?? undefined,
    q2bMismatch,
    q22b: typeof q22b === 'string' && Q22B_OPTIONS.has(q22b) ? q22b === 'yes' : undefined,
  };
}

function fail(reply: FastifyReply, status: number, code: string, message: string) {
  return reply.status(status).send({ success: false, error: { code, message } });
}

function normalizeEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) return null;
  return email;
}

function normalizeSource(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const source = value.trim().slice(0, 80);
  return source.length > 0 ? source : undefined;
}

async function recordEvent(
  name: string,
  data: { source?: string; archetype?: string; meta?: Record<string, unknown> } = {}
) {
  try {
    await prisma.analyticsEvent.create({
      data: {
        name,
        source: data.source,
        archetype: data.archetype,
        meta: data.meta as unknown as Prisma.InputJsonValue,
      },
    });
  } catch {
    // Analytics must never break the user flow.
  }
}

function publicResult(result: QuizResult) {
  return {
    archetype: result.archetype,
    archetypeLabel: result.archetypeLabel,
    headline: result.headline,
    summary: result.summary,
    adviceCards: result.adviceCards,
    secondaryModules: result.secondaryModules,
    weekNudge: result.weekNudge,
    safety: result.safety,
    safetyResources: result.safety ? SAFETY_RESOURCES : null,
    disclaimer: result.disclaimer,
  };
}

export async function publicRoutes(app: FastifyInstance) {
  app.post<{ Body: QuizSubmissionBody }>(
    '/public/quiz/submissions',
    { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const body = request.body ?? {};
      const validation = validateQuizAnswers(body.answers);
      if (!validation.ok) {
        return fail(
          reply,
          400,
          'INVALID_ANSWERS',
          'Some answers were not understood. Please review the quiz and try again.'
        );
      }

      const email = body.email ? normalizeEmail(body.email) : null;
      if (body.email && !email) {
        return fail(reply, 400, 'INVALID_EMAIL', 'Please enter a valid email address.');
      }
      if (body.consentEmail && !email) {
        return fail(reply, 400, 'EMAIL_REQUIRED', 'An email is required to receive updates.');
      }

      const result = scoreQuiz(validation.answers);
      const token = randomBytes(32).toString('base64url');
      const source = normalizeSource(body.source);
      const shareId = normalizeSource(body.shareId);
      // q10 is a crisis answer, not marketing data: persist the flag only.
      const { q10: _q10, ...storedAnswers } = validation.answers;

      await prisma.quizSubmission.create({
        data: {
          token,
          archetype: result.archetype,
          answers: storedAnswers,
          safetyFlag: result.safety,
          resultJson: publicResult(result) as unknown as object,
          email,
          source,
          shareId,
          expiresAt: new Date(Date.now() + 24 * 30 * 24 * 60 * 60 * 1000),
        },
      });

      await recordEvent('quiz_completed', {
        source,
        archetype: result.archetype,
        meta: { questionCount: Object.keys(validation.answers).length },
      });
      if (result.safety) {
        await recordEvent('safety_resource_shown', { source, archetype: result.archetype });
      }

      return reply.status(201).send({
        success: true,
        data: {
          token,
          archetype: result.archetype,
          result: publicResult(result),
        },
      });
    }
  );

  app.get<{ Params: { token: string } }>(
    '/public/quiz/results/:token',
    { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const token = request.params.token;
      if (typeof token !== 'string' || token.length < 16) {
        return fail(reply, 404, 'NOT_FOUND', 'This result link is no longer available.');
      }

      const submission = await prisma.quizSubmission.findUnique({ where: { token } });
      if (!submission) {
        return fail(reply, 404, 'NOT_FOUND', 'This result link is no longer available.');
      }

      return {
        success: true,
        data: {
          token: submission.token,
          archetype: submission.archetype,
          result: submission.resultJson,
        },
      };
    }
  );

  app.post<{ Body: WaitlistBody }>(
    '/public/waitlist',
    { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const body = request.body ?? {};
      const email = normalizeEmail(body.email);
      if (!email) {
        return fail(reply, 400, 'INVALID_EMAIL', 'Please enter a valid email address.');
      }
      if (body.consent !== true) {
        return fail(
          reply,
          400,
          'CONSENT_REQUIRED',
          'Please agree to receive updates before joining the waitlist.'
        );
      }

      const existing = await prisma.waitlistEntry.findUnique({ where: { email } });
      if (existing) {
        return reply.status(409).send({
          success: false,
          error: { code: 'ALREADY_ON_LIST', message: "You're already on the list." },
        });
      }

      const source = normalizeSource(body.source);
      const archetype =
        typeof body.archetype === 'string' ? body.archetype.trim().slice(0, 80) : undefined;

      await prisma.waitlistEntry.create({
        data: { email, consent: true, source, archetype },
      });
      await recordEvent('email_captured', { source, archetype });

      return reply.status(201).send({
        success: true,
        data: { message: "You're on the list. We'll be in touch." },
      });
    }
  );

  app.post<{ Body: ScreeningSubmissionBody }>(
    '/public/screening/submissions',
    { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const body = request.body ?? {};
      const consented = body.consented === true;
      if (!consented) {
        return fail(
          reply,
          400,
          'CONSENT_REQUIRED',
          'Consent is required before the screener can be submitted.'
        );
      }

      const consentVersion =
        typeof body.consentVersion === 'string'
          ? body.consentVersion.trim().slice(0, 80)
          : undefined;
      const answers = (body.answers ?? {}) as Record<string, unknown>;
      const source = normalizeSource(body.source);

      const evaluated = evaluateScreener(answers);

      // Q8-Q11 out-of-range values are rejected server-side as INVALID_ANSWERS.
      if (evaluated.invalidAnswers) {
        return fail(
          reply,
          400,
          'INVALID_ANSWERS',
          'One or more answers were out of range (0-3). Please review and try again.'
        );
      }

      // Q0.1 consent-to-contact is evaluated inside evaluateScreener; the boolean
      // consent gate is kept as the existing consent gate.
      if (!evaluated.eligible && evaluated.disqualifyReason?.includes('consent-to-contact')) {
        return fail(reply, 400, 'CONSENT_REQUIRED', evaluated.disqualifyReason);
      }

      // FW-WL-### race hardening: generate inside a retry loop on unique conflict.
      let fwId = '';
      let created = false;
      for (let attempt = 0; attempt < 5; attempt++) {
        const existingCount = await prisma.waitlistScreenerSubmission.count();
        fwId = nextFwId(existingCount);
        try {
          await prisma.waitlistScreenerSubmission.create({
            data: {
              fwId,
              consented: true,
              consentVersion,
              consentedAt: new Date(),
              answers: answers as unknown as Prisma.InputJsonValue,
              eligible: evaluated.eligible,
              disqualified: evaluated.disqualified,
              disqualifyReason: evaluated.disqualifyReason,
              holdQueue: evaluated.holdQueue,
              manualReview: evaluated.manualReview,
              safetyFlag: evaluated.safetyFlag,
              safetyPanelShown: evaluated.safetyPanelShown,
              supportResourcesShown: evaluated.safetyPanelShown,
              humanReviewFlag: evaluated.humanReviewFlag,
              reviewDueAt: evaluated.reviewDueAt,
              sameDayCall: evaluated.sameDayCall,
              piNotified: evaluated.piNotified,
              phq2: evaluated.phq2 ?? null,
              gad2: evaluated.gad2 ?? null,
              q11b: evaluated.q11b ?? null,
              q2bMismatch: evaluated.q2bMismatch ?? false,
              q22b: evaluated.q22b,
              source,
            },
          });
          created = true;
          break;
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : String(err);
          if (!message.includes('Unique') && !message.includes('P2002')) throw err;
        }
      }
      if (!created) {
        return fail(reply, 500, 'FW_ID_CONFLICT', 'Unable to assign participant ID. Please retry.');
      }

      // Safety-event log for Q11b > 0 (self-harm disclosure) per v1.5 §4.3/4.4.
      if (evaluated.q11b !== undefined && evaluated.q11b !== null && evaluated.q11b > 0) {
        await prisma.safetyEventLog.create({
          data: {
            fwId,
            phq2: evaluated.phq2 ?? null,
            gad2: evaluated.gad2 ?? null,
            q11b: evaluated.q11b,
            q11a: typeof answers.q11a === 'string' ? answers.q11a : null,
            freeText: typeof answers.q15 === 'string' ? answers.q15.slice(0, FREE_TEXT_MAX) : null,
            safetyFlag: true,
            sameDayCall: evaluated.sameDayCall,
            piNotified: evaluated.piNotified,
            slasMet: {
              criticalFlag: new Date().toISOString(),
              piNotification: evaluated.piNotified ? new Date().toISOString() : null,
            } as unknown as Prisma.InputJsonValue,
          },
        });
      }

      // Q22b=no → research_contact_suppressed=true on matching WaitlistEntry
      // (screener.md v1.6 §9.6; recruitment materials §2.7/§5). CTO-owned gap filled.
      if (evaluated.q22b === false) {
        const q22 = answers.q22 as { email?: string } | undefined;
        const email = q22?.email;
        if (typeof email === 'string' && email.length > 0) {
          try {
            await prisma.waitlistEntry.updateMany({
              where: { email },
              data: { researchContactSuppressed: true },
            });
          } catch {
            // Suppression best-effort; never breaks the screener flow
          }
        }
      }

      await recordEvent('study_screener_completed', {
        source,
        meta: {
          fwId,
          eligible: evaluated.eligible,
          disqualified: evaluated.disqualified,
          safetyFlag: evaluated.safetyFlag,
          holdQueue: evaluated.holdQueue,
          manualReview: evaluated.manualReview,
        },
      });

      if (evaluated.safetyFlag) {
        await recordEvent('study_screener_support_shown', { source, meta: { fwId } });
      }

      interface ScreeningResponseData {
        fwId: string;
        consented: boolean;
        eligible: boolean;
        disqualified: boolean;
        holdQueue: boolean;
        manualReview: boolean;
        safetyFlag: boolean;
        phq2?: number;
        gad2?: number;
        q11b?: number;
        q2bMismatch?: boolean;
        q22b?: boolean;
        disqualifyReason?: string;
        safetyPanel?: {
          shown: boolean;
          message: string;
          resources: typeof SCREENING_SUPPORT_RESOURCES;
        };
        escalation?: {
          sameDayCall: boolean;
          piNotified: boolean;
          humanReviewDueAt?: Date;
        };
      }

      const data: ScreeningResponseData = {
        fwId,
        consented: true,
        eligible: evaluated.eligible,
        disqualified: evaluated.disqualified,
        holdQueue: evaluated.holdQueue,
        manualReview: evaluated.manualReview,
        safetyFlag: evaluated.safetyFlag,
        phq2: evaluated.phq2,
        gad2: evaluated.gad2,
        q11b: evaluated.q11b,
        q2bMismatch: evaluated.q2bMismatch,
        q22b: evaluated.q22b,
      };

      if (evaluated.disqualifyReason) {
        data.disqualifyReason = evaluated.disqualifyReason;
      }

      if (evaluated.safetyPanelShown) {
        data.safetyPanel = {
          shown: true,
          message: 'Thank you for telling us. That took courage, and we take it seriously.',
          resources: SCREENING_SUPPORT_RESOURCES,
        };
      }

      if (evaluated.sameDayCall) {
        data.escalation = {
          sameDayCall: true,
          piNotified: true,
          humanReviewDueAt: evaluated.reviewDueAt,
        };
      }

      return reply.status(201).send({ success: true, data });
    }
  );

  app.post<{ Body: ShareBody }>(
    '/public/share',
    { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const token = request.body?.token;
      if (typeof token !== 'string' || token.length < 16) {
        return fail(reply, 400, 'INVALID_TOKEN', 'Invalid result token.');
      }

      const submission = await prisma.quizSubmission.findUnique({ where: { token } });
      if (!submission) {
        return fail(reply, 404, 'NOT_FOUND', 'This result link is no longer available.');
      }

      const existing = await prisma.quizShareCard.findUnique({ where: { token } });
      if (existing) {
        return { success: true, data: { shareId: existing.shareId } };
      }

      const shareId = randomBytes(12).toString('base64url');
      await prisma.quizShareCard.create({ data: { token, shareId } });
      await recordEvent('result_shared', { archetype: submission.archetype });

      return reply.status(201).send({ success: true, data: { shareId } });
    }
  );

  app.post<{ Body: ShareLinkBody }>(
    '/public/share-link',
    { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const { source, archetype } = request.body ?? {};
      const code = randomBytes(12)
        .toString('base64url')
        .replace(/[^a-zA-Z0-9]/g, '')
        .slice(0, 12);
      await recordEvent('share_link_opened', { source, archetype });
      const link = `${config.BASE_URL}/r/${code}`;
      return reply.status(201).send({ success: true, data: { link } });
    }
  );

  app.post<{ Body: EventBody }>(
    '/public/events',
    { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const body = request.body ?? {};
      const name = typeof body.name === 'string' ? body.name : '';
      if (!ALLOWED_EVENTS.has(name)) {
        return fail(reply, 400, 'INVALID_EVENT', 'Unknown event.');
      }

      const meta =
        body.meta && typeof body.meta === 'object' && !Array.isArray(body.meta)
          ? {
              // Only structural, non-sensitive fields are accepted.
              index: typeof body.meta.index === 'number' ? body.meta.index : undefined,
              shareUnit: typeof body.meta.shareUnit === 'string' ? body.meta.shareUnit : undefined,
            }
          : undefined;

      await recordEvent(name, {
        source: normalizeSource(body.source),
        archetype: normalizeSource(body.archetype),
        meta,
      });

      return reply.status(202).send({ success: true, data: { accepted: true } });
    }
  );

  app.get('/public/quiz/questions', async () => {
    return {
      success: true,
      data: {
        questions: PUBLIC_QUIZ_QUESTIONS.map((question) => ({
          id: question.id,
          section: question.section,
          prompt: question.prompt,
          helper: question.helper,
          options: question.options,
          skippable: question.skippable,
          safety: question.safety ?? false,
        })),
      },
    };
  });
}
