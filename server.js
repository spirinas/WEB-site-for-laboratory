const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const envFile = path.join(__dirname, '.env')
if (fs.existsSync(envFile)) process.loadEnvFile(envFile)
const db = require('./db')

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
async function api(client, route, method, q, b, req, res) {
  const run = (sql, ...args) => client.query(sql, args)
  const all = async (sql, ...args) => (await run(sql, ...args)).rows
  const one = async (sql, ...args) => (await all(sql, ...args))[0]
  const log = (id, action) => run('INSERT INTO user_actions(user_id,action) VALUES ($1,$2)', id, action)
  async function cart(id) {
    return await all('SELECT p.id,p.name,p.price,p.stock,p.active,c.quantity FROM cart c JOIN products p ON p.id=c.product_id WHERE c.user_id=$1 ORDER BY p.id', id)
  }
  async function product(id) {
    const p = await one('SELECT * FROM products WHERE id=$1 AND active=1', id)
    check(p, 'Товар недоступний.', 404)
    return p
  }
  async function history(session, column, value) {
    if (!session || !value) return
    const list = JSON.parse(session[column]).filter(item => item !== value)
    await run('UPDATE sessions SET ' + column + '=$1 WHERE token=$2', JSON.stringify([...list, value].slice(-5)), session.token)
  }
  const token = (req.headers.cookie || '').match(/(?:^|; *)sid=([a-f0-9]{64})(?:;|$)/)?.[1] || ''
  const s = await one('SELECT * FROM sessions WHERE token=$1 AND expires>$2', token, Date.now())
  const u = s && await one('SELECT id,name,email,role FROM users WHERE id=$1 AND active=1', s.user_id)
  const key = method + ' ' + route
  if (u && (key === 'POST /cart' || key === 'POST /checkout')) {
    await one('SELECT id FROM users WHERE id=$1 FOR UPDATE', u.id)
  }
  if (key === 'GET /me') return u || null
  if (key === 'POST /register') {
    const name = field(b.name, 2, 80), address = email(b.email)
    check(b.terms === 'on', 'Потрібна згода на обробку даних.')
    check(!await one('SELECT id FROM users WHERE email=$1', address), 'Цей email уже зареєстровано.', 409)
    await run('INSERT INTO users(name,email,password_hash) VALUES ($1,$2,$3)', name, address, passwordFields(b))
    return {}
  }
  if (key === 'POST /login') {
    const user = await one('SELECT * FROM users WHERE email=$1 AND active=1', email(b.email))
    check(matches(user, b.password), 'Неправильний email або пароль.', 401)
    const sid = crypto.randomBytes(32).toString('hex')
    await run('DELETE FROM sessions WHERE token=$1 OR expires<=$2', token, Date.now())
    await run('INSERT INTO sessions(token,user_id,expires) VALUES ($1,$2,$3)', sid, user.id, Date.now()+86400000)
    res.setHeader('Set-Cookie','sid='+sid+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400')
    await run('UPDATE users SET last_login=CURRENT_TIMESTAMP WHERE id=$1', user.id)
    await log(user.id,'Вхід')
    return {}
  }
  if (key === 'GET /search') {
    const query = (q.get('q') || '').trim().slice(0,200).toLowerCase()
    await history(s, 'searches', query)
    return (await all('SELECT * FROM products WHERE active=1 ORDER BY id')).filter(p => (p.name+' '+p.description).toLowerCase().includes(query))
  }
  if (key === 'GET /product') {
    const p = await product(number(q.get('id'),1))
    await history(s,'viewed',p.name)
    p.properties = await all('SELECT property_name,property_value FROM product_properties WHERE product_id=$1',p.id)
    p.reviews = await all('SELECT name,message,rating,created_at FROM feedback WHERE product_id=$1 ORDER BY id DESC', p.id)
    return p
  }
  if (key === 'POST /feedback') {
    const pid = b.product_id ? number(b.product_id,1) : null
    if (pid) { check(u,'Увійдіть, щоб залишити відгук.',401); await product(pid) }
    else check(b.privacy === 'on','Потрібна згода на обробку даних.')
    await run('INSERT INTO feedback(user_id,product_id,name,email,subject,message,rating) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      u?.id || null,pid,u?.name || field(b.name),u?.email || email(b.email),field(b.subject),field(b.message,5,2000),pid ? number(b.rating,1,5) : null)
    if (u) await log(u.id,'Надіслано повідомлення')
    return {}
  }
  check(u,'Спочатку увійдіть до акаунта.',401)
  if (key === 'POST /logout') {
    await run('DELETE FROM sessions WHERE token=$1',token)
    res.setHeader('Set-Cookie','sid=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0')
    await log(u.id,'Вихід')
  } else if (key === 'GET /profile') {
    return {...u, orders:await all('SELECT o.id,o.created_at,o.total,i.name,i.price,i.quantity FROM orders o JOIN order_items i ON i.order_id=o.id WHERE user_id=$1 ORDER BY o.id DESC',u.id),viewed:JSON.parse(s.viewed), searches:JSON.parse(s.searches)}
  } else if (key === 'PUT /profile') {
    const address = email(b.email)
    check(!await one('SELECT id FROM users WHERE email=$1 AND id<>$2',address,u.id),'Цей email уже зайнято.')
    await run('UPDATE users SET name=$1,email=$2 WHERE id=$3',field(b.name,2,80),address,u.id)
    await log(u.id,'Оновлення профілю')
  } else if (key === 'POST /password') {
    check(matches(await one('SELECT password_hash FROM users WHERE id=$1',u.id),b.old),'Неправильний старий пароль.')
    await run('UPDATE users SET password_hash=$1 WHERE id=$2',passwordFields(b),u.id)
    await run('DELETE FROM sessions WHERE user_id=$1 AND token<>$2',u.id,token)
    await log(u.id,'Зміна пароля')
  } else if (key === 'GET /actions') return await all('SELECT * FROM user_actions WHERE user_id=$1 ORDER BY id DESC',u.id)
  else if (key === 'GET /feedback') {
    const sql = 'SELECT f.*,p.name AS product FROM feedback f LEFT JOIN products p ON p.id=f.product_id'
    return u.role === 'admin' ? await all(sql+' ORDER BY f.id DESC') : await all(sql+' WHERE f.user_id=$1 ORDER BY f.id DESC',u.id)
  } else if (key === 'GET /cart') return await cart(u.id)
  else if (key === 'POST /cart') {
    const id = number(b.id,1)
    let qty = number(b.quantity,0)
    if (b.add) qty += (await one('SELECT quantity FROM cart WHERE product_id=$1 AND user_id=$2',id,u.id))?.quantity || 0
    if (qty) {
      const p = await product(id)
      check(qty <= p.stock,'У наявності лише '+p.stock+' шт.',409)
      await run('INSERT INTO cart VALUES ($1,$2,$3) ON CONFLICT(user_id,product_id) DO UPDATE SET quantity=excluded.quantity',u.id,id,qty)
    } else await run('DELETE FROM cart WHERE user_id=$1 AND product_id=$2',u.id,id)
    return await cart(u.id)
  } else if (key === 'POST /checkout') {
    const items = await cart(u.id)
    check(items.length,'Кошик порожній.')
    const total = items.reduce((sum,p) => sum+p.quantity*p.price,0)
    const order = (await one('INSERT INTO orders(user_id,total) VALUES ($1,$2) RETURNING id',u.id,total)).id
    for (const p of items) {
      check((await run('UPDATE products SET stock=stock-$1 WHERE id=$2 AND active=1 AND stock>=$3',p.quantity,p.id,p.quantity)).rowCount,'Недостатній залишок: '+p.name,409)
      await run('INSERT INTO order_items VALUES ($1,$2,$3,$4,$5)',order,p.id,p.name,p.quantity,p.price)
    }
    await run('DELETE FROM cart WHERE user_id=$1',u.id)
    await log(u.id,'Оформлення замовлення')
  } else {
    check(u.role === 'admin','Доступ лише для адміністратора.',403)
    if (key === 'GET /users') return await all('SELECT id,name,email,role,active FROM users')
    if (key === 'POST /user') {
      check(number(b.id,1)!==u.id,'Власний акаунт змінити неможливо.')
      await run('UPDATE users SET active=$1 WHERE id=$2',number(b.active,0,1),b.id)
      await run('DELETE FROM sessions WHERE user_id=$1',b.id)
    } else if (key === 'POST /moderate') await run('DELETE FROM feedback WHERE id=$1',number(b.id,1))
    else if (key === 'POST /remove') await run('UPDATE products SET active=0 WHERE id=$1',number(b.id,1))
    else if (key === 'POST /save') {
      const values = [field(b.name), field(b.description), number(b.price,1), number(b.stock,0)]
      if (b.id) await run('UPDATE products SET name=$1,description=$2,price=$3,stock=$4 WHERE id=$5',...values,number(b.id,1))
      else await run('INSERT INTO products(name,description,price,stock) VALUES ($1,$2,$3,$4)',...values)
    } else check(false,'Сторінку не знайдено.',404)
  }
  return {}
}
async function start() {
  await db.init()
  if (process.argv[2] === 'admin') {
    const result = await db.pool.query("UPDATE users SET role='admin' WHERE email=$1",[email(process.argv[3])])
    console.log(result.rowCount ? 'Права адміністратора надано.' : 'Спочатку зареєструйте цей email.')
    await db.pool.end()
    return
  }
  http.createServer(async (req,res) => {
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
        res.end(JSON.stringify(await db.transaction(client => api(client,url.pathname.slice(4),req.method,url.searchParams,body,req,res))))
      } else {
        const file = url.pathname === '/' ? '/index.html' : url.pathname
        check(/^\/(index|about|cabinet|search|shop|account|privacy)\.html$|^\/(css|js|images)\/[\w.-]+$/.test(file),'Не знайдено.',404)
        const types = {'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.png':'image/png'}
        const data = fs.readFileSync(path.join(__dirname,file))
        res.setHeader('Content-Type',types[path.extname(file)])
        res.end(data)
      }
    } catch (error) {
      if (error.code === '23505') { error.status = 409; error.message = 'Запис уже існує.' }
      res.statusCode = error.status || (error.code === 'ENOENT' ? 404 : 500)
      if (res.statusCode === 500) console.error(error)
      res.end(JSON.stringify({error:error.status ? error.message : 'Помилка сервера.'}))
    }
  }).listen(Number(process.env.PORT || 3000),'127.0.0.1',() => console.log('Paw of Hope: http://127.0.0.1:'+(process.env.PORT || 3000)))

}

start().catch(async error => {
  console.error('PostgreSQL:', error.message)
  await db.pool.end()
  process.exitCode = 1
})
