(async()=>{
 const view=document.querySelector('[data-article]'); if(!view)return;
 const params=new URLSearchParams(location.search),section=params.get('seccion'),id=params.get('id');
 if(section==='organizaciones')view.classList.add('organization-article');
 const back={informacion:'informacion-laboral.html',educacion:'educacion-sindical.html',actualidad:'actualidad.html',organizaciones:'organizaciones.html'};
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 try{
  let item=null,instagramHtml=''; const cfg=window.NEOMEC_WEB_CONFIG;
  if(window.supabase&&cfg){
   const sb=window.supabase.createClient(cfg.supabaseUrl,cfg.supabaseKey);
   if(section==='organizaciones'){
    const {data,error}=await sb.from('neomec_web_organizaciones').select('*').eq('id',id).eq('visible',true).maybeSingle(); if(error)throw error;
    item=data?{id:data.id,titulo:data.nombre,categoria:data.tipo,resumen:data.descripcion,contenido:[],fuente_url:data.sitio_web,fuente_nombre:'Sitio web institucional'}:null;
    if(item){
     const {data:cfgIg,error:cfgErr}=await sb.from('neomec_web_instagram_config').select('*').eq('organizacion_id',id).eq('mostrar_carrusel',true).maybeSingle(); if(cfgErr)throw cfgErr;
     if(cfgIg&&cfgIg.publicaciones_manuales_activas){
      const {data:posts,error:postErr}=await sb.from('neomec_web_instagram_publicaciones').select('id,url,orden').eq('organizacion_id',id).eq('activa',true).order('orden'); if(postErr)throw postErr;
      if(posts?.length){
       const account=String(cfgIg.cuenta_instagram||'').replace(/^@/,'');
       instagramHtml=`<section class="org-instagram"><div class="org-instagram-heading"><div><span class="content-tag">COMUNIDAD</span><h2>La Federación en Instagram</h2><p>Publicaciones de <a href="https://www.instagram.com/${encodeURIComponent(account)}/" target="_blank" rel="noopener noreferrer">@${esc(account)}</a></p></div><a class="text-link" href="https://www.instagram.com/${encodeURIComponent(account)}/" target="_blank" rel="noopener noreferrer">Ver perfil ↗</a></div><div class="org-instagram-carousel"><button type="button" class="org-instagram-arrow prev" aria-label="Publicaciones anteriores">‹</button><div class="org-instagram-track">${posts.map(post=>`<article class="org-instagram-card"><blockquote class="instagram-media" data-instgrm-permalink="${esc(post.url)}" data-instgrm-version="14"><a href="${esc(post.url)}" target="_blank" rel="noopener noreferrer">Ver publicación en Instagram</a></blockquote></article>`).join('')}</div><button type="button" class="org-instagram-arrow next" aria-label="Publicaciones siguientes">›</button></div></section>`;
      }
     }
    }
   }else{
    const {data,error}=await sb.from('neomec_web_contenidos').select('*').eq('id',id).eq('estado','publicado').maybeSingle(); if(error)throw error; item=data;
   }
  }
  if(!item){const response=await fetch('contenido/contenido.json');const data=await response.json();item=(data[section]||[]).find(x=>x.id===id);}
  if(!item)throw new Error('no encontrado');
  view.innerHTML=`<a class="article-back" href="${back[section]||'index.html'}">← Volver</a><span class="content-tag">${esc(item.categoria||item.tipo||'NEOMEC')}</span><h1>${esc(item.titulo||item.nombre)}</h1><p>${esc(item.resumen||'')}</p>${item.fecha_fuente?`<p class="content-meta">Fuente: ${esc(item.fuente_nombre)} · ${esc(item.fecha_fuente)}</p>`:''}<div class="article-body">${(item.contenido||[]).map(p=>`<p>${esc(p)}</p>`).join('')}</div>${item.fuente_url?`<p><a href="${esc(item.fuente_url)}" target="_blank" rel="noopener">Consultar fuente original →</a></p>`:''}${instagramHtml}<p class="fineprint">Material informativo general. Verifica siempre la normativa vigente y las circunstancias de cada caso.</p>`;
  if(instagramHtml){
   const track=view.querySelector('.org-instagram-track'),prev=view.querySelector('.org-instagram-arrow.prev'),next=view.querySelector('.org-instagram-arrow.next');
   const step=()=>{const card=track.querySelector('.org-instagram-card');return card?card.getBoundingClientRect().width+16:track.clientWidth;};
   prev.onclick=()=>track.scrollBy({left:-step()*3,behavior:'smooth'});next.onclick=()=>track.scrollBy({left:step()*3,behavior:'smooth'});
   const embed=document.createElement('script');embed.async=true;embed.src='https://www.instagram.com/embed.js';embed.onload=()=>window.instgrm?.Embeds?.process();document.body.appendChild(embed);
  }
 }catch(e){view.innerHTML='<h1>Contenido no disponible</h1><p>El artículo solicitado no existe o no está publicado.</p><a class="article-back" href="index.html">Volver al inicio</a>';}
})();
