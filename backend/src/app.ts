import express from 'express';
import authRouter from './modules/auth/auth.routes.js';
import kycRouter from './modules/kyc/kyc.routes.js';
import diditWebhookRouter from './modules/kyc/kyc.webhook.js';
import paystackWebhookRouter, { hepaidWebhookRouter, monnifyWebhookRouter } from './modules/payments/payment.webhook.js';
import paymentRouter from './modules/payments/payment.routes.js';
import { corsMiddleware } from './middleware/cors.js';

const app = express();

app.use(corsMiddleware);

// Didit webhooks need the exact raw request body for signature verification.
// Mount this router before express.json() so the public webhook route is not
// re-serialized by the global JSON parser.
app.use('/api/webhooks/didit', diditWebhookRouter);
app.use('/api/webhooks/paystack', paystackWebhookRouter);
app.use('/api/webhooks/hepaid', hepaidWebhookRouter);
app.use('/api/webhooks/monnify', monnifyWebhookRouter);

app.use(express.json());

app.get('/health', (req, res) => {
    res.status(200).json({ 
        status: 'success',
        message: 'paysplit is running!!!', 
    });
});

app.use('/api/auth', authRouter);
app.use('/api/kyc', kycRouter);
app.use('/api/payments', paymentRouter);

export default app;
