import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { parseId } from '../utils.js';
import * as v from '../validation.js';
import * as svc from '../services/circles.js';

export const circlesRouter = Router();
circlesRouter.use(requireAuth);

const id = (req) => parseId(req.params.id, 'id круга');

// ----- круги (CRUD) -----
// GET /api/circles?status=active&q=отель&min_amount=10000&max_amount=100000
circlesRouter.get('/', async (req, res) => {
  res.json(await svc.listCircles(req.userId, v.circlesQuery.parse(req.query)));
});

circlesRouter.post('/', async (req, res) => {
  res.status(201).json(await svc.createCircle(req.userId, v.createCircleSchema.parse(req.body ?? {})));
});

circlesRouter.get('/preview/:code', async (req, res) => {
  res.json(await svc.previewByCode(req.params.code));
});

circlesRouter.post('/join', async (req, res) => {
  const { invite_code } = v.joinSchema.parse(req.body ?? {});
  res.status(201).json(await svc.joinCircle(req.userId, invite_code));
});

circlesRouter.get('/:id', async (req, res) => {
  res.json(await svc.getCircle(req.userId, id(req)));
});

circlesRouter.patch('/:id', async (req, res) => {
  res.json(await svc.updateCircle(req.userId, id(req), v.updateCircleSchema.parse(req.body ?? {})));
});

circlesRouter.delete('/:id', async (req, res) => {
  await svc.deleteCircle(req.userId, id(req));
  res.json({ message: 'Круг удалён' });
});

// ----- участники -----
circlesRouter.get('/:id/members', async (req, res) => {
  const c = await svc.getCircle(req.userId, id(req)); // проверяет, что вы участник
  res.json(c.members);
});

circlesRouter.delete('/:id/members/:userId', async (req, res) => {
  await svc.removeMember(req.userId, id(req), parseId(req.params.userId, 'id участника'));
  res.json({ message: 'Участник удалён из круга' });
});

circlesRouter.put('/:id/order', async (req, res) => {
  const { user_ids } = v.orderSchema.parse(req.body ?? {});
  res.json(await svc.setOrder(req.userId, id(req), user_ids));
});

circlesRouter.post('/:id/shuffle', async (req, res) => {
  res.json(await svc.shuffleOrder(req.userId, id(req)));
});

// ----- жизненный цикл -----
circlesRouter.post('/:id/start', async (req, res) => {
  res.json(await svc.startCircle(req.userId, id(req)));
});

circlesRouter.get('/:id/events', async (req, res) => {
  res.json(await svc.circleEvents(req.userId, id(req), req.query.limit));
});
