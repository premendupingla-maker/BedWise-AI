import { Router } from 'express';

export function createApiV1Router({
  healthRouter,
  authRouter,
  patientRouter,
  bedRouter,
  dashboardRouter,
  escalationRouter,
  activityRouter,
  transferRouter,
  recommendationRouter,
}) {
  const router = Router();
  router.use('/health', healthRouter);
  router.use('/auth', authRouter);
  if (patientRouter) router.use('/patients', patientRouter);
  if (bedRouter) router.use('/beds', bedRouter);
  if (dashboardRouter) router.use('/dashboard', dashboardRouter);
  if (escalationRouter) router.use('/escalations', escalationRouter);
  if (activityRouter) router.use('/activity', activityRouter);
  if (transferRouter) router.use('/transfers', transferRouter);
  if (recommendationRouter) router.use('/recommendations', recommendationRouter);
  return router;
}
