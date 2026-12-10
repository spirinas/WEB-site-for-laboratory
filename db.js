const { DatabaseSync } = require('node:sqlite')
const { mkdirSync } = require('node:fs')
const path = require('node:path')

const folder = process.env.PAW_DATA || path.join(__dirname, 'data')
mkdirSync(folder, { recursive: true })
const db = new DatabaseSync(path.join(folder, 'shelter.sqlite'))
db.exec(`
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP, password_hash TEXT NOT NULL, role TEXT DEFAULT 'user', last_login TEXT, active INTEGER DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY, user_id INTEGER REFERENCES users, expires INTEGER, viewed TEXT DEFAULT '[]', searches TEXT DEFAULT '[]'
  );
  CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, alias TEXT UNIQUE NOT NULL
  );
  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, description TEXT, price INTEGER CHECK(price > 0),
    category_id INTEGER REFERENCES categories, manufacturer_id INTEGER, alias TEXT, short_description TEXT,
    image TEXT, meta_keywords TEXT, meta_description TEXT, meta_title TEXT,
    available INTEGER GENERATED ALWAYS AS (active=1 AND stock>0) VIRTUAL,
    stock INTEGER CHECK(stock >= 0), active INTEGER DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS product_properties (
    id INTEGER PRIMARY KEY, product_id INTEGER REFERENCES products ON DELETE CASCADE,
    property_name TEXT, property_value TEXT, property_price INTEGER DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS product_images (
    id INTEGER PRIMARY KEY, product_id INTEGER REFERENCES products ON DELETE CASCADE, image TEXT, title TEXT
  );
  CREATE TABLE IF NOT EXISTS cart (
    user_id INTEGER REFERENCES users, product_id INTEGER REFERENCES products,
    quantity INTEGER CHECK(quantity > 0), PRIMARY KEY(user_id, product_id)
  );
  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users, total INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS order_items (
    order_id INTEGER REFERENCES orders, product_id INTEGER REFERENCES products, name TEXT, quantity INTEGER, price INTEGER
  );
  CREATE TABLE IF NOT EXISTS feedback (
    id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users, product_id INTEGER REFERENCES products,
    name TEXT, email TEXT, subject TEXT, message TEXT, rating INTEGER CHECK(rating BETWEEN 1 AND 5), status TEXT DEFAULT 'new', created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS user_actions (
    id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users, action TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
`)
if (!db.prepare('SELECT id FROM products LIMIT 1').get()) {
  db.exec("INSERT INTO categories(name,alias) VALUES ('Харчування','food'),('Приладдя','supplies')")
  const add = db.prepare('INSERT INTO products(name, description, price, stock) VALUES (?,?,?,?)')
  add.run('РљРѕСЂРј РґР»СЏ РєРѕС‚С–РІ', 'РџР°РєСѓРЅРѕРє СЃСѓС…РѕРіРѕ РєРѕСЂРјСѓ, 1 РєРі.', 160, 5)
  add.run('РњРёСЃРєР°', 'РњРµС‚Р°Р»РµРІР° РјРёСЃРєР° РґР»СЏ РІРѕРґРё С‚Р° РєРѕСЂРјСѓ.', 95, 8)
  add.run('РџР»РµРґ', 'РњвЂ™СЏРєРёР№ РїР»РµРґ РґР»СЏ С‚РІР°СЂРёРЅ РїСЂРёС‚СѓР»РєСѓ.', 240, 3)
  db.exec(`
    UPDATE products SET category_id=CASE WHEN id=1 THEN 1 ELSE 2 END;
    INSERT INTO product_properties(product_id,property_name,property_value) VALUES
      (1,'Вага','1 кг'),(2,'Матеріал','Метал'),(3,'Призначення','Для відпочинку');
  `)
}
module.exports = db
