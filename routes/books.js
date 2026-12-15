const express = require('express');
const router = express.Router();
const bookRepository = require('../repositories/bookRepository');
const authMiddleware = require('../middleware/authMiddleware');
const transactionMiddleware = require('../middleware/transaction');
const { validateBookPayload, validateId } = require('../middleware/catalogValidation');
const { isDatabaseUnavailable, canSafelyFallbackWrite } = require('../utils/databaseErrors');
const { parsePagination, paginatedResponse } = require('../utils/pagination');

router.get('/mine/page', authMiddleware, async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const page = parsePagination(req.query);
    if (page.error) return res.status(400).json({ message: page.error });
    const { search = '', genre = '', status = '', sort = 'titulo', direction = 'asc' } = req.query;
    if (typeof search !== 'string' || search.length > 255 || typeof genre !== 'string' || genre.length > 100 ||
        !['', 'Nao iniciado', 'Em leitura', 'Concluido'].includes(status) ||
        !['titulo', 'autor', 'genero', 'status'].includes(sort) || !['asc', 'desc'].includes(direction)) {
        return res.status(400).json({ message: 'Busca, filtros ou ordenação inválidos.' });
    }
    try {
        const result = await bookRepository.findOwnerPage(req.user.id, { ...page, search: search.trim(),
            genre: genre.trim(), status, sort, direction });
        return res.json(paginatedResponse(result, page.offset, page.limit));
    } catch (error) {
        console.error('[API Books] Erro na consulta paginada:', error);
        return res.status(500).json({ message: 'Não foi possível consultar os livros.' });
    }
});

router.get('/mine', authMiddleware, async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
        const books = await bookRepository.findByOwner(req.user.id);
        return res.json(books);
    } catch (err) {
        console.error('[API Books] Erro ao consultar obras do usuário:', err);
        return res.status(500).json({ message: 'Erro ao obter suas obras.' });
    }
});

router.put('/:id/status', authMiddleware, transactionMiddleware, validateId, async (req, res) => {
    const statuses = new Set(['Nao iniciado', 'Em leitura', 'Concluido']);
    if (!statuses.has(req.body.status)) {
        return res.status(400).json({ message: 'Status de leitura inválido.' });
    }
    try {
        const book = await req.withTransaction((transaction) =>
            bookRepository.setStatus(Number(req.params.id), req.user.id, req.body.status, transaction)
        );
        if (!book) return res.status(404).json({ message: 'Obra não encontrada.' });
        return res.json(book);
    } catch (error) {
        if (canSafelyFallbackWrite(error)) {
            const book = await bookRepository.setStatusFallback(Number(req.params.id), req.user.id, req.body.status);
            if (!book) return res.status(404).json({ message: 'Obra não encontrada.' });
            return res.json(book);
        }
        console.error('[API Books] Erro ao salvar status:', error);
        return res.status(error.status || 500).json({ message: error.message || 'Erro ao salvar status.' });
    }
});

router.put('/:id/like', authMiddleware, transactionMiddleware, validateId, async (req, res) => {
    if (typeof req.body.curtida !== 'boolean') {
        return res.status(400).json({ message: 'Curtida deve ser verdadeira ou falsa.' });
    }
    try {
        const saved = await req.withTransaction((transaction) =>
            bookRepository.setLike(Number(req.params.id), req.user.id, req.body.curtida, transaction)
        );
        if (!saved) return res.status(404).json({ message: 'Obra não encontrada.' });
        return res.json(saved);
    } catch (error) {
        if (canSafelyFallbackWrite(error)) {
            const saved = await bookRepository.setLikeFallback(Number(req.params.id), req.user.id, req.body.curtida);
            if (!saved) return res.status(404).json({ message: 'Obra não encontrada.' });
            return res.json(saved);
        }
        console.error('[API Books] Erro ao salvar curtida:', error);
        return res.status(error.status || 500).json({ message: error.message || 'Erro ao salvar a curtida.' });
    }
});

router.get('/:id/notes', authMiddleware, async (req, res) => {
    try {
        const result = await bookRepository.getNotes(Number(req.params.id), req.user.id);
        return res.json({ nota: result || '' });
    } catch (error) {
        if (isDatabaseUnavailable(error)) {
            return res.json({ nota: await bookRepository.getNotesFallback(Number(req.params.id), req.user.id) || '' });
        }
        console.error('[API Books] Erro ao carregar nota:', error);
        return res.status(500).json({ message: 'Erro ao carregar a nota.' });
    }
});

router.put('/:id/notes', authMiddleware, transactionMiddleware, validateId, async (req, res) => {
    if (typeof req.body.nota !== 'string') {
        return res.status(400).json({ message: 'Nota deve ser texto.' });
    }
    if (req.body.nota.length > 50000) {
        return res.status(400).json({ message: 'A nota deve ter até 50000 caracteres.' });
    }
    try {
        const saved = await req.withTransaction((transaction) =>
            bookRepository.setNotes(Number(req.params.id), req.user.id, req.body.nota, transaction)
        );
        if (!saved) return res.status(404).json({ message: 'Obra não encontrada.' });
        return res.json({ nota: req.body.nota });
    } catch (error) {
        if (canSafelyFallbackWrite(error)) {
            const saved = await bookRepository.setNotesFallback(Number(req.params.id), req.user.id, req.body.nota);
            if (!saved) return res.status(404).json({ message: 'Obra não encontrada.' });
            return res.json({ nota: req.body.nota });
        }
        console.error('[API Books] Erro ao salvar nota:', error);
        return res.status(error.status || 500).json({ message: error.message || 'Erro ao salvar a nota.' });
    }
});

// Rota RESTful para obter as obras cadastradas no PostgreSQL.
router.get('/', async (req, res) => {
    const page = parsePagination(req.query);
    if (page.error) return res.status(400).json({ message: page.error });

    try {
        const result = await bookRepository.findPage(page.offset, page.limit);
        if (result.source === 'fallback') res.set('X-Data-Source', 'local-fallback');
        if (result.source === 'combined') res.set('X-Data-Source', 'sql+fallback');
        return res.json(paginatedResponse(result, page.offset, page.limit));
    } catch (err) {
        console.error('[API Books] Erro ao consultar obras no PostgreSQL:', err);
        return res.status(500).json({ message: 'Erro ao obter obras do banco de dados.' });
    }
});

router.get('/:id', (req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    if (req.headers.authorization) return authMiddleware(req, res, next);
    next();
}, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1 || id > 2147483647) {
        return res.status(400).json({ message: 'O identificador da obra é inválido.' });
    }

    try {
        const book = await bookRepository.findById(id, req.user?.id);
        if (!book) {
            return res.status(404).json({ message: 'Obra não encontrada.' });
        }
        if (book._fallback) res.set('X-Data-Source', 'local-fallback');
        return res.json(book);
    } catch (err) {
        console.error('[API Books] Erro ao consultar obra no PostgreSQL:', err);
        return res.status(500).json({ message: 'Erro ao obter a obra do banco de dados.' });
    }
});

router.post('/', authMiddleware, transactionMiddleware, validateBookPayload(false), async (req, res) => {
    try {
        req.body.ownerId = req.user.id;
        const book = await req.withTransaction((transaction) =>
            bookRepository.create(req.body, transaction)
        );
        return res.status(201).json(book);
    } catch (error) {
        if (canSafelyFallbackWrite(error)) {
            try {
                const book = await bookRepository.createFallback(req.body);
                return res.status(201).json(book);
            } catch (fallbackError) {
                return res.status(500).json({ message: fallbackError.message || 'Não foi possível salvar o livro.' });
            }
        }
        console.error('[API Books] Erro ao criar obra:', error);
        return res.status(error.status || 500).json({ message: error.message || 'Erro ao criar obra.' });
    }
});

router.put('/:id', authMiddleware, validateId, validateBookPayload(true), transactionMiddleware, async (req, res) => {
    const id = Number(req.params.id);
    const ownerId = req.user.id;
    try {
        let book;
        try {
            book = await req.withTransaction((transaction) => bookRepository.update(id, req.body, transaction, ownerId));
            if (!book && process.env.NODE_ENV !== "production") book = bookRepository.updateFallback(id, req.body, ownerId);
        } catch (error) {
            if (!canSafelyFallbackWrite(error)) throw error;
            book = bookRepository.updateFallback(id, req.body, ownerId);
        }
        if (!book) return res.status(404).json({ message: 'Obra não encontrada.' });
        return res.json(book);
    } catch (error) {
        console.error('[API Books] Erro ao editar obra:', error);
        return res.status(error.status || 500).json({ message: error.status ? error.message : 'Não foi possível editar o livro.' });
    }
});

router.delete('/:id', authMiddleware, transactionMiddleware, validateId, async (req, res) => {
    const id = Number(req.params.id);
    const ownerId = req.user.id;
    const isAdmin = (process.env.CATALOG_ADMIN_IDS || "").split(",").some((entry) => entry.trim() === String(ownerId));
    try {
        const removed = await req.withTransaction((transaction) =>
            bookRepository.remove(id, transaction, ownerId, isAdmin)
        );
        if (!removed) return res.status(404).json({ message: 'Obra não encontrada.' });
        return res.json({ message: 'Obra excluída com sucesso.' });
    } catch (error) {
        if (canSafelyFallbackWrite(error)) {
            const removed = await bookRepository.removeFallback(id, ownerId, isAdmin);
            if (!removed) return res.status(404).json({ message: 'Obra não encontrada.' });
            return res.json({ message: 'Obra excluída com sucesso.' });
        }
        console.error('[API Books] Erro ao excluir obra:', error);
        return res.status(error.status || 500).json({ message: error.message || 'Erro ao excluir obra.' });
    }
});

module.exports = router;
