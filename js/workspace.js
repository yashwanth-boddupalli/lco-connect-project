/* A preview never uses production credentials. Enable a local backend only on loopback. */
(() => {
'use strict';
const local=['localhost','127.0.0.1'].includes(location.hostname)&&window.LCOLocalKey;
const demo=!local;
const client=local?window.supabase.createClient('http://127.0.0.1:54321',window.LCOLocalKey):window.LCODemo.client;
window.LCOEnvironment=Object.freeze({demo,client,checkout:false});
const {portals,role}=window.LCODemo;
const file=location.pathname.split('/').pop();
const $=s=>document.querySelector(s);
const roleLinks=Object.entries(portals).map(([path,[r,title]])=>'<a href="'+path+'">'+title+' <span>↗</span></a>').join('');
if(demo){
 const bar=document.createElement('div');
 bar.className='previewBar';
 bar.innerHTML='<a href="../index.html">← Home</a><b>Sample data</b><select aria-label="Switch sample portal"><option value="">Choose portal</option>'+Object.entries(portals).map(([p,[r,t]])=>'<option value="'+p+'" '+(r===role?'selected':'')+'>'+t+'</option>').join('')+'</select><button>Reset demo</button>';
 document.body.prepend(bar);
 bar.querySelector('select').onchange=e=>{if(portals[e.target.value])location.href=e.target.value};
 bar.querySelector('button').onclick=()=>{if(confirm('Reset sample changes in this tab?'))window.LCODemo.reset()};
 if(file==='login.html'){
  const form=$('#loginForm');
  form.hidden=true;form.querySelectorAll('input,button').forEach(el=>el.disabled=true);
  form.insertAdjacentHTML('beforebegin','<div class="picker"><div class="eyelabel">Interactive preview</div><h1>Choose your workspace</h1><p>Explore with sample records. No password required.</p><div>'+roleLinks+'</div><a class="softlink" href="register-lco.html">Preview business registration →</a></div>');
 }else if(file==='register-lco.html'){
  const form=$('.reg-container');
  form.insertAdjacentHTML('afterbegin','<div class="notice"><strong>Walk through registration</strong> Use fictional details only. Uploads and submissions are disabled. <a href="preview-policy.html">How preview data works</a></div>');
  document.querySelectorAll('input[type=file]').forEach(el=>{el.disabled=true});
  document.querySelectorAll('.upload-zone').forEach(el=>{el.inert=true;el.innerHTML='<strong>Sample document supplied</strong><br>File upload is off in preview.'});
 }else if(/activate-|reset-password/.test(file)){
  document.querySelectorAll('form').forEach(f=>{f.hidden=true;f.inert=true});
  const host=$('.sa-login-card')||$('main')||document.body;
  host.insertAdjacentHTML('afterbegin','<div class="notice">Account changes are disabled here. <a href="login.html">Choose a sample portal →</a></div>');
 }
}
if(!role)return;
const icons={
 overview:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 analytics:'M3 3v18h18M7 16v-4m5 4V5m5 11V9',
 customers:'M15 21v-2a6 6 0 0 0-12 0v2M9 11a4 4 0 1 0 0-8 4 4 0 1 0 0 8M17 4q6 4 0 7m0 3q4 1 4 6',
 plans:'M12 2 2 7l10 5 10-5zM2 12l10 5 10-5M2 17l10 5 10-5',
 billing:'M2 5h20v14H2zM2 10h20M6 15h4',
 requests:'M4 4h16v14H9l-5 4zM8 9h8M8 13h5',
 notifications:'M5 10a7 7 0 0 1 14 0v5l2 3H3l2-3zM10 21h4',
 profile:'M4 21a8 8 0 0 1 16 0M12 11a4 4 0 1 0 0-8 4 4 0 1 0 0 8',
 reports:'M5 2h10l4 4v16H5zM9 10h6M9 14h6M9 18h3',
 technicians:'M14 4a6 6 0 0 0-7 8L2 17a3 3 0 0 0 5 4l5-6a6 6 0 0 0 8-7l-4 4-4-4z',
 services:'M2 8q10-9 20 0M5 12q7-6 14 0M9 16q3-3 6 0M12 20h.1'
};
const buttons=[...document.querySelectorAll('aside button[data-view]')];
const selectView=()=>buttons.find(x=>x.dataset.view===location.hash.slice(1))?.click();
for(const b of buttons){
 const i=b.querySelector('[class*="nav-icon"]');
 if(i)i.innerHTML='<svg width="19" height="19" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="'+(icons[b.dataset.view]||icons.reports)+'"/></svg>';
 b.addEventListener('click',()=>{buttons.forEach(x=>x.removeAttribute('aria-current'));b.setAttribute('aria-current','page');history.replaceState(null,'','#'+b.dataset.view);window.scrollTo(0,0)});
}
const container=$('header')?.parentElement;
if(container){
 const ready=()=>{if(container.style.display==='none')return;observer.disconnect();setTimeout(selectView,0)};
 const observer=new MutationObserver(ready);observer.observe(container,{attributes:true,attributeFilter:['style']});ready();
}
window.addEventListener('hashchange',selectView);
const dialog=document.createElement('dialog');
dialog.className='jump';
dialog.innerHTML='<div><strong>Go to a section</strong><button aria-label="Close">×</button></div><input placeholder="Search this workspace" aria-label="Search sections"><section></section>';
document.body.append(dialog);
const search=dialog.querySelector('input');
const jump=document.createElement('button');jump.className='jumpBtn';jump.innerHTML='Find <kbd>Ctrl K</kbd>';jump.setAttribute('aria-label','Find a section');
const actions=$('header [class*="header-right"]');
if(actions&&buttons.length)actions.prepend(jump);
dialog.querySelector('button').onclick=()=>dialog.close();
function render(){
 const results=dialog.querySelector('section');results.replaceChildren();
 for(const item of buttons.filter(b=>b.textContent.toLowerCase().includes(search.value.trim().toLowerCase()))){
  const b=document.createElement('button');b.textContent=item.textContent.trim();b.onclick=()=>{dialog.close();item.click()};results.append(b);
 }
 if(!results.children.length)results.textContent='No matching sections';
}
jump.onclick=()=>{search.value='';render();dialog.showModal();search.focus()};
search.oninput=render;search.onkeydown=e=>{if(e.key==='Enter')dialog.querySelector('section button')?.click()};
document.addEventListener('keydown',e=>{if(buttons.length&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();jump.click()}});
})();
