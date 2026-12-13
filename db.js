import { DatabaseSync } from 'node:sqlite';

// DATA_DIR är webbhotellets mapp som finns kvar mellan omstarter. Där ligger databasen och galleriet.
export const defaultDbFile = () => process.env.DB_FILE || (process.env.DATA_DIR ? `${process.env.DATA_DIR.replace(/\/$/, '')}/barber.db` : 'barber.db');

export function openDb(file = defaultDbFile()) {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS services (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      duration_min INTEGER NOT NULL,
      price_sek INTEGER NOT NULL,
      active INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS barbers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1
    );
    -- weekday: 0 = måndag ... 6 = söndag
    CREATE TABLE IF NOT EXISTS hours (
      weekday INTEGER PRIMARY KEY,
      open_min INTEGER NOT NULL,
      close_min INTEGER NOT NULL,
      closed INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      service_id INTEGER NOT NULL REFERENCES services(id),
      barber_id INTEGER NOT NULL REFERENCES barbers(id),
      date TEXT NOT NULL,
      start_min INTEGER NOT NULL,
      end_min INTEGER NOT NULL,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT,
      status TEXT NOT NULL DEFAULT 'confirmed',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_bookings_day ON bookings(date, barber_id, status);
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `);

  const cols = db.prepare('PRAGMA table_info(bookings)').all().map((c) => c.name);
  if (!cols.includes('expires_at')) db.exec('ALTER TABLE bookings ADD COLUMN expires_at INTEGER');
  if (!cols.includes('token')) db.exec('ALTER TABLE bookings ADD COLUMN token TEXT');
  if (!cols.includes('stripe_session')) db.exec('ALTER TABLE bookings ADD COLUMN stripe_session TEXT');
  if (!cols.includes('payment')) db.exec("ALTER TABLE bookings ADD COLUMN payment TEXT NOT NULL DEFAULT 'salong'");   // salong, swish eller kort
  if (!cols.includes('paid')) db.exec('ALTER TABLE bookings ADD COLUMN paid INTEGER NOT NULL DEFAULT 0');
  if (!cols.includes('due_sek')) db.exec('ALTER TABLE bookings ADD COLUMN due_sek INTEGER');   // det som betalas vid bokningen: hela priset eller depositionen

  const scols = db.prepare('PRAGMA table_info(services)').all().map((c) => c.name);
  if (!scols.includes('note')) db.exec("ALTER TABLE services ADD COLUMN note TEXT NOT NULL DEFAULT ''");
  if (!scols.includes('weekdays_only')) db.exec('ALTER TABLE services ADD COLUMN weekdays_only INTEGER NOT NULL DEFAULT 0');
  if (!scols.includes('from_min')) db.exec('ALTER TABLE services ADD COLUMN from_min INTEGER');
  if (!scols.includes('to_min')) db.exec('ALTER TABLE services ADD COLUMN to_min INTEGER');

  if (db.prepare('SELECT COUNT(*) c FROM services').get().c === 0) {
    // Priser från linerobarbershop.se. Tiderna i minuter är antaganden som ägaren ändrar i admin.
    const s = db.prepare('INSERT INTO services (name, duration_min, price_sek, note, weekdays_only, from_min, to_min) VALUES (?,?,?,?,?,?,?)');
    s.run('Herrklippning', 30, 200, 'Klassiskt, skin fade eller taper.', 0, null, null);
    s.run('Hår och skägg', 45, 250, 'Klippning och skäggtrimning i samma besök.', 0, null, null);
    s.run('Skäggtrimning', 20, 160, 'Linjer, konturer och längd.', 0, null, null);
    s.run('Barnklippning', 30, 180, 'Barn upp till 10 år.', 0, null, null);
    s.run('Pensionär', 30, 170, 'Vardagar mellan 10 och 13.', 1, 10 * 60, 13 * 60);
    // Namnen är platshållare: byt till barberarnas namn i admin, då får kunden välja barberare.
    const b = db.prepare('INSERT INTO barbers (name) VALUES (?)');
    b.run('Stol 1');
    b.run('Stol 2');
    // Öppettider enligt salongens Instagram: alla dagar 10–19.
    const h = db.prepare('INSERT INTO hours (weekday, open_min, close_min, closed) VALUES (?,?,?,?)');
    for (let wd = 0; wd < 7; wd++) h.run(wd, 10 * 60, 19 * 60, 0);
  }
  return db;
}
