const { Pool } = require('pg');

function createPostgresConfig(env = process.env) {
    const connectionString = env.DATABASE_URL?.trim();
    if (!connectionString) {
        throw Object.assign(new Error('DATABASE_URL precisa ser configurada.'), { code: 'ENOCONN' });
    }
    let url;
    try { url = new URL(connectionString); } catch {
        throw new Error('DATABASE_URL inválida.');
    }
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || url.pathname.length < 2) {
        throw new Error('DATABASE_URL deve apontar para um banco PostgreSQL.');
    }
    return { connectionString, connectionTimeoutMillis: 5000 };
}

let pool;
function getPool() {
    if (!pool) {
        pool = new Pool(createPostgresConfig());
        pool.on('error', (error) => console.error('[PostgreSQL] Falha em conexão ociosa:', error.message));
    }
    return pool;
}

module.exports = { getPool, createPostgresConfig };
