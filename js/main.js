const menu = document.querySelector('.menu-toggle')
const nav = document.querySelector('.nav')
function toggleMenu(open) {
  nav.classList.toggle('nav_open',open)
  menu.setAttribute('aria-expanded',String(open))
}
menu?.addEventListener('click',()=>toggleMenu(menu.getAttribute('aria-expanded')!=='true'))
document.addEventListener('keydown',e=>{if(e.key==='Escape' && menu) toggleMenu(false)})
const slides = [...document.querySelectorAll('.news-card')]
if (slides.length) {
  let index=0
  const grid=slides[0].parentElement
  grid.classList.add('slider')
  grid.insertAdjacentHTML('afterend','<div class="slider-controls"><button type="button">Назад</button><span aria-live="polite"></span><button type="button">Далі</button></div>')
  const controls=grid.nextElementSibling
  function show(step) {
    index=(index+step+slides.length)%slides.length
    slides.forEach((slide,i)=>slide.hidden=i!==index)
    controls.querySelector('span').textContent=(index+1)+' / '+slides.length
  }
  controls.firstElementChild.onclick=()=>show(-1)
  controls.lastElementChild.onclick=()=>show(1)
  show(0)
}
const filters=document.querySelector('#filters-form')
if (filters) {
  const search=document.querySelector('#animal-search')
  function filter() {
    const query=search.elements.q.value.trim().toLowerCase()
    let count=0
    for (const card of document.querySelectorAll('[data-animal-card]')) {
      const match=[...new FormData(filters)].every(([key,value])=>!value || card.dataset[key]===value)
      card.hidden=!(match && card.dataset.name.includes(query))
      if (!card.hidden) count++
    }
    document.querySelector('#search-empty').hidden=count>0
    document.querySelector('.search-content h1').textContent='Знайдено тварин: '+count
  }
  filters.onchange=filter
  search.oninput=filter
  search.onsubmit=e=>{e.preventDefault();filter()}
  filter()
}
