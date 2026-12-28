let resumenAnalisis = [];

export function limpiarResumenAnalisis() {
    resumenAnalisis = [];
}

export function agregarResultadoResumen(
    modulo,
    estado,
    diferencia = 0,
    detalle = ''
) {
    resumenAnalisis.push({
        modulo,
        estado,
        diferencia: diferencia || 0,
        detalle
    });
}

export function obtenerResumenAnalisis() {
    return resumenAnalisis;
}

export function generarResumenAnalisisHTML() {
    if (!resumenAnalisis || resumenAnalisis.length === 0) {
        return '';
    }

    const prioridadEstados = {
        error: 1,
        warning: 2,
        ok: 3,
        info: 4
    };

    function obtenerPesoEstado(estado) {
        switch (estado) {
            case 'error':
                return 3000000;

            case 'warning':
                return 1000000;

            case 'ok':
                return 1000;

            case 'info':
            default:
                return 0;
        }
    }

    const iconosEstados = {
        error: '🔴',
        warning: '🟠',
        ok: '🟢',
        info: '⚪'
    };

    const textosEstados = {
        error: 'Discrepancia detectada',
        warning: 'Revisar información',
        ok: 'Correcto',
        info: 'Sin información relevante'
    };

    const resumenOrdenado = [...resumenAnalisis]
        .sort((a, b) => {
            const pesoA =
                obtenerPesoEstado(a.estado) +
                Math.abs(a.diferencia || 0);

            const pesoB =
                obtenerPesoEstado(b.estado) +
                Math.abs(b.diferencia || 0);

            return pesoB - pesoA;
        });

    const resumenHTML = resumenOrdenado
        .map(item => {
            const icono =
                iconosEstados[item.estado] || '⚪';

            let detalle =
                item.detalle ||
                textosEstados[item.estado] ||
                'Sin información relevante';

            if (
                item.diferencia &&
                Math.abs(item.diferencia) > 0
            ) {
                detalle +=
                    ` → Diferencia ${formatCurrency(
                        Math.abs(item.diferencia)
                    )}`;
            }

            return `
                <div style="
                    padding:10px;
                    margin-bottom:8px;
                    border-radius:8px;
                    background:#f5f5f5;
                    border-left:6px solid ${
                        item.estado === 'error'
                            ? '#d32f2f'
                            : item.estado === 'warning'
                            ? '#f57c00'
                            : item.estado === 'ok'
                            ? '#388e3c'
                            : '#9e9e9e'
                    };
                ">
                    <strong>
                        ${icono} ${item.modulo}
                    </strong>

                    <div style="
                        margin-top:4px;
                        font-size:14px;
                    ">
                        ${detalle}
                    </div>
                </div>
            `;
        })
        .join('');

    return `
        <div style="
            border:2px solid #ddd;
            border-radius:12px;
            padding:15px;
            margin-bottom:20px;
            background:#fafafa;
        ">
            <h2 style="
                margin-top:0;
                margin-bottom:15px;
            ">
                🚦 Resumen: Análisis MEC
            </h2>

            ${resumenHTML}
        </div>
    `;
}

function formatCurrency(value) {
    return new Intl.NumberFormat('es-CL', {
        style: 'currency',
        currency: 'CLP'
    }).format(value);
}