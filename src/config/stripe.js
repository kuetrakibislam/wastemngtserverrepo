import Stripe from "stripe";
import env from "./env.js";

export const isStripeConfigured = Boolean(env.stripe.secretKey);

export const stripe = isStripeConfigured
  ? new Stripe(env.stripe.secretKey, {
      maxNetworkRetries: 2,
      timeout: 20000,
    })
  : null;

export const stripeCurrency = env.stripe.currency;
export const stripeWebhookSecret = env.stripe.webhookSecret;

export default stripe;
