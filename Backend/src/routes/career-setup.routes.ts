import { Router, type RequestHandler } from 'express';
import { authenticate, verified, admin, authorize } from '../middleware/authenticate.js';
import { pagination } from '../validators/career.schema.js';
import { uuid } from '../validators/auth.schema.js';
import { setupSaveSchema, setupPublishSchema } from '../validators/career-setup.schema.js';
import * as setups from '../services/career-setup.service.js';
export const careerSetupRouter = Router();
// Do not attach auth middleware globally: this router precedes other admin routes.
const access: RequestHandler = (req, res, next) =>
  authorize(
    req.principal!.permissions.includes('careers.manage') ? 'careers.manage' : 'assessments.manage',
  )(req, res, next);
const gates = [authenticate, verified, admin, access];
careerSetupRouter.get('/career-setups', ...gates, async (req, res) => {
  const p = pagination.parse(req.query);
  res.json({
    data: await setups.listSetups((p.page - 1) * p.limit, p.limit),
    meta: { page: p.page, limit: p.limit },
  });
});
careerSetupRouter.get('/career-setups/:id', ...gates, async (req, res) => {
  res.json({ data: await setups.getSetup(uuid.parse(req.params.id), req.principal!) });
});
careerSetupRouter.put('/career-setups/:id', ...gates, async (req, res) => {
  res.json({
    data: await setups.saveSetup(
      uuid.parse(req.params.id),
      req.principal!,
      setupSaveSchema.parse(req.body),
    ),
  });
});
careerSetupRouter.get('/career-setups/:id/review', ...gates, async (req, res) => {
  res.json({ data: await setups.reviewSetup(uuid.parse(req.params.id), req.principal!) });
});
careerSetupRouter.post(
  '/career-setups/:id/publish',
  ...gates,
  authorize('careers.manage'),
  authorize('assessments.manage'),
  async (req, res) => {
    const input = setupPublishSchema.parse(req.body);
    res.json({
      data: await setups.publishSetup(uuid.parse(req.params.id), req.principal!.id, input.version),
    });
  },
);
