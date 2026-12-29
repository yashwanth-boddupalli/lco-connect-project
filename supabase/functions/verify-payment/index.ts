import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const CASHFREE_API_BASE = 'https://sandbox.cashfree.com/pg'; // TEST MODE — sandbox endpoint; switch together with production keys

Deno.serve(async (request) => {
  // Fail closed. Only a local Supabase stack with explicit sandbox opt-in may write.
  const endpoint = Deno.env.get('SUPABASE_URL') || '';
  if (request.method !== 'OPTIONS' && (
    Deno.env.get('LCO_SANDBOX_ENABLED') !== 'true' ||
    !/^http:\/\/(?:kong|127\.0\.0\.1|localhost):(?:8000|54321)$/.test(endpoint)
  )) return new Response('Payment processing disabled in preview', {status: 503});

  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

  try {
    // ── 1. Require Authentication ──
    const authorization = request.headers.get('Authorization');
    if (!authorization) return reply({ error: 'Authentication is required.' }, 401);

    const url = Deno.env.get('SUPABASE_URL');
    const anonKey = getSupabaseKey('SUPABASE_ANON_KEY', 'SUPABASE_PUBLISHABLE_KEYS');
    const serviceRoleKey = getSupabaseKey('SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEYS');

    // Cashfree Sandbox Credentials
    const cashfreeAppId = Deno.env.get('CASHFREE_APP_ID');
    const cashfreeSecretKey = Deno.env.get('CASHFREE_SECRET_KEY');
    const cashfreeApiVersion = Deno.env.get('CASHFREE_API_VERSION') || '2023-08-01';

    if (!url || !anonKey || !serviceRoleKey) {
      console.error('verify-payment: missing platform config.');
      return reply({ error: 'Server configuration error.' }, 500);
    }

    if (!cashfreeAppId || !cashfreeSecretKey) {
      console.error('verify-payment: missing Cashfree credentials.');
      return reply({ error: 'Payment verification is not configured.' }, 500);
    }

    // ── 2. Verify Caller Identity (Customer) ──
    const callerClient = createClient(url, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false },
    });

    const { data: { user: callerUser }, error: userError } = await callerClient.auth.getUser();
    if (userError || !callerUser) return reply({ error: 'Invalid or expired session.' }, 401);

    const { data: callerProfile } = await callerClient
      .from('profiles')
      .select('role, status')
      .eq('id', callerUser.id)
      .single();

    if (!callerProfile || callerProfile.role !== 'CUSTOMER' || callerProfile.status !== 'ACTIVE') {
      return reply({ error: 'Only active customers can verify payments.' }, 403);
    }

    // ── 3. Get Customer Record ──
    const admin = createClient(url, serviceRoleKey, { auth: { persistSession: false } });

    const { data: customer, error: custError } = await admin
      .from('customers')
      .select('id, lco_id, full_name, customer_id')
      .eq('user_id', callerUser.id)
      .single();

    if (custError || !customer) {
      return reply({ error: 'Customer record not found.' }, 404);
    }

    // ── 4. Parse Request ──
    const payload = await request.json();
    const orderId = String(payload.order_id || '').trim();
    const billId = String(payload.bill_id || '').trim();

    if (!orderId || !billId) {
      return reply({ error: 'Missing payment verification parameters (order_id, bill_id).' }, 400);
    }

    // ── 5. Fetch and Verify Bill from DB ──
    const { data: bill, error: billError } = await admin
      .from('customer_bills')
      .select('id, bill_number, lco_id, customer_id, amount, paid_amount, status, due_date')
      .eq('id', billId)
      .single();

    if (billError || !bill) {
      return reply({ error: 'Bill not found.' }, 404);
    }

    // Security & Tenant Isolation Checks
    if (bill.customer_id !== customer.id) {
      console.error(`verify-payment: customer ${customer.id} tried to verify bill ${billId} belonging to ${bill.customer_id}`);
      return reply({ error: 'Access denied. This bill does not belong to you.' }, 403);
    }

    if (bill.lco_id !== customer.lco_id) {
      console.error(`verify-payment: tenant mismatch for customer ${customer.id} on bill ${billId}`);
      return reply({ error: 'Access denied. Tenant mismatch.' }, 403);
    }

    if (bill.status === 'PAID') {
      // Include the existing payment's number so the client never prints
      // a blank receipt for an already-paid bill.
      let existingPaymentNumber: string | null = null;
      const { data: paidRow } = await admin
        .from('customer_payments')
        .select('payment_number')
        .eq('bill_id', bill.id)
        .eq('gateway_order_id', orderId)
        .maybeSingle();
      if (paidRow?.payment_number) {
        existingPaymentNumber = paidRow.payment_number;
      } else {
        const { data: anyPaidRow } = await admin
          .from('customer_payments')
          .select('payment_number')
          .eq('bill_id', bill.id)
          .limit(1)
          .maybeSingle();
        existingPaymentNumber = anyPaidRow?.payment_number || null;
      }
      return reply({ ok: true, message: 'Bill is already paid.', already_paid: true, payment_number: existingPaymentNumber });
    }

    if (bill.status === 'CANCELLED') {
      return reply({ error: 'Bill has been cancelled.' }, 409);
    }

    // ── 6. Query Cashfree Server-to-Server to Verify Order Status ──
    const cfHeaders = {
      'x-client-id': cashfreeAppId,
      'x-client-secret': cashfreeSecretKey,
      'x-api-version': cashfreeApiVersion,
    };

    const orderRes = await fetch(`${CASHFREE_API_BASE}/orders/${encodeURIComponent(orderId)}`, {
      headers: cfHeaders,
    });

    if (!orderRes.ok) {
      const errText = await orderRes.text();
      console.error(`verify-payment: failed to fetch order ${orderId} from Cashfree: ${orderRes.status} ${errText}`);
      return reply({ error: 'Could not verify payment with Cashfree gateway.' }, 502);
    }

    const cfOrder = await orderRes.json();

    // NEVER trust browser — verify Cashfree server status is 'PAID'
    if (cfOrder.order_status !== 'PAID') {
      console.log(`verify-payment: order ${orderId} status is ${cfOrder.order_status}`);
      return reply({
        error: `Payment incomplete or pending. Gateway status: ${cfOrder.order_status}`,
        order_status: cfOrder.order_status,
      }, 400);
    }

    // Bind the gateway order to this bill: the tags stamped by
    // create-payment-order must match the bill being credited, otherwise
    // any PAID order could be credited to any bill the caller owns.
    const orderTags = cfOrder.order_tags || {};
    if (orderTags.bill_id !== billId || orderTags.customer_id !== bill.customer_id) {
      console.error(`verify-payment: order ${orderId} tags (bill_id=${orderTags.bill_id}, customer_id=${orderTags.customer_id}) do not match bill ${billId} / customer ${bill.customer_id}`);
      return reply({ error: 'Payment order does not match this bill.' }, 403);
    }

    const paidAmountRupees = Number(cfOrder.order_amount);
    if (!Number.isFinite(paidAmountRupees) || paidAmountRupees <= 0 ||
        cfOrder.order_currency !== 'INR' || cfOrder.order_id !== orderId || orderTags.lco_id !== bill.lco_id) {
      return reply({error:'Order and bill do not match.'},400);
    }
    const paymentsRes = await fetch(`${CASHFREE_API_BASE}/orders/${encodeURIComponent(orderId)}/payments`, {headers:cfHeaders});
    if (!paymentsRes.ok) return reply({error:'Awaiting payment confirmation.'},502);
    const payments = await paymentsRes.json();
    const successful = Array.isArray(payments) && payments.find((payment:any) =>
      payment.payment_status === 'SUCCESS' && payment.payment_currency === 'INR' &&
      Number(payment.payment_amount) === paidAmountRupees && payment.cf_payment_id);
    if (!successful) return reply({error:'No confirmed payment for this amount.'},409);
    const cfPaymentId = String(successful.cf_payment_id);

    const {data: settlement, error: settlementError} = await admin.rpc('settle_cashfree_bill', {
      p_bill: bill.id, p_customer: bill.customer_id, p_lco: bill.lco_id,
      p_order: orderId, p_receipt: cfPaymentId, p_amount: paidAmountRupees, p_actor: callerUser.id
    });
    if (settlementError || !settlement?.ok) {
      return reply({error:'Payment needs reconciliation. Check your receipt before retrying.'}, 409);
    }
    return reply(settlement);

  } catch (error) {
    console.error('verify-payment error:', error instanceof Error ? error.message : error);
    return reply({ error: 'Payment verification failed.' }, 500);
  }
});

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
