const express = require('express');
const router = express.Router();
const { handleEvent, verifySignature } = require('../services/razorpayWebhook.service');


router.post('/razorpay', async (req, res) => {
    if (!process.env.RAZORPAY_WEBHOOK_SECRET) {
        // Config error on our side: answer 500 so Razorpay retries once the secret is set.
        console.error('RAZORPAY_WEBHOOK_SECRET is not set');
        return res.status(500).json({ message: 'Webhook not configured' });
    }

    // 1. Verify Webhook Signature for Security
    if (!verifySignature(req.body, req.headers['x-razorpay-signature'], process.env.RAZORPAY_WEBHOOK_SECRET)) {
        console.error('Invalid Webhook Signature');
        return res.status(400).json({ status: 'failure', message: 'Invalid signature' });
    }

    // 2. Parse the verified payload
    let event;
    try {
        event = JSON.parse(req.body.toString());
    } catch {
        return res.status(400).json({ status: 'failure', message: 'Invalid JSON' });
    }

    // 3. Handle the event
    try {
        const outcome = await handleEvent(event);
        console.log(`Razorpay webhook ${event.event}: ${outcome}`);
    } catch (error) {
        // Only unexpected failures (e.g. DB down) get a 5xx, so Razorpay retries them.
        console.error('Webhook processing error:', error);
        return res.status(500).json({ message: 'Webhook handler failed' });
    }

    // Always acknowledge receipt to Razorpay with a 200 OK
    return res.status(200).json({ status: 'ok' });
});

module.exports = router;
