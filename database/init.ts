import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { Pool } from 'pg';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function runDatabaseSetup() {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    console.error('❌ ERROR: DATABASE_URL environment variable is not set.');
    console.error('Please configure DATABASE_URL in your .env file or hosting secrets.');
    process.exit(1);
  }

  const sslMode = (process.env.PGSSLMODE || 'prefer').toLowerCase();
  const ssl =
    sslMode === 'disable' || databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1')
      ? false
      : { rejectUnauthorized: false };

  const pool = new Pool({
    connectionString: databaseUrl,
    ssl,
  });

  const schemaOnly = process.argv.includes('--schema-only');
  const files = schemaOnly
    ? ['schema.sql', 'views.sql', 'functions.sql', 'triggers.sql']
    : ['schema.sql', 'views.sql', 'functions.sql', 'triggers.sql', 'seed.sql'];

  const client = await pool.connect();
  try {
    console.log('Connected to PostgreSQL. Running BloodLink SQL scripts...');
    for (const file of files) {
      const sqlPath = path.join(__dirname, file);
      const sql = fs.readFileSync(sqlPath, 'utf8');
      console.log(`→ Executing database/${file}...`);
      await client.query(sql);
      console.log(`✓ Completed database/${file}`);
    }
    console.log('✅ BloodLink PostgreSQL database setup completed successfully.');
  } catch (error) {
    console.error('❌ Database setup failed:', error);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

runDatabaseSetup();
