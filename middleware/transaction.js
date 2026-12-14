function createTransactionMiddleware(database) {
    const connection = database || require('../BdAtlas/connections');

    return function transactionMiddleware(req, res, next) {
        let transactionInProgress = false;

        req.withTransaction = async (work) => {
            if (typeof work !== 'function') {
                throw new TypeError('A transação exige uma função de trabalho.');
            }
            if (transactionInProgress) {
                throw new Error('Já existe uma transação ativa nesta requisição.');
            }

            transactionInProgress = true;
            let transaction;
            let transactionStarted = false;
            let releaseError;
            let transactionPhase = 'connect';

            try {
                const pool = await connection.getPool();
                transaction = await pool.connect();
                transactionPhase = 'begin';
                await transaction.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
                transactionStarted = true;

                transactionPhase = 'work';
                const result = await work(transaction);
                transactionPhase = 'commit';
                await transaction.query('COMMIT');
                transactionStarted = false;
                return result;
            } catch (error) {
                if (error && typeof error === 'object') {
                    error.transactionPhase = transactionPhase;
                }
                if (transactionStarted) {
                    try {
                        await transaction.query('ROLLBACK');
                        if (error && typeof error === 'object') {
                            error.rollbackSucceeded = true;
                        }
                    } catch (rollbackError) {
                        releaseError = rollbackError;
                        if (error && typeof error === 'object') {
                            error.rollbackSucceeded = false;
                        }
                        console.error('[Database] Erro ao reverter transação:', rollbackError);
                    }
                }
                if (transactionPhase === 'begin') releaseError = error;
                throw error;
            } finally {
                transaction?.release(releaseError);
                transactionInProgress = false;
            }
        };

        next();
    };
}

let defaultMiddleware;
function transactionMiddleware(req, res, next) {
    if (!defaultMiddleware) {
        defaultMiddleware = createTransactionMiddleware();
    }
    return defaultMiddleware(req, res, next);
}

module.exports = transactionMiddleware;
module.exports.createTransactionMiddleware = createTransactionMiddleware;

