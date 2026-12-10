const app = document.querySelector('#app')
const notice = document.querySelector('#notice')
const params = new URLSearchParams(location.search)
let me

function safe(value) {
  return String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
}
async function api(path, body, method = 'POST') {
  const options = body === undefined ? {} : {method, headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)}
  const response = await fetch('/api/'+path,options)
  const data = await response.json()
  if (!response.ok) throw new Error(data.error)
  return data
}
function input(label,name,type='text',value='',attrs='') {
  return '<label>'+label+'<input required name="'+name+'" type="'+type+'" value="'+safe(value)+'" '+attrs+'></label>'
}
function form(action,fields,button) {
  return '<form class="lab-form" data-action="'+action+'">'+fields+'<button class="button">'+button+'</button></form>'
}
function hidden(name,value) {
  return '<input type="hidden" name="'+name+'" value="'+safe(value)+'">'
}
const loginLink = '<a href="account.html">Увійти до акаунта</a>'
const basketLink = '<a href="shop.html?cart=1">Кошик</a>'
const message = '<label>Повідомлення<textarea required minlength="5" maxlength="2000" name="message"></textarea></label>'
const password = input('Пароль','password','password','','minlength="8" maxlength="128"')
const confirmPassword = input('Повторіть пароль','confirm','password')
function auth(register) {
  if (!register) return '<h1>Вхід</h1>'+form('login',input('Email','email','email')+input('Пароль','password','password'),'Увійти')+'<a href="account.html?register=1">Зареєструватися</a>'
  return '<h1>Реєстрація</h1>'+form('register',input('Ім’я','name','text','','minlength="2" maxlength="80"')+input('Email','email','email')+password+confirmPassword+'<label><input required type="checkbox" name="terms"> Погоджуюся на обробку даних</label><a href="privacy.html" target="_blank">Політика конфіденційності</a>','Зареєструватися')+'<a href="account.html">До входу</a>'
}
function itemForm(p={}) {
  return form('save',hidden('id',p.id)+input('Назва','name','text',p.name)+input('Опис','description','text',p.description)+input('Ціна, грн','price','number',p.price,'min="1"')+input('Залишок','stock','number',p.stock,'min="0"'),'Зберегти')
}
async function account() {
  if (!me) return auth(params.has('register'))
  const p = await api('profile'), reviews = await api('feedback'), actions = await api('actions')
  let html = '<h1>Кабінет · '+safe(p.name)+'</h1>'+basketLink+form('logout','','Вийти')
  html += '<details><summary>Редагувати профіль</summary>'+form('profile',input('Ім’я','name','text',p.name)+input('Email','email','email',p.email),'Зберегти')+form('password',input('Старий пароль','old','password')+password+confirmPassword,'Змінити пароль')+'</details>'
  html += '<h2>'+ (me.role==='admin'?'Усі відгуки та звернення':'Мої відгуки та звернення')+'</h2>'
  for (const r of reviews) {
    html += '<article><b>'+safe(r.product || r.subject)+'</b> · '+safe(r.name)+(r.rating?' · '+r.rating+'/5':'')+'<p>'+safe(r.message)+'</p>'
    if (me.role==='admin') html += form('moderate',hidden('id',r.id),'Видалити')
    html += '</article>'
  }
  if (!reviews.length) html += '<p>Повідомлень поки немає.</p>'
  html += '<h2>Мої замовлення</h2>'+ (p.orders.map(o=>'<p>№'+o.id+' · '+safe(o.name)+' × '+o.quantity+' · '+o.price+' грн/шт. · Разом за замовлення: '+o.total+' грн</p>').join('') || '<p>Замовлень поки немає.</p>')
  html += '<details><summary>Історія дій</summary><p>Переглянуті товари: '+safe(p.viewed.join(', '))+'</p><p>Пошук: '+safe(p.searches.join(', '))+'</p>'+actions.map(a=>'<p>'+safe(a.created_at)+' · '+safe(a.action)+'</p>').join('')+'</details>'
  if (me.role==='admin') {
    html += '<h2>Управління товарами</h2><details><summary>Додати товар</summary>'+itemForm()+'</details>'
    const products = await api('search')
    products.sort((a,b)=>params.get('sort')==='stock'?a.stock-b.stock:a.name.localeCompare(b.name,'uk'))
    html += '<p>Сортувати за <a href="?sort=name">назвою</a> · <a href="?sort=stock">залишком</a></p>'
    for (const item of products) html += '<details><summary>'+safe(item.name)+'</summary>'+itemForm(item)+form('remove',hidden('id',item.id),'Вилучити з каталогу')+'</details>'
    html += '<h2>Користувачі</h2>'
    for (const u of await api('users')) html += '<article>'+safe(u.name)+' · '+safe(u.email)+' · '+safe(u.role)+(u.id===me.id?'':form('user',hidden('id',u.id)+hidden('active',u.active?0:1),u.active?'Заблокувати':'Розблокувати'))+'</article>'
  }
  return html
}
async function shop() {
  if (params.has('cart')) {
    let html = '<h1>Кошик</h1><a href="shop.html">До каталогу</a>'
    if (!me) return html+'<p>'+loginLink+'</p>'
    const items = await api('cart')
    localStorage.setItem('cart-'+me.id, JSON.stringify(items))
    if (!items.length) return html+'<p>Кошик порожній.</p>'
    let total = 0
    for (const p of items) {
      total += p.quantity*p.price
      html += '<article><h2>'+safe(p.name)+'</h2><p>'+p.price+' грн/шт. · У наявності: '+(p.active?p.stock:0)+'</p>'+form('cart',hidden('id',p.id)+input('Кількість','quantity','number',p.quantity,'min="1"'),'Оновити')+form('cart',hidden('id',p.id)+hidden('quantity',0),'Прибрати')+'</article>'
    }
    return html+'<h2>Разом: '+total+' грн</h2>'+form('checkout','','Оформити покупку')
  }
  if (params.has('id')) {
    const p = await api('product?id='+encodeURIComponent(params.get('id')))
    let html = '<a href="shop.html">До каталогу</a><h1>'+safe(p.name)+'</h1><p>'+safe(p.description)+'</p><p>'+p.price+' грн · У наявності: '+p.stock+'</p>'
    html += p.properties.map(row=>'<p>'+safe(row.property_name)+': '+safe(row.property_value)+'</p>').join('')
    html += me ? form('cart',hidden('id',p.id)+hidden('add',1)+input('Кількість','quantity','number',1,'min="1"'),'До кошика') : loginLink
    html += '<p>'+basketLink+'</p><h2>Відгуки</h2>'
    html += p.reviews.map(r=>'<article><b>'+safe(r.name)+'</b> · '+r.rating+'/5<p>'+safe(r.message)+'</p></article>').join('') || '<p>Відгуків поки немає.</p>'
    return html+(me?form('feedback',hidden('product_id',p.id)+hidden('subject',p.name)+input('Оцінка','rating','number',5,'min="1" max="5"')+message,'Залишити відгук'):'')
  }
  const query = params.get('q') || ''
  const products = await api('search?q='+encodeURIComponent(query))
  return '<h1>Товари для притулку</h1>'+basketLink+'<form class="lab-form"><label>Пошук за назвою або описом<input name="q" value="'+safe(query)+'"></label><button class="button">Знайти</button></form><div class="goods">'+(products.map(p=>'<a class="good" href="shop.html?id='+p.id+'"><h2>'+safe(p.name)+'</h2><p>'+safe(p.description)+'</p><b>'+p.price+' грн</b><p>У наявності: '+p.stock+'</p></a>').join('') || 'Нічого не знайдено.')+'</div>'
}
async function render() {
  me = await api('me')
  if (me) document.querySelectorAll('.account-link').forEach(a=>a.textContent='Мій кабінет')
  if (app) app.innerHTML = location.pathname.endsWith('shop.html') ? await shop() : await account()
}
document.addEventListener('submit',async e=>{
  const f=e.target, action=f.dataset.action
  if (!action) return
  e.preventDefault()
  const button=f.querySelector('button'), out=notice || f.querySelector('[data-form-message]')
  button.disabled=true
  try {
    const data=Object.fromEntries(new FormData(f))
    if (data.confirm !== undefined && data.password !== data.confirm) throw new Error('����� �� ���������.')
    const result=await api(action,data,action==='profile'?'PUT':'POST')
    if (action==='register') {
      history.replaceState(null,'','account.html')
      params.delete('register')
      await render()
      app.querySelector('[name=email]').value=data.email
      app.querySelector('[name=password]').focus()
      out.textContent='Акаунт створено. Увійдіть зі своїм паролем.'
    } else if (action==='logout') {
      localStorage.removeItem('cart-'+me.id)
      location.assign('account.html')
    } else {
      if (action==='cart') localStorage.setItem('cart-'+me.id,JSON.stringify(result))
      if (action==='checkout') localStorage.removeItem('cart-'+me.id)
      if (app) await render()
      else f.reset()
      out.textContent=({checkout:'Покупку оформлено.',cart:'Кошик оновлено.',feedback:'Дякуємо! Повідомлення збережено.',login:'Ви увійшли.'})[action] || 'Збережено.'
    }
  } catch(error) { out.textContent=error.message }
  finally { button.disabled=false }
})
render().catch(error=>{if(notice) notice.textContent=error.message})

