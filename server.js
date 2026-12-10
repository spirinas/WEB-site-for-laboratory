const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const db = require('./db')

const one = (sql, ...args) => db.prepare(sql).get(...args)
const all = (sql, ...args) => db.prepare(sql).all(...args)
const run = (sql, ...args) => db.prepare(sql).run(...args)
const log = (id, action) => run('INSERT INTO user_actions(user_id,action) VALUES (?,?)', id, action)
function check(ok, message, status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status })
}
function field(value, min = 1, max = 250) {
  check(typeof value === 'string', 'Заповніть усі поля.')
  value = value.trim()
  check(value.length >= min && value.length <= max, 'Перевірте довжину поля.')
  return value
}
function email(value) {
  value = field(value).toLowerCase()
  check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), 'Перевірте email.')
  return value
}
function number(value, min, max = 1000000) {
  check(typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value)), 'Введіть ціле число.')
  value = Number(value)
  check(Number.isSafeInteger(value) && value >= min && value <= max, 'Перевірте число.')
  return value
}
function hash(password, salt = crypto.randomBytes(16).toString('hex')) {
  return salt + ':' + crypto.scryptSync(password, salt, 64).toString('hex')
}
function passwordFields(b) {
  check(typeof b.password === 'string' && b.password.length >= 8 && b.password.length <= 128, 'Пароль має містити 8–128 символів.')
  check(b.password === b.confirm, 'Паролі не збігаються.')
  return hash(b.password)
}
function matches(user, password) {
  return user && typeof password === 'string' && password.length <= 128 &&
    crypto.timingSafeEqual(Buffer.from(user.password_hash), Buffer.from(hash(password, user.password_hash.split(':')[0])))
}
function cart(id) {
  return all('SELECT p.id,p.name,p.price,p.stock,p.active,c.quantity FROM cart c JOIN products p ON p.id=c.product_id WHERE c.user_id=?', id)
}
function product(id) {
  const p = one('SELECT * FROM products WHERE id=? AND active=1', id)
  check(p, 'Товар недоступний.', 404)
  return p
}
function history(session, column, value) {
  if (!session || !value) return
  const list = JSON.parse(session[column]).filter(item => item !== value)
  run('UPDATE sessions SET ' + column + '=? WHERE token=?', JSON.stringify([...list, value].slice(-5)), session.token)
}
function api(route, method, q, b, req, res) {
  const token = (req.headers.cookie || '').match(/(?:^|; *)sid=([a-f0-9]{64})(?:;|$)/)?.[1] || ''
  const s = one('SELECT * FROM sessions WHERE token=? AND expires>?', token, Date.now())
  const u = s && one('SELECT id,name,email,role FROM users WHERE id=? AND active=1', s.user_id)
  const key = method + ' ' + route
  if (key === 'GET /me') return u || null
  if (key === 'POST /register') {
    const name = field(b.name, 2, 80), address = email(b.email)
    check(b.terms === 'on', 'Потрібна згода на обробку даних.')
    check(!one('SELECT id FROM users WHERE email=?', address), 'Цей email уже зареєстровано.', 409)
    run('INSERT INTO users(name,email,password_hash) VALUES (?,?,?)', name, address, passwordFields(b))
    return {}
  }
  if (key === 'POST /login') {
    const user = one('SELECT * FROM users WHERE email=? AND active=1', email(b.email))
    check(matches(user, b.password), 'Неправильний email або пароль.', 401)
    const sid = crypto.randomBytes(32).toString('hex')
    run('DELETE FROM sessions WHERE token=? OR expires<=?', token, Date.now())
    run('INSERT INTO sessions(token,user_id,expires) VALUES (?,?,?)', sid, user.id, Date.now()+86400000)
    res.setHeader('Set-Cookie','sid='+sid+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400')
    run('UPDATE users SET last_login=CURRENT_TIMESTAMP WHERE id=?', user.id)
    log(user.id,'Вхід')
    return {}
  }
  if (key === 'GET /search') {
    const query = (q.get('q') || '').trim().slice(0,200).toLowerCase()
    history(s, 'searches', query)
    return all('SELECT * FROM products WHERE active=1').filter(p => (p.name+' '+p.description).toLowerCase().includes(query))
  }
  if (key === 'GET /product') {
    const p = product(number(q.get('id'),1))
    history(s,'viewed',p.name)
    p.properties = all('SELECT property_name,property_value FROM product_properties WHERE product_id=?',p.id)
    p.reviews = all('SELECT name,message,rating,created_at FROM feedback WHERE product_id=? ORDER BY id DESC', p.id)
    return p
  }
  if (key === 'POST /feedback') {
    const pid = b.product_id ? number(b.product_id,1) : null
    if (pid) { check(u,'Увійдіть, щоб залишити відгук.',401); product(pid) }
    else check(b.privacy === 'on','Потрібна згода на обробку даних.')
    run('INSERT INTO feedback(user_id,product_id,name,email,subject,message,rating) VALUES (?,?,?,?,?,?,?)',
      u?.id || null,pid,u?.name || field(b.name),u?.email || email(b.email),field(b.subject),field(b.message,5,2000),pid ? number(b.rating,1,5) : null)
    if (u) log(u.id,'Надіслано повідомлення')
    return {}
  }
  check(u,'Спочатку увійдіть до акаунта.',401)
  if (key === 'POST /logout') {
    run('DELETE FROM sessions WHERE token=?',token)
    res.setHeader('Set-Cookie','sid=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0')
    log(u.id,'Вихід')
  } else if (key === 'GET /profile') {
    return {...u, orders:all('SELECT o.id,o.created_at,o.total,i.name,i.price,i.quantity FROM orders o JOIN order_items i ON i.order_id=o.id WHERE user_id=? ORDER BY o.id DESC',u.id),viewed:JSON.parse(s.viewed), searches:JSON.parse(s.searches)}
  } else if (key === 'PUT /profile') {
    const address = email(b.email)
    check(!one('SELECT id FROM users WHERE email=? AND id<>?',address,u.id),'Цей email уже зайнято.')
    run('UPDATE users SET name=?,email=? WHERE id=?',field(b.name,2,80),address,u.id)
    log(u.id,'Оновлення профілю')
  } else if (key === 'POST /password') {
    check(matches(one('SELECT password_hash FROM users WHERE id=?',u.id),b.old),'Неправильний старий пароль.')
    run('UPDATE users SET password_hash=? WHERE id=?',passwordFields(b),u.id)
    run('DELETE FROM sessions WHERE user_id=? AND token<>?',u.id,token)
    log(u.id,'Зміна пароля')
  } else if (key === 'GET /actions') return all('SELECT * FROM user_actions WHERE user_id=? ORDER BY id DESC',u.id)
  else if (key === 'GET /feedback') {
    const sql = 'SELECT f.*,p.name AS product FROM feedback f LEFT JOIN products p ON p.id=f.product_id'
    return u.role === 'admin' ? all(sql+' ORDER BY f.id DESC') : all(sql+' WHERE f.user_id=? ORDER BY f.id DESC',u.id)
  } else if (key === 'GET /cart') return cart(u.id)
  else if (key === 'POST /cart') {
    const id = number(b.id,1)
    let qty = number(b.quantity,0)
    if (b.add) qty += one('SELECT quantity FROM cart WHERE product_id=? AND user_id=?',id,u.id)?.quantity || 0
    if (qty) {
      const p = product(id)
      check(qty <= p.stock,'У наявності лише '+p.stock+' шт.',409)
      run('INSERT INTO cart VALUES (?,?,?) ON CONFLICT(user_id,product_id) DO UPDATE SET quantity=excluded.quantity',u.id,id,qty)
    } else run('DELETE FROM cart WHERE user_id=? AND product_id=?',u.id,id)
    return cart(u.id)
  } else if (key === 'POST /checkout') {
    db.exec('BEGIN IMMEDIATE')
    try {
      const items = cart(u.id)
      check(items.length,'Кошик порожній.')
      const total = items.reduce((sum,p) => sum+p.quantity*p.price,0)
      const order = run('INSERT INTO orders(user_id,total) VALUES (?,?)',u.id,total).lastInsertRowid
      for (const p of items) {
        check(run('UPDATE products SET stock=stock-? WHERE id=? AND active=1 AND stock>=?',p.quantity,p.id,p.quantity).changes,'Недостатній залишок: '+p.name,409)
        run('INSERT INTO order_items VALUES (?,?,?,?,?)',order,p.id,p.name,p.quantity,p.price)
      }
      run('DELETE FROM cart WHERE user_id=?',u.id)
      log(u.id,'Оформлення замовлення')
      db.exec('COMMIT')
    } catch (error) { db.exec('ROLLBACK'); throw error }
  } else {
    check(u.role === 'admin','Доступ лише для адміністратора.',403)
    if (key === 'GET /users') return all('SELECT id,name,email,role,active FROM users')
    if (key === 'POST /user') {
      check(number(b.id,1)!==u.id,'Власний акаунт змінити неможливо.')
      run('UPDATE users SET active=? WHERE id=?',number(b.active,0,1),b.id)
      run('DELETE FROM sessions WHERE user_id=?',b.id)
    } else if (key === 'POST /moderate') run('DELETE FROM feedback WHERE id=?',number(b.id,1))
    else if (key === 'POST /remove') run('UPDATE products SET active=0 WHERE id=?',number(b.id,1))
    else if (key === 'POST /save') {
      const values = [field(b.name), field(b.description), number(b.price,1), number(b.stock,0)]
      if (b.id) run('UPDATE products SET name=?,description=?,price=?,stock=? WHERE id=?',...values,number(b.id,1))
      else run('INSERT INTO products(name,description,price,stock) VALUES (?,?,?,?)',...values)
    } else check(false,'Сторінку не знайдено.',404)
  }
  return {}
}
if (process.argv[2] === 'admin') {
  const result = run("UPDATE users SET role='admin' WHERE email=?",email(process.argv[3]))
  console.log(result.changes ? 'Права адміністратора надано.' : 'Спочатку зареєструйте цей email.')
} else http.createServer(async (req,res) => {
  try {
    const url = new URL(req.url,'http://localhost')
    if (url.pathname.startsWith('/api/')) {
      res.setHeader('Content-Type','application/json; charset=utf-8')
      res.setHeader('Cache-Control','no-store')
      let body = {}
      if (req.method !== 'GET') {
        check(req.headers['content-type']?.startsWith('application/json'),'Потрібен JSON.',415)
        let raw = ''
        req.setEncoding('utf8')
        for await (const part of req) { raw += part; check(raw.length <= 16000,'Завеликий запит.',413) }
        try { body = JSON.parse(raw) } catch { check(false,'Некоректний JSON.') }
        check(body && typeof body === 'object','Некоректні дані.')
      }
      res.end(JSON.stringify(api(url.pathname.slice(4),req.method,url.searchParams,body,req,res)))
    } else {
      const file = url.pathname === '/' ? '/index.html' : url.pathname
      check(/^\/(index|about|cabinet|search|shop|account|privacy)\.html$|^\/(css|js|images)\/[\w.-]+$/.test(file),'Не знайдено.',404)
      const types = {'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.png':'image/png'}
      const data = fs.readFileSync(path.join(__dirname,file))
      res.setHeader('Content-Type',types[path.extname(file)])
      res.end(data)
    }
  } catch (error) {
    res.statusCode = error.status || (error.code === 'ENOENT' ? 404 : 500)
    if (res.statusCode === 500) console.error(error)
    res.end(JSON.stringify({error:error.status ? error.message : 'Помилка сервера.'}))
  }
}).listen(Number(process.env.PORT || 3000),'127.0.0.1',() => console.log('Paw of Hope: http://127.0.0.1:'+(process.env.PORT || 3000)))
