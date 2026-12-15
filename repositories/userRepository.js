const { getPool } = require('../utils/db');
const fallbackStore = require('../utils/fallbackStore');
const { isDatabaseUnavailable } = require('../utils/databaseErrors');

function requireTransaction(transaction) {
    if (!transaction) {
        throw new TypeError('As operações de escrita exigem uma transação SQL.');
    }
}

const USER_SELECT = `
    SELECT id_leitor AS id,
           nome_leitor AS nome,
           usuario_leitor AS usuario,
           email_leitor AS email,
           senha_leitor AS senha,
           data_nascimento::text AS nascimento,
           data_cadastro AS "dataCadastro",
           foto_perfil AS foto, endereco
    FROM Leitor`;

function markFallback(value) {
    if (value && typeof value === 'object') {
        Object.defineProperty(value, '_fallback', { value: true });
    }
    return value;
}

function findFallbackUser(identifier) {
    const normalized = String(identifier).toLowerCase();
    if (process.env.NODE_ENV === "production") return null;
    return fallbackStore.readUsers().find((user) =>
        user.id === identifier ||
        String(user.email).toLowerCase() === normalized ||
        String(user.usuario).toLowerCase() === normalized
    ) || null;
}

function normalizeFallbackUser(user) {
    return {
        id: user.id,
        nome: user.nome,
        usuario: user.usuario,
        email: user.email,
        senha: user.senha,
        nascimento: user.nascimento,
        dataCadastro: user.dataCadastro,
        foto: user.foto,
        endereco: user.endereco ?? null
    };
}

async function findAllPublic(offset = 0, limit = 10) {
    try {
        const pool = await getPool();
        const result = await pool.query(`
                SELECT id_leitor AS id,
                       nome_leitor AS nome,
                       usuario_leitor AS usuario,
                       email_leitor AS email,
                       foto_perfil AS foto
                FROM Leitor
                ORDER BY nome_leitor, usuario_leitor, id_leitor
            `);

        const usersByIdentity = new Map();
        const identityKeys = (user) => [
            user.id ? `id:${String(user.id).toLowerCase()}` : null,
            user.email ? `email:${String(user.email).toLowerCase()}` : null,
            user.usuario ? `username:${String(user.usuario).toLowerCase()}` : null
        ].filter(Boolean);

        for (const user of result.rows) {
            for (const key of identityKeys(user)) usersByIdentity.set(key, user);
        }

        let fallbackAdded = false;
        for (const user of process.env.NODE_ENV === "production" ? [] : fallbackStore.readUsers()) {
            const keys = identityKeys(user);
            if (keys.some((key) => usersByIdentity.has(key))) continue;

            const publicUser = {
                id: user.id,
                nome: user.nome,
                usuario: user.usuario,
                foto: user.foto
            };
            for (const key of identityKeys(user)) usersByIdentity.set(key, publicUser);
            fallbackAdded = true;
        }

        const users = Array.from(new Set(usersByIdentity.values()))
            .map(({ id, nome, usuario, foto }) => ({ id, nome, usuario, foto }))
            .sort((a, b) => a.nome.localeCompare(b.nome) || a.usuario.localeCompare(b.usuario) || a.id.localeCompare(b.id));
        return {
            items: users.slice(offset, offset + limit),
            total: users.length,
            ...(fallbackAdded || (process.env.NODE_ENV !== "production" && result.rows.length === 0)
                ? { source: fallbackAdded ? 'combined' : 'fallback' }
                : {})
        };
    } catch (error) {
        if (!isDatabaseUnavailable(error)) throw error;
        console.warn('[Fallback] PostgreSQL indisponível ao listar leitores; usando users.json.', error.message);
        const users = fallbackStore.readUsers()
            .sort((a, b) => a.nome.localeCompare(b.nome) || a.usuario.localeCompare(b.usuario) || a.id.localeCompare(b.id));
        return {
            items: users.slice(offset, offset + limit).map(({ id, nome, usuario, foto }) => ({ id, nome, usuario, foto })),
            total: users.length,
            source: 'fallback'
        };
    }
}

async function findDuplicate(email, username, transaction) {
    const executor = transaction || await getPool();
    const result = await executor.query(`
            SELECT
                CASE WHEN EXISTS (SELECT 1 FROM Leitor WHERE lower(email_leitor) = lower($1)) THEN 1 ELSE 0 END AS "emailExists",
                CASE WHEN EXISTS (SELECT 1 FROM Leitor WHERE lower(usuario_leitor) = lower($2)) THEN 1 ELSE 0 END AS "usernameExists"
        `, [email, username]);

    return result.rows[0];
}

async function findByIdentifier(identifier) {
    try {
        const pool = await getPool();
        const result = await pool.query(`${USER_SELECT} WHERE lower(email_leitor) = lower($1) OR lower(usuario_leitor) = lower($1)`, [identifier]);

        if (result.rows[0]) return result.rows[0];
        const fallbackUser = findFallbackUser(identifier);
        return fallbackUser ? markFallback(normalizeFallbackUser(fallbackUser)) : null;
    } catch (error) {
        if (!isDatabaseUnavailable(error)) throw error;
        console.warn('[Fallback] PostgreSQL indisponível ao buscar leitor; usando users.json.', error.message);
        const user = findFallbackUser(identifier);
        return user ? markFallback(normalizeFallbackUser(user)) : null;
    }
}

async function findById(id) {
    try {
        const pool = await getPool();
        const result = await pool.query(`${USER_SELECT} WHERE id_leitor = $1`, [id]);

        if (result.rows[0]) return result.rows[0];
        if (process.env.NODE_ENV === "production") return null;
        const fallbackUser = fallbackStore.readUsers().find((entry) => entry.id === id);
        return fallbackUser ? markFallback(normalizeFallbackUser(fallbackUser)) : null;
    } catch (error) {
        if (!isDatabaseUnavailable(error)) throw error;
        console.warn('[Fallback] PostgreSQL indisponível ao buscar perfil; usando users.json.', error.message);
        const user = fallbackStore.readUsers().find((entry) => entry.id === id);
        return user ? markFallback(normalizeFallbackUser(user)) : null;
    }
}

function createFallback(user) {
    const users = fallbackStore.readUsers();
    const duplicateEmail = users.some((entry) => entry.email.toLowerCase() === user.email.toLowerCase());
    const duplicateUsername = users.some((entry) => entry.usuario.toLowerCase() === user.usuario.toLowerCase());
    if (duplicateEmail || duplicateUsername) {
        const error = new Error(duplicateEmail ? 'Este email já está cadastrado.' : 'Este nome de usuário já está em uso.');
        error.status = 409;
        throw error;
    }

    users.push(user);
    fallbackStore.writeUsers(users);
    return markFallback(normalizeFallbackUser(user));
}

function verifyCurrentPassword(user, currentPasswordHash) {
    if (currentPasswordHash !== undefined && user.senha !== currentPasswordHash) {
        throw Object.assign(new Error('A senha atual está incorreta.'), { status: 400 });
    }
}

function updateFallback(id, fields, currentPasswordHash) {
    const users = fallbackStore.readUsers();
    const user = users.find((entry) => entry.id === id);
    if (!user) return null;

    verifyCurrentPassword(user, currentPasswordHash);
    for (const key of ['nome', 'nascimento', 'senha', 'endereco', 'foto']) {
        if (Object.hasOwn(fields, key)) user[key] = fields[key];
    }

    fallbackStore.writeUsers(users);
    return markFallback(normalizeFallbackUser(user));
}

function removeFallback(id) {
    const users = fallbackStore.readUsers();
    const index = users.findIndex((entry) => entry.id === id);
    if (index < 0) return false;

    users.splice(index, 1);
    fallbackStore.writeUsers(users);
    return true;
}

async function create(user, transaction) {
    requireTransaction(transaction);
    const result = await transaction.query(`
            INSERT INTO Leitor (id_leitor, nome_leitor, usuario_leitor, email_leitor, senha_leitor, data_nascimento, data_cadastro, foto_perfil)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            RETURNING id_leitor AS id, nome_leitor AS nome, usuario_leitor AS usuario,
                      email_leitor AS email, senha_leitor AS senha, data_nascimento::text AS nascimento,
                      data_cadastro AS "dataCadastro", foto_perfil AS foto;
        `, [user.id, user.nome, user.usuario, user.email, user.senha, user.nascimento, new Date(user.dataCadastro), user.foto]);

    return result.rows[0];
}

async function update(id, fields, transaction, currentPasswordHash) {
    requireTransaction(transaction);
    if (currentPasswordHash !== undefined) {
        const current = await transaction.query(USER_SELECT + ' WHERE id_leitor = $1 FOR UPDATE', [id]);
        if (!current.rows[0]) return null;
        verifyCurrentPassword(current.rows[0], currentPasswordHash);
    }

    const values = [id];
    const updates = [];
    const columns = { nome: 'nome_leitor', nascimento: 'data_nascimento', senha: 'senha_leitor',
        endereco: 'endereco', foto: 'foto_perfil' };
    for (const [field, column] of Object.entries(columns)) {
        if (Object.hasOwn(fields, field)) {
            values.push(fields[field]);
            updates.push(column + " = $" + values.length);
        }
    }
    if (updates.length) {
        await transaction.query("UPDATE Leitor SET " + updates.join(", ") + " WHERE id_leitor = $1", values);
    }

    const result = await transaction.query(USER_SELECT + " WHERE id_leitor = $1", [id]);
    return result.rows[0] || null;
}

async function remove(id, transaction) {
    requireTransaction(transaction);
    const result = await transaction.query('DELETE FROM Leitor WHERE id_leitor = $1', [id]);
    return result.rowCount > 0;
}

module.exports = {
    findAllPublic,
    findDuplicate,
    findByIdentifier,
    findById,
    create,
    update,
    remove,
    createFallback,
    updateFallback,
    removeFallback
};


