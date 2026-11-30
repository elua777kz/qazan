import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { parseId } from '../utils.js';
import { paymentsQuery, paymentUpdateSchema } from '../validation.js';
import * as svc from '../services/circles.js';

export const paymentsRouter = Router();
paymentsRouter.use(requireAuth);

// GET /api/payments?status=pending&role=payer&circle_id=1 — JOIN взносов, раундов, кругов и пользователей
paymentsRouter.get('/', async (req, res) => {
  res.json(await svc.listPayments(req.userId, paymentsQuery.parse(req.query)));
});

paymentsRouter.get('/:id', async (req, res) => {
  res.json(await svc.getPayment(req.userId, parseId(req.params.id, 'id взноса')));
});

// PATCH /api/payments/:id { status: "paid" | "confirmed" }
paymentsRouter.patch('/:id', async (req, res) => {
  const { status } = paymentUpdateSchema.parse(req.body ?? {});
  res.json(await svc.updatePaymentStatus(req.userId, parseId(req.params.id, 'id взноса'), status));
});
