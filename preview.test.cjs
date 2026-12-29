// Run with node --test preview.test.cjs; does not require a database or internet.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const source=fs.readFileSync('js/preview.js','utf8');
function session(){
 const state=new Map();
 return page=>{
  const ctx={window:{},crypto,location:{pathname:'/pages/'+page+'.html'},sessionStorage:{getItem:k=>state.get(k),setItem:(k,v)=>state.set(k,v)}};
  vm.runInNewContext(source,ctx);
  return ctx.window.LCODemo.client;
 };
}
test('preview assets cannot connect to a hosted backend',()=>{
 for (const dir of ['js','pages']){
  for (const p of fs.readdirSync(dir))assert.doesNotMatch(fs.readFileSync(dir+'/'+p,'utf8'),/supabase\.co\b|sb_publishable_|sb_secret_|sdk\.cashfree\.com/);
 }
 assert.match(fs.readFileSync('vercel.json','utf8'),/connect-src 'none'/);
});
test('four portals have independent roles and load the same sample workspace',async()=>{
 const open=session();
 for(const [name,role] of Object.entries({'lco-dashboard':'LCO_ADMIN','customer-dashboard':'CUSTOMER','technician-dashboard':'TECHNICIAN','super-admin':'SUPER_ADMIN'})){
  assert.equal((await open(name).auth.getSession()).data.session.user.role,role);
 }
 const admin=(await open('super-admin').rpc('get_super_admin_platform_overview')).data;
 assert.equal(admin.total_customers,8);assert.equal(admin.pending_lco_applications,1);
});
test('customer request, dispatch, technician progression and customer notification',async()=>{
 const open=session();
 const a=await open('customer-dashboard').from('service_requests').insert({subject:'Test',customer_id:'c0',lco_id:'lco1'}).select().single();
 assert.equal(a.data.status,'OPEN');
 await open('lco-dashboard').from('service_requests').update({assigned_technician_id:'t0'}).eq('id',a.data.id);
 const tech=open('technician-dashboard');
 const update=status=>tech.from('service_requests').update({status}).eq('id',a.data.id);
 assert.ok((await update('RESOLVED')).error);
 assert.equal((await update('IN_PROGRESS')).error,null);
 assert.equal((await update('RESOLVED')).error,null);
 const cust=open('customer-dashboard');
 assert.equal((await cust.from('service_requests').select().eq('id',a.data.id).single()).data.status,'RESOLVED');
 assert.match((await cust.from('notifications').select().eq('recipient_role','CUSTOMER')).data[0].message,/RESOLVED/);
});
test('payment amount, role, balance, reference and retry checks',async()=>{
 const open=session(),admin=open('lco-dashboard');
 const pay=(n,ref,client=admin)=>client.rpc('record_customer_payment',{p_amount:n,p_transaction_reference:ref,p_bill_id:'bill0',p_payment_method:'UPI'});
 for(const n of [0,-1,.003,800,Infinity,NaN])assert.ok((await pay(n,'bad')).error);
 assert.ok((await pay(1,'other',open('customer-dashboard'))).error);
 assert.equal((await pay(300,'ref1')).error,null);
 assert.ok((await pay(300,'ref1')).error);
 assert.equal((await pay(499,'ref2')).error,null);
 assert.ok((await pay(1,'ref3')).error);
 const c=open('customer-dashboard');
 const bills=await c.from('customer_bills').select();
 assert.equal(bills.data.length,1);assert.equal(bills.data[0].status,'PAID');assert.equal(bills.data[0].paid_amount,799);
 assert.equal((await c.from('customer_payments').select()).data.length,2);
});
test('both Cashfree callbacks use one settlement transaction',()=>{
 for(const fn of ['verify-payment','cashfree-webhook']){
  const s=fs.readFileSync('supabase/functions/'+fn+'/index.ts','utf8');
  assert.match(s,/rpc\('settle_cashfree_bill'/);assert.doesNotMatch(s,/\.insert\(|\.update\(/);
  assert.match(s,/LCO_SANDBOX_ENABLED/);
 }
 const sql=fs.readFileSync('sql/phase16-isolated-billing.sql','utf8');
 assert.match(sql,/for update;/i);assert.match(sql,/to service_role;/);
});
