
(function(){
  'use strict';
  var nav=document.getElementById('nsTopNav');
  var activeMenu=null, activeButton=null, menuEl=null;
  if(!nav) return;
  function closeMenu(restoreFocus){
    if(menuEl && menuEl.parentNode) menuEl.parentNode.removeChild(menuEl);
    menuEl=null;
    document.body.classList.remove('ns-fullscreen-menu-open');
    if(activeButton){
      activeButton.setAttribute('aria-expanded','false');
      if(restoreFocus) try{activeButton.focus();}catch(e){}
    }
    activeButton=null;
    activeMenu=null;
  }
  function openMenu(drop,button){
    closeMenu(false);
    var source=drop.querySelector('[data-drop-panel]');
    if(!source) return;
    var title=String(button.textContent||'').replace(/\s+/g,' ').trim();
    menuEl=document.createElement('section');
    menuEl.className='ns-fullscreen-menu';
    menuEl.setAttribute('role','dialog');
    menuEl.setAttribute('aria-modal','true');
    menuEl.setAttribute('aria-label',title);
    var head=document.createElement('header');
    head.className='ns-fullscreen-menu-head';
    var back=document.createElement('button');
    back.type='button';
    back.className='ns-fullscreen-menu-back';
    var backLabel=(typeof window.aymTranslate==='function')?window.aymTranslate('પાછળ'):'પાછળ';
    back.innerHTML='<i class="fas fa-arrow-left" aria-hidden="true"></i><span></span>';
    var backSpan=back.querySelector('span');
    if(backSpan)backSpan.textContent=backLabel;
    back.addEventListener('click',function(){closeMenu(true);});
    var heading=document.createElement('h1');
    heading.className='ns-fullscreen-menu-title';
    heading.textContent=title;
    head.appendChild(back);
    head.appendChild(heading);
    var content=document.createElement('div');
    content.className='ns-fullscreen-menu-body';
    var items=document.createElement('div');
    items.className='ns-fullscreen-menu-items';
    Array.prototype.forEach.call(source.children,function(child){
      var copy=child.cloneNode(true);
      copy.removeAttribute('data-drop-panel');
      items.appendChild(copy);
    });
    var srcBtns=Array.prototype.slice.call(source.querySelectorAll('button'));
    var cloneBtns=Array.prototype.slice.call(items.querySelectorAll('button'));
    items.querySelectorAll('[id]').forEach(function(el){el.removeAttribute('id');});
    cloneBtns.forEach(function(item,idx){
      var orig=srcBtns[idx];
      if(orig && !orig.hasAttribute('data-aym-click')){
        item.addEventListener('click',function(){
          closeMenu(false);
          try{orig.click();}catch(e){}
        });
      }else{
        item.addEventListener('click',function(){closeMenu(false);});
      }
    });
    content.appendChild(items);
    menuEl.appendChild(head);
    menuEl.appendChild(content);
    document.body.appendChild(menuEl);
    activeMenu=drop;
    activeButton=button;
    activeButton.setAttribute('aria-expanded','true');
    document.body.classList.add('ns-fullscreen-menu-open');
    try{back.focus();}catch(e){}
  }
  nav.querySelectorAll('.ns-drop [data-drop-btn]').forEach(function(button){
    button.addEventListener('click',function(e){
      e.preventDefault();
      e.stopImmediatePropagation();
      openMenu(button.closest('.ns-drop'),button);
    },true);
  });
  document.addEventListener('keydown',function(e){
    if(e.key==='Escape' && menuEl){e.preventDefault();e.stopImmediatePropagation();closeMenu(true);}
  },true);
  window.aymCloseFullscreenMenu=function(){closeMenu(false);};
})();
