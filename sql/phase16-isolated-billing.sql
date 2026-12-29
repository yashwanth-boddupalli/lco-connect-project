-- Review and apply in an isolated database first. No existing rows are modified.
begin;
-- Manual receipts go through the locked phase 15 RPC. Keep trial installs atomic.
do $$
begin
 if not exists(select from pg_proc where oid=to_regprocedure('public.record_customer_payment(uuid,numeric,text,timestamptz,text,text)') and prosecdef)
 then raise exception 'Install and verify the phase 15 manual payment RPC first'; end if;
end $$;
revoke insert,update,delete on public.customer_payments from public,anon,authenticated;
revoke update,delete on public.customer_bills from public,anon,authenticated;
revoke execute on function public.record_customer_payment(uuid,numeric,text,timestamptz,text,text) from public,anon;
grant execute on function public.record_customer_payment(uuid,numeric,text,timestamptz,text,text) to authenticated;
drop policy if exists "studio_new_invoice" on public.customer_bills;
create policy "studio_new_invoice" on public.customer_bills as restrictive for insert to authenticated
 with check (lco_id=(select public.get_lco_id()) and amount>0 and paid_amount=0 and status='PENDING'
 and billing_period_end>=billing_period_start and due_date>=billing_period_start
 and exists(select 1 from public.customers c where c.id=customer_bills.customer_id and c.lco_id=customer_bills.lco_id)
 and (subscription_id is null or exists(select 1 from public.customer_subscriptions s
 where s.id=customer_bills.subscription_id and s.customer_id=customer_bills.customer_id and s.lco_id=customer_bills.lco_id)));
-- An existing duplicate aborts this migration. Reconcile separately, never remove receipts here.
create unique index if not exists lco_manual_ref_once on public.customer_payments(lco_id,lower(trim(transaction_reference)))
 where nullif(trim(transaction_reference),'') is not null and coalesce(lower(gateway),'manual')='manual';
create unique index if not exists lco_invoice_period_once on public.customer_bills(lco_id,customer_id,lower(trim(plan_name)),billing_period_start,billing_period_end)
 where status <> 'CANCELLED';
create unique index if not exists lco_cf_order_once on public.customer_payments(gateway_order_id)
 where gateway = 'cashfree' and gateway_order_id is not null;
create unique index if not exists lco_cf_payment_once on public.customer_payments(gateway_payment_id)
 where gateway = 'cashfree' and gateway_payment_id is not null;

-- A verified callback and the customer return must share a single transaction.
create or replace function public.settle_cashfree_bill(
 p_bill uuid, p_customer uuid, p_lco uuid, p_order text, p_receipt text,
 p_amount numeric, p_actor uuid default null
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
 b public.customer_bills%rowtype;
 prior public.customer_payments%rowtype;
 receipt_no text;
 next_paid numeric;
 next_status text;
begin
 if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount,2)
    or nullif(trim(p_order),'') is null or nullif(trim(p_receipt),'') is null then
   raise exception 'Invalid settlement details';
 end if;
 select * into strict b from public.customer_bills
 where id=p_bill and customer_id=p_customer and lco_id=p_lco for update;
 select * into prior from public.customer_payments where gateway='cashfree'
 and (gateway_order_id=p_order or gateway_payment_id=p_receipt);
 if found then
   if prior.bill_id is distinct from b.id or prior.amount is distinct from p_amount
    or prior.gateway_order_id is distinct from p_order or prior.gateway_payment_id is distinct from p_receipt then
    raise exception 'Receipt needs reconciliation';
   end if;
   return jsonb_build_object('ok',true,'duplicate',true,'payment_number',prior.payment_number,'bill_status',b.status,'paid_amount',b.paid_amount);
 end if;
 next_paid:=coalesce(b.paid_amount,0)+p_amount;
 if b.status not in ('PENDING','OVERDUE') or next_paid>b.amount then
  raise exception 'Cannot settle bill at this balance';
 end if;
 next_status:=case when next_paid=b.amount then 'PAID'
  when b.due_date<(now() at time zone 'Asia/Kolkata')::date then 'OVERDUE' else 'PENDING' end;
 receipt_no:=public.generate_payment_number();
 insert into public.customer_payments(payment_number,lco_id,customer_id,bill_id,amount,payment_method,payment_date,
  transaction_reference,recorded_by,gateway,gateway_order_id,gateway_payment_id)
 values(receipt_no,b.lco_id,b.customer_id,b.id,p_amount,'ONLINE',now(),p_receipt,p_actor,'cashfree',p_order,p_receipt);
 update public.customer_bills set paid_amount=next_paid,status=next_status,updated_at=now() where id=b.id;
 if not found then raise exception 'Bill was not updated'; end if;
 insert into public.notifications(lco_id,customer_id,recipient_role,title,message,type,category)
 values(b.lco_id,b.customer_id,'CUSTOMER','Payment received',format('₹%s received for %s. Receipt %s.',p_amount,b.bill_number,receipt_no),'SUCCESS','PAYMENT'),
 (b.lco_id,null,'LCO_ADMIN','Payment received',format('₹%s received for %s. Receipt %s.',p_amount,b.bill_number,receipt_no),'SUCCESS','PAYMENT');
 return jsonb_build_object('ok',true,'duplicate',false,'payment_number',receipt_no,'bill_status',next_status,'paid_amount',next_paid);
end;
$$;
revoke all on function public.settle_cashfree_bill(uuid,uuid,uuid,text,text,numeric,uuid) from public, anon, authenticated;
grant execute on function public.settle_cashfree_bill(uuid,uuid,uuid,text,text,numeric,uuid) to service_role;
commit;
