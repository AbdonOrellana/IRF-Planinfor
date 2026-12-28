// Ventana "Usuarios" del panel web: usuarios del panel y trabajadores de la app (solo administradores).
import { tryFetchWithFallback } from './api.js';
import { mostrarConfirmacionCustom } from './dialogs.js';
import { escapeHTML, showToast } from './utils.js';

const NOMBRE_ROL = { administrador: 'Administrador', prevencionista: 'Prevencionista' };

// Cada lista define su ruta, sus campos y sus textos; el resto de la ventana es común a ambas
const LISTAS = {
    usuarios: {
        ruta: '/api/usuarios',
        clave: 'username',
        ayuda: 'Personas que entran a esta página web para revisar los IRF. Un administrador además puede usar esta ventana.',
        tituloNuevo: 'Agregar usuario',
        detalle: u => NOMBRE_ROL[u.rol] || u.rol,
        campos: (u) => `
            <div class="form-group">
                <label for="admin-username">Usuario</label>
                <input type="text" id="admin-username" name="username" value="${escapeHTML(u?.username)}" ${u ? 'readonly' : ''} required minlength="3" maxlength="50" autocomplete="off" placeholder="Ej: juan.perez">
            </div>
            <div class="form-group">
                <label for="admin-password">${u ? 'Nueva contraseña' : 'Contraseña'}</label>
                <input type="text" id="admin-password" name="password" ${u ? '' : 'required'} minlength="8" maxlength="100" autocomplete="off" placeholder="${u ? 'Vacía = no cambiarla' : 'Mínimo 8 caracteres'}">
            </div>
            <div class="form-group">
                <label for="admin-rol">Rol</label>
                <select id="admin-rol" name="rol">
                    ${Object.entries(NOMBRE_ROL).reverse().map(([rol, texto]) => `<option value="${rol}" ${u?.rol === rol ? 'selected' : ''}>${texto}</option>`).join('')}
                </select>
            </div>`,
        avisoEliminar: 'Perderá el acceso al panel de inmediato. Los IRF no se borran.'
    },
    trabajadores: {
        ruta: '/api/trabajadores',
        clave: 'nombre',
        ayuda: 'Personas que aparecen en la app de terreno. Cada equipo recibe los cambios al abrir la app con señal.',
        tituloNuevo: 'Agregar trabajador',
        detalle: t => t.cargo,
        campos: (t) => `
            <div class="form-group">
                <label for="admin-nombre">Nombre completo</label>
                <input type="text" id="admin-nombre" name="nombre" value="${escapeHTML(t?.nombre)}" ${t ? 'readonly' : ''} required minlength="3" maxlength="100" autocomplete="off" placeholder="Nombre y apellidos">
            </div>
            <div class="form-group">
                <label for="admin-cargo">Cargo</label>
                <input type="text" id="admin-cargo" name="cargo" value="${escapeHTML(t?.cargo)}" required maxlength="100" autocomplete="off" placeholder="Ej: Operador">
            </div>`,
        avisoEliminar: 'Dejará de aparecer en la app. Los IRF donde figura no se borran.'
    }
};

let listaActual = 'usuarios';
let registros = [];
let editando = null; // registro en edición, o null si se agrega uno nuevo

const el = (id) => document.getElementById(id);

async function pedir(ruta, method = 'GET', datos) {
    const res = await tryFetchWithFallback(ruta, { method, ...(datos ? { body: JSON.stringify(datos) } : {}) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || 'El servidor no pudo completar la acción.');
    return json;
}

const mensajeError = (e) => (e instanceof TypeError ? 'No se pudo conectar con el servidor.' : e.message);

function mostrarErrorFormulario(texto) {
    el('admin-error').textContent = texto || '';
    el('admin-error').style.display = texto ? 'block' : 'none';
}

function dibujarFormulario() {
    const lista = LISTAS[listaActual];
    el('admin-form-titulo').textContent = editando ? `Editar a ${editando[lista.clave]}` : lista.tituloNuevo;
    el('admin-form-campos').innerHTML = lista.campos(editando);
    el('admin-form-guardar').textContent = editando ? 'Guardar cambios' : 'Agregar';
    el('admin-form-cancelar').style.display = editando ? '' : 'none';
    mostrarErrorFormulario('');
}

const normalizar = (t) => String(t || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function dibujarLista() {
    const lista = LISTAS[listaActual];
    const texto = normalizar(el('admin-buscar').value);
    const visibles = registros.filter(r => normalizar(r[lista.clave] + ' ' + lista.detalle(r)).includes(texto));
    el('admin-cuenta').textContent = `${visibles.length} de ${registros.length}`;
    el('admin-lista').innerHTML = visibles.map(r => {
        const propio = listaActual === 'usuarios' && r.username === sessionStorage.getItem('irf_auth_usuario');
        const nombre = escapeHTML(r[lista.clave]);
        return `
            <li class="admin-fila">
                <div class="admin-fila-texto"><strong>${nombre}${propio ? ' (usted)' : ''}</strong><span>${escapeHTML(lista.detalle(r))}</span></div>
                <button type="button" class="admin-btn" data-accion="editar" data-clave="${nombre}" aria-label="Editar a ${nombre}">Editar</button>
                ${propio ? '' : `<button type="button" class="admin-btn admin-btn-eliminar" data-accion="eliminar" data-clave="${nombre}" aria-label="Eliminar a ${nombre}">Eliminar</button>`}
            </li>`;
    }).join('') || '<li class="admin-vacio">No hay nombres que coincidan.</li>';
}

async function cargarLista() {
    const pedida = listaActual;
    try {
        const json = await pedir(LISTAS[pedida].ruta);
        if (pedida !== listaActual) return; // cambió de pestaña mientras cargaba
        registros = json[pedida];
        dibujarLista();
    } catch (e) {
        if (pedida !== listaActual) return;
        registros = [];
        el('admin-cuenta').textContent = '';
        el('admin-lista').innerHTML = `<li class="admin-vacio">⚠️ ${escapeHTML(mensajeError(e))}</li>`;
    }
}

function cambiarLista(nombre) {
    listaActual = nombre;
    editando = null;
    registros = [];
    document.querySelectorAll('#admin-overlay [data-lista]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lista === nombre)));
    el('admin-ayuda').textContent = LISTAS[nombre].ayuda;
    el('admin-buscar').value = '';
    el('admin-cuenta').textContent = '';
    el('admin-lista').innerHTML = '<li class="admin-vacio">Cargando...</li>';
    dibujarFormulario();
    return cargarLista();
}

async function guardar(e) {
    e.preventDefault();
    const { ruta, clave } = LISTAS[listaActual];
    const datos = Object.fromEntries(new FormData(e.target));
    const boton = el('admin-form-guardar');
    boton.disabled = true;
    mostrarErrorFormulario('');
    try {
        const json = editando
            ? await pedir(`${ruta}/${encodeURIComponent(editando[clave])}`, 'PUT', datos)
            : await pedir(ruta, 'POST', datos);
        if (json.token) sessionStorage.setItem('irf_auth_token', json.token);
        showToast(editando ? '✅ Cambios guardados' : `✅ ${escapeHTML(datos[clave])} fue agregado`, 'success');
        editando = null;
        dibujarFormulario();
        await cargarLista();
    } catch (err) {
        mostrarErrorFormulario(mensajeError(err));
    } finally {
        boton.disabled = false;
    }
}

async function eliminar(registro) {
    const { ruta, clave, avisoEliminar } = LISTAS[listaActual];
    const ok = await mostrarConfirmacionCustom({
        title: `¿Eliminar a ${registro[clave]}?`,
        message: avisoEliminar,
        confirmText: 'Sí, eliminar',
        type: 'danger'
    });
    if (!ok) return;
    try {
        await pedir(`${ruta}/${encodeURIComponent(registro[clave])}`, 'DELETE');
        showToast(`${escapeHTML(registro[clave])} fue eliminado`, 'success');
    } catch (e) {
        showToast(escapeHTML(mensajeError(e)), 'danger');
    }
    editando = null;
    dibujarFormulario();
    await cargarLista();
}

export function abrirAdministracion() {
    el('admin-overlay').style.display = 'flex';
    cambiarLista('usuarios');
}

export function cerrarAdministracion() {
    el('admin-overlay').style.display = 'none';
}

// Guarda quién inició sesión (sin datos, la cierra) y muestra el botón solo a los administradores.
// El permiso real lo valida siempre el servidor.
export function actualizarSesionAdministracion(usuario) {
    if (usuario !== undefined) {
        if (usuario) {
            sessionStorage.setItem('irf_auth_usuario', usuario.username);
            sessionStorage.setItem('irf_auth_rol', usuario.role);
        } else {
            sessionStorage.removeItem('irf_auth_usuario');
            sessionStorage.removeItem('irf_auth_rol');
            cerrarAdministracion();
        }
    }
    el('btn-administracion').style.display = sessionStorage.getItem('irf_auth_rol') === 'administrador' ? 'inline-flex' : 'none';
}

// El rol pudo cambiar después de iniciar sesión: se le pregunta al servidor para mostrar u ocultar el botón
// sin tener que cerrar sesión. Si no se puede consultar, queda como estaba.
export async function refrescarRol() {
    const token = sessionStorage.getItem('irf_auth_token');
    if (!token) return;
    try {
        const { status } = await tryFetchWithFallback('/api/usuarios');
        // Si entre medio se cerró o cambió la sesión, la respuesta ya no corresponde
        if (sessionStorage.getItem('irf_auth_token') !== token || (status !== 200 && status !== 403)) return;
        const datos = Uint8Array.from(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
        const { sub } = JSON.parse(new TextDecoder().decode(datos));
        const role = status === 200 ? 'administrador' : 'prevencionista';
        actualizarSesionAdministracion({ username: sub, role });
        if (role !== 'administrador') cerrarAdministracion();
    } catch (e) {
        console.warn('No se pudo consultar el rol del usuario:', e);
    }
}

export function iniciarAdministracion() {
    el('btn-administracion').addEventListener('click', abrirAdministracion);
    el('admin-cerrar').addEventListener('click', cerrarAdministracion);
    el('admin-form').addEventListener('submit', guardar);
    el('admin-form-cancelar').addEventListener('click', () => { editando = null; dibujarFormulario(); });
    el('admin-buscar').addEventListener('input', dibujarLista);
    document.querySelectorAll('#admin-overlay [data-lista]').forEach(b => b.addEventListener('click', () => cambiarLista(b.dataset.lista)));
    el('admin-lista').addEventListener('click', (e) => {
        const boton = e.target.closest('[data-accion]');
        if (!boton) return;
        const registro = registros.find(r => r[LISTAS[listaActual].clave] === boton.dataset.clave);
        if (!registro) return;
        if (boton.dataset.accion === 'eliminar') return eliminar(registro);
        editando = registro;
        dibujarFormulario();
        el(listaActual === 'usuarios' ? 'admin-password' : 'admin-cargo').focus();
    });
    actualizarSesionAdministracion();
}
