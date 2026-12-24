// Administración desde la web: usuarios del panel y trabajadores que usa la app (solo rol "administrador").
import express from 'express';
import {
    hayPostgres, findUser, listUsers, crearUsuario, actualizarUsuario, deleteUser,
    listarTrabajadores, crearTrabajador, actualizarTrabajador, eliminarTrabajador
} from './db.js';
import { hashPassword, signToken, requireAuth, requireAdmin, errorPassword, ROLES } from './auth.js';

export const administracion = express.Router();

const limpiar = (t) => String(t ?? '').trim().replace(/\s+/g, ' ');
const NOMBRE_USUARIO = /^[\p{L}\p{N}._-]{3,50}$/u;
const NOMBRE_TRABAJADOR = /^\p{L}[\p{L}\p{M} .'’-]{2,99}$/u;
const MAX_CARGO = 100;

// Estos datos viven solo en PostgreSQL: con el respaldo JSON los cambios se perderían al reconectar
function requierePostgres(req, res, next) {
    if (!hayPostgres()) return res.status(503).json({ error: 'La base de datos no está disponible. Intente nuevamente en unos minutos.' });
    next();
}

const soloAdmin = [requireAuth, requireAdmin, requierePostgres];

// Ejecuta la acción y responde 500 si algo falla
const manejar = (accion) => async (req, res) => {
    try {
        await accion(req, res);
    } catch (err) {
        console.error(`Error en ${req.method} ${req.path}:`, err);
        res.status(500).json({ error: 'Error en la base de datos' });
    }
};

// ------------------ Usuarios del panel ------------------

administracion.get('/api/usuarios', soloAdmin, manejar(async (req, res) => {
    res.json({ success: true, usuarios: await listUsers() });
}));

administracion.post('/api/usuarios', soloAdmin, manejar(async (req, res) => {
    const username = String(req.body?.username ?? '').trim();
    const password = String(req.body?.password ?? '');
    const rol = req.body?.rol || 'prevencionista';

    if (!NOMBRE_USUARIO.test(username)) {
        return res.status(400).json({ error: 'El usuario debe tener entre 3 y 50 caracteres, sin espacios (letras, números, punto, guion).' });
    }
    if (!ROLES.includes(rol)) return res.status(400).json({ error: 'Rol inválido' });
    const error = errorPassword(password);
    if (error) return res.status(400).json({ error });

    if (!(await crearUsuario(username, hashPassword(password), rol))) {
        return res.status(409).json({ error: `Ya existe el usuario "${username}".` });
    }
    res.status(201).json({ success: true });
}));

// Cambia la contraseña y/o el rol
administracion.put('/api/usuarios/:username', soloAdmin, manejar(async (req, res) => {
    const { username } = req.params;
    const password = String(req.body?.password ?? '');
    const rol = req.body?.rol || null;
    const esPropio = username === req.user.sub;

    if (!password && !rol) return res.status(400).json({ error: 'No hay cambios que guardar' });
    if (rol && !ROLES.includes(rol)) return res.status(400).json({ error: 'Rol inválido' });
    if (esPropio && rol && rol !== 'administrador') {
        return res.status(400).json({ error: 'No puede quitarse a sí mismo el rol de administrador.' });
    }
    const error = password && errorPassword(password);
    if (error) return res.status(400).json({ error });

    if (!(await actualizarUsuario(username, password ? hashPassword(password) : null, rol))) {
        return res.status(404).json({ error: `No existe el usuario "${username}".` });
    }
    // Cambiar la contraseña cierra las sesiones de ese usuario: quien cambia la suya recibe una sesión nueva
    res.json({ success: true, ...(esPropio && password ? { token: signToken(await findUser(username)) } : {}) });
}));

// Como nadie puede eliminarse ni quitarse el rol a sí mismo, siempre queda al menos un administrador
administracion.delete('/api/usuarios/:username', soloAdmin, manejar(async (req, res) => {
    const { username } = req.params;
    if (username === req.user.sub) return res.status(400).json({ error: 'No puede eliminar su propio usuario.' });
    if (!(await deleteUser(username))) return res.status(404).json({ error: `No existe el usuario "${username}".` });
    res.json({ success: true });
}));

// ------------------ Trabajadores de la app ------------------

// Sin sesión: la app del terreno no inicia sesión y necesita la lista
administracion.get('/api/trabajadores', requierePostgres, manejar(async (req, res) => {
    res.json({ success: true, trabajadores: await listarTrabajadores() });
}));

function errorCargo(cargo) {
    return !cargo || cargo.length > MAX_CARGO ? `Ingrese el cargo (máximo ${MAX_CARGO} caracteres).` : null;
}

administracion.post('/api/trabajadores', soloAdmin, manejar(async (req, res) => {
    const nombre = limpiar(req.body?.nombre);
    const cargo = limpiar(req.body?.cargo);
    if (!NOMBRE_TRABAJADOR.test(nombre)) {
        return res.status(400).json({ error: 'Ingrese el nombre completo, solo con letras (entre 3 y 100 caracteres).' });
    }
    const error = errorCargo(cargo);
    if (error) return res.status(400).json({ error });
    if (!(await crearTrabajador(nombre, cargo))) {
        return res.status(409).json({ error: `"${nombre}" ya está en la lista.` });
    }
    res.status(201).json({ success: true });
}));

administracion.put('/api/trabajadores/:nombre', soloAdmin, manejar(async (req, res) => {
    const cargo = limpiar(req.body?.cargo);
    const error = errorCargo(cargo);
    if (error) return res.status(400).json({ error });
    if (!(await actualizarTrabajador(req.params.nombre, cargo))) {
        return res.status(404).json({ error: 'El trabajador ya no está en la lista.' });
    }
    res.json({ success: true });
}));

administracion.delete('/api/trabajadores/:nombre', soloAdmin, manejar(async (req, res) => {
    if (!(await eliminarTrabajador(req.params.nombre))) {
        return res.status(404).json({ error: 'El trabajador ya no está en la lista.' });
    }
    res.json({ success: true });
}));
