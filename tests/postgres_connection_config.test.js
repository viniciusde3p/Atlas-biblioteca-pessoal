const test = require('node:test');
const assert = require('node:assert/strict');
const { createPostgresConfig } = require('../BdAtlas/connections');

test('preserves local and managed PostgreSQL URLs, including TLS options', () => {
    for (const url of ['postgresql://user:pass@localhost:5432/bdatlas',
        'postgres://user:p%40ss@db.example/bdatlas?sslmode=verify-full']) {
        assert.equal(createPostgresConfig({ DATABASE_URL: url }).connectionString, url);
    }
});

test('rejects absent or incompatible database URLs', () => {
    assert.throws(() => createPostgresConfig({}), { code: 'ENOCONN' });
    assert.throws(() => createPostgresConfig({ DATABASE_URL: 'mysql://localhost/bdatlas' }), /PostgreSQL/);
    assert.throws(() => createPostgresConfig({ DATABASE_URL: 'postgres://localhost' }), /PostgreSQL/);
});
