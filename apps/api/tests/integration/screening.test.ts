import Fastify from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registerPlugins } from '../../src/plugins/index.js';
import { registerRoutes } from '../../src/routes/index.js';
import { prisma } from './setup.js';

async function createApp() {
  const app = Fastify({
    logger: false,
    ajv: { customOptions: { coerceTypes: 'array' } },
  });
  await registerPlugins(app);
  await registerRoutes(app);
  await app.ready();
  return app;
}

async function createAuthedAdmin(app: Awaited<ReturnType<typeof createApp>>) {
  const email = `admin-${Date.now()}@example.com`;
  const signup = await app.inject({
    method: 'POST',
    url: '/auth/signup',
    payload: { email, password: 'password123', role: 'ADMIN' },
  });
  expect(signup.statusCode).toBe(201);
  const token = signup.cookies.find((c) => c.name === 'accessToken')?.value ?? '';
  await prisma.user.update({ where: { email }, data: { emailVerified: true } });
  return { id: '', email, token };
}

const Q2_WEEKS = 2;
const Q2B_DATE = new Date(Date.now() - Q2_WEEKS * 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

const BASE_SUBMISSION = {
  consented: true,
  consentVersion: 'v1.5',
  answers: {
    q01: true,
    q1: 'yes',
    q2: Q2_WEEKS,
    q2b: Q2B_DATE,
    q5: 28,
    q6: 'iphone',
    q8: 0,
    q9: 0,
    q10: 0,
    q11: 0,
    q11b: 0,
  },
  source: 'web',
};

describe('Screening Submissions Integration', () => {
  let app: Awaited<ReturnType<typeof createApp>>;

  beforeAll(async () => {
    app = await createApp();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /public/screening/submissions', () => {
    it('creates a submission and returns fwId for eligible answers', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/public/screening/submissions',
        payload: BASE_SUBMISSION,
      });
      expect(response.statusCode).toBe(201);
      const body = response.json();
      expect(body.success).toBe(true);
      expect(body.data.fwId).toMatch(/^FW-WL-\d{3}$/);
      expect(body.data.consented).toBe(true);
      expect(body.data.eligible).toBe(true);
      expect(body.data.disqualified).toBe(false);
      expect(body.data.safetyFlag).toBe(false);
      expect(body.data.manualReview).toBe(false);
      expect(body.data.q2bMismatch).toBe(false);
    });

    it('rejects submission without consent', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/public/screening/submissions',
        payload: { ...BASE_SUBMISSION, consented: false },
      });
      expect(response.statusCode).toBe(400);
      const body = response.json();
      expect(body.success).toBe(false);
      expect(body.error.code).toBe('CONSENT_REQUIRED');
    });

    it('rejects submission without Q0.1 consent-to-contact', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/public/screening/submissions',
        payload: { ...BASE_SUBMISSION, answers: { ...BASE_SUBMISSION.answers, q01: false } },
      });
      expect(response.statusCode).toBe(400);
      const body = response.json();
      expect(body.success).toBe(false);
      expect(body.error.code).toBe('CONSENT_REQUIRED');
    });

    it('disqualifies non-first-baby (Q1=no)', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/public/screening/submissions',
        payload: { ...BASE_SUBMISSION, answers: { ...BASE_SUBMISSION.answers, q1: 'no' } },
      });
      expect(response.statusCode).toBe(201);
      const body = response.json();
      expect(body.data.eligible).toBe(false);
      expect(body.data.disqualified).toBe(true);
      expect(body.data.disqualifyReason).toContain('first-time');
    });

    it('flags prefer-not-to-say for manual review (Q1)', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/public/screening/submissions',
        payload: { ...BASE_SUBMISSION, answers: { ...BASE_SUBMISSION.answers, q1: 'prefer_not_to_say' } },
      });
      expect(response.statusCode).toBe(201);
      const body = response.json();
      expect(body.data.manualReview).toBe(true);
      expect(body.data.eligible).toBe(false);
    });

    it('disqualifies outside postpartum window (Q2 > 12)', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/public/screening/submissions',
        payload: { ...BASE_SUBMISSION, answers: { ...BASE_SUBMISSION.answers, q2: 20 } },
      });
      expect(response.statusCode).toBe(201);
      const body = response.json();
      expect(body.data.eligible).toBe(false);
      expect(body.data.disqualified).toBe(true);
      expect(body.data.disqualifyReason).toContain('12 week');
    });

    it('routes Q2 "not sure" to manual review, never auto-rejects', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/public/screening/submissions',
        payload: {
          ...BASE_SUBMISSION,
          answers: { ...BASE_SUBMISSION.answers, q2: 'not_sure' },
        },
      });
      expect(response.statusCode).toBe(201);
      const body = response.json();
      expect(body.data.manualReview).toBe(true);
      expect(body.data.disqualified).toBe(false);
      expect(body.data.eligible).toBe(false);
    });

    it('disqualifies age outside 18-45 (Q5)', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/public/screening/submissions',
        payload: { ...BASE_SUBMISSION, answers: { ...BASE_SUBMISSION.answers, q5: 16 } },
      });
      expect(response.statusCode).toBe(201);
      const body = response.json();
      expect(body.data.eligible).toBe(false);
      expect(body.data.disqualified).toBe(true);
      expect(body.data.disqualifyReason).toContain('18-45');
    });

    it('disqualifies no smartphone (Q6)', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/public/screening/submissions',
        payload: { ...BASE_SUBMISSION, answers: { ...BASE_SUBMISSION.answers, q6: 'none' } },
      });
      expect(response.statusCode).toBe(201);
      const body = response.json();
      expect(body.data.eligible).toBe(false);
      expect(body.data.disqualified).toBe(true);
      expect(body.data.disqualifyReason).toContain('smartphone');
    });

    it('flags Q2b DOB mismatch for manual review, never auto-rejects', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/public/screening/submissions',
        payload: { ...BASE_SUBMISSION, answers: { ...BASE_SUBMISSION.answers, q2: 2, q2b: '2025-01-01' } },
      });
      expect(response.statusCode).toBe(201);
      const body = response.json();
      expect(body.data.q2bMismatch).toBe(true);
      expect(body.data.manualReview).toBe(true);
    });

    it('scores PHQ-2 and GAD-2 server-side (elevated → safety flag)', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/public/screening/submissions',
        payload: { ...BASE_SUBMISSION, answers: { ...BASE_SUBMISSION.answers, q8: 2, q9: 2, q10: 2, q11: 2 } },
      });
      expect(response.statusCode).toBe(201);
      const body = response.json();
      expect(body.data.safetyFlag).toBe(true);
      expect(body.data.phq2).toBe(4);
      expect(body.data.gad2).toBe(4);
      expect(body.data.safetyPanel).toBeDefined();
      expect(body.data.safetyPanel.resources.crisisTextLine.phone).toBe('741741');
    });

    it('rejects Q8-Q11 out-of-range values as INVALID_ANSWERS', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/public/screening/submissions',
        payload: { ...BASE_SUBMISSION, answers: { ...BASE_SUBMISSION.answers, q8: -5 } },
      });
      expect(response.statusCode).toBe(400);
      const body = response.json();
      expect(body.success).toBe(false);
      expect(body.error.code).toBe('INVALID_ANSWERS');
    });

    it('rejects Q9 out-of-range (4 > 3) as INVALID_ANSWERS', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/public/screening/submissions',
        payload: { ...BASE_SUBMISSION, answers: { ...BASE_SUBMISSION.answers, q9: 4 } },
      });
      expect(response.statusCode).toBe(400);
      const body = response.json();
      expect(body.success).toBe(false);
      expect(body.error.code).toBe('INVALID_ANSWERS');
    });

    it('Q11b > 0 → critical, care-first close, same-day call, PI notified', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/public/screening/submissions',
        payload: { ...BASE_SUBMISSION, answers: { ...BASE_SUBMISSION.answers, q11b: 2 } },
      });
      expect(response.statusCode).toBe(201);
      const body = response.json();
      expect(body.data.safetyFlag).toBe(true);
      expect(body.data.q11b).toBe(2);
      expect(body.data.safetyPanel).toBeDefined();
      expect(body.data.escalation).toBeDefined();
      expect(body.data.escalation.sameDayCall).toBe(true);
      expect(body.data.escalation.piNotified).toBe(true);
      expect(body.data.eligible).toBe(false);
      expect(body.data.disqualified).toBe(true);
    });

    it('stores submission in database with fwId and derived fields', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/public/screening/submissions',
        payload: BASE_SUBMISSION,
      });
      const body = response.json();
      const fwId = body.data.fwId;

      const stored = await prisma.waitlistScreenerSubmission.findUnique({ where: { fwId } });
      expect(stored).not.toBeNull();
      expect(stored?.consented).toBe(true);
      expect(stored?.eligible).toBe(true);
      expect(stored?.safetyFlag).toBe(false);
      expect(stored?.phq2).toBe(0);
      expect(stored?.gad2).toBe(0);
      expect(stored?.q11b).toBe(0);
      expect(stored?.answers).toBeDefined();
    });

    it('creates safety-event log for Q11b > 0', async () => {
      await app.inject({
        method: 'POST',
        url: '/public/screening/submissions',
        payload: { ...BASE_SUBMISSION, answers: { ...BASE_SUBMISSION.answers, q11b: 3 } },
      });
      const submissions = await prisma.waitlistScreenerSubmission.findMany({
        where: { q11b: 3 },
        orderBy: { createdAt: 'desc' },
        take: 1,
      });
      expect(submissions.length).toBe(1);
      const fwId = submissions[0].fwId;

      const safetyEvent = await prisma.safetyEventLog.findUnique({ where: { fwId } });
      expect(safetyEvent).not.toBeNull();
      expect(safetyEvent?.q11b).toBe(3);
      expect(safetyEvent?.piNotified).toBe(true);
      expect(safetyEvent?.sameDayCall).toBe(true);
    });

    it('records analytics events without PHI', async () => {
      await app.inject({
        method: 'POST',
        url: '/public/screening/submissions',
        payload: BASE_SUBMISSION,
      });

      const events = await prisma.analyticsEvent.findMany({
        where: { name: 'study_screener_completed' },
      });
      expect(events.length).toBeGreaterThan(0);
      const meta = events[0].meta as Record<string, unknown>;
      expect(meta.fwId).toBeDefined();
      expect(meta.answers).toBeUndefined();
    });

    it('Q22b=no sets research_contact_suppressed=true on matching WaitlistEntry', async () => {
      // Create a waitlist entry with the same email as BASE_SUBMISSION q22
      const email = 'suppression-test@example.com';
      await prisma.waitlistEntry.create({
        data: { email, consent: true, source: 'waitlist' },
      });

      await app.inject({
        method: 'POST',
        url: '/public/screening/submissions',
        payload: {
          ...BASE_SUBMISSION,
          answers: {
            ...BASE_SUBMISSION.answers,
            q22: { firstName: 'Test', email },
            q22b: 'no',
          },
        },
      });

      const entry = await prisma.waitlistEntry.findUnique({ where: { email } });
      expect(entry).not.toBeNull();
      expect(entry?.researchContactSuppressed).toBe(true);
    });
  });

  describe('GET /admin/screening/submissions', () => {
    it('rejects unauthenticated access', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/admin/screening/submissions',
      });
      expect(response.statusCode).toBe(401);
    });

    it('forbids non-admin users', async () => {
      const email = `mom-${Date.now()}@example.com`;
      const signup = await app.inject({
        method: 'POST',
        url: '/auth/signup',
        payload: { email, password: 'password123', role: 'MOM' },
      });
      expect(signup.statusCode).toBe(201);
      const token = signup.cookies.find((c) => c.name === 'accessToken')?.value ?? '';
      await prisma.user.update({ where: { email }, data: { emailVerified: true } });
      const response = await app.inject({
        method: 'GET',
        url: '/admin/screening/submissions',
        headers: { cookie: `accessToken=${token}` },
      });
      expect(response.statusCode).toBe(403);
    });

    it('allows ADMIN to list submissions and excludes answers (PHI)', async () => {
      const admin = await createAuthedAdmin(app);
      await app.inject({
        method: 'POST',
        url: '/public/screening/submissions',
        payload: BASE_SUBMISSION,
      });

      const response = await app.inject({
        method: 'GET',
        url: '/admin/screening/submissions',
        headers: { cookie: `accessToken=${admin.token}` },
      });
      expect(response.statusCode).toBe(200);
      const body = response.json();
      expect(body.success).toBe(true);
      expect(body.data.submissions.length).toBeGreaterThan(0);
      const row = body.data.submissions[0];
      expect(row.fwId).toMatch(/^FW-WL-\d{3}$/);
      expect(row.answers).toBeUndefined();
      expect(row.safetyFlag).toBeDefined();
      expect(row.eligible).toBeDefined();
    });

    it('filters by safetyFlag', async () => {
      const admin = await createAuthedAdmin(app);
      await app.inject({
        method: 'POST',
        url: '/public/screening/submissions',
        payload: { ...BASE_SUBMISSION, answers: { ...BASE_SUBMISSION.answers, q11b: 2 } },
      });
      await app.inject({
        method: 'POST',
        url: '/public/screening/submissions',
        payload: BASE_SUBMISSION,
      });

      const response = await app.inject({
        method: 'GET',
        url: '/admin/screening/submissions?safetyFlag=true',
        headers: { cookie: `accessToken=${admin.token}` },
      });
      expect(response.statusCode).toBe(200);
      const body = response.json();
      expect(body.data.submissions.every((s: { safetyFlag: boolean }) => s.safetyFlag)).toBe(true);
    });

    it('audit logs the list view', async () => {
      const admin = await createAuthedAdmin(app);
      await app.inject({
        method: 'GET',
        url: '/admin/screening/submissions',
        headers: { cookie: `accessToken=${admin.token}` },
      });

      const logs = await prisma.auditLog.findMany({
        where: { action: 'SCREENING_SUBMISSIONS_LIST', resource: 'waitlist_screener_submission' },
      });
      expect(logs.length).toBeGreaterThan(0);
      expect((logs[0].metadata as Record<string, unknown>).rowCount).toBeDefined();
    });
  });
});
