CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP, password_hash TEXT NOT NULL, role TEXT DEFAULT 'user', last_login TIMESTAMPTZ, active INTEGER DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY, user_id INTEGER REFERENCES users, expires BIGINT, viewed TEXT DEFAULT '[]', searches TEXT DEFAULT '[]'
  );
  CREATE TABLE IF NOT EXISTS categories (
    id SERIAL PRIMARY KEY, name TEXT UNIQUE NOT NULL, alias TEXT UNIQUE NOT NULL
  );
  CREATE TABLE IF NOT EXISTS products (
    id SERIAL PRIMARY KEY, name TEXT NOT NULL, description TEXT, price INTEGER CHECK(price > 0),
    category_id INTEGER REFERENCES categories, manufacturer_id INTEGER, alias TEXT, short_description TEXT,
    image TEXT, meta_keywords TEXT, meta_description TEXT, meta_title TEXT,
    available BOOLEAN GENERATED ALWAYS AS (active=1 AND stock>0) STORED,
    stock INTEGER CHECK(stock >= 0), active INTEGER DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS product_properties (
    id SERIAL PRIMARY KEY, product_id INTEGER REFERENCES products ON DELETE CASCADE,
    property_name TEXT, property_value TEXT, property_price INTEGER DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS product_images (
    id SERIAL PRIMARY KEY, product_id INTEGER REFERENCES products ON DELETE CASCADE, image TEXT, title TEXT
  );
  CREATE TABLE IF NOT EXISTS cart (
    user_id INTEGER REFERENCES users, product_id INTEGER REFERENCES products,
    quantity INTEGER CHECK(quantity > 0), PRIMARY KEY(user_id, product_id)
  );
  CREATE TABLE IF NOT EXISTS orders (
    id SERIAL PRIMARY KEY, user_id INTEGER REFERENCES users, total BIGINT, created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS order_items (
    order_id INTEGER REFERENCES orders, product_id INTEGER REFERENCES products, name TEXT, quantity INTEGER, price INTEGER
  );
  CREATE TABLE IF NOT EXISTS feedback (
    id SERIAL PRIMARY KEY, user_id INTEGER REFERENCES users, product_id INTEGER REFERENCES products,
    name TEXT, email TEXT, subject TEXT, message TEXT, rating INTEGER CHECK(rating BETWEEN 1 AND 5), status TEXT DEFAULT 'new', created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS user_actions (
    id SERIAL PRIMARY KEY, user_id INTEGER REFERENCES users, action TEXT, created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
  );
DO $$
DECLARE
  food_id integer;
  supplies_id integer;
  item_id integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM products) THEN
    INSERT INTO categories(name,alias) VALUES ('Харчування','food') RETURNING id INTO food_id;
    INSERT INTO categories(name,alias) VALUES ('Приладдя','supplies') RETURNING id INTO supplies_id;
    INSERT INTO products(name,description,price,stock,category_id)
      VALUES ('Корм для котів','Пакунок сухого корму, 1 кг.',160,5,food_id) RETURNING id INTO item_id;
    INSERT INTO product_properties(product_id,property_name,property_value) VALUES (item_id,'Вага','1 кг');
    INSERT INTO products(name,description,price,stock,category_id)
      VALUES ('Миска','Металева миска для води та корму.',95,8,supplies_id) RETURNING id INTO item_id;
    INSERT INTO product_properties(product_id,property_name,property_value) VALUES (item_id,'Матеріал','Метал');
    INSERT INTO products(name,description,price,stock,category_id)
      VALUES ('Плед','М’який плед для тварин притулку.',240,3,supplies_id) RETURNING id INTO item_id;
    INSERT INTO product_properties(product_id,property_name,property_value) VALUES (item_id,'Призначення','Для відпочинку');
  END IF;
END $$;
