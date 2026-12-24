const menuButton=document.querySelector('.menu-toggle');
const nav=document.querySelector('.main-nav');
if(menuButton&&nav){menuButton.addEventListener('click',()=>{const open=nav.classList.toggle('open');menuButton.setAttribute('aria-expanded',String(open));menuButton.textContent=open?'×':'☰'});nav.querySelectorAll('a').forEach(link=>link.addEventListener('click',()=>{nav.classList.remove('open');menuButton.setAttribute('aria-expanded','false');menuButton.textContent='☰'}));}
const toast=document.querySelector('.toast');let toastTimer;
function showToast(message){if(!toast)return;toast.textContent=message;toast.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove('show'),3600)}
const contactForm=document.querySelector('#contact-form');
if(contactForm)contactForm.addEventListener('submit',event=>{event.preventDefault();showToast('Este formulario es una demostración. Aún no envía consultas.');});
const sections=[...document.querySelectorAll('main section[id]')];const links=[...document.querySelectorAll('.main-nav a')];
if('IntersectionObserver' in window&&sections.length){const observer=new IntersectionObserver(entries=>{entries.forEach(entry=>{if(entry.isIntersecting){links.forEach(link=>link.classList.toggle('active',link.getAttribute('href')==='#'+entry.target.id));}})},{rootMargin:'-35% 0px -55% 0px'});sections.forEach(section=>observer.observe(section));}


// Acordeon de planes: solo un plan abierto entre Sindicato y Federacion.
const institutionalPlans=[...document.querySelectorAll('.plan-accordion')];
institutionalPlans.forEach(plan=>plan.addEventListener('toggle',()=>{
  if(plan.open) institutionalPlans.forEach(other=>{if(other!==plan) other.open=false;});
}));
