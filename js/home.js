'use strict';
const byId=id=>document.getElementById(id);
for(let i=0;i<42;i++){
  const path=document.createElementNS('http://www.w3.org/2000/svg','path');
  path.setAttribute('d','M0 '+(425+i*3)+' Q210 '+(60+i*11)+' 420 '+(340+i*3)+' T850 '+(40+i*5));
  path.style.opacity=.15+(i%7)/12;
  byId('waves').append(path);
}
const days=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const data=[
 ['Collected this week',[4200,6900,5100,8400,6550,9900,7600],'Recent payments',[['Ananya Rao','₹799'],['Vikram Das','₹599']],'billing'],
 ['New customers',[7,4,13,6,8,17,12],'New connections',[['Maya Iyer','Fibre 100'],['Aarav Singh','Cable TV']],'customers'],
 ['Service requests',[5,8,3,4,9,2,4],'Recent requests',[['Slow connection','Assigned'],['TV signal loss','Resolved']],'requests']
];
function display(mode){
 const [name,nums,title,rows,target]=data[mode];
 const amt=n=>(mode===0?'₹':'')+n.toLocaleString('en-IN');
 const total=nums.reduce((a,b)=>a+b,0), peak=nums.indexOf(Math.max(...nums));
 const chart=byId('graph');
 function highlight(day){
   byId('metric').textContent=day===null?name:days[day]+' · '+name.toLowerCase().replace(' this week','');
   byId('value').textContent=amt(day===null?total:nums[day]);
   byId('change').textContent=day===null?'7 days':'Week total '+amt(total);
   [...chart.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(day===i)));
 }
 chart.replaceChildren();
 nums.forEach((n,i)=>{
   const b=document.createElement('button');
   b.setAttribute('aria-label',days[i]+' '+amt(n));
   b.dataset.label=amt(n);
   const bar=document.createElement('i');
   bar.style.height=(74*n/nums[peak])+'%';
   if(i===peak)bar.style.background='#007e6c';
   b.append(bar,days[i]);
   b.onclick=()=>highlight(b.getAttribute('aria-pressed')==='true'?null:i);
   chart.append(b);
 });
 highlight(null);
 byId('feed').textContent=title;
 byId('open').href='pages/lco-dashboard.html#'+target;
 byId('activity').innerHTML=rows.map(([who,detail])=>'<div class="row event"><i>'+who.split(' ').slice(0,2).map(w=>w[0]).join('').toUpperCase()+'</i><b>'+who+'</b><span>'+detail+'</span></div>').join('');
 document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.mode===mode)));
}
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>display(+b.dataset.mode));display(0);
function menu(open){byId('menu').classList.toggle('open',open);byId('toggle').setAttribute('aria-expanded',String(open))}
byId('toggle').onclick=()=>menu(!byId('menu').classList.contains('open'));
byId('menu').onclick=()=>menu(false);
document.addEventListener('keydown',e=>{if(e.key==='Escape')menu(false)});
