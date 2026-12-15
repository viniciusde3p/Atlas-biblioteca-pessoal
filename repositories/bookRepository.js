const { getPool } = require('../utils/db');
const fallbackStore = require('../utils/fallbackStore');
const { isDatabaseUnavailable } = require('../utils/databaseErrors');

const BOOK_SELECT = `
    SELECT o.id_obra AS id,
           o.nome_obra AS titulo,
           o.descricao_obra AS descricao,
           o.sinopse AS sinopse,
           o.faixa_etaria AS "faixaEtaria",
           o.capa_url AS imagem,
           o.pdf_url AS pdf,
           o.id_leitor AS "ownerId",
           o.genero AS genero,
           a.nome_autor AS "nomeAutor",
           a.ano_nascimento AS "anoNascimento",
           a.ano_falecimento AS "anoFalecimento"
    FROM Obra o
    LEFT JOIN Escrever e ON e.id_obra = o.id_obra
    LEFT JOIN Autor a ON a.id_autor = e.id_autor`;

function mapBooks(rows) {
    const booksById = new Map();

    for (const row of rows) {
        if (!booksById.has(row.id)) {
            booksById.set(row.id, {
                id: row.id,
                titulo: row.titulo,
                title: row.titulo,
                descricao: row.descricao,
                sinopse: row.sinopse,
                faixaEtaria: row.faixaEtaria,
                imagem: row.imagem,
                pdf: row.pdf,
                ownerId: row.ownerId,
                genero: row.genero || null,
                formats: {
                    ...(row.imagem ? { 'image/jpeg': row.imagem } : {}),
                    ...(row.pdf ? { 'application/pdf': row.pdf } : {})
                },
                authors: []
            });
        }

        if (row.nomeAutor) {
            booksById.get(row.id).authors.push({
                name: row.nomeAutor,
                birth_year: row.anoNascimento,
                death_year: row.anoFalecimento
            });
        }
    }

    const books = Array.from(booksById.values());
    for (const book of books) {
        book.autor = book.authors.map((author) => author.name).join(', ') || 'Autor desconhecido';
    }

    return books;
}

function mapFallbackBook(book) {
    const image = book.formats && book.formats['image/jpeg'];
    const pdf = book.pdf || (book.formats && book.formats['application/pdf']) || null;
    const authors = Array.isArray(book.authors) ? book.authors : [];
    const mapped = {
        id: book.id,
        titulo: book.title || book.titulo,
        title: book.title || book.titulo,
        descricao: book.description || book.descricao || null,
        sinopse: book.sinopse || null,
        faixaEtaria: book.faixaEtaria || null,
        imagem: image || book.imagem || null,
        pdf,
        ownerId: book.ownerId || null,
        genero: book.genero || null,
        formats: {
            ...(image || book.imagem ? { 'image/jpeg': image || book.imagem } : {}),
            ...(pdf ? { 'application/pdf': pdf } : {})
        },
        authors,
        autor: authors.map((author) => author.name).join(', ') || 'Autor desconhecido'
    };
    Object.defineProperty(mapped, '_fallback', { value: true });
    return mapped;
}

function requireTransaction(transaction) {
    if (!transaction) throw new TypeError('As operações de escrita exigem uma transação SQL.');
}

async function validateAuthors(transaction, authorIds) {
    const uniqueIds = Array.from(new Set(authorIds));
    if (uniqueIds.length !== authorIds.length) {
        const error = new Error('A lista de autores contém identificadores repetidos.');
        error.status = 400;
        throw error;
    }

    if (!uniqueIds.length) return;
    const result = await transaction.query(`
        SELECT COUNT(*)::integer AS total FROM Autor WHERE id_autor = ANY($1::integer[])
    `, [uniqueIds]);
    if (result.rows[0].total !== uniqueIds.length) {
        const error = new Error('Um ou mais autores informados não existem.');
        error.status = 400;
        throw error;
    }
}

function canReadFallback(book, viewerId = null) {
    return !book.ownerId || book.ownerId === viewerId;
}

async function findAll() {
    try {
        const pool = await getPool();
        const result = await pool.query(`${BOOK_SELECT} WHERE (o.id_leitor IS NULL AND NOT o.privada) ORDER BY o.nome_obra, a.nome_autor`);
        const sqlBooks = mapBooks(result.rows);
        const booksById = new Map(sqlBooks.map((book) => [String(book.id), book]));
        let fallbackAdded = false;

        for (const fallbackBook of fallbackStore.readBooks().filter((book) => canReadFallback(book)).map(mapFallbackBook)) {
            const id = String(fallbackBook.id);
            if (!booksById.has(id)) {
                booksById.set(id, fallbackBook);
                fallbackAdded = true;
            }
        }

        const books = Array.from(booksById.values())
            .sort((a, b) => a.titulo.localeCompare(b.titulo) || Number(a.id) - Number(b.id));
        if (fallbackAdded || sqlBooks.length === 0) {
            Object.defineProperty(books, 'source', { value: fallbackAdded ? 'combined' : 'fallback' });
        }
        return books;
    } catch (error) {
        if (!isDatabaseUnavailable(error)) throw error;
        console.warn('[Fallback] Falha ao consultar obras no PostgreSQL; usando books_fallback.json.', error.message);
        const books = fallbackStore.readBooks().filter((book) => canReadFallback(book)).map(mapFallbackBook);
        Object.defineProperty(books, 'source', { value: 'fallback' });
        return books;
    }
}

async function findPage(offset, limit) {
    try {
        const books = await findAll();
        return {
            items: books.slice(offset, offset + limit),
            total: books.length,
            ...(books.source ? { source: books.source } : {})
        };
    } catch (error) {
        if (!isDatabaseUnavailable(error)) throw error;
        console.warn('[Fallback] Falha ao paginar obras no PostgreSQL; usando books_fallback.json.', error.message);
        const books = fallbackStore.readBooks().filter((book) => canReadFallback(book)).map(mapFallbackBook)
            .sort((a, b) => a.titulo.localeCompare(b.titulo) || Number(a.id) - Number(b.id));
        return { items: books.slice(offset, offset + limit), total: books.length, source: 'fallback' };
    }
}

async function findById(id, viewerId = null) {
    try {
        const pool = await getPool();
        const result = await pool.query(`${BOOK_SELECT} WHERE o.id_obra = $1 AND ((o.id_leitor IS NULL AND NOT o.privada) OR o.id_leitor = $2) ORDER BY a.nome_autor`, [id, viewerId]);

        const sqlBook = mapBooks(result.rows)[0];
        if (sqlBook) return sqlBook;

        const fallbackBook = fallbackStore.readBooks().find((entry) => Number(entry.id) === id && canReadFallback(entry, viewerId));
        return fallbackBook ? mapFallbackBook(fallbackBook) : null;
    } catch (error) {
        if (!isDatabaseUnavailable(error)) throw error;
        console.warn('[Fallback] Falha ao buscar obra no PostgreSQL; usando books_fallback.json.', error.message);
        const book = fallbackStore.readBooks().find((entry) => Number(entry.id) === id && canReadFallback(entry, viewerId));
        return book ? mapFallbackBook(book) : null;
    }
}

async function findByOwner(ownerId) {
    const sqlBooks = [];
    try {
        const pool = await getPool();
        const result = await pool.query(`
                SELECT o.id_obra AS id, o.nome_obra AS titulo,
                       o.descricao_obra AS descricao, o.sinopse AS sinopse,
                       o.faixa_etaria AS "faixaEtaria", o.capa_url AS imagem,
                       o.pdf_url AS pdf, o.id_leitor AS "ownerId", o.genero AS genero,
                       l.status_leitura AS status_leitura,
                       l.notas AS notas,
                       l.curtida AS curtida,
                       a.nome_autor AS "nomeAutor", a.ano_nascimento AS "anoNascimento",
                       a.ano_falecimento AS "anoFalecimento"
                FROM Obra o
                LEFT JOIN Ler l ON l.id_obra = o.id_obra AND l.id_leitor = $1
                LEFT JOIN Escrever e ON e.id_obra = o.id_obra
                LEFT JOIN Autor a ON a.id_autor = e.id_autor
                WHERE o.id_leitor = $1 OR ((o.id_leitor IS NULL AND NOT o.privada) AND l.id_leitor = $1)
                ORDER BY o.nome_obra, a.nome_autor
            `, [ownerId]);
        if (result.rows.length) {
            const books = mapBooks(result.rows);
            const statusById = new Map(result.rows.map((row) => [row.id, row.status_leitura]));
            const notesById = new Map(result.rows.map((row) => [row.id, row.notas || '']));
            const likesById = new Map(result.rows.map((row) => [row.id, Boolean(row.curtida)]));
            sqlBooks.push(...books.map((book) => ({
                ...book,
                status: statusById.get(book.id) || 'Nao iniciado',
                nota: notesById.get(book.id) || '',
                curtida: likesById.get(book.id) || false
            })));
        }
    } catch (error) {
        if (!isDatabaseUnavailable(error)) throw error;
    }

    const sqlIds = new Set(sqlBooks.map((book) => Number(book.id)));
    const localBooks = fallbackStore.readBooks()
        .filter((book) => !sqlIds.has(Number(book.id)) && canReadFallback(book, ownerId))
        .filter((book) => book.ownerId === ownerId || Boolean(book.ownerStatuses?.[ownerId]) ||
            Object.prototype.hasOwnProperty.call(book.ownerLikes || {}, ownerId) ||
            Object.prototype.hasOwnProperty.call(book.ownerNotes || {}, ownerId))
        .map((book) => ({
            ...mapFallbackBook(book),
            status: book.ownerStatuses?.[ownerId] || 'Nao iniciado',
            nota: book.ownerNotes?.[ownerId] || '',
            curtida: Boolean(book.ownerLikes?.[ownerId])
        }));
    return [...sqlBooks, ...localBooks];
}

const OWNER_BOOK_SORT = new Map([
    ['titulo', ['lower(titulo)', 'titulo']],
    ['autor', ['lower(autor)', 'autor']],
    ['genero', ["lower(coalesce(genero, ''))", 'genero']],
    ['status', ['status_ordem', 'status']]
]);
const READING_STATUSES = ['Nao iniciado', 'Em leitura', 'Concluido'];

async function findOwnerPage(ownerId, { offset, limit, search, genre, status, sort, direction }) {
    const [sortColumn, field] = OWNER_BOOK_SORT.get(sort);
    const order = sortColumn + (direction === 'desc' ? ' DESC' : ' ASC') + ', id ASC';
    try {
        const usesLocalBooks = process.env.NODE_ENV !== 'production' && fallbackStore.readBooks().length > 0;
        if (!usesLocalBooks) {
            const pool = await getPool();
            const { rows } = await pool.query(`
                WITH library AS (
                    SELECT o.id_obra AS id, o.nome_obra AS titulo, o.genero, o.id_leitor AS "ownerId",
                           COALESCE(l.status_leitura, 'Nao iniciado') AS status,
                           COALESCE(l.curtida, FALSE) AS curtida,
                           COALESCE(a.autor, 'Autor desconhecido') AS autor
                    FROM Obra o
                    LEFT JOIN Ler l ON l.id_obra = o.id_obra AND l.id_leitor = $1
                    LEFT JOIN LATERAL (
                        SELECT string_agg(autor.nome_autor, ', ' ORDER BY autor.nome_autor) AS autor
                        FROM Escrever e JOIN Autor autor ON autor.id_autor = e.id_autor
                        WHERE e.id_obra = o.id_obra
                    ) a ON TRUE
                    WHERE o.id_leitor = $1 OR (o.id_leitor IS NULL AND NOT o.privada AND l.id_leitor = $1)
                ), filtered AS (
                    SELECT *, CASE status WHEN 'Em leitura' THEN 1 WHEN 'Concluido' THEN 2 ELSE 0 END AS status_ordem
                    FROM library
                    WHERE (strpos(lower(titulo), lower($2)) > 0 OR strpos(lower(autor), lower($2)) > 0)
                      AND ($3 = '' OR lower(genero) = lower($3))
                      AND ($4 = '' OR status = $4)
                ), page AS (
                    SELECT * FROM filtered ORDER BY ${order} LIMIT $5 OFFSET $6
                )
                SELECT page.*, obra.capa_url AS imagem, totals.total
                FROM (SELECT COUNT(*)::integer AS total FROM filtered) totals
                LEFT JOIN page ON TRUE
                LEFT JOIN LATERAL (SELECT capa_url FROM Obra WHERE id_obra = page.id) obra ON TRUE
                ORDER BY ${order}
            `, [ownerId, search, genre, status, limit, offset]);
            return { total: rows[0].total, items: rows.filter((row) => row.id !== null).map(({ total, status_ordem, ...book }) => book) };
        }
    } catch (error) {
        if (!isDatabaseUnavailable(error)) throw error;
    }

    const lowercase = (value) => String(value || '').toLocaleLowerCase('pt-BR');
    const books = (await findByOwner(ownerId)).filter((book) =>
        (!genre || lowercase(book.genero) === lowercase(genre)) &&
        (!status || book.status === status) &&
        (lowercase(book.titulo).includes(lowercase(search)) || lowercase(book.autor).includes(lowercase(search)))
    );
    books.sort((a, b) => {
        const difference = field === 'status'
            ? READING_STATUSES.indexOf(a.status) - READING_STATUSES.indexOf(b.status)
            : lowercase(a[field]).localeCompare(lowercase(b[field]), 'pt-BR');
        return difference * (direction === 'desc' ? -1 : 1) || Number(a.id) - Number(b.id);
    });
    const items = books.slice(offset, offset + limit).map(({ id, titulo, autor, genero, status, curtida, imagem, ownerId }) =>
        ({ id, titulo, autor, genero, status, curtida, imagem, ownerId }));
    return { items, total: books.length };
}

async function resolveAuthorIds(book, transaction) {
    if (!book.autor) return book.authorIds;
    const { rows } = await transaction.query(
        'SELECT id_autor AS id FROM Autor WHERE lower(trim(nome_autor)) = lower($1) ORDER BY id_autor LIMIT 1',
        [book.autor.trim()]
    );
    if (rows.length) return [rows[0].id];
    const created = await transaction.query('INSERT INTO Autor (nome_autor) VALUES ($1) RETURNING id_autor AS id', [book.autor.trim()]);
    return [created.rows[0].id];
}

async function create(book, transaction) {
    requireTransaction(transaction);
    const authorIds = await resolveAuthorIds(book, transaction) || [];

    await validateAuthors(transaction, authorIds);

    const requestedId = Number.isInteger(book.id) ? book.id : null;
    const values = [requestedId, book.titulo, book.descricao || null, book.sinopse || null,
        book.faixaEtaria === undefined ? 0 : book.faixaEtaria, book.imagem || null,
        book.pdf || null, book.ownerId || null, book.genero || null];
    let created;
    do {
        created = await transaction.query(`
            INSERT INTO Obra (id_obra, nome_obra, descricao_obra, sinopse, faixa_etaria, capa_url, pdf_url, id_leitor, genero, privada)
            VALUES (COALESCE($1, nextval(pg_get_serial_sequence('obra', 'id_obra'))::integer), $2, $3, $4, $5, $6, $7, $8, $9, TRUE)
            ON CONFLICT (id_obra) DO NOTHING
            RETURNING id_obra AS id
        `, values);
        if (requestedId !== null && !created.rowCount) {
            throw Object.assign(new Error("Este identificador de obra já está em uso."), { status: 409 });
        }
    } while (!created.rowCount);

    const id = created.rows[0].id;
    for (const authorId of authorIds) {
        await transaction.query('INSERT INTO Escrever (id_obra, id_autor) VALUES ($1, $2)', [id, authorId]);
    }

    return findByIdInTransaction(id, transaction);
}

async function update(id, fields, transaction, ownerId) {
    requireTransaction(transaction);
    const owned = await transaction.query("SELECT id_obra FROM Obra WHERE id_obra = $1 AND id_leitor = $2 FOR UPDATE", [id, ownerId]);
    if (!owned.rowCount) return null;
    const authorIds = await resolveAuthorIds(fields, transaction);
    const assignments = [];
    const values = [id];
    const columns = [
        ['titulo', 'nome_obra'],
        ['descricao', 'descricao_obra'],
        ['sinopse', 'sinopse'],
        ['faixaEtaria', 'faixa_etaria'],
        ['imagem', 'capa_url'],
        ['pdf', 'pdf_url'],
        ['genero', 'genero']
    ];

    for (const [field, column] of columns) {
        if (Object.prototype.hasOwnProperty.call(fields, field)) {
            values.push(fields[field] === '' ? null : fields[field]);
            assignments.push(column + " = $" + values.length);
        }
    }

    if (authorIds) await validateAuthors(transaction, authorIds);
    if (assignments.length) {
        await transaction.query("UPDATE Obra SET " + assignments.join(", ") + " WHERE id_obra = $1", values);
    }

    if (authorIds) {
        await transaction.query('DELETE FROM Escrever WHERE id_obra = $1', [id]);
        for (const authorId of authorIds) {
            await transaction.query('INSERT INTO Escrever (id_obra, id_autor) VALUES ($1, $2)', [id, authorId]);
        }
    }

    return findByIdInTransaction(id, transaction);
}

async function findByIdInTransaction(id, transaction) {
    const result = await transaction.query(`${BOOK_SELECT} WHERE o.id_obra = $1 ORDER BY a.nome_autor`, [id]);
    return mapBooks(result.rows)[0] || null;
}

async function remove(id, transaction, ownerId, canManageCatalog = false) {
    requireTransaction(transaction);
    const book = await transaction.query("SELECT id_obra FROM Obra WHERE id_obra = $1 AND (id_leitor = $2 OR ($3 AND id_leitor IS NULL AND NOT privada)) FOR UPDATE", [id, ownerId, canManageCatalog]);
    if (!book.rowCount) return null;
    const draftResult = await transaction.query('SELECT 1 FROM Rascunho WHERE id_obra = $1 LIMIT 1', [id]);
    if (draftResult.rows.length) {
        const error = new Error('Não é possível excluir uma obra vinculada a rascunhos.');
        error.status = 409;
        throw error;
    }

    const result = await transaction.query('DELETE FROM Obra WHERE id_obra = $1 RETURNING id_obra AS id', [id]);
    return result.rows[0] || null;
}

async function createFallback(book) {
    const books = fallbackStore.readBooks();
    const nextId = books.reduce((max, entry) => Math.max(max, Number(entry.id) || 0), 0) + 1;
    const entry = {
        id: Number.isInteger(book.id) ? book.id : nextId,
        title: book.titulo,
        authors: [{ name: book.autor || 'Autor desconhecido' }],
        pdf: book.pdf || null,
        ownerId: book.ownerId || null,
        genero: book.genero || null,
        formats: {
            ...(book.imagem ? { 'image/jpeg': book.imagem } : {}),
            ...(book.pdf ? { 'application/pdf': book.pdf } : {})
        }
    };
    books.push(entry);
    fallbackStore.writeBooks(books);
    return mapFallbackBook(entry);
}

function updateFallback(id, fields, ownerId) {
    const books = fallbackStore.readBooks();
    const book = books.find((entry) => Number(entry.id) === id && entry.ownerId === ownerId);
    if (!book) return null;
    if ('authorIds' in fields) throw Object.assign(new Error('Seleção de autores indisponível offline.'), { status: 503 });
    if ('titulo' in fields) book.title = fields.titulo;
    if ('autor' in fields) book.authors = [{ name: fields.autor }];
    for (const field of ['genero', 'descricao', 'sinopse', 'faixaEtaria']) {
        if (field in fields) book[field] = fields[field];
    }
    book.formats ||= {};
    if ('imagem' in fields) {
        book.imagem = fields.imagem;
        book.formats['image/jpeg'] = fields.imagem;
    }
    if ('pdf' in fields) {
        book.pdf = fields.pdf;
        book.formats['application/pdf'] = fields.pdf;
    }
    fallbackStore.writeBooks(books);
    return mapFallbackBook(book);
}

async function removeFallback(id, ownerId, canManageCatalog = false) {
    const books = fallbackStore.readBooks();
    const index = books.findIndex((entry) => Number(entry.id) === id && (entry.ownerId === ownerId || (canManageCatalog && !entry.ownerId)));
    if (index < 0) return null;
    const removed = books.splice(index, 1)[0];
    fallbackStore.writeBooks(books);
    return removed;
}

async function setStatus(id, ownerId, status, transaction) {
    requireTransaction(transaction);
    const bookResult = await transaction.query('SELECT o.id_obra AS id FROM Obra o WHERE o.id_obra = $1 AND ((o.id_leitor IS NULL AND NOT o.privada) OR o.id_leitor = $2)', [id, ownerId]);
    if (!bookResult.rows[0]) return null;

    await transaction.query(`
            INSERT INTO Ler (id_leitor, id_obra, status_leitura) VALUES ($2, $1, $3)
            ON CONFLICT (id_leitor, id_obra) DO UPDATE
            SET status_leitura = excluded.status_leitura, data_leitura = CURRENT_TIMESTAMP;
        `, [id, ownerId, status]);

    return { id, ownerId, status };
}

async function setStatusFallback(id, ownerId, status) {
    const books = fallbackStore.readBooks();
    const book = books.find((entry) => Number(entry.id) === id && canReadFallback(entry, ownerId));
    if (!book) return null;
    book.ownerStatuses = book.ownerStatuses || {};
    book.ownerStatuses[ownerId] = status;
    fallbackStore.writeBooks(books);
    return { id, ownerId, status };
}

async function getNotes(id, ownerId) {
    try {
        const pool = await getPool();
        const result = await pool.query(`
                SELECT l.notas
                FROM Obra o
                LEFT JOIN Ler l ON l.id_obra = o.id_obra AND l.id_leitor = $2
                WHERE o.id_obra = $1 AND ((o.id_leitor IS NULL AND NOT o.privada) OR o.id_leitor = $2)
            `, [id, ownerId]);
        return result.rows[0]?.notas || '';
    } catch (error) {
        if (!isDatabaseUnavailable(error)) throw error;
        return getNotesFallback(id, ownerId);
    }
}

async function setNotes(id, ownerId, nota, transaction) {
    requireTransaction(transaction);
    const bookResult = await transaction.query('SELECT o.id_obra AS id FROM Obra o WHERE o.id_obra = $1 AND ((o.id_leitor IS NULL AND NOT o.privada) OR o.id_leitor = $2)', [id, ownerId]);
    if (!bookResult.rows[0]) return null;

    await transaction.query(`
            INSERT INTO Ler (id_leitor, id_obra, notas) VALUES ($2, $1, $3)
            ON CONFLICT (id_leitor, id_obra) DO UPDATE
            SET notas = excluded.notas, data_leitura = CURRENT_TIMESTAMP;
        `, [id, ownerId, nota]);
    return { id, ownerId, nota };
}

function getNotesFallback(id, ownerId) {
    const book = fallbackStore.readBooks().find((entry) => Number(entry.id) === id && canReadFallback(entry, ownerId));
    return book?.ownerNotes?.[ownerId] || '';
}

async function setNotesFallback(id, ownerId, nota) {
    const books = fallbackStore.readBooks();
    const book = books.find((entry) => Number(entry.id) === id && canReadFallback(entry, ownerId));
    if (!book) return null;
    book.ownerNotes = book.ownerNotes || {};
    book.ownerNotes[ownerId] = nota;
    fallbackStore.writeBooks(books);
    return { id, ownerId, nota };
}

async function setLike(id, ownerId, curtida, transaction) {
    requireTransaction(transaction);
    const bookResult = await transaction.query('SELECT o.id_obra AS id FROM Obra o WHERE o.id_obra = $1 AND ((o.id_leitor IS NULL AND NOT o.privada) OR o.id_leitor = $2)', [id, ownerId]);
    if (!bookResult.rows[0]) return null;

    await transaction.query(`
            INSERT INTO Ler (id_leitor, id_obra, curtida) VALUES ($2, $1, $3)
            ON CONFLICT (id_leitor, id_obra) DO UPDATE
            SET curtida = excluded.curtida, data_leitura = CURRENT_TIMESTAMP;
        `, [id, ownerId, curtida]);
    return { id, ownerId, curtida };
}

async function setLikeFallback(id, ownerId, curtida) {
    const books = fallbackStore.readBooks();
    const book = books.find((entry) => Number(entry.id) === id && canReadFallback(entry, ownerId));
    if (!book) return null;
    book.ownerLikes = book.ownerLikes || {};
    book.ownerLikes[ownerId] = curtida;
    fallbackStore.writeBooks(books);
    return { id, ownerId, curtida };
}

module.exports = {
    findAll, findPage, findById, findByOwner, findOwnerPage, create, update, remove,
    createFallback, updateFallback, removeFallback, setStatus, setStatusFallback,
    getNotes, setNotes, getNotesFallback, setNotesFallback,
    setLike, setLikeFallback
};

