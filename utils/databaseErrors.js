const CONNECTION_ERROR_CODES = new Set([
    'ECONNREFUSED',
    'ECONNRESET',
    'ETIMEDOUT',
    'ESOCKET',
    'ETIMEOUT',
    'ENOCONN',
    'ENOTOPEN',
    'ECONNCLOSED',
    'ELOGIN'
]);

function isDatabaseUnavailable(error) {
    if (process.env.NODE_ENV === 'production') return false;
    let current = error;
    const inspected = new Set();

    while (current && !inspected.has(current)) {
        inspected.add(current);
        if (CONNECTION_ERROR_CODES.has(current.code) || /^(08...|28...|3D000|57P0[123]|42P01)$/.test(current.code || '')) {
            return true;
        }
        current = current.originalError || current.cause;
    }

    return false;
}

function canSafelyFallbackWrite(error) {
    if (!isDatabaseUnavailable(error)) return false;
    if (error.transactionPhase === 'connect' || error.transactionPhase === 'begin') return true;
    return error.transactionPhase === 'work' && error.rollbackSucceeded === true;
}

module.exports = { isDatabaseUnavailable, canSafelyFallbackWrite };
