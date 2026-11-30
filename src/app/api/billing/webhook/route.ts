import { NextRequest, NextResponse } from "next/server";
import { db } from "@/app/lib/dbServer";
import { recordStripeEvent } from "@/app/lib/stripeHistory";
import {
  extractCheckoutSessionSyncData,
  extractSubscriptionLifecycleData,
  verifyStripeWebhookSignature,
} from "@/app/api/billing/shared";

async function markConciergeProFromWebhook(session: Record<string, unknown>) {
  const { userId, plan, sessionId, paymentStatus } = extractCheckoutSessionSyncData(session);

  if (!userId || !sessionId || plan !== "concierge_pro_monthly" || paymentStatus !== "paid") {
    return;
  }

  const { data: profile } = await db.from("profiles").select("id, role").eq("id", userId).maybeSingle();
  if (!profile) return;

  const nextRole =
    profile.role === "concierge" || profile.role === "concierge_pro" ? "concierge_pro" : profile.role;

  await db
    .from("profiles")
    .update({
      role: nextRole,
      additional_info: `stripe_subscription:webhook:${sessionId}`,
      updated_at: new Date().toISOString(),
    })
    .eq("id", userId);

  await recordStripeEvent({
    profileId: userId,
    stripeObjectId: sessionId,
    stripeEventType: "checkout.session.completed",
    source: "webhook",
    payload: session,
  });
}

async function updateConciergeSubscriptionFromObject(
  subscription: Record<string, unknown>,
  eventType: string,
) {
  const { userId, plan, subscriptionId, status } =
    extractSubscriptionLifecycleData(subscription);

  if (!userId || !subscriptionId || plan !== "concierge_pro_monthly") {
    return;
  }

  const { data: profile } = await db.from("profiles").select("id, role").eq("id", userId).maybeSingle();
  if (!profile) return;

  const shouldStayPro =
    status === "active" || status === "trialing" || status === "past_due";
  const nextRole =
    shouldStayPro && (profile.role === "concierge" || profile.role === "concierge_pro")
      ? "concierge_pro"
      : !shouldStayPro && profile.role === "concierge_pro"
      ? "concierge"
      : profile.role;

  await db
    .from("profiles")
    .update({
      role: nextRole,
      additional_info: `stripe_subscription:webhook:${subscriptionId}:${status ?? "unknown"}`,
      updated_at: new Date().toISOString(),
    })
    .eq("id", userId);

  await recordStripeEvent({
    profileId: userId,
    stripeObjectId: subscriptionId,
    stripeEventType: eventType,
    source: "webhook",
    payload: subscription,
  });
}

async function recordInvoiceFailureFromWebhook(invoiceObject: Record<string, unknown>) {
  const metadata = (invoiceObject.metadata ?? {}) as Record<string, unknown>;
  const userId = typeof metadata.user_id === "string" ? metadata.user_id : null;
  const invoiceId = typeof invoiceObject.id === "string" ? invoiceObject.id : null;

  if (!invoiceId) {
    return;
  }

  await recordStripeEvent({
    profileId: userId,
    stripeObjectId: invoiceId,
    stripeEventType: "invoice.payment_failed",
    source: "webhook",
    payload: invoiceObject,
  });
}

export async function POST(req: NextRequest) {
  try {
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!secret) {
      return NextResponse.json({ error: "STRIPE_WEBHOOK_SECRET manquante." }, { status: 503 });
    }

    const signature = req.headers.get("stripe-signature");
    if (!signature) {
      return NextResponse.json({ error: "Signature Stripe manquante." }, { status: 400 });
    }

    const payload = await req.text();
    if (!verifyStripeWebhookSignature(payload, signature, secret)) {
      return NextResponse.json({ error: "Signature Stripe invalide." }, { status: 400 });
    }

    const event = JSON.parse(payload) as { type?: string; data?: { object?: Record<string, unknown> } };
    const eventType = typeof event?.type === "string" ? event.type : "";
    const session = event?.data?.object ?? {};

    if (eventType.startsWith("checkout.session.") && session.mode === "payment") {
      // Historical service payments require an approved reconciliation process.
      // A non-2xx response leaves the event visible as undelivered in Stripe.
      console.warn("[billing/webhook] Événement de prestation en attente de rapprochement.");
      return NextResponse.json({ error: "Rapprochement de prestation en attente." }, { status: 503 });
    }

    if (eventType === "checkout.session.completed") {
      const mode = typeof session.mode === "string" ? session.mode : null;
      if (mode === "subscription") {
        await markConciergeProFromWebhook(session);
      }
    } else if (
      eventType === "customer.subscription.updated" ||
      eventType === "customer.subscription.deleted"
    ) {
      await updateConciergeSubscriptionFromObject(session, eventType);
    } else if (eventType === "invoice.payment_failed") {
      await recordInvoiceFailureFromWebhook(session);
    }

    return NextResponse.json({ received: true });
  } catch (err) {
    console.error("[POST /api/billing/webhook] ERROR:", err);
    return NextResponse.json({ error: "Erreur webhook Stripe." }, { status: 500 });
  }
}
