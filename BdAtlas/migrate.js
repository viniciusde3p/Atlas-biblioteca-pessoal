const fs = require('node:fs/promises');
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { getPool } = require('./connections');

async function migrate() {
    const schema = await fs.readFile(path.join(__dirname, 'postgresql.sql'), 'utf8');
    const pool = getPool();
    try {
        await pool.query('BEGIN; SELECT pg_advisory_xact_lock(642591);\n' + schema + '\nCOMMIT;');
        console.log('Esquema PostgreSQL do Atlas aplicado.');
    } finally {
        await pool.end();
    }
}

migrate().catch((error) => {
    console.error('Falha ao aplicar o esquema PostgreSQL:', error.message);
    process.exitCode = 1;
});
