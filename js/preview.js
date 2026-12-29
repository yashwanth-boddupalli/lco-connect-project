/* Fixture adapter only. No Supabase sessions, HTTP calls, or real identities. */
(function(){
'use strict';
const key='lco.preview.v2';
const portals={
 'lco-dashboard.html':['LCO_ADMIN','Operator'],
 'customer-dashboard.html':['CUSTOMER','Customer'],
 'technician-dashboard.html':['TECHNICIAN','Technician'],
 'super-admin.html':['SUPER_ADMIN','Platform admin']
};
const page=location.pathname.split('/').pop(), role=portals[page]?.[0];
const now=()=>new Date().toISOString(), date=(n=0)=>new Date(Date.now()+n*86400000).toISOString().slice(0,10);
const id=()=>crypto.randomUUID();
const ok=(data=null)=>({data,error:null}),fail=message=>({data:null,error:{message}});
function seed(){
 const biz={id:'lco1',user_id:'LCO_ADMIN',application_id:'LCO-1001',business_name:'Deccan Fibre',owner_name:'Arjun Rao',services:['Broadband','Cable TV'],email:'office@example.invalid',phone:'0000000000',address:'Sample Road',service_area_locality:'Kompally',city:'Hyderabad',state:'Telangana',pincode:'500014',status:'APPROVED',created_at:date(-54)};
 const base={lco_id:biz.id,status:'ACTIVE',created_at:date(-15)};
 const customers=['Ananya Rao','Vikram Das','Maya Iyer','Aarav Singh','Isha Reddy','Kiran Patel','Riya Nair','Samir Ali'].map((full_name,i)=>({...base,id:'c'+i,customer_id:'CUST-00'+(21+i),user_id:i?null:'CUSTOMER',full_name,phone:'000000000'+i,email:'demo'+i+'@example.invalid',address:(i+1)+' Sample Lane',city:biz.city,state:biz.state,pincode:biz.pincode,service_type:i%2?'Cable TV':'Broadband',plan_name:i%2?'Family TV':'Fibre 100',connection_date:date(-20-i),service_status:i===7?'INACTIVE':'ACTIVE'}));
 const technicians=['Ravi Kumar','Neha Joshi'].map((full_name,i)=>({...base,id:'t'+i,user_id:i?null:'TECHNICIAN',full_name,email:'tech'+i+'@example.invalid',phone:'000000000'+i,technician_id:'TECH-0'+(i+1),invitation_status:'ACTIVATED'}));
 const service_requests=['Intermittent connection','TV signal loss','Router setup','Speed issue'].map((subject,i)=>({...base,id:'s'+i,request_id:'SR-010'+i,customer_id:i===3?'c0':'c'+i,priority:i?'MEDIUM':'HIGH',category:'TECHNICAL',subject,description:'Please check the connection at the customer premises.',status:['OPEN','IN_PROGRESS','OPEN','RESOLVED'][i],assigned_technician_id:i===2?null:'t0',assigned_technician_name:i===2?null:technicians[0].full_name,created_at:date(-i),updated_at:date(0)}));
 const service_plans=[{...base,id:'p0',name:'Fibre 100',price:799,speed_mbps:100,service_type:'Broadband',duration:30,duration_unit:'DAYS'},{...base,id:'p1',name:'Family TV',price:599,service_type:'Cable TV',channel_count:150,duration:30,duration_unit:'DAYS'}];
 const customer_subscriptions=customers.slice(0,7).map((c,i)=>({...base,id:'sub'+i,customer_id:c.id,plan_id:'p'+i%2,start_date:date(-20),end_date:date(10)}));
 const customer_bills=customer_subscriptions.map((s,i)=>({...base,id:'bill'+i,customer_id:s.customer_id,subscription_id:s.id,plan_name:service_plans[i%2].name,bill_number:'INV-10'+(31+i),amount:service_plans[i%2].price,paid_amount:i>2?service_plans[i%2].price:i===2?300:0,due_date:date(i===1?-2:5),billing_period_start:s.start_date,billing_period_end:s.end_date,status:i>2?'PAID':i===1?'OVERDUE':'PENDING'}));
 const customer_payments=customer_bills.filter(b=>b.paid_amount).map((b,i)=>({...base,id:'pm'+i,payment_number:'PAY-91'+i,bill_id:b.id,amount:b.paid_amount,customer_id:b.customer_id,payment_method:'UPI',payment_date:date(-i)}));
 return {customers,technicians,service_requests,service_plans,customer_subscriptions,customer_bills,customer_payments,
 profiles:Object.values(portals).map(([role])=>({id:role,email:role.toLowerCase()+'@example.invalid',role,status:'ACTIVE'})),
 lco_applications:[biz,{...biz,id:'lco2',user_id:null,business_name:'Hillview Broadband',application_id:'LCO-1002',status:'PENDING',owner_name:'Divya Sen',created_at:now()}],
 verification_documents:['business_proof','identity_proof'].map((document_type,i)=>({id:'doc'+i,application_id:'lco2',document_type,file_name:'Sample '+(i+1)+'.pdf',file_path:'sample',verification_status:'PENDING',created_at:now()})),
 notifications:[],preferences:{},audit_logs:[]};
}
function load(){try{return JSON.parse(sessionStorage.getItem(key))||seed()}catch{return seed()}}
let db=load();
function save(){sessionStorage.setItem(key,JSON.stringify(db))}
function notify(recipient,title,message,row,category='SERVICE_REQUEST'){
 db.notifications.unshift({id:id(),lco_id:'lco1',customer_id:recipient==='CUSTOMER'?row.customer_id:null,technician_id:recipient==='TECHNICIAN'?row.assigned_technician_id:null,recipient_role:recipient,title,message,category,type:'INFO',is_read:false,created_at:now()});
}
function scope(table){
 const rows=db[table]||[];
 if(role==='CUSTOMER'&&['customer_bills','customer_payments','customer_subscriptions','service_requests'].includes(table))return rows.filter(x=>x.customer_id==='c0');
 if(role==='TECHNICIAN'&&table==='service_requests')return rows.filter(x=>x.assigned_technician_id==='t0');
 return rows;
}
function join(row){
 const by=(t,k)=>db[t].find(x=>x.id===row[k]);
 return {...row,customers:by('customers','customer_id'),service_plans:by('service_plans','plan_id'),customer_bills:by('customer_bills','bill_id'),technicians:by('technicians','assigned_technician_id'),lco_applications:by('lco_applications','lco_id')};
}
function from(table){
 let rows=scope(table),op='',payload,one=false,limit=Infinity;
 const chain={
 select(){return this},eq(k,v){rows=rows.filter(r=>r[k]===v);return this},neq(k,v){rows=rows.filter(r=>r[k]!==v);return this},
 in(k,vs){rows=rows.filter(r=>vs.includes(r[k]));return this},is(k,v){return this.eq(k,v)},
 order(k,o={}){rows=[...rows].sort((a,b)=>String(a[k]).localeCompare(String(b[k]))*(o.ascending===false?-1:1));return this},
 limit(n){limit=n;return this},range(a,b){rows=rows.slice(a,b+1);return this},
 insert(x){op='insert';payload=x;return this},update(x){op='update';payload=x;return this},
 single(){one=true;return this},maybeSingle(){one=true;return this},
 then(resolve,reject){return Promise.resolve().then(()=>{
  if(op&&!Array.isArray(db[table]))return fail('This operation needs a test database.');
  if(op==='insert'){
   const pending=[payload].flat().map(x=>({id:id(),created_at:now(),updated_at:now(),...x}));
   for(const x of pending){
    const ref=String(db[table].length+101);
    if(table==='customers'){
     if(db.customers.some(c=>c.phone===x.phone||x.email&&c.email===x.email))return fail('This customer already exists.');
     x.customer_id||='CUST-'+ref;
    }
    if(table==='service_requests') {x.request_id||='SR-'+ref;x.status||='OPEN'}
    if(table==='customer_bills'){
     if(!(Number(x.amount)>0)||x.billing_period_end<x.billing_period_start)return fail('Check the amount and billing period.');
     if(db.customer_bills.some(b=>b.customer_id===x.customer_id&&b.subscription_id===x.subscription_id&&b.status!=='CANCELLED'&&b.billing_period_start<=x.billing_period_end&&x.billing_period_start<=b.billing_period_end))return fail('A bill already covers these dates.');
     x.bill_number||='INV-'+ref;x.paid_amount=0;x.status=x.due_date<date()?'OVERDUE':'PENDING';
    }
   }
   if(table==='service_requests')pending.forEach(x=>notify('LCO_ADMIN','New request',x.request_id+' · '+x.subject,x));
   db[table].push(...pending);rows=pending;
  }
  if(op==='update'){
   if(!rows.length)return fail('No matching record. Refresh and try again.');
   if(table==='service_requests'&&role==='TECHNICIAN'&&payload.status&&rows.some(r=>!['OPEN:IN_PROGRESS','IN_PROGRESS:RESOLVED'].includes(r.status+':'+payload.status)&&r.status!==payload.status))return fail('Refresh the ticket before changing its status.');
   rows.forEach(r=>{
    const before=r.status,assigned=r.assigned_technician_id;
    Object.assign(r,payload,{updated_at:now()});
    if(table==='service_requests'){
     if(r.assigned_technician_id&&r.assigned_technician_id!==assigned)notify('TECHNICIAN','New assignment',r.request_id+' · '+r.subject,r);
     if(before!==r.status){
      const msg=r.request_id+' · '+r.status.replace('_',' ');
      notify('CUSTOMER','Service update',msg,r);
      if(role==='TECHNICIAN')notify('LCO_ADMIN','Technician update',msg,r);
     }
    }
   });
  }
  if(op)save();
  const result=rows.slice(0,limit).map(join);
  return {...ok(one?result[0]||null:result),count:rows.length};
 }).then(resolve,reject)}
 };
 return chain;
}
async function rpc(name,args={}){
 const bills=db.customer_bills,customers=db.customers;
 if(name==='record_customer_payment'){
  const bill=bills.find(b=>b.id===args.p_bill_id);
  if(role!=='LCO_ADMIN'||!bill||['CANCELLED','PAID'].includes(bill.status))return fail('Select an outstanding bill.');
  const amount=Number(args.p_amount),paise=Math.round(amount*100),balance=Math.round((bill.amount-bill.paid_amount)*100);
  if(!Number.isSafeInteger(paise)||paise<=0||paise>balance||Math.abs(amount*100-paise)>0.00001)return fail('Use a positive amount within the remaining balance, with up to two decimals.');
  const ref=args.p_transaction_reference?.trim();
  if(ref&&db.customer_payments.some(p=>p.transaction_reference===ref))return fail('This payment reference has already been recorded.');
  const payment_number='PAY-'+(1000+db.customer_payments.length);
  db.customer_payments.push({id:id(),bill_id:bill.id,customer_id:bill.customer_id,lco_id:bill.lco_id,payment_number,amount,payment_date:now(),created_at:now(),payment_method:args.p_payment_method,transaction_reference:ref});
  bill.paid_amount=(Math.round(bill.paid_amount*100)+paise)/100;
  bill.status=paise===balance?'PAID':bill.due_date<date()?'OVERDUE':'PENDING';
  notify('CUSTOMER','Payment recorded','₹'+amount.toFixed(2)+' · '+payment_number,bill,'PAYMENT');
  save();return ok({ok:true,payment_number});
 }
 if(name==='get_lco_analytics_overview'){
  const sum=k=>bills.reduce((n,b)=>n+Number(b[k]),0);
  return ok({customers:{total:customers.length,active:customers.filter(c=>c.service_status==='ACTIVE').length},billing:{total_billed_amount:sum('amount'),total_paid_amount:sum('paid_amount'),total_pending_amount:sum('amount')-sum('paid_amount')},service_requests:{total:db.service_requests.length}});
 }
 if(name==='get_my_notification_preferences')return ok(db.preferences[role]||{});
 if(name==='save_my_notification_preferences'){db.preferences[role]=args;save();return ok({ok:true})}
 if(name==='review_lco_application'){
  const row=db.lco_applications.find(x=>x.id===args.p_application_id&&x.status==='PENDING');
  if(!row||role!=='SUPER_ADMIN')return fail('Review is no longer pending.');
  row.status=args.p_decision;row.reviewed_at=now();save();return ok({ok:true});
 }
 if(name==='get_super_admin_platform_overview'){
  const tally=(rows,status)=>rows.filter(r=>r.status===status).length;
  const apps=db.lco_applications,requests=db.service_requests;
  return ok({total_lco_applications:apps.length,total_approved_lcos:tally(apps,'APPROVED'),active_lcos:apps.filter(x=>x.status==='APPROVED'&&x.user_id).length,
   suspended_lcos:tally(apps,'SUSPENDED'),pending_lco_applications:tally(apps,'PENDING'),rejected_lco_applications:tally(apps,'REJECTED'),
   total_customers:customers.length,active_customers:customers.filter(x=>x.service_status==='ACTIVE').length,
   total_technicians:db.technicians.length,active_technicians:tally(db.technicians,'ACTIVE'),total_service_requests:requests.length,
   open_service_requests:tally(requests,'OPEN')+tally(requests,'IN_PROGRESS'),
   total_billed_amount:bills.filter(b=>b.status!=='CANCELLED').reduce((a,b)=>a+Number(b.amount),0),
   total_collected_amount:db.customer_payments.reduce((a,p)=>a+Number(p.amount),0)});
 }
 if(name==='get_super_admin_lco_directory'){
  const data=db.lco_applications.filter(x=>x.status==='APPROVED').map(a=>({...a,account_status:a.user_id?'ACTIVE':'PENDING',total_customers:a.user_id?customers.length:0}));
  return ok({data,pagination:{total_records:data.length}});
 }
 if(name==='get_super_admin_user_directory')return ok({data:db.profiles.map(x=>({...x,user_id:x.id,full_name:x.role.replace('_',' ')})),pagination:{total_records:db.profiles.length}});
 if(name==='get_application_status')return ok(db.lco_applications.find(x=>x.application_id===args.p_application_id)||null);
 if(name.endsWith('_report')){
  const table={get_lco_customer_report:'customers',get_lco_billing_report:'customer_bills',get_lco_payment_report:'customer_payments',get_lco_service_request_report:'service_requests',get_lco_technician_report:'technicians'}[name];
  if(table)return ok(db[table].map(join));
 }
 if(name.startsWith('get_'))return ok([]);
 return fail('This action needs a connected test database. No changes were sent.');
}
const user=db.profiles.find(p=>p.id===role);
const client={from,rpc,auth:{
 getSession:async()=>ok({session:user?{user}:null}),
 onAuthStateChange(fn){queueMicrotask(()=>fn('INITIAL_SESSION',null));return {data:{subscription:{unsubscribe(){}}}}},
 signOut:async()=>ok(),signInWithPassword:async()=>fail('Choose a sample role above.'),
 signUp:async()=>fail('Account creation is off in preview.'),updateUser:async()=>fail('Preview only.')
},functions:{invoke:async()=>fail('Email and payments are disabled in preview.')},storage:{from:()=>({createSignedUrl:async()=>fail('Preview documents are placeholders.'),upload:async()=>fail('File upload disabled.')})}};
window.LCODemo={client,portals,role,reset(){sessionStorage.removeItem(key);location.reload()}};
})();
