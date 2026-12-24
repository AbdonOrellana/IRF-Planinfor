// Lista de trabajadores (nombre → cargo). La administra el panel web; la app la descarga con señal y guarda
// una copia para usarla sin conexión. Hasta la primera descarga se usa la lista incluida en la app (appData.js).
import { trabajadoresMap } from './data/appData.js';
import { tryFetchWithFallback } from './api.js';

const TRABAJADORES_KEY = 'irf_trabajadores';

// Se modifica el mismo objeto porque todas las pantallas lo comparten
function aplicar(lista) {
    Object.keys(trabajadoresMap).forEach(nombre => delete trabajadoresMap[nombre]);
    lista.forEach(({ nombre, cargo }) => { trabajadoresMap[nombre] = cargo; });
}

export function cargarTrabajadoresGuardados() {
    try {
        const guardados = JSON.parse(localStorage.getItem(TRABAJADORES_KEY));
        if (Array.isArray(guardados)) aplicar(guardados);
    } catch (e) {
        console.warn('No se pudo leer la lista de trabajadores guardada:', e);
    }
}

let descargaEnCurso = null;

// Sin señal, o con un servidor sin esta función, se sigue con la lista que ya tiene el equipo
export function actualizarTrabajadores() {
    if (!navigator.onLine) return Promise.resolve();
    descargaEnCurso ??= descargar().finally(() => { descargaEnCurso = null; });
    return descargaEnCurso;
}

async function descargar() {
    try {
        const response = await tryFetchWithFallback('/api/trabajadores');
        if (!response.ok) return;
        const { trabajadores } = await response.json();
        if (!Array.isArray(trabajadores)) return;
        aplicar(trabajadores);
        localStorage.setItem(TRABAJADORES_KEY, JSON.stringify(trabajadores));
    } catch (e) {
        console.warn('No se pudo actualizar la lista de trabajadores:', e);
    }
}
