import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import * as M from '../../models/index.js';
import { env } from '../../config/env.js';
import { atomic } from '../../config/db.js';
import { authenticate, authorize } from '../../middleware/security.js';
import { audit, difference } from '../../services/audit.js';
import { billFromToken, business } from './bill.js';
import { finishPayment, startPayment, viewBill } from './online.js';
import { invoicePdf } from './pdf.js';
const privately = (res) => res.set('Cache-Control', 'no-store');
export const sendPdf = (res, pdf) =>
  privately(res)
    .type(pdf.contentType)
    .attachment(pdf.filename)
    .send(pdf.content);
/** What a farmer can do with the private link to one bill. */
export const publicBills = Router();
publicBills.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: env.NODE_ENV === 'test' ? 1000 : 120,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      success: false,
      error: { message: 'Too many requests. Please try again later.' },
    },
  }),
);
const token = z.string().max(100);
const only = z.object({ token }).strict();
publicBills.post('/view', async (req, res) =>
  privately(res).json({
    success: true,
    data: await viewBill(billFromToken(only.parse(req.body).token)),
  }),
);
publicBills.post('/pdf', async (req, res) =>
  sendPdf(res, await invoicePdf(billFromToken(only.parse(req.body).token))),
);
publicBills.post('/pay', async (req, res) =>
  privately(res)
    .status(201)
    .json({
      success: true,
      data: await startPayment(billFromToken(only.parse(req.body).token)),
    }),
);
export const paymentReport = z
  .object({
    token,
    order: z.string().regex(/^order_\w{1,60}$/),
    payment: z.string().regex(/^pay_\w{1,60}$/),
    signature: z.string().max(200),
  })
  .strict();
publicBills.post('/paid', async (req, res) => {
  const { token, ...rest } = paymentReport.parse(req.body);
  privately(res).json({
    success: true,
    data: await finishPayment(billFromToken(token), rest, req),
  });
});
/** The company details printed on every bill. */
export const businessRouter = Router();
businessRouter.use(authenticate);
const text = (max) => z.string().trim().max(max).default('');
export const businessSchema = z
  .object({
    name: z.string().trim().min(1, 'Enter the business name.').max(100),
    address: text(300),
    phone: text(40),
    email: z.email().or(z.literal('')).default(''),
    taxId: text(20),
    bankDetails: text(400),
    invoiceNote: text(300),
  })
  .strict();
businessRouter.get('/', authorize('billing:write'), async (_req, res) =>
  privately(res).json({ success: true, data: await business() }),
);
businessRouter.put('/', authorize('accounts:write'), async (req, res) => {
  const input = businessSchema.parse(req.body);
  const saved = await atomic(async (session) => {
    const old = await M.Business.findOne({ key: 'business' }).session(session);
    const row = await M.Business.findOneAndUpdate(
      { key: 'business' },
      { $set: input },
      {
        upsert: true,
        returnDocument: 'after',
        runValidators: true,
        setDefaultsOnInsert: true,
        session,
      },
    );
    await audit(
      req,
      'update company details',
      'business',
      row,
      session,
      difference(old, input),
    );
    return row;
  });
  res.json({ success: true, data: saved });
});
