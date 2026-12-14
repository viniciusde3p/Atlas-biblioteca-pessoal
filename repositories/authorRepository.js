const { getPool } = require('../utils/db');
const fallbackStore = require('../utils/fallbackStore');
const { isDatabaseUnavailable } = require('../utils/databaseErrors');

function requireTransaction(transaction) {
    if (!transaction) throw new TypeError('As operações de escrita exigem uma transação SQL.');
}

function getFallbackAuthors() {
    const authors = new Map();
    for (const book of fallbackStore.readBooks()) {
        if (book.ownerId) continue;
        for (const author of book.authors || []) {
            const name = author.name || author.nome;
            if (!name) continue;

            if (!authors.has(name)) {
                authors.set(name, {
                    id: null,
                    nome: name,
                    anoNascimento: author.birth_year || author.anoNascimento || null,
                    anoFalecimento: author.death_year || author.anoFalecimento || null,
                    quantidadeObras: 0
                });
            }
            authors.get(name).quantidadeObras += 1;
        }
    }

    return Array.from(authors.values()).sort((a, b) => a.nome.localeCompare(b.nome));
}

async function findPage(offset, limit) {
    try {
        const pool = await getPool();
        const result = await pool.query(`
                SELECT a.id_autor AS id,
                       a.nome_autor AS nome,
                       a.ano_nascimento AS "anoNascimento",
                       a.ano_falecimento AS "anoFalecimento",
                       COUNT(o.id_obra)::integer AS "quantidadeObras"
                FROM Autor a
                LEFT JOIN Escrever e ON e.id_autor = a.id_autor
                LEFT JOIN Obra o ON o.id_obra = e.id_obra AND o.id_leitor IS NULL AND NOT o.privada
                GROUP BY a.id_autor, a.nome_autor, a.ano_nascimento, a.ano_falecimento
                HAVING COUNT(e.id_obra) = 0 OR COUNT(o.id_obra) > 0
                ORDER BY a.nome_autor, a.id_autor;
                SELECT id_obra AS id FROM Obra WHERE id_leitor IS NULL AND NOT privada;
            `);

        const authorsByName = new Map(
            result[0].rows.map((author) => [author.nome.trim().toLocaleLowerCase(), author])
        );
        const sqlBookIds = new Set(result[1].rows.map((book) => Number(book.id)));
        let fallbackAdded = false;

        for (const book of fallbackStore.readBooks()) {
            if (book.ownerId) continue;
            if (sqlBookIds.has(Number(book.id))) continue;
            for (const fallbackAuthor of book.authors || []) {
                const name = fallbackAuthor.name || fallbackAuthor.nome;
                if (!name) continue;

                fallbackAdded = true;
                const key = name.trim().toLocaleLowerCase();
                if (authorsByName.has(key)) {
                    authorsByName.get(key).quantidadeObras += 1;
                } else {
                    authorsByName.set(key, {
                        id: null,
                        nome: name,
                        anoNascimento: fallbackAuthor.birth_year || fallbackAuthor.anoNascimento || null,
                        anoFalecimento: fallbackAuthor.death_year || fallbackAuthor.anoFalecimento || null,
                        quantidadeObras: 1
                    });
                }
            }
        }

        const authors = Array.from(authorsByName.values())
            .sort((a, b) => a.nome.localeCompare(b.nome) || (a.id || 0) - (b.id || 0));
        return {
            items: authors.slice(offset, offset + limit),
            total: authors.length,
            ...(fallbackAdded || result[0].rows.length === 0
                ? { source: fallbackAdded ? 'combined' : 'fallback' }
                : {})
        };
    } catch (error) {
        if (!isDatabaseUnavailable(error)) throw error;
        console.warn('[Fallback] Falha ao consultar autores no PostgreSQL; usando autores de books_fallback.json.', error.message);
        const authors = getFallbackAuthors();
        return { items: authors.slice(offset, offset + limit), total: authors.length, source: 'fallback' };
    }
}

async function create(author, transaction) {
    requireTransaction(transaction);
    const result = await transaction.query(`
            INSERT INTO Autor (nome_autor, email_autor, ano_nascimento, ano_falecimento)
            VALUES ($1, $2, $3, $4)
            RETURNING id_autor AS id, nome_autor AS nome,
                   email_autor AS email, ano_nascimento AS "anoNascimento",
                   ano_falecimento AS "anoFalecimento";
        `, [author.nome, author.email || null, author.anoNascimento || null, author.anoFalecimento || null]);
    return result.rows[0];
}

async function update(id, fields, transaction) {
    requireTransaction(transaction);
    const columns = [
        ['nome', 'nome_autor'],
        ['email', 'email_autor'],
        ['anoNascimento', 'ano_nascimento'],
        ['anoFalecimento', 'ano_falecimento']
    ];
    const updates = [];
    const values = [id];

    for (const [field, column] of columns) {
        if (Object.prototype.hasOwnProperty.call(fields, field)) {
            values.push(fields[field] === '' ? null : fields[field]);
            updates.push(column + " = $" + values.length);
        }
    }

    if (updates.length) {
        await transaction.query("UPDATE Autor SET " + updates.join(", ") + " WHERE id_autor = $1", values);
    }
    const result = await transaction.query(`
        SELECT id_autor AS id, nome_autor AS nome, email_autor AS email,
               ano_nascimento AS "anoNascimento", ano_falecimento AS "anoFalecimento"
        FROM Autor WHERE id_autor = $1;
    `, [id]);
    return result.rows[0] || null;
}

async function remove(id, transaction) {
    requireTransaction(transaction);
    const draftResult = await transaction.query('SELECT 1 FROM Rascunho WHERE id_autor = $1 LIMIT 1', [id]);
    if (draftResult.rows.length) {
        const error = new Error('Não é possível excluir um autor vinculado a rascunhos.');
        error.status = 409;
        throw error;
    }

    const result = await transaction.query('DELETE FROM Autor WHERE id_autor = $1 RETURNING id_autor AS id', [id]);
    return result.rows[0] || null;
}

module.exports = { findPage, create, update, remove };
