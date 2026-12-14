const test = require('node:test');
const assert = require('node:assert/strict');
const { createTransactionMiddleware } = require('../middleware/transaction');

function createHarness() {
    const calls = [];
    const client = {
        query: async (statement) => calls.push(statement),
        release: () => calls.push("release")
    };
    const middleware = createTransactionMiddleware({
        getPool: async () => ({ connect: async () => client })
    });
    const req = {};
    middleware(req, {}, () => calls.push('next'));

    return { calls, req };
}

test('middleware commits successful work at serializable isolation', async () => {
    const { calls, req } = createHarness();
    const result = await req.withTransaction(async (transaction) => {
        assert.ok(transaction);
        return 'done';
    });

    assert.equal(result, 'done');
    assert.deepEqual(calls, ['next', 'BEGIN ISOLATION LEVEL SERIALIZABLE', 'COMMIT', 'release']);
});

test('middleware rolls back failed work and preserves its error', async () => {
    const { calls, req } = createHarness();
    const failure = new Error('transaction failed');

    await assert.rejects(req.withTransaction(async () => {
        throw failure;
    }), failure);

    assert.deepEqual(calls, ['next', 'BEGIN ISOLATION LEVEL SERIALIZABLE', 'ROLLBACK', 'release']);
    assert.equal(failure.transactionPhase, 'work');
    assert.equal(failure.rollbackSucceeded, true);
});

test('middleware rejects work that is not a function', async () => {
    const { calls, req } = createHarness();

    await assert.rejects(req.withTransaction(null), TypeError);
    assert.deepEqual(calls, ['next']);
});
