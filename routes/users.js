const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const userRepository = require('../repositories/userRepository');
const authMiddleware = require('../middleware/authMiddleware');
const transactionMiddleware = require('../middleware/transaction');
const { parsePagination, paginatedResponse } = require('../utils/pagination');
const { canSafelyFallbackWrite } = require('../utils/databaseErrors');

function hashPassword(password) {
    return crypto.createHash('sha256').update(password).digest('hex');
}

function validProfilePhoto(photo) {
    if (typeof photo !== 'string' || photo.length > Math.ceil(2 * 1024 * 1024 / 3) * 4 + 32) return false;
    const match = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(photo);
    if (!match || match[2].length % 4 !== 0) return false;
    const bytes = Buffer.from(match[2], 'base64');
    if (bytes.length > 2 * 1024 * 1024) return false;
    return match[1] === 'png'
        ? bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
        : bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'));
}

router.get('/', async (req, res) => {
    const page = parsePagination(req.query);
    if (page.error) return res.status(400).json({ message: page.error });

    try {
        const result = await userRepository.findAllPublic(page.offset, page.limit);
        if (result.source === 'fallback') res.set('X-Data-Source', 'local-fallback');
        if (result.source === 'combined') res.set('X-Data-Source', 'sql+fallback');
        return res.status(200).json(paginatedResponse(result, page.offset, page.limit));
    } catch (err) {
        console.error('[API Users] Erro ao consultar leitores no PostgreSQL:', err);
        return res.status(500).json({ message: 'Erro ao obter usuários do banco de dados.' });
    }
});

// Obter Perfil do Usuário Autenticado
router.get('/profile', authMiddleware, async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
        const user = await userRepository.findById(req.user.id);

        if (!user) {
            return res.status(404).json({ message: 'Usuário não encontrado.' });
        }

        if (user._fallback) res.set('X-Data-Source', 'local-fallback');
        const { senha, ...userSemSenha } = user;
        res.status(200).json(userSemSenha);
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Erro ao obter dados de perfil.' });
    }
});

// Atualizar Perfil do Usuário Autenticado
router.put('/profile', authMiddleware, transactionMiddleware, async (req, res) => {
    try {
        const { nome, nascimento, senha, senhaAtual, endereco, foto } = req.body || {};
        const fields = {};
        if (nome !== undefined && (typeof nome !== 'string' || !nome.trim() || nome.trim().length > 100)) {
            return res.status(400).json({ message: 'Informe um nome com até 100 caracteres.' });
        }
        if (nome !== undefined) fields.nome = nome.trim();
        if (nascimento !== undefined) {
            const data = typeof nascimento === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(nascimento) ? new Date(nascimento) : null;
            if (nascimento !== null && (!data || !Number.isFinite(data.getTime()) || data.toISOString().slice(0, 10) !== nascimento || data.getUTCFullYear() < 1)) {
                return res.status(400).json({ message: 'Informe uma data de nascimento válida.' });
            }
            fields.nascimento = nascimento;
        }
        if (endereco !== undefined) {
            if (endereco !== null && (typeof endereco !== 'string' || endereco.trim().length > 500)) {
                return res.status(400).json({ message: 'Informe um endereço com até 500 caracteres.' });
            }
            fields.endereco = endereco?.trim() || null;
        }
        if (foto !== undefined) {
            if (foto !== null && !validProfilePhoto(foto)) {
                return res.status(400).json({ message: 'Selecione uma foto PNG ou JPEG de até 2 MB.' });
            }
            fields.foto = foto;
        }
        let currentPasswordHash;
        if (senha !== undefined) {
            if (typeof senhaAtual !== 'string' || !senhaAtual || typeof senha !== 'string' || senha.length < 8 || senha.length > 128 || !senha.trim()) {
                return res.status(400).json({ message: 'Informe a senha atual e uma nova senha de 8 a 128 caracteres.' });
            }
            currentPasswordHash = hashPassword(senhaAtual);
            fields.senha = hashPassword(senha);
        }

        let usuarioAtualizado;
        let usingFallback = false;
        try {
            usuarioAtualizado = await req.withTransaction((transaction) =>
                userRepository.update(req.user.id, fields, transaction, currentPasswordHash)
            );
        } catch (error) {
            if (!canSafelyFallbackWrite(error)) throw error;

            console.warn('[Fallback] PostgreSQL indisponível ao atualizar perfil; usando users.json.');
            usuarioAtualizado = userRepository.updateFallback(req.user.id, fields, currentPasswordHash);
            usingFallback = Boolean(usuarioAtualizado);
        }
        if (!usuarioAtualizado) {
            return res.status(404).json({ message: 'Usuário não encontrado.' });
        }

        if (usingFallback) res.set('X-Data-Source', 'local-fallback');
        res.status(200).json({
            message: 'Perfil atualizado com sucesso.',
            ...(usingFallback ? {
                storage: 'local-fallback',
                warning: 'PostgreSQL indisponível; alteração salva somente em users.json.'
            } : {}),
            user: {
                id: usuarioAtualizado.id,
                nome: usuarioAtualizado.nome,
                email: usuarioAtualizado.email,
                usuario: usuarioAtualizado.usuario
            }
        });
    } catch (err) {
        console.error(err);
        res.status(err.status || 500).json({ message: err.status ? err.message : 'Erro ao atualizar dados de perfil.' });
    }
});

// Excluir Conta do Usuário Autenticado
router.delete('/profile', authMiddleware, transactionMiddleware, async (req, res) => {
    try {
        let removed;
        let usingFallback = false;
        try {
            removed = await req.withTransaction((transaction) =>
                userRepository.remove(req.user.id, transaction)
            );
        } catch (error) {
            if (!canSafelyFallbackWrite(error)) throw error;

            console.warn('[Fallback] PostgreSQL indisponível ao excluir perfil; usando users.json.');
            removed = userRepository.removeFallback(req.user.id);
            usingFallback = removed;
        }
        if (!removed) {
            return res.status(404).json({ message: 'Usuário não encontrado.' });
        }

        if (usingFallback) res.set('X-Data-Source', 'local-fallback');
        res.status(200).json({
            message: 'Conta excluída com sucesso.',
            ...(usingFallback ? {
                storage: 'local-fallback',
                warning: 'PostgreSQL indisponível; conta excluída somente de users.json.'
            } : {})
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Erro ao excluir conta.' });
    }
});

module.exports = router;


