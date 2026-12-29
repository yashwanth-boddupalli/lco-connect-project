import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

/**
 * Cashfree Webhook Handler — LCO CONNECT
 * 
 * Receives Cashfree webhook events, validates Base64-HMAC-SHA256 signature,
 * and processes PAYMENT_SUCCESS_WEBHOOK events idempotently.
 * 
 * Signature Verification:
 * Base64( HMAC-SHA256( timestamp + rawBody, CASHFREE_SECRET_KEY ) )
 * Header fields: x-webhook-signature, x-webhook-timestamp
 */

const CASHFREE_API_BASE = 'https://sandbox.cashfree.com/pg'; // TEST MODE — sandbox endpoint; switch together with production keys

Deno.serve(async (request) => {
  // Fail closed. Only a local Supabase stack with explicit sandbox opt-in may write.
  const endpoint = Deno.env.get('SUPABASE_URL') || '';
  if (request.method !== 'OPTIONS' && (
    Deno.env.get('LCO_SANDBOX_ENABLED') !== 'true' ||
    !/^http:\/\/(?:kong|127\.0\.0\.1|localhost):(?:8000|54321)$/.test(endpoint)
  )) return new Response('Payment processing disabled in preview', {status: 503});

  if (request.method === 'OPTIONS') {
    return new Response('ok', {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'content-type, x-webhook-signature, x-webhook-timestamp',
      },
    });
  }

  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

  try {
    const url = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = getSupabaseKey('SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEYS');
    const webhookSecret = Deno.env.get('CASHFREE_WEBHOOK_SECRET') || Deno.env.get('CASHFREE_SECRET_KEY');

    if (!url || !serviceRoleKey) {
      console.error('cashfree-webhook: missing platform config.');
      return reply({ error: 'Server configuration error.' }, 500);
    }

    if (!webhookSecret) {
      console.error('cashfree-webhook: missing Cashfree secret.');
      return reply({ error: 'Webhook is not configured.' }, 500);
    }

    // ── 1. Read Raw Body and Signature Headers ──
    const rawBody = await request.text();
    const receivedSignature = request.headers.get('x-webhook-signature') || '';
    const receivedTimestamp = request.headers.get('x-webhook-timestamp') || '';

    if (!receivedSignature || !receivedTimestamp) {
      console.error('cashfree-webhook: missing signature or timestamp header.');
      return reply({ error: 'Missing webhook signature headers.' }, 400);
    }

    // ── 2. Validate Webhook Signature ──
    const signatureData = receivedTimestamp + rawBody;
    const expectedSignature = await generateHmacSha256Base64(signatureData, webhookSecret);

    if (!timingSafeEqual(expectedSignature, receivedSignature)) {
      console.error('cashfree-webhook: signature mismatch.');
      return reply({ error: 'Invalid webhook signature.' }, 400);
    }

    // ── 3. Parse Event Body ──
    let event: any;
    try {
      event = JSON.parse(rawBody);
    } catch {
      return reply({ error: 'Invalid JSON body.' }, 400);
    }

    const eventType = event.type || event.event;
    console.log(`cashfree-webhook: received event: ${eventType}`);

    const eventData = event.data || {};
    const paymentObj = eventData.payment || {};
    const orderObj = eventData.order || {};

    const paymentStatus = paymentObj.payment_status || '';

    // Only process successful payment events — BOTH the event type and
    // the nested payment status must indicate success.
    if (eventType !== 'PAYMENT_SUCCESS_WEBHOOK' || paymentStatus !== 'SUCCESS') {
      return reply({ ok: true, message: `Event ${eventType} acknowledged but not processed.` });
    }

    const orderId = orderObj.order_id || '';
    const cfPaymentId = String(paymentObj.cf_payment_id || '');
    const paidAmountRupees = Number(paymentObj.payment_amount || orderObj.order_amount || 0);

    if (!orderId || !cfPaymentId || paidAmountRupees <= 0) {
      console.error('cashfree-webhook: incomplete payment payload data.');
      return reply({ error: 'Incomplete payment payload.' }, 400);
    }

    // ── 4. Supabase Admin Client ──
    const admin = createClient(url, serviceRoleKey, { auth: { persistSession: false } });

    let billId = orderObj.order_tags?.bill_id;

    // Fallback: If bill_id is not in order_tags, attempt to query Cashfree API for order details
    if (!billId) {
      const cashfreeAppId = Deno.env.get('CASHFREE_APP_ID');
      const cashfreeSecretKey = Deno.env.get('CASHFREE_SECRET_KEY');
      const cashfreeApiVersion = Deno.env.get('CASHFREE_API_VERSION') || '2023-08-01';

      if (cashfreeAppId && cashfreeSecretKey) {
        try {
          const cfRes = await fetch(`${CASHFREE_API_BASE}/orders/${encodeURIComponent(orderId)}`, {
            headers: {
              'x-client-id': cashfreeAppId,
              'x-client-secret': cashfreeSecretKey,
              'x-api-version': cashfreeApiVersion,
            },
          });
          if (cfRes.ok) {
            const cfOrderData = await cfRes.json();
            billId = cfOrderData.order_tags?.bill_id;
          }
        } catch (e) {
          console.error('cashfree-webhook: failed to fetch order details fallback:', e);
        }
      }
    }

    if (!billId) {
      console.error('cashfree-webhook: cannot identify associated bill_id.');
      return reply({ error: 'Cannot identify associated bill.' }, 400);
    }

    // ── 7. Fetch Bill from DB ──
    const { data: bill, error: billError } = await admin
      .from('customer_bills')
      .select('id, bill_number, lco_id, customer_id, amount, paid_amount, status, customers(full_name, customer_id)')
      .eq('id', billId)
      .single();

    if (billError || !bill) {
      console.error('cashfree-webhook: bill not found for id:', billId);
      return reply({ error: 'Associated bill not found.' }, 404);
    }

    if (paymentObj.payment_currency !== 'INR' || !Number.isFinite(paidAmountRupees) ||
        Number(paymentObj.payment_amount) !== Number(orderObj.order_amount) ||
        (orderObj.order_tags?.customer_id && orderObj.order_tags.customer_id !== bill.customer_id) ||
        (orderObj.order_tags?.lco_id && orderObj.order_tags.lco_id !== bill.lco_id)) {
      return reply({error:'Payment and bill do not match.'},400);
    }

    const {data: settlement, error: settlementError} = await admin.rpc('settle_cashfree_bill', {
      p_bill: bill.id, p_customer: bill.customer_id, p_lco: bill.lco_id,
      p_order: orderId, p_receipt: cfPaymentId, p_amount: paidAmountRupees, p_actor: null
    });
    if (settlementError || !settlement?.ok) {
      return reply({error:'Payment needs reconciliation. Check your receipt before retrying.'}, 409);
    }
    return reply(settlement);

  } catch (error) {
    console.error('cashfree-webhook error:', error instanceof Error ? error.message : error);
    return reply({ error: 'Webhook processing failed.' }, 500);
  }
});

/**
 * Generate Base64-encoded HMAC-SHA256 digest using Web Crypto API.
 */
async function generateHmacSha256Base64(data: string, key: string): Promise<string> {
  const encoder = new TextEncoder();
  const keyData = encoder.encode(key);
  const msgData = encoder.encode(data);

  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyData,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign('HMAC', cryptoKey, msgData);
  const bytes = new Uint8Array(signature);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function getSupabaseKey(legacyName: string, keyMapName: string) {
  const legacyValue = Deno.env.get(legacyName);
  if (legacyValue) return legacyValue;

  try {
    const keyMap = JSON.parse(Deno.env.get(keyMapName) || '{}');
    return typeof keyMap.default === 'string' ? keyMap.default : undefined;
  } catch {
    console.error(`Unable to read ${keyMapName}.`);
    return undefined;
  }
}
