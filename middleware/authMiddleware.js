const jwt = require('jsonwebtoken');

function authMiddleware(req, res, next) {
    const authorization = req.headers.authorization;

    if (!authorization || !authorization.startsWith('Bearer ')) {
        return res.status(401).json({ message: 'Token de autenticação não informado.' });
    }

    const token = authorization.slice('Bearer '.length).trim();
    if (!token) {
        return res.status(401).json({ message: 'Token de autenticação não informado.' });
    }

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET || 'atlas_super_secret_key_123_galaxy');
        req.user = decoded;
        return next();
    } catch (error) {
        return res.status(401).json({ message: 'Token inválido ou expirado.' });
    }
}

module.exports = authMiddleware;
