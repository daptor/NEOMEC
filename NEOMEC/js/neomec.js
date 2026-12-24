"use strict";

if (!window.supabase || typeof window.supabase.createClient !== "function") {
    throw new Error("No se encontró Supabase JS. Carga la biblioteca de Supabase antes de este archivo.");
}

const SUPABASE_URL = "https://afaotstfifpnjhtcqpqp.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_C5zkVYtclEDvEqc3Q2Oggg_Zr4_irKb";

// Cada pestaña mantiene su propia sesión de autenticación.
// Con localStorage (valor predeterminado de Supabase), iniciar sesión como
// otro participante en una segunda ventana del mismo origen reemplaza la
// sesión de la primera y puede ocultar controles del creador de la reunión.
// sessionStorage está aislado por pestaña y mantiene Supabase como autoridad
// de identidad; no modifica ni debilita las comprobaciones del servidor.
const supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY,
    {
        auth: {
            storage: window.sessionStorage,
            storageKey: "neomec-supabase-auth",
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true
        }
    }
);

// Compartir el cliente autenticado con módulos nativos de NEOMEC.
window.NEOMEC_SUPABASE = supabaseClient;

async function restaurarSesionNEOMEC() {
    try {
        // getSession recupera la sesión persistida en sessionStorage y renueva
        // el token si corresponde. getUser confirma la identidad ante Auth.
        const { data: sessionData, error: sessionError } = await supabaseClient.auth.getSession();
        if (sessionError) throw sessionError;
        if (!sessionData || !sessionData.session) return;

        const { data: userData, error: userError } = await supabaseClient.auth.getUser();
        if (userError) throw userError;
        if (!userData || !userData.user) return;

        await cargarPerfilNEOMECDesdeUsuario(userData.user);
    } catch (error) {
        console.error("NEOMEC - No fue posible restaurar la sesión vigente:", error);
        const mensaje = document.getElementById("accessMessage");
        if (mensaje) mensaje.textContent = "No fue posible recuperar tu sesión. Puedes ingresar nuevamente con tus credenciales.";
        mostrarPantalla("accessCard");
    }
}

class Persona {
    constructor(id, nombre, identificador) {
        this.id = id;
        this.nombre = nombre;
        this.identificador = identificador;
    }
}

class Cuenta {
    constructor(id, identificador, estado, personaId = null) {
        this.id = id;
        this.identificador = identificador;
        this.estado = estado;
        this.personaId = personaId;
    }
}

class Organizacion {
    constructor(id, nombre, tipo, estado = "ACTIVA") {
        this.id = id;
        this.nombre = nombre;
        this.tipo = tipo;
        this.estado = estado;
    }
}

class Relacion {
    constructor(
        id,
        personaId,
        entidadTipo,
        entidadId,
        tipoRelacion,
        estado,
        cargo = null,
        fechaInicio = null,
        fechaFin = null
    ) {
        this.id = id;
        this.personaId = personaId;
        this.entidadTipo = entidadTipo;
        this.entidadId = entidadId;
        this.tipoRelacion = tipoRelacion;
        this.estado = estado;
        this.cargo = cargo;
        this.fechaInicio = fechaInicio;
        this.fechaFin = fechaFin;
    }
}

class Contexto {
    constructor(id, tipo, origen, entidadId = null, nombreEntidad = null, cargo = null) {
        this.id = id;
        this.tipo = tipo;
        this.origen = origen;
        this.entidadId = entidadId;
        this.nombreEntidad = nombreEntidad;
        this.cargo = cargo;
    }
}

class Servicio {
    constructor(id, nombre) {
        this.id = id;
        this.nombre = nombre;
    }
}

class Uso {
    constructor(id, servicioId, contextoId) {
        this.id = id;
        this.servicioId = servicioId;
        this.contextoId = contextoId;
    }
}

class Resultado {
    constructor(id, tipo, datos) {
        this.id = id;
        this.tipo = tipo;
        this.datos = datos;
    }
}

const NEOMEC = {
    persona: null,
    cuenta: null,
    organizaciones: [],
    relaciones: [],
    contextos: [],
    contextosDisponibles: [],
    servicios: [],
    usos: [],
    resultados: [],
    errorContextosOrganizacionales: "",
    contextoActivo: null,
    afiliacionesSindicales: [],
    verificacionAfiliacionSindical: "PENDIENTE",
    errorVerificacionAfiliacionSindical: ""
};

// Exponer el mismo objeto de contexto para los módulos independientes de NEOMEC.
window.NEOMEC = NEOMEC;

let cuentaPendiente = null;
let solicitudSindicalPendiente = null;
let misSolicitudesRefreshTimer = null;
let misSolicitudesRefreshEnCurso = false;
let misSolicitudesRealtimeChannel = null;
let misSolicitudesSnapshot = null;
let bandejaSolicitudesRefreshTimer = null;
let bandejaSolicitudesRealtimeChannel = null;
let bandejaSolicitudesRefreshEnCurso = false;
let solicitudFederacionPendiente = null;

const DEFINICION_CONTEXTOS = {
    PERSONA: {
        titulo: "Persona",
        descripcion: "Gestión y análisis personales.",
        requierePersona: true
    },
    SINDICATO: {
        titulo: "Sindicato",
        descripcion: "Gestión y análisis dentro de un contexto sindical.",
        requierePersona: true,
        relacionRequerida: "SINDICATO"
    },
    FEDERACION: {
        titulo: "Federación",
        descripcion: "Gestión y análisis dentro de un contexto federativo.",
        requierePersona: true,
        relacionRequerida: "FEDERACION"
    }
};

// Matriz inicial de facultades por cargo. En esta etapa solo las herramientas
// laborales existentes están habilitadas funcionalmente. Las facultades futuras
// se documentan como pendientes y NO se presentan como permisos de seguridad.
const MATRIZ_FACULTADES_SINDICALES = {
    PRESIDENTE: {
        implementadas: ["herramientas_laborales"],
        pendientes: ["administracion_sindical", "gestion_dirigencia", "supervision_documental"]
    },
    SECRETARIO: {
        implementadas: ["herramientas_laborales"],
        pendientes: ["gestion_documental", "actas_y_acuerdos", "comunicaciones_sindicales"]
    },
    TESORERO: {
        implementadas: ["herramientas_laborales"],
        pendientes: ["gestion_financiera", "cuotas_y_pagos", "informes_financieros"]
    },
    SOCIO: {
        implementadas: ["herramientas_laborales"],
        pendientes: ["consultas_sindicales", "seguimiento_de_solicitudes"]
    }
};

function normalizarCargoSindical(cargo) {
    const valor = String(cargo || "").trim().toUpperCase()
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .replace(/[\s_-]+/g, " ").trim();
    // Las variantes de género representan el mismo cargo institucional.
    if (["SECRETARIO", "SECRETARIA", "SECRETARIO/A", "SECRETARIA/O"].includes(valor)) return "SECRETARIO";
    if (["TESORERO", "TESORERA", "TESORERO/A", "TESORERA/O"].includes(valor)) return "TESORERO";
    if (["PRESIDENTE", "PRESIDENTA", "PRESIDENTE/A"].includes(valor)) return "PRESIDENTE";
    return valor.replace(/\s+/g, "_");
}

// En Federación, Presidencia, Secretaría y Tesorería administran el contexto institucional.
// Esto no amplía el envío desde el sindicato: ese conducto sigue reservado a Secretaría sindical.
function puedeAdministrarCentroFederacion(cargo) {
    return ["PRESIDENTE", "PRESIDENTA", "SECRETARIO", "SECRETARIA", "SECRETARIO/A", "SECRETARIA/O", "TESORERO", "TESORERA", "TESORERO/A", "TESORERA/O"].includes(normalizarCargoSindical(cargo));
}

// Presidencia y Secretaría tienen acceso institucional al Centro, limitado a su propio sindicato.
function puedeAdministrarCentroSindical(cargo) {
    return ["PRESIDENTE", "PRESIDENTA", "SECRETARIO", "SECRETARIA"].includes(normalizarCargoSindical(cargo));
}

function puedeAdministrarVigencia(cargo) {
    return ["PRESIDENTE", "PRESIDENTA", "SECRETARIO", "SECRETARIA", "SECRETARIO/A", "SECRETARIA/O", "TESORERO", "TESORERA", "TESORERO/A", "TESORERA/O", "VIGENCIA_PENDIENTE"].includes(normalizarCargoSindical(cargo));
}

function obtenerFacultadesSindicales(cargo) {
    const cargoNormalizado = normalizarCargoSindical(cargo);
    const matriz = MATRIZ_FACULTADES_SINDICALES[cargoNormalizado];
    return {
        cargo: cargoNormalizado || null,
        implementadas: matriz ? matriz.implementadas.slice() : ["herramientas_laborales"],
        pendientes: matriz ? matriz.pendientes.slice() : ["facultades_especificas_por_definir"]
    };
}

function generarId(prefijo) {
    return prefijo + "-" + Date.now() + "-" + Math.random().toString(36).substring(2, 8);
}

function mostrarPantalla(idMostrar) {
    // El menú flotante de datos pertenece exclusivamente a Construir Cartola.
    // Como se monta en document.body, debe cerrarse explícitamente al navegar
    // hacia cualquier otra pantalla, incluidas bienvenida y acceso.
    const menuDatosCartola = document.getElementById("cartolaFloatingDataMenu");
    if (idMostrar !== "tesoreriaCartolaCard" && menuDatosCartola) {
        menuDatosCartola.hidden = true;
        const panelDatosCartola = document.getElementById("cartolaFloatingDataPanel");
        if (panelDatosCartola) panelDatosCartola.hidden = true;
        menuDatosCartola.querySelector(".cartola-floating-data-trigger")?.setAttribute("aria-expanded", "false");
        const menuDatosPre = document.getElementById("cartolaFloatingPreDataMenu");
        if (menuDatosPre) { menuDatosPre.hidden = true; const panel = document.getElementById("cartolaFloatingPreDataPanel"); if (panel) panel.hidden = true; menuDatosPre.querySelector(".cartola-floating-data-trigger")?.setAttribute("aria-expanded", "false"); }
    }
    if (idMostrar === "accessCard" || idMostrar === "contextCard") actualizarIdentidadIconosContexto(null);
    if (idMostrar !== "centroComunicacionesCard") detenerActualizacionMisSolicitudes();
    if (idMostrar !== "archivoSindicalCard") detenerActualizacionBandejaSolicitudes();
    if (idMostrar !== "centroComunicacionesCard") detenerCentroComunicaciones();
    const pantallas = [
        "welcomeCard",
        "accountTypeCard",
        "unionAccountFormCard",
        "unionReviewCard",
        "federationAccountFormCard",
        "federationReviewCard",
        "accessCard",
        "accountCard",
        "reviewCard",
        "contextCard",
        "contextToolsCard",
        "tesoreriaMenuCard",
        "tesoreriaPresupuestoCard",
        "tesoreriaCartolaCard",
        "tesoreriaCartolaUsoCard",
        "tesoreriaRendicionesCard",
        "vigenciaCard",
        "centroComunicacionesCard",
        "sociosCard",
        "archivoSindicalCard",
        "archivoFederativoCard",
        "mesaSindicalCard",
        "mesaAsistenciaCard",
        "administracionActasCard",
        "federacionSociosCard",
        "agendaCard",
        "mecCard"
    ];

    pantallas.forEach(function(id) {
        const elemento = document.getElementById(id);
        if (elemento) {
            elemento.classList.toggle("hidden", id !== idMostrar);
        }
    });

    // Una sola cabecera reutilizable: se inserta dentro del recuadro activo, nunca en el ancho de la ventana.
    const cabeceraComun = document.getElementById("neomecGlobalAppbar");
    const pantallaActiva = document.getElementById(idMostrar);
    const subtituloComun = document.getElementById("neomecGlobalSubtitle");
    const contextoComun = document.getElementById("neomecActiveContext");
    const personaAutenticadaComun = document.getElementById("neomecAuthenticatedPerson");
    const botonVolverComun = document.getElementById("neomecGlobalBackButton");
    // MEC se ejecuta dentro de su propio documento (mec/app.html) y tiene su propia
    // cabecera. No insertar la cabecera principal de NEOMEC encima del iframe:
    // hacerlo produce la doble pantalla/cabecera que se veía en Herramientas y Recursos.
    // La cabecera común se mantiene dentro de la última pantalla NEOMEC no MEC y se
    // vuelve a mover normalmente cuando se regresa al contexto.
    if (cabeceraComun && pantallaActiva && idMostrar !== "mecCard") {
        pantallaActiva.insertBefore(cabeceraComun, pantallaActiva.firstChild);
    }
    const contextoActual = NEOMEC.contextoActivo;
    const subtitulos = {
        welcomeCard: "Plataforma de gestión y análisis laboral",
        accountTypeCard: "Creación de cuenta",
        unionAccountFormCard: "Cuenta sindical",
        unionReviewCard: "Confirmación de cuenta sindical",
        federationAccountFormCard: "Cuenta federación",
        federationReviewCard: "Confirmación de cuenta federación",
        accessCard: "Acceso a NEOMEC",
        accountCard: "Datos de la cuenta",
        reviewCard: "Confirmación de cuenta",
        contextCard: "Selección de contexto",
        contextToolsCard: contextoActual ? (contextoActual.nombreEntidad || (contextoActual.tipo === "PERSONA" ? "Contexto personal" : contextoActual.tipo)) : "Herramientas del contexto",
        tesoreriaMenuCard: "Tesorería Federativa",
        tesoreriaPresupuestoCard: "Proyecto de Ingresos y Gastos",
        tesoreriaCartolaCard: "CONSTRUIR CARTOLA",
        tesoreriaCartolaUsoCard: "UTILIZAR CARTOLA",
        vigenciaCard: contextoActual ? (contextoActual.tipo === "FEDERACION" ? "Vigencia Federativa" : "Vigencia Sindical") : "Vigencia organizacional",
        centroComunicacionesCard: "Centro de Comunicaciones",
        sociosCard: "Secretaría Sindical",
        archivoSindicalCard: "Archivo Sindical",
        archivoFederativoCard: "Archivo Federativo",
        mesaSindicalCard: "Mesa Sindical Digital",
        mesaAsistenciaCard: "Reuniones y Estadísticas",
        administracionActasCard: "Administración de Actas",
        federacionSociosCard: "Gestión de Sindicatos",
        agendaCard: "Agenda Federativa",
        mecCard: "Herramientas de trabajo"
    };
    if (subtituloComun) subtituloComun.textContent = "Gestión y análisis laboral";

    // La línea de contexto solo se muestra después de entrar a un módulo de trabajo.
    // En bienvenida, acceso, creación de cuenta y selección de contextos no corresponde mostrarla.
    // Estas cuatro pantallas conservan la franja negra y la marca NEOMEC,
    // pero NO muestran contexto activo ni botón de retorno en la cabecera.
    const pantallasSinContextoVisible = ["welcomeCard", "accessCard", "accountTypeCard", "contextCard"];
    const mostrarContextoEnCabecera = !pantallasSinContextoVisible.includes(idMostrar) && Boolean(contextoActual);
    const pantallasPublicas = ["welcomeCard", "accessCard", "accountTypeCard", "unionAccountFormCard", "unionReviewCard", "federationAccountFormCard", "federationReviewCard", "accountCard", "reviewCard"];
    const nombrePersonaAutenticada = NEOMEC.persona && String(NEOMEC.persona.nombre || "").trim();
    const mostrarPersonaAutenticada = Boolean(nombrePersonaAutenticada) && !pantallasPublicas.includes(idMostrar);
    if (personaAutenticadaComun) {
        personaAutenticadaComun.textContent = mostrarPersonaAutenticada ? nombrePersonaAutenticada : "";
        personaAutenticadaComun.classList.toggle("hidden", !mostrarPersonaAutenticada);
        personaAutenticadaComun.setAttribute("aria-hidden", mostrarPersonaAutenticada ? "false" : "true");
        personaAutenticadaComun.title = mostrarPersonaAutenticada ? "Persona que ingresó con esta cuenta" : "";
    }
    if (contextoComun) {
        contextoComun.classList.toggle("hidden", !mostrarContextoEnCabecera);
        contextoComun.setAttribute("aria-hidden", mostrarContextoEnCabecera ? "false" : "true");
        if (mostrarContextoEnCabecera && contextoActual) {
            const tipoVisible = contextoActual.tipo === "SINDICATO" ? "Sindicato" : (contextoActual.tipo === "FEDERACION" ? "Federación" : "Persona");
            const entidadVisible = contextoActual.nombreEntidad || (contextoActual.tipo === "PERSONA" ? "Cuenta personal" : tipoVisible + " seleccionado");
            const cargoVisible = contextoActual.cargo ? " · Cargo: " + contextoActual.cargo : "";
            contextoComun.textContent = "Contexto activo: " + tipoVisible + " · " + entidadVisible + cargoVisible;
        }
    }
    const destinosVolver = {
        accountTypeCard: "welcomeCard",
        unionAccountFormCard: "accountTypeCard",
        unionReviewCard: "unionAccountFormCard",
        federationAccountFormCard: "accountTypeCard",
        federationReviewCard: "federationAccountFormCard",
        accessCard: "welcomeCard",
        accountCard: "accessCard",
        reviewCard: "accountCard",
        contextToolsCard: "contextCard",
        tesoreriaMenuCard: "contextToolsCard",
        tesoreriaPresupuestoCard: "tesoreriaMenuCard",
        tesoreriaCartolaCard: "tesoreriaMenuCard",
        tesoreriaCartolaUsoCard: "tesoreriaMenuCard",
        tesoreriaRendicionesCard: "contextToolsCard",
        vigenciaCard: "contextToolsCard",
        centroComunicacionesCard: "contextToolsCard",
        sociosCard: "contextToolsCard",
        archivoSindicalCard: "contextToolsCard",
        archivoFederativoCard: "contextToolsCard",
        mesaSindicalCard: "contextToolsCard",
        mesaAsistenciaCard: "contextToolsCard",
        administracionActasCard: "contextToolsCard",
        federacionSociosCard: "contextToolsCard",
        agendaCard: "contextToolsCard",
        mecCard: "contextToolsCard"
    };
    if (botonVolverComun) {
        const destino = destinosVolver[idMostrar] || null;
        // La cabecera conserva la navegación en las pantallas que tienen un destino real.
        // En login y selección de tipo, el botón de la cabecera reemplaza al botón inferior duplicado.
        const pantallasSinVolverEnCabecera = ["welcomeCard", "contextCard"];
        const mostrarVolverEnCabecera = Boolean(destino) && !pantallasSinVolverEnCabecera.includes(idMostrar);
        botonVolverComun.classList.toggle("hidden", !mostrarVolverEnCabecera);
        botonVolverComun.setAttribute("aria-hidden", mostrarVolverEnCabecera ? "false" : "true");
        const esHerramientasLaborales = idMostrar === "mecCard";
        const esPantallaContexto = idMostrar === "contextToolsCard" || idMostrar === "tesoreriaMenuCard" || idMostrar === "tesoreriaPresupuestoCard" || idMostrar === "tesoreriaCartolaCard" || idMostrar === "tesoreriaCartolaUsoCard" || idMostrar === "tesoreriaRendicionesCard" || idMostrar === "vigenciaCard" || idMostrar === "sociosCard" || idMostrar === "archivoSindicalCard" || idMostrar === "archivoFederativoCard" || idMostrar === "centroComunicacionesCard" || idMostrar === "federacionSociosCard" || idMostrar === "agendaCard" || idMostrar === "mesaSindicalCard" || idMostrar === "mesaAsistenciaCard" || idMostrar === "administracionActasCard";
        if (esHerramientasLaborales) {
            // Al entrar al módulo se asume que está visible el menú principal de herramientas.
            // Solo las pantallas interiores cambian el mismo botón a "↩ Menu".
            botonVolverComun.dataset.mecView = "menu";
            botonVolverComun.textContent = "Volver al contexto";
            botonVolverComun.setAttribute("aria-label", "Volver al contexto");
        } else {
            botonVolverComun.textContent = esPantallaContexto ? "Volver al contexto" : "Volver";
            botonVolverComun.setAttribute("aria-label", "Volver");
        }
        botonVolverComun.onclick = function () {
            if (esHerramientasLaborales) {
                const frameMEC = document.getElementById("mecFrame");
                if (botonVolverComun.dataset.mecView === "tool") {
                    if (frameMEC && frameMEC.contentWindow) frameMEC.contentWindow.postMessage({ type: "neomec:show-tools-menu" }, window.location.origin);
                } else {
                    // Desde el menú principal de herramientas, vuelve al contexto de NEOMEC.
                    mostrarPantalla("contextToolsCard");
                }
                return;
            }
            if (!destino) return;
            mostrarPantalla(destino);
        };
    }

    limpiarMensajes();
}

function limpiarMensajes() {
    const mensajes = [
        "welcomeMessage",
        "accountTypeMessage",
        "accessMessage",
        "accountMessage",
        "unionAccountMessage",
        "unionReviewMessage",
        "federationAccountMessage",
        "federationReviewMessage",
        "reviewMessage",
        "contextMessage"
    ];

    mensajes.forEach(function(id) {
        const elemento = document.getElementById(id);
        if (elemento) {
            elemento.textContent = "";
        }
    });
}

function mostrarLogin() {
    mostrarPantalla("accessCard");

    const identifier = document.getElementById("accessIdentifier");

    if (identifier) {
        identifier.focus();
    }
}

function mostrarCreacionCuenta() {
    mostrarPantalla("accountTypeCard");
}

function mostrarCuentaPersonal() {
    mostrarPantalla("accountCard");
    const name = document.getElementById("accountName");
    if (name) name.focus();
}

function mostrarCuentaSindical() {
    mostrarPantalla("unionAccountFormCard");
    const nombre = document.getElementById("unionName");
    if (nombre) nombre.focus();
}

function mostrarCuentaFederacion() {
    mostrarPantalla("federationAccountFormCard");
    const nombre = document.getElementById("federationName");
    if (nombre) nombre.focus();
}

function validarSolicitudFederacion(evento) {
    evento.preventDefault();
    const datos = {
        nombreFederacion: obtenerCampo("federationName"),
        vigenteDesde: obtenerCampo("federationVigenciaDesde"),
        vigenteHasta: obtenerCampo("federationVigenciaHasta"),
        registroFederacion: obtenerCampo("federationRegistry"),
        correoFederacion: obtenerCampo("federationEmail").toLowerCase(),
        empresaEmpleadora: obtenerCampo("federationEmployer"),
        rutEmpresa: obtenerCampo("federationEmployerRut"),
        solicitante: {
            nombre: obtenerCampo("federationApplicantName"),
            rut: obtenerCampo("federationApplicantRut"),
            correo: obtenerCampo("federationApplicantEmail").toLowerCase()
        },
        administradores: [
            { cargo: "PRESIDENTE", nombre: obtenerCampo("federationPresidentName"), rut: obtenerCampo("federationPresidentRut"), correo: obtenerCampo("federationPresidentEmail").toLowerCase() },
            { cargo: "SECRETARIO", nombre: obtenerCampo("federationSecretaryName"), rut: obtenerCampo("federationSecretaryRut"), correo: obtenerCampo("federationSecretaryEmail").toLowerCase() },
            { cargo: "TESORERO", nombre: obtenerCampo("federationTreasurerName"), rut: obtenerCampo("federationTreasurerRut"), correo: obtenerCampo("federationTreasurerEmail").toLowerCase() }
        ]
    };
    const mensaje = document.getElementById("federationAccountMessage");
    const obligatorios = [datos.nombreFederacion, datos.correoFederacion, datos.empresaEmpleadora, datos.rutEmpresa, datos.solicitante.nombre, datos.solicitante.rut, datos.solicitante.correo];
    if (obligatorios.some(valor => !valor) || !datos.vigenteDesde || !datos.vigenteHasta || datos.vigenteHasta < datos.vigenteDesde || datos.administradores.some(d => !d.nombre || !d.rut || !d.correo)) {
        mensaje.textContent = "Completa los datos de la Federación, período institucional (fechas válidas), empresa, solicitante y tres administradores.";
        return;
    }
    const ruts = datos.administradores.map(d => normalizarRut(d.rut));
    const correos = datos.administradores.map(d => d.correo);
    if (ruts.some(rut => !rut) || new Set(ruts).size !== 3) {
        mensaje.textContent = "Los tres administradores deben tener RUT informados y distintos entre sí.";
        return;
    }
    if (new Set(correos).size !== 3) {
        mensaje.textContent = "Cada administrador debe tener un correo personal diferente.";
        return;
    }
    solicitudFederacionPendiente = datos;
    altaFederacionCompletada = false;
    pintarResumenFederacion(datos);
    document.getElementById("federationSimulatedPayment").checked = false;
    document.getElementById("federationReviewMessage").textContent = "";
    mostrarPantalla("federationReviewCard");
}

function pintarResumenFederacion(datos) {
    const contenedor = document.getElementById("federationReviewSummary");
    contenedor.replaceChildren();
    function seccion(titulo, lineas) {
        const bloque = document.createElement("section");
        bloque.className = "union-review-section";
        const encabezado = document.createElement("h3");
        encabezado.textContent = titulo;
        bloque.appendChild(encabezado);
        lineas.forEach(function(linea) {
            const elemento = document.createElement("p");
            elemento.className = "union-review-line";
            elemento.textContent = linea;
            bloque.appendChild(elemento);
        });
        contenedor.appendChild(bloque);
    }
    seccion("Federación", [datos.nombreFederacion, "Registro: " + (datos.registroFederacion || "No informado"), "Contacto: " + datos.correoFederacion]);
    seccion("Empresa vinculada", [datos.empresaEmpleadora, "RUT empresa: " + datos.rutEmpresa]);
    seccion("Solicitante (sin acceso automático)", [datos.solicitante.nombre, "RUT: " + datos.solicitante.rut, "Correo: " + datos.solicitante.correo]);
    datos.administradores.forEach(function(administrador) {
        seccion(administrador.cargo, [administrador.nombre, "RUT: " + administrador.rut, "Correo: " + administrador.correo]);
    });
    seccion("Contratación de prueba", ["Estado previsto: pagado (simulación)", "No se realizará ningún cobro real."]);
}

let guardandoCuentaFederacion = false;
let altaFederacionCompletada = false;

async function confirmarCreacionCuentaFederacion() {
    const mensaje = document.getElementById("federationReviewMessage");
    const boton = document.getElementById("confirmFederationCreationButton");
    if (guardandoCuentaFederacion) return;
    if (altaFederacionCompletada) {
        mensaje.textContent = "Este registro de Federación ya fue creado.";
        return;
    }
    if (!solicitudFederacionPendiente) {
        mensaje.textContent = "No hay datos pendientes. Vuelve al formulario e inténtalo nuevamente.";
        return;
    }
    if (!document.getElementById("federationSimulatedPayment").checked) {
        mensaje.textContent = "Debes confirmar explícitamente la contratación y el pago simulado para continuar.";
        return;
    }
    guardandoCuentaFederacion = true;
    boton.disabled = true;
    boton.textContent = "Guardando datos...";
    mensaje.textContent = "Guardando el registro de Federación...";
    try {
        const datos = solicitudFederacionPendiente;
        const administradores = datos.administradores.map(d => ({ cargo: d.cargo, nombre: d.nombre, rut: d.rut, correo: d.correo }));
        const { data, error } = await supabaseClient.rpc("crear_cuenta_federacion_v2", {
            p_nombre_federacion: datos.nombreFederacion,
            p_registro_federacion: datos.registroFederacion || null,
            p_correo_contacto: datos.correoFederacion,
            p_empresa_empleadora: datos.empresaEmpleadora,
            p_rut_empresa: datos.rutEmpresa,
            p_solicitante_nombre: datos.solicitante.nombre,
            p_solicitante_rut: datos.solicitante.rut,
            p_solicitante_correo: datos.solicitante.correo,
            p_administradores: administradores,
            p_vigente_desde: datos.vigenteDesde,
            p_vigente_hasta: datos.vigenteHasta
        });
        if (error) throw new Error("Supabase rechazó el registro de Federación: " + error.message);
        if (!data || !data.federacion_id || !data.cuenta_federacion_id || !data.contratacion_id || Number(data.administradores_guardados) !== 3 || Number(data.vigencias_guardadas) !== 3) {
            throw new Error("La operación respondió, pero no confirmó todas las partes del registro. No repitas el alta hasta revisar las tablas.");
        }
        altaFederacionCompletada = true;
        boton.textContent = "Registro creado";
        mensaje.textContent = "Registro de Federación creado correctamente. Se guardaron la Federación, su Cuenta Federación, la contratación simulada y los tres administradores iniciales. No se creó una Cuenta Personal ni se realizó un cobro real.";
        document.getElementById("finishFederationCreationButton").focus();
    } catch (error) {
        console.error("NEOMEC - Falló el alta de Federación:", error);
        mensaje.textContent = error.message || "No fue posible completar el registro de Federación.";
    } finally {
        guardandoCuentaFederacion = false;
        boton.disabled = altaFederacionCompletada;
        if (!altaFederacionCompletada) boton.textContent = "Crear Cuenta Federación y simular pago";
    }
}

function editarDatosCuentaFederacion() {
    document.getElementById("federationReviewMessage").textContent = "";
    mostrarPantalla("federationAccountFormCard");
}

function finalizarAltaFederacion() {
    document.getElementById("federationAccountForm").reset();
    solicitudFederacionPendiente = null;
    mostrarPantalla("welcomeCard");
}

function normalizarRut(valor) {
    return String(valor || "").toUpperCase().replace(/[^0-9K]/g, "");
}

function obtenerCampo(id) {
    const elemento = document.getElementById(id);
    return elemento ? elemento.value.trim() : "";
}

function validarSolicitudSindical(evento) {
    evento.preventDefault();
    const datos = {
        nombreSindicato: obtenerCampo("unionName"),
        vigenteDesde: obtenerCampo("unionVigenciaDesde"),
        vigenteHasta: obtenerCampo("unionVigenciaHasta"),
        rsu: obtenerCampo("unionRsu"),
        correoSindical: obtenerCampo("unionEmail").toLowerCase(),
        empresaEmpleadora: obtenerCampo("unionEmployer"),
        rutEmpresa: obtenerCampo("unionEmployerRut"),
        solicitante: {
            nombre: obtenerCampo("unionApplicantName"),
            rut: obtenerCampo("unionApplicantRut"),
            correo: obtenerCampo("unionApplicantEmail").toLowerCase()
        },
        dirigentes: [
            { cargo: "PRESIDENTE", nombre: obtenerCampo("unionPresidentName"), rut: obtenerCampo("unionPresidentRut"), correo: obtenerCampo("unionPresidentEmail").toLowerCase() },
            { cargo: "SECRETARIO", nombre: obtenerCampo("unionSecretaryName"), rut: obtenerCampo("unionSecretaryRut"), correo: obtenerCampo("unionSecretaryEmail").toLowerCase() },
            { cargo: "TESORERO", nombre: obtenerCampo("unionTreasurerName"), rut: obtenerCampo("unionTreasurerRut"), correo: obtenerCampo("unionTreasurerEmail").toLowerCase() }
        ]
    };
    const mensaje = document.getElementById("unionAccountMessage");
    const obligatorios = [datos.nombreSindicato, datos.rsu, datos.correoSindical, datos.empresaEmpleadora, datos.rutEmpresa, datos.solicitante.nombre, datos.solicitante.rut, datos.solicitante.correo];
    if (obligatorios.some(valor => !valor) || !datos.vigenteDesde || !datos.vigenteHasta || datos.vigenteHasta < datos.vigenteDesde || datos.dirigentes.some(d => !d.nombre || !d.rut || !d.correo)) {
        mensaje.textContent = "Completa los datos del sindicato, el período institucional (fechas válidas), la empresa, el solicitante y los tres dirigentes.";
        return;
    }
    const ruts = datos.dirigentes.map(d => normalizarRut(d.rut));
    const correos = datos.dirigentes.map(d => d.correo);
    if (ruts.some(rut => !rut) || new Set(ruts).size !== 3) {
        mensaje.textContent = "Los tres dirigentes deben tener RUT informados y distintos entre sí.";
        return;
    }
    if (new Set(correos).size !== 3) {
        mensaje.textContent = "Cada dirigente debe tener un correo personal diferente.";
        return;
    }
    solicitudSindicalPendiente = datos;
    altaSindicalCompletada = false;
    pintarResumenSindical(datos);
    document.getElementById("unionSimulatedPayment").checked = false;
    document.getElementById("unionReviewMessage").textContent = "";
    mostrarPantalla("unionReviewCard");
}

function pintarResumenSindical(datos) {
    const contenedor = document.getElementById("unionReviewSummary");
    contenedor.textContent = "";
    function seccion(titulo, lineas) {
        const bloque = document.createElement("section");
        bloque.className = "union-review-section";
        const encabezado = document.createElement("h3");
        encabezado.textContent = titulo;
        bloque.appendChild(encabezado);
        lineas.forEach(function(linea) {
            const elemento = document.createElement("p");
            elemento.className = "union-review-line";
            elemento.textContent = linea;
            bloque.appendChild(elemento);
        });
        contenedor.appendChild(bloque);
    }
    seccion("Sindicato", [datos.nombreSindicato, "RSU: " + datos.rsu, "Contacto: " + datos.correoSindical]);
    seccion("Empresa empleadora vinculada", [datos.empresaEmpleadora, "RUT de la empresa: " + datos.rutEmpresa]);
    seccion("Solicitante (sin acceso automático)", [datos.solicitante.nombre, "RUT: " + datos.solicitante.rut, "Correo: " + datos.solicitante.correo]);
    datos.dirigentes.forEach(function(dirigente) {
        seccion(dirigente.cargo, [dirigente.nombre, "RUT: " + dirigente.rut, "Correo: " + dirigente.correo]);
    });
    seccion("Contratación de prueba", ["Estado previsto: pagado (simulación)", "No se realizará ningún cobro real."]);
}

let guardandoCuentaSindical = false;
let altaSindicalCompletada = false;

async function confirmarCreacionCuentaSindical() {
    const mensaje = document.getElementById("unionReviewMessage");
    const boton = document.getElementById("confirmUnionCreationButton");
    if (guardandoCuentaSindical) return;
    if (altaSindicalCompletada) {
        mensaje.textContent = "Este registro sindical ya fue creado.";
        return;
    }
    if (!solicitudSindicalPendiente) {
        mensaje.textContent = "No hay datos pendientes. Vuelve al formulario e inténtalo nuevamente.";
        return;
    }
    if (!document.getElementById("unionSimulatedPayment").checked) {
        mensaje.textContent = "Debes confirmar explícitamente la contratación y el pago simulado para continuar.";
        return;
    }

    guardandoCuentaSindical = true;
    boton.disabled = true;
    boton.textContent = "Guardando datos...";
    mensaje.textContent = "Guardando el registro sindical...";

    try {
        const datos = solicitudSindicalPendiente;
        const dirigentes = datos.dirigentes.map(function (d) {
            return {
                cargo: d.cargo,
                nombre: d.nombre,
                rut: d.rut,
                correo: d.correo
            };
        });

        // Una sola llamada transaccional: el SQL crea las cuatro entidades
        // y revierte toda la operación si algún INSERT falla. No usa ni modifica
        // la Cuenta Personal, cuentas, personas ni cuentas_personas.
        const { data, error } = await supabaseClient.rpc("crear_cuenta_sindical_v2", {
            p_nombre_sindicato: datos.nombreSindicato,
            p_rsu: datos.rsu,
            p_correo_contacto: datos.correoSindical,
            p_empresa_empleadora: datos.empresaEmpleadora,
            p_rut_empresa: datos.rutEmpresa,
            p_solicitante_nombre: datos.solicitante.nombre,
            p_solicitante_rut: datos.solicitante.rut,
            p_solicitante_correo: datos.solicitante.correo,
            p_dirigentes: dirigentes,
            p_vigente_desde: datos.vigenteDesde,
            p_vigente_hasta: datos.vigenteHasta
        });

        if (error) {
            throw new Error("Supabase rechazó el registro sindical: " + error.message);
        }
        if (!data || !data.sindicato_id || !data.cuenta_sindical_id ||
            !data.contratacion_id || Number(data.dirigentes_guardados) !== 3 || Number(data.vigencias_guardadas) !== 3) {
            throw new Error("La operación respondió, pero el resultado no confirma las cuatro partes del registro sindical. No repitas el alta hasta revisar las tablas.");
        }

        altaSindicalCompletada = true;
        boton.textContent = "Registro creado";
        mensaje.textContent = "Registro sindical creado correctamente. Se guardaron el sindicato, su Cuenta Sindical, la contratación con pago simulado y los tres dirigentes. No se creó ni modificó una Cuenta Personal y no se realizó un cobro real.";
        document.getElementById("finishUnionCreationButton").focus();
    } catch (error) {
        console.error("NEOMEC - Falló el alta sindical:", error);
        mensaje.textContent = error.message || "No fue posible completar el registro sindical.";
    } finally {
        guardandoCuentaSindical = false;
        boton.disabled = altaSindicalCompletada;
        if (!altaSindicalCompletada) boton.textContent = "Crear Cuenta Sindical y simular pago";
    }
}

function editarDatosCuentaSindical() {
    document.getElementById("unionReviewMessage").textContent = "";
    mostrarPantalla("unionAccountFormCard");
}

function finalizarAltaSindical() {
    document.getElementById("unionAccountForm").reset();
    solicitudSindicalPendiente = null;
    mostrarPantalla("welcomeCard");
}

function volverTipoCuenta() {
    mostrarPantalla("accountTypeCard");
}

function volverBienvenida() {
    mostrarPantalla("welcomeCard");
}

async function cargarPerfilNEOMECDesdeUsuario(authUser) {
    let etapa = "lectura de public.cuentas por auth_user_id";
    if (!authUser || !authUser.id) throw new Error("Supabase no devolvió una identidad válida.");

    const authUserId = authUser.id;
    const { data: cuentaData, error: cuentaError } = await supabaseClient.from("cuentas").select("*").eq("auth_user_id", authUserId).maybeSingle();
    if (cuentaError) throw new Error(etapa + ": " + cuentaError.message + (cuentaError.code ? " [" + cuentaError.code + "]" : ""));
    if (!cuentaData) throw new Error(etapa + ": consulta sin error, pero no devolvió filas. Revisar existencia de cuenta y política RLS SELECT.");
    if (String(cuentaData.estado || "").toUpperCase() !== "ACTIVA") {
        throw new Error("La cuenta existe, pero no está ACTIVA. No se habilitaron las herramientas.");
    }

    etapa = "lectura de public.cuentas_personas por cuenta_id";
    const { data: relacionData, error: relacionError } = await supabaseClient.from("cuentas_personas").select("*").eq("cuenta_id", cuentaData.id).maybeSingle();
    if (relacionError) throw new Error(etapa + ": " + relacionError.message + (relacionError.code ? " [" + relacionError.code + "]" : ""));
    if (!relacionData) throw new Error(etapa + ": consulta sin error, pero no devolvió filas. Revisar relación registrada y política RLS.");

    etapa = "lectura de public.personas por id";
    const { data: personaData, error: personaError } = await supabaseClient.from("personas").select("*").eq("id", relacionData.persona_id).maybeSingle();
    if (personaError) throw new Error(etapa + ": " + personaError.message + (personaError.code ? " [" + personaError.code + "]" : ""));
    if (!personaData) throw new Error(etapa + ": consulta sin error, pero no devolvió filas. Revisar persona vinculada y política RLS.");

    NEOMEC.persona = new Persona(personaData.id, personaData.nombre, personaData.rut);
    NEOMEC.cuenta = new Cuenta(cuentaData.id, cuentaData.identificador, cuentaData.estado, personaData.id);
    NEOMEC.relaciones = [new Relacion(relacionData.id, relacionData.persona_id, "CUENTA", relacionData.cuenta_id, "CUENTA_PERSONA", "ACTIVA")];
    NEOMEC.organizaciones = [];
    NEOMEC.errorContextosOrganizacionales = "";
    NEOMEC.contextoActivo = null;

    // Se reconstruyen los mismos contextos y permisos que en el ingreso normal.
    await cargarRelacionesSindicales(personaData);
    await cargarRelacionesFederaciones(personaData);
    await cargarAfiliacionesSindicalesPersona();

    const password = document.getElementById("accessPassword");
    const accessMessage = document.getElementById("accessMessage");
    if (password) password.value = "";
    if (accessMessage) accessMessage.textContent = "";
    ejecutarMotorNEOMEC();
}

async function iniciarAcceso(evento) {
    evento.preventDefault();
    const identifier = document.getElementById("accessIdentifier").value.trim();
    const password = document.getElementById("accessPassword").value;
    const accessMessage = document.getElementById("accessMessage");
    const accessButton = document.getElementById("accessButton");
    if (!identifier || !password) {
        accessMessage.textContent = "Debes ingresar correo electrónico y contraseña.";
        return;
    }
    accessButton.disabled = true;
    accessMessage.textContent = "Ingresando...";
    let etapa = "autenticación";
    try {
        const { data: authData, error: authError } = await supabaseClient.auth.signInWithPassword({ email: identifier, password });
        if (authError || !authData || !authData.user) throw new Error("Autenticación: " + (authError?.message || "Supabase no devolvió el usuario."));
        etapa = "carga del perfil y contextos de NEOMEC";
        await cargarPerfilNEOMECDesdeUsuario(authData.user);
    } catch (error) {
        console.error("NEOMEC - Fallo de acceso en etapa " + etapa + ":", error);
        accessMessage.textContent = "No fue posible completar el ingreso. " + (error.message || "Error desconocido.");
        try { await supabaseClient.auth.signOut(); }
        catch (signOutError) { console.error("NEOMEC - Error al cerrar sesión:", signOutError); }
    } finally { accessButton.disabled = false; }
}

async function cargarAfiliacionesSindicalesPersona() {
    NEOMEC.afiliacionesSindicales = [];
    NEOMEC.verificacionAfiliacionSindical = "ERROR";
    NEOMEC.errorVerificacionAfiliacionSindical = "";
    try {
        // RPC de solo lectura: el servidor obtiene la identidad con auth.uid()
        // y devuelve únicamente afiliaciones activas de la persona vinculada.
        const { data, error } = await supabaseClient.rpc("neomec_mis_afiliaciones_sindicales_contextuales");
        if (error) throw error;
        NEOMEC.afiliacionesSindicales = Array.isArray(data) ? data.filter(function (fila) {
            return fila && fila.sindicato_id && String(fila.estado || "").toUpperCase() === "ACTIVA";
        }) : [];
        NEOMEC.verificacionAfiliacionSindical = "VERIFICADA";
    } catch (error) {
        NEOMEC.errorVerificacionAfiliacionSindical = error.message || "No se pudo verificar la afiliación sindical.";
        console.error("NEOMEC - No se pudo verificar la afiliación sindical:", error);
    }
}

async function cargarRelacionesSindicales(personaData) {
    try {
        // La relación se verifica en el servidor usando auth.uid(); el navegador
        // no consulta directamente tablas sindicales protegidas por RLS.
        const { data: dirigencias, error } = await supabaseClient.rpc("neomec_mis_contextos_sindicales");
        if (error) {
            throw new Error("No se pudieron verificar las relaciones sindicales: " + error.message + (error.code ? " [" + error.code + "]" : ""));
        }
        if (!Array.isArray(dirigencias) || dirigencias.length === 0) return;

        const relacionesNuevas = [];
        const organizacionesNuevas = [];
        const organizacionesAgregadas = new Set();

        dirigencias.forEach(function (fila) {
            if (!fila.sindicato_id || !fila.sindicato_nombre) return;
            relacionesNuevas.push(new Relacion(
                fila.dirigencia_id,
                personaData.id,
                "SINDICATO",
                fila.sindicato_id,
                "DIRIGENTE_SINDICAL",
                "ACTIVA",
                fila.cargo || null
            ));
            if (!organizacionesAgregadas.has(fila.sindicato_id)) {
                organizacionesAgregadas.add(fila.sindicato_id);
                organizacionesNuevas.push(new Organizacion(
                    fila.sindicato_id,
                    fila.sindicato_nombre,
                    "SINDICATO",
                    "ACTIVA"
                ));
            }
        });

        NEOMEC.relaciones = NEOMEC.relaciones.concat(relacionesNuevas);
        NEOMEC.organizaciones = NEOMEC.organizaciones.concat(organizacionesNuevas);
    } catch (error) {
        // El acceso personal sigue disponible; no se habilita Sindicato sin
        // una relación verificada por el servidor.
        NEOMEC.errorContextosOrganizacionales = error.message || "No se pudieron verificar las relaciones sindicales.";
        console.error("NEOMEC - Verificación de relaciones sindicales:", error);
    }
}

async function cargarRelacionesFederaciones(personaData) {
    try {
        const { data: direcciones, error } = await supabaseClient.rpc("neomec_mis_contextos_federaciones");
        if (error) throw new Error("No se pudieron verificar las relaciones federativas: " + error.message + (error.code ? " [" + error.code + "]" : ""));
        if (!Array.isArray(direcciones) || direcciones.length === 0) return;
        const relacionesNuevas = [];
        const organizacionesNuevas = [];
        const organizacionesAgregadas = new Set();
        direcciones.forEach(function(fila) {
            if (!fila.federacion_id || !fila.federacion_nombre) return;
            relacionesNuevas.push(new Relacion(fila.directorio_id, personaData.id, "FEDERACION", fila.federacion_id, "ADMIN_FEDERACION", "ACTIVA", fila.cargo || null));
            if (!organizacionesAgregadas.has(fila.federacion_id)) {
                organizacionesAgregadas.add(fila.federacion_id);
                organizacionesNuevas.push(new Organizacion(fila.federacion_id, fila.federacion_nombre, "FEDERACION", "ACTIVA"));
            }
        });
        NEOMEC.relaciones = NEOMEC.relaciones.concat(relacionesNuevas);
        NEOMEC.organizaciones = NEOMEC.organizaciones.concat(organizacionesNuevas);
    } catch (error) {
        NEOMEC.errorContextosOrganizacionales = [NEOMEC.errorContextosOrganizacionales, error.message || "No se pudieron verificar las relaciones federativas."].filter(Boolean).join(" ");
        console.error("NEOMEC - Verificación de relaciones federativas:", error);
    }
}

function crearCuentaYPersona(evento) {
    evento.preventDefault();

    const nombre = document.getElementById("accountName").value.trim();
    const rut = document.getElementById("accountRut").value.trim();
    const email = document.getElementById("accountEmail").value.trim();
    const password = document.getElementById("accountPassword").value;

    if (!nombre || !rut || !email || !password) {
        document.getElementById("accountMessage").textContent =
            "Debes completar todos los datos.";
        return;
    }

    cuentaPendiente = {
        nombre: nombre,
        rut: rut,
        email: email,
        password: password
    };

    document.getElementById("reviewName").textContent = nombre;
    document.getElementById("reviewRut").textContent = rut;
    document.getElementById("reviewEmail").textContent = email;
    document.getElementById("reviewPassword").textContent = "********";

    mostrarPantalla("reviewCard");
}

function editarCuenta() {
    mostrarPantalla("accountCard");
}

async function confirmarCreacionCuenta() {
    if (!cuentaPendiente) {
        mostrarCreacionCuenta();
        return;
    }

    const datos = cuentaPendiente;
    const reviewMessage = document.getElementById("reviewMessage");
    const confirmButton = document.getElementById("confirmAccountButton");

    confirmButton.disabled = true;
    reviewMessage.textContent = "Creando cuenta personal NEOMEC...";

    try {
        // La función SQL de auth.users crea Cuenta, Persona y vínculo en una
        // sola transacción. No insertar esas tres tablas desde el navegador.
        const { data: authData, error: authError } = await supabaseClient.auth.signUp({
            email: datos.email,
            password: datos.password,
            options: {
                data: {
                    neomec_nombre: datos.nombre,
                    neomec_rut: datos.rut
                }
            }
        });

        if (authError) {
            throw new Error("No fue posible crear la cuenta de acceso: " + authError.message);
        }
        if (!authData || !authData.user) {
            throw new Error("Supabase no devolvió el usuario creado.");
        }

        cuentaPendiente = null;
        document.getElementById("accountForm").reset();
        document.getElementById("accessForm").reset();

        if (authData.session) {
            reviewMessage.textContent = "Cuenta creada. Cierra esta confirmación e ingresa con tu correo y clave para validar el acceso.";
        } else {
            reviewMessage.textContent = "Solicitud de cuenta creada. Si Supabase exige confirmar el correo, abre el mensaje recibido y después ingresa con tu correo y clave.";
        }

        // No declarar acceso habilitado aquí: el ingreso con clave valida Auth
        // y vuelve a leer Cuenta-Persona antes de habilitar las herramientas.
        window.setTimeout(function () {
            mostrarPantalla("welcomeCard");
        }, 1800);
    } catch (error) {
        console.error("NEOMEC - Error durante la creación de cuenta personal:", error);
        reviewMessage.textContent = error.message || "No fue posible crear la cuenta.";
    } finally {
        confirmButton.disabled = false;
    }
}

function establecerMensaje(id, texto) {
    const elemento = document.getElementById(id);
    if (elemento) elemento.textContent = texto;
}

function ejecutarMotorNEOMEC() {
    NEOMEC.contextos = [];
    prepararContextosDisponibles();
}

function obtenerIconoHerramienta(label) {
    const texto = String(label || "").trim().toLocaleLowerCase("es-CL");
    if (texto.includes("centro de comunicaciones")) return "comunicaciones";
    if (texto === "tesorería" || texto === "tesoreria") return "tesoreriaBiblioteca";
    if (texto.includes("rendiciones")) return "rendicionesBiblioteca";
    if (texto.includes("agenda")) return "agendaBiblioteca";
    if (texto.includes("administración de actas") || texto.includes("administracion de actas")) return "actasBiblioteca";
    if (texto.includes("archivo sindical") || texto.includes("archivo federativo")) return "archivo";
    if (texto.includes("registro de socios") || texto.includes("gestión de socios") || texto.includes("gestion de socios")) return "gestion";
    if (texto.includes("gestión de sindicatos") || texto.includes("gestion de sindicatos") || texto.includes("sindicatos afiliados")) return "gestion";
    if (texto.includes("mesa sindical") || texto.includes("mesa digital")) return "mesaDigital";
    if (texto.includes("reuniones y estadísticas") || texto.includes("reuniones y estadisticas") || texto.includes("asistencia") || texto.includes("estadística") || texto.includes("estadistica")) return "reunionesEstadisticas";
    if (texto.includes("herramientas laborales")) return "herramientas";
    if (texto.includes("vigencia")) return "vigencia";
    return "herramientas";
}

function crearIconoNavegacion(tipo) {
    const rutas = {
        persona: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c.6-3.2 3.1-5 7-5s6.4 1.8 7 5"/>',
        sindicato: '<circle cx="12" cy="7" r="3"/><circle cx="5" cy="10" r="2.2"/><circle cx="19" cy="10" r="2.2"/><path d="M6.5 20c.3-3 2.1-4.7 5.5-4.7s5.2 1.7 5.5 4.7M1.5 18c.2-2.2 1.4-3.5 3.5-3.5 1 0 1.8.3 2.4.9M22.5 18c-.2-2.2-1.4-3.5-3.5-3.5-1 0-1.8.3-2.4.9"/>',
        federacion: '<path d="M3 21h18M5 21V9h14v12M3 9h18L12 3 3 9ZM9 12v6M12 12v6M15 12v6"/>',
        comunicaciones: '<path d="M4 5.5h16v11H9l-5 3v-14Z"/><path d="M8 10h.01M12 10h.01M16 10h.01"/>',
        archivo: '<path d="M4 7h6l2 2h8v10H4z"/><path d="M4 7V5h7l2 2"/>',
        actas: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v5h4M9 12h7M9 16h7"/>',
        socios: '<path d="M16 20v-1.5a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4V20M10 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM17 4.5a3 3 0 0 1 0 5.8M20 20v-1.5a4 4 0 0 0-2.8-3.8"/>',
        reunion: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M8 2v4M16 2v4M3 9h18M8 13h3M8 16h7"/>',
        estadisticas: '<path d="M4 20V11h4v9M10 20V5h4v15M16 20v-8h4v8M2 20h20"/>',
        herramientas: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 9h8M8 13h8M8 17h4"/>',
        vigencia: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'
    };
    const iconFiles = {
        persona: "persona.png",
        sindicato: "sindicato.png",
        federacion: "federacion.png",
        gestion: "gestion.png",
        archivo: "archivo.png",
        herramientas: "herramientas.png",
        documento: "documento.png",
        comunicaciones: "comunicaciones.png",
        mesaDigital: "mesa digital.png",
        reunionesEstadisticas: "reuniones y estadisticas.png",
        vigencia: "vigencia.png",
        tesoreriaBiblioteca: "biblioteca/tesoreria.webp",
        rendicionesBiblioteca: "biblioteca/rendiciones.webp",
        actasBiblioteca: "biblioteca/actas.png",
        agendaBiblioteca: "biblioteca/agenda.png",
        documentosSindicales: "biblioteca/documentos sindicales.png",
        documentosFederativos: "biblioteca/documentos.png",
        consultarSocios: "biblioteca/consultar socios.png"
    };
    const span = document.createElement("span");
    span.className = "context-option-icon";
    span.setAttribute("aria-hidden", "true");
    if (iconFiles[tipo]) {
        const image = document.createElement("img");
        image.src = "assets/iconos/" + iconFiles[tipo];
        image.alt = "";
        image.className = "context-option-icon-image";
        span.appendChild(image);
        return span;
    }
    span.setAttribute("aria-hidden", "true");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.8");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.innerHTML = rutas[tipo] || rutas.herramientas;
    span.appendChild(svg);
    return span;
}

// Muro de Instagram de la Federación: enlaces externos a publicaciones públicas.
const NEOMEC_INSTAGRAM_PUBLICACIONES = [
    "https://www.instagram.com/p/Df8HI1hSkWP/",
    "https://www.instagram.com/p/DfFe-4JGzJr/",
    "https://www.instagram.com/p/DersJgrDpre/",
    "https://www.instagram.com/p/DebyQRbG8Hr/",
    "https://www.instagram.com/p/Dd1aeNNFuqD/",
    "https://www.instagram.com/p/DdHlKKeG4Gl/",
    "https://www.instagram.com/p/DdjnifaG-Yz/",
    "https://www.instagram.com/p/DYf-ZbuDaUB/"
];

function prepararMuroInstagramNEOMEC() {
    const contenedor = document.getElementById("neomecInstagramPosts");
    if (!contenedor) return;
    contenedor.replaceChildren();

    const botonAnterior = document.getElementById("neomecInstagramPrev");
    const botonSiguiente = document.getElementById("neomecInstagramNext");
    const actualizarFlechas = function() {
        if (!botonAnterior || !botonSiguiente) return;
        const maximo = Math.max(0, contenedor.scrollWidth - contenedor.clientWidth);
        botonAnterior.disabled = contenedor.scrollLeft <= 2;
        botonSiguiente.disabled = contenedor.scrollLeft >= maximo - 2;
    };

    if (botonAnterior && botonSiguiente && contenedor.dataset.carouselReady !== "true") {
        botonAnterior.addEventListener("click", function() {
            const tarjeta = contenedor.querySelector(".neomec-instagram-post");
            const paso = tarjeta ? tarjeta.getBoundingClientRect().width + 16 : contenedor.clientWidth * 0.85;
            contenedor.scrollBy({ left: -paso * 3, behavior: "smooth" });
        });
        botonSiguiente.addEventListener("click", function() {
            const tarjeta = contenedor.querySelector(".neomec-instagram-post");
            const paso = tarjeta ? tarjeta.getBoundingClientRect().width + 16 : contenedor.clientWidth * 0.85;
            contenedor.scrollBy({ left: paso * 3, behavior: "smooth" });
        });
        contenedor.addEventListener("scroll", actualizarFlechas, { passive: true });
        contenedor.addEventListener("keydown", function(evento) {
            if (evento.key === "ArrowLeft") {
                evento.preventDefault(); botonAnterior.click();
            } else if (evento.key === "ArrowRight") {
                evento.preventDefault(); botonSiguiente.click();
            }
        });
        window.addEventListener("resize", actualizarFlechas);
        if (typeof ResizeObserver !== "undefined") {
            const observador = new ResizeObserver(actualizarFlechas);
            observador.observe(contenedor);
        }
        contenedor.dataset.carouselReady = "true";
    }

    NEOMEC_INSTAGRAM_PUBLICACIONES.forEach(function(url, indice) {
        const tarjeta = document.createElement("article");
        tarjeta.className = "neomec-instagram-post";

        const insercion = document.createElement("blockquote");
        insercion.className = "instagram-media neomec-instagram-embed";
        insercion.setAttribute("data-instgrm-permalink", url);
        insercion.setAttribute("data-instgrm-version", "14");
        insercion.setAttribute("aria-label", "Publicación " + (indice + 1) + " de Instagram");

        const enlaceRespaldo = document.createElement("a");
        enlaceRespaldo.href = url;
        enlaceRespaldo.target = "_blank";
        enlaceRespaldo.rel = "noopener noreferrer";
        enlaceRespaldo.textContent = "Ver esta publicación en Instagram";
        insercion.appendChild(enlaceRespaldo);

        const pie = document.createElement("a");
        pie.className = "neomec-instagram-post__fallback";
        pie.href = url;
        pie.target = "_blank";
        pie.rel = "noopener noreferrer";
        pie.textContent = "Abrir en Instagram ↗";
        pie.setAttribute("aria-label", "Abrir publicación " + (indice + 1) + " en Instagram");

        tarjeta.append(insercion, pie);
        contenedor.appendChild(tarjeta);
    });

    const procesarEmbeds = function() {
        if (window.instgrm && window.instgrm.Embeds && typeof window.instgrm.Embeds.process === "function") {
            window.instgrm.Embeds.process();
        }
        actualizarFlechas();
    };
    const scriptExistente = document.getElementById("neomecInstagramEmbedScript");
    if (window.instgrm && window.instgrm.Embeds) {
        procesarEmbeds();
    } else if (scriptExistente) {
        scriptExistente.addEventListener("load", procesarEmbeds, { once: true });
    } else {
        const script = document.createElement("script");
        script.id = "neomecInstagramEmbedScript";
        script.async = true;
        script.src = "https://www.instagram.com/embed.js";
        script.onload = procesarEmbeds;
        script.onerror = actualizarFlechas;
        document.body.appendChild(script);
    }
    actualizarFlechas();
}
function prepararContextosDisponibles() {
    const contextOptions = document.getElementById("contextOptions");
    if (!contextOptions) {
        console.error("NEOMEC - No se encontró contextOptions.");
        return;
    }
    contextOptions.replaceChildren();

    const opciones = [];
    if (NEOMEC.persona) opciones.push({ tipo: "PERSONA", entidadId: null, nombreEntidad: null, cargo: null });

    // Los contextos organizacionales solo se muestran si la relación fue verificada por su RPC.
    ["SINDICATO", "FEDERACION"].forEach(function(tipoOrganizacion) {
        NEOMEC.organizaciones.filter(function(organizacion) {
            return organizacion.tipo === tipoOrganizacion && NEOMEC.relaciones.some(function(relacion) {
                return relacion.entidadTipo === tipoOrganizacion && relacion.entidadId === organizacion.id;
            });
        }).forEach(function(organizacion) {
            const relacion = NEOMEC.relaciones.find(function(item) {
                return item.entidadTipo === tipoOrganizacion && item.entidadId === organizacion.id;
            });
            opciones.push({ tipo: tipoOrganizacion, entidadId: organizacion.id, nombreEntidad: organizacion.nombre, cargo: relacion ? relacion.cargo : null });
        });
    });

    opciones.forEach(function (item) {
        const definicion = DEFINICION_CONTEXTOS[item.tipo];
        if (!definicion) return;

        const opcion = document.createElement("button");
        opcion.type = "button";
        opcion.className = "context-option context-option--tile";
        opcion.dataset.context = item.tipo;
        if (item.entidadId) opcion.dataset.entityId = item.entidadId;

        const icono = crearIconoNavegacion(item.tipo === "PERSONA" ? "persona" : item.tipo === "SINDICATO" ? "sindicato" : "federacion");
        const contenido = document.createElement("span");
        contenido.className = "context-option-copy";
        const titulo = document.createElement("span");
        titulo.className = "context-option-title";
        titulo.textContent = item.tipo === "SINDICATO" ? "Sindicato: " + item.nombreEntidad : (item.tipo === "FEDERACION" ? "Federación: " + item.nombreEntidad : definicion.titulo);

        const descripcion = document.createElement("span");
        descripcion.className = "context-option-description";
        if (item.tipo === "SINDICATO" || item.tipo === "FEDERACION") {
            descripcion.textContent = item.cargo ? "Cargo registrado: " + item.cargo : "Acceso disponible";
        } else {
            descripcion.textContent = definicion.descripcion;
        }
        contenido.append(titulo, descripcion);
        opcion.append(icono, contenido);
        opcion.addEventListener("click", function () {
            seleccionarContexto(item.tipo, item.entidadId, item.nombreEntidad, item.cargo);
        });
        contextOptions.appendChild(opcion);
    });

    if (opciones.length === 0) {
        const vacio = document.createElement("div");
        vacio.className = "context-empty";
        const titulo = document.createElement("strong");
        titulo.textContent = "No hay contextos disponibles.";
        const descripcion = document.createElement("span");
        descripcion.textContent = "NEOMEC no encontró un contexto habilitado para esta cuenta.";
        vacio.append(titulo, descripcion);
        contextOptions.appendChild(vacio);
    }

    prepararMuroInstagramNEOMEC();
    mostrarPantalla("contextCard");
    if (NEOMEC.errorContextosOrganizacionales) {
        const mensaje = document.getElementById("contextMessage");
        if (mensaje) mensaje.textContent = "El acceso personal está disponible, pero no se pudieron verificar todos los contextos organizacionales. Solo se mostrarán las relaciones verificadas. Detalle: " + NEOMEC.errorContextosOrganizacionales;
    }
}

function actualizarIdentidadIconosContexto(contexto) {
    const tipo = contexto && contexto.tipo ? String(contexto.tipo).toUpperCase() : "";
    const raiz = document.documentElement;
    const cuerpo = document.body;
    [raiz, cuerpo].forEach(function (elemento) {
        if (!elemento) return;
        if (["PERSONA", "SINDICATO", "FEDERACION"].includes(tipo)) {
            elemento.setAttribute("data-neomec-context", tipo);
        } else {
            elemento.removeAttribute("data-neomec-context");
        }
    });
}

function seleccionarContexto(tipo, entidadId = null, nombreEntidad = null, cargo = null) {
    const definicion = DEFINICION_CONTEXTOS[tipo];
    if (!definicion) return;

    if (tipo === "SINDICATO" || tipo === "FEDERACION") {
        const relacionVerificada = NEOMEC.relaciones.some(function (relacion) {
            return relacion.entidadTipo === tipo && relacion.entidadId === entidadId;
        });
        if (!entidadId || !relacionVerificada) {
            establecerMensaje("contextMessage", "No se habilitó el contexto " + (tipo === "SINDICATO" ? "sindical" : "federativo") + " porque no existe una relación verificada.");
            return;
        }
    }

    const contexto = new Contexto(
        generarId("contexto"),
        tipo,
        "motor-determinacion-hito-02",
        entidadId,
        nombreEntidad,
        cargo
    );
    NEOMEC.contextos = [contexto];
    NEOMEC.contextoActivo = contexto;
    actualizarIdentidadIconosContexto(contexto);

    const mensaje = document.getElementById("contextMessage");
    if (mensaje) mensaje.textContent = "";
    mostrarPanelHerramientas(contexto);
}

function puedeAccederAdministracionActas(cargo) {
    return ["SECRETARIO", "SECRETARIA", "SECRETARIO/A", "SECRETARIA/O", "PRESIDENTE", "PRESIDENTA", "PRESIDENTE/A", "TESORERO", "TESORERA", "TESORERO/A", "TESORERA/O"].includes(normalizarCargoSindical(cargo));
}

function socioEsAfiliadoSindicalActivo() {
    return NEOMEC.verificacionAfiliacionSindical === "VERIFICADA" &&
        (NEOMEC.afiliacionesSindicales || []).some(function (a) {
            return a && a.sindicato_id && String(a.estado || "").toUpperCase() === "ACTIVA";
        });
}

function abrirComunicacionSecretaria() {
    if (!NEOMEC.contextoActivo || NEOMEC.contextoActivo.tipo !== "PERSONA" || !socioEsAfiliadoSindicalActivo()) {
        establecerMensaje("contextMessage", "La comunicación con Secretaría requiere una afiliación sindical activa verificada.");
        return;
    }
    abrirCentroComunicaciones();
    const asunto = document.getElementById("centroSocioAsunto");
    if (asunto) {
        asunto.scrollIntoView({ behavior: "smooth", block: "center" });
        asunto.focus({ preventScroll: true });
    }
}

function mostrarPanelHerramientas(contexto) {
    const title=document.getElementById("toolsContextTitle");
    const subtitle=document.getElementById("toolsContextSubtitle");
    const list=document.getElementById("contextToolsOptions");
    list.replaceChildren();
    title.textContent = contexto.tipo === "PERSONA" ? "Herramientas personales" : "Herramientas de " + (contexto.nombreEntidad || contexto.tipo);
    subtitle.textContent = contexto.tipo + (contexto.cargo ? " · " + contexto.cargo : "");
    const add=(label,desc,fn)=>{const b=document.createElement("button");b.type="button";b.className="context-option context-option--tile context-tool-option";const iconKey=obtenerIconoHerramienta(label);const icon=crearIconoNavegacion(iconKey);const copy=document.createElement("span");copy.className="context-option-copy";const t=document.createElement("span");t.className="context-option-title";t.textContent=label;const d=document.createElement("span");d.className="context-option-description";d.textContent=desc;copy.append(t,d);b.append(icon,copy);b.addEventListener("click",fn);list.appendChild(b);};
    add("Herramientas Laborales","Cálculos y herramientas disponibles para este contexto",abrirHerramientasMEC);
    if ((contexto.tipo === "SINDICATO" || contexto.tipo === "FEDERACION") && puedeAdministrarVigencia(contexto.cargo)) {
        if (contexto.tipo === "SINDICATO") add("Vigencia Sindical","Gestionar cargos, titulares y sucesiones de este sindicato",function(){ abrirHerramientaVigenciaContextual("vigencia-sindical"); });
        if (contexto.tipo === "FEDERACION") add("Vigencia Federativa","Gestionar cargos, titulares y sucesiones de esta federación",function(){ abrirHerramientaVigenciaContextual("vigencia-federativa"); });
    }
    if(contexto.tipo==="PERSONA" && socioEsAfiliadoSindicalActivo()) {
        add("Centro de Comunicaciones","Enviar comunicaciones a Secretaría y seguimiento de respuestas",abrirCentroComunicaciones);
    }
    if(contexto.tipo==="SINDICATO" && puedeAdministrarCentroSindical(contexto.cargo)) add("Centro de Comunicaciones","Gestionar consultas de socios y comunicaciones institucionales con Federación",abrirCentroComunicaciones);
    if((contexto.tipo==="FEDERACION" && puedeAdministrarCentroFederacion(contexto.cargo)) || (contexto.tipo==="SINDICATO" && ["PRESIDENTE","SECRETARIO","TESORERO"].includes(normalizarCargoSindical(contexto.cargo)))) add("Tesorería","Proyecto de Ingresos y Gastos",function(){ if(window.NEOMECTesoreriaPresupuesto) window.NEOMECTesoreriaPresupuesto.abrir(contexto); else alert("No se pudo cargar Tesorería. Verifica que tesoreria-presupuesto.js se haya cargado correctamente."); });
    if((contexto.tipo==="FEDERACION" && puedeAdministrarCentroFederacion(contexto.cargo)) || (contexto.tipo==="SINDICATO" && ["PRESIDENTE","SECRETARIO","TESORERO"].includes(normalizarCargoSindical(contexto.cargo)))) add("Rendiciones","Registrar tus gastos y comprobantes como director/a.",function(){ if(window.NEOMECTesoreriaRendiciones) window.NEOMECTesoreriaRendiciones.abrir(contexto); else alert("No se pudo cargar Rendiciones."); });
    if(contexto.tipo==="FEDERACION" || contexto.tipo==="SINDICATO") add("Agenda","Matriz de reuniones y agenda institucional de esta organización",abrirAgendaFederativa);
    if(contexto.tipo==="FEDERACION" && puedeAdministrarCentroFederacion(contexto.cargo)) add("Centro de Comunicaciones","Administrar y responder consultas institucionales de sindicatos afiliados",abrirCentroComunicaciones);
    if(contexto.tipo==="SINDICATO") add("Mesa Sindical Digital","Crear reuniones o ingresar por código a reunión Sindical.",abrirMesaSindical);
    if(contexto.tipo==="PERSONA" && socioEsAfiliadoSindicalActivo()) add("Mesa Sindical Digital","Ingresar por código a una reunión Sindical.",abrirMesaSindical);
    if(contexto.tipo==="FEDERACION") add("Mesa Sindical Digital","Acceso federativo pendiente de verificar la relación real entre federación y sindicatos",abrirMesaSindical);
    if(contexto.tipo==="SINDICATO" || contexto.tipo==="FEDERACION") add("Reuniones y Estadísticas","Consultar reuniones, asistencia, participación y grabaciones.",abrirMesaAsistenciaEstadistica);
    if((contexto.tipo==="SINDICATO" || contexto.tipo==="FEDERACION") && puedeAccederAdministracionActas(contexto.cargo)) add("Administración de Actas","Elaborar, gestionar, aprobar y firmar actas institucionales.",abrirAdministracionActas);
    if(contexto.tipo==="PERSONA" && socioEsAfiliadoSindicalActivo()) add("Reuniones y Estadísticas","Consultar reuniones, asistencia, participación y grabaciones.",abrirMesaAsistenciaEstadistica);
    if(contexto.tipo==="SINDICATO" && ["PRESIDENTE","SECRETARIO","TESORERO"].includes(normalizarCargoSindical(contexto.cargo))) add("Gestión de Socios","Consultar, incorporar y gestionar socios y sus antecedentes.",abrirRegistroSocios);
    if(contexto.tipo==="SINDICATO" && ["PRESIDENTE","SECRETARIO","TESORERO"].includes(normalizarCargoSindical(contexto.cargo))) add("Archivo Sindical","Consultar los documentos y actas oficiales del sindicato.",abrirArchivoSindical);
    if(contexto.tipo==="PERSONA" && socioEsAfiliadoSindicalActivo()) add("Archivo Sindical","Consultar los documentos y actas oficiales de tu sindicato.",abrirArchivoSindical);
    if(contexto.tipo==="FEDERACION" && puedeAdministrarCentroFederacion(contexto.cargo)) add("Archivo Federativo","Consultar las actas formalizadas y, desde Secretaría, administrar los documentos de esta Federación.",function(){ window.abrirArchivoFederativo(); });
    if(contexto.tipo==="FEDERACION" && puedeAdministrarCentroFederacion(contexto.cargo)) add("Gestión de Sindicatos","Consultar sindicatos, dirigentes y socios; incorporar nuevas organizaciones",abrirRegistroSindicatosFederacion);
    // Orden alfabético uniforme para PERSONA, SINDICATO, FEDERACIÓN y demás contextos.
    const ordenHerramientas = new Intl.Collator("es-CL", { sensitivity: "base", numeric: true });
    [...list.querySelectorAll(":scope > .context-tool-option")]
        .sort((a, b) => ordenHerramientas.compare(
            a.querySelector(".context-option-title")?.textContent || "",
            b.querySelector(".context-option-title")?.textContent || ""
        ))
        .forEach((boton) => list.appendChild(boton));
    mostrarPantalla("contextToolsCard");
}
// Centro de Comunicaciones: primera entrega funcional (socio <-> Secretaría).
let centroRealtimeChannel = null;
let centroRefreshEnCurso = false;
let centroRefreshTimer = null;
let centroSnapshot = null;
function detenerCentroComunicaciones() {
    if (centroRefreshTimer) { clearInterval(centroRefreshTimer); centroRefreshTimer = null; }
    detenerCentroInstitucionalRealtime();
    if (centroRealtimeChannel && supabaseClient && typeof supabaseClient.removeChannel === "function") { try { supabaseClient.removeChannel(centroRealtimeChannel); } catch (_) {} }
    centroRealtimeChannel = null;
    centroSnapshot = null;
}
let centroLineaActiva = "socios";
let centroCategoriaActiva = "MENSAJE";
let centroFederacionSindicatoSeleccionado = "";
let centroFederacionSindicatoNombreSeleccionado = "";
function abrirCentroComunicaciones() {
    const c=NEOMEC.contextoActivo;
    const socio=c&&c.tipo==="PERSONA";
    if(socio&&!socioEsAfiliadoSindicalActivo()){establecerMensaje("contextMessage","El Centro de Comunicaciones requiere una afiliación sindical activa verificada.");return;}
    const secretarioSindicato=c&&c.tipo==="SINDICATO"&&puedeAdministrarCentroSindical(c.cargo);
    const secretarioFederacion=c&&c.tipo==="FEDERACION"&&puedeAdministrarCentroFederacion(c.cargo);
    if(!socio&&!secretarioSindicato&&!secretarioFederacion){establecerMensaje("contextMessage","Centro de Comunicaciones no está habilitado para este contexto.");return;}
    centroLineaActiva=secretarioFederacion?"institucional":"socios";
    centroCategoriaActiva="MENSAJE";
    centroFederacionSindicatoSeleccionado="";
    centroFederacionSindicatoNombreSeleccionado="";
    document.getElementById("centroSocioPanel").classList.toggle("hidden",!socio);
    document.getElementById("centroSecretariaPanel").classList.toggle("hidden",!secretarioSindicato);
    document.getElementById("centroFederacionEnvioPanel").classList.toggle("hidden",!secretarioSindicato);
    document.getElementById("centroFederacionRecepcionPanel").classList.toggle("hidden",!secretarioFederacion);
    // La selección de línea pertenece exclusivamente al contexto Sindicato.
    // Persona y Federación nunca deben heredar los botones 2a/2b.
    const selectorLineas=document.getElementById("centroLineasGrupo");
    selectorLineas.classList.toggle("hidden",!secretarioSindicato);
    selectorLineas.toggleAttribute("hidden",!secretarioSindicato);
    document.getElementById("centroFederacionSindicatoFiltroGrupo").classList.toggle("hidden",!secretarioFederacion);
    document.getElementById("centroFederacionSindicatoFiltroGrupo").toggleAttribute("hidden",!secretarioFederacion);
    const categoriasIniciales=document.getElementById("centroCategoriasGrupo");
    categoriasIniciales.classList.toggle("hidden",secretarioFederacion);
    categoriasIniciales.toggleAttribute("hidden",secretarioFederacion);
    document.getElementById("centroVerSolicitudes").classList.remove("hidden");
    const selectorLinea=document.getElementById("centroLineaSelector");if(selectorLinea)selectorLinea.value=centroLineaActiva==="institucional"?"institucional":"socios";
    document.getElementById("centroComunicacionesIntro").textContent=socio
        ?"Comunícate con Secretaría y consulta el seguimiento de tus casos laborales."
        :secretarioSindicato
            ?"Presidencia y Secretaría pueden gestionar las consultas de socios y los casos laborales del sindicato, además de las comunicaciones institucionales con Federación."
            :"Comunícate con los sindicatos afiliados y consulta el seguimiento de sus casos laborales.";
    document.getElementById("centroSolicitudesTitulo").textContent="Casos laborales";
    document.getElementById("centroSolicitudesIntro").textContent=socio
        ?"Consulta tus casos laborales, estados y respuestas."
        :secretarioSindicato
            ?"Consulta los casos laborales recibidos de los socios de este sindicato."
            :"Consulta los casos laborales del flujo institucional con los sindicatos afiliados.";
    document.getElementById("centroVerComunicaciones").textContent="Mensajes y consultas";
    document.getElementById("centroVerSolicitudes").textContent="Casos laborales";
    document.getElementById("centroComunicacionesActualizar").textContent="Actualizar comunicaciones";
    iniciarCentroInstitucionalRealtime();
    mostrarCentroSeccion("comunicaciones");
    centroMensaje(""); mostrarPantalla("centroComunicacionesCard");
    if(secretarioSindicato)cargarFederacionesParaComunicacion();
    if(secretarioFederacion){cargarSindicatosParaComunicacionFederacion();}

}
function mostrarCentroSeccion(seccion) {
    const c=NEOMEC.contextoActivo;
    const socio=c&&c.tipo==="PERSONA";
    const secretarioSindicato=c&&c.tipo==="SINDICATO"&&puedeAdministrarCentroSindical(c.cargo);
    const secretarioFederacion=c&&c.tipo==="FEDERACION"&&puedeAdministrarCentroFederacion(c.cargo);
    if(seccion==="institucional") { centroLineaActiva="institucional"; centroCategoriaActiva="MENSAJE"; centroInstitucionalSnapshot=null; }
    else if(seccion==="linea-socios") { centroLineaActiva="socios"; centroCategoriaActiva="MENSAJE"; centroInstitucionalSnapshot=null; }
    else if(seccion==="comunicaciones") { centroCategoriaActiva="MENSAJE"; centroInstitucionalSnapshot=null; }
    else if(seccion==="solicitudes") { centroCategoriaActiva="CASO_LABORAL"; centroInstitucionalSnapshot=null; }
    const institucional=(centroLineaActiva==="institucional"&&(secretarioSindicato||secretarioFederacion));
    const btnCategoriaMensajes=document.getElementById("centroVerComunicaciones");
    const btnCategoriaCasos=document.getElementById("centroVerSolicitudes");
    if(btnCategoriaMensajes)btnCategoriaMensajes.textContent=secretarioSindicato&&!institucional?"Respuestas y consultas":"Mensajes y consultas";
    if(btnCategoriaCasos)btnCategoriaCasos.textContent=secretarioFederacion?"Casos laborales de sindicatos":institucional?"Casos laborales institucionales":"Casos laborales";
    const solicitudesTitulo=document.getElementById("centroSolicitudesTitulo");
    const solicitudesIntro=document.getElementById("centroSolicitudesIntro");
    if(solicitudesTitulo)solicitudesTitulo.textContent=secretarioFederacion?"Casos laborales de sindicatos":institucional?"Casos laborales institucionales":"Casos laborales";
    if(solicitudesIntro)solicitudesIntro.textContent=secretarioFederacion?"Inicia y consulta casos laborales del sindicato afiliado seleccionado, con adjuntos, respuestas y seguimiento.":institucional?"Casos laborales propios de la relación institucional Sindicato–Federación, con adjuntos, respuestas y seguimiento independiente de los casos personales de socios.":socio?"Consulta tus casos laborales, estados y respuestas.":"Consulta y gestiona los casos laborales recibidos de los socios de este sindicato.";
    actualizarCentroCategoriasAyuda(socio?"socio":secretarioSindicato?(institucional?"sindicato-institucional":"sindicato-socios"):"federacion");
    const solicitudes=centroCategoriaActiva==="CASO_LABORAL"&&!institucional&&(socio||secretarioSindicato);
    const comunicaciones=!institucional&&!solicitudes;
    document.getElementById("centroComunicacionesContenido").classList.toggle("hidden",!comunicaciones&&!institucional);
    document.getElementById("centroSolicitudesContenido").classList.toggle("hidden",!solicitudes);
    document.getElementById("centroComunicacionesActualizar").classList.toggle("hidden",solicitudes);
    const categoriasGrupo=document.getElementById("centroCategoriasGrupo");
    if(categoriasGrupo){
        const ocultarCategorias=!!secretarioFederacion&&!centroFederacionSindicatoSeleccionado;
        categoriasGrupo.classList.toggle("hidden",ocultarCategorias);
        categoriasGrupo.toggleAttribute("hidden",ocultarCategorias);
    }
    const selectorLineas=document.getElementById("centroLineasGrupo");
    if(selectorLineas){
        const mostrarSelector=!!secretarioSindicato;
        selectorLineas.classList.toggle("hidden",!mostrarSelector);
        selectorLineas.toggleAttribute("hidden",!mostrarSelector);
    }
    const btnComunicaciones=document.getElementById("centroVerComunicaciones");
    btnComunicaciones.classList.toggle("access-button",centroCategoriaActiva==="MENSAJE");
    btnComunicaciones.classList.toggle("secondary-button",centroCategoriaActiva!=="MENSAJE");
    const btnSolicitudes=document.getElementById("centroVerSolicitudes");
    btnSolicitudes.classList.toggle("access-button",centroCategoriaActiva==="CASO_LABORAL");
    btnSolicitudes.classList.toggle("secondary-button",centroCategoriaActiva!=="CASO_LABORAL");
    document.getElementById("centroSocioPanel").classList.toggle("hidden",!comunicaciones||!socio);
    document.getElementById("centroSecretariaPanel").classList.toggle("hidden",!comunicaciones||!secretarioSindicato);
    document.getElementById("centroFederacionEnvioPanel").classList.toggle("hidden",!institucional||!secretarioSindicato);
    document.getElementById("centroFederacionRecepcionPanel").classList.toggle("hidden",!institucional||!secretarioFederacion);
    if(institucional){
        const titulo=document.getElementById("centroFederacionEnvioTitulo");
        if(titulo)titulo.textContent="Comunicación con Federación";
        const boton=document.getElementById("centroFederacionEnviar");
        if(boton)boton.textContent=centroCategoriaActiva==="CASO_LABORAL"?"Enviar caso laboral a Federación":"Enviar a Federación";
        const campoMensaje=document.getElementById("centroFederacionMensaje");
        if(campoMensaje)campoMensaje.placeholder=centroCategoriaActiva==="CASO_LABORAL"?"Describe el caso laboral institucional que necesita revisión":"Describe lo que el sindicato necesita comunicar a Federación";
        const listaSindicato=document.getElementById("centroFederacionEnviadasLista");
        const listaFederacion=document.getElementById("centroFederacionRecibidasLista");
        const tituloBandeja=document.getElementById("centroFederacionRecibidasTitulo");
        if(tituloBandeja)tituloBandeja.textContent=centroCategoriaActiva==="CASO_LABORAL"?"Historial de casos laborales del sindicato seleccionado":"Historial de comunicaciones del sindicato seleccionado";
        const tituloEnvioSindicato=document.getElementById("centroFederacionEnviadasTitulo");
        if(tituloEnvioSindicato)tituloEnvioSindicato.textContent=centroCategoriaActiva==="CASO_LABORAL"?"Historial de casos laborales institucionales":"Historial institucional con Federación";
        if(listaSindicato)listaSindicato.setAttribute("aria-label",centroCategoriaActiva==="CASO_LABORAL"?"Casos laborales institucionales enviados":"Mensajes y consultas institucionales enviados");
        if(listaFederacion)listaFederacion.setAttribute("aria-label",centroCategoriaActiva==="CASO_LABORAL"?"Casos laborales institucionales recibidos":"Mensajes y consultas institucionales recibidos");
        detenerActualizacionMisSolicitudes();detenerActualizacionBandejaSolicitudes();
        const lista=document.getElementById("misSolicitudesLista"),bandeja=document.getElementById("bandejaSolicitudesSocios");
        if(lista)lista.classList.add("hidden");if(bandeja)bandeja.classList.add("hidden");
        cargarCentroInterinstitucional();
        return;
    }
    const mount=document.getElementById("centroSolicitudesMount");
    const lista=document.getElementById("misSolicitudesLista");
    let bandeja=document.getElementById("bandejaSolicitudesSocios");
    if(solicitudes){
        mount.classList.remove("hidden");
        if(secretarioSindicato){
            detenerActualizacionMisSolicitudes();if(lista)lista.classList.add("hidden");
            if(!bandeja){bandeja=document.createElement("section");bandeja.id="bandejaSolicitudesSocios";bandeja.className="archivo-documentos-catalogo";}
            if(bandeja.parentElement!==mount)mount.appendChild(bandeja);bandeja.classList.remove("hidden");
            cargarBandejaSolicitudesSocios(bandeja);detenerActualizacionBandejaSolicitudes();iniciarActualizacionBandejaSolicitudes(bandeja);
        }else{
            detenerActualizacionBandejaSolicitudes();if(lista)lista.classList.remove("hidden");if(bandeja)bandeja.classList.add("hidden");
            cargarMisSolicitudesSindicales();iniciarActualizacionMisSolicitudes();
        }
        return;
    }
    detenerActualizacionBandejaSolicitudes();if(lista)lista.classList.add("hidden");if(bandeja)bandeja.classList.add("hidden");
    mount.classList.add("hidden");detenerActualizacionMisSolicitudes();
    if(institucional)cargarCentroInterinstitucional();else cargarCentroComunicaciones();
}
// Comunicaciones institucionales Sindicato ↔ Federación. Se conserva separada la tabla
// de mensajes personales socio-Secretaría para no mezclar identidades ni historiales.
let centroInstitucionalSnapshot=null;
let centroInstitucionalTimer=null;
let centroInstitucionalChannel=null;
let centroInstitucionalCarga=false;
let centroInstitucionalPendiente=false;
function detenerCentroInstitucionalRealtime(){
    if(centroInstitucionalTimer){clearInterval(centroInstitucionalTimer);centroInstitucionalTimer=null;}
    if(centroInstitucionalChannel&&supabaseClient&&typeof supabaseClient.removeChannel==="function"){try{supabaseClient.removeChannel(centroInstitucionalChannel);}catch(_){}}
    centroInstitucionalChannel=null;centroInstitucionalSnapshot=null;
}
function centroInstitucionalVisible(){const card=document.getElementById("centroComunicacionesCard"),envio=document.getElementById("centroFederacionEnvioPanel"),recepcion=document.getElementById("centroFederacionRecepcionPanel");return !!(card&&!card.classList.contains("hidden")&&((envio&&!envio.classList.contains("hidden"))||(recepcion&&!recepcion.classList.contains("hidden"))));}
async function cargarFederacionesParaComunicacion(){
    const destino=document.getElementById("centroFederacionDestino"),nombre=document.getElementById("centroFederacionDestinoNombre"),c=NEOMEC.contextoActivo;
    if(!destino||!c||c.tipo!=="SINDICATO"||!puedeAdministrarCentroSindical(c.cargo))return;
    destino.value="";
    if(nombre)nombre.textContent="Verificando la Federación afiliada…";
    try{
        const {data,error}=await supabaseClient.rpc("neomec_mis_federaciones_para_comunicar",{p_sindicato_id:c.entidadId});
        if(error)throw error;
        const afiliaciones=(Array.isArray(data)?data:[]).filter(f=>f&&f.federacion_id&&f.federacion_nombre);
        if(afiliaciones.length!==1){
            if(nombre)nombre.textContent=afiliaciones.length===0?"No se encontró una afiliación federativa activa verificada.":"La afiliación federativa requiere revisión: se encontraron varias relaciones activas.";
            centroMensaje("No se puede enviar la consulta hasta verificar que el sindicato tenga una única Federación afiliada activa.",true);return;
        }
        destino.value=afiliaciones[0].federacion_id;
        if(nombre)nombre.textContent=afiliaciones[0].federacion_nombre+" · Federación afiliada registrada";
    }catch(e){destino.value="";if(nombre)nombre.textContent="No se pudo verificar la Federación afiliada.";centroMensaje("No se pudo comprobar la afiliación federativa. "+(e&&e.message?e.message:"Intenta nuevamente."),true);}
}
// Los casos antiguos pueden contener el JSON completo de la herramienta en el mensaje.
// Mostrar solo la parte legible anterior al bloque técnico; el PDF adjunto conserva el antecedente.
function centroMensajeInstitucionalVisible(mensaje){
    const texto=String(mensaje||"").trim();
    const marcador=/\n\s*(?:Resultado original de la herramienta|Resultado original|Payload original de la herramienta)\s*:?/i;
    const corte=texto.search(marcador);
    return (corte>=0?texto.slice(0,corte):texto).trim()||"Consulta institucional; revisa el PDF adjunto para ver el antecedente.";
}

async function cargarCentroInterinstitucional(){
    if(centroInstitucionalCarga){centroInstitucionalPendiente=true;return;}
    const c=NEOMEC.contextoActivo;
    const esSecretarioSindicato=c&&c.tipo==="SINDICATO"&&puedeAdministrarCentroSindical(c.cargo);
    const esSecretarioFederacion=c&&c.tipo==="FEDERACION"&&puedeAdministrarCentroFederacion(c.cargo);
    if(!esSecretarioSindicato&&!esSecretarioFederacion)return;
    const destino=document.getElementById(esSecretarioSindicato?"centroFederacionEnviadasLista":"centroFederacionRecibidasLista");
    if(!destino)return;
    centroInstitucionalCarga=true;
    try{
        let q=supabaseClient.from("centro_comunicaciones_interinstitucionales").select("id,sindicato_id,federacion_id,sindicato_nombre,federacion_nombre,remitente_persona_id,remitente_nombre,asunto,mensaje_inicial,categoria,estado,creado_por_auth_user_id,respuesta_federacion,respuesta_en,respondida_por_auth_user_id,creado_en,actualizado_en");
        q=esSecretarioSindicato?q.eq("sindicato_id",c.entidadId):q.eq("federacion_id",c.entidadId);
        if(esSecretarioFederacion){if(!centroFederacionSindicatoSeleccionado){destino.replaceChildren(centroEl("p","archivo-documentos-vacio","Selecciona un sindicato afiliado para consultar su historial institucional."));return;}q=q.eq("sindicato_id",centroFederacionSindicatoSeleccionado);}
        q=q.eq("categoria",centroCategoriaActiva);
        const {data,error}=await q.order("creado_en",{ascending:false});if(error)throw error;
        const filas=Array.isArray(data)?data:[];
        let archivos=[];
        if(filas.length){const {data:archivosData,error:archivosError}=await supabaseClient.from("centro_comunicaciones_interinstitucionales_archivos").select("id,comunicacion_id,nombre_archivo,tipo_mime,tamano_bytes,ruta_storage,creado_en,subido_por_auth_user_id").in("comunicacion_id",filas.map(x=>x.id)).order("creado_en",{ascending:true});if(archivosError)throw archivosError;archivos=Array.isArray(archivosData)?archivosData:[];}
        const foto=JSON.stringify({filas:filas,archivos:archivos});
        if(foto===centroInstitucionalSnapshot)return;
        centroInstitucionalSnapshot=foto;destino.replaceChildren();
        if(!filas.length){destino.appendChild(centroEl("p","archivo-documentos-vacio",esSecretarioSindicato?(centroCategoriaActiva==="CASO_LABORAL"?"Todavía no has enviado casos laborales a Federación.":"Todavía no has enviado comunicaciones a Federación."):(centroCategoriaActiva==="CASO_LABORAL"?"Todavía no hay casos laborales institucionales para este sindicato.":"Todavía no hay comunicaciones institucionales para este sindicato.")));return;}
        const archivosPorComunicacion=new Map();archivos.forEach(a=>{if(!archivosPorComunicacion.has(a.comunicacion_id))archivosPorComunicacion.set(a.comunicacion_id,[]);archivosPorComunicacion.get(a.comunicacion_id).push(a);});
        destino.appendChild(centroEl("p","centro-muted",(centroCategoriaActiva==="CASO_LABORAL"?"Casos laborales: ":"Comunicaciones: ")+filas.length));
        filas.forEach(item=>{
            const card=centroEl("article","archivo-documento-item");
            card.appendChild(centroEl("h3","",(centroCategoriaActiva==="CASO_LABORAL"?"Caso laboral: ":"")+(item.asunto||"Comunicación")));
            const organizacion=esSecretarioSindicato?(item.federacion_nombre||"Federación destinataria"):(item.sindicato_nombre||"Sindicato remitente");
            card.appendChild(centroEl("p","centro-muted",(esSecretarioSindicato?"Destinatario: ":"Remitente: ")+organizacion));
            if(esSecretarioFederacion)card.appendChild(centroEl("p","centro-muted","Iniciado por la Secretaría del sindicato"));
            card.appendChild(centroEl("p","centro-muted","Fecha: "+centroFecha(item.creado_en)+" · Estado: "+centroEtiquetaEstado(item.estado)));
            card.appendChild(centroEl("p","centro-cuerpo-mensaje",centroCategoriaActiva==="CASO_LABORAL"?centroMensajeInstitucionalVisible(item.mensaje_inicial):(item.mensaje_inicial||"")));
            centroInstitucionalPintarArchivos(card,item,archivosPorComunicacion.get(item.id)||[]);
            if(esSecretarioSindicato){
                card.appendChild(centroEl("h4","","Respuesta de Federación"));
                card.appendChild(centroEl("p","centro-cuerpo-mensaje",String(item.respuesta_federacion||"").trim()||"Federación todavía no ha respondido."));
                if(item.respuesta_en)card.appendChild(centroEl("p","centro-muted","Respondida: "+centroFecha(item.respuesta_en)));
            }else{
                card.appendChild(centroEl("label","centro-respuesta-label","Respuesta de Federación"));
                const field=document.createElement("textarea");field.rows=3;field.maxLength=8000;field.value=item.respuesta_federacion||"";field.placeholder="Escribe la respuesta dirigida a la Secretaría del sindicato";
                const actions=centroEl("div","centro-actions");const btn=centroEl("button","secondary-button",item.respuesta_federacion?"Actualizar respuesta":"Enviar respuesta");btn.type="button";btn.addEventListener("click",()=>responderCentroInterinstitucional(item,field,btn));actions.appendChild(btn);card.append(field,actions);
            }
            const borrar=centroEl("button","secondary-button centro-eliminar-compartido","Eliminar comunicación y archivos para ambos");borrar.type="button";borrar.addEventListener("click",()=>eliminarCentroInterinstitucional(item,borrar));card.appendChild(borrar);
            destino.appendChild(card);
        });
    }catch(e){
        destino.replaceChildren();
        const detalle=String(e&&e.message?e.message:"");
        const faltaEsquema=/categoria|column .* does not exist|schema cache/i.test(detalle);
        const texto=faltaEsquema
            ?"La base de datos necesita la migración de categorías institucionales incluida en este ZIP. Ejecútala en Supabase y vuelve a actualizar. Detalle: "+detalle
            :"No se pudieron cargar las comunicaciones institucionales. "+(detalle||"Intenta nuevamente.");
        destino.appendChild(centroEl("p","archivo-documentos-vacio",texto));
    }
    finally{centroInstitucionalCarga=false;if(centroInstitucionalPendiente){centroInstitucionalPendiente=false;setTimeout(cargarCentroInterinstitucional,0);}}
}
async function enviarCentroInterinstitucional(event){
    event.preventDefault();const c=NEOMEC.contextoActivo,asunto=String(document.getElementById("centroFederacionAsunto").value||"").trim(),mensaje=String(document.getElementById("centroFederacionMensaje").value||"").trim(),federacionId=document.getElementById("centroFederacionDestino").value,input=document.getElementById("centroFederacionArchivos"),btn=document.getElementById("centroFederacionEnviar");
    if(!c||c.tipo!=="SINDICATO"||!puedeAdministrarCentroSindical(c.cargo)||!c.entidadId){centroMensaje("Debes actuar desde Presidencia o Secretaría del sindicato.",true);return;}
    if(!federacionId||!asunto||!mensaje){centroMensaje("No se ha verificado la Federación afiliada, o falta completar el asunto y la consulta.",true);return;}
    let archivos;try{archivos=centroValidarArchivos(input.files);}catch(e){centroMensaje(e.message,true);return;}
    btn.disabled=true;try{
        const user=(await supabaseClient.auth.getUser()).data.user;if(!user)throw new Error("Tu sesión expiró. Vuelve a ingresar.");
        const {data,error}=await supabaseClient.from("centro_comunicaciones_interinstitucionales").insert({sindicato_id:c.entidadId,federacion_id:federacionId,asunto,mensaje_inicial:mensaje,categoria:centroCategoriaActiva,estado:"RECIBIDA",creado_por_auth_user_id:user.id}).select("id").single();
        if(error)throw error;
        document.getElementById("centroFederacionAsunto").value="";document.getElementById("centroFederacionMensaje").value="";
        centroMensaje("Comunicación enviada a Federación en nombre del sindicato.");
        if(archivos.length){try{const n=await centroInstitucionalSubirArchivos(data,input,archivos);centroMensaje("Comunicación enviada con "+n+" archivo(s) adjunto(s). ");}catch(e){centroMensaje("La consulta se envió, pero hubo un problema con los archivos: "+(e&&e.message?e.message:"intenta adjuntarlos desde la comunicación."),true);}}else input.value="";
        centroInstitucionalSnapshot=null;await cargarCentroInterinstitucional();
    }catch(e){centroMensaje("No se pudo enviar la comunicación. "+(e&&e.message?e.message:"Intenta nuevamente."),true);}finally{btn.disabled=false;}
}
async function cargarSindicatosParaComunicacionFederacion(){
    const select=document.getElementById("centroFederacionSindicatoFiltro"),c=NEOMEC.contextoActivo;
    if(!select||!c||c.tipo!=="FEDERACION")return;
    select.replaceChildren(new Option("Selecciona un sindicato afiliado",""));
    centroFederacionSindicatoSeleccionado="";centroFederacionSindicatoNombreSeleccionado="";centroInstitucionalSnapshot=null;
    try{
        const {data,error}=await supabaseClient.rpc("neomec_sindicatos_afiliados_para_comunicar",{p_federacion_id:c.entidadId});
        if(error)throw error;
        const filas=Array.isArray(data)?data:[];
        const unicos=new Map();filas.forEach(x=>{const nombre=x&&(x.sindicato_nombre||x.nombre);if(x&&x.sindicato_id&&nombre)unicos.set(x.sindicato_id,nombre);});
        [...unicos.entries()].sort((a,b)=>a[1].localeCompare(b[1],"es")).forEach(([id,nombre])=>select.add(new Option(nombre,id)));
        if(!unicos.size)centroMensaje("No se encontraron sindicatos con afiliación federativa activa verificada.",true);
        const lista=document.getElementById("centroFederacionRecibidasLista");if(lista)lista.replaceChildren(centroEl("p","archivo-documentos-vacio",unicos.size?"Selecciona un sindicato afiliado para ver sus comunicaciones.":"No hay sindicatos afiliados activos disponibles."));
    }catch(e){
        const detalle=String(e&&e.message?e.message:"");
        const faltaFuncion=/neomec_sindicatos_afiliados_para_comunicar|schema cache|PGRST202/i.test(detalle);
        const aviso=faltaFuncion
            ?"Falta aplicar en Supabase la migración NEOMEC_CENTRO_COMUNICACIONES_CATEGORIAS_INSTITUCIONALES.sql y actualizar el esquema de la API. No se pudo cargar la lista de sindicatos afiliados."
            :"No se pudo cargar la lista de sindicatos afiliados. "+(detalle||"Intenta nuevamente.");
        centroMensaje(aviso,true);
        const lista=document.getElementById("centroFederacionRecibidasLista");
        if(lista)lista.replaceChildren(centroEl("p","archivo-documentos-vacio",aviso));
    }
}
function actualizarCentroCategoriasAyuda(modo){
    const mensajes=document.getElementById("centroMensajesDescripcion"),casos=document.getElementById("centroCasosDescripcion");if(!mensajes||!casos)return;
    const textos={
        socio:{mensajeTitulo:"Mensajes y consultas",casoTitulo:"Casos laborales",mensaje:"Envía consultas y comunicaciones a Secretaría.",caso:"Tus casos laborales, sus respuestas y seguimiento."},
        "sindicato-socios":{mensajeTitulo:"Respuestas y consultas",casoTitulo:"Casos laborales",mensaje:"Responde las consultas de los socios y revisa el historial de comunicaciones.",caso:"Casos laborales recibidos de socios, con respuestas y seguimiento."},
        "sindicato-institucional":{mensajeTitulo:"Mensajes y consultas",casoTitulo:"Casos laborales institucionales",mensaje:"Inicia y consulta comunicaciones institucionales con la Federación afiliada.",caso:"Casos propios de la relación Sindicato–Federación, separados de los casos personales."},
        federacion:{mensajeTitulo:"Mensajes y consultas",casoTitulo:"Casos laborales de sindicatos",mensaje:"Envía consultas y comunicaciones al sindicato afiliado seleccionado y revisa sus respuestas.",caso:"Inicia y consulta casos laborales del sindicato afiliado, con sus respuestas y seguimiento."}
    };
    const t=textos[modo]||textos.socio;mensajes.textContent=t.mensaje;casos.textContent=t.caso;
    const ayuda=document.getElementById("centroCategoriasAyuda");
    if(ayuda){const titulos=ayuda.querySelectorAll("strong");if(titulos[0])titulos[0].textContent=t.mensajeTitulo;if(titulos[1])titulos[1].textContent=t.casoTitulo;ayuda.classList.toggle("hidden",false);}
}
async function centroInstitucionalSubirArchivos(item,input,listaArchivos){
    const files=centroValidarArchivos(listaArchivos||input.files);if(!files.length)return 0;
    const user=(await supabaseClient.auth.getUser()).data.user;if(!user)throw new Error("Tu sesión expiró. Vuelve a ingresar.");let subidos=0;
    for(const file of files){const idArchivo=(window.crypto&&crypto.randomUUID)?crypto.randomUUID():(Date.now().toString(36)+Math.random().toString(36).slice(2,12));const ruta=item.id+"/"+idArchivo+"_"+centroNombreSeguro(file.name);const mime=centroMime(file.name,file.type);const {error:upError}=await supabaseClient.storage.from(CENTRO_ARCHIVOS_BUCKET).upload(ruta,file,{contentType:mime,upsert:false});if(upError)throw new Error("No se pudo subir «"+file.name+"»: "+upError.message);const {error:metaError}=await supabaseClient.from("centro_comunicaciones_interinstitucionales_archivos").insert({comunicacion_id:item.id,subido_por_auth_user_id:user.id,nombre_archivo:file.name,tipo_mime:mime,tamano_bytes:file.size,ruta_storage:ruta});if(metaError)throw new Error("El archivo se subió, pero no se pudo registrar: "+metaError.message);subidos++;}
    if(input)input.value="";return subidos;
}
function centroInstitucionalPintarArchivos(card,item,archivos){
    const sec=centroEl("section","centro-archivos");sec.appendChild(centroEl("h4","","Documentos compartidos"));
    if(!archivos.length)sec.appendChild(centroEl("p","centro-muted","No hay documentos adjuntos."));
    else{const lista=centroEl("ul","centro-archivos-lista");archivos.forEach(a=>{const li=centroEl("li","centro-archivo-fila");li.appendChild(centroEl("span","",a.nombre_archivo+" · "+centroTamano(Number(a.tamano_bytes)||0)));const btn=centroEl("button","secondary-button","Abrir / descargar");btn.type="button";btn.addEventListener("click",()=>centroDescargarArchivo(a,btn));li.appendChild(btn);lista.appendChild(li);});sec.appendChild(lista);}
    const form=centroEl("div","centro-adjuntar-form"),label=centroEl("label","","Adjuntar documentos a esta comunicación privada");const input=document.createElement("input");input.type="file";input.multiple=true;input.accept=".pdf,.doc,.docx,.odt,.xls,.xlsx,.ods,.ppt,.pptx,.txt,.jpg,.jpeg,.png";label.appendChild(input);const btn=centroEl("button","secondary-button","Adjuntar archivos");btn.type="button";btn.addEventListener("click",async()=>{try{const files=centroValidarArchivos(input.files);if(!files.length){centroMensaje("Selecciona al menos un archivo.",true);return;}btn.disabled=true;const n=await centroInstitucionalSubirArchivos(item,input,files);centroMensaje(n===1?"Archivo adjuntado a la consulta institucional.":n+" archivos adjuntados a la consulta institucional.");centroInstitucionalSnapshot=null;await cargarCentroInterinstitucional();}catch(e){centroMensaje("No se pudieron adjuntar los archivos. "+(e&&e.message?e.message:"Intenta nuevamente."),true);}finally{btn.disabled=false;}});form.append(label,btn);sec.appendChild(form);card.appendChild(sec);
}
async function responderCentroInterinstitucional(item,field,btn){
    const respuesta=String(field.value||"").trim(),c=NEOMEC.contextoActivo;if(!respuesta){centroMensaje("Escribe una respuesta antes de enviarla.",true);field.focus();return;}
    if(!c||c.tipo!=="FEDERACION"||!puedeAdministrarCentroFederacion(c.cargo)||c.entidadId!==item.federacion_id){centroMensaje("La respuesta debe enviarse desde un cargo administrador de la Federación destinataria.",true);return;}
    btn.disabled=true;try{const user=(await supabaseClient.auth.getUser()).data.user;if(!user)throw new Error("Tu sesión expiró. Vuelve a ingresar.");const now=new Date().toISOString();const {error}=await supabaseClient.from("centro_comunicaciones_interinstitucionales").update({respuesta_federacion:respuesta,respuesta_en:now,estado:"RESPONDIDA",actualizado_en:now,respondida_por_auth_user_id:user.id}).eq("id",item.id).eq("federacion_id",c.entidadId);if(error)throw error;centroMensaje("Respuesta guardada correctamente.");centroInstitucionalSnapshot=null;await cargarCentroInterinstitucional();}catch(e){centroMensaje("No se pudo guardar la respuesta. "+(e&&e.message?e.message:"Intenta nuevamente."),true);}finally{btn.disabled=false;}
}
async function eliminarCentroInterinstitucional(item,btn){
    const c=NEOMEC.contextoActivo;
    if(!c||!((c.tipo==="FEDERACION"&&puedeAdministrarCentroFederacion(c.cargo)&&c.entidadId===item.federacion_id)||(c.tipo==="SINDICATO"&&puedeAdministrarCentroSindical(c.cargo)&&c.entidadId===item.sindicato_id))){centroMensaje("Solo los participantes institucionales autorizados pueden eliminar esta comunicación.",true);return;}
    if(!window.confirm("¿Eliminar definitivamente esta comunicación institucional? Desaparecerá para el sindicato y para la Federación, incluidos los archivos adjuntos. Esta acción no se puede deshacer."))return;
    btn.disabled=true;const original=btn.textContent;btn.textContent="Eliminando…";
    try{
        const user=(await supabaseClient.auth.getUser()).data.user;if(!user)throw new Error("Tu sesión expiró. Vuelve a ingresar.");
        const {data:archivos,error:errArchivos}=await supabaseClient.from("centro_comunicaciones_interinstitucionales_archivos").select("ruta_storage").eq("comunicacion_id",item.id);
        if(errArchivos)throw new Error("No se pudieron comprobar los archivos; no se eliminó la comunicación. "+errArchivos.message);
        const rutas=[...new Set((archivos||[]).map(x=>x&&x.ruta_storage).filter(x=>typeof x==="string"&&x.trim()))];
        if(rutas.length){const {data:eliminados,error}=await supabaseClient.storage.from(CENTRO_ARCHIVOS_BUCKET).remove(rutas);if(error)throw new Error("No se pudieron eliminar los archivos adjuntos; la comunicación se conserva. "+error.message);if(Array.isArray(eliminados)&&eliminados.length!==rutas.length)throw new Error("Storage no confirmó la eliminación de todos los archivos; la comunicación se conserva y debes revisar los adjuntos.");}
        let q=supabaseClient.from("centro_comunicaciones_interinstitucionales").delete().eq("id",item.id).eq("sindicato_id",item.sindicato_id).eq("federacion_id",item.federacion_id);
        const {data,error}=await q.select("id");
        if(error)throw new Error("Supabase no confirmó el borrado de la comunicación. "+error.message);
        if(!data||data.length!==1)throw new Error("Supabase no confirmó la eliminación. Revisa los permisos de la migración.");
        centroMensaje("Comunicación institucional y archivos eliminados para ambos participantes.");centroInstitucionalSnapshot=null;await cargarCentroInterinstitucional();
    }catch(e){centroMensaje("No se pudo completar la eliminación compartida. "+(e&&e.message?e.message:"Intenta nuevamente."),true);}
    finally{btn.disabled=false;btn.textContent=original;}
}

function iniciarCentroInstitucionalRealtime(){
    detenerCentroInstitucionalRealtime();const c=NEOMEC.contextoActivo;if(!c||!supabaseClient)return;
    const esSecretarioSindicato=c.tipo==="SINDICATO"&&puedeAdministrarCentroSindical(c.cargo);
    const esSecretarioFederacion=c.tipo==="FEDERACION"&&puedeAdministrarCentroFederacion(c.cargo);
    const id=esSecretarioSindicato?c.entidadId:(esSecretarioFederacion?c.entidadId:null);if(!id||(!esSecretarioSindicato&&!esSecretarioFederacion))return;
    const actualizar=()=>{if(!centroInstitucionalVisible())return;if(centroInstitucionalCarga){centroInstitucionalPendiente=true;return;}centroInstitucionalSnapshot=null;cargarCentroInterinstitucional();};
    try{centroInstitucionalChannel=supabaseClient.channel("centro-institucional-"+(esSecretarioSindicato?"sindicato-":"federacion-")+id).on("postgres_changes",{event:"*",schema:"public",table:"centro_comunicaciones_interinstitucionales",filter:(esSecretarioSindicato?"sindicato_id=eq.":"federacion_id=eq.")+id},actualizar).subscribe();}catch(e){console.warn("NEOMEC: no se pudo iniciar actualización en tiempo real de comunicaciones institucionales.",e);}
    centroInstitucionalTimer=setInterval(()=>{if(centroInstitucionalVisible())cargarCentroInterinstitucional();},3500);
}

async function eliminarCentroComunicacion(item,btn){
    const c=NEOMEC.contextoActivo,socio=c&&c.tipo==="PERSONA";
    const a=socio?(NEOMEC.afiliacionesSindicales||[]).find(x=>x&&x.sindicato_id===item.sindicato_id&&String(x.estado||"").toUpperCase()==="ACTIVA"):null;
    if(socio){if(!NEOMEC.persona||NEOMEC.persona.id!==item.socio_persona_id||!a){centroMensaje("No se pudo comprobar que esta comunicación te pertenece.",true);return;}}
    else if(!c||c.tipo!=="SINDICATO"||!puedeAdministrarCentroSindical(c.cargo)||c.entidadId!==item.sindicato_id){centroMensaje("Solo la Secretaría del sindicato correspondiente puede eliminar esta comunicación.",true);return;}
    if(!window.confirm("¿Eliminar definitivamente este mensaje compartido? Desaparecerá para el socio y para Secretaría, incluidos los archivos adjuntos. Esta acción no se puede deshacer."))return;
    btn.disabled=true;const original=btn.textContent;btn.textContent="Eliminando…";
    try{
        const user=(await supabaseClient.auth.getUser()).data.user;if(!user)throw new Error("Tu sesión expiró. Vuelve a ingresar.");
        const {data:archivos,error:errArchivos}=await supabaseClient.from("centro_comunicaciones_archivos").select("ruta_storage").eq("comunicacion_id",item.id);
        if(errArchivos)throw new Error("No se pudieron comprobar los archivos; no se eliminó el mensaje. "+errArchivos.message);
        const rutas=[...new Set((archivos||[]).map(x=>x&&x.ruta_storage).filter(x=>typeof x==="string"&&x.trim()))];
        if(rutas.length){const {data:eliminados,error}=await supabaseClient.storage.from(CENTRO_ARCHIVOS_BUCKET).remove(rutas);if(error)throw new Error("No se pudieron eliminar los archivos adjuntos; el mensaje se conserva. "+error.message);if(Array.isArray(eliminados)&&eliminados.length!==rutas.length)throw new Error("Storage no confirmó la eliminación de todos los archivos; el mensaje se conserva y debes revisar los adjuntos.");}
        let q=supabaseClient.from("centro_comunicaciones").delete().eq("id",item.id).eq("sindicato_id",item.sindicato_id).eq("tipo_comunicacion","DIRECTA");
        if(socio)q=q.eq("socio_persona_id",NEOMEC.persona.id);
        const {data,error}=await q.select("id");
        if(error)throw new Error("Supabase no confirmó el borrado del mensaje. "+error.message);
        if(!data||data.length!==1)throw new Error("Supabase no confirmó la eliminación. Revisa el tipo de comunicación y los permisos.");
        centroMensaje("Mensaje y archivos eliminados para ambos participantes.");
        await cargarCentroComunicaciones();
    }catch(e){centroMensaje("No se pudo completar el borrado compartido. "+(e&&e.message?e.message:"Intenta nuevamente."),true);}
    finally{btn.disabled=false;btn.textContent=original;}
}
function centroMensaje(texto,error=false){const el=document.getElementById("centroComunicacionesMensaje");if(el){el.textContent=texto||"";el.classList.toggle("is-error",!!error);}}
function centroEl(tag,clase,texto){const el=document.createElement(tag);if(clase)el.className=clase;if(texto!==undefined&&texto!==null)el.textContent=texto;return el;}
function centroFecha(v){return v?new Date(v).toLocaleString("es-CL"):"Fecha no disponible";}
function centroEtiquetaEstado(s){return ({RECIBIDA:"Recibida",RESPONDIDA:"Respondida",CERRADA:"Cerrada"})[String(s||"").toUpperCase()]||String(s||"Recibida");}
const CENTRO_ARCHIVOS_BUCKET="neomec-centro-comunicaciones";
const CENTRO_ARCHIVO_MAX=25*1024*1024;
const CENTRO_ARCHIVO_EXT=new Set(["pdf","doc","docx","odt","xls","xlsx","ods","ppt","pptx","txt","jpg","jpeg","png"]);
function centroExtension(nombre){const p=String(nombre||"").split(".");return p.length>1?p.pop().toLowerCase():"";}
function centroMime(nombre,tipo){if(tipo)return tipo;return ({pdf:"application/pdf",doc:"application/msword",docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",odt:"application/vnd.oasis.opendocument.text",xls:"application/vnd.ms-excel",xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",ods:"application/vnd.oasis.opendocument.spreadsheet",ppt:"application/vnd.ms-powerpoint",pptx:"application/vnd.openxmlformats-officedocument.presentationml.presentation",txt:"text/plain",jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png"})[centroExtension(nombre)]||"application/octet-stream";}
function centroNombreSeguro(nombre){let n=String(nombre||"archivo");try{n=n.normalize("NFKD").replace(/[\u0300-\u036f]/g,"");}catch(_){}return n.replace(/[^a-zA-Z0-9._-]/g,"_").slice(-110)||"archivo";}
function centroTamano(bytes){if(bytes<1024)return bytes+" B";if(bytes<1024*1024)return (bytes/1024).toFixed(0)+" KB";return (bytes/(1024*1024)).toFixed(1)+" MB";}
function centroValidarArchivos(lista){const files=Array.from(lista||[]);for(const f of files){const ext=centroExtension(f.name);if(!CENTRO_ARCHIVO_EXT.has(ext))throw new Error("El archivo «"+f.name+"» no tiene un formato permitido.");if(f.size<=0||f.size>CENTRO_ARCHIVO_MAX)throw new Error("El archivo «"+f.name+"» supera el límite de 25 MB o está vacío.");const mime=centroMime(f.name,f.type);if(mime==="application/octet-stream")throw new Error("No se pudo reconocer el formato de «"+f.name+"».");}return files;}
async function centroSubirArchivos(item,input,btn,listaArchivos){const files=centroValidarArchivos(listaArchivos||input.files);if(!files.length)return 0;const user=(await supabaseClient.auth.getUser()).data.user;if(!user)throw new Error("Tu sesión expiró. Vuelve a ingresar.");let subidos=0;for(const file of files){const idArchivo=(window.crypto&&crypto.randomUUID)?crypto.randomUUID():(Date.now().toString(36)+Math.random().toString(36).slice(2,12));const ruta=item.id+"/"+idArchivo+"_"+centroNombreSeguro(file.name);const mime=centroMime(file.name,file.type);const {error:upError}=await supabaseClient.storage.from(CENTRO_ARCHIVOS_BUCKET).upload(ruta,file,{contentType:mime,upsert:false});if(upError)throw new Error("No se pudo subir «"+file.name+"»: "+upError.message);const {error:metaError}=await supabaseClient.from("centro_comunicaciones_archivos").insert({comunicacion_id:item.id,subido_por_auth_user_id:user.id,nombre_archivo:file.name,tipo_mime:mime,tamano_bytes:file.size,ruta_storage:ruta});if(metaError)throw new Error("El archivo se subió, pero no se pudo registrar: "+metaError.message);subidos++;}input.value="";return subidos;}
async function centroDescargarArchivo(archivo,btn){if(btn)btn.disabled=true;const ventana=window.open("about:blank","_blank");try{const {data,error}=await supabaseClient.storage.from(CENTRO_ARCHIVOS_BUCKET).createSignedUrl(archivo.ruta_storage,120);if(error)throw error;if(!data||!data.signedUrl)throw new Error("No se pudo preparar el acceso al archivo.");if(ventana)ventana.location.href=data.signedUrl;else window.location.href=data.signedUrl;}catch(e){if(ventana)ventana.close();centroMensaje("No se pudo abrir el archivo. "+(e&&e.message?e.message:"Intenta nuevamente."),true);}finally{if(btn)btn.disabled=false;}}
function centroPintarArchivos(card,item,archivos){const sec=centroEl("section","centro-archivos");sec.appendChild(centroEl("h4","","Archivos de este intercambio"));if(!archivos.length)sec.appendChild(centroEl("p","centro-muted","Todavía no hay archivos adjuntos."));else{const lista=centroEl("ul","centro-archivos-lista");archivos.forEach(a=>{const li=centroEl("li","centro-archivo-fila");const info=centroEl("span","",a.nombre_archivo+" · "+centroTamano(Number(a.tamano_bytes)||0));const btn=centroEl("button","secondary-button","Abrir / descargar");btn.type="button";btn.addEventListener("click",()=>centroDescargarArchivo(a,btn));li.append(info,btn);lista.appendChild(li);});sec.appendChild(lista);}const form=centroEl("div","centro-adjuntar-form");const label=centroEl("label","","Adjuntar archivos a esta comunicación privada");const input=document.createElement("input");input.type="file";input.multiple=true;input.accept=".pdf,.doc,.docx,.odt,.xls,.xlsx,.ods,.ppt,.pptx,.txt,.jpg,.jpeg,.png";label.appendChild(input);const btn=centroEl("button","secondary-button","Adjuntar archivos");btn.type="button";btn.addEventListener("click",async()=>{try{const files=centroValidarArchivos(input.files);if(!files.length){centroMensaje("Selecciona al menos un archivo.",true);return;}btn.disabled=true;const n=await centroSubirArchivos(item,input,btn);centroMensaje(n===1?"Archivo adjuntado a la comunicación.":n+" archivos adjuntados a la comunicación.");await cargarCentroComunicaciones();}catch(e){centroMensaje("No se pudieron adjuntar los archivos. "+(e&&e.message?e.message:"Intenta nuevamente."),true);}finally{btn.disabled=false;}});form.append(label,btn);sec.appendChild(form);card.appendChild(sec);}
async function cargarCentroComunicaciones(){
    if(centroRefreshEnCurso)return;centroRefreshEnCurso=true;
    const c=NEOMEC.contextoActivo,socio=c&&c.tipo==="PERSONA",destino=document.getElementById(socio?"centroSocioLista":"centroSecretariaLista");
    if(!destino){centroRefreshEnCurso=false;return;}destino.replaceChildren(centroEl("p","archivo-documentos-vacio","Consultando comunicaciones en Supabase…"));
    try{
        let q=supabaseClient.from("centro_comunicaciones").select("id,sindicato_id,socio_persona_id,asunto,mensaje_inicial,estado,creado_en,actualizado_en,respuesta_secretaria,respuesta_en,tipo_comunicacion,requiere_seguimiento");
        if(socio){const a=(NEOMEC.afiliacionesSindicales||[]).find(x=>x&&x.sindicato_id&&String(x.estado||"").toUpperCase()==="ACTIVA");if(!NEOMEC.persona||!NEOMEC.persona.id||!a)throw new Error("No se pudo verificar tu persona y afiliación sindical activa.");q=q.eq("socio_persona_id",NEOMEC.persona.id).eq("sindicato_id",a.sindicato_id);}
        else{if(!c||c.tipo!=="SINDICATO"||!puedeAdministrarCentroSindical(c.cargo)||!c.entidadId)throw new Error("No hay un contexto de Presidencia o Secretaría autorizado.");q=q.eq("sindicato_id",c.entidadId);}
        const {data,error}=await q.order("creado_en",{ascending:false});if(error)throw error;const filas=Array.isArray(data)?data:[];centroSnapshot=JSON.stringify(filas);destino.replaceChildren();
        if(!filas.length){destino.appendChild(centroEl("p","archivo-documentos-vacio",socio?"Todavía no has enviado comunicaciones a Secretaría.":"No hay comunicaciones recibidas en esta bandeja."));return;}
        const {data:archivosData,error:archivosError}=await supabaseClient.from("centro_comunicaciones_archivos").select("id,comunicacion_id,nombre_archivo,tipo_mime,tamano_bytes,ruta_storage,creado_en,subido_por_auth_user_id").in("comunicacion_id",filas.map(x=>x.id)).order("creado_en",{ascending:true});if(archivosError)throw archivosError;const porComunicacion=new Map();(archivosData||[]).forEach(a=>{if(!porComunicacion.has(a.comunicacion_id))porComunicacion.set(a.comunicacion_id,[]);porComunicacion.get(a.comunicacion_id).push(a);});
        destino.appendChild(centroEl("p","centro-muted",(centroCategoriaActiva==="CASO_LABORAL"?"Casos laborales: ":"Comunicaciones: ")+filas.length));
        filas.forEach(item=>{const card=centroEl("article","archivo-documento-item");card.appendChild(centroEl("h3","",item.asunto||"Comunicación sin asunto"));card.appendChild(centroEl("p","","Fecha: "+centroFecha(item.creado_en)+" · Estado: "+centroEtiquetaEstado(item.estado)));card.appendChild(centroEl("p","centro-cuerpo-mensaje",item.mensaje_inicial||""));
            if(socio){card.appendChild(centroEl("h4","","Respuesta de Secretaría"));card.appendChild(centroEl("p","centro-cuerpo-mensaje",String(item.respuesta_secretaria||"").trim()||"La Secretaría todavía no ha respondido."));if(item.respuesta_en)card.appendChild(centroEl("p","centro-muted","Respondida: "+centroFecha(item.respuesta_en)));}
            else{card.appendChild(centroEl("label","centro-respuesta-label","Respuesta privada al socio"));const field=document.createElement("textarea");field.rows=3;field.maxLength=8000;field.value=item.respuesta_secretaria||"";field.placeholder="Escribe la respuesta que verá este socio";const actions=centroEl("div","centro-actions");const btn=centroEl("button","secondary-button",item.respuesta_secretaria?"Actualizar respuesta":"Enviar respuesta");btn.type="button";btn.addEventListener("click",()=>responderCentroComunicacion(item,field,btn));actions.appendChild(btn);card.append(field,actions);}
            centroPintarArchivos(card,item,porComunicacion.get(item.id)||[]);
            const borrar=centroEl("button","secondary-button centro-eliminar-compartido","Eliminar mensaje y archivos para ambos");borrar.type="button";borrar.addEventListener("click",()=>eliminarCentroComunicacion(item,borrar));card.appendChild(borrar);destino.appendChild(card);
        });
    }catch(e){destino.replaceChildren(centroEl("p","archivo-documentos-vacio","No se pudieron cargar las comunicaciones. "+(e&&e.message?e.message:"Intenta nuevamente.")));}finally{centroRefreshEnCurso=false;if(centroRefreshPendiente){centroRefreshPendiente=false;setTimeout(()=>{if(document.getElementById("centroComunicacionesCard")&&!document.getElementById("centroComunicacionesCard").classList.contains("hidden")&&!document.getElementById("centroComunicacionesContenido").classList.contains("hidden"))cargarCentroComunicaciones();},0);}}
}
async function responderCentroComunicacion(item,field,btn){const respuesta=String(field.value||"").trim();if(!respuesta){centroMensaje("Escribe una respuesta antes de enviarla.",true);field.focus();return;}btn.disabled=true;try{const user=(await supabaseClient.auth.getUser()).data.user,c=NEOMEC.contextoActivo;if(!user||!c||c.tipo!=="SINDICATO"||!puedeAdministrarCentroSindical(c.cargo)||c.entidadId!==item.sindicato_id)throw new Error("La sesión ya no corresponde a la Secretaría de este sindicato.");const now=new Date().toISOString();const {error}=await supabaseClient.from("centro_comunicaciones").update({respuesta_secretaria:respuesta,respuesta_en:now,estado:"RESPONDIDA",actualizado_en:now,respondida_por_auth_user_id:user.id}).eq("id",item.id).eq("sindicato_id",c.entidadId);if(error)throw error;centroMensaje("Respuesta guardada correctamente.");await cargarCentroComunicaciones();}catch(e){centroMensaje("No se pudo guardar la respuesta. "+(e&&e.message?e.message:"Intenta nuevamente."),true);}finally{btn.disabled=false;}}
async function enviarCentroComunicacion(event){event.preventDefault();const asunto=String(document.getElementById("centroSocioAsunto").value||"").trim(),mensaje=String(document.getElementById("centroSocioMensaje").value||"").trim(),input=document.getElementById("centroSocioArchivos"),c=NEOMEC.contextoActivo,p=NEOMEC.persona,a=(NEOMEC.afiliacionesSindicales||[]).find(x=>x&&x.sindicato_id&&String(x.estado||"").toUpperCase()==="ACTIVA"),btn=document.getElementById("centroSocioEnviar");if(!asunto||!mensaje){centroMensaje("Completa el asunto y el mensaje.",true);return;}if(!p||!p.id||!a||!c||c.tipo!=="PERSONA"){centroMensaje("No se pudo verificar tu persona y afiliación activa.",true);return;}let archivos;try{archivos=centroValidarArchivos(input.files);}catch(e){centroMensaje(e.message,true);return;}btn.disabled=true;try{const user=(await supabaseClient.auth.getUser()).data.user;if(!user)throw new Error("Tu sesión expiró. Vuelve a ingresar.");const {data,error}=await supabaseClient.from("centro_comunicaciones").insert({sindicato_id:a.sindicato_id,socio_persona_id:p.id,asunto,mensaje_inicial:mensaje,estado:"RECIBIDA",tipo_comunicacion:"DIRECTA",requiere_seguimiento:false,creado_por_auth_user_id:user.id}).select("id,sindicato_id,socio_persona_id,asunto,mensaje_inicial,estado,creado_en,tipo_comunicacion,requiere_seguimiento").single();if(error)throw error;document.getElementById("centroSocioAsunto").value="";document.getElementById("centroSocioMensaje").value="";centroMensaje("Comunicación directa enviada a Secretaría.");if(archivos.length){try{const n=await centroSubirArchivos(data,input,btn,archivos);centroMensaje("Comunicación enviada y "+n+" archivo(s) adjuntado(s).");}catch(e){centroMensaje("La comunicación se envió, pero hubo un problema con los archivos: "+(e&&e.message?e.message:"intenta adjuntarlos desde la comunicación."),true);}}else{input.value="";}await cargarCentroComunicaciones();}catch(e){centroMensaje("No se pudo enviar la comunicación. "+(e&&e.message?e.message:"Intenta nuevamente."),true);}finally{btn.disabled=false;}}
let centroAdjuntosRealtimeTimer=null;
let centroRefreshPendiente=false;
function iniciarCentroRealtime(){
    detenerCentroComunicaciones();
    const c=NEOMEC.contextoActivo;
    const socio=c&&c.tipo==="PERSONA";
    const afiliacion=socio?(NEOMEC.afiliacionesSindicales||[]).find(x=>x&&x.sindicato_id&&String(x.estado||"").toUpperCase()==="ACTIVA"):null;
    const sid=socio?(afiliacion&&afiliacion.sindicato_id):(c&&c.tipo==="SINDICATO"?c.entidadId:null);
    if(!sid||typeof supabaseClient==="undefined"||!supabaseClient)return;
    const estaVisible=()=>{
        const panel=document.getElementById("centroComunicacionesCard");
        const seccion=document.getElementById("centroComunicacionesContenido");
        return !!(panel&&!panel.classList.contains("hidden")&&seccion&&!seccion.classList.contains("hidden"));
    };
    const actualizar=()=>{
        if(!estaVisible())return;
        if(centroRefreshEnCurso){centroRefreshPendiente=true;return;}
        cargarCentroComunicaciones();
    };
    try{
        centroRealtimeChannel=supabaseClient.channel("centro-comunicaciones-"+(socio?"socio-"+(NEOMEC.persona&&NEOMEC.persona.id):"secretaria-"+sid))
            .on("postgres_changes",{event:"*",schema:"public",table:"centro_comunicaciones",filter:"sindicato_id=eq."+sid},actualizar)
            .on("postgres_changes",{event:"INSERT",schema:"public",table:"centro_comunicaciones_archivos"},async(payload)=>{
                try{const user=(await supabaseClient.auth.getUser()).data.user;if(user&&payload&&payload.new&&payload.new.subido_por_auth_user_id===user.id)return;}catch(_){}
                if(centroAdjuntosRealtimeTimer)clearTimeout(centroAdjuntosRealtimeTimer);
                centroAdjuntosRealtimeTimer=setTimeout(actualizar,350);
            }).subscribe();
    }catch(error){console.warn("NEOMEC: No se pudo iniciar Realtime de Centro de Comunicaciones; se mantiene la comprobación periódica.",error);}
    // Comprobación periódica para ambos participantes: no depende de que Realtime entregue el evento.
    // Si hay cambios mientras se carga la lista, se encola otra actualización en vez de perder el evento.
    centroRefreshTimer=setInterval(async()=>{
        if(!estaVisible()||typeof supabaseClient==="undefined"||!supabaseClient)return;
        try{
            let q=supabaseClient.from("centro_comunicaciones").select("id,sindicato_id,socio_persona_id,asunto,mensaje_inicial,estado,creado_en,actualizado_en,respuesta_secretaria,respuesta_en,tipo_comunicacion,requiere_seguimiento");
            if(socio){if(!NEOMEC.persona||!NEOMEC.persona.id||!afiliacion)return;q=q.eq("socio_persona_id",NEOMEC.persona.id).eq("sindicato_id",sid);}
            else{q=q.eq("sindicato_id",sid);}
            const {data,error}=await q.order("creado_en",{ascending:false});
            if(error)throw error;
            const nuevaFoto=JSON.stringify(Array.isArray(data)?data:[]);
            if(centroSnapshot===null){centroSnapshot=nuevaFoto;}
            else if(nuevaFoto!==centroSnapshot){actualizar();}
        }catch(error){console.warn("NEOMEC: No se pudo comprobar la actualización de Centro de Comunicaciones.",error);}
    },3000);
}

function obtenerSindicatoArchivoSindicalActivo() {
    const contexto = NEOMEC.contextoActivo;
    if (contexto && contexto.tipo === "SINDICATO" && contexto.entidadId &&
        ["PRESIDENTE","SECRETARIO","TESORERO"].includes(normalizarCargoSindical(contexto.cargo))) return contexto.entidadId;
    if (contexto && contexto.tipo === "PERSONA" && NEOMEC.verificacionAfiliacionSindical === "VERIFICADA") {
        const afiliacion = (NEOMEC.afiliacionesSindicales || []).find(function(a) {
            return a && a.sindicato_id && String(a.estado || "").toUpperCase() === "ACTIVA";
        });
        return afiliacion ? afiliacion.sindicato_id : null;
    }
    return null;
}

function abrirArchivoSindical() {
    const sindicatoId = obtenerSindicatoArchivoSindicalActivo();
    if (!sindicatoId) {
        establecerMensaje("contextMessage", "No se pudo verificar una afiliación sindical activa o el acceso de Secretaría.");
        return;
    }
    const esSocio = NEOMEC.contextoActivo && NEOMEC.contextoActivo.tipo === "PERSONA";
    document.querySelector("#archivoSindicalCard .mesa-historial-kicker").textContent = esSocio ? "NEOMEC · SOCIO SINDICAL" : "NEOMEC · SECRETARÍA SINDICAL";
    document.getElementById("archivoSindicalActasFederativasOpcion")?.classList.toggle("hidden", !sindicatoId);
    document.getElementById("archivoSindicalMenu").classList.remove("hidden");
    document.getElementById("archivoSindicalDetalle").classList.add("hidden");
    document.getElementById("archivoSindicalMessage").textContent = "";
    mostrarPantalla("archivoSindicalCard");
}

let documentosSindicalesCache = [];

function abrirSeccionArchivoSindical(clave) {
    if (clave === "actas-federativas") {
        if (!obtenerSindicatoArchivoSindicalActivo()) return;
        document.getElementById("archivoSindicalDetalleTitulo").textContent = "Actas de Federación";
        document.getElementById("archivoSindicalDetalleDescripcion").textContent = "Consultar las actas formalizadas de las federaciones a las que pertenece tu sindicato.";
        document.getElementById("archivoSindicalDetalleDescripcion").classList.remove("hidden");
        document.getElementById("archivoSindicalDocumentosCatalogo").classList.add("hidden");
        document.getElementById("archivoSindicalActasCatalogo").classList.add("hidden");
        document.getElementById("archivoSindicalActasFederativasCatalogo").classList.remove("hidden");
        document.getElementById("archivoSindicalMenu").classList.add("hidden");
        document.getElementById("archivoSindicalDetalle").classList.remove("hidden");
        cargarActasFederativas();
        return;
    }
    document.getElementById("archivoSindicalActasFederativasCatalogo").classList.add("hidden");
    if (clave === "acta-oficial") {
        document.getElementById("archivoSindicalDetalleTitulo").textContent = "Actas oficiales del sindicato";
        document.getElementById("archivoSindicalDetalleDescripcion").textContent = "Documentos originales aceptados institucionalmente por Presidencia, conservando la decisión de Asamblea.";
        document.getElementById("archivoSindicalDetalleDescripcion").classList.remove("hidden");
        document.getElementById("archivoSindicalDocumentosCatalogo").classList.add("hidden");
        document.getElementById("archivoSindicalActasCatalogo").classList.remove("hidden");
        document.getElementById("archivoSindicalMenu").classList.add("hidden");
        document.getElementById("archivoSindicalDetalle").classList.remove("hidden");
        cargarActasOficialesSindicales();
        return;
    }
    if (clave !== "documentos") return;
    document.getElementById("archivoSindicalDetalleTitulo").textContent = "Documentos sindicales";
    document.getElementById("archivoSindicalDetalleDescripcion").textContent = "";
    document.getElementById("archivoSindicalDetalleDescripcion").classList.add("hidden");
    document.getElementById("archivoSindicalActasCatalogo").classList.add("hidden");
    document.getElementById("archivoSindicalDocumentosCatalogo").classList.remove("hidden");
    document.getElementById("archivoSindicalMenu").classList.add("hidden");
    document.getElementById("archivoSindicalDetalle").classList.remove("hidden");
    documentoSindicalSeleccionadoId = null;
    document.getElementById("archivoDocumentosBuscar").value = "";
    document.getElementById("archivoDocumentosTipoFiltro").value = "";
    document.getElementById("archivoDocumentosCatalogoEstado").textContent = "Consultando documentos del sindicato activo…";
    document.getElementById("archivoDocumentosCatalogoLista").replaceChildren();
    cargarDocumentosSindicales();
}

function detenerActualizacionMisSolicitudes() {
    if (misSolicitudesRefreshTimer) {
        clearInterval(misSolicitudesRefreshTimer);
        misSolicitudesRefreshTimer = null;
    }
    if (misSolicitudesRealtimeChannel && typeof supabaseClient !== "undefined" && supabaseClient.removeChannel) {
        try { supabaseClient.removeChannel(misSolicitudesRealtimeChannel); } catch (_) {}
    }
    misSolicitudesRealtimeChannel = null;
}

function iniciarActualizacionMisSolicitudes() {
    detenerActualizacionMisSolicitudes();
    const personaId = NEOMEC.persona && NEOMEC.persona.id;
    if (!personaId || typeof supabaseClient === "undefined" || !supabaseClient) return;

    // Realtime acelera los cambios; la consulta periódica cubre desconexiones o eventos no recibidos.
    try {
        if (typeof supabaseClient.channel === "function") {
            misSolicitudesRealtimeChannel = supabaseClient
                .channel("mis-solicitudes-sindicales-" + personaId)
                .on("postgres_changes", {
                    event: "*", schema: "public", table: "solicitudes_sindicales",
                    filter: "persona_id=eq." + personaId
                }, function () {
                    const tarjetaSolicitudes=document.getElementById("misSolicitudesCard"),centroSolicitudes=document.getElementById("centroSolicitudesContenido"),centroVisible=centroSolicitudes&&!centroSolicitudes.classList.contains("hidden")&&document.getElementById("centroComunicacionesCard")&&!document.getElementById("centroComunicacionesCard").classList.contains("hidden")&&NEOMEC.contextoActivo&&NEOMEC.contextoActivo.tipo==="PERSONA";
                    if ((tarjetaSolicitudes&&!tarjetaSolicitudes.classList.contains("hidden"))||centroVisible) cargarMisSolicitudesSindicales();
                })
                .subscribe();
        }
    } catch (error) {
        console.warn("NEOMEC: Realtime de solicitudes no disponible; se mantiene la actualización periódica.");
    }

    // Respaldo silencioso: consulta cambios sin reconstruir la pantalla si nada cambió.
    // Esto cubre eventos Realtime que el navegador del socio no reciba.
    misSolicitudesRefreshTimer = setInterval(async function () {
        const card = document.getElementById("misSolicitudesCard"),centroSolicitudes=document.getElementById("centroSolicitudesContenido");
        const centroVisible=centroSolicitudes&&!centroSolicitudes.classList.contains("hidden")&&document.getElementById("centroComunicacionesCard")&&!document.getElementById("centroComunicacionesCard").classList.contains("hidden")&&NEOMEC.contextoActivo&&NEOMEC.contextoActivo.tipo==="PERSONA";
        if ((!card||card.classList.contains("hidden"))&&!centroVisible || misSolicitudesRefreshEnCurso) return;
        try {
            const { data, error } = await supabaseClient
                .from("solicitudes_sindicales")
                .select("id,sindicato_id,persona_id,herramienta,descripcion_socio,estado,respuesta_sindicato,creado_en,actualizado_en,revisado_en")
                .eq("persona_id", personaId)
                .order("creado_en", { ascending: false });
            if (error) throw error;
            const nuevaFoto = JSON.stringify(Array.isArray(data) ? data : []);
            if (misSolicitudesSnapshot !== null && nuevaFoto !== misSolicitudesSnapshot) {
                await cargarMisSolicitudesSindicales();
            } else if (misSolicitudesSnapshot === null) {
                misSolicitudesSnapshot = nuevaFoto;
            }
        } catch (error) {
            console.warn("NEOMEC: no se pudo comprobar silenciosamente el estado de las solicitudes del socio.");
        }
    }, 5000);
}

function etiquetaEstadoSolicitud(estado) {
    const etiquetas = { EN_REVISION: "En revisión", PENDIENTE: "Pendiente", SOLUCIONADO: "Solucionado", RECHAZADO: "Rechazado" };
    return etiquetas[String(estado || "").toUpperCase()] || (estado || "Sin estado registrado");
}

async function cargarMisSolicitudesSindicales() {
    if (misSolicitudesRefreshEnCurso) return;
    misSolicitudesRefreshEnCurso = true;
    try {
    const contenedor = document.getElementById("misSolicitudesLista");
    if (!contenedor) return;
    contenedor.replaceChildren();
    const contexto = NEOMEC.contextoActivo;
    const personaId = NEOMEC.persona && NEOMEC.persona.id;
    if (!contexto || contexto.tipo !== "PERSONA" || !personaId) {
        const aviso = document.createElement("p");
        aviso.className = "archivo-documentos-vacio";
        aviso.textContent = "Vuelve a ingresar y selecciona tu contexto personal para consultar las solicitudes.";
        contenedor.appendChild(aviso);
        return;
    }
    const cargando = document.createElement("p");
    cargando.className = "archivo-documentos-vacio";
    cargando.textContent = "Consultando tus solicitudes en Supabase…";
    contenedor.appendChild(cargando);
    try {
        // El filtro ayuda a limitar la consulta; la política RLS de Supabase
        // vuelve a comprobar en el servidor que la solicitud pertenece a la sesión autenticada.
        const { data, error } = await supabaseClient
            .from("solicitudes_sindicales")
            .select("id,sindicato_id,persona_id,herramienta,descripcion_socio,estado,respuesta_sindicato,creado_en,actualizado_en,revisado_en")
            .eq("persona_id", personaId)
            .order("creado_en", { ascending: false });
        if (error) throw error;
        const casos = Array.isArray(data) ? data : [];
        misSolicitudesSnapshot = JSON.stringify(casos);
        contenedor.replaceChildren();
        if (!casos.length) {
            const vacio = document.createElement("p");
            vacio.className = "archivo-documentos-vacio";
            vacio.textContent = "Todavía no tienes casos laborales enviados al sindicato.";
            contenedor.appendChild(vacio);
            return;
        }
        const nombresSindicato = new Map((NEOMEC.afiliacionesSindicales || []).map(a => [a.sindicato_id, a.sindicato_nombre || "Sindicato"]));
        const encabezado = document.createElement("p");
        encabezado.className = "archivo-documentos-vacio";
        encabezado.textContent = "Casos laborales registrados: " + casos.length;
        contenedor.appendChild(encabezado);
        casos.forEach(caso => {
            const tarjeta = document.createElement("article");
            tarjeta.className = "archivo-documento-item";
            const titulo = document.createElement("h3");
            titulo.textContent = caso.herramienta || "Consulta laboral";
            const fecha = document.createElement("p");
            fecha.textContent = "Enviada: " + (caso.creado_en ? new Date(caso.creado_en).toLocaleString("es-CL") : "Fecha no disponible") + " · Estado: " + etiquetaEstadoSolicitud(caso.estado);
            const sindicato = document.createElement("p");
            sindicato.textContent = "Sindicato: " + (nombresSindicato.get(caso.sindicato_id) || "Sindicato Falabella");
            tarjeta.append(titulo, fecha, sindicato);
            if (caso.descripcion_socio) {
                const consulta = document.createElement("p");
                consulta.textContent = "Tu consulta: " + caso.descripcion_socio;
                tarjeta.appendChild(consulta);
            }
            const respuestaTitulo = document.createElement("h4");
            respuestaTitulo.textContent = "Respuesta de Secretaría";
            const respuesta = document.createElement("p");
            respuesta.className = "archivo-documentos-vacio";
            respuesta.textContent = String(caso.respuesta_sindicato || "").trim() || "La Secretaría todavía no ha registrado una respuesta.";
            tarjeta.append(respuestaTitulo, respuesta);
            if (caso.revisado_en) {
                const revisado = document.createElement("p");
                revisado.textContent = "Última revisión: " + new Date(caso.revisado_en).toLocaleString("es-CL");
                tarjeta.appendChild(revisado);
            }
            contenedor.appendChild(tarjeta);
        });
    } catch (error) {
        contenedor.replaceChildren();
        const aviso = document.createElement("p");
        aviso.className = "archivo-documentos-vacio";
        aviso.textContent = "No se pudieron consultar tus solicitudes. " + (error && error.message ? error.message : "Comprueba tu sesión e inténtalo nuevamente.");
        contenedor.appendChild(aviso);
    }
    } finally {
        misSolicitudesRefreshEnCurso = false;
    }
}

function detenerActualizacionBandejaSolicitudes() {
    if (bandejaSolicitudesRefreshTimer) {
        clearInterval(bandejaSolicitudesRefreshTimer);
        bandejaSolicitudesRefreshTimer = null;
    }
    if (bandejaSolicitudesRealtimeChannel && typeof supabaseClient !== "undefined" && supabaseClient.removeChannel) {
        try { supabaseClient.removeChannel(bandejaSolicitudesRealtimeChannel); } catch (_) {}
    }
    bandejaSolicitudesRealtimeChannel = null;
}

function iniciarActualizacionBandejaSolicitudes(contenedor) {
    detenerActualizacionBandejaSolicitudes();
    const contexto = NEOMEC.contextoActivo;
    const sindicatoId = contexto && contexto.tipo === "SINDICATO" ? contexto.entidadId : null;
    if (!sindicatoId || typeof supabaseClient === "undefined" || !supabaseClient) return;

    // El alta de una solicitud del socio también debe refrescar la bandeja de Secretaría.
    try {
        if (typeof supabaseClient.channel === "function") {
            bandejaSolicitudesRealtimeChannel = supabaseClient
                .channel("bandeja-solicitudes-sindicales-" + sindicatoId)
                .on("postgres_changes", {
                    event: "*", schema: "public", table: "solicitudes_sindicales",
                    filter: "sindicato_id=eq." + sindicatoId
                }, function () {
                    if (document.getElementById("bandejaSolicitudesSocios") === contenedor &&
                        !contenedor.classList.contains("hidden") && !contenedor.closest(".hidden") && !bandejaSolicitudesRefreshEnCurso &&
                        !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement && document.activeElement.tagName)) {
                        bandejaSolicitudesRefreshEnCurso = true;
                        cargarBandejaSolicitudesSocios(contenedor).finally(function () {
                            bandejaSolicitudesRefreshEnCurso = false;
                        });
                    }
                })
                .subscribe();
        }
    } catch (error) {
        console.warn("NEOMEC: Realtime de la bandeja no disponible; se mantiene la actualización periódica.");
    }

    // Sin polling visual cada cinco segundos: la bandeja se actualiza al recibir eventos Realtime.
}

async function cargarBandejaSolicitudesSocios(contenedor) {
    contenedor.replaceChildren();
    const contexto = NEOMEC.contextoActivo;
    if (!contexto || contexto.tipo !== "SINDICATO" || normalizarCargoSindical(contexto.cargo) !== "SECRETARIO" || !contexto.entidadId) {
        const aviso = document.createElement("p");
        aviso.className = "archivo-documentos-vacio";
        aviso.textContent = "La bandeja de casos está disponible para la Secretaría del sindicato activo.";
        contenedor.appendChild(aviso);
        return;
    }
    const estadoCarga = document.createElement("p");
    estadoCarga.className = "archivo-documentos-vacio";
    estadoCarga.textContent = "Cargando casos desde Supabase…";
    contenedor.appendChild(estadoCarga);
    const actualizar = document.createElement("button");
    actualizar.type = "button";
    actualizar.className = "secondary-button";
    actualizar.textContent = "Actualizar bandeja";
    actualizar.addEventListener("click", () => cargarBandejaSolicitudesSocios(contenedor));
    try {
        const { data, error } = await supabaseClient.rpc("neomec_listar_solicitudes_sindicales", { p_sindicato_id: contexto.entidadId });
        if (error) throw error;
        contenedor.replaceChildren(actualizar);
        const casos = (Array.isArray(data) ? data : []).slice().sort((a, b) => new Date(b.creado_en || 0) - new Date(a.creado_en || 0));
        const archivosPorSolicitud = new Map();
        if (casos.length) {
            const { data: adjuntos, error: errorAdjuntos } = await supabaseClient.from("solicitudes_sindicales_archivos")
                .select("solicitud_id,nombre_original,ruta_storage,mime_type,bytes,creado_en")
                .in("solicitud_id", casos.map(c => c.id));
            if (errorAdjuntos) throw errorAdjuntos;
            (Array.isArray(adjuntos) ? adjuntos : []).forEach(a => {
                if (!archivosPorSolicitud.has(a.solicitud_id)) archivosPorSolicitud.set(a.solicitud_id, []);
                archivosPorSolicitud.get(a.solicitud_id).push(a);
            });
        }
        const filtros = contenedor._solicitudesFiltros || (contenedor._solicitudesFiltros = { buscar: "", tipo: "", estado: "", desde: "", hasta: "", pagina: 1 });
        const encabezado = document.createElement("h3"); encabezado.textContent = "Casos laborales · " + casos.length + " recibidos";
        const panelFiltros = document.createElement("div"); panelFiltros.className = "archivo-documentos-filtros solicitudes-socios-filtros";
        const crearControl = (texto, tipoControl, valor, opciones) => {
            const grupo=document.createElement("div"); grupo.className="form-group"; const label=document.createElement("label"); label.textContent=texto; grupo.appendChild(label);
            let control;
            if(tipoControl==="select") { control=document.createElement("select"); const todos=document.createElement("option");todos.value="";todos.textContent="Todos";control.appendChild(todos);(opciones||[]).forEach(op=>{const o=document.createElement("option");o.value=op.value;o.textContent=op.label;control.appendChild(o);}); }
            else {control=document.createElement("input");control.type=tipoControl;if(tipoControl==="search")control.placeholder="Nombre, RUT o contenido…";}
            control.value=valor||"";grupo.appendChild(control);panelFiltros.appendChild(grupo);return control;
        };
        const nombresTipo={ANALISIS_LIQUIDACION:"Análisis de liquidación",CALCULO_VACACIONES:"Cálculo de vacaciones"};
        const nombresEstado={RECIBIDO:"Recibido",EN_REVISION:"En revisión",PENDIENTE:"Pendiente",SOLUCIONADO:"Solucionado",RECHAZADO:"Rechazado"};
        const tipos=[...new Set(casos.map(c=>String(c.herramienta||"CONSULTA").trim()))].sort();
        const estados=[...new Set(casos.map(c=>String(c.estado||"RECIBIDO").trim()))].sort();
        const buscar=crearControl("Buscar solicitud","search",filtros.buscar);
        const tipo=crearControl("Tipo de solicitud","select",filtros.tipo,tipos.map(v=>({value:v,label:nombresTipo[v]||v.replace(/_/g," ")})));
        const estado=crearControl("Estado","select",filtros.estado,estados.map(v=>({value:v,label:nombresEstado[v]||v.replace(/_/g," ")})));
        const desde=crearControl("Desde","date",filtros.desde); const hasta=crearControl("Hasta","date",filtros.hasta);
        const panelResultados=document.createElement("section");panelResultados.className="solicitudes-socios-panel-resultados";
        const resultados=document.createElement("div");resultados.className="solicitudes-socios-resultados";
        panelResultados.append(encabezado,resultados);
        const limpiar=document.createElement("button");limpiar.type="button";limpiar.className="secondary-button";limpiar.textContent="Limpiar filtros";panelFiltros.appendChild(limpiar);
        contenedor.append(panelFiltros,panelResultados);
        function renderizarResultados(){
            filtros.buscar=buscar.value.trim();filtros.tipo=tipo.value;filtros.estado=estado.value;filtros.desde=desde.value;filtros.hasta=hasta.value;
            const termino=filtros.buscar.toLocaleLowerCase("es-CL");
            const filtrados=casos.filter(c=>{const texto=[c.herramienta,c.socio_nombre,c.socio_rut,c.descripcion_socio,c.respuesta_sindicato].filter(Boolean).join(" ").toLocaleLowerCase("es-CL");const d=c.creado_en?new Date(c.creado_en):null;const dia=d&&!Number.isNaN(d.getTime())?`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`:"";return(!termino||texto.includes(termino))&&(!filtros.tipo||String(c.herramienta||"CONSULTA")===filtros.tipo)&&(!filtros.estado||String(c.estado||"RECIBIDO")===filtros.estado)&&(!filtros.desde||(dia&&dia>=filtros.desde))&&(!filtros.hasta||(dia&&dia<=filtros.hasta));});
            const porPagina=3;const totalPaginas=Math.max(1,Math.ceil(filtrados.length/porPagina));filtros.pagina=Math.min(Math.max(1,filtros.pagina||1),totalPaginas);
            resultados.replaceChildren();const resumen=document.createElement("p");resumen.className="solicitudes-socios-resumen";resumen.textContent=filtrados.length?`Mostrando ${(filtros.pagina-1)*porPagina+1}–${Math.min(filtros.pagina*porPagina,filtrados.length)} de ${filtrados.length} resultados · ${casos.length} en total`:`No hay solicitudes que coincidan con los filtros · ${casos.length} en total`;resultados.appendChild(resumen);
            if(!filtrados.length){const vacio=document.createElement("p");vacio.className="archivo-documentos-vacio";vacio.textContent=casos.length?"Prueba cambiar los filtros o el texto de búsqueda.":"Todavía no hay casos laborales.";resultados.appendChild(vacio);return;}
            const lista=document.createElement("div");lista.className="archivo-documentos-lista";resultados.appendChild(lista);
            filtrados.slice((filtros.pagina-1)*porPagina,filtros.pagina*porPagina).forEach(caso=>{
            const tarjeta = document.createElement("article");
            tarjeta.className = "archivo-documento-item";
            const titulo = document.createElement("h4");
            titulo.textContent = (caso.herramienta || "Consulta laboral") + " · " + (caso.socio_nombre || "Socio");
            const meta = document.createElement("p");
            meta.textContent = "RUT: " + (caso.socio_rut || "No disponible") + " · Recibido: " + new Date(caso.creado_en).toLocaleString("es-CL") + " · Estado: " + caso.estado;
            const detalle = document.createElement("p");
            detalle.textContent = caso.descripcion_socio || "Sin observaciones adicionales.";
            tarjeta.append(titulo, meta, detalle);
            const acciones = document.createElement("div");
            acciones.className = "archivo-documento-acciones";
            const archivosCaso = archivosPorSolicitud.get(caso.id) || (caso.archivo_ruta ? [{
                solicitud_id: caso.id, nombre_original: caso.archivo_nombre || "caso-socio.pdf",
                ruta_storage: caso.archivo_ruta, mime_type: "application/pdf", bytes: 0
            }] : []);
            if (!archivosCaso.length) {
                const sinAdjuntos = document.createElement("p"); sinAdjuntos.className = "archivo-documentos-vacio";
                sinAdjuntos.textContent = "No se encontraron archivos adjuntos registrados para este caso."; tarjeta.appendChild(sinAdjuntos);
            } else {
                const resumenAdjuntos = document.createElement("p");
                resumenAdjuntos.textContent = "PDF adjuntos (" + archivosCaso.length + "): " + archivosCaso.map(a => a.nombre_original || "documento.pdf").join(" · ");
                tarjeta.appendChild(resumenAdjuntos);
            }
            archivosCaso.forEach((archivoCaso, indiceArchivo) => {
                const descargar = document.createElement("button");
                descargar.type = "button";
                descargar.className = "secondary-button solicitud-accion-compacta";
                descargar.textContent = archivosCaso.length === 1 ? "Descargar PDF" : "Descargar PDF " + (indiceArchivo + 1);
                descargar.title = archivoCaso.nombre_original || "PDF adjunto";
                descargar.addEventListener("click", async () => {
                    descargar.disabled = true;
                    try {
                        const { data: blob, error: errorDescarga } = await supabaseClient.storage.from("neomec-solicitudes-socios").download(archivoCaso.ruta_storage);
                        if (errorDescarga) throw errorDescarga;
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement("a");
                        a.href = url;
                        a.download = archivoCaso.nombre_original || "caso-socio.pdf";
                        document.body.appendChild(a); a.click(); a.remove();
                        setTimeout(() => URL.revokeObjectURL(url), 60000);
                    } catch (e) { alert("No se pudo descargar el PDF: " + (e.message || e)); }
                    finally { descargar.disabled = false; }
                });
                acciones.appendChild(descargar);
            });
            const abrirHerramienta = document.createElement("button");
            abrirHerramienta.type = "button";
            abrirHerramienta.className = "secondary-button solicitud-accion-compacta";
            abrirHerramienta.textContent = "Herramienta\nlaboral";
            abrirHerramienta.addEventListener("click", () => {
                const frame = document.getElementById("mecFrame");
                NEOMEC.pantallaAnteriorMEC = "centroComunicacionesCard";
                if (frame) {
                    frame.contentWindow.postMessage({ type: "neomec:context-selected", context: {
                        tipo: "SINDICATO", modoOperacion: "REVISION_SOLICITUD_SINDICAL", solicitudSindicalId: caso.id,
                        sindicatoSolicitudId: caso.sindicato_id, entidadId: contexto.entidadId, nombreEntidad: contexto.nombreEntidad,
                        cargo: contexto.cargo, personaId: NEOMEC.persona && NEOMEC.persona.id,
                        personaNombre: NEOMEC.persona && NEOMEC.persona.nombre,
                        afiliacionesSindicales: NEOMEC.afiliacionesSindicales,
                        verificacionAfiliacionSindical: NEOMEC.verificacionAfiliacionSindical
                    } }, window.location.origin);
                }
                mostrarPantalla("mecCard");
            });
            const eliminar = document.createElement("button");
            eliminar.type = "button";
            eliminar.className = "secondary-button eliminar-solicitud-button solicitud-accion-compacta";
            eliminar.textContent = "Eliminar\nsolicitud";
            eliminar.setAttribute("aria-label", "Eliminar solicitud de " + (caso.socio_nombre || "socio"));
            eliminar.addEventListener("click", async () => {
                const contextoActual = NEOMEC.contextoActivo;
                if (!contextoActual || normalizarCargoSindical(contextoActual.cargo) !== "SECRETARIO" || contextoActual.tipo !== "SINDICATO" || contextoActual.entidadId !== contexto.entidadId) {
                    alert("Solo la Secretaría del sindicato correspondiente puede eliminar esta solicitud.");
                    return;
                }
                const confirmado = window.confirm("¿Eliminar definitivamente esta solicitud completa? Se borrarán el caso, su respuesta, seguimiento y archivos asociados. Desaparecerá para el socio y para Secretaría. Esta acción no se puede deshacer.");
                if (!confirmado) return;
                eliminar.disabled = true;
                const textoOriginal = eliminar.textContent;
                eliminar.textContent = "Eliminando…";
                try {
                    const { data: archivos, error: errorArchivos } = await supabaseClient.rpc("neomec_listar_archivos_eliminar_solicitud_sindical", { p_solicitud_id: caso.id });
                    if (errorArchivos) throw errorArchivos;
                    const rutas = [...new Set([
                        ...(Array.isArray(archivos) ? archivos.map(x => x && x.ruta_storage) : []),
                        caso.archivo_ruta
                    ].filter(x => typeof x === "string" && x.trim()))];
                    if (rutas.length) {
                        const { error: errorStorage } = await supabaseClient.storage.from("neomec-solicitudes-socios").remove(rutas);
                        if (errorStorage) throw new Error("No se pudieron eliminar todos los archivos asociados; el caso se conserva. " + (errorStorage.message || errorStorage));
                    }
                    const { error: errorEliminar } = await supabaseClient.rpc("neomec_eliminar_solicitud_sindical", { p_solicitud_id: caso.id });
                    if (errorEliminar) throw errorEliminar;
                    await cargarBandejaSolicitudesSocios(contenedor);
                } catch (e) {
                    alert("No se pudo eliminar la solicitud completa. El caso puede seguir visible; revisa los archivos asociados y los permisos de Secretaría. Detalle: " + (e.message || e));
                    eliminar.disabled = false;
                    eliminar.textContent = textoOriginal;
                }
            });
            acciones.append(abrirHerramienta, eliminar);
            tarjeta.appendChild(acciones);
            const revision = document.createElement("div");
            revision.className = "form-group";
            const etiqueta = document.createElement("label"); etiqueta.textContent = "Estado del caso";
            const select = document.createElement("select");
            [["EN_REVISION", "En revisión"], ["PENDIENTE", "Pendiente"], ["SOLUCIONADO", "Solucionado"], ["RECHAZADO", "Rechazado"]].forEach(([v, t]) => {
                const o = document.createElement("option"); o.value = v; o.textContent = t; if (v === caso.estado) o.selected = true; select.appendChild(o);
            });
            const respLabel = document.createElement("label"); respLabel.textContent = "Respuesta o conclusión para el socio";
            const respuesta = document.createElement("textarea"); respuesta.rows = 3; respuesta.maxLength = 8000;
            respuesta.value = caso.respuesta_sindicato || ""; respuesta.placeholder = "Explica la revisión, conclusión o próximo paso…";
            const guardar = document.createElement("button"); guardar.type = "button"; guardar.className = "access-button"; guardar.textContent = "Guardar revisión";
            guardar.addEventListener("click", async () => {
                guardar.disabled = true;
                try {
                    const { error } = await supabaseClient.rpc("neomec_actualizar_solicitud_sindical", { p_solicitud_id: caso.id, p_estado: select.value, p_respuesta: respuesta.value.trim() });
                    if (error) throw error;
                    meta.textContent = "RUT: " + (caso.socio_rut || "No disponible") + " · Estado actualizado: " + select.value;
                    guardar.textContent = "Guardado";
                } catch (e) { alert("No se pudo guardar la revisión: " + (e.message || e)); guardar.disabled = false; }
            });
            revision.append(etiqueta, select, respLabel, respuesta, guardar);
            tarjeta.appendChild(revision);
            lista.appendChild(tarjeta);
            });
            if(totalPaginas>1){const nav=document.createElement("div");nav.className="solicitudes-socios-paginacion";const prev=document.createElement("button");prev.type="button";prev.className="secondary-button";prev.textContent="← Anterior";prev.disabled=filtros.pagina===1;const label=document.createElement("span");label.textContent=`Página ${filtros.pagina} de ${totalPaginas}`;const next=document.createElement("button");next.type="button";next.className="secondary-button";next.textContent="Siguiente →";next.disabled=filtros.pagina===totalPaginas;prev.addEventListener("click",()=>{filtros.pagina--;renderizarResultados();});next.addEventListener("click",()=>{filtros.pagina++;renderizarResultados();});nav.append(prev,label,next);resultados.appendChild(nav);}
        }
        [buscar,tipo,estado,desde,hasta].forEach(c=>c.addEventListener("input",()=>{filtros.pagina=1;renderizarResultados();}));
        limpiar.addEventListener("click",()=>{buscar.value="";tipo.value="";estado.value="";desde.value="";hasta.value="";filtros.pagina=1;renderizarResultados();});
        renderizarResultados();
    } catch (error) {
        contenedor.replaceChildren(actualizar);
        const aviso = document.createElement("p"); aviso.className = "archivo-documentos-vacio";
        aviso.textContent = "No se pudo cargar la bandeja. " + (error.message || "Comprueba el acceso de Secretaría y la conexión con Supabase.");
        contenedor.appendChild(aviso);
    }
}

async function cargarActasOficialesSindicales() {
    const estado = document.getElementById("archivoSindicalActasEstado");
    const lista = document.getElementById("archivoSindicalActasLista");
    const contexto = NEOMEC.contextoActivo;
    const sindicatoId = obtenerSindicatoArchivoSindicalActivo();
    lista.replaceChildren();
    if (!sindicatoId) {
        estado.textContent = "No se ha podido verificar el sindicato activo.";
        return;
    }
    estado.textContent = "Consultando actas oficiales…";
    try {
        const esSocio = contexto && contexto.tipo === "PERSONA";
        const { data, error } = esSocio
            ? await supabaseClient.rpc("neomec_acta_listar_archivo_sindical_mi_sindicato", { p_sindicato_id: sindicatoId })
            : await supabaseClient.rpc("neomec_acta_listar_archivo_institucional", { p_tipo: "SINDICATO", p_organizacion_id: sindicatoId });
        if (error) throw error;
        const filas = Array.isArray(data) ? data : [];
        estado.textContent = filas.length ? filas.length + (filas.length === 1 ? " acta oficial" : " actas oficiales") : "Todavía no hay actas incorporadas al Archivo Oficial.";
        filas.forEach(function(fila) {
            const tarjeta = document.createElement("article");
            tarjeta.className = "archivo-documento-item";
            const titulo = document.createElement("h4");
            titulo.textContent = fila.titulo || "Acta sindical";
            const meta = document.createElement("p");
            meta.textContent = (fila.tipo_reunion || "Reunión") + " · " + (fila.fecha_documento ? new Date(fila.fecha_documento + "T12:00:00").toLocaleDateString("es-CL") : "Fecha no informada");
            const resultado = document.createElement("p");
            resultado.textContent = "Asamblea: " + (fila.decision_asamblea === "RECHAZADA_DEFINITIVA" ? "Rechazada definitivamente" : "Aprobada") + " · Archivo: " + (fila.categoria === "RECHAZADAS" ? "Actas rechazadas" : "Actas aceptadas");
            const aceptacion = document.createElement("p");
            aceptacion.textContent = "Aceptación institucional: " + (fila.aceptado_por_cargo || "Presidencia") + " · " + (fila.aceptado_en ? new Date(fila.aceptado_en).toLocaleString("es-CL") : "Fecha no informada");
            const acciones = document.createElement("div");
            acciones.className = "archivo-documento-acciones archivo-acta-acciones";
            [["VER PDF OFICIAL", false], ["DESCARGAR PDF", true]].forEach(function([etiqueta, descargar]) {
                const boton = document.createElement("button");
                boton.type = "button";
                boton.className = descargar ? "primary-button" : "secondary-button";
                boton.textContent = etiqueta;
                boton.addEventListener("click", async function() {
                    const ventana = descargar ? null : window.open("about:blank", "_blank");
                    if (!descargar && !ventana) { estado.textContent = "El navegador bloqueó la ventana emergente."; return; }
                    boton.disabled = true;
                    try {
                        if (!fila.bucket_id || !fila.documento_pdf_path) throw new Error("El acta no tiene un PDF original registrado.");
                        const { data: urlData, error: urlError } = await supabaseClient.storage.from(fila.bucket_id).createSignedUrl(fila.documento_pdf_path, 300, { download: descargar });
                        if (urlError || !urlData?.signedUrl) throw urlError || new Error("No se pudo abrir el PDF original.");
                        if (descargar) {
                            const enlace = document.createElement("a");
                            enlace.href = urlData.signedUrl;
                            enlace.download = (fila.titulo || "Acta sindical") + ".pdf";
                            document.body.appendChild(enlace); enlace.click(); enlace.remove();
                        } else {
                            ventana.location.href = urlData.signedUrl;
                        }
                    } catch (error) {
                        if (ventana && !ventana.closed) ventana.close();
                        estado.textContent = "No se pudo acceder al PDF oficial. " + (error.message || "Verifica los permisos.");
                    } finally { boton.disabled = false; }
                });
                acciones.appendChild(boton);
            });
            tarjeta.append(titulo, meta, resultado, aceptacion, acciones);
            lista.appendChild(tarjeta);
        });
    } catch (error) {
        console.error("NEOMEC · Archivo Oficial sindical", error);
        estado.textContent = "No se pudo consultar el Archivo Oficial. " + (error.message || "Verifica los permisos del sindicato.");
    }
}

async function cargarActasFederativas() {
    const estado = document.getElementById("archivoSindicalActasFederativasEstado");
    const lista = document.getElementById("archivoSindicalActasFederativasLista");
    lista.replaceChildren();
    if (!obtenerSindicatoArchivoSindicalActivo()) {
        estado.textContent = "No se pudo verificar el sindicato activo para consultar las actas federativas.";
        return;
    }
    estado.textContent = "Consultando las actas formalizadas de las federaciones a las que pertenece tu sindicato…";
    try {
        const esSocio = NEOMEC.contextoActivo && NEOMEC.contextoActivo.tipo === "PERSONA";
        const rpcActasFederativas = esSocio
            ? "neomec_acta_listar_archivo_federativo_socio"
            : "neomec_acta_listar_archivo_federativo_mis_sindicatos";
        const { data, error } = await supabaseClient.rpc(rpcActasFederativas);
        if (error) throw error;
        const filas = Array.isArray(data) ? data : [];
        estado.textContent = filas.length
            ? filas.length + (filas.length === 1 ? " acta federativa formalizada" : " actas federativas formalizadas")
            : "Todavía no hay actas formalizadas disponibles de las federaciones a las que pertenece tu sindicato.";
        filas.forEach(function(fila) {
            const tarjeta = document.createElement("article");
            tarjeta.className = "archivo-documento-item";
            const titulo = document.createElement("h4");
            titulo.textContent = fila.titulo || "Acta de Federación";
            const meta = document.createElement("p");
            meta.textContent = (fila.federacion_nombre || "Federación") + " · " + (fila.tipo_reunion || "Reunión federativa") + " · " + (fila.fecha_documento ? new Date(fila.fecha_documento + "T12:00:00").toLocaleDateString("es-CL") : "Fecha no informada");
            const resultado = document.createElement("p");
            resultado.textContent = "Asamblea: " + (fila.decision_asamblea === "RECHAZADA_DEFINITIVA" ? "Rechazada definitivamente" : "Aprobada") + " · Archivo: " + (fila.categoria === "RECHAZADAS" ? "Actas rechazadas" : "Actas aceptadas");
            const aceptacion = document.createElement("p");
            aceptacion.textContent = "Aceptación institucional: " + (fila.aceptado_por_cargo || "Presidencia") + " · " + (fila.aceptado_en ? new Date(fila.aceptado_en).toLocaleString("es-CL") : "Fecha no informada");
            const acciones = document.createElement("div");
            acciones.className = "archivo-documento-acciones archivo-acta-acciones";
            [["VER PDF OFICIAL", false], ["DESCARGAR PDF", true]].forEach(function([etiqueta, descargar]) {
                const boton = document.createElement("button");
                boton.type = "button";
                boton.className = descargar ? "primary-button" : "secondary-button";
                boton.textContent = etiqueta;
                boton.addEventListener("click", async function() {
                    const ventana = descargar ? null : window.open("about:blank", "_blank");
                    if (!descargar && !ventana) { estado.textContent = "El navegador bloqueó la ventana emergente."; return; }
                    boton.disabled = true;
                    try {
                        if (!fila.bucket_id || !fila.documento_pdf_path) throw new Error("El acta no tiene un PDF definitivo registrado.");
                        const { data: urlData, error: urlError } = await supabaseClient.storage.from(fila.bucket_id).createSignedUrl(fila.documento_pdf_path, 300, { download: descargar });
                        if (urlError || !urlData?.signedUrl) throw urlError || new Error("No se pudo abrir el PDF oficial.");
                        if (descargar) {
                            const enlace = document.createElement("a");
                            enlace.href = urlData.signedUrl;
                            enlace.download = (fila.titulo || "Acta de Federación") + ".pdf";
                            document.body.appendChild(enlace); enlace.click(); enlace.remove();
                        } else ventana.location.href = urlData.signedUrl;
                    } catch (error) {
                        if (ventana && !ventana.closed) ventana.close();
                        estado.textContent = "No se pudo acceder al PDF oficial. " + (error.message || "Verifica los permisos.");
                    } finally { boton.disabled = false; }
                });
                acciones.appendChild(boton);
            });
            tarjeta.append(titulo, meta, resultado, aceptacion, acciones);
            lista.appendChild(tarjeta);
        });
    } catch (error) {
        console.error("NEOMEC · Archivo Sindical: actas federativas", error);
        estado.textContent = "No se pudieron consultar las actas formalizadas de Federación. " + (error.message || "Verifica la sesión y los permisos.");
    }
}

async function cargarDocumentosSindicales() {
    const estado = document.getElementById("archivoDocumentosCatalogoEstado");
    const lista = document.getElementById("archivoDocumentosCatalogoLista");
    const sindicatoId = obtenerSindicatoArchivoSindicalActivo();
    if (!sindicatoId) {
        documentosSindicalesCache = [];
        estado.textContent = "No se ha podido verificar el sindicato activo.";
        lista.replaceChildren();
        return;
    }
    estado.textContent = "Consultando documentos del sindicato activo…";
    try {
        const { data, error } = await supabaseClient.from("documentos_sindicales")
            .select("id,sindicato_id,nombre,tipo,fecha_documento,vigencia_desde,vigencia_hasta,observaciones,archivo_nombre,archivo_ruta,archivo_bytes,creado_en")
            .eq("sindicato_id", sindicatoId)
            .order("fecha_documento", { ascending: false });
        if (error) throw error;
        documentosSindicalesCache = Array.isArray(data) ? data : [];
        renderizarCatalogoDocumentosSindicales();
    } catch (error) {
        console.error("NEOMEC - No se pudo consultar el catálogo documental:", error);
        documentosSindicalesCache = [];
        lista.replaceChildren();
        estado.textContent = "No se pudo consultar el catálogo. " + (error.message || "Verifica la sesión y los permisos del sindicato.");
    }
}

let documentoSindicalSeleccionadoId = null;

function normalizarTipoDocumentoSindical(valor) {
    return String(valor || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("es-CL");
}

function obtenerDocumentosFiltradosSindicales() {
    const texto = document.getElementById("archivoDocumentosBuscar").value.trim().toLocaleLowerCase("es-CL");
    const tipo = normalizarTipoDocumentoSindical(document.getElementById("archivoDocumentosTipoFiltro").value);
    return documentosSindicalesCache.filter(function (doc) {
        // Se compara la clasificación almacenada en Supabase con el valor seleccionado,
        // tolerando diferencias de mayúsculas, espacios o acentos.
        const coincideTipo = !tipo || normalizarTipoDocumentoSindical(doc.tipo) === tipo;
        const conjunto = [doc.nombre, doc.observaciones, doc.archivo_nombre].join(" ").toLocaleLowerCase("es-CL");
        return coincideTipo && (!texto || conjunto.includes(texto));
    });
}

function renderizarCatalogoDocumentosSindicales() {
    const estado = document.getElementById("archivoDocumentosCatalogoEstado");
    const lista = document.getElementById("archivoDocumentosCatalogoLista");
    const sugerencias = document.getElementById("archivoDocumentosSugerencias");
    const busqueda = document.getElementById("archivoDocumentosBuscar");
    const filtroTipo = document.getElementById("archivoDocumentosTipoFiltro");
    const documentos = obtenerDocumentosFiltradosSindicales();
    sugerencias.replaceChildren();
    lista.replaceChildren();

    if (!documentosSindicalesCache.length) {
        sugerencias.classList.add("hidden");
        busqueda.setAttribute("aria-expanded", "false");
        estado.textContent = "Todavía no hay documentos guardados para este sindicato.";
        return;
    }

    // Al filtrar por tipo, mostrar todos los resultados directamente en el catálogo,
    // en vez de esconderlos en una lista desplegable de sugerencias.
    if (filtroTipo.value) {
        sugerencias.classList.add("hidden");
        busqueda.setAttribute("aria-expanded", "false");
        if (!documentos.length) {
            estado.textContent = "No hay documentos guardados con el tipo y la búsqueda seleccionados.";
            return;
        }
        estado.textContent = documentos.length + (documentos.length === 1 ? " documento encontrado" : " documentos encontrados");
        documentos.forEach(function (doc) {
            const tarjeta = document.createElement("article");
            tarjeta.className = "archivo-documento-item";
            const titulo = document.createElement("h4");
            titulo.textContent = doc.nombre;
            const detalle = document.createElement("p");
            detalle.textContent = doc.tipo + " · Fecha: " + doc.fecha_documento;
            const archivo = document.createElement("p");
            archivo.textContent = doc.archivo_nombre + " · " + (doc.archivo_bytes / (1024 * 1024)).toFixed(2) + " MB";
            tarjeta.append(titulo, detalle, archivo);
            if (doc.observaciones) {
                const observaciones = document.createElement("p");
                observaciones.textContent = doc.observaciones;
                tarjeta.appendChild(observaciones);
            }
            const abrir = document.createElement("button");
            abrir.type = "button";
            abrir.className = "secondary-button";
            abrir.textContent = "Abrir documento";
            abrir.addEventListener("click", function () { abrirDocumentoSindical(doc, abrir); });
            const descargar = document.createElement("button");
            descargar.type = "button";
            descargar.className = "secondary-button";
            descargar.textContent = "Descargar";
            descargar.addEventListener("click", function () { descargarDocumentoSindical(doc, descargar); });
            const acciones = document.createElement("div");
            acciones.className = "archivo-documento-acciones";
            acciones.append(abrir, descargar);
            tarjeta.appendChild(acciones);
            lista.appendChild(tarjeta);
        });
        return;
    }

    if (!documentoSindicalSeleccionadoId && documentos.length && (busqueda.value.trim() || document.activeElement === busqueda)) {
        documentos.forEach(function (doc) {
            const opcion = document.createElement("button");
            opcion.type = "button";
            opcion.className = "archivo-documento-sugerencia";
            opcion.setAttribute("role", "option");
            const nombre = document.createElement("strong");
            nombre.textContent = doc.nombre;
            const resumen = document.createElement("span");
            resumen.textContent = doc.tipo + (doc.observaciones ? " · " + doc.observaciones : "");
            opcion.append(nombre, resumen);
            opcion.addEventListener("click", function () {
                documentoSindicalSeleccionadoId = doc.id;
                busqueda.value = doc.nombre;
                sugerencias.classList.add("hidden");
                busqueda.setAttribute("aria-expanded", "false");
                renderizarCatalogoDocumentosSindicales();
            });
            sugerencias.appendChild(opcion);
        });
        sugerencias.classList.toggle("hidden", !sugerencias.childElementCount);
        busqueda.setAttribute("aria-expanded", sugerencias.childElementCount ? "true" : "false");
    } else {
        sugerencias.classList.add("hidden");
        busqueda.setAttribute("aria-expanded", "false");
    }

    const doc = documentosSindicalesCache.find(function (item) { return item.id === documentoSindicalSeleccionadoId; });
    if (!doc) {
        estado.textContent = documentos.length ? "Escribe para buscar y selecciona un documento de la lista." : "No hay documentos que coincidan con la búsqueda y el tipo seleccionados.";
        return;
    }
    estado.textContent = "Documento seleccionado";
    const tarjeta = document.createElement("article");
    tarjeta.className = "archivo-documento-item";
    const titulo = document.createElement("h4");
    titulo.textContent = doc.nombre;
    const detalle = document.createElement("p");
    detalle.textContent = doc.tipo + " · Fecha: " + doc.fecha_documento;
    const archivo = document.createElement("p");
    archivo.textContent = doc.archivo_nombre + " · " + (doc.archivo_bytes / (1024 * 1024)).toFixed(2) + " MB";
    tarjeta.append(titulo, detalle, archivo);
    if (doc.observaciones) {
        const observaciones = document.createElement("p");
        observaciones.textContent = doc.observaciones;
        tarjeta.appendChild(observaciones);
    }
    const abrir = document.createElement("button");
    abrir.type = "button";
    abrir.className = "secondary-button";
    abrir.textContent = "Abrir documento";
    abrir.addEventListener("click", function () { abrirDocumentoSindical(doc, abrir); });
    const descargar = document.createElement("button");
    descargar.type = "button";
    descargar.className = "secondary-button";
    descargar.textContent = "Descargar";
    descargar.addEventListener("click", function () { descargarDocumentoSindical(doc, descargar); });
    const acciones = document.createElement("div");
    acciones.className = "archivo-documento-acciones";
    acciones.append(abrir, descargar);
    tarjeta.appendChild(acciones);
    lista.appendChild(tarjeta);
}

async function abrirDocumentoSindical(doc, boton) {
    const ventana = window.open("about:blank", "_blank");
    if (ventana) { ventana.document.title = "Abriendo documento…"; ventana.document.body.textContent = "Cargando documento privado…"; }
    const textoOriginal = boton.textContent;
    boton.disabled = true;
    boton.textContent = "Abriendo…";
    try {
        const { data, error } = await supabaseClient.storage.from("neomec-documentos-sindicales").download(doc.archivo_ruta);
        if (error) throw error;
        const url = URL.createObjectURL(data);
        if (ventana) ventana.location.href = url;
        else {
            const enlace = document.createElement("a"); enlace.href = url; enlace.target = "_blank"; enlace.rel = "noopener"; enlace.click();
        }
        setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
    } catch (error) {
        if (ventana) ventana.close();
        console.error("NEOMEC - No se pudo abrir el documento sindical:", error);
        document.getElementById("archivoDocumentosCatalogoEstado").textContent = "No se pudo abrir el documento. " + (error.message || "Comprueba los permisos y vuelve a intentarlo.");
    } finally {
        boton.disabled = false;
        boton.textContent = textoOriginal;
    }
}

async function descargarDocumentoSindical(doc, boton) {
    const textoOriginal = boton.textContent;
    boton.disabled = true;
    boton.textContent = "Preparando descarga…";
    try {
        const { data, error } = await supabaseClient.storage.from("neomec-documentos-sindicales").download(doc.archivo_ruta);
        if (error) throw error;
        const url = URL.createObjectURL(data);
        const enlace = document.createElement("a");
        enlace.href = url;
        enlace.download = doc.archivo_nombre || "documento-sindical";
        document.body.appendChild(enlace);
        enlace.click();
        enlace.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
    } catch (error) {
        console.error("NEOMEC - No se pudo descargar el documento sindical:", error);
        document.getElementById("archivoDocumentosCatalogoEstado").textContent = "No se pudo descargar el documento. " + (error.message || "Comprueba los permisos y vuelve a intentarlo.");
    } finally {
        boton.disabled = false;
        boton.textContent = textoOriginal;
    }
}

function volverASeleccionContexto(){ mostrarPantalla("contextCard"); }

function abrirHerramientaVigenciaContextual(tipoHerramienta) {
    // Vigencia es una herramienta paramétrica nativa de NEOMEC, no una pantalla de MEC.
    if (!NEOMEC.contextoActivo || !["SINDICATO", "FEDERACION"].includes(NEOMEC.contextoActivo.tipo)) {
        establecerMensaje("contextMessage", "Selecciona primero un contexto de sindicato o federación.");
        return;
    }
    if (!puedeAdministrarVigencia(NEOMEC.contextoActivo.cargo)) {
        establecerMensaje("contextMessage", "La gestión de vigencia está disponible para Presidencia, Secretaría y Tesorería.");
        return;
    }
    if (window.NEOMECVigenciaSucesion && typeof window.NEOMECVigenciaSucesion.abrir === "function") {
        window.NEOMECVigenciaSucesion.abrir(NEOMEC.contextoActivo);
    } else {
        establecerMensaje("contextMessage", "La herramienta de vigencia todavía no está disponible. Recarga NEOMEC e inténtalo nuevamente.");
    }
}

function abrirHerramientasMEC() {
    NEOMEC.pantallaAnteriorMEC = "contextToolsCard";
    if (!NEOMEC.cuenta || !NEOMEC.persona || NEOMEC.contextos.length === 0) {
        establecerMensaje("contextMessage", "Debes ingresar y seleccionar un contexto antes de abrir las herramientas.");
        return;
    }

    const contexto = NEOMEC.contextoActivo || NEOMEC.contextos[0];
    if ((contexto.tipo === "SINDICATO" || contexto.tipo === "FEDERACION") && !NEOMEC.relaciones.some(function (relacion) {
        return relacion.entidadTipo === contexto.tipo && relacion.entidadId === contexto.entidadId;
    })) {
        establecerMensaje("contextMessage", "No se abrió el contexto organizacional porque la relación ya no está disponible en la sesión.");
        return;
    }

    const frame = document.getElementById("mecFrame");
    if (frame && frame.contentWindow) {
        const payload = {
            tipo: contexto.tipo,
            modoOperacion: "HERRAMIENTA_CONTEXTUAL",
            solicitudSindicalId: null,
            sindicatoSolicitudId: null,
            entidadId: contexto.entidadId,
            nombreEntidad: contexto.nombreEntidad,
            cargo: contexto.cargo || null,
            facultades: (contexto.tipo === "SINDICATO" || contexto.tipo === "FEDERACION")
                ? { ...obtenerFacultadesSindicales(contexto.cargo), soloInformativas: true, seguridadAplicadaEnServidor: false }
                : null,
            personaId: NEOMEC.persona.id,
            personaNombre: NEOMEC.persona.nombre,
            afiliacionesSindicales: NEOMEC.afiliacionesSindicales.map(function (afiliacion) {
                return {
                    afiliacion_id: afiliacion.afiliacion_id,
                    sindicato_id: afiliacion.sindicato_id,
                    sindicato_nombre: afiliacion.sindicato_nombre,
                    estado: afiliacion.estado,
                    fecha_ingreso: afiliacion.fecha_ingreso
                };
            }),
            verificacionAfiliacionSindical: NEOMEC.verificacionAfiliacionSindical,
            errorVerificacionAfiliacionSindical: NEOMEC.errorVerificacionAfiliacionSindical || null
        };
        // Disponible para las herramientas cargadas en el iframe; no se envían claves ni tokens.
        try { frame.contentWindow.NEOMEC_CONTEXT = payload; } catch (_) {}
        frame.contentWindow.postMessage({ type: "neomec:context-selected", context: payload }, window.location.origin);
    }

    mostrarPantalla("mecCard");
}

function volverDesdeMEC() {
    const destino = NEOMEC.pantallaAnteriorMEC || "contextToolsCard";
    NEOMEC.pantallaAnteriorMEC = null;
    mostrarPantalla(destino);
    if (destino === "centroComunicacionesCard") {
        const actualizar = document.getElementById("centroSolicitudesActualizar");
        if (actualizar) actualizar.click();
    }
}

async function salirNEOMEC() {
    try { await supabaseClient.auth.signOut(); }
    catch (error) { console.error("NEOMEC - No se pudo cerrar la sesión de Supabase:", error); }
    NEOMEC.persona = null;
    NEOMEC.cuenta = null;
    NEOMEC.organizaciones = [];
    NEOMEC.relaciones = [];
    NEOMEC.contextos = [];
    NEOMEC.errorContextosOrganizacionales = "";
    NEOMEC.contextoActivo = null;
    NEOMEC.afiliacionesSindicales = [];
    NEOMEC.verificacionAfiliacionSindical = "PENDIENTE";
    NEOMEC.errorVerificacionAfiliacionSindical = "";
    NEOMEC.servicios = [];
    NEOMEC.usos = [];
    NEOMEC.resultados = [];

    cuentaPendiente = null;

    const botonMEC = document.getElementById("openContextToolsButton");
    if (botonMEC) botonMEC.classList.add("hidden");
    const accessForm = document.getElementById("accessForm");
    const accountForm = document.getElementById("accountForm");

    if (accessForm) {
        accessForm.reset();
    }

    if (accountForm) {
        accountForm.reset();
    }

    mostrarPantalla("welcomeCard");
}


let rutSocioConsultado = "";
let socioYaActivo = false;
let socioEmpresaContexto = "";
function normalizarRutSocio(rut) { return String(rut || "").toUpperCase().replace(/[^0-9K]/g, ""); }
let sindicatoFederacionConsultado = null;
let sindicatoFederacionYaAfiliado = false;

function mensajeFederacionSocios(id, texto, error = false) {
    const el = document.getElementById(id);
    if (el) { el.textContent = texto; el.style.color = error ? "#a12626" : ""; }
}
function cambiarVistaSindicatosFederacion(vista) {
    document.getElementById("federacionSociosStartOptions").classList.toggle("hidden", vista !== "opciones");
    const afiliacion = document.getElementById("federacionSindicatoAffiliationPanel");
    if (afiliacion) afiliacion.classList.toggle("hidden", vista !== "afiliar");
    const listado = document.getElementById("federacionSindicatosListPanel");
    if (listado) listado.classList.toggle("hidden", vista !== "listado");
    ["federacionBaseDatosPanel","federacionBaseConfigPanel","federacionBasePivotPanel"].forEach(id=>document.getElementById(id)?.classList.add("hidden"));
}
function reiniciarConsultaSindicatoFederacion() {
    sindicatoFederacionConsultado = null;
    sindicatoFederacionYaAfiliado = false;
    const details = document.getElementById("federacionSindicatoAffiliationDetails");
    details.replaceChildren();
    details.classList.add("hidden");
    document.getElementById("federacionSindicatoAffiliateButton").disabled = true;
    document.getElementById("federacionSindicatoAffiliateButton").textContent = "Afiliar sindicato a esta Federación";
    document.getElementById("federacionSindicatoAffiliationSuccess").classList.add("hidden");
    mensajeFederacionSocios("federacionSindicatoAffiliationMessage", "");
}
function neomecCampoOrganizacion(contexto) { return contexto?.tipo === "SINDICATO" ? "sindicato_id" : "federacion_id"; }
function neomecPayloadOrganizacion(contexto) { const campo=neomecCampoOrganizacion(contexto); return { [campo]: contexto?.entidadId || null }; }
function neomecQueryOrganizacion(query, contexto) { return query.eq(neomecCampoOrganizacion(contexto), contexto.entidadId); }

function abrirAgendaFederativa() {
    const contexto = NEOMEC.contextoActivo;
    if (!contexto || !["FEDERACION","SINDICATO"].includes(contexto.tipo)) {
        establecerMensaje("contextMessage", "Agenda está disponible desde contextos organizacionales.");
        return;
    }
    const linea = document.getElementById("agendaContexto");
    if (linea) linea.textContent = (contexto.tipo === "SINDICATO" ? "Sindicato activo: " : "Federación activa: ") + (contexto.nombreEntidad || (contexto.tipo === "SINDICATO" ? "Sindicato" : "Federación"));
    mostrarAgendaInicio();
    mostrarPantalla("agendaCard");
}

function mostrarAgendaInicio() {
    ["agendaMatrizAcceso", "agendaUsoAcceso"].forEach(function(id) {
        const panel = document.getElementById(id);
        if (panel) panel.classList.add("hidden");
    });
    const inicio = document.getElementById("agendaInicio");
    if (inicio) inicio.classList.remove("hidden");
}

function abrirAccesoAgenda(idPanel) {
    const inicio = document.getElementById("agendaInicio");
    if (inicio) inicio.classList.add("hidden");
    ["agendaMatrizAcceso", "agendaUsoAcceso"].forEach(function(id) {
        const panel = document.getElementById(id);
        if (panel) panel.classList.toggle("hidden", id !== idPanel);
    });
    if (idPanel === "agendaMatrizAcceso") cargarAgendaMatriz();
    if (idPanel === "agendaUsoAcceso") agendaAbrirCalendario();
}

let agendaCalendarioEstado = { eventos: [], mes: new Date(new Date().getFullYear(), new Date().getMonth(), 1), fecha: new Date().toISOString().slice(0,10), fechaSeleccionadaPorUsuario: false, fechaAccionesDia: null, eventoActualId: null, cargando: false };
function agendaOcultarAccionesDia(redibujar=true){
 if(agendaCalendarioEstado.fechaAccionesDia){agendaCalendarioEstado.fechaAccionesDia=null;if(redibujar)agendaDibujarCalendario();}
}
function agendaActivarAccionesDia(fecha){
 // El clic en el número solo muestra las acciones de esa casilla.
 // No cambia la fecha consultada ni el visor de eventos.
 agendaCalendarioEstado.fechaAccionesDia=fecha;
 agendaCalendarioEstado.mes=new Date(fecha+"T12:00:00");
 agendaDibujarCalendario();
}
function agendaSeleccionarDia(fecha){
 // El clic en la casilla selecciona la fecha y actualiza el visor, sin abrir acciones.
 agendaOcultarAccionesDia(false);
 agendaCalendarioEstado.fecha=fecha;
 agendaCalendarioEstado.fechaSeleccionadaPorUsuario=true;
 agendaCalendarioEstado.mes=new Date(fecha+"T12:00:00");
 const ordenados=agendaEventosOrdenados();
 agendaCalendarioEstado.eventoActualId=ordenados.find(x=>x.fecha===fecha)?.id||null;
 agendaDibujarCalendario();
}
function agendaEscapar(v) { return String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;", "'":"&#39;"}[c])); }
function agendaCargoActual() { return normalizarCargoSindical(NEOMEC.contextoActivo?.cargo); }
function agendaPuedeReuniones() { return agendaCargoActual() === "SECRETARIO"; }
// Secretaría puede eliminar compromisos; solo Tesorería conserva el control de su estado.
function agendaPuedeEliminarCompromisos() { return ["SECRETARIO", "TESORERO"].includes(agendaCargoActual()); }
function agendaPuedeCambiarEstadoCompromisos() { return agendaCargoActual() === "TESORERO"; }
function agendaPuedeCrearCompromisos() { return ["SECRETARIO", "TESORERO"].includes(agendaCargoActual()); }
function agendaCalendarioMensaje(t, error=false) { const el=document.getElementById("agendaCalendarioEstado"); if(el){el.textContent=t||"";el.style.color=error?"#b42318":"";} }
function agendaEventosOrdenados(){
 return (agendaCalendarioEstado.eventos||[]).filter(x=>{const f=String(x.fecha||"");if(!/^\d{4}-\d{2}-\d{2}$/.test(f))return false;const d=new Date(f+"T12:00:00");return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===f;}).slice().sort((a,b)=>String(a.fecha).localeCompare(String(b.fecha))||String(a.hora_inicio||"").localeCompare(String(b.hora_inicio||""))||String(a.id||"").localeCompare(String(b.id||"")));
}
function agendaActualizarNavegacionEventos(){
 const eventos=agendaEventosOrdenados();
 let idx=eventos.findIndex(x=>String(x.id)===String(agendaCalendarioEstado.eventoActualId));
 if(idx<0&&eventos.length){const fecha=String(agendaCalendarioEstado.fecha||"");idx=eventos.findIndex(x=>String(x.fecha)>=fecha);if(idx<0)idx=eventos.length-1;}
 const habilitar=eventos.length>1;
 const anterior=document.getElementById("agendaEventoAnterior"),siguiente=document.getElementById("agendaEventoSiguiente"),pos=document.getElementById("agendaEventoPosicion");
 if(anterior)anterior.disabled=!habilitar;
 if(siguiente)siguiente.disabled=!habilitar;
 if(pos)pos.textContent=idx>=0?"Evento "+(idx+1)+" de "+eventos.length:eventos.length+" evento(s)";
}

function agendaIrAFecha(valor){
 const raw=String(valor||"").trim(),m=raw.match(/^(\d{2})-(\d{2})-(\d{4})$/)||raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
 if(!m)throw new Error("Escribe la fecha en formato DD-MM-AAAA, por ejemplo 14-12-2026.");
 const dia=raw.indexOf("-")===4?Number(m[3]):Number(m[1]),mes=Number(m[2]),anio=raw.indexOf("-")===4?Number(m[1]):Number(m[3]);
 const d=new Date(anio,mes-1,dia);if(d.getFullYear()!==anio||d.getMonth()!==mes-1||d.getDate()!==dia)throw new Error("La fecha ingresada no existe en el calendario.");
 agendaOcultarAccionesDia(false);agendaCalendarioEstado.fecha=[anio,String(mes).padStart(2,"0"),String(dia).padStart(2,"0")].join("-");agendaCalendarioEstado.fechaSeleccionadaPorUsuario=false;agendaCalendarioEstado.mes=new Date(anio,mes-1,1);
 agendaCalendarioEstado.eventoActualId=agendaEventosOrdenados().find(x=>x.fecha===agendaCalendarioEstado.fecha)?.id||null;
 agendaDibujarCalendario();agendaCalendarioMensaje("Calendario ubicado en "+d.toLocaleDateString("es-CL")+".");
}
function agendaNavegarEvento(direccion){
 const eventos=agendaEventosOrdenados();
 if(!eventos.length){agendaCalendarioMensaje("No hay eventos con fechas válidas para recorrer.");return;}
 if(eventos.length===1){agendaCalendarioEstado.eventoActualId=eventos[0].id;agendaCalendarioEstado.fecha=String(eventos[0].fecha);agendaDibujarCalendario();return;}
 const paso=direccion<0?-1:1;
 let actual=eventos.findIndex(x=>String(x.id)===String(agendaCalendarioEstado.eventoActualId));
 if(actual<0){const fecha=String(agendaCalendarioEstado.fecha||"");if(paso>0){actual=eventos.findIndex(x=>String(x.fecha)>=fecha);if(actual<0)actual=eventos.length-1;}else{actual=-1;for(let i=eventos.length-1;i>=0;i--){if(String(eventos[i].fecha)<=fecha){actual=i;break;}}if(actual<0)actual=0;}}
 const destino=(actual+paso+eventos.length)%eventos.length;
 const evento=eventos[destino],fecha=String(evento.fecha),d=new Date(fecha+"T12:00:00");
 agendaOcultarAccionesDia(false);agendaCalendarioEstado.eventoActualId=evento.id;agendaCalendarioEstado.fecha=fecha;agendaCalendarioEstado.fechaSeleccionadaPorUsuario=false;agendaCalendarioEstado.mes=new Date(d.getFullYear(),d.getMonth(),1);
 agendaDibujarCalendario();agendaCalendarioMensaje("Evento "+(destino+1)+" de "+eventos.length+": "+(evento.titulo||evento.reunion_tipo_nombre||"Actividad")+" · "+d.toLocaleDateString("es-CL"));
}

async function agendaAbrirCalendario() {
    const c=NEOMEC.contextoActivo; if(!c || !["FEDERACION","SINDICATO"].includes(c.tipo)) return;
    // Secretaría puede crear programaciones desde Agenda. Estas no crean sala ni código;
    // las reuniones operativas siguen naciendo en Mesa Sindical.
    agendaCerrarModal();
    const federacion=document.getElementById("agendaFederacionActiva"); if(federacion) federacion.textContent=c.nombreEntidad||(c.tipo==="SINDICATO"?"Sindicato activo":"Federación activa");
    await cargarAgendaMatriz();
    const selector=document.getElementById("agendaEventoTipoReunion");
    selector.innerHTML='<option value="">Selecciona un tipo de la matriz</option>' + agendaMatrizEstado.reuniones.map(r=>'<option value="'+agendaEscapar(r.id)+'">'+agendaEscapar(r.nombre)+'</option>').join("");
    agendaDibujarParticipantesReunion();
    const fecha=document.getElementById("agendaEventoFecha"); if(fecha) fecha.value=agendaCalendarioEstado.fecha;
    await agendaCargarEventos();
}
function agendaAbrirModal(tipo){
 const fechaAccion=agendaCalendarioEstado.fechaAccionesDia||agendaCalendarioEstado.fecha;
 agendaOcultarAccionesDia(false);
 const modal=document.getElementById("agendaCrearModal");if(!modal)return;
 const reunion=tipo==="REUNION";if(reunion&&!agendaPuedeReuniones())return;if(!reunion&&!agendaPuedeCrearCompromisos())return;
 document.getElementById("agendaCrearReunionForm").classList.toggle("hidden",!reunion);
 document.getElementById("agendaCrearCompromisoPanel").classList.toggle("hidden",reunion);
 document.getElementById("agendaCrearModalTitulo").textContent=reunion?"Programar reunión en Agenda":"Registrar compromiso de Tesorería";
 document.getElementById("agendaModalFecha").textContent=new Date(fechaAccion+"T12:00:00").toLocaleDateString("es-CL",{weekday:"long",day:"numeric",month:"long",year:"numeric"});
 const f=document.getElementById(reunion?"agendaEventoFecha":"agendaCompromisoFecha");if(f)f.value=fechaAccion;
 if(reunion)agendaDibujarParticipantesReunion();
 modal.classList.remove("hidden");document.body.classList.add("agenda-modal-open");
}
function agendaCerrarModal(){const modal=document.getElementById("agendaCrearModal");if(modal)modal.classList.add("hidden");document.body.classList.remove("agenda-modal-open");}
function agendaDibujarParticipantesReunion(){
 const cont=document.getElementById("agendaEventoParticipantes"),selector=document.getElementById("agendaEventoTipoReunion");if(!cont||!selector)return;
 const r=agendaMatrizEstado.reuniones.find(x=>x.id===selector.value);
 if(!r){cont.innerHTML='<p class="agenda-participantes-ayuda">Selecciona un tipo de reunión para identificar los participantes definidos en la matriz.</p>';return;}
 cont.innerHTML=agendaMatrizEstado.personas.map(p=>{const definido=r.celdas?.[p.id]?.autorizado===true;return '<label class="agenda-participante-opcion '+(definido?'is-definido':'is-adicional')+'"><input type="checkbox" value="'+agendaEscapar(p.id)+'" data-agenda-persona '+(definido?'checked':'')+'><span class="agenda-participante-datos"><strong>'+agendaEscapar(p.nombre)+'</strong><small>'+agendaEscapar(p.cargo)+'</small><em>'+(definido?'Definido en matriz':'Agregar a esta reunión')+'</em></span></label>';}).join("")||'<span>No hay directores registrados en la matriz.</span>';
}

async function agendaCargarEventos() {
    const c=NEOMEC.contextoActivo; if(!c?.entidadId)return;
    agendaCalendarioMensaje("Cargando calendario…");
    try { const {data,error}=await neomecQueryOrganizacion(supabaseClient.from("neomec_agenda_eventos").select("*"),c).order("fecha",{ascending:true}).order("hora_inicio",{ascending:true}); if(error)throw error; agendaCalendarioEstado.eventos=data||[]; const ordenados=agendaEventosOrdenados(); if(!ordenados.some(x=>String(x.id)===String(agendaCalendarioEstado.eventoActualId))){const porFecha=ordenados.find(x=>String(x.fecha)===String(agendaCalendarioEstado.fecha));agendaCalendarioEstado.eventoActualId=porFecha?.id??null;} agendaDibujarCalendario(); agendaCalendarioMensaje(agendaCalendarioEstado.eventos.length+" registro(s) en el calendario."); }
    catch(e){agendaCalendarioMensaje("No se pudo cargar el calendario: "+(e.message||e),true);}
}
function agendaDibujarCalendario(){
 const grid=document.getElementById("agendaCalendario"),mes=agendaCalendarioEstado.mes,year=mes.getFullYear(),month=mes.getMonth();
 document.getElementById("agendaMesTitulo").textContent=mes.toLocaleDateString("es-CL",{month:"long",year:"numeric"});
 const nombres=["Lun","Mar","Mié","Jue","Vie","Sáb","Dom"]; let html=nombres.map(x=>'<div class="agenda-calendar-weekday">'+x+'</div>').join("");
 const first=new Date(year,month,1),offset=(first.getDay()+6)%7,start=new Date(year,month,1-offset),today=new Date().toISOString().slice(0,10);
 for(let i=0;i<42;i++){
  const d=new Date(start);d.setDate(start.getDate()+i);const key=[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
  const ev=agendaCalendarioEstado.eventos.filter(x=>x.fecha===key),selected=key===agendaCalendarioEstado.fecha&&agendaCalendarioEstado.fechaSeleccionadaPorUsuario;
  const eventLabels=ev.map(x=>{const treasury=x.tipo_registro==="COMPROMISO_TESORERIA",desdeMesa=Boolean(x.mesa_reunion_id);const label=treasury?'Tesorería':(x.reunion_tipo_nombre||x.titulo||'Reunión');return '<button type="button" class="agenda-calendar-status '+(treasury?'is-treasury':(desdeMesa?'is-mesa-meeting':'is-agenda-planned'))+'" data-agenda-evento-fecha="'+key+'" title="Seleccionar día y consultar actividades">'+agendaEscapar(label)+'</button>';}).join("");
  const accionesDia=key===agendaCalendarioEstado.fechaAccionesDia
   ? ((agendaPuedeReuniones()?'<button type="button" class="agenda-day-create-button" data-agenda-dia-crear="REUNION">+ Reunión</button>':'')+(agendaPuedeCrearCompromisos()?'<button type="button" class="agenda-day-create-button is-treasury" data-agenda-dia-crear="COMPROMISO_TESORERIA">+ Tesorería</button>':''))
   : '';
  html+='<div class="agenda-calendar-day-cell '+(d.getMonth()!==month?'is-outside ':'')+(selected?'is-selected ':'')+(key===today?'is-today':'')+(ev.length?' has-agenda':'')+'" data-agenda-celda-fecha="'+key+'"><button type="button" class="agenda-calendar-date" data-agenda-numero-fecha="'+key+'" aria-label="Mostrar acciones para el '+d.toLocaleDateString('es-CL')+'"><span class="agenda-calendar-day-number">'+d.getDate()+'</span></button>'+(accionesDia?'<div class="agenda-day-create-actions">'+accionesDia+'</div>':'')+eventLabels+'</div>';
 }
 grid.innerHTML=html; agendaDibujarEventosDia(); agendaActualizarNavegacionEventos();
}
function agendaDibujarEventosDia(){
 const key=agendaCalendarioEstado.fecha,day=new Date(key+"T12:00:00");
 document.getElementById("agendaDiaTitulo").textContent=day.toLocaleDateString("es-CL",{weekday:"long",day:"numeric",month:"long",year:"numeric"});
 const list=agendaCalendarioEstado.eventos.filter(x=>x.fecha===key),box=document.getElementById("agendaEventosDia");
 if(!list.length){box.innerHTML='<p class="socio-step-description">No hay actividades registradas para esta fecha.</p>';return;}
 box.innerHTML=list.map(x=>{
  const treasury=x.tipo_registro==="COMPROMISO_TESORERIA";
  const desdeMesa=Boolean(x.mesa_reunion_id),desdeAgenda=!treasury&&!desdeMesa;
  const canChangeTreasuryStatus=treasury&&agendaPuedeCambiarEstadoCompromisos();
  const canDeleteTreasury=treasury&&agendaPuedeEliminarCompromisos();
  const canEditMeeting=!treasury&&!desdeMesa&&agendaPuedeReuniones();
  const canDeleteMesa=desdeMesa&&agendaPuedeReuniones();
  const time=x.hora_inicio?x.hora_inicio.slice(0,5)+(x.hora_fin?' – '+x.hora_fin.slice(0,5):''):'';
  const estado=x.estado||'PROGRAMADA';
  const codigo=desdeMesa&&typeof x.mesa_codigo==='string'&&x.mesa_codigo.trim()?x.mesa_codigo.trim():'';
  let acceso='';
  if(desdeMesa){
   acceso='<div class="agenda-meeting-access"><div class="agenda-meeting-access-copy"><strong>Reunión operativa creada en Mesa Sindical</strong><span>'+(codigo?'Código de acceso: <b>'+agendaEscapar(codigo)+'</b>':'Código de acceso no disponible en este registro')+'</span></div>'+(codigo?'<button type="button" class="secondary-button agenda-copy-code" data-agenda-copiar-codigo="'+agendaEscapar(codigo)+'">Copiar código</button>':'')+'</div>';
  }
  let acciones='';
  if(desdeAgenda&&agendaPuedeReuniones()){
   acciones='<button type="button" class="agenda-matrix-remove" data-agenda-eliminar="'+x.id+'">Eliminar programación</button>';
  }else if(treasury){
   if(canChangeTreasuryStatus){
    const next=estado==='REALIZADA'?'PROGRAMADA':(treasury?'CUMPLIDO':'REALIZADA');
    acciones+='<button type="button" class="secondary-button" data-agenda-estado="'+x.id+'" data-agenda-nuevo-estado="'+next+'">'+(estado==='REALIZADA'||estado==='CUMPLIDO'?'Reabrir':'Marcar cumplido')+'</button>';
   }
   if(canDeleteTreasury)acciones+='<button type="button" class="agenda-matrix-remove" data-agenda-eliminar="'+x.id+'">Eliminar</button>';
  }else if(canEditMeeting){
   const next=estado==='REALIZADA'?'PROGRAMADA':'REALIZADA';
   acciones='<button type="button" class="secondary-button" data-agenda-estado="'+x.id+'" data-agenda-nuevo-estado="'+next+'">'+(estado==='REALIZADA'?'Reabrir':'Marcar realizada')+'</button><button type="button" class="agenda-matrix-remove" data-agenda-eliminar="'+x.id+'">Eliminar</button>';
  }
  if(canDeleteMesa)acciones+='<button type="button" class="agenda-matrix-remove" data-agenda-eliminar="'+x.id+'">Eliminar reunión</button>';
  const people=x.participantes?.length?'<div class="agenda-event-people">'+x.participantes.map(p=>agendaEscapar(p.nombre)).join(', ')+'</div>':'';
  const detail=x.detalle?'<p class="agenda-event-detail">'+agendaEscapar(x.detalle)+'</p>':'';
  return '<article class="agenda-event-item '+(String(x.id)===String(agendaCalendarioEstado.eventoActualId)?'is-current-event':'')+'" data-agenda-evento-id="'+agendaEscapar(x.id)+'"><div class="agenda-event-heading"><strong>'+agendaEscapar(x.titulo)+'</strong><span class="agenda-event-tag '+(treasury?'treasury':'')+'">'+agendaEscapar(estado)+'</span></div><div class="agenda-event-meta">'+(treasury?'Tesorería':(desdeMesa?'Mesa Sindical':'Programación de Agenda'))+(time?' · '+agendaEscapar(time):'')+(x.monto!==null&&x.monto!==undefined?' · $'+Number(x.monto).toLocaleString('es-CL'):'')+'</div>'+acceso+people+detail+(acciones?'<div class="agenda-event-actions">'+acciones+'</div>':'')+'</article>';
 }).join("");
}
async function agendaGuardarEvento(tipo,form){
 const c=NEOMEC.contextoActivo;if(!c?.entidadId)return;const user=(await supabaseClient.auth.getUser()).data.user;if(!user)throw new Error("La sesión expiró.");
 let row={...neomecPayloadOrganizacion(c),tipo_registro:tipo,creado_por_auth_user_id:user.id,actualizado_por_auth_user_id:user.id};
 if(tipo==="REUNION"){
  const id=document.getElementById("agendaEventoTipoReunion").value,r=agendaMatrizEstado.reuniones.find(x=>x.id===id);if(!r)throw new Error("Selecciona un tipo de reunión definido en la matriz.");
  const ids=[...document.querySelectorAll("[data-agenda-persona]:checked")].map(x=>x.value);const participantes=ids.map(pid=>{const p=agendaMatrizEstado.personas.find(x=>x.id===pid);return p?{id:p.id,nombre:p.nombre,cargo:p.cargo}:null;}).filter(Boolean);
  if(!participantes.length)throw new Error("Selecciona al menos un participante para esta reunión.");
  row={...row,titulo:r.nombre,reunion_tipo_id:r.id,reunion_tipo_nombre:r.nombre,fecha:document.getElementById("agendaEventoFecha").value,hora_inicio:document.getElementById("agendaEventoInicio").value||null,hora_fin:document.getElementById("agendaEventoFin").value||null,detalle:document.getElementById("agendaEventoDetalle").value.trim()||null,participantes,estado:"PROGRAMADA",mesa_reunion_id:null,mesa_codigo:null,condiciones_snapshot:null,resultado_reunion:null};
 }else{row={...row,titulo:document.getElementById("agendaCompromisoTitulo").value.trim(),fecha:document.getElementById("agendaCompromisoFecha").value,monto:document.getElementById("agendaCompromisoMonto").value===""?null:Number(document.getElementById("agendaCompromisoMonto").value),detalle:document.getElementById("agendaCompromisoDetalle").value.trim()||null,estado:"PENDIENTE"};}
 if(!row.fecha)throw new Error("Indica una fecha.");const {error}=await supabaseClient.from("neomec_agenda_eventos").insert(row);if(error)throw error;form.reset();agendaCerrarModal();agendaCalendarioEstado.fecha=row.fecha;agendaCalendarioEstado.fechaSeleccionadaPorUsuario=false;agendaCalendarioEstado.mes=new Date(row.fecha+"T12:00:00");agendaCalendarioEstado.eventoActualId=null;await agendaCargarEventos();
}
async function agendaActualizarEstado(id,estado){
 const evento=agendaCalendarioEstado.eventos.find(x=>x.id===id);
 if(!evento)throw new Error("No se encontró el registro seleccionado.");
 if(evento.tipo_registro==="COMPROMISO_TESORERIA"&&!agendaPuedeCambiarEstadoCompromisos())throw new Error("Solo Tesorería puede cambiar el estado de un compromiso.");
 const user=(await supabaseClient.auth.getUser()).data.user;if(!user)throw new Error("La sesión expiró.");
 const {error}=await supabaseClient.from("neomec_agenda_eventos").update({estado,actualizado_por_auth_user_id:user.id,actualizado_en:new Date().toISOString()}).eq("id",id);if(error)throw error;await agendaCargarEventos();
}
async function agendaCopiarCodigo(codigo){if(!codigo)return;try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(codigo);}else{const campo=document.createElement("textarea");campo.value=codigo;campo.setAttribute("readonly","");campo.style.position="fixed";campo.style.opacity="0";document.body.appendChild(campo);campo.select();const ok=document.execCommand("copy");campo.remove();if(!ok)throw new Error("El navegador no permitió copiar el código.");}agendaCalendarioMensaje("Código de acceso copiado.");}catch(e){agendaCalendarioMensaje("No se pudo copiar el código: "+(e.message||e),true);}}
async function agendaEliminarEvento(id){
 const evento=agendaCalendarioEstado.eventos.find(x=>x.id===id);
 if(!evento)return;
 const c=NEOMEC.contextoActivo;
 if(!c?.entidadId)throw new Error("No hay una Federación activa.");

 // Los compromisos de Tesorería tienen una ruta de eliminación propia.
 if(evento.tipo_registro==="COMPROMISO_TESORERIA"){
  if(!agendaPuedeEliminarCompromisos())throw new Error("No tienes permisos para eliminar compromisos de Tesorería.");
  if(!confirm("¿Eliminar definitivamente el compromiso «"+(evento.titulo||"sin nombre")+"»? El registro se borrará de Supabase y no podrá recuperarse."))return;
  agendaCalendarioMensaje("Eliminando compromiso de Tesorería…");
  const {data,error}=await supabaseClient.from("neomec_agenda_eventos").delete().eq("id",id).eq(neomecCampoOrganizacion(c),c.entidadId).eq("tipo_registro","COMPROMISO_TESORERIA").select("id").maybeSingle();
  if(error)throw error;
  if(!data?.id)throw new Error("Supabase no confirmó la eliminación. El compromiso puede seguir guardado o no tienes permisos para eliminarlo en esta Federación.");
  await agendaCargarEventos();
  agendaCalendarioMensaje("Compromiso de Tesorería eliminado definitivamente.");
  return;
 }

 // Las reuniones vinculadas a Mesa se eliminan mediante el flujo integral y transaccional de Supabase.
 if(evento.mesa_reunion_id){
  if(!agendaPuedeReuniones())throw new Error("Solo Secretaría puede eliminar reuniones de esta Federación.");
  if(!confirm("¿Eliminar definitivamente la reunión «"+(evento.titulo||"sin título")+"»? Se eliminarán también su registro en Agenda, participantes, asistencia, intervenciones, acuerdos, actas, firmas, delegaciones, versiones PDF, documentos archivados y archivos asociados. Esta acción no se puede deshacer."))return;
  agendaCalendarioMensaje("Preparando la eliminación integral de la reunión…");
  const prep=await supabaseClient.rpc("neomec_mesa_preparar_eliminacion",{p_reunion_id:evento.mesa_reunion_id});
  if(prep.error)throw prep.error;
  const archivosPreparados=Array.isArray(prep.data?.storage_files)
    ? prep.data.storage_files.filter(f=>f?.bucket_id && f?.path)
    : (Array.isArray(prep.data?.audio_paths)?prep.data.audio_paths.filter(Boolean).map(path=>({bucket_id:"neomec-mesa-audios",path})):[]);
  // Primero se confirma la eliminación transaccional en PostgreSQL. Storage se limpia solo si la BD confirmó.
  const {data,error}=await supabaseClient.rpc("neomec_mesa_eliminar_reunion",{p_reunion_id:evento.mesa_reunion_id});
  if(error)throw error;
  if(!data?.eliminada)throw new Error("Supabase no confirmó la eliminación integral de la reunión.");
  const storageFiles=Array.isArray(data.storage_files)?data.storage_files.filter(f=>f?.bucket_id && f?.path):archivosPreparados;
  const porBucket=new Map();
  storageFiles.forEach(f=>{if(!porBucket.has(f.bucket_id))porBucket.set(f.bucket_id,[]);porBucket.get(f.bucket_id).push(f.path);});
  const erroresStorage=[];
  for(const [bucket,paths] of porBucket){
   const result=await supabaseClient.storage.from(bucket).remove([...new Set(paths)]);
   if(result.error)erroresStorage.push(bucket+": "+result.error.message);
  }
  await agendaCargarEventos();
  if(erroresStorage.length){
   agendaCalendarioMensaje("La reunión fue eliminada de Mesa Sindical y Agenda, pero quedaron archivos pendientes de retirar en Storage: "+erroresStorage.join("; "),true);
   return;
  }
  agendaCalendarioMensaje("Reunión eliminada definitivamente de Mesa Sindical y Agenda, junto con sus documentos, firmas, registros y archivos asociados.");
  return;
 }
 if(evento.tipo_registro!=="REUNION")throw new Error("Esta acción solo permite eliminar programaciones de reuniones creadas desde Agenda.");
 if(!agendaPuedeReuniones())throw new Error("Solo Secretaría puede eliminar programaciones de reuniones.");
 if(!confirm("¿Eliminar definitivamente esta programación de Agenda? El registro se borrará de Supabase y no podrá reactivarse. Si la reunión se programa nuevamente, deberá crearse un nuevo registro."))return;
 const {data,error}=await supabaseClient.from("neomec_agenda_eventos").delete().eq("id",id).eq(neomecCampoOrganizacion(c),c.entidadId).select("id").maybeSingle();
 if(error)throw error;
 if(!data?.id)throw new Error("Supabase no confirmó la eliminación. El registro puede seguir guardado o no tienes permisos para eliminarlo.");
 await agendaCargarEventos();
 agendaCalendarioMensaje("Programación eliminada definitivamente de Agenda.");
}

let agendaMatrizEstado = { id: null, personas: [], reuniones: [], version: 1, cargada: false, editable: false };
let agendaPersonasVinculables = [];
function agendaIdNuevo() { return window.crypto && crypto.randomUUID ? crypto.randomUUID() : "ag-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 9); }
function agendaMatrizMensaje(mensaje, error) {
    const el = document.getElementById("agendaMatrizEstado");
    if (el) { el.textContent = mensaje || ""; el.style.color = error ? "#b42318" : ""; }
}
function agendaEscaparTexto(valor) { return String(valor == null ? "" : valor).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function agendaNormalizarEstructura(valor) {
    const v = valor && typeof valor === "object" ? valor : {};
    return {
        personas: Array.isArray(v.personas) ? v.personas.map(p => ({ id: String(p.id || agendaIdNuevo()), nombre: String(p.nombre || ""), cargo: String(p.cargo || ""), persona_id: p.persona_id ? String(p.persona_id) : null })) : [],
        reuniones: Array.isArray(v.reuniones) ? v.reuniones.map(r => ({ id: String(r.id || agendaIdNuevo()), nombre: String(r.nombre || ""), celdas: r.celdas && typeof r.celdas === "object" ? r.celdas : {} })) : []
    };
}
async function cargarAgendaMatriz() {
    const c = NEOMEC.contextoActivo;
    if (!c || !["FEDERACION","SINDICATO"].includes(c.tipo) || !c.entidadId) { agendaMatrizMensaje("No se pudo identificar la organización activa.", true); return; }
    agendaMatrizEstado.editable = ["PRESIDENTE","SECRETARIO","TESORERO"].includes(agendaCargoActual());
    document.getElementById("agendaMatrizEditor")?.classList.toggle("hidden", !agendaMatrizEstado.editable);
    document.getElementById("agendaMatrizSoloLectura")?.classList.toggle("hidden", agendaMatrizEstado.editable);
    document.getElementById("agendaMatrizGuardar").classList.toggle("hidden", !agendaMatrizEstado.editable);
    agendaMatrizMensaje("Consultando matriz compartida de esta organización…");
    try {
        const { data, error } = await neomecQueryOrganizacion(supabaseClient.from("neomec_agenda_matrices").select("id,estructura,version"),c).maybeSingle();
        if (error) throw error;
        agendaMatrizEstado.id = data?.id || null;
        agendaMatrizEstado.version = data?.version || 1;
        agendaMatrizEstado = { ...agendaMatrizEstado, ...agendaNormalizarEstructura(data?.estructura || {}), cargada: true };
        const vinculos = await supabaseClient.rpc("neomec_agenda_listar_personas_vinculables_contexto", { p_nivel: c.tipo, p_organizacion_id: c.entidadId });
        agendaPersonasVinculables = vinculos.error ? [] : (vinculos.data || []);
        dibujarAgendaMatriz();
        agendaMatrizMensaje(data ? "Matriz compartida cargada. Versión " + data.version + "." : "Esta organización aún no tiene una matriz guardada. Agrega personas y tipos de reunión para crearla.");
    } catch (e) {
        agendaMatrizEstado.cargada = false;
        agendaMatrizMensaje("No se pudo cargar la matriz compartida: " + (e.message || e), true);
    }
}
function dibujarAgendaMatriz() {
    const tabla = document.getElementById("agendaMatrizTabla");
    if (!tabla) return;
    const soloLectura = !agendaMatrizEstado.editable;
    const personas = agendaMatrizEstado.personas;
    const reuniones = agendaMatrizEstado.reuniones;
    const thead = document.createElement("thead");
    const hr = document.createElement("tr");
    const first = document.createElement("th"); first.textContent = "REUNIÓN / PARTICIPANTES"; hr.appendChild(first);
    personas.forEach(p => {
        const th = document.createElement("th");
        const personaBox = document.createElement("div"); personaBox.className = "agenda-matrix-person";
        const nombre = document.createElement(soloLectura ? "strong" : "input");
        if (soloLectura) nombre.textContent = p.nombre; else { nombre.value = p.nombre; nombre.maxLength = 120; nombre.setAttribute("aria-label", "Nombre de la persona"); nombre.dataset.agendaPersonaNombre = p.id; }
        const cargo = document.createElement(soloLectura ? "small" : "input");
        if (soloLectura) cargo.textContent = p.cargo; else { cargo.value = p.cargo; cargo.maxLength = 100; cargo.setAttribute("aria-label", "Cargo de la persona"); cargo.dataset.agendaPersonaCargo = p.id; }
        personaBox.append(nombre, cargo);
        if (!soloLectura) {
            const vinculo = document.createElement("select");
            vinculo.setAttribute("aria-label", "Identidad institucional de " + p.nombre);
            vinculo.dataset.agendaPersonaVinculo = p.id;
            const sinVinculo = document.createElement("option"); sinVinculo.value = ""; sinVinculo.textContent = "Vincular identidad institucional…"; vinculo.appendChild(sinVinculo);
            agendaPersonasVinculables.forEach(candidato => {
                const option = document.createElement("option"); option.value = candidato.persona_id;
                option.textContent = candidato.nombre + " · " + candidato.cargo;
                if (String(p.persona_id || "") === String(candidato.persona_id)) option.selected = true;
                vinculo.appendChild(option);
            });
            if (!p.persona_id) vinculo.value = "";
            personaBox.appendChild(vinculo);
        } else {
            const identidad = document.createElement("small");
            const vinculado = agendaPersonasVinculables.find(x => String(x.persona_id) === String(p.persona_id));
            identidad.textContent = p.persona_id ? "Identidad vinculada" + (vinculado ? ": " + vinculado.nombre : "") : "Identidad sin vincular";
            personaBox.appendChild(identidad);
        }
        th.appendChild(personaBox);
        if (!soloLectura) { const quitar = document.createElement("button"); quitar.type = "button"; quitar.className = "agenda-matrix-remove"; quitar.dataset.agendaQuitarPersona = p.id; quitar.textContent = "Quitar columna"; th.appendChild(quitar); }
        hr.appendChild(th);
    });
    thead.appendChild(hr);
    const tbody = document.createElement("tbody");
    reuniones.forEach(r => {
        const tr = document.createElement("tr");
        const th = document.createElement("th");
        if (soloLectura) { const titulo = document.createElement("strong"); titulo.textContent = r.nombre; th.appendChild(titulo); }
        else { const titulo = document.createElement("input"); titulo.value = r.nombre; titulo.maxLength = 160; titulo.setAttribute("aria-label", "Nombre del tipo de reunión"); titulo.dataset.agendaReunionNombre = r.id; th.appendChild(titulo); const quitar = document.createElement("button"); quitar.type = "button"; quitar.className = "agenda-matrix-remove"; quitar.dataset.agendaQuitarReunion = r.id; quitar.textContent = "Quitar reunión"; th.appendChild(quitar); }
        tr.appendChild(th);
        personas.forEach(p => {
            const celda = r.celdas[p.id] || { valor: 0, autorizado: false };
            const td = document.createElement("td");
            const wrap = document.createElement("div"); wrap.className = "agenda-matrix-cell";
            const valor = document.createElement("input"); valor.type = "number"; valor.min = "0"; valor.step = "1"; valor.value = Number(celda.valor || 0); valor.setAttribute("aria-label", "Valor para " + p.nombre + " en " + r.nombre); valor.disabled = soloLectura; valor.dataset.agendaValor = r.id + "|" + p.id;
            const authLabel = document.createElement("label"); authLabel.className = "agenda-matrix-auth";
            const auth = document.createElement("input"); auth.type = "checkbox"; auth.checked = celda.autorizado === true; auth.disabled = soloLectura; auth.dataset.agendaAutorizado = r.id + "|" + p.id;
            authLabel.append(auth, document.createTextNode("Autorizado")); wrap.append(valor, authLabel); td.appendChild(wrap); tr.appendChild(td);
        });
        tbody.appendChild(tr);
    });
    if (!personas.length || !reuniones.length) {
        const tr = document.createElement("tr"), td = document.createElement("td"); td.colSpan = Math.max(1, personas.length + 1);
        td.textContent = !personas.length && !reuniones.length ? "La matriz está vacía. Agrega personas y tipos de reunión para comenzar." : !personas.length ? "Agrega personas para crear las columnas." : "Agrega tipos de reunión para crear las filas.";
        tr.appendChild(td); tbody.appendChild(tr);
    }
    tabla.replaceChildren(thead, tbody);
}
function agendaActualizarCelda(input, campo) {
    const [reunionId, personaId] = input.dataset[campo].split("|");
    const reunion = agendaMatrizEstado.reuniones.find(x => x.id === reunionId);
    if (!reunion) return;
    if (!reunion.celdas[personaId]) reunion.celdas[personaId] = { valor: 0, autorizado: false };
    if (campo === "agendaValor") reunion.celdas[personaId].valor = Math.max(0, Math.round(Number(input.value || 0)));
    else reunion.celdas[personaId].autorizado = input.checked;
}
async function guardarAgendaMatriz() {
    const c = NEOMEC.contextoActivo;
    if (!agendaMatrizEstado.editable || !c || !["PRESIDENTE","SECRETARIO","TESORERO"].includes(agendaCargoActual())) { agendaMatrizMensaje("No tienes permisos para modificar esta matriz.", true); return; }
    const boton = document.getElementById("agendaMatrizGuardar"); boton.disabled = true;
    try {
        const vinculadas = agendaMatrizEstado.personas.map(p => p.persona_id).filter(Boolean);
        if (new Set(vinculadas).size !== vinculadas.length) throw new Error("Una identidad institucional no puede vincularse a más de una persona de la matriz.");
        const user = (await supabaseClient.auth.getUser()).data.user;
        if (!user) throw new Error("La sesión expiró. Vuelve a ingresar.");
        const estructura = { personas: agendaMatrizEstado.personas, reuniones: agendaMatrizEstado.reuniones };
        const registro = { ...neomecPayloadOrganizacion(c), nombre: "Matriz de reuniones", estructura, version: agendaMatrizEstado.id ? agendaMatrizEstado.version + 1 : 1, actualizado_por_auth_user_id: user.id, actualizada_en: new Date().toISOString() };
        if (!agendaMatrizEstado.id) registro.creado_por_auth_user_id = user.id;
        const { data, error } = await supabaseClient.from("neomec_agenda_matrices").upsert(registro, { onConflict: c.tipo === "SINDICATO" ? "sindicato_id" : "federacion_id" }).select("id,version").single();
        if (error) throw error;
        agendaMatrizEstado.id = data.id; agendaMatrizEstado.version = data.version;
        agendaMatrizMensaje("Matriz guardada y compartida con la organización. Versión " + data.version + ".");
    } catch (e) { agendaMatrizMensaje("No se pudo guardar la matriz: " + (e.message || e), true); }
    finally { boton.disabled = false; }
}

function abrirRegistroSindicatosFederacion() {
    const c = NEOMEC.contextoActivo;
    if (!c || c.tipo !== "FEDERACION" || !puedeAdministrarCentroFederacion(c.cargo)) {
        establecerMensaje("contextMessage", "Esta herramienta está reservada a directores vigentes de la Federación.");
        return;
    }
    document.getElementById("federacionSindicatoRsu").value = "";
    reiniciarConsultaSindicatoFederacion();
    cambiarVistaSindicatosFederacion("opciones");
    mostrarPantalla("federacionSociosCard");
}
async function abrirListadoSindicatosFederacion() {
    const c = NEOMEC.contextoActivo;
    if (!c || c.tipo !== "FEDERACION" || !puedeAdministrarCentroFederacion(c.cargo)) {
        mensajeFederacionSocios("federacionSindicatosListMessage", "Acceso reservado a directores vigentes de la Federación.", true);
        return;
    }
    cambiarVistaSindicatosFederacion("listado");
    await cargarSindicatosFederacion();
}

function crearTextoFederacion(tag, clase, valor) {
    const el = document.createElement(tag);
    if (clase) el.className = clase;
    el.textContent = valor == null || valor === "" ? "No informado" : String(valor);
    return el;
}

let contenedorFichaSocioFederativaActual = null;
let solicitudFichaFederativa = 0;

function cerrarFichaSocioFederativaActual() {
    solicitudFichaFederativa++;
    const contenedor = contenedorFichaSocioFederativaActual;
    const editor = contenedor?.querySelector(".socio-ficha-editor");
    if (editor) {
        contenedor.querySelectorAll("[data-federacion-close]").forEach(function(b){ b.remove(); });
        socioRestaurarFichaEditor(editor);
    }
    contenedorFichaSocioFederativaActual = null;
}

function crearEstadisticaFederativa(etiqueta, valor) {
    const bloque = document.createElement("div"); bloque.className = "federacion-estadistica-item";
    const numero = crearTextoFederacion("strong", "", Number(valor || 0).toLocaleString("es-CL"));
    const nombre = crearTextoFederacion("span", "", etiqueta);
    bloque.append(numero, nombre); return bloque;
}

function crearHistorialAfiliacionFederativa(sindicato) {
    const details = document.createElement("details"); details.className = "federacion-historial-afiliacion";
    const summary = crearTextoFederacion("summary", "", "Historial de afiliación federativa"); details.appendChild(summary);
    const lista = document.createElement("ul");
    const historial = Array.isArray(sindicato.historial_afiliacion) ? sindicato.historial_afiliacion : [];
    if (!historial.length) lista.appendChild(crearTextoFederacion("li", "", "No hay movimientos históricos registrados."));
    historial.forEach(function(movimiento) {
        const fecha = movimiento.fecha_evento || "Fecha no informada";
        const etiqueta = movimiento.etiqueta || movimiento.evento || "Movimiento";
        const li = document.createElement("li");
        li.append(crearTextoFederacion("strong", "", etiqueta), crearTextoFederacion("span", "", fecha));
        const detalle = movimiento.detalle && movimiento.detalle.observacion ? movimiento.detalle.observacion : "";
        if (detalle) li.appendChild(crearTextoFederacion("small", "", detalle));
        lista.appendChild(li);
    });
    details.appendChild(lista); return details;
}

async function guardarFechaAfiliacionFederativa(sindicato, input, boton, mensaje) {
    const c = NEOMEC.contextoActivo;
    const fecha = String(input.value || "").trim();
    if (!fecha) { mensaje.textContent = "Ingresa la fecha de ingreso a la Federación."; mensaje.classList.add("error"); return; }
    boton.disabled = true; mensaje.classList.remove("error"); mensaje.textContent = "Guardando antecedente federativo…";
    try {
        const { data, error } = await supabaseClient.rpc("neomec_actualizar_fecha_afiliacion_federacion", {
            p_federacion_id: c.entidadId, p_sindicato_id: sindicato.id, p_fecha_afiliacion: fecha
        });
        if (error) throw error;
        if (!data || data.actualizada !== true) throw new Error("La fecha no fue actualizada.");
        mensaje.textContent = "Fecha guardada en el historial institucional de la Federación.";
        await cargarSindicatosFederacion();
    } catch (e) {
        mensaje.textContent = "No se pudo guardar la fecha. " + (e.message || e); mensaje.classList.add("error");
        boton.disabled = false;
    }
}

async function cargarSindicatosFederacion() {
    const c = NEOMEC.contextoActivo;
    const lista = document.getElementById("federacionSindicatosList");
    const mensaje = document.getElementById("federacionSindicatosListMessage");
    cerrarFichaSocioFederativaActual();
    lista.replaceChildren();
    mensaje.textContent = "Consultando sindicatos afiliados…";
    try {
        const [directorioResult, baseResult] = await Promise.all([
            supabaseClient.rpc("neomec_listar_sindicatos_federacion", { p_federacion_id: c.entidadId }),
            supabaseClient.rpc("neomec_federacion_base_sindicatos_listar", { p_federacion_id: c.entidadId })
        ]);
        if (directorioResult.error) throw directorioResult.error;
        if (baseResult.error) throw baseResult.error;
        const data = directorioResult.data;
        const baseData = baseResult.data || {};
        const camposVisibles = (Array.isArray(baseData.campos) ? baseData.campos : []).filter(campo => campo.visible !== false && campo.activo !== false);
        const basePorSindicato = new Map((Array.isArray(baseData.listado) ? baseData.listado : []).map(row => [String(row.id), row]));
        const sindicatos = (data && Array.isArray(data.listado) ? data.listado : []).map(row => {
            const base = basePorSindicato.get(String(row.id));
            return base ? { ...row, ...base, ...(base.datos_personalizados || {}) } : row;
        });
        const clavesVisibles = new Set(camposVisibles.map(campo => campo.campo_key));
        mensaje.textContent = sindicatos.length ? "" : "Esta Federación todavía no tiene sindicatos afiliados activos.";
        if (sindicatos.length) {
            const resumenFederal = document.createElement("section"); resumenFederal.className = "federacion-estadisticas-resumen";
            resumenFederal.append(
                crearEstadisticaFederativa("Sindicatos afiliados", data.total_sindicatos || sindicatos.length),
                crearEstadisticaFederativa("Socios federados (incluye dirigentes)", data.total_socios_federacion || 0),
                crearEstadisticaFederativa("Dirigentes sindicales", data.total_dirigentes_federacion || 0)
            );
            lista.appendChild(resumenFederal);
            lista.appendChild(crearTextoFederacion("p", "federacion-estadisticas-nota", "Total sumado entre los sindicatos afiliados activos. Los dirigentes se incluyen en el total de personas y no se duplican dentro de su sindicato."));
        }
        sindicatos.forEach(function(sindicato) {
            const item = document.createElement("article"); item.className = "federacion-sindicato-item";
            const encabezado = document.createElement("button"); encabezado.type = "button"; encabezado.className = "federacion-sindicato-toggle";
            encabezado.setAttribute("aria-expanded", "false");
            const titulo = crearTextoFederacion("strong", "", sindicato.nombre);
            const rsu = crearTextoFederacion("span", "", "RSU: " + (sindicato.rsu || "No informado"));
            rsu.hidden = !clavesVisibles.has("rsu");
            const indicador = crearTextoFederacion("span", "federacion-sindicato-indicador", "＋");
            encabezado.append(titulo);
            if (!rsu.hidden) encabezado.appendChild(rsu);
            encabezado.appendChild(indicador);
            const resumen = document.createElement("p"); resumen.className = "federacion-sindicato-resumen";
            const valoresVisibles = camposVisibles.filter(campo => !["nombre", "rsu"].includes(campo.campo_key)).map(campo => {
                const valor = sindicato[campo.campo_key];
                const texto = valor === null || valor === undefined || valor === "" ? "No informado" : String(valor);
                return `${campo.etiqueta}: ${texto}`;
            });
            resumen.textContent = valoresVisibles.join(" · ");
            resumen.hidden = valoresVisibles.length === 0;
            const contenido = document.createElement("div"); contenido.className = "federacion-sindicato-contenido hidden";
            let cargosConsultados = false;
            encabezado.addEventListener("click", function() {
                const abierto = !contenido.classList.contains("hidden");
                contenido.classList.toggle("hidden", abierto); encabezado.setAttribute("aria-expanded", String(!abierto));
                indicador.textContent = abierto ? "＋" : "−";
                if (!abierto && !cargosConsultados) {
                    cargosConsultados = true;
                    consultarDirigentesSindicatoFederacion(sindicato, detalle);
                }
            });
            const detalle = document.createElement("div"); detalle.className = "federacion-sindicato-detalle"; detalle.setAttribute("aria-live", "polite");
            const controles = document.createElement("div"); controles.className = "federacion-sindicato-controles";

            // Columna 1: selector de fecha y Guardar fecha, juntos y alineados bajo Presidente.
            const fechaWrap = document.createElement("section"); fechaWrap.className = "federacion-fecha-afiliacion federacion-control-columna";
            const fechaLabel = crearTextoFederacion("label", "", "Fecha de ingreso a la Federación");
            const fechaFila = document.createElement("div"); fechaFila.className = "federacion-fecha-fila";
            const fechaInput = document.createElement("input"); fechaInput.type = "date"; fechaInput.id = "fechaAfiliacionFederacion_" + sindicato.id; fechaInput.value = sindicato.fecha_afiliacion || "";
            fechaLabel.htmlFor = fechaInput.id;
            fechaInput.setAttribute("aria-label", "Fecha de ingreso a la Federación de " + sindicato.nombre);
            const guardarFecha = document.createElement("button"); guardarFecha.type = "button"; guardarFecha.className = "secondary-button"; guardarFecha.textContent = "Guardar fecha";
            const fechaMensaje = crearTextoFederacion("small", "federacion-fecha-mensaje", "");
            fechaMensaje.hidden = true;
            fechaMensaje.setAttribute("aria-live", "polite");
            guardarFecha.addEventListener("click", function(){ fechaMensaje.hidden = false; guardarFechaAfiliacionFederativa(sindicato, fechaInput, guardarFecha, fechaMensaje); });
            fechaFila.append(fechaInput, guardarFecha);
            fechaWrap.append(fechaLabel, fechaFila, fechaMensaje);
            fechaWrap.hidden = !clavesVisibles.has("fecha_afiliacion");

            // Columna 2: historial centrado bajo Secretario(a).
            const historialColumna = document.createElement("div"); historialColumna.className = "federacion-control-columna federacion-historial-columna";
            historialColumna.appendChild(crearHistorialAfiliacionFederativa(sindicato));

            // Columna 3: consulta de socios bajo Tesorero(a).
            const accionesSocios = document.createElement("div"); accionesSocios.className = "federacion-control-columna federacion-sindicato-socios-accion";
            const btnSocios = document.createElement("button"); btnSocios.type = "button"; btnSocios.className = "secondary-button"; btnSocios.textContent = "Consultar socios";
            btnSocios.addEventListener("click", function(){ consultarSociosSindicatoFederacion(sindicato, detalle); });
            accionesSocios.appendChild(btnSocios);
            controles.append(fechaWrap, historialColumna, accionesSocios);
            contenido.append(detalle, controles);
            item.append(encabezado, resumen, contenido); lista.appendChild(item);
        });
    } catch (e) {
        mensaje.textContent = "No se pudo consultar el directorio federativo. " + (e.message || e);
        mensaje.style.color = "#a12626";
    }
}

async function consultarDirigentesSindicatoFederacion(sindicato, detalle) {
    const c = NEOMEC.contextoActivo;
    cerrarFichaSocioFederativaActual();
    detalle.replaceChildren(crearTextoFederacion("h3", "", "Directiva sindical · " + sindicato.nombre));
    const estado = crearTextoFederacion("p", "access-message", "Consultando directiva vigente…"); detalle.appendChild(estado);
    try {
        const { data, error } = await supabaseClient.rpc("neomec_listar_dirigentes_sindicato_federacion", {
            p_federacion_id: c.entidadId, p_sindicato_id: sindicato.id
        });
        if (error) throw error;
        const filas = data && Array.isArray(data.listado) ? data.listado : [];
        const cargos = [
            { clave: "presidente", etiqueta: "Presidente" },
            { clave: "secretario", etiqueta: "Secretario(a)" },
            { clave: "tesorero", etiqueta: "Tesorero(a)" }
        ];
        const panel = document.createElement("div"); panel.className = "federacion-directiva-panel";
        cargos.forEach(function(cargo) {
            const card = document.createElement("article"); card.className = "federacion-persona-item federacion-cargo-ficha";
            card.appendChild(crearTextoFederacion("h4", "", cargo.etiqueta));
            const titular = filas.find(function(persona) {
                const valor = socioImportNormalizar(persona.cargo_codigo || persona.cargo || persona.calidad || "");
                if (cargo.clave === "tesorero") return valor.includes("tesorero") || valor.includes("tesorera");
                return valor.includes(cargo.clave);
            });
            if (!titular) {
                card.appendChild(crearTextoFederacion("p", "federacion-cargo-sin-titular", "Sin titular vigente registrado"));
            } else {
                card.appendChild(crearTextoFederacion("strong", "", titular.nombre));
                if (titular.rut) card.appendChild(crearTextoFederacion("p", "", "RUT: " + titular.rut));
                if (titular.correo) card.appendChild(crearTextoFederacion("p", "", "Correo: " + titular.correo));
                card.appendChild(crearTextoFederacion("small", "", "Vigencia: " + (titular.vigente_desde || "sin fecha inicial") + " – " + (titular.vigente_hasta || "vigente")));
            }
            panel.appendChild(card);
        });
        estado.remove();
        detalle.appendChild(panel);
    } catch (e) {
        estado.textContent = "No se pudo consultar la directiva. " + (e.message || e); estado.style.color = "#a12626";
    }
}

async function abrirFichaSocioDesdeFederacion(sindicato, socio, contenedor, botonOrigen) {
    const c = NEOMEC.contextoActivo;
    cerrarFichaSocioFederativaActual();
    const solicitudActual = ++solicitudFichaFederativa;
    if (!c || c.tipo !== "FEDERACION" || !puedeAdministrarCentroFederacion(c.cargo)) {
        contenedor.appendChild(crearTextoFederacion("p", "access-message", "Acceso reservado a directores vigentes de la Federación.")); return;
    }
    if (!socio || !socio.rut || !socio.afiliacion_id) {
        contenedor.appendChild(crearTextoFederacion("p", "access-message", "No se puede abrir la ficha: falta el RUT o el identificador de afiliación.")); return;
    }
    socioRestaurarFichaEditor(); socioFichaActual = null;
    const editor = socioCrearEditorFichaListado(contenedor); contenedor.appendChild(editor); editor.classList.remove("hidden");
    contenedorFichaSocioFederativaActual = contenedor;
    const controles = socioAsegurarControlesFicha(editor);
    const status = controles.status;
    status.textContent = "Consultando la ficha completa en el registro original del sindicato…";
    try {
        const { data, error } = await supabaseClient.rpc("neomec_buscar_persona_socio_federacion", {
            p_federacion_id: c.entidadId, p_sindicato_id: sindicato.id, p_rut: socio.rut
        });
        if (solicitudActual !== solicitudFichaFederativa) return;
        if (error) throw error;
        if (!data || !data.encontrada || !data.afiliacion) throw new Error("No se encontró una ficha de afiliación para este socio.");
        await socioAbrirFichaSocio(data, socio.afiliacion_id, { datos_extra: data.datos_extra || socio.datos || {} }, editor, ++socioFichaSolicitud);
        if (solicitudActual !== solicitudFichaFederativa) return;
        const cerrar = document.createElement("button"); cerrar.type = "button"; cerrar.className = "secondary-button"; cerrar.textContent = "Cerrar ficha"; cerrar.dataset.federacionClose = "true";
        cerrar.addEventListener("click", function(){
            cerrarFichaSocioFederativaActual();
            if (botonOrigen) botonOrigen.setAttribute("aria-expanded", "false");
        });
        contenedor.appendChild(cerrar);
    } catch (e) { if (status) status.textContent = "No se pudo abrir la ficha completa. " + (e.message || e); }
}

async function consultarSociosSindicatoFederacion(sindicato, detalle) {
    const c = NEOMEC.contextoActivo;
    cerrarFichaSocioFederativaActual();
    detalle.replaceChildren(crearTextoFederacion("h3", "", "Socios de " + sindicato.nombre));
    const estado = crearTextoFederacion("p", "access-message", "Consultando fichas de socios…");
    estado.setAttribute("role", "status"); estado.setAttribute("aria-live", "polite");
    const listado = document.createElement("div"); listado.className = "federacion-socios-lista";
    detalle.append(estado, listado);
    try {
        const { data, error } = await supabaseClient.rpc("neomec_listar_socios_sindicato_federacion", {
            p_federacion_id: c.entidadId, p_sindicato_id: sindicato.id
        });
        if (error) throw error;
        const filas = data && Array.isArray(data.listado) ? data.listado : [];
        estado.textContent = filas.length ? "Registros consultados: " + filas.length : "Este sindicato no tiene socios registrados.";
        let botonSeleccionado = null;
        filas.forEach(function(persona) {
            const item = document.createElement("article"); item.className = "federacion-persona-item federacion-socio-item";
            const nombre = document.createElement("button"); nombre.type = "button"; nombre.className = "federacion-socio-nombre";
            nombre.textContent = persona.nombre || "Nombre no informado";
            nombre.setAttribute("aria-expanded", "false");
            const rut = crearTextoFederacion("span", "federacion-socio-rut", "RUT: " + (persona.rut || "No informado"));
            const fichaSeleccionada = document.createElement("section");
            fichaSeleccionada.className = "federacion-socio-ficha-seleccionada";
            fichaSeleccionada.setAttribute("aria-live", "polite");
            nombre.addEventListener("click", function(){
                if (botonSeleccionado === nombre) {
                    cerrarFichaSocioFederativaActual();
                    fichaSeleccionada.replaceChildren();
                    item.classList.remove("federacion-socio-item-abierto");
                    nombre.setAttribute("aria-expanded", "false");
                    botonSeleccionado = null;
                    return;
                }
                if (botonSeleccionado) {
                    botonSeleccionado.setAttribute("aria-expanded", "false");
                    const itemAnterior = botonSeleccionado.closest(".federacion-socio-item");
                    if (itemAnterior) itemAnterior.classList.remove("federacion-socio-item-abierto");
                }
                cerrarFichaSocioFederativaActual();
                fichaSeleccionada.replaceChildren();
                botonSeleccionado = nombre;
                item.classList.add("federacion-socio-item-abierto");
                nombre.setAttribute("aria-expanded", "true");
                abrirFichaSocioDesdeFederacion(sindicato, persona, fichaSeleccionada, nombre);
            });
            item.append(nombre, rut, fichaSeleccionada);
            listado.appendChild(item);
        });
    } catch (e) {
        estado.textContent = "No se pudieron consultar las fichas de socios. " + (e.message || e);
        estado.style.color = "#a12626";
    }
}

async function consultarSindicatoDeFederacion(rsu) {
    const c = NEOMEC.contextoActivo;
    if (!c || c.tipo !== "FEDERACION") throw new Error("Selecciona el contexto de una Federación.");
    if (!String(rsu || "").trim()) throw new Error("Ingresa el RSU del sindicato.");
    // La búsqueda y la afiliación se ejecutan mediante RPC con autorización federal en Supabase.
    const { data, error } = await supabaseClient.rpc("neomec_buscar_sindicato_para_federacion", {
        p_federacion_id: c.entidadId,
        p_rsu: String(rsu).trim()
    });
    if (error) throw error;
    return data || {};
}
function mostrarResultadoSindicatoFederacion(data, targetId) {
    const sindicato = data.sindicato || (data.sindicato_id ? { id: data.sindicato_id, nombre: data.nombre, rsu: data.rsu } : null);
    if (!sindicato || !sindicato.id) {
        if (targetId === "federacionSindicatoAffiliationDetails") {
            const details = document.getElementById(targetId);
            details.replaceChildren(); details.classList.add("hidden");
            sindicatoFederacionConsultado = null;
            document.getElementById("federacionSindicatoAffiliateButton").disabled = true;
        }
        return { sindicato: null, yaAfiliado: false };
    }
    const yaAfiliado = Boolean(data.ya_es_socio || data.ya_afiliado || data.afiliacion_activa);
    if (targetId === "federacionSindicatoAffiliationDetails") {
        const details = document.getElementById(targetId);
        details.replaceChildren();
        [["Sindicato", sindicato.nombre || "Nombre no informado"], ["RSU", sindicato.rsu || "RSU no informado"], ["Estado en esta Federación", yaAfiliado ? "Ya está afiliado" : "No está afiliado; puede incorporarse"]].forEach(([label, value]) => {
            const item = document.createElement("div"); item.className = "review-item";
            const l = document.createElement("span"); l.className = "review-label"; l.textContent = label;
            const v = document.createElement("span"); v.className = "review-value"; v.textContent = value;
            item.append(l, v); details.appendChild(item);
        });
        details.classList.remove("hidden");
        sindicatoFederacionConsultado = yaAfiliado ? null : { id: sindicato.id, nombre: sindicato.nombre || "Sindicato", rsu: sindicato.rsu || "" };
        sindicatoFederacionYaAfiliado = yaAfiliado;
        document.getElementById("federacionSindicatoAffiliateButton").disabled = yaAfiliado;
    }
    return { sindicato, yaAfiliado };
}
async function verificarSindicatoParaAfiliacionFederacion() {
    const rsu = document.getElementById("federacionSindicatoRsu").value.trim();
    const b = document.getElementById("federacionSindicatoVerifyButton");
    if (!rsu) { mensajeFederacionSocios("federacionSindicatoAffiliationMessage", "Ingresa el RSU del sindicato.", true); return; }
    b.disabled = true; reiniciarConsultaSindicatoFederacion();
    mensajeFederacionSocios("federacionSindicatoAffiliationMessage", "Verificando sindicato en el registro general de NEOMEC...");
    try {
        const data = await consultarSindicatoDeFederacion(rsu);
        const resultado = mostrarResultadoSindicatoFederacion(data, "federacionSindicatoAffiliationDetails");
        if (!resultado.sindicato) mensajeFederacionSocios("federacionSindicatoAffiliationMessage", "No existe un sindicato registrado con ese RSU. Primero debe registrarse como sindicato en NEOMEC.", true);
        else if (resultado.yaAfiliado) mensajeFederacionSocios("federacionSindicatoAffiliationMessage", "Este sindicato ya está afiliado a esta Federación. No se puede duplicar la afiliación.");
        else mensajeFederacionSocios("federacionSindicatoAffiliationMessage", "Sindicato identificado. Puedes incorporarlo a esta Federación sin crear otro registro de sindicato.");
    } catch (e) {
        mensajeFederacionSocios("federacionSindicatoAffiliationMessage", "No se pudo verificar el sindicato en el registro federativo. Detalle: " + (e.message || e), true);
    } finally { b.disabled = false; }
}
async function afiliarSindicatoAFederacion() {
    const c = NEOMEC.contextoActivo;
    if (!c || c.tipo !== "FEDERACION" || !sindicatoFederacionConsultado || sindicatoFederacionYaAfiliado) {
        mensajeFederacionSocios("federacionSindicatoAffiliationMessage", "Primero verifica un sindicato no afiliado en esta Federación.", true); return;
    }
    const b = document.getElementById("federacionSindicatoAffiliateButton"); b.disabled = true;
    mensajeFederacionSocios("federacionSindicatoAffiliationMessage", "Registrando la afiliación federativa...");
    try {
        const { data, error } = await supabaseClient.rpc("neomec_afiliar_sindicato_federacion", {
            p_federacion_id: c.entidadId,
            p_sindicato_id: sindicatoFederacionConsultado.id
        });
        if (error) throw error;
        sindicatoFederacionYaAfiliado = true;
        b.disabled = true;
        b.textContent = "Afiliación registrada";
        const estado = document.querySelector("#federacionSindicatoAffiliationDetails .review-item:last-child .review-value");
        if (estado) estado.textContent = "Afiliado a esta Federación";
        const confirmacion = document.getElementById("federacionSindicatoAffiliationSuccess");
        const textoConfirmacion = confirmacion.querySelector("strong");
        const parrafoConfirmacion = confirmacion.querySelector("p");
        if (data && data.ya_existia) {
            textoConfirmacion.textContent = "El sindicato ya estaba afiliado.";
            parrafoConfirmacion.textContent = "No se creó una afiliación duplicada. Puedes aceptar para volver a las opciones.";
        } else {
            textoConfirmacion.textContent = "¡Afiliación registrada correctamente!";
            parrafoConfirmacion.textContent = "El sindicato quedó incorporado a esta Federación. Sus datos y sus afiliaciones en otras federaciones no se modificaron.";
        }
        confirmacion.classList.remove("hidden");
        mensajeFederacionSocios("federacionSindicatoAffiliationMessage", "");
    } catch (e) {
        b.disabled = false;
        mensajeFederacionSocios("federacionSindicatoAffiliationMessage", "No se registró la afiliación. Supabase rechazó la operación o no pudo completarla. Detalle: " + (e.message || e), true);
    }
}

function mensajeSocio(texto, error = false) {
    const el = document.getElementById("socioMessage");
    if (el) { el.textContent = texto; el.style.color = error ? "#a12626" : ""; }
}
function mensajeBusquedaSocio(texto, error = false) {
    const el = document.getElementById("socioSearchMessage");
    if (el) { el.textContent = texto; el.style.color = error ? "#a12626" : ""; }
}
function fechaLocalISO() {
    const ahora = new Date();
    const zonaLocal = new Date(ahora.getTime() - ahora.getTimezoneOffset() * 60000);
    return zonaLocal.toISOString().slice(0, 10);
}
function fechaISOaTexto(valor) {
    const m = String(valor || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[3]}-${m[2]}-${m[1]}` : (valor || "");
}
function fechaTextoAISO(valor) {
    const v = String(valor || "").trim();
    if (!v) return null;
    let m = v.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
    if (m) {
        const d = Number(m[1]), mo = Number(m[2]), y = Number(m[3]);
        const dt = new Date(Date.UTC(y, mo - 1, d));
        if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
        return `${String(y).padStart(4,'0')}-${String(mo).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    }
    m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return v;
    return null;
}
function limpiarDatosPersonaSocio() {
    ["socioNombre", "socioGenero", "socioCorreo", "socioTelefono"].forEach(id => {
        const campo = document.getElementById(id); if (campo) campo.value = "";
    });
}
function cambiarVistaSocios(vista) {
    const ids = { menu:"socioMainMenu", base:"socioBaseMenu", importar:"socioImportPanel", historial:"socioHistorialPanel", configurar:"socioConfigPanel", visualizar:"socioDatabasePanel", analizar:"socioPivotPanel", buscar:"socioSearchPanel", listado:"socioListPanel", nuevo:"socioForm" };
    Object.entries(ids).forEach(([clave,id]) => { const el=document.getElementById(id); if(el) el.classList.toggle("hidden", clave!==vista); });
    const legacy=document.getElementById("socioStartOptions"); if(legacy) legacy.classList.add("hidden");
    document.getElementById("socioOptionsBackButton").classList.toggle("hidden", vista !== "nuevo");
}
// Importación de planillas: lectura local, vista previa e incorporación transaccional en Supabase.
let socioImportWorkbook = null;
let socioImportRows = [];
let socioPlanillaImportadaActual = null;
let socioImportHeaders = [];
let socioFichaActual = null;
let socioFichaSolicitud = 0;
let socioFichaEditorSequence = 0;
function socioImportNormalizar(v) {
    return String(v == null ? "" : v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}
function socioImportMensaje(mensaje, error=false) {
    const el=document.getElementById("socioImportStatus"); if(!el)return;
    el.textContent=mensaje; el.classList.toggle("is-error",!!error);
}
function socioImportLimpiarRevision(){
    document.getElementById("socioImportReview").classList.add("hidden");
    document.getElementById("socioImportSummary").replaceChildren();
    document.getElementById("socioImportPreviewHead").replaceChildren();
    document.getElementById("socioImportPreviewBody").replaceChildren();
    const commit=document.getElementById("socioImportCommit");if(commit)commit.disabled=true;
    const status=document.getElementById("socioImportCommitStatus");if(status)status.textContent="Revisa la vista previa antes de incorporar los registros.";
}
function socioImportPrepararLibro(workbook){
    socioImportWorkbook=workbook;
    const select=document.getElementById("socioImportSheet"); select.replaceChildren();
    workbook.SheetNames.forEach(nombre=>{const o=document.createElement("option");o.value=nombre;o.textContent=nombre;select.appendChild(o);});
    select.disabled=!workbook.SheetNames.length;
    document.getElementById("socioImportRead").disabled=!workbook.SheetNames.length;
    socioImportMensaje(workbook.SheetNames.length?`Archivo leído. Contiene ${workbook.SheetNames.length} hoja(s). Selecciona una y presiona «Leer planilla».`:"El archivo no contiene hojas de cálculo.",!workbook.SheetNames.length);
}
function socioImportParsearCSV(texto){
    const primera=(texto.split(/\r?\n/,1)[0]||"");
    const candidatos=[";",",","\t"];let delimitador=",",max=-1;
    candidatos.forEach(d=>{const n=primera.split(d).length;if(n>max){max=n;delimitador=d;}});
    const filas=[];let fila=[],valor="",comillas=false;
    for(let i=0;i<texto.length;i++){const ch=texto[i],next=texto[i+1];
        if(ch==='"'&&comillas&&next==='"'){valor+='"';i++;}
        else if(ch==='"'){comillas=!comillas;}
        else if(ch===delimitador&&!comillas){fila.push(valor);valor="";}
        else if((ch==='\n'||ch==='\r')&&!comillas){if(ch==='\r'&&next==='\n')i++;fila.push(valor);valor="";if(fila.some(v=>String(v).trim()!==""))filas.push(fila);fila=[];}
        else valor+=ch;
    }
    fila.push(valor);if(fila.some(v=>String(v).trim()!==""))filas.push(fila);return filas;
}

async function socioImportSeleccionarArchivo(file){
    socioImportWorkbook=null; socioImportRows=[]; socioImportHeaders=[]; socioImportLimpiarRevision();
    const read=document.getElementById("socioImportRead"), sheet=document.getElementById("socioImportSheet");
    read.disabled=true;sheet.disabled=true;sheet.replaceChildren();
    if(!file){socioImportMensaje("Selecciona un archivo Excel o CSV.");return;}
    if(file.size>25*1024*1024){socioImportMensaje("El archivo supera el máximo permitido de 25 MB.",true);return;}
    if(!/\.(xlsx|xls|xlsm|ods|csv)$/i.test(file.name)){socioImportMensaje("Formato no compatible. Utiliza Excel (.xlsx, .xls, .xlsm, .ods) o CSV.",true);return;}
    socioImportMensaje("Leyendo archivo…");
    try{
        if(!window.XLSX&&/\.csv$/i.test(file.name)){
            const filas=socioImportParsearCSV(await file.text());
            socioImportWorkbook={SheetNames:["CSV"],Sheets:{CSV:filas}};socioImportPrepararLibro(socioImportWorkbook);return;
        }
        if(!window.XLSX){socioImportMensaje("No se pudo cargar el lector de Excel. Comprueba la conexión e inténtalo nuevamente. También puedes guardar la hoja como CSV.",true);return;}
        const data=await file.arrayBuffer();const wb=XLSX.read(data,{type:"array",cellDates:true});socioImportPrepararLibro(wb);
    }catch(e){socioImportMensaje("No fue posible abrir el archivo. Verifica que no esté dañado o protegido.",true);}
}
function socioImportLeerHoja(){
    if(!socioImportWorkbook)return;
    const nombre=document.getElementById("socioImportSheet").value, ws=socioImportWorkbook.Sheets[nombre];
    if(!ws){socioImportMensaje("No se encontró la hoja seleccionada.",true);return;}
    const matriz=Array.isArray(ws)?ws.map(r=>r.slice()):XLSX.utils.sheet_to_json(ws,{header:1,defval:"",raw:false,blankrows:true});
    if(!matriz.length){socioImportMensaje("La hoja está vacía.",true);socioImportLimpiarRevision();return;}
    const encabezados=(matriz.shift()||[]).map(v=>String(v==null?"":v));
    if(!encabezados.length){socioImportMensaje("No se detectaron columnas en la hoja seleccionada.",true);return;}
    // No se exige renombrar columnas: los encabezados vacíos o repetidos se
    // conservan tal como vienen en Excel y el servidor asigna una etiqueta visual.
    if(encabezados.some(h=>h.length>500)){socioImportMensaje("Cada encabezado admite hasta 500 caracteres. Acorta los nombres que superen ese límite.",true);return;}
    socioImportHeaders=encabezados;
    socioImportRows=matriz.map(row=>encabezados.map((_,i)=>row[i]===undefined?"":row[i]));
    socioImportRenderizarRevision();
}
function socioImportRenderizarRevision(){
    document.getElementById("socioImportReview").classList.remove("hidden");
    const head=document.getElementById("socioImportPreviewHead"),body=document.getElementById("socioImportPreviewBody");head.replaceChildren();body.replaceChildren();
    const tr=document.createElement("tr");socioImportHeaders.forEach(h=>{const th=document.createElement("th");th.textContent=h;tr.appendChild(th);});head.appendChild(tr);
    socioImportRows.slice(0,15).forEach(row=>{const r=document.createElement("tr");row.forEach(v=>{const td=document.createElement("td");td.textContent=String(v==null?"":v);r.appendChild(td);});body.appendChild(r);});
    socioImportActualizarResumen();
}
function socioImportActualizarResumen(){
    const vacias=socioImportRows.filter(row=>row.every(v=>String(v==null?"":v).trim()==="")).length;
    const box=document.getElementById("socioImportSummary");box.replaceChildren();
    [`${socioImportRows.length} fila(s) de datos detectadas.`,`${socioImportHeaders.length} columna(s) detectadas.`,`${socioImportRows.length-vacias} fila(s) con contenido.`,`${vacias} fila(s) vacía(s).`,`Se muestran hasta 15 filas como vista previa.`].forEach(t=>{const p=document.createElement("p");p.textContent=t;box.appendChild(p);});
    const commit=document.getElementById("socioImportCommit");
    if(commit)commit.disabled=!socioImportRows.some(row=>row.some(v=>String(v==null?"":v).trim()!==""));
}






async function socioImportProcesarId(importacionId, statusEl, btn){
 const c=NEOMEC.contextoActivo;
 if(!c||c.tipo!=="SINDICATO"||normalizarCargoSindical(c.cargo)!=="SECRETARIO")throw new Error("Solo la Secretaría vigente puede incorporar una planilla.");
 if(!importacionId)throw new Error("No se identificó la importación guardada.");
 if(btn)btn.disabled=true;
 if(statusEl)statusEl.textContent="Procesando registros, reconociendo RUT y completando fichas…";
 try{
  const result=await supabaseClient.rpc("neomec_procesar_importacion_socios_guardada",{p_importacion_id:importacionId});
  if(result.error)throw result.error;
  const d=result.data||{};
  // La importación puede incorporar columnas nuevas al catálogo del sindicato.
  try{const cfg=await socioLeerConfigSupabase();socioDescubrirCampos(cfg);}catch(e){console.warn("No se pudo refrescar el catálogo de columnas después de importar:",e);}
  const filas=Number(d.filas_incorporadas)||0;
  const nuevas=Number(d.afiliaciones_nuevas)||0;
  const existentes=Number(d.afiliaciones_existentes??d.filas_ya_existentes)||0;
  const pendientes=Number(d.filas_pendientes_vinculacion)||0;
  const ok=filas>0||nuevas>0||existentes>0;
  const msg=`Proceso terminado: ${filas} filas incorporadas a la base de cálculo; ${nuevas} afiliaciones nuevas; ${existentes} afiliaciones existentes reutilizadas; ${pendientes} filas pendientes de vinculación; ${d.filas_con_error??0} errores. Total recibido: ${d.filas_recibidas??0}.`;
  if(statusEl)statusEl.textContent=msg;
  if(d.filas_con_error>0){
   const detalle=(d.errores||[]).slice(0,5).map(x=>`Fila ${x.fila}: ${x.error}`).join(" · ");
   if(statusEl)statusEl.textContent+=detalle?` Detalles: ${detalle}`:"";
  }
  if(ok){
   const p=await supabaseClient.rpc("neomec_obtener_ultima_planilla_socios",{p_sindicato_id:c.entidadId});
   if(!p.error)socioPlanillaImportadaActual=p.data||null;
   try{await consultarListadoSocios();}catch(refreshError){console.warn("La planilla se procesó, pero el listado requiere actualización manual:",refreshError);}
  }
  return d;
 }finally{if(btn)btn.disabled=false;}
}
async function socioImportCargarPendiente(){
 const c=NEOMEC.contextoActivo,box=document.getElementById("socioImportPendingBox"),info=document.getElementById("socioImportPendingInfo"),btn=document.getElementById("socioImportPendingProcess"),status=document.getElementById("socioImportPendingStatus");
 if(!box||!c||c.tipo!=="SINDICATO"||normalizarCargoSindical(c.cargo)!=="SECRETARIO")return;
 box.classList.add("hidden"); if(status)status.textContent="";
 try{
  const r=await supabaseClient.rpc("neomec_obtener_ultima_planilla_socios",{p_sindicato_id:c.entidadId});if(r.error)throw r.error;
  const d=r.data||{};
  if(d.importacion_id&&d.estado!=="procesada"){
   box.classList.remove("hidden");
   if(info)info.textContent=`${d.nombre_archivo||"Planilla guardada"}: ${Array.isArray(d.filas)?d.filas.length:0} filas y ${Array.isArray(d.encabezados)?d.encabezados.length:0} columnas. No necesitas volver a cargar el Excel.`;
   btn.dataset.importacionId=d.importacion_id;
  }
 }catch(e){if(status)status.textContent="No se pudo consultar la planilla pendiente: "+(e.message||e);}
}
async function socioImportProcesarPendiente(){
 const btn=document.getElementById("socioImportPendingProcess"),status=document.getElementById("socioImportPendingStatus"),id=btn?.dataset.importacionId;
 if(!id)return;
 if(!window.confirm("NEOMEC procesará la planilla que ya está guardada. Creará las afiliaciones que falten, reconocerá a los socios existentes por RUT y completará sus antecedentes sin reemplazar datos existentes con celdas vacías. ¿Continuar?"))return;
 try{await socioImportProcesarId(id,status,btn);await socioImportCargarPendiente();if(typeof consultarListadoSocios==="function")await consultarListadoSocios();}
 catch(e){if(status)status.textContent="No se pudo completar la incorporación: "+(e.message||e);}
}

async function socioImportIncorporar(){
 const c=NEOMEC.contextoActivo,btn=document.getElementById("socioImportCommit"),status=document.getElementById("socioImportCommitStatus");
 if(!c||c.tipo!=="SINDICATO"||normalizarCargoSindical(c.cargo)!=="SECRETARIO"){status.textContent="Solo la Secretaría vigente puede incorporar una planilla.";return;}
 if(!socioImportHeaders.length||!socioImportRows.length){status.textContent="Primero lee una hoja de cálculo con encabezados y filas.";return;}
 const filas=socioImportRows.filter(row=>row.some(v=>String(v??"").trim()!==""));
 if(!filas.length){status.textContent="La planilla no contiene filas con datos para incorporar.";return;}
 if(!window.confirm(`Esta carga reemplazará las filas vigentes de la base de cálculo del sindicato. Se incorporarán ${filas.length} filas y ${socioImportHeaders.length} columnas, conservando los encabezados y valores originales. Supabase generará o verificará el respaldo mensual antes del reemplazo. Si reconoce una columna RUT/RUN y una columna de nombre, creará o reutilizará las personas y afiliaciones correspondientes. Las filas sin identidad verificable también se conservarán en la base de cálculo y quedarán pendientes de vinculación.

¿Continuar?`))return;
 btn.disabled=true;status.style.color="";status.textContent="Asegurando el respaldo mensual y preparando la nueva base sindical…";
 try{
  const archivo=document.getElementById("socioImportFile").files?.[0]?.name||null;
  const {data,error}=await supabaseClient.rpc("neomec_importar_planilla_socios_flexible",{
   p_sindicato_id:c.entidadId,p_nombre_archivo:archivo,p_encabezados:socioImportHeaders,p_filas:filas
  });
  if(error)throw error;
  if(!data?.ok)throw new Error(data?.mensaje||"Supabase no confirmó la importación.");
  const cfg=await socioLeerConfigSupabase();
  socioDescubrirCampos(cfg);
  status.textContent=`Importación terminada: ${data.filas_incorporadas??filas.length} filas incorporadas; ${data.afiliaciones_nuevas??0} afiliaciones nuevas; ${data.afiliaciones_existentes??0} afiliaciones ya existentes; ${data.filas_pendientes_vinculacion??0} filas pendientes de vinculación; ${data.columnas_guardadas??socioImportHeaders.length} columnas conservadas.`;
  socioImportMensaje("Planilla incorporada a la base sindical. Se conservaron sus columnas y valores originales.");
  await socioAbrirBaseDatos();
  try{await consultarListadoSocios();}catch(refreshError){console.warn("La importación terminó, pero el listado requiere actualización manual:",refreshError);}
 }catch(e){status.textContent="No se completó la importación. No se mostrará confirmación hasta que Supabase registre todas las filas. Detalle: "+(e.message||e);status.style.color="#a12626";}
 finally{btn.disabled=false;}
}

async function socioEliminarBaseCalculo(){
 const c=NEOMEC.contextoActivo;
 if(!c||c.tipo!=="SINDICATO"||normalizarCargoSindical(c.cargo)!=="SECRETARIO"){
  establecerMensaje("contextMessage","Solo la Secretaría vigente puede eliminar la base de datos de socios.");return;
 }
 const ok=window.confirm("ATENCIÓN: se eliminará la base de datos de socios de ESTE sindicato: registros importados, afiliaciones sindicales, historiales de afiliación y laborales, datos complementarios, importaciones y configuración de columnas. Las personas que tengan vínculos con reuniones, comunicaciones, cuentas u otros módulos se conservarán para no dañar esos antecedentes ni afectar a otros sindicatos. Supabase guardará un respaldo recuperable antes de borrar. Esta operación no se puede deshacer desde esta pantalla. ¿Continuar?");
 if(!ok)return;
 const btn=document.getElementById("socioBaseEliminar");
 if(btn)btn.disabled=true;
 try{
  const {data,error}=await supabaseClient.rpc("neomec_eliminar_base_calculo_socios",{p_sindicato_id:c.entidadId});
  if(error)throw error;
  if(!data||data.ok!==true)throw new Error(data?.mensaje||"Supabase no confirmó la eliminación integral.");
  alert(`Base de datos de socios eliminada para este sindicato. Registros: ${data.registros_eliminados??0}. Afiliaciones: ${data.afiliaciones_eliminadas??0}. Historiales: ${data.historiales_eliminados??0}. Datos complementarios: ${data.datos_extra_eliminados??0}. Respaldo recuperable: ${data.respaldo_id||"registrado"}. Las identidades vinculadas a otros módulos se conservaron.`);
  await socioAbrirBaseDatos();
 }catch(e){alert("No se pudo eliminar la base de datos. Supabase no confirmó la operación: "+(e.message||e));}
 finally{if(btn)btn.disabled=false;}
}

async function socioRestaurarBaseCalculo(){
 const c=NEOMEC.contextoActivo;
 if(!c||c.tipo!=="SINDICATO"||normalizarCargoSindical(c.cargo)!=="SECRETARIO")return;
 const respaldoId=window.prompt("Ingresa el código de respaldo que se mostró al vaciar la base de cálculo:");
 if(!respaldoId||!respaldoId.trim())return;
 const btn=document.getElementById("socioBaseRestaurar");if(btn)btn.disabled=true;
 try{
  const {data,error}=await supabaseClient.rpc("neomec_restaurar_base_calculo_socios",{p_sindicato_id:c.entidadId,p_respaldo_id:respaldoId.trim()});
  if(error)throw error;
  if(!data||data.ok!==true)throw new Error(data?.mensaje||"Supabase no confirmó la restauración.");
  alert(`Base de cálculo restaurada. Filas: ${data.registros_restaurados??0}. Importaciones: ${data.importaciones_restauradas??0}. Las afiliaciones actuales no fueron modificadas.`);
  await socioAbrirBaseDatos();
 }catch(e){alert("No se pudo restaurar la base de cálculo. No se mezclaron datos: "+(e.message||e));}
 finally{if(btn)btn.disabled=false;}
}

function reiniciarFormularioSocio() {
    document.getElementById("socioForm").reset();
    document.getElementById("socioStep1").classList.remove("hidden");
    document.getElementById("socioStep2").classList.add("hidden");
    document.getElementById("guardarSocioButton").disabled = false;
    document.getElementById("socioContinueButton").disabled = true;
    rutSocioConsultado = ""; socioYaActivo = false; socioEmpresaContexto = "";
    document.getElementById("socioEmpresa").value = "";
    mensajeSocio("");
}
function abrirRegistroSocios() {
    const c = NEOMEC.contextoActivo;
    const cargo = normalizarCargoSindical(c && c.cargo);
    if (!c || c.tipo !== "SINDICATO" || !["PRESIDENTE","SECRETARIO","TESORERO"].includes(cargo)) {
        establecerMensaje("contextMessage", "Acceso disponible solo para presidente, secretario o tesorero del sindicato activo."); return;
    }
    const esSecretario = cargo === "SECRETARIO";
    const esPresidencia = ["PRESIDENTE", "PRESIDENTA"].includes(cargo);
    document.getElementById("socioOpenConfig")?.classList.toggle("hidden",!esSecretario);
    document.getElementById("socioOpenPivot")?.classList.toggle("hidden",!(esSecretario||cargo==="PRESIDENTE"||cargo==="PRESIDENTA"));
    document.getElementById("socioBaseImportar").classList.toggle("hidden",!esSecretario);
    document.getElementById("socioBaseConfigurar").classList.add("hidden");
    document.getElementById("socioBaseEliminar")?.classList.toggle("hidden",!esSecretario);
    document.getElementById("socioBaseRestaurar")?.classList.toggle("hidden",!esSecretario);
    const analisisBase=document.getElementById("socioBaseAnalizar"); if(analisisBase) analisisBase.classList.add("hidden");
    ["socioPivotDeleteBase","socioPivotRestoreBase"].forEach(id=>{const b=document.getElementById(id);if(b)b.classList.toggle("hidden",!esSecretario);});
    document.getElementById("socioChooseSearchButton").classList.toggle("hidden", !esSecretario);
    document.getElementById("socioChooseNewButton").classList.toggle("hidden", !(esSecretario || esPresidencia));
    document.getElementById("socioOpenNuevo").classList.toggle("hidden", !(esSecretario || esPresidencia));
    document.getElementById("socioOpenConsulta").classList.remove("hidden");
    document.getElementById("socioOpenHistorial").classList.toggle("hidden", !esSecretario);
    reiniciarFormularioSocio();
    document.getElementById("socioBusquedaRut").value = "";
    mensajeBusquedaSocio("");
    cambiarVistaSocios("menu");
    mostrarPantalla("sociosCard");
}
async function consultarPersonaPorRut(rut, mostrarMensaje) {
    const c = NEOMEC.contextoActivo;
    if (!rut || !c || c.tipo !== "SINDICATO") throw new Error("Ingresa un RUT y selecciona el contexto sindical.");
    const {data,error}=await supabaseClient.rpc("neomec_buscar_persona_socio",{p_sindicato_id:c.entidadId,p_rut:rut});
    if(error) throw error;
    return data || {};
}
async function buscarSocioPorRut() {
    const rut = document.getElementById("socioRut").value.trim();
    if (!rut) { mensajeSocio("Ingresa el RUT antes de verificar.", true); return; }
    const b = document.getElementById("buscarSocioRutButton"); b.disabled = true;
    rutSocioConsultado = ""; socioYaActivo = false;
    document.getElementById("socioStep2").classList.add("hidden");
    document.getElementById("socioContinueButton").disabled = true;
    mensajeSocio("Verificando RUT en este sindicato...");
    try {
        const data = await consultarPersonaPorRut(rut);
        const p = data.persona || (data.id ? data : null);
        rutSocioConsultado = normalizarRutSocio(rut);
        socioEmpresaContexto = data.empresa_empleadora || "";
        document.getElementById("socioEmpresa").value = socioEmpresaContexto || "Empresa empleadora no registrada para este sindicato";
        if (p && p.id) {
            document.getElementById("socioNombre").value=p.nombre||"";
            document.getElementById("socioGenero").value=p.genero||"";
            document.getElementById("socioCorreo").value=p.correo||"";
            document.getElementById("socioTelefono").value=p.telefono||"";
            const a=data.afiliacion||{}, l=data.antecedentes_laborales||{};
            if(a.fecha_ingreso) document.getElementById("socioFechaIngreso").value=fechaISOaTexto(a.fecha_ingreso);
            [["socioCentro","centro_trabajo"],["socioCargoLaboral","cargo_funcion"],["socioDepartamento","departamento"],["socioFechaInicioLaboral","fecha_inicio_laboral"],["socioContrato","tipo_contrato"],["socioJornada","jornada"]].forEach(([id,key])=>{if(l[key]!==null&&l[key]!==undefined) document.getElementById(id).value= id==="socioFechaInicioLaboral" ? fechaISOaTexto(l[key]) : String(l[key]);});
            if(data.ya_es_socio) {
                socioYaActivo=true;
                document.getElementById("socioContinueButton").disabled=true;
                mensajeSocio("Esta persona ya está inscrita en este sindicato. No se puede duplicar su afiliación.",true);
            } else {
                document.getElementById("socioContinueButton").disabled=false;
                mensajeSocio("Persona encontrada. No está inscrita en este sindicato; se reutilizarán sus datos personales.");
            }
        } else {
            limpiarDatosPersonaSocio();
            document.getElementById("socioContinueButton").disabled=false;
            mensajeSocio("RUT verificado: no existe una persona con este RUT. Completa sus datos para registrarla.");
        }
    } catch(e) { rutSocioConsultado=""; mensajeSocio("No se pudo verificar el RUT. Detalle: "+(e.message||e),true); }
    finally { b.disabled=false; }
}
// La ficha se construye desde una vista lógica de la BASE DE DATOS SINDICAL:
// valores de la afiliación + datos adicionales propios del sindicato. Las tablas
// físicas internas son un detalle de almacenamiento y no determinan las secciones.
const SOCIO_SECCIONES_FICHA = [
    {key:"afiliacion", label:"Afiliación"},
    {key:"antecedentes_laborales", label:"Antecedentes laborales"},
    {key:"beneficios", label:"Beneficios"},
    {key:"datos_personales", label:"Datos personales"},
    {key:"remuneraciones", label:"Remuneraciones"},
    {key:"otros", label:"Otros datos sindicales"}
];
const SOCIO_CAMPOS_BASE_SINDICAL = {
    afiliaci_n:{label:"Afiliación",seccion:"afiliacion"},
    fecha_ingreso:{label:"Fecha Ingreso Sindical",seccion:"afiliacion",tipo:"date"},
    cargo:{label:"Cargo",seccion:"antecedentes_laborales"},
    inicio_contrato:{label:"Inicio Contrato",seccion:"antecedentes_laborales",tipo:"date"},
    antig_edad:{label:"Antigüedad",seccion:"antecedentes_laborales",tipo:"number"},
    jornada:{label:"Jornada",seccion:"antecedentes_laborales"},
    departamento:{label:"Departamento",seccion:"antecedentes_laborales"},
    cargo_antiguo:{label:"Cargo Antiguo",seccion:"antecedentes_laborales"},
    excelencia_academica:{label:"Excelencia Academica",seccion:"beneficios"},
    bono_trabajao_nocturno:{label:"Bono Trabajao Nocturno",seccion:"beneficios"},
    beneficio_nacimiento:{label:"Beneficio Nacimiento",seccion:"beneficios"},
    beneficio_defuncion:{label:"Beneficio Defuncion",seccion:"beneficios"},
    bono_inventario:{label:"Bono Inventario",seccion:"beneficios"},
    neg_colectiva:{label:"Neg. Colectiva",seccion:"beneficios"},
    nombres_empleado:{label:"Nombre completo",seccion:"datos_personales",alias:"persona.nombre"},
    rut:{label:"RUT",seccion:"datos_personales",alias:"persona.rut"},
    nacimiento:{label:"Fecha Nacimiento",seccion:"datos_personales",tipo:"date"},
    edad:{label:"Edad",seccion:"datos_personales",tipo:"number"},
    genero:{label:"Genero",seccion:"datos_personales",alias:"persona.genero"},
    correo:{label:"Correo",seccion:"datos_personales",tipo:"email",alias:"persona.correo"},
    direccion:{label:"Direccion",seccion:"datos_personales"},
    comuna:{label:"Comuna",seccion:"datos_personales"},
    celular:{label:"Celular",seccion:"datos_personales",tipo:"tel",alias:"persona.telefono"},
    estado_civil:{label:"Estado Civil",seccion:"datos_personales"},
    salud:{label:"Salud",seccion:"datos_personales"},
    hijos:{label:"Hijos",seccion:"datos_personales",tipo:"number"},
    sueldo_base:{label:"Sueldo base",seccion:"remuneraciones"},
    bono_puntualidad:{label:"Bono Puntualidad",seccion:"remuneraciones"},
    s_convenido:{label:"Sueldo Convenido",seccion:"remuneraciones"},
    bono_asistencia:{label:"Bono Asistencia",seccion:"remuneraciones"},
    movilizacion:{label:"Movilizacion",seccion:"remuneraciones"},
    colacion:{label:"Colacion",seccion:"remuneraciones"},
    asignacion_caja:{label:"Asignacion Caja",seccion:"remuneraciones"},
    gratificacion:{label:"Gratificacion",seccion:"remuneraciones"},
    bono_brigasdista:{label:"Bono Brigasdista",seccion:"remuneraciones"},
    asignacion_familiar:{label:"Asignacion Familiar",seccion:"remuneraciones"},
    incentivo_confiabiliadad:{label:"Incentivo Confiabiliadad",seccion:"remuneraciones"},
    premio_cumpl_grupal_nps:{label:"Premio Cumpl. Grupal NPS",seccion:"remuneraciones"},
    premio_cumpl_grupal_ventas:{label:"Premio Cumpl. Grupal Ventas",seccion:"remuneraciones"},
    comision_connect:{label:"Comision Connect",seccion:"remuneraciones"},
    quiebre_stock:{label:"Quiebre Stock",seccion:"remuneraciones"},
    incentivo_produccion_cajas:{label:"Incentivo Produccion Cajas",seccion:"remuneraciones"},
    comision_efectiva:{label:"Comision Efectiva",seccion:"remuneraciones"},
    semnana_corrida:{label:"Semnana Corrida",seccion:"remuneraciones"},
    bono_click_and_collect:{label:"Bono Click and Collect",seccion:"remuneraciones"},
    incentivo_tienda_cd_sfs:{label:"Incentivo Tienda CD/SFS",seccion:"remuneraciones"},
    premion_venta_tienda:{label:"Premion Venta Tienda",seccion:"remuneraciones"},
    incentivo_selft_check_out:{label:"Incentivo Selft Check Out",seccion:"remuneraciones"},
    premio_click_and_collect:{label:"Premio Click and Collect",seccion:"remuneraciones"},
    premio_marca:{label:"Premio Marca",seccion:"remuneraciones"},
    comision_cyd:{label:"Comision CYD",seccion:"remuneraciones"}
};
const SOCIO_CAMPOS_TECNICOS = new Set([
    "id","sindicato_id","persona_id","afiliacion_id","dirigencia_id","dirigente_id",
    "created_at","updated_at","creado_en","actualizado_en","importacion_id"
]);
const SOCIO_CAMPOS_LEGACY_NO_FICHA = new Set();
function socioNormalizarSeccionFicha(value){
    const validas=new Set(SOCIO_SECCIONES_FICHA.map(x=>x.key));
    return validas.has(String(value||""))?String(value):"otros";
}
function socioSeccionLabelFicha(key){
    return SOCIO_SECCIONES_FICHA.find(x=>x.key===key)?.label||"Otros datos sindicales";
}
function socioEsCampoAntiguedadFicha(campo){
    const normalizar=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
    const key=normalizar(campo?.key),label=normalizar(campo?.label),origen=normalizar(campo?.encabezado_origen);
    return ["antiguedad","antigedad","antiguedad2","antigedad2","antigedadlaboral","antiguedadlaboral"].includes(key)
      || [label,origen].some(value=>value==="antiguedad"||value==="antiguedadlaboral");
}
function socioFormatoAntiguedadVisible(fechaInicio, fechaReferencia=new Date()){
    const iso=socioValorFechaFicha(fechaInicio);
    if(!iso)return "No informado";
    const match=iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if(!match)return "No informado";
    const inicio=new Date(Number(match[1]),Number(match[2])-1,Number(match[3]));
    if(inicio.getFullYear()!==Number(match[1])||inicio.getMonth()!==Number(match[2])-1||inicio.getDate()!==Number(match[3])||inicio>fechaReferencia)return "No informado";
    let years=fechaReferencia.getFullYear()-inicio.getFullYear();
    let months=fechaReferencia.getMonth()-inicio.getMonth();
    let days=fechaReferencia.getDate()-inicio.getDate();
    if(days<0){months--;const ultimoDiaMesAnterior=new Date(fechaReferencia.getFullYear(),fechaReferencia.getMonth(),0).getDate();days+=ultimoDiaMesAnterior;}
    if(months<0){years--;months+=12;}
    const plural=(n,one,many)=>`${n} ${n===1?one:many}`;
    return `${plural(years,"año","años")}, ${plural(months,"mes","meses")} y ${plural(days,"día","días")}`;
}
function socioValorFechaFicha(value){
    if(value===null||value===undefined||String(value).trim()==="")return "";
    const raw=String(value).trim();
    if(/^\d{4}-\d{2}-\d{2}$/.test(raw))return raw;
    if(typeof fechaTextoAISO==="function"){
        const parsed=fechaTextoAISO(raw);if(parsed)return parsed;
    }
    const m=raw.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})$/);
    if(!m)return "";
    const year=Number(m[3])<100?(Number(m[3])<=49?2000+Number(m[3]):1900+Number(m[3])):Number(m[3]);
    const day=Number(m[1]),month=Number(m[2]);
    const d=new Date(Date.UTC(year,month-1,day));
    return d.getUTCFullYear()===year&&d.getUTCMonth()===month-1&&d.getUTCDate()===day
      ? `${String(year).padStart(4,"0")}-${String(month).padStart(2,"0")}-${String(day).padStart(2,"0")}` : "";
}
function socioTipoPersistible(tipo){
    // La tabla admite exclusivamente estos cuatro valores. El tipo de control
    // HTML se deriva por separado y nunca se persiste como email/tel/currency.
    return ["text","number","date","boolean"].includes(String(tipo||"").toLowerCase())
      ? String(tipo).toLowerCase() : "text";
}
function socioTipoControlFicha(campo){
    const definido=SOCIO_CAMPOS_BASE_SINDICAL[campo.key]?.tipo;
    if(definido==="email"||definido==="tel")return definido;
    const tipo=socioTipoPersistible(campo.tipo);
    return tipo;
}
function socioConstruirCamposBaseSindical(configDB=[]){
    // El catálogo por sindicato define las columnas; los valores y el Excel nunca
    // deciden por sí solos si una columna existe.
    const porClave=new Map();
    (Array.isArray(configDB)?configDB:[]).forEach(row=>{
        const key=String(row?.campo_key||"").trim();
        if(!key||SOCIO_CAMPOS_TECNICOS.has(key)||SOCIO_CAMPOS_LEGACY_NO_FICHA.has(key)||row.activo===false)return;
        porClave.set(key,row);
    });
    const campos=[];
    porClave.forEach((prev,key)=>{
        const def=SOCIO_CAMPOS_BASE_SINDICAL[key]||{};
        const etiqueta=String(prev.etiqueta||"").trim();
        const origen=String(prev.encabezado_origen||"").trim();
        const etiquetaNoModificada=origen&&socioImportNormalizar(etiqueta)===socioImportNormalizar(origen);
        const label=def.label&&(!etiqueta||etiquetaNoModificada)?def.label:(etiqueta||def.label||socioEtiquetaCampo(key));
        campos.push({
            key,label,visible:prev.visible!==false,
            kind:prev.es_personalizado===true?"custom":"sindicato",
            tipo:socioTipoPersistible(prev.tipo||def.tipo),
            seccion:socioNormalizarSeccionFicha(prev.seccion||def.seccion||"otros"),
            rol_sistema:prev.rol_sistema||null,
            encabezado_origen:origen||label,
            readonly:prev.rol_sistema==="rut"||["rut","run"].includes(socioImportNormalizar(key)),
            alias:def.alias||null,
            orden:Number(prev.orden)||0,
            activo:prev.activo!==false
        });
    });
    const ordenSeccion=new Map(SOCIO_SECCIONES_FICHA.map((x,i)=>[x.key,i]));
    campos.sort((a,b)=>(ordenSeccion.get(a.seccion)-ordenSeccion.get(b.seccion))||a.orden-b.orden||a.label.localeCompare(b.label,"es-CL"));
    return campos;
}
function socioCrearClaveCampo(nombre){
    const base=String(nombre||"campo").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"_").replace(/^_|_$/g,"").slice(0,60)||"campo";
    let key=base,n=2;
    while(socioCamposConfigurables.some(x=>x.key===key)||SOCIO_CAMPOS_TECNICOS.has(key)){key=base.slice(0,55)+"_"+n++;}
    return key;
}

let socioCamposCatalogoRaw=[];
function campoLaboralConfiguradoVisible(key){
    const campo=(socioCamposCatalogoRaw||[]).find(x=>x.campo_key===key);
    // El historial usa claves relacionales que no se muestran como campos
    // editables; su visibilidad se consulta directamente en el catálogo.
    return !!campo&&campo.activo!==false&&campo.visible!==false;
}

async function socioAbrirFichaSocio(data, afiliacionIdFallback=null, datosListadoFallback={}, editorArg=null, solicitudArg=null){
 const panel=editorArg||socioObtenerEditorBusqueda();
 const controles=socioAsegurarControlesFicha(panel);
 const status=controles.status,box=controles.campos;
 const solicitud=solicitudArg??++socioFichaSolicitud;
 const vigente=()=>solicitud===socioFichaSolicitud&&panel.isConnected;
 const contexto=NEOMEC.contextoActivo;
 const afiliacionBase=data?.afiliacion||{},persona={...(data?.persona||{})};
 const afiliacion=afiliacionBase.id?afiliacionBase:(afiliacionIdFallback?{...afiliacionBase,id:afiliacionIdFallback}:afiliacionBase);
 panel.classList.remove("hidden");
 controles.titulo.textContent="Ficha individual del socio";
 controles.modificar.classList.add("hidden");controles.eliminar.classList.add("hidden");controles.guardar.classList.add("hidden");controles.cancelar.classList.add("hidden");
 if(!contexto||!afiliacion.id){
  socioFichaActual={editor:panel,modoEdicion:false};
  status.textContent="No se pudo identificar la afiliación de este socio. Actualiza el listado y vuelve a intentarlo.";return;
 }
 status.textContent="Cargando los antecedentes de la afiliación…";
 try{
  const consultaFederativa=contexto.tipo==="FEDERACION"&&data?.sindicato_id;
  panel.classList.toggle("socio-ficha-solo-lectura-federativa",Boolean(consultaFederativa));
  const sindicatoId=consultaFederativa?data.sindicato_id:contexto.entidadId;
  const config=consultaFederativa?(Array.isArray(data.campos)?data.campos:[]):await socioLeerConfigSupabase();
  if(!vigente())return;
  socioCamposCatalogoRaw=config;
  const extrasFallback=consultaFederativa?(data.datos_extra||{}):(datosListadoFallback?.datos_extra||{});
  let extras={...(extrasFallback&&typeof extrasFallback==="object"?extrasFallback:{})};
  if(!consultaFederativa){
   try{
    const result=await supabaseClient.rpc("neomec_listar_datos_extra_socios",{p_sindicato_id:contexto.entidadId});
    if(!result.error){const row=(result.data||[]).find(x=>x.afiliacion_id===afiliacion.id);if(row?.datos&&typeof row.datos==="object")extras={...extras,...row.datos};}
   }catch(_){/* los datos de la ficha siguen disponibles desde el registro de listado */}
  }
  if(!vigente())return;
  const laborales=Array.isArray(data.historial_laboral)?data.historial_laboral:(data.antecedentes_laborales?[data.antecedentes_laborales]:[]);
  const laboralActual={...(laborales.find(x=>x.vigente===true)||laborales[0]||{})};
  const campos=socioConstruirCamposBaseSindical(config);
  const valorCampo=campo=>{
   const key=campo.key;
   if(campo.rol_sistema==="rut")return extras[key]??persona.rut??"";
   if(campo.rol_sistema==="nombre")return extras[key]??persona.nombre??"";
   if(campo.rol_sistema==="fecha_ingreso")return extras[key]??afiliacion.fecha_ingreso??"";
   const def=SOCIO_CAMPOS_BASE_SINDICAL[key]||{};
   if(def.alias){const [grupo,prop]=def.alias.split(".");if(grupo==="persona")return extras[key]??persona[prop]??"";if(grupo==="laboral")return extras[key]??laboralActual[prop]??"";}
   return extras[key]??"";
  };
  const campoNombre=campos.find(x=>x.rol_sistema==="nombre")||campos.find(x=>["nombresempleado","nombre","nombrecompleto","nombres"].includes(socioImportNormalizar(x.label)));
  const campoRut=campos.find(x=>x.rol_sistema==="rut")||campos.find(x=>socioImportNormalizar(x.label)==="rut"||x.key==="rut");
  const nombreFicha=(campoNombre?valorCampo(campoNombre):"")||persona.nombre||"Nombre no informado";
  const rutFicha=(campoRut?valorCampo(campoRut):"")||persona.rut||"—";
  socioFichaActual={sindicatoId,afiliacionId:afiliacion.id,personaId:persona.id,campos,persona,laboralActual,extras,modoEdicion:false,afiliacionEstado:afiliacion.estado,fechaIngreso:afiliacion.fecha_ingreso,historialLaboral:laborales,historialAfiliacion:data.historial_afiliacion||[],editor:panel};
  controles.identidad.textContent=`${nombreFicha} · RUT ${rutFicha}`;
  const heading=panel.closest(".socio-list-detail-card")?.querySelector(".socio-list-detail-heading strong");if(heading)heading.textContent=nombreFicha;
  box.replaceChildren();
  const secciones=new Map();
  const obtenerSeccion=key=>{
   const clave=socioNormalizarSeccionFicha(key);
   if(!secciones.has(clave)){
    const details=document.createElement("details");details.className="socio-ficha-section";details.dataset.seccionFicha=clave;
    details.open=false;
    const summary=document.createElement("summary");summary.className="socio-ficha-section-toggle";const h=document.createElement("h4");h.textContent=socioSeccionLabelFicha(clave);summary.append(h);
    const content=document.createElement("div");content.className="socio-ficha-section-content";const fields=document.createElement("div");fields.className="socio-ficha-fields";content.append(fields);details.append(summary,content);box.append(details);secciones.set(clave,fields);
   }
   return secciones.get(clave);
  };
  campos.filter(field=>field.visible!==false).forEach((campo,index)=>{
   const wrap=document.createElement(consultaFederativa?"div":"label");wrap.className="socio-ficha-field"+(consultaFederativa?" socio-ficha-field-readonly":"");
   const title=document.createElement("span");title.textContent=campo.label;
   const tipo=socioTipoControlFicha(campo);const valor=valorCampo(campo);
   if(socioEsCampoAntiguedadFicha(campo)){
    const campoInicio=campos.find(item=>{const normalizar=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");return normalizar(item.key)==="iniciocontrato"||normalizar(item.label)==="iniciocontrato"||normalizar(item.encabezado_origen)==="iniciocontrato";});
    const shown=document.createElement("span");shown.className="socio-ficha-value socio-ficha-value-box";
    shown.textContent=campoInicio?socioFormatoAntiguedadVisible(valorCampo(campoInicio)):"No informado";
    wrap.append(title,shown);
   }else if(consultaFederativa){
    const shown=document.createElement("span");shown.className="socio-ficha-value socio-ficha-value-box";
    shown.textContent=valor===null||valor===undefined||String(valor).trim()===""?"No informado":tipo==="boolean"?((valor===true||String(valor).toLowerCase()==="true"||String(valor)==="1")?"Sí":"No"):tipo==="date"?socioValorFechaFicha(valor):String(valor);
    wrap.append(title,shown);
   }else{
    const input=document.createElement("input");input.id=`socioFichaLegacy_${panel.dataset.instanceId}_${index}`;input.type=tipo==="boolean"?"checkbox":(["text","number","date","email","tel"].includes(tipo)?tipo:"text");
    if(input.type==="checkbox")input.checked=valor===true||String(valor).toLowerCase()==="true"||String(valor)==="1";
    else input.value=tipo==="date"?socioValorFechaFicha(valor):(valor==null?"":String(valor));
    const def=SOCIO_CAMPOS_BASE_SINDICAL[campo.key]||{};
    if(campo.rol_sistema==="rut"||campo.readonly||["rut","run"].includes(socioImportNormalizar(campo.key))){input.readOnly=true;input.dataset.extraReadonly="true";}
    else if(campo.rol_sistema==="fecha_ingreso")input.dataset.editField="afiliacion.fecha_ingreso";
    else if(def.alias&&campo.rol_sistema){input.dataset.editField=def.alias;input.dataset.extraField=campo.key;}
    else input.dataset.extraField=campo.key;
    title.htmlFor=input.id;wrap.append(title,input);
   }
   obtenerSeccion(campo.seccion).append(wrap);
  });
  // Historial y actividad de NEOMEC son secciones separadas, exclusivamente de consulta.
  const hist=document.createElement("details");hist.className="socio-ficha-section socio-ficha-readonly-section";hist.dataset.seccionFicha="historial";
  const histSummary=document.createElement("summary");histSummary.className="socio-ficha-section-toggle";const histTitle=document.createElement("h4");histTitle.textContent="Historial conservado (solo consulta)";histSummary.append(histTitle);
  const histContent=document.createElement("div");histContent.className="socio-ficha-section-content";const histBody=document.createElement("div");histBody.className="socio-ficha-history";
  laborales.forEach((item,i)=>{const partes=[`Antecedente laboral ${i+1}`,item.vigente?"Vigente":"Anterior"];[["cargo_funcion","Cargo"],["centro_trabajo","Centro de trabajo"],["departamento","Departamento"],["fecha_inicio_laboral","Inicio"],["tipo_contrato","Contrato"],["jornada","Jornada"]].forEach(([key,label])=>{if(item[key]!==null&&item[key]!==undefined&&String(item[key]).trim()!=="")partes.push(`${label}: ${item[key]}`);});const p=document.createElement("p");p.textContent=partes.join(" · ");histBody.append(p);});
  (data.historial_afiliacion||[]).forEach((item,i)=>{const p=document.createElement("p");p.textContent=`Movimiento ${i+1} · ${item.evento||"Evento"} · ${item.fecha_evento||"—"}`;histBody.append(p);});
  if(!histBody.childElementCount){const p=document.createElement("p");p.textContent="No se encontraron movimientos históricos adicionales.";histBody.append(p);}histContent.append(histBody);hist.append(histSummary,histContent);box.append(hist);

  const actividad=document.createElement("details");actividad.className="socio-ficha-section socio-ficha-readonly-section";actividad.dataset.seccionFicha="actividad";
  const actividadSummary=document.createElement("summary");actividadSummary.className="socio-ficha-section-toggle";const actividadTitle=document.createElement("h4");actividadTitle.textContent="Actividad sindical y participación en NEOMEC (solo consulta)";actividadSummary.append(actividadTitle);
  const actividadContent=document.createElement("div");actividadContent.className="socio-ficha-section-content";
  const actividadData=data.actividad&&typeof data.actividad==="object"?data.actividad:{};
  const actividadEtiquetas={solicitudes_sindicales:"Solicitudes sindicales",comunicaciones:"Comunicaciones con Secretaría",comunicaciones_interinstitucionales:"Comunicaciones interinstitucionales",asistencias:"Asistencia a reuniones",exposiciones:"Exposiciones",grabaciones:"Grabaciones",participaciones_reuniones:"Participación en reuniones",turnos:"Turnos de palabra",votos:"Votos emitidos",reuniones_asociadas:"Reuniones creadas o como orador principal"};
  const agregarRegistroActividad=(titulo,registro)=>{if(!registro||typeof registro!=="object")return;const h=document.createElement("h5");h.textContent=titulo;actividadContent.append(h);Object.entries(registro).forEach(([key,value])=>{const p=document.createElement("p");p.className="socio-ficha-meta";const mostrado=value&&typeof value==="object"?JSON.stringify(value):value;p.textContent=key+": "+(mostrado===null||mostrado===undefined?"—":String(mostrado));actividadContent.append(p);});};
  let totalActividad=0;Object.entries(actividadEtiquetas).forEach(([key,label])=>{const registros=Array.isArray(actividadData[key])?actividadData[key]:[];totalActividad+=registros.length;const h=document.createElement("h5");h.textContent=label+" ("+registros.length+")";actividadContent.append(h);if(!registros.length){const p=document.createElement("p");p.className="socio-ficha-meta";p.textContent="Sin registros para este sindicato.";actividadContent.append(p);}else registros.forEach((item,i)=>agregarRegistroActividad(label+" · registro "+(i+1),item));});
  if(!totalActividad){const p=document.createElement("p");p.textContent="No se encontraron registros de actividad sindical vinculados a esta persona.";actividadContent.append(p);}actividad.append(actividadSummary,actividadContent);box.append(actividad);
  const ordenFicha=["afiliacion","datos_personales","antecedentes_laborales","beneficios","remuneraciones","otros","historial","actividad"],ordenIndex=new Map(ordenFicha.map((key,index)=>[key,index]));
  [...box.querySelectorAll(":scope > .socio-ficha-section")].sort((a,b)=>(ordenIndex.get(a.dataset.seccionFicha)??99)-(ordenIndex.get(b.dataset.seccionFicha)??99)).forEach(sec=>box.append(sec));
  if(!box.childElementCount){const p=document.createElement("p");p.textContent="No hay campos visibles configurados para este sindicato.";box.append(p);}
  const puedeEditar=!consultaFederativa&&contexto.tipo==="SINDICATO"&&normalizarCargoSindical(contexto.cargo)==="SECRETARIO";
  controles.modificar.classList.toggle("hidden",!puedeEditar);controles.guardar.classList.add("hidden");controles.cancelar.classList.add("hidden");
  if(!vigente())return;
  socioFichaEstablecerEdicion(false);
  status.textContent=puedeEditar?"Ficha cargada. Presiona «Modificar datos» para editar.":"Ficha cargada en modo consulta. La administración de los datos corresponde a la Secretaría del sindicato de origen.";
 }catch(error){if(vigente())status.textContent="No se pudo completar la carga de la ficha. "+(error.message||error);}
}
function socioFichaEstablecerEdicion(activo,editorArg=null){
 const actual=socioFichaActual,panel=editorArg||actual?.editor;
 if(!panel||!actual||actual.editor!==panel)return;
 const controles=socioAsegurarControlesFicha(panel);
 if(activo&&(!NEOMEC.contextoActivo||NEOMEC.contextoActivo.tipo!=="SINDICATO"||normalizarCargoSindical(NEOMEC.contextoActivo.cargo)!=="SECRETARIO")){
  controles.status.textContent="Solo la Secretaría vigente puede modificar la ficha.";return;
 }
 panel.querySelectorAll("input[data-edit-field],input[data-extra-field],input[data-flex-record-key]").forEach(input=>{
  if(input.dataset.editField==="persona.rut"||input.dataset.editField==="afiliacion.estado"||input.dataset.extraReadonly==="true"||input.readOnly)return;
  input.disabled=!activo;
 });
 const puedeEditar=NEOMEC.contextoActivo&&NEOMEC.contextoActivo.tipo==="SINDICATO"&&normalizarCargoSindical(NEOMEC.contextoActivo.cargo)==="SECRETARIO";
 controles.modificar.classList.toggle("hidden",activo||!puedeEditar);
 controles.eliminar.classList.toggle("hidden",!activo||!puedeEditar);
 controles.guardar.classList.toggle("hidden",!activo);
 controles.cancelar.classList.toggle("hidden",!activo);
 socioFichaActual.modoEdicion=activo;
}
async function socioRefrescarListadoTrasFicha(actual,panel,mensaje="Listado actualizado desde Supabase."){
 const dentroListado=!!panel?.closest("#socioListBody");
 if(!dentroListado)return false;
 const registroId=String(actual?.registroId||actual?.registroOriginal?.registro_id||"");
 const afiliacionId=String(actual?.afiliacionId||actual?.registroOriginal?.afiliacion_id||"");
 // Evita que el refresco interprete el cierre de la ficha como una edición pendiente.
 socioFichaEstablecerEdicion(false,panel);
 const ok=await consultarListadoSocios();
 if(!ok)return false;
 const boton=[...document.querySelectorAll(".socio-list-name-button")].find(x=>
  (registroId&&String(x.dataset.registroId||"")===registroId)||
  (afiliacionId&&String(x.dataset.afiliacionId||"")===afiliacionId)
 );
 if(boton)boton.click();
 return true;
}
function socioCancelarEdicionFicha(editorArg=null){
 if(!socioFichaActual)return;
 const actual=socioFichaActual,panel=editorArg||actual.editor;
 if(actual.editor!==panel)return;
 const controles=socioAsegurarControlesFicha(panel);
 const restaurar=async()=>{
  try{
   if(await socioRefrescarListadoTrasFicha(actual,panel,"Se descartaron los cambios. El listado se actualizó desde Supabase."))return;
   if(actual.modoFlexible){
    await socioAbrirFichaRegistroFlexible(actual.registroOriginal,panel,++socioFichaSolicitud);
   }else{
    const data=await consultarPersonaPorRut(actual.persona?.rut);
    await socioAbrirFichaSocio(data,actual.afiliacionId,{},panel,++socioFichaSolicitud);
   }
   const c=socioAsegurarControlesFicha(panel);c.status.textContent="Se descartaron los cambios no guardados.";
  }catch(e){controles.status.textContent="No se pudo restaurar la ficha: "+(e.message||e);}
 };
 restaurar();
}
async function socioGuardarFichaSocio(editorArg=null){
 const actual=socioFichaActual,panel=editorArg||actual?.editor;
 if(actual&&actual.editor!==panel)return;
 const controles=panel?socioAsegurarControlesFicha(panel):null;
 const btn=controles?.guardar,status=controles?.status;
 if(!actual||!actual.modoEdicion){status.textContent="Primero presiona «Modificar datos».";return;}
 const contexto=NEOMEC.contextoActivo;
 if(!contexto||contexto.tipo!=="SINDICATO"||normalizarCargoSindical(contexto.cargo)!=="SECRETARIO"){status.textContent="Solo la Secretaría vigente puede modificar la ficha.";return;}
 if(actual.modoFlexible){
  // Enviar únicamente los campos cuyo valor realmente cambió. Antes se
  // enviaba la ficha completa y el historial registraba todas las columnas
  // como modificadas aunque el usuario hubiera cambiado solo una.
  const datos={},originales=actual.datosOriginales||{};
  const normalizarValor=valor=>valor===null||valor===undefined?"":String(valor).trim();
  panel.querySelectorAll('[data-role="fields"] [data-flex-record-key]').forEach(input=>{
   const clave=input.dataset.flexRecordKey;
   const nuevo=input.type==="checkbox"?input.checked:input.value;
   if(normalizarValor(nuevo)!==normalizarValor(originales[clave]))datos[clave]=nuevo;
  });
  if(!Object.keys(datos).length){
   socioFichaEstablecerEdicion(false);
   if(!(await socioRefrescarListadoTrasFicha(actual,panel,"No había cambios que guardar. El listado se actualizó desde Supabase."))){
    status.textContent="No hay cambios que guardar.";
   }
   return;
  }
  btn.disabled=true;status.textContent="Guardando los cambios de la ficha en la base sindical…";
  try{
   const {data,error}=await supabaseClient.rpc("neomec_actualizar_registro_socio_flexible",{p_sindicato_id:actual.sindicatoId,p_registro_id:actual.registroId,p_datos:datos});
   if(error)throw error;if(!data?.ok)throw new Error(data?.mensaje||"Supabase no confirmó la actualización.");
   const datosActualizados={...(actual.datosOriginales||{}),...datos};
   actual.datos=datosActualizados;actual.datosOriginales={...datosActualizados};
   if(actual.registroOriginal)actual.registroOriginal.datos={...datosActualizados};
   socioRegistrosBaseDatos=socioRegistrosBaseDatos.map(row=>String(row.registro_id)===String(actual.registroId)?{...row,datos:{...datosActualizados}}:row);
   neomecListadoSociosDatos=neomecListadoSociosDatos.map(row=>String(row.registro_id)===String(actual.registroId)?{...row,datos:{...datosActualizados},registroFlexible:{...(row.registroFlexible||{}),datos:{...datosActualizados}}}:row);
   socioFichaEstablecerEdicion(false);
   if(!(await socioRefrescarListadoTrasFicha(actual,panel,"Cambios guardados correctamente. El listado se actualizó desde Supabase.")))
    status.textContent="Cambios guardados correctamente en la base sindical.";
  }catch(e){status.textContent="No se guardaron los cambios. Detalle: "+(e.message||e);}
  finally{btn.disabled=false;}
  return;
 }
 if(!contexto||contexto.tipo!=="SINDICATO"||normalizarCargoSindical(contexto.cargo)!=="SECRETARIO"){status.textContent="Solo la Secretaría vigente puede modificar la ficha.";return;}
 const persona={},laboral={},extras={...(actual.extras||{})};
 panel.querySelectorAll('[data-role="fields"] [data-edit-field]').forEach(input=>{const [grupo,campo]=input.dataset.editField.split(".");if(grupo==="persona"&&campo!=="rut")persona[campo]=input.value.trim();if(grupo==="laboral")laboral[campo]=input.value||null;if(grupo==="afiliacion"&&campo==="fecha_ingreso")persona.fecha_ingreso=input.value||null;});
 panel.querySelectorAll('[data-role="fields"] [data-extra-field]:not([data-extra-readonly])').forEach(input=>{extras[input.dataset.extraField]=input.type==="checkbox"?input.checked:input.value.trim();});
 // Mantener alineadas las antiguas cabeceras de Excel que ahora se muestran
 // mediante un campo oficial. No se toca el RUT ni su dígito verificador.
 const sincronizarAlias=(clave,valor)=>{if(valor!==undefined&&Object.prototype.hasOwnProperty.call(actual.extras||{},clave))extras[clave]=valor==null?"":String(valor);};
 sincronizarAlias("nombres_empleado",persona.nombre);
 sincronizarAlias("correo",persona.correo);
 sincronizarAlias("celular",persona.telefono);
 sincronizarAlias("cargo",laboral.cargo_funcion);
 sincronizarAlias("departamento",laboral.departamento);
 sincronizarAlias("jornada",laboral.jornada);
 if(Object.prototype.hasOwnProperty.call(persona,"nombre")&&!String(persona.nombre||"").trim()){status.textContent="El nombre del socio es obligatorio y no puede quedar vacío.";return;}
 const correo=panel.querySelector('[data-edit-field="persona.correo"]');
 if(correo&&!correo.checkValidity()){status.textContent="Revisa el formato del correo electrónico antes de guardar.";correo.focus();return;}
 btn.disabled=true;status.textContent="Guardando los datos personales, laborales y sindicales en Supabase…";
 try{
  const {data,error}=await supabaseClient.rpc("neomec_actualizar_ficha_socio_completa_v2",{p_sindicato_id:actual.sindicatoId,p_afiliacion_id:actual.afiliacionId,p_persona:persona,p_laboral:laboral,p_datos_extra:extras,p_fecha_ingreso:persona.fecha_ingreso||null});
  if(error)throw error;if(!data?.ok)throw new Error(data?.mensaje||"Supabase no confirmó la actualización.");
  status.textContent="Cambios guardados en Supabase. Se conservó el antecedente laboral anterior y quedó registrado el historial de modificación.";
  const editorEnListado=!!panel.closest("#socioListBody");
  socioFichaEstablecerEdicion(false);
  if(editorEnListado){
    await consultarListadoSocios();
    const botonFicha=[...document.querySelectorAll(".socio-list-name-button")].find(x=>x.dataset.registroId===actual.registroId||x.dataset.afiliacionId===actual.afiliacionId);
    if(botonFicha)botonFicha.click();
    else{status.textContent="Cambios guardados. El listado se actualizó.";}
  }else{
    const refreshed=await consultarPersonaPorRut(actual.persona.rut);await socioAbrirFichaSocio(refreshed,actual.afiliacionId,{},panel,++socioFichaSolicitud);
  }
 }catch(e){status.textContent="No se guardaron los cambios. No se mostrará confirmación hasta que Supabase los registre. Detalle: "+(e.message||e);}
 finally{btn.disabled=false;}
}
function socioConfirmarEliminacion(nombre){
 return new Promise(resolve=>{
  const anterior=document.getElementById("socioDeleteConfirmOverlay");
  if(anterior)anterior.remove();
  const overlay=document.createElement("div");
  overlay.id="socioDeleteConfirmOverlay";
  overlay.className="socio-delete-confirm-overlay";
  overlay.setAttribute("role","presentation");
  const dialog=document.createElement("section");
  dialog.className="socio-delete-confirm-dialog";
  dialog.setAttribute("role","alertdialog");
  dialog.setAttribute("aria-modal","true");
  dialog.setAttribute("aria-labelledby","socioDeleteConfirmTitle");
  const title=document.createElement("h2");
  title.id="socioDeleteConfirmTitle";
  title.textContent="Confirmar eliminación";
  const question=document.createElement("p");
  question.textContent=`¿Está seguro de que desea eliminar a ${nombre} del sindicato?`;
  const note=document.createElement("p");
  note.className="socio-delete-confirm-note";
  note.textContent="Se retirará del registro vigente. Sus antecedentes e historial institucional se conservarán.";
  const actions=document.createElement("div");
  actions.className="socio-delete-confirm-actions";
  const no=document.createElement("button");
  no.type="button";no.className="secondary-button";no.textContent="NO";
  const yes=document.createElement("button");
  yes.type="button";yes.className="danger-button";yes.textContent="SÍ";
  let settled=false;
  const finish=value=>{if(settled)return;settled=true;overlay.remove();resolve(value);};
  no.addEventListener("click",()=>finish(false));
  yes.addEventListener("click",()=>finish(true));
  overlay.addEventListener("click",event=>{if(event.target===overlay)finish(false);});
  const onKey=event=>{if(event.key==="Escape"){document.removeEventListener("keydown",onKey);finish(false);}};
  document.addEventListener("keydown",onKey);
  const originalFinish=finish;
  // Retira el listener global tanto al confirmar como al cancelar.
  const cleanFinish=value=>{document.removeEventListener("keydown",onKey);originalFinish(value);};
  no.onclick=()=>cleanFinish(false);yes.onclick=()=>cleanFinish(true);
  actions.append(no,yes);dialog.append(title,question,note,actions);overlay.appendChild(dialog);document.body.appendChild(overlay);
  yes.focus();
 });
}

async function socioEliminarDesdeFicha(editorArg=null){
 const actual=socioFichaActual,panel=editorArg||actual?.editor;
 if(!actual||actual.editor!==panel||!actual.modoEdicion)return;
 const controles=socioAsegurarControlesFicha(panel),status=controles.status,btn=controles.eliminar;
 const contexto=NEOMEC.contextoActivo;
 if(!contexto||contexto.tipo!=="SINDICATO"||normalizarCargoSindical(contexto.cargo)!=="SECRETARIO"){
  status.textContent="Solo la Secretaría vigente puede eliminar un socio.";return;
 }
 const nombre=String(actual.persona?.nombre||actual.registroOriginal?.persona_nombre||actual.datos?.nombre||actual.datos?.nombre_completo||actual.datos?.nombres_empleado||actual.datos?.nombresempleado||controles.identidad.textContent.split(" · ")[0]||"este socio").trim();
 const confirmado=await socioConfirmarEliminacion(nombre);
 if(!confirmado)return;
 btn.disabled=true;status.textContent="Eliminando al socio de los registros vigentes y conservando su historial…";
 try{
  const {data,error}=await supabaseClient.rpc("neomec_eliminar_socio_desde_ficha",{
   p_sindicato_id:actual.sindicatoId||contexto.entidadId,
   p_registro_id:actual.registroId||actual.registroOriginal?.registro_id||null,
   p_afiliacion_id:actual.afiliacionId||null
  });
  if(error)throw error;
  if(!data?.ok)throw new Error(data?.mensaje||"Supabase no confirmó la eliminación.");
  const desdeListado=!!panel.closest("#socioListBody");
  // La eliminación ya fue confirmada con SÍ y registrada en Supabase.
  // Desactivar el modo edición antes de refrescar evita una segunda
  // confirmación genérica de "cambios sin guardar" después de eliminar.
  socioFichaEstablecerEdicion(false,panel);
  if(desdeListado){
   try{await consultarListadoSocios();}
   catch(refreshError){status.textContent=`${nombre} fue retirado correctamente. No se pudo actualizar automáticamente el listado: ${refreshError.message||refreshError}`;return;}
  }else{
   socioRestaurarFichaEditor(panel);
   const mensaje=document.getElementById("socioSearchMessage");
   if(mensaje)mensaje.textContent=`${nombre} fue retirado del Registro de Socios vigente. Su historial institucional se conservó.`;
  }
 }catch(error){
  status.textContent="No se pudo eliminar al socio. No se confirmó ningún cambio en pantalla. Detalle: "+(error.message||error);
  btn.disabled=false;
 }
}

async function consultarSocioSolo() {
    const rut=document.getElementById("socioBusquedaRut").value.trim();
    const b=document.getElementById("socioConsultarButton");
    socioRestaurarFichaEditor();
    const mount=document.getElementById("socioSearchFichaMount");
    socioRestaurarFichaEditor(mount?.querySelector(".socio-ficha-editor")||null);mount?.replaceChildren();
    if(!rut){mensajeBusquedaSocio("Ingresa un RUT para consultar.",true);return;}
    b.disabled=true;mensajeBusquedaSocio("Consultando registro de este sindicato...");
    try{
      const data=await consultarPersonaPorRut(rut),p=data.persona||(data.id?data:null);
      if(!p||!p.id){mensajeBusquedaSocio("La persona no existe en el registro general. Empresa del sindicato: "+(data.empresa_empleadora||"no informada")+".");return;}
      if(data.ya_es_socio){mensajeBusquedaSocio("Persona encontrada: "+(p.nombre||"Nombre no informado")+". Estado: socia/o activa/o de ESTE sindicato.");}
      else if(data.afiliacion&&data.afiliacion.id){mensajeBusquedaSocio("Persona encontrada: "+(p.nombre||"Nombre no informado")+". Tiene una afiliación registrada en este sindicato.");}
      else{mensajeBusquedaSocio("Persona encontrada: "+(p.nombre||"Nombre no informado")+". No está inscrita en ESTE sindicato; puede incorporarse sin duplicar sus datos personales.");return;}
      await socioAbrirFichaSocio(data);
    }catch(e){mensajeBusquedaSocio("No se pudo consultar. Detalle: "+(e.message||e),true);}
    finally{b.disabled=false;}
}

function continuarRegistroSocio() {
    if (!rutSocioConsultado || normalizarRutSocio(document.getElementById("socioRut").value)!==rutSocioConsultado) {
        mensajeSocio("Primero verifica el RUT para comprobar si la persona ya existe y si pertenece a este sindicato.",true); return;
    }
    if (socioYaActivo) { mensajeSocio("Esta persona ya está inscrita como socia activa en este sindicato.",true); return; }
    if (!document.getElementById("socioNombre").value.trim()) { mensajeSocio("Ingresa el nombre completo antes de continuar.",true); document.getElementById("socioNombre").focus(); return; }
    document.getElementById("socioStep1").classList.add("hidden");
    document.getElementById("socioStep2").classList.remove("hidden");
    mensajeSocio(socioEmpresaContexto ? "Empresa empleadora cargada desde el registro del sindicato." : "Completa la inscripción. La empresa empleadora no está informada en el registro del sindicato.", !socioEmpresaContexto);
    document.getElementById("socioFechaIngreso").focus();
}
async function guardarInscripcionSocio(event) {
    event.preventDefault();
    const c=NEOMEC.contextoActivo;
    if(!c || c.tipo!=="SINDICATO" || !["SECRETARIO","PRESIDENTE","PRESIDENTA"].includes(normalizarCargoSindical(c.cargo))) { mensajeSocio("La inscripción individual está disponible para Presidencia o Secretaría vigente del sindicato.",true); return; }
    const valor=id=>document.getElementById(id).value.trim();
    if (!rutSocioConsultado || normalizarRutSocio(valor("socioRut")) !== rutSocioConsultado) { mensajeSocio("Primero verifica nuevamente este RUT antes de guardar.", true); document.getElementById("socioStep1").classList.remove("hidden"); document.getElementById("socioStep2").classList.add("hidden"); return; }
    if (socioYaActivo) { mensajeSocio("Esta persona ya está inscrita como socia activa en este sindicato.", true); return; }
    const fechaIngreso=fechaTextoAISO(valor("socioFechaIngreso"));
    const fechaInicio=fechaTextoAISO(valor("socioFechaInicioLaboral"));
    if (!fechaIngreso) { mensajeSocio("La fecha de incorporación debe escribirse como DD-MM-AAAA y ser una fecha válida.",true); document.getElementById("socioFechaIngreso").focus(); return; }
    if (valor("socioFechaInicioLaboral") && !fechaInicio) { mensajeSocio("La fecha de inicio laboral debe escribirse como DD-MM-AAAA y ser una fecha válida.",true); document.getElementById("socioFechaInicioLaboral").focus(); return; }
    const boton=document.getElementById("guardarSocioButton"); boton.disabled=true; mensajeSocio("Guardando inscripción...");
    const args={p_sindicato_id:c.entidadId,p_rut:valor("socioRut"),p_nombre:valor("socioNombre"),p_genero:valor("socioGenero")||null,p_correo:valor("socioCorreo")||null,p_telefono:valor("socioTelefono")||null,p_fecha_ingreso:fechaIngreso,p_centro_trabajo:valor("socioCentro")||null,p_cargo_funcion:valor("socioCargoLaboral")||null,p_departamento:valor("socioDepartamento")||null,p_fecha_inicio_laboral:fechaInicio,p_tipo_contrato:valor("socioContrato")||null,p_jornada:valor("socioJornada")||null};
    try {
        const {data,error}=await supabaseClient.rpc("neomec_inscribir_socio",args);
        if(error) throw error;
        mensajeSocio(data && data.reutilizo_persona ? "Inscripción guardada. Se reutilizó la persona existente y quedó como socia activa." : "Inscripción guardada. Se registró la persona y quedó como socia activa.");
        boton.textContent="Inscripción guardada";
        rutSocioConsultado=""; socioYaActivo=false;
        document.getElementById("socioForm").reset();
        document.getElementById("socioStep1").classList.remove("hidden"); document.getElementById("socioStep2").classList.add("hidden");
        document.getElementById("socioContinueButton").disabled=true;
        document.getElementById("socioEmpresa").value="";
    } catch(e) { mensajeSocio("No se guardó la inscripción. No la reenvíes sin revisar el error. Detalle: "+(e.message||e),true); }
    finally { boton.disabled=false; boton.textContent="Inscribir socio"; }
}
let neomecListadoSociosDatos = [];
let neomecListadoSociosCamposConfig = [];
let neomecListadoSociosConfigSindicatoId = null;
let socioRegistrosBaseDatos = [];
function socioRestaurarFichaEditor(editorArg=null){
    const actual=socioFichaActual;
    const editor=editorArg||actual?.editor;
    const esActual=!editorArg||actual?.editor===editor;
    if(esActual)socioFichaSolicitud++;
    if(editor instanceof HTMLElement)editor.remove();
    if(esActual)socioFichaActual=null;
    return true;
}
function socioAsegurarControlesFicha(editor){
    if(!(editor instanceof HTMLElement)) return null;
    const get=role=>editor.querySelector(`[data-role="${role}"]`);
    const controles={
        titulo:get("title"), identidad:get("identity"), campos:get("fields"),
        modificar:get("modify"), eliminar:get("delete"), guardar:get("save"), cancelar:get("cancel"), status:get("status")
    };
    if(Object.values(controles).some(x=>!x)) throw new Error("La plantilla de ficha está incompleta.");
    if(!editor.dataset.socioBound){
        controles.modificar.addEventListener("click",()=>socioFichaEstablecerEdicion(true,editor));
        controles.eliminar.addEventListener("click",()=>socioEliminarDesdeFicha(editor));
        controles.guardar.addEventListener("click",()=>socioGuardarFichaSocio(editor));
        controles.cancelar.addEventListener("click",()=>socioCancelarEdicionFicha(editor));
        editor.dataset.socioBound="true";
    }
    return controles;
}
function socioCrearEditorFichaListado(contenedor){
    const plantilla=document.getElementById("socioFichaTemplate");
    if(!plantilla?.content?.firstElementChild) throw new Error("No está disponible la plantilla de ficha individual.");
    const editor=plantilla.content.firstElementChild.cloneNode(true);
    editor.classList.add("socio-ficha-editor");
    editor.dataset.socioEditorGenerado="true";
    editor.dataset.instanceId=String(++socioFichaEditorSequence);
    socioAsegurarControlesFicha(editor);
    if(contenedor) contenedor.appendChild(editor);
    return editor;
}
function socioObtenerEditorBusqueda(){
    const mount=document.getElementById("socioSearchFichaMount");
    if(!mount) throw new Error("No existe el contenedor de ficha de búsqueda.");
    let editor=mount.querySelector(".socio-ficha-editor");
    if(!editor) editor=socioCrearEditorFichaListado(mount);
    return editor;
}
function renderizarListadoSocios(filtro) {
    const cuerpo=document.getElementById("socioListBody");
    if(socioFichaActual?.modoEdicion&&!window.confirm("Hay cambios sin guardar. ¿Continuar y descartarlos?"))return;
    socioRestaurarFichaEditor(cuerpo.querySelector(".socio-ficha-editor"));
    const termino=String(filtro||"").trim().toLocaleLowerCase("es-CL");
    cuerpo.replaceChildren();
    const filas=neomecListadoSociosDatos.filter(persona=>{
        if(persona._registroFlexible){
            const valores=Object.values(persona.datos||{}).map(v=>String(v??"")).join(" ");
            return !termino||String(persona.nombre||"").toLocaleLowerCase("es-CL").includes(termino)||valores.toLocaleLowerCase("es-CL").includes(termino);
        }
        return !termino||String(persona.nombre||"").toLocaleLowerCase("es-CL").includes(termino)||String(persona.rut||"").toLocaleLowerCase("es-CL").includes(termino);
    });
    if(!filas.length){
        const tr=document.createElement("tr"),td=document.createElement("td");td.colSpan=2;
        td.textContent=neomecListadoSociosDatos.length?"No hay registros que coincidan con la búsqueda.":"No hay registros en la base sindical de este sindicato.";
        tr.append(td);cuerpo.append(tr);return;
    }
    function crearFicha(persona,filaTarjetas,botonNombre){
        if(socioFichaActual?.modoEdicion&&!window.confirm("Hay cambios sin guardar. ¿Cambiar de socio y descartarlos?"))return;
        socioRestaurarFichaEditor();
        cuerpo.querySelectorAll(".socio-list-detail-row").forEach(row=>row.remove());
        cuerpo.querySelectorAll(".socio-list-name-button[aria-expanded='true']").forEach(b=>b.setAttribute("aria-expanded","false"));
        const detalle=document.createElement("tr");detalle.className="socio-list-detail-row";
        const celda=document.createElement("td");celda.colSpan=2;
        const panel=document.createElement("section");panel.className="socio-list-detail-card";
        const encabezado=document.createElement("div");encabezado.className="socio-list-detail-heading";
        const titulo=document.createElement("strong");titulo.textContent=persona.nombre||"Registro sindical";
        const cerrar=document.createElement("button");cerrar.type="button";cerrar.className="socio-list-close-detail";cerrar.textContent="Cerrar ficha";
        cerrar.addEventListener("click",()=>{
            if(socioFichaActual?.modoEdicion&&!window.confirm("Hay cambios sin guardar. ¿Cerrar la ficha y descartarlos?"))return;
            socioRestaurarFichaEditor();detalle.remove();botonNombre.setAttribute("aria-expanded","false");
        });
        encabezado.append(titulo,cerrar);panel.append(encabezado);
        const editor=socioCrearEditorFichaListado(panel);
        const controles=socioAsegurarControlesFicha(editor);
        controles.status.textContent="Consultando los datos reales de este registro…";
        celda.append(panel);detalle.append(celda);filaTarjetas.after(detalle);
        botonNombre.setAttribute("aria-expanded","true");
        const solicitud=++socioFichaSolicitud;
        if(persona._registroFlexible){
            socioAbrirFichaRegistroFlexible({...(persona.registroFlexible||{}),vigencia_dirigencial:persona.vigencia_dirigencial||null,registro_id:persona.registro_id||persona.registroFlexible?.registro_id},editor,solicitud);
        }else{
            const rut=persona.rut||(persona.persona&&persona.persona.rut)||"";
            if(!rut){controles.status.textContent="El registro no tiene RUT asociado. Sus datos se mantienen disponibles en la base sindical.";return;}
            consultarPersonaPorRut(rut).then(data=>{
                if(solicitud===socioFichaSolicitud&&editor.isConnected)return socioAbrirFichaSocio(data,persona.afiliacion_id||null,persona,editor,solicitud);
            }).catch(error=>{
                if(solicitud===socioFichaSolicitud&&editor.isConnected)controles.status.textContent="No se pudo cargar la ficha desde Supabase. "+(error.message||error);
            });
        }
    }
    for(let i=0;i<filas.length;i+=2){
        const fila=document.createElement("tr");fila.className="socio-list-grid-row";
        filas.slice(i,i+2).forEach(persona=>{
            const celda=document.createElement("td");celda.className="socio-list-grid-cell";
            const tarjeta=document.createElement("div");tarjeta.className="socio-list-person-card";
            const nombre=document.createElement("button");nombre.type="button";nombre.className="socio-list-name-button";nombre.textContent=persona.nombre||"Registro sindical";nombre.setAttribute("aria-expanded","false");
            nombre.dataset.afiliacionId=persona.afiliacion_id||"";nombre.dataset.registroId=persona.registro_id||"";nombre.dataset.rut=persona.rut||(persona.persona&&persona.persona.rut)||"";
            nombre.addEventListener("click",()=>{
                const detalleActual=cuerpo.querySelector(".socio-list-detail-row");
                if(detalleActual&&detalleActual.previousElementSibling===fila&&nombre.getAttribute("aria-expanded")==="true"){
                    if(socioFichaActual?.modoEdicion&&!window.confirm("Hay cambios sin guardar. ¿Cerrar la ficha y descartarlos?"))return;
                    socioRestaurarFichaEditor();detalleActual.remove();nombre.setAttribute("aria-expanded","false");return;
                }
                crearFicha(persona,fila,nombre);
            });
            tarjeta.append(nombre);
            if(persona.dirigente_id){
                const cargo=[persona.cargo_dirigencial,persona.cargo_sindical,persona.cargo_dirigente,persona.nombre_cargo].find(v=>v!==undefined&&v!==null&&String(v).trim());
                const etiqueta=document.createElement("span");etiqueta.className="socio-list-leadership-badge";etiqueta.textContent=cargo?"Dirigente · "+String(cargo):"Dirigente";tarjeta.append(etiqueta);
            }
            celda.append(tarjeta);fila.append(celda);
        });
        if(fila.children.length===1){const vacia=document.createElement("td");vacia.className="socio-list-grid-cell socio-list-grid-empty";vacia.setAttribute("aria-hidden","true");fila.append(vacia);}
        cuerpo.append(fila);
    }
}
function socioCalcularIndicadoresDesdeBaseDatos(registros=[], camposConfig=[], vigenciasActivas=[]) {
    const normalizar = valor => String(valor ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "").trim();
    const campos = Array.isArray(camposConfig) ? camposConfig : [];
    const campoEstado = campos.find(c => {
        const claves = [c?.key, c?.campo_key, c?.label, c?.etiqueta, c?.encabezado_origen]
            .map(normalizar).filter(Boolean);
        return claves.some(k => ["ESTADO", "ESTADOAFILIACION", "SITUACION", "SITUACIONLABORAL", "ESTADOSOCIO", "ESTADODELSOCIO"].includes(k));
    });
    if (!campoEstado) return { disponible: false, motivo: "No se encontró la columna de estado de la BASE DE DATOS." };
    const personas = (Array.isArray(registros) ? registros : []).filter(r => r && r.persona_id);
    const desvinculados = personas.filter(r => {
        const datos = r.datos && typeof r.datos === "object" ? r.datos : {};
        const estado = normalizar(datos[campoEstado.key ?? campoEstado.campo_key]);
        return ["DESVINCULADO", "DESVINCULADA", "DESVINCULADOS", "DESVINCULADAS", "INACTIVO", "INACTIVA", "BAJA", "NO VIGENTE", "NOVIGENTE"].map(normalizar).includes(estado);
    }).length;
    const dirigentes = (Array.isArray(vigenciasActivas) ? vigenciasActivas : []).filter(v => v && (String(v.rut || "").trim() || String(v.titular || "").trim())).length;
    return { disponible: true, personas: personas.length, vigentes: Math.max(0, personas.length - desvinculados), desvinculadas: desvinculados, dirigentes, campoEstado: campoEstado.key ?? campoEstado.campo_key };
}

async function consultarListadoSocios() {
    const contexto = NEOMEC.contextoActivo;
    const boton = document.getElementById("socioListRefreshButton");
    const resumen = document.getElementById("socioListSummary");
    const mensaje = document.getElementById("socioListMessage");
    const cuerpo = document.getElementById("socioListBody");
    if (!contexto || contexto.tipo !== "SINDICATO" || !["PRESIDENTE","SECRETARIO","TESORERO"].includes(normalizarCargoSindical(contexto.cargo))) {
        mensaje.textContent = "Acceso denegado: solo presidente, secretario o tesorero del sindicato activo pueden consultar este listado.";
        return false;
    }
    boton.disabled = true;
    mensaje.textContent = "Consultando el registro sindical en Supabase…";
    resumen.textContent = "Cargando listado…";
    cuerpo.replaceChildren();
    try {
        // Gestión de Socios debe mostrar la base sindical flexible cuando existe.
        // No se exige RUT, nombre fijo ni afiliación para listar/abrir una ficha.
        const [flexResult,configResult,vigenciaResult] = await Promise.all([
            supabaseClient.rpc("neomec_listar_registros_socios", {p_sindicato_id:contexto.entidadId}),
            socioLeerConfigSupabase().then(data=>({data,error:null})).catch(error=>({data:[],error})),
            supabaseClient.from("neomec_vigencia_cargos").select("id,nivel,cargo_codigo,cargo_etiqueta,titular,rut,vigente_desde,vigente_hasta,es_actual").eq("sindicato_id",contexto.entidadId).eq("nivel","SINDICATO").eq("es_actual",true)
        ]);
        if(flexResult.error) throw flexResult.error;
        if(vigenciaResult.error) throw vigenciaResult.error;
        const registrosFlex=Array.isArray(flexResult.data)?flexResult.data:[];
        const filasConfig=Array.isArray(configResult.data)?configResult.data:[];
        neomecListadoSociosCamposConfig=filasConfig;
        neomecListadoSociosConfigSindicatoId=contexto.entidadId;
        const hoy=new Date();hoy.setHours(0,0,0,0);
        const vigenciasActivas=(Array.isArray(vigenciaResult.data)?vigenciaResult.data:[]).filter(v=>{
            const desde=!v.vigente_desde||new Date(v.vigente_desde+"T00:00:00")<=hoy;
            const hasta=!v.vigente_hasta||new Date(v.vigente_hasta+"T23:59:59")>=hoy;
            return desde&&hasta;
        });
        const normalizarNombre=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().replace(/[^A-Z0-9]/g," ").trim().replace(/\s+/g," ");
        if(registrosFlex.length){
            // La incorporación de una persona a la base de datos es independiente
            // de su afiliación sindical. Una afiliación histórica/inactiva no debe
            // ocultar a la persona ni convertirla en una nueva afiliación.
            // Solo quedan pendientes las filas que aún no tienen persona_id.
            const registrosPersonas=registrosFlex.filter(registro=>registro&&registro.persona_id);
            const registrosPendientes=registrosFlex.length-registrosPersonas.length;
            // socioLeerConfigSupabase entrega directamente el arreglo de filas.
            const config=socioConstruirCamposBaseSindical(filasConfig);
            const campoNombre=config.find(x=>x.rol_sistema==="nombre")||config.find(x=>["nombre","nombrecompleto","nombres","nombresempleado","trabajador","empleado"].includes(socioImportNormalizar(x.label))||["nombre","nombrecompleto","nombres","nombresempleado","trabajador","empleado"].includes(socioImportNormalizar(x.encabezado_origen)));
            const campoRut=config.find(x=>x.rol_sistema==="rut")||config.find(x=>socioImportNormalizar(x.label)==="rut"||socioImportNormalizar(x.encabezado_origen)==="rut");
            neomecListadoSociosDatos=registrosPersonas.map((registro,index)=>{
                const datos=registro.datos&&typeof registro.datos==="object"?registro.datos:{};
                let etiqueta=campoNombre?String(datos[campoNombre.key]??"").trim():"";
                if(!etiqueta){
                    const clavesIdentidad=new Set(["rut","run","dv","digito","digito_verificador","id","id_socio","id_persona","registro_id","codigo"]);
                    const primerCampo=config.find(c=>{
                        const clave=socioImportNormalizar(c.key);
                        return c.visible!==false&&c.rol_sistema!=="rut"&&!clavesIdentidad.has(clave)&&String(datos[c.key]??"").trim()!=="";
                    });
                    if(primerCampo)etiqueta=String(datos[primerCampo.key]).trim();
                }
                const rutPersona=String(registro.persona_rut||"").trim();
                const rutOrigen=String(campoRut?datos[campoRut.key]:"").trim();
                const campoDv=config.find(x=>["dv","digito","digitoverificador"].includes(socioImportNormalizar(x.key)));
                const dvOrigen=String(campoDv?datos[campoDv.key]:"").trim().toUpperCase();
                const rutOrigenNormalizado=normalizarRutSocio(rutOrigen);
                const dvNormalizado=normalizarRutSocio(dvOrigen);
                const rutDesdeOrigen=dvNormalizado && !rutOrigenNormalizado.endsWith(dvNormalizado)
                    ? rutOrigen+"-"+dvOrigen : rutOrigen;
                // persona_rut ya viene completo desde personas; no volver a agregarle el DV.
                // En datos de planilla, incorporar el DV solo cuando aún no está incluido.
                const rutCompleto=normalizarRutSocio(rutPersona || rutDesdeOrigen);
                // La identificación institucional se realiza exclusivamente por RUT completo.
                const vigencia=vigenciasActivas.find(v=>normalizarRutSocio(v.rut)===rutCompleto&&rutCompleto);
                return { _registroFlexible:true, registroFlexible:registro, registro_id:registro.registro_id,
                    nombre:String(registro.persona_nombre||etiqueta||`Registro ${registro.fila_origen||index+1}`),
                    // Conservar el RUT completo para la ficha; la comparación institucional
                    // ya se hizo con rutCompleto normalizado contra neomec_vigencia_cargos.
                    rut:rutPersona || rutDesdeOrigen, datos,
                    afiliacion_id:registro.afiliacion_id||null, persona_nombre:registro.persona_nombre||null,
                    dirigente_id:vigencia?.id||null, cargo_dirigencial:vigencia?.cargo_etiqueta||vigencia?.cargo_codigo||null,
                    vigencia_dirigencial:vigencia||null };
            });
            const collator=new Intl.Collator("es-CL",{sensitivity:"base",numeric:true});
            neomecListadoSociosDatos.sort((a,b)=>collator.compare(a.nombre||"",b.nombre||"") || Number(a.registroFlexible?.fila_origen||0)-Number(b.registroFlexible?.fila_origen||0));
            const indicadores=socioCalcularIndicadoresDesdeBaseDatos(registrosFlex,filasConfig,vigenciasActivas);
            resumen.replaceChildren();
            if(indicadores.disponible){
                const tarjetas=[
                    [indicadores.personas,"Personas incorporadas a la base de datos"],
                    [indicadores.vigentes,"Socios activos"],
                    [indicadores.desvinculadas,"Personas desvinculadas"],
                    [indicadores.dirigentes,"Dirigentes identificados"]
                ];
                tarjetas.forEach(([valor,etiqueta])=>{const tarjeta=document.createElement("div");tarjeta.className="socio-list-stat";const numero=document.createElement("strong");numero.textContent=String(valor);const texto=document.createElement("span");texto.textContent=etiqueta;tarjeta.append(numero,texto);resumen.append(tarjeta);});
            }else{
                const aviso=document.createElement("div");aviso.className="socio-list-stat";aviso.textContent="No se pueden calcular los indicadores: "+indicadores.motivo+" Configura la columna Estado en la BASE DE DATOS; no se sustituirá por el estado de afiliación.";resumen.append(aviso);
            }
            if(registrosPendientes){
                const pendientes=document.createElement("div");pendientes.className="socio-list-stat";
                const numeroPendientes=document.createElement("strong");numeroPendientes.textContent=String(registrosPendientes);
                const textoPendientes=document.createElement("span");textoPendientes.textContent="Filas conservadas en base de cálculo pendientes de vinculación";
                pendientes.append(numeroPendientes,textoPendientes);resumen.append(pendientes);
            }
            renderizarListadoSocios(document.getElementById("socioListSearchInput").value);
            mensaje.textContent=registrosPendientes
                ?`Base de personas actualizada. Se conservan ${registrosPendientes} fila(s) pendientes de asociar a una persona.`
                :"Base de personas actualizada: todas las filas recibidas están asociadas a una persona.";
            return true;
        }
        const { data, error } = await supabaseClient.rpc("neomec_listar_socios_sindicato", { p_sindicato_id: contexto.entidadId });
        if (error) throw error;
        const resultado = data || {};
        neomecListadoSociosDatos = Array.isArray(resultado.listado) ? resultado.listado : (Array.isArray(resultado.personas) ? resultado.personas : []);
        const afiliaciones=neomecListadoSociosDatos.map(x=>x.afiliacion_id).filter(Boolean);
        if(afiliaciones.length){
          const {data:extras,error:extrasError}=await supabaseClient.rpc("neomec_listar_datos_extra_socios",{p_sindicato_id:contexto.entidadId});
          if(!extrasError)(extras||[]).forEach(x=>{const socio=neomecListadoSociosDatos.find(y=>y.afiliacion_id===x.afiliacion_id);if(socio&&x.datos&&typeof x.datos==="object")socio.datos_extra={...(socio.datos_extra||{}),...x.datos};});
        }
        resumen.replaceChildren();
        const avisoLegacy=document.createElement("div");avisoLegacy.className="socio-list-stat";
        avisoLegacy.textContent="Esta vista utiliza el registro tradicional y no contiene la BASE DE DATOS de origen. No se calcularán indicadores de situación desde afiliaciones.";
        resumen.append(avisoLegacy);
        renderizarListadoSocios(document.getElementById("socioListSearchInput").value);
        mensaje.textContent = "Listado actualizado desde Supabase.";
        return true;
    } catch (e) {
        neomecListadoSociosDatos = [];
        resumen.textContent = "No fue posible determinar el total de personas.";
        const tr = document.createElement("tr"); const td = document.createElement("td");
        td.colSpan = 2; td.textContent = "La consulta no se completó. Revisa que esté instalada la función SQL neomec_listar_socios_sindicato. No se muestran datos simulados."; tr.appendChild(td); cuerpo.appendChild(tr);
        mensaje.textContent = "Error de consulta: " + (e.message || String(e));
        return false;
    } finally { boton.disabled = false; }
}
function abrirListadoSocios() {
    cambiarVistaSocios("listado");
    document.getElementById("socioListMessage").textContent = "";
    consultarListadoSocios();
}
async function socioAbrirFichaDesdeListado(rut){
    cambiarVistaSocios("listado");
    if(!neomecListadoSociosDatos.length){const ok=await consultarListadoSocios();if(!ok)return;}
    const normalizar=v=>String(v||"").toUpperCase().replace(/[^0-9K]/g,"");
    const boton=[...document.querySelectorAll(".socio-list-name-button")].find(x=>normalizar(x.dataset.rut)===normalizar(rut));
    if(boton){boton.click();return;}
    const mensaje=document.getElementById("socioListMessage");if(mensaje)mensaje.textContent="No se encontró al socio en el listado actualizado. Comprueba el RUT y vuelve a actualizar.";
}

// Configuración persistente de campos por sindicato en Supabase.
let socioCamposConfigurables = [];
let socioCamposPendientesEliminar = [];
function socioEtiquetaCampo(key){
    const conocidas={nombre:"Nombre",rut:"RUT",calidad:"Calidad",estado:"Estado",fecha_ingreso:"Fecha de ingreso",genero:"Género",correo:"Correo electrónico",telefono:"Teléfono",empresa_empleadora:"Empresa empleadora",centro_trabajo:"Centro de trabajo",cargo_funcion:"Cargo o función",departamento:"Departamento",fecha_inicio_laboral:"Fecha de inicio laboral",tipo_contrato:"Tipo de contrato",jornada:"Jornada",afiliacion_id:"ID afiliación",dirigente_id:"ID dirigencia"};
    return conocidas[key]||key.split(".").map(x=>x.replace(/_/g," ")).join(" · ").replace(/\b\w/g,x=>x.toUpperCase());
}

async function socioLeerConfigSupabase(){
    const c=NEOMEC.contextoActivo;
    if(!c||c.tipo!=="SINDICATO"||!c.entidadId) throw new Error("No se pudo identificar el sindicato activo.");
    const {data,error}=await supabaseClient.rpc("neomec_listar_campos_ficha_socios_v2",{p_sindicato_id:c.entidadId});
    if(error) throw error;
    return Array.isArray(data)?data:[];
}
function socioDescubrirCampos(configDB=[]){
    socioCamposCatalogoRaw=Array.isArray(configDB)?configDB:[];
    socioCamposConfigurables=socioConstruirCamposBaseSindical(configDB);
    return socioCamposConfigurables;
}
function socioRenderConfig(){
 const box=document.getElementById("socioConfigFields");
 if(!box)return;
 box.replaceChildren();
 if(!socioCamposConfigurables.length){box.textContent="La base sindical todavía no tiene columnas activas. Puedes agregar la primera.";return;}
 const grupos=new Map();
 socioCamposConfigurables.forEach(field=>{
  const key=socioNormalizarSeccionFicha(field.seccion);
  if(!grupos.has(key))grupos.set(key,[]);
  grupos.get(key).push(field);
 });
 SOCIO_SECCIONES_FICHA.forEach(section=>{
  const fields=grupos.get(section.key)||[];
  if(!fields.length)return;
  const group=document.createElement("section");group.className="socio-config-section";group.dataset.seccion=section.key;
  const heading=document.createElement("h3");heading.textContent=section.label;group.append(heading);
  fields.forEach(field=>{
   const row=document.createElement("div");row.className="socio-config-row socio-config-field-row";row.dataset.campoKey=field.key;
   const info=document.createElement("div");info.className="socio-config-field-info";
   const name=document.createElement("strong");name.textContent=field.label||"Campo sin nombre";
   const origin=document.createElement("small");origin.textContent=field.kind==="custom"?"Columna creada por este sindicato":`Encabezado original: ${field.encabezado_origen||field.key}`;
   info.append(name,origin);
   const makeInput=(caption,value,onchange,max=120)=>{
    const label=document.createElement("label");label.className="socio-config-name";label.textContent=caption;
    const input=document.createElement("input");input.type="text";input.value=value??"";input.maxLength=max;
    input.addEventListener("input",()=>{onchange(input.value);name.textContent=field.label||"Campo sin nombre";});label.append(input);return label;
   };
   const visibleName=makeInput("Nombre que aparece en la ficha",field.label,v=>field.label=v,100);
   const excelName=makeInput("Encabezado de origen",field.encabezado_origen,v=>field.encabezado_origen=v,180);
   const makeSelect=(caption,options,value,onchange)=>{
    const label=document.createElement("label");label.className="socio-config-name";label.textContent=caption;
    const select=document.createElement("select");options.forEach(([v,t])=>{const option=document.createElement("option");option.value=v;option.textContent=t;select.append(option);});
    select.value=value??"";select.addEventListener("change",()=>onchange(select.value));label.append(select);return label;
   };
   const sectionSelect=makeSelect("Sección de la ficha",SOCIO_SECCIONES_FICHA.map(x=>[x.key,x.label]),field.seccion||"otros",value=>{field.seccion=value;socioRenderConfig();});
   const typeSelect=makeSelect("Tipo de dato",[["text","Texto"],["number","Número"],["date","Fecha"],["boolean","Sí / No"]],socioTipoPersistible(field.tipo),value=>field.tipo=value);
   const roleSelect=makeSelect("Función interna",[["","Sin función especial"],["rut","Identificador del socio (RUT)"],["nombre","Nombre del socio"],["fecha_ingreso","Fecha de ingreso sindical"]],field.rol_sistema||"",value=>field.rol_sistema=value||null);
   const visibility=makeSelect("Presentación en la ficha",[["visible","Mostrar"],["hidden","Ocultar"]],field.visible===false?"hidden":"visible",value=>field.visible=value==="visible");
   const actions=document.createElement("div");actions.className="socio-config-actions";
   const remove=document.createElement("button");remove.type="button";remove.className="secondary-button";remove.textContent="Quitar columna";
   const protectedRut=field.rol_sistema==="rut"||field.key==="rut"||socioImportNormalizar(field.label)==="rut"||socioImportNormalizar(field.encabezado_origen)==="rut";
   remove.disabled=protectedRut;remove.title=protectedRut?"El campo RUT está protegido como identificador.":"La columna quedará inactiva; sus valores históricos no se borrarán.";
   remove.addEventListener("click",()=>{
    if(!window.confirm(`¿Quitar «${field.label}» de la estructura activa? Los valores guardados no se borrarán.`))return;
    if(!socioCamposPendientesEliminar.includes(field.key))socioCamposPendientesEliminar.push(field.key);
    socioCamposConfigurables=socioCamposConfigurables.filter(item=>item.key!==field.key);
    socioRenderConfig();
   });
   actions.append(remove);
   row.append(info,visibleName,excelName,sectionSelect,typeSelect,roleSelect,visibility,actions);
   group.append(row);
  });
  box.append(group);
 });
}

async function socioCargarConfiguracion(){
    const status=document.getElementById("socioConfigStatus");status.textContent="Consultando las columnas definidas para el sindicato activo…";
    try{const cfg=await socioLeerConfigSupabase();socioDescubrirCampos(cfg);socioCamposPendientesEliminar=[];socioRenderConfig();status.textContent=`${socioCamposConfigurables.length} columnas activas. Puedes modificar sus nombres, encabezados, secciones, tipos y presentación; los cambios se aplican al guardar.`;}
    catch(e){status.textContent="No se pudo cargar la configuración desde Supabase: "+(e.message||e);}
}
function socioAgregarColumna(){
 const nombre=window.prompt("Nombre del nuevo campo:");
 if(!nombre||!nombre.trim())return;
 const label=nombre.trim();
 if(socioCamposConfigurables.some(field=>String(field.label||"").trim().toLocaleLowerCase("es-CL")===label.toLocaleLowerCase("es-CL"))){window.alert("Ya existe un campo con ese nombre.");return;}
 const base=socioCrearClaveCampo(label);let key=base,suffix=2;
 const keys=new Set(socioCamposConfigurables.map(field=>field.key));
 while(keys.has(key))key=`${base}_${suffix++}`;
 socioCamposPendientesEliminar=socioCamposPendientesEliminar.filter(x=>x!==key);
 socioCamposConfigurables.push({key,label,encabezado_origen:label,visible:true,kind:"custom",tipo:"text",seccion:"otros",rol_sistema:null,activo:true,orden:socioCamposConfigurables.length});
 socioRenderConfig();
}
async function socioGuardarConfiguracion(){
    const status=document.getElementById("socioConfigStatus"),c=NEOMEC.contextoActivo,btn=document.getElementById("socioConfigSave");
    if(!c||c.tipo!=="SINDICATO"||!c.entidadId){status.textContent="No se identificó el sindicato activo.";return;}
    if(socioCamposConfigurables.some(f=>!String(f.label||"").trim())){status.textContent="Cada columna debe tener un nombre visible. El encabezado original puede estar vacío o repetido y se conservará sin cambios.";return;}
    const labels=socioCamposConfigurables.map(f=>socioImportNormalizar(f.label));if(new Set(labels).size!==labels.length){status.textContent="Hay nombres visibles repetidos. Cada columna debe distinguirse en la base sindical.";return;}
    const keys=socioCamposConfigurables.map(f=>f.key);if(new Set(keys).size!==keys.length){status.textContent="Hay claves internas duplicadas. No se guardó ningún cambio.";return;}
    const roles=socioCamposConfigurables.map(f=>f.rol_sistema).filter(Boolean);if(new Set(roles).size!==roles.length){status.textContent="Cada función interna (RUT, Nombre o Fecha de ingreso) solo puede asignarse a una columna.";return;}
    btn.disabled=true;status.textContent="Guardando la estructura de columnas de este sindicato…";
    try{
        const payload=socioCamposConfigurables.map((f,i)=>({
            campo_key:f.key,etiqueta:String(f.label).trim(),encabezado_origen:String(f.encabezado_origen??""),
            tipo:socioTipoPersistible(f.tipo),seccion:socioNormalizarSeccionFicha(f.seccion),
            rol_sistema:f.rol_sistema||null,visible:f.visible!==false,orden:i,
            es_personalizado:f.kind==="custom"
        }));
        const {data,error}=await supabaseClient.rpc("neomec_guardar_config_campos_socios",{p_sindicato_id:c.entidadId,p_campos:payload,p_quitadas:[...new Set(socioCamposPendientesEliminar)]});
        if(error)throw error;if(!data?.ok)throw new Error(data?.mensaje||"Supabase no confirmó el guardado.");
        const cfg=await socioLeerConfigSupabase();
        socioDescubrirCampos(cfg);socioCamposPendientesEliminar=[];socioRenderConfig();
        status.textContent=`Configuración guardada: ${data.columnas_activas??socioCamposConfigurables.length} campo(s) disponibles. Los campos ocultos conservan sus valores.`;
    }catch(e){status.textContent="No se guardó la configuración en Supabase. Detalle: "+(e.message||e);}
    finally{btn.disabled=false;}
}

function socioRenderDatabase(){
 const head=document.getElementById("socioDatabaseHead"),body=document.getElementById("socioDatabaseBody");
 const term=(document.getElementById("socioDatabaseSearch").value||"").trim().toLocaleLowerCase("es-CL");
 if(socioFichaActual?.modoEdicion&&!window.confirm("Hay cambios sin guardar. ¿Continuar y descartarlos?"))return;
 socioRestaurarFichaEditor(body.querySelector(".socio-ficha-editor"));head.replaceChildren();body.replaceChildren();
 const config=Array.isArray(socioCamposCatalogoRaw)?socioCamposCatalogoRaw:[];
 const visibles=config.filter(field=>field&&field.activo!==false&&!SOCIO_CAMPOS_TECNICOS.has(String(field.campo_key||""))&&field.visible!==false)
  .map(field=>({key:String(field.campo_key||""),label:String(field.etiqueta||socioEtiquetaCampo(field.campo_key)),orden:Number(field.orden)||0}))
  .sort((a,b)=>a.orden-b.orden||a.label.localeCompare(b.label,"es-CL"));
 if(!visibles.length){const tr=document.createElement("tr"),td=document.createElement("td");td.textContent="No hay campos visibles configurados. Revisa Configurar base de datos.";tr.append(td);body.append(tr);return;}
 const filas=socioRegistrosBaseDatos.map(row=>({source:row,flat:row.datos||{}})).filter(item=>!term||Object.values(item.flat).some(value=>String(value??"").toLocaleLowerCase("es-CL").includes(term))||String(item.source.persona_nombre||"").toLocaleLowerCase("es-CL").includes(term)||String(item.source.persona_rut||"").toLocaleLowerCase("es-CL").includes(term));
 const header=document.createElement("tr");visibles.forEach(field=>{const th=document.createElement("th");th.textContent=field.label;header.append(th);});const fichaHeader=document.createElement("th");fichaHeader.textContent="Ficha";header.append(fichaHeader);head.append(header);
 if(!filas.length){const tr=document.createElement("tr"),td=document.createElement("td");td.colSpan=visibles.length+1;td.textContent=socioRegistrosBaseDatos.length?"No hay registros que coincidan con la búsqueda.":"Todavía no hay registros incorporados para este sindicato.";tr.append(td);body.append(tr);}
 filas.forEach(({source,flat})=>{
  const tr=document.createElement("tr");
  visibles.forEach(field=>{const td=document.createElement("td"),value=flat[field.key];td.textContent=value!==undefined&&value!==null&&String(value).trim()!==""?String(value):"—";tr.append(td);});
  const td=document.createElement("td"),button=document.createElement("button");button.type="button";button.className="socio-list-details-button";button.textContent="Ver ficha";button.setAttribute("aria-expanded","false");td.append(button);tr.append(td);body.append(tr);
  button.addEventListener("click",()=>{
   const old=body.querySelector(".socio-database-detail-row");
   if(old&&old.previousElementSibling===tr){if(socioFichaActual?.modoEdicion&&!window.confirm("Hay cambios sin guardar. ¿Cerrar la ficha y descartarlos?"))return;socioRestaurarFichaEditor();old.remove();button.setAttribute("aria-expanded","false");return;}
   if(socioFichaActual?.modoEdicion&&!window.confirm("Hay cambios sin guardar. ¿Cambiar de registro y descartarlos?"))return;
   socioRestaurarFichaEditor();body.querySelectorAll(".socio-database-detail-row").forEach(row=>row.remove());body.querySelectorAll("button[aria-expanded='true']").forEach(b=>b.setAttribute("aria-expanded","false"));
   const detail=document.createElement("tr");detail.className="socio-database-detail-row";const cell=document.createElement("td");cell.colSpan=visibles.length+1;
   const card=document.createElement("section");card.className="socio-list-detail-card";
   const title=document.createElement("div");title.className="socio-list-detail-heading";const name=document.createElement("strong");name.textContent=source.persona_nombre||"Ficha individual del socio";
   const close=document.createElement("button");close.type="button";close.className="socio-list-close-detail";close.textContent="Cerrar ficha";
   close.addEventListener("click",()=>{if(socioFichaActual?.modoEdicion&&!window.confirm("Hay cambios sin guardar. ¿Cerrar la ficha y descartarlos?"))return;socioRestaurarFichaEditor();detail.remove();button.setAttribute("aria-expanded","false");});
   title.append(name,close);card.append(title);const editor=socioCrearEditorFichaListado(card);cell.append(card);detail.append(cell);tr.after(detail);button.setAttribute("aria-expanded","true");
   const solicitud=++socioFichaSolicitud;
   const item=neomecListadoSociosDatos.find(x=>x.registro_id===source.registro_id);
   socioAbrirFichaRegistroFlexible({...source,vigencia_dirigencial:item?.vigencia_dirigencial||null},editor,solicitud);
  });
 });
 document.getElementById("socioDatabaseSummary").textContent=`${filas.length} fila(s) mostradas de ${socioRegistrosBaseDatos.length} registros de la base sindical.`;
}
function socioAgregarHistorialYActividadSoloConsulta(box, data) {
 const laborales=Array.isArray(data?.historial_laboral)?data.historial_laboral:[];
 const afiliacion=Array.isArray(data?.historial_afiliacion)?data.historial_afiliacion:[];
 const hist=document.createElement("details");hist.className="socio-ficha-section socio-ficha-readonly-section";hist.dataset.seccionFicha="historial";
 const hs=document.createElement("summary");hs.className="socio-ficha-section-toggle";const ht=document.createElement("h4");ht.textContent="Historial conservado (solo consulta)";hs.append(ht);
 const hc=document.createElement("div");hc.className="socio-ficha-section-content";const hb=document.createElement("div");hb.className="socio-ficha-history";
 laborales.forEach((item,i)=>{const p=document.createElement("p");p.textContent=`Antecedente laboral ${i+1} · ${item.vigente?"Vigente":"Anterior"} · `+Object.entries(item||{}).filter(([k,v])=>!['id','afiliacion_id','registrado_por','creado_en','actualizado_en','vigente'].includes(k)&&v!==null&&v!==undefined&&String(v)!=='').map(([k,v])=>`${k.replace(/_/g,' ')}: ${String(v)}`).join(' · ');hb.append(p);});
 afiliacion.forEach((item,i)=>{const p=document.createElement("p");p.textContent=`Movimiento ${i+1} · ${item.evento||"Evento"} · ${item.fecha_evento||"—"} · ${typeof item.detalle==='object'&&item.detalle?JSON.stringify(item.detalle):item.detalle||""}`;hb.append(p);});
 if(!hb.childElementCount){const p=document.createElement("p");p.textContent="No se encontraron movimientos históricos adicionales.";hb.append(p);}hc.append(hb);hist.append(hs,hc);box.append(hist);
 const actividad=document.createElement("details");actividad.className="socio-ficha-section socio-ficha-readonly-section";actividad.dataset.seccionFicha="actividad";
 const as=document.createElement("summary");as.className="socio-ficha-section-toggle";const at=document.createElement("h4");at.textContent="Actividad sindical y participación en NEOMEC (solo consulta)";as.append(at);
 const ac=document.createElement("div");ac.className="socio-ficha-section-content";const datos=data?.actividad&&typeof data.actividad==="object"?data.actividad:{};
 const etiquetas={solicitudes_sindicales:"Solicitudes sindicales",comunicaciones:"Comunicaciones con Secretaría",comunicaciones_interinstitucionales:"Comunicaciones interinstitucionales",asistencias:"Asistencia a reuniones",exposiciones:"Exposiciones",grabaciones:"Grabaciones",participaciones_reuniones:"Participación en reuniones",turnos:"Turnos de palabra",votos:"Votos emitidos",reuniones_asociadas:"Reuniones asociadas"};
 let total=0;Object.entries(etiquetas).forEach(([key,label])=>{const items=Array.isArray(datos[key])?datos[key]:[];total+=items.length;const h=document.createElement("h5");h.textContent=`${label} (${items.length})`;ac.append(h);if(!items.length){const p=document.createElement("p");p.className="socio-ficha-meta";p.textContent="Sin registros para este sindicato.";ac.append(p);}else items.forEach((item,i)=>{const p=document.createElement("p");p.className="socio-ficha-meta";p.textContent=`${label} · ${i+1}: `+(item&&typeof item==="object"?Object.entries(item).map(([k,v])=>`${k.replace(/_/g," ")}: ${v&&typeof v==="object"?JSON.stringify(v):v??"—"}`).join(" · "):String(item));ac.append(p);});});
 if(!total){const p=document.createElement("p");p.textContent="No se encontraron registros de actividad sindical vinculados a esta persona.";ac.append(p);}actividad.append(as,ac);box.append(actividad);
}

async function socioAbrirFichaRegistroFlexible(registro, editorArg=null, solicitudArg=null){
 const panel=editorArg||socioObtenerEditorBusqueda();
 const controles=socioAsegurarControlesFicha(panel);
 const status=controles.status,box=controles.campos;
 const solicitud=solicitudArg??++socioFichaSolicitud;
 const vigente=()=>solicitud===socioFichaSolicitud&&panel.isConnected;
 panel.classList.remove("socio-ficha-solo-lectura-federativa");
 panel.classList.remove("hidden");
 controles.titulo.textContent="Ficha individual del socio";
 controles.eliminar.classList.add("hidden");
 status.textContent="Consultando los datos reales de este registro…";
 try{
  const contexto=NEOMEC.contextoActivo;
  if(!contexto||contexto.tipo!=="SINDICATO"||!contexto.entidadId)throw new Error("No se pudo identificar el sindicato activo.");
  if(!registro?.registro_id)throw new Error("La fila seleccionada no contiene un identificador de registro.");
  const {data:registros,error}=await supabaseClient.rpc("neomec_listar_registros_socios",{p_sindicato_id:contexto.entidadId});
  if(error)throw error;
  if(!vigente())return;
  const completo=(Array.isArray(registros)?registros:[]).find(row=>String(row.registro_id)===String(registro.registro_id));
  if(!completo)throw new Error("Supabase no devolvió el registro seleccionado para este sindicato.");
  if(!completo.datos||typeof completo.datos!=="object"||Array.isArray(completo.datos))throw new Error("El registro no contiene un objeto de datos válido.");
  const datos={...completo.datos};
  if(!Object.keys(datos).length)throw new Error("El registro existe, pero no contiene valores guardados.");
  let fichaInstitucional=null;
  if(completo.persona_id&&completo.afiliacion_id&&completo.persona_rut){
   const consulta=await supabaseClient.rpc("neomec_buscar_persona_socio",{p_sindicato_id:contexto.entidadId,p_rut:completo.persona_rut});
   if(!consulta.error&&consulta.data?.persona?.id===completo.persona_id&&consulta.data?.afiliacion?.id===completo.afiliacion_id)fichaInstitucional=consulta.data;
   else if(consulta.error)console.warn("No se pudo recuperar el historial/actividad de la ficha afiliada:",consulta.error);
  }
  status.textContent="Cargando la configuración de campos…";
  const config=neomecListadoSociosConfigSindicatoId===contexto.entidadId&&neomecListadoSociosCamposConfig.length
   ?neomecListadoSociosCamposConfig:await socioLeerConfigSupabase();
  if(!vigente())return;
  socioDescubrirCampos(config);
  const configurados=socioConstruirCamposBaseSindical(config).filter(field=>field.activo!==false);
  const porClave=new Map(configurados.map(field=>[field.key,field]));
  Object.keys(datos).forEach((key,index)=>{
   if(!porClave.has(key)&&!SOCIO_CAMPOS_TECNICOS.has(key))porClave.set(key,{key,label:socioEtiquetaCampo(key),visible:true,tipo:"text",seccion:"otros",rol_sistema:null,orden:configurados.length+index,activo:true});
  });
  const campos=[...porClave.values()].filter(field=>field.visible!==false).sort((a,b)=>{
   const ordenSeccion=new Map(SOCIO_SECCIONES_FICHA.map((item,i)=>[item.key,i]));
   return (ordenSeccion.get(socioNormalizarSeccionFicha(a.seccion))??99)-(ordenSeccion.get(socioNormalizarSeccionFicha(b.seccion))??99)
     ||Number(a.orden||0)-Number(b.orden||0)||String(a.label).localeCompare(String(b.label),"es-CL");
  });
  if(!campos.length)throw new Error("No hay campos visibles configurados para esta ficha.");
  box.replaceChildren();
  const campoNombre=campos.find(field=>field.rol_sistema==="nombre")||campos.find(field=>["nombre","nombrecompleto","nombres","nombresempleado","trabajador","empleado"].includes(socioImportNormalizar(field.label))||["nombre","nombrecompleto","nombres","nombresempleado"].includes(socioImportNormalizar(field.encabezado_origen)));
  const nombre=campoNombre?String(datos[campoNombre.key]??"").trim():String(completo.persona_nombre||"").trim();
  const vigencia=registro.vigencia_dirigencial||null;
  controles.identidad.textContent=(nombre||`Registro ${completo.fila_origen??""}`)+(vigencia?` · Dirigente · ${vigencia.cargo_etiqueta||vigencia.cargo_codigo}`:"");
  const heading=panel.closest(".socio-list-detail-card")?.querySelector(".socio-list-detail-heading strong");
  if(heading)heading.textContent=nombre||`Registro ${completo.fila_origen??""}`;
  const secciones=new Map();
  const camposDeSeccion=key=>{
   const clave=socioNormalizarSeccionFicha(key);
   if(!secciones.has(clave)){
    const details=document.createElement("details");details.className="socio-ficha-section";details.dataset.seccionFicha=clave;details.open=false;
    const summary=document.createElement("summary");summary.className="socio-ficha-section-toggle";
    const h=document.createElement("h4");h.textContent=socioSeccionLabelFicha(clave);summary.append(h);
    const content=document.createElement("div");content.className="socio-ficha-section-content";
    const fields=document.createElement("div");fields.className="socio-ficha-fields";content.append(fields);details.append(summary,content);box.append(details);secciones.set(clave,fields);
   }
   return secciones.get(clave);
  };
  campos.forEach((campo,index)=>{
   const wrap=document.createElement("label");wrap.className="socio-ficha-field";
   const label=document.createElement("span");label.textContent=campo.label;
   const tipo=socioTipoControlFicha(campo);
   if(socioEsCampoAntiguedadFicha(campo)){
    const campoInicio=campos.find(item=>{const normalizar=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");return normalizar(item.key)==="iniciocontrato"||normalizar(item.label)==="iniciocontrato"||normalizar(item.encabezado_origen)==="iniciocontrato";});
    const shown=document.createElement("span");shown.className="socio-ficha-value socio-ficha-value-box";
    shown.textContent=campoInicio?socioFormatoAntiguedadVisible(datos[campoInicio.key]):"No informado";
    wrap.append(label,shown);
   }else{
    const input=document.createElement("input");input.type=tipo==="boolean"?"checkbox":(["text","number","date","email","tel"].includes(tipo)?tipo:"text");
    input.id=`socioFicha_${panel.dataset.instanceId}_${index}`;
    const valor=datos[campo.key];
    if(input.type==="checkbox")input.checked=valor===true||String(valor).toLowerCase()==="true"||String(valor)==="1";
    else input.value=tipo==="date"?socioValorFechaFicha(valor):(valor==null?"":String(valor));
    input.dataset.flexRecordKey=campo.key;
    if(campo.rol_sistema==="rut"||["rut","run"].includes(socioImportNormalizar(campo.key)))input.readOnly=true;
    label.htmlFor=input.id;wrap.append(label,input);
   }
   camposDeSeccion(campo.seccion).append(wrap);
  });
  socioAgregarHistorialYActividadSoloConsulta(box,fichaInstitucional||{});
  if(!vigente())return;
  socioFichaActual={modoFlexible:true,sindicatoId:contexto.entidadId,registroId:completo.registro_id,afiliacionId:completo.afiliacion_id||null,persona:fichaInstitucional?.persona||null,datosOriginales:datos,datos,registroOriginal:{...completo,vigencia_dirigencial:vigencia},campos,modoEdicion:false,editor:panel};
  controles.modificar.classList.remove("hidden");
  socioFichaEstablecerEdicion(false);
  status.textContent=`Ficha cargada: ${campos.length} campos visibles con sus valores desde Supabase.`;
 }catch(error){
  if(!vigente())return;
  panel.classList.remove("hidden");status.textContent="No se pudo cargar la ficha desde Supabase. Detalle: "+(error.message||error);
 }
}

function socioExportarBaseDatosExcel(){
 try{
  if(typeof XLSX==="undefined"||!XLSX.utils)throw new Error("No está disponible el componente de exportación Excel.");
  const contexto=NEOMEC.contextoActivo;
  if(!contexto||contexto.tipo!=="SINDICATO"||!contexto.entidadId)throw new Error("No se pudo identificar el sindicato activo.");
  if(!Array.isArray(socioRegistrosBaseDatos)||!socioRegistrosBaseDatos.length)throw new Error("Primero actualiza la base sindical para consultar los registros vigentes.");
  const config=Array.isArray(socioCamposCatalogoRaw)?socioCamposCatalogoRaw:[];
  const campos=config.filter(field=>field&&field.activo!==false&&!SOCIO_CAMPOS_TECNICOS.has(String(field.campo_key||""))&&field.visible!==false)
   .map(field=>({key:String(field.campo_key||""),label:String(field.etiqueta||socioEtiquetaCampo(field.campo_key)),orden:Number(field.orden)||0}))
   .sort((a,b)=>a.orden-b.orden||a.label.localeCompare(b.label,"es-CL"));
  if(!campos.length)throw new Error("No hay columnas visibles configuradas para exportar.");
  // Exporta el resultado completo de la consulta vigente de NEOMEC, no el archivo de carga masiva ni solo las filas filtradas en pantalla.
  const filas=[campos.map(c=>c.label),...socioRegistrosBaseDatos.map(row=>campos.map(c=>{
   const v=(row&&row.datos&&typeof row.datos==="object")?row.datos[c.key]:null;
   return v===null||v===undefined?"":(typeof v==="object"?JSON.stringify(v):v);
  }))];
  const ws=XLSX.utils.aoa_to_sheet(filas);
  ws["!cols"]=campos.map(c=>({wch:Math.max(14,Math.min(34,c.label.length+3))}));
  ws["!autofilter"]={ref:XLSX.utils.encode_range({s:{r:0,c:0},e:{r:filas.length-1,c:campos.length-1}})};
  ws["!freeze"]={xSplit:0,ySplit:1,topLeftCell:"A2",activePane:"bottomLeft",state:"frozen"};
  const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,"Base sindical");
  const fecha=new Date().toISOString().slice(0,10);
  const nombre=String(contexto.nombreEntidad||"Sindicato").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-zA-Z0-9]+/g,"_").replace(/^_|_$/g,"")||"Sindicato";
  XLSX.writeFile(wb,`Base_sindical_${nombre}_${fecha}.xlsx`);
  const summary=document.getElementById("socioDatabaseSummary");
  if(summary)summary.textContent=`Excel generado desde la consulta vigente de NEOMEC: ${socioRegistrosBaseDatos.length} registros y ${campos.length} columnas.`;
 }catch(e){const summary=document.getElementById("socioDatabaseSummary");if(summary)summary.textContent="No se pudo exportar la base sindical. "+(e.message||e);}
}

async function socioAbrirBaseDatos(){
 cambiarVistaSocios("visualizar");
 const summary=document.getElementById("socioDatabaseSummary");summary.textContent="Consultando registros y columnas reales en Supabase…";
 try{
  const c=NEOMEC.contextoActivo;if(!c||c.tipo!=="SINDICATO")throw new Error("El contexto activo no corresponde a un sindicato.");
  const [rows,cfg]=await Promise.all([
   supabaseClient.rpc("neomec_listar_registros_socios",{p_sindicato_id:c.entidadId}),
   socioLeerConfigSupabase()
  ]);
  if(rows.error)throw rows.error;
  socioRegistrosBaseDatos=Array.isArray(rows.data)?rows.data:[];
  socioDescubrirCampos(cfg);socioRenderDatabase();
 }catch(e){socioRegistrosBaseDatos=[];summary.textContent="No se pudieron consultar los registros de la base sindical: "+(e.message||e);}
}

function socioHistorialTextoDetalle(detalle){
 if(!detalle||typeof detalle!=='object')return String(detalle??'—');
 return Object.entries(detalle).map(([k,v])=>k.replace(/_/g,' ')+': '+(typeof v==='object'?JSON.stringify(v):String(v))).join(' · ')||'—';
}
function socioHistorialEsTecnico(x){
 const t=String(x.tipo_evento||'').toUpperCase();
 const d=x.detalle||{};
 // La historia institucional admite solo acontecimientos que cambian la
 // trayectoria sindical o laboral de una persona. El resto queda en auditoría.
 const institucionales=new Set(['INCORPORACION','INCORPORACION_SOCIO','ALTA_SOCIO','INSCRIPCION_IMPORTACION',
  'DESVINCULACION','RENUNCIA','CAMBIO_SITUACION_AFILIACION','REINCORPORACION_IMPORTACION',
  'ELIMINACION_SOCIO','ANTECEDENTE LABORAL']);
 if(!institucionales.has(t))return true;
 // Una fila de carga sin fecha efectiva de ingreso no prueba cuándo ocurrió
 // una afiliación; se conserva como dato técnico, no como historia.
 if(t==='INSCRIPCION_IMPORTACION'&&!d.fecha_ingreso_informada)return true;
 if(t==='CAMBIO_SITUACION_AFILIACION'){
  const anterior=d.situacion_anterior,actual=d.situacion_nueva;
  return !(anterior!==undefined&&actual!==undefined&&String(anterior)!==String(actual)) &&
   String(d.tipo_movimiento||'').toUpperCase()!=='ELIMINACION_MANUAL';
 }
 return false;
}
function socioHistorialEtiqueta(x){
 const t=String(x.tipo_evento||'').toUpperCase();
 if(t==='ELIMINACION_SOCIO')return 'Retiro del registro vigente';
 if(t==='REINCORPORACION_IMPORTACION')return 'Reincorporación sindical';
 if(t==='CAMBIO_SITUACION_AFILIACION')return 'Cambio de situación sindical';
 if(t==='INCORPORACION'||t==='INCORPORACION_SOCIO'||t==='ALTA_SOCIO'||t==='INSCRIPCION_IMPORTACION')return 'Ingreso / afiliación';
 if(t==='DESVINCULACION')return 'Desafiliación';
 if(t==='RENUNCIA')return 'Renuncia sindical';
 if(t==='ANTECEDENTE LABORAL')return 'Cambio de antecedente laboral';
 return 'Acontecimiento institucional';
}
function socioHistorialFecha(x){
 const t=String(x.tipo_evento||'').toUpperCase(),d=x.detalle||{};
 if(t==='INSCRIPCION_IMPORTACION'&&d.fecha_ingreso_informada)return d.fecha_ingreso_informada;
 if(t==='ANTECEDENTE LABORAL'&&d.fecha_inicio_laboral)return d.fecha_inicio_laboral;
 if(t==='CAMBIO_SITUACION_AFILIACION'&&d.fecha_efectiva)return d.fecha_efectiva;
 return x.fecha_evento||x.registrado_en||'Fecha no disponible';
}
function socioHistorialFechaPresentacion(valor){
 const fecha=String(valor||'Fecha no disponible');
 const iso=fecha.match(/^(\d{4})-(\d{2})-(\d{2})/);
 if(iso)return `${iso[3]}-${iso[2]}-${iso[1]}`;
 const local=fecha.match(/^(\d{2})-(\d{2})-(\d{4})/);
 if(local)return `${local[1]}-${local[2]}-${local[3]}`;
 return fecha;
}
function socioHistorialValor(v){
 if(v===null||v===undefined||String(v).trim()==='')return 'Sin dato';
 if(typeof v==='boolean')return v?'Sí':'No';
 return String(v);
}
function socioHistorialTransicion(x,anteriorLaboral){
 const t=String(x.tipo_evento||'').toUpperCase(),d=x.detalle||{};
 if(t==='ANTECEDENTE LABORAL'){
  const campos=[['centro_trabajo','Centro de trabajo'],['cargo_funcion','Cargo / función'],['departamento','Departamento'],['tipo_contrato','Tipo de contrato'],['jornada','Jornada'],['vigente','Vigencia']];
  const cambios=campos.filter(([k])=>!anteriorLaboral||String(anteriorLaboral[k]??'')!==String(d[k]??''));
  const anterior=anteriorLaboral?cambios.map(([k,n])=>n+': '+socioHistorialValor(anteriorLaboral[k])).join(' · '):'Sin antecedente laboral anterior';
  const actual=cambios.map(([k,n])=>n+': '+socioHistorialValor(d[k])).join(' · ')||'Sin cambios laborales identificables';
  return {anterior,actual};
 }
 if(t==='CAMBIO_SITUACION_AFILIACION')return {anterior:socioHistorialValor(d.situacion_anterior),actual:socioHistorialValor(d.situacion_nueva)};
 if(t==='REINCORPORACION_IMPORTACION')return {anterior:'Retiro manual registrado',actual:'Reincorporado según base de datos'};
 if(t==='DESVINCULACION'||t==='RENUNCIA')return {anterior:socioHistorialValor(d.situacion_anterior||'Afiliación vigente'),actual:socioHistorialValor(d.situacion_nueva||'Desvinculado')};
 if(t==='ELIMINACION_SOCIO')return {anterior:'Registro vigente',actual:'Registro retirado'};
 if(t==='INCORPORACION'||t==='INCORPORACION_SOCIO'||t==='ALTA_SOCIO'||t==='INSCRIPCION_IMPORTACION')return {anterior:'Sin afiliación registrada',actual:socioHistorialValor(d.estado_nuevo||'Incorporado')};
 return {anterior:'Sin antecedente registrado',actual:'Acontecimiento registrado'};
}
async function socioAbrirHistorial(){
 cambiarVistaSocios('historial');
 const box=document.getElementById('socioHistorialResults'),c=NEOMEC.contextoActivo;
 box.textContent='Consultando movimientos históricos en Supabase…';
 try{
  if(!c||c.tipo!=='SINDICATO')throw new Error('El contexto activo no corresponde a un sindicato.');
  const {data,error}=await supabaseClient.rpc('neomec_historial_socios_listar_admin',{p_sindicato_id:c.entidadId});
  if(error)throw error;
  const filas=(Array.isArray(data)?data:[]).map(x=>({
   id:x.registro_id,fuente:x.fuente,persona_nombre:x.persona_nombre,persona_rut:x.persona_rut,
   tipo_evento:x.tipo_evento,fecha_evento:x.fecha_evento,detalle:x.detalle||{},registrado_en:x.registrado_en
  }));
  const ordenar=(a,b)=>new Date(b.registrado_en||b.fecha_evento||0)-new Date(a.registrado_en||a.fecha_evento||0);
  filas.sort(ordenar);
  const filtro=document.getElementById('socioHistorialSearch').value.trim().toLocaleLowerCase('es-CL');
  const coincide=x=>!filtro||[x.persona_nombre,x.persona_rut,x.tipo_evento].join(' ').toLocaleLowerCase('es-CL').includes(filtro);
  const filtradas=filas.filter(coincide);
  const principales=filtradas.filter(x=>!socioHistorialEsTecnico(x));
  const tecnicos=filtradas.filter(socioHistorialEsTecnico);
  const laboralesAsc=principales.filter(x=>String(x.tipo_evento||'').toUpperCase()==='ANTECEDENTE LABORAL').slice().sort((a,b)=>new Date(a.registrado_en||a.fecha_evento||0)-new Date(b.registrado_en||b.fecha_evento||0));
  const laboralPrevio=new Map();
  laboralesAsc.forEach(x=>{const k=String(x.persona_rut||x.persona_nombre||'');const previo=laboralPrevio.get(k)||null;x._transicion=socioHistorialTransicion(x,previo);laboralPrevio.set(k,x.detalle||{});});
  principales.forEach(x=>{if(!x._transicion)x._transicion=socioHistorialTransicion(x,null);});

  const summary=document.createElement('p');summary.className='socio-stage-note';
  summary.textContent=`${principales.length} acontecimiento(s) institucional(es) y ${tecnicos.length} registro(s) técnico(s). El Secretario decide qué conservar y qué eliminar.`;box.append(summary);
  const admin=document.createElement('div');admin.className='socio-historial-admin';
  const selected=document.createElement('span');selected.className='socio-stage-note';selected.textContent='0 registros seleccionados';
  const btnDelete=document.createElement('button');btnDelete.type='button';btnDelete.className='secondary-button';btnDelete.textContent='Borrar seleccionados';btnDelete.disabled=true;
  const btnAll=document.createElement('button');btnAll.type='button';btnAll.className='danger-button';btnAll.textContent='Borrar todo el historial';
  const btnRestore=document.createElement('button');btnRestore.type='button';btnRestore.className='secondary-button';btnRestore.textContent='Restaurar último borrado';
  admin.append(selected,btnDelete,btnAll,btnRestore);box.append(admin);
  const tabs=document.createElement('div');tabs.className='socio-historial-tabs';
  const btnMov=document.createElement('button');btnMov.type='button';btnMov.className='access-button';btnMov.textContent='Movimientos institucionales';
  const btnTec=document.createElement('button');btnTec.type='button';btnTec.className='secondary-button';btnTec.textContent='Auditoría técnica';
  tabs.append(btnMov,btnTec);box.append(tabs);
  const panelMov=document.createElement('div');panelMov.className='socio-historial-list';
  const panelTec=document.createElement('div');panelTec.className='socio-historial-tech hidden';
  const selectedRows=new Map();
  function actualizarSeleccion(){selected.textContent=`${selectedRows.size} registro(s) seleccionado(s)`;btnDelete.disabled=selectedRows.size===0;}
  function construirTabla(destino,items,esTecnico){
   if(!items.length){const p=document.createElement('p');p.textContent=esTecnico?'No hay registros técnicos para esta búsqueda.':'No hay movimientos institucionales para esta búsqueda.';destino.append(p);return;}
   const wrap=document.createElement('div');wrap.className='socio-database-table-wrap';
   const table=document.createElement('table');table.className='socio-database-table';
   const thead=document.createElement('thead'),trh=document.createElement('tr');
   ['','Fecha','Socio/a','RUT',esTecnico?'Registro técnico':'Acontecimiento',esTecnico?'Detalle original':'Situación anterior → actual'].forEach(v=>{const th=document.createElement('th');th.textContent=v;trh.append(th);});
   thead.append(trh);const tbody=document.createElement('tbody');
   items.forEach(x=>{
    const tr=document.createElement('tr'),tdCheck=document.createElement('td'),check=document.createElement('input');
    check.type='checkbox';check.setAttribute('aria-label','Seleccionar acontecimiento para borrar');
    const key=x.fuente+'|'+x.id;
    check.addEventListener('change',()=>{if(check.checked)selectedRows.set(key,x);else selectedRows.delete(key);actualizarSeleccion();});
    tdCheck.append(check);tr.append(tdCheck);
    const valores=esTecnico?[x.fecha_evento||x.registrado_en||'Fecha no disponible',x.persona_nombre||'—',x.persona_rut||'—',x.tipo_evento||'—',socioHistorialTextoDetalle(x.detalle)]:[socioHistorialFechaPresentacion(socioHistorialFecha(x)),x.persona_nombre||'—',x.persona_rut||'—',socioHistorialEtiqueta(x),x._transicion.anterior+' → '+x._transicion.actual];
    valores.forEach(v=>{const td=document.createElement('td');td.textContent=String(v);tr.append(td);});tbody.append(tr);
   });
   table.append(thead,tbody);wrap.append(table);destino.append(wrap);
  }
  construirTabla(panelMov,principales,false);
  if(tecnicos.length){const note=document.createElement('p');note.className='socio-stage-note';note.textContent='Incluye operaciones internas, importaciones y ajustes técnicos. También puedes eliminarlos.';panelTec.append(note);}
  construirTabla(panelTec,tecnicos,true);
  box.append(panelMov,panelTec);
  btnMov.addEventListener('click',()=>{panelMov.classList.remove('hidden');panelTec.classList.add('hidden');btnMov.className='access-button';btnTec.className='secondary-button';});
  btnTec.addEventListener('click',()=>{panelTec.classList.remove('hidden');panelMov.classList.add('hidden');btnTec.className='access-button';btnMov.className='secondary-button';});

  btnDelete.addEventListener('click',async()=>{
   const registros=Array.from(selectedRows.values());
   if(!registros.length)return;
   if(!confirm(`¿Borrar ${registros.length} acontecimiento(s) seleccionado(s) del historial de este sindicato? Se guardará un respaldo recuperable.`))return;
   btnDelete.disabled=true;
   try{
    const r=await supabaseClient.rpc('neomec_socios_historial_borrar_seleccion',{p_sindicato_id:c.entidadId,p_items:registros.map(x=>({fuente:x.fuente,registro_id:x.id}))});if(r.error)throw r.error;
    alert('Los registros seleccionados se eliminaron en una sola operación. Puedes recuperar el conjunto completo desde esta misma herramienta.');
    await socioAbrirHistorial();
   }catch(e){alert('No se pudo completar el borrado: '+(e.message||e));btnDelete.disabled=false;}
  });
  btnAll.addEventListener('click',async()=>{
   if(!confirm('¿Seguro que deseas borrar TODO el historial de este sindicato? Se eliminarán movimientos institucionales y registros técnicos. Los socios, fichas y afiliaciones NO se borrarán. Se guardará un respaldo recuperable.'))return;
   btnAll.disabled=true;
   try{
    const r=await supabaseClient.rpc('neomec_socios_historial_borrar',{p_sindicato_id:c.entidadId,p_modo:'TODO',p_fuente:null,p_registro_id:null});if(r.error)throw r.error;
    alert('El historial del sindicato quedó vacío. El respaldo quedó disponible para restauración.');
    await socioAbrirHistorial();
   }catch(e){alert('No se pudo vaciar el historial: '+(e.message||e));btnAll.disabled=false;}
  });
  btnRestore.addEventListener('click',async()=>{
   if(!confirm('¿Restaurar el último historial eliminado de este sindicato?'))return;
   btnRestore.disabled=true;
   try{
    const r=await supabaseClient.rpc('neomec_socios_historial_restaurar_ultimo',{p_sindicato_id:c.entidadId});if(r.error)throw r.error;
    alert('El último historial eliminado fue restaurado.');await socioAbrirHistorial();
   }catch(e){alert('No se pudo restaurar: '+(e.message||e));btnRestore.disabled=false;}
  });
 }catch(e){box.textContent='No se pudo consultar el historial real. '+(e.message||e);}
}
function volverContextoDesdeSocios(){ mostrarPantalla("contextToolsCard"); }


document.getElementById("agendaMesAnterior")?.addEventListener("click",()=>{agendaOcultarAccionesDia(false);agendaCalendarioEstado.mes.setMonth(agendaCalendarioEstado.mes.getMonth()-1);agendaDibujarCalendario();});
document.getElementById("agendaMesSiguiente")?.addEventListener("click",()=>{agendaOcultarAccionesDia(false);agendaCalendarioEstado.mes.setMonth(agendaCalendarioEstado.mes.getMonth()+1);agendaDibujarCalendario();});
// La navegación de eventos se atiende en el listener global para sobrevivir a cualquier reconstrucción del visor.
document.getElementById("agendaIrFechaForm")?.addEventListener("submit",e=>{e.preventDefault();try{agendaIrAFecha(document.getElementById("agendaIrFecha")?.value);}catch(err){agendaCalendarioMensaje(err.message||String(err),true);}});
document.getElementById("agendaCrearReunionForm")?.addEventListener("submit",async e=>{e.preventDefault();try{await agendaGuardarEvento("REUNION",e.currentTarget);agendaCalendarioMensaje("Reunión programada en el calendario.");}catch(err){agendaCalendarioMensaje(err.message||String(err),true);}});
document.getElementById("agendaEventoTipoReunion")?.addEventListener("change",agendaDibujarParticipantesReunion);
document.addEventListener("keydown",e=>{if(e.key==="Escape")agendaCerrarModal();});
document.getElementById("agendaCrearCompromisoForm")?.addEventListener("submit",async e=>{e.preventDefault();try{await agendaGuardarEvento("COMPROMISO_TESORERIA",e.currentTarget);agendaCalendarioMensaje("Compromiso registrado en el calendario.");}catch(err){agendaCalendarioMensaje(err.message||String(err),true);}});
// La selección del día se delega directamente en el calendario para que también
// respondan las fechas visibles del mes anterior y del siguiente.
document.getElementById("agendaCalendario")?.addEventListener("click",e=>{
 // Los botones de creación deben continuar hasta el listener global que abre el formulario.
 if(e.target.closest("[data-agenda-dia-crear]"))return;
 const numero=e.target.closest("[data-agenda-numero-fecha]");
 if(numero){e.preventDefault();e.stopPropagation();agendaActivarAccionesDia(numero.dataset.agendaNumeroFecha);return;}
 const evento=e.target.closest("[data-agenda-evento-fecha]");
 if(evento){e.preventDefault();e.stopPropagation();agendaSeleccionarDia(evento.dataset.agendaEventoFecha);return;}
 const celda=e.target.closest("[data-agenda-celda-fecha]");
 if(celda){e.preventDefault();e.stopPropagation();agendaSeleccionarDia(celda.dataset.agendaCeldaFecha);}
});

document.addEventListener("click",async e=>{
 // Captura desde document: las flechas están fuera del calendario y el manejador
 // no depende de listeners instalados en nodos que puedan ser reemplazados.
 const origen=e.target;
 const botonNavegacionEvento=origen instanceof Element ? origen.closest("#agendaEventoAnterior, #agendaEventoSiguiente") : null;
 if(botonNavegacionEvento){
  e.preventDefault();
  e.stopPropagation();
  agendaOcultarAccionesDia(false);
  agendaNavegarEvento(botonNavegacionEvento.id==="agendaEventoAnterior"?-1:1);
  return;
 }
 const dentroCalendario=origen instanceof Element && Boolean(origen.closest("#agendaCalendario"));
 const crearDia=e.target.closest("[data-agenda-dia-crear]");
 if(!dentroCalendario&&!crearDia)agendaOcultarAccionesDia(true);
 const cerrar=e.target.closest("[data-agenda-cerrar-modal]");if(cerrar){agendaCerrarModal();return;}
 if(crearDia){e.preventDefault();e.stopPropagation();agendaAbrirModal(crearDia.dataset.agendaDiaCrear);return;}

 const copiar=e.target.closest("[data-agenda-copiar-codigo]");if(copiar){await agendaCopiarCodigo(copiar.dataset.agendaCopiarCodigo);return;}
 const estado=e.target.closest("[data-agenda-estado]");if(estado){try{await agendaActualizarEstado(estado.dataset.agendaEstado,estado.dataset.agendaNuevoEstado);}catch(err){agendaCalendarioMensaje(err.message||String(err),true);}return;}
 const eliminar=e.target.closest("[data-agenda-eliminar]");if(eliminar){try{await agendaEliminarEvento(eliminar.dataset.agendaEliminar);}catch(err){agendaCalendarioMensaje(err.message||String(err),true);}}
}, true);

document.addEventListener("click", function(event) {
    const control = event.target && event.target.closest ? event.target.closest("#agendaCrearMatriz, #agendaUtilizar, #agendaMatrizVolver, #agendaUsoVolver, #agendaMatrizGuardar, [data-agenda-quitar-persona], [data-agenda-quitar-reunion]") : null;
    if (!control) return;
    const id = control.id;
    if (id === "agendaCrearMatriz") abrirAccesoAgenda("agendaMatrizAcceso");
    if (id === "agendaUtilizar") abrirAccesoAgenda("agendaUsoAcceso");
    if (id === "agendaMatrizVolver" || id === "agendaUsoVolver") mostrarAgendaInicio();
    if (id === "agendaMatrizGuardar") guardarAgendaMatriz();
    if (control.dataset.agendaQuitarPersona) { agendaMatrizEstado.personas = agendaMatrizEstado.personas.filter(p => p.id !== control.dataset.agendaQuitarPersona); agendaMatrizEstado.reuniones.forEach(r => delete r.celdas[control.dataset.agendaQuitarPersona]); dibujarAgendaMatriz(); }
    if (control.dataset.agendaQuitarReunion) { agendaMatrizEstado.reuniones = agendaMatrizEstado.reuniones.filter(r => r.id !== control.dataset.agendaQuitarReunion); dibujarAgendaMatriz(); }
});
document.addEventListener("change", function(event) {
    const el = event.target;
    if (!el || !el.dataset) return;
    if (el.dataset.agendaValor) agendaActualizarCelda(el, "agendaValor");
    if (el.dataset.agendaAutorizado) agendaActualizarCelda(el, "agendaAutorizado");
    if (el.dataset.agendaPersonaNombre || el.dataset.agendaPersonaCargo) {
        const id = el.dataset.agendaPersonaNombre || el.dataset.agendaPersonaCargo;
        const persona = agendaMatrizEstado.personas.find(p => p.id === id);
        if (persona) persona[el.dataset.agendaPersonaNombre ? "nombre" : "cargo"] = el.value.trim();
    }
    if (el.dataset.agendaPersonaVinculo) {
        const persona = agendaMatrizEstado.personas.find(p => p.id === el.dataset.agendaPersonaVinculo);
        if (persona) persona.persona_id = el.value || null;
        agendaMatrizMensaje("Vinculación de identidad actualizada. Guarda la matriz para que Mesa Sindical y Tesorería puedan reconocer a esta persona.");
    }
    if (el.dataset.agendaReunionNombre) {
        const reunion = agendaMatrizEstado.reuniones.find(r => r.id === el.dataset.agendaReunionNombre);
        if (reunion) reunion.nombre = el.value.trim();
    }
});
document.getElementById("agendaAgregarPersonaForm")?.addEventListener("submit", function(event) {
    event.preventDefault(); if (!agendaMatrizEstado.editable) return;
    const nombre = document.getElementById("agendaNuevaPersonaNombre").value.trim(), cargo = document.getElementById("agendaNuevaPersonaCargo").value.trim();
    if (!nombre || !cargo) return;
    const id = agendaIdNuevo(); agendaMatrizEstado.personas.push({ id, nombre, cargo, persona_id: null });
    agendaMatrizEstado.reuniones.forEach(r => { r.celdas[id] = { valor: 0, autorizado: false }; });
    this.reset(); dibujarAgendaMatriz(); agendaMatrizMensaje("Persona agregada. Guarda la matriz para compartir el cambio.");
});
document.getElementById("agendaAgregarReunionForm")?.addEventListener("submit", function(event) {
    event.preventDefault(); if (!agendaMatrizEstado.editable) return;
    const nombre = document.getElementById("agendaNuevaReunionNombre").value.trim(); if (!nombre) return;
    const celdas = {}; agendaMatrizEstado.personas.forEach(p => { celdas[p.id] = { valor: 0, autorizado: false }; });
    agendaMatrizEstado.reuniones.push({ id: agendaIdNuevo(), nombre, celdas }); this.reset(); dibujarAgendaMatriz(); agendaMatrizMensaje("Tipo de reunión agregado. Guarda la matriz para compartir el cambio.");
});

document.addEventListener("DOMContentLoaded", function() {
    // Conectar el menú visible del Archivo Sindical con sus formularios dinámicos.
    document.querySelectorAll("[data-archivo-seccion]").forEach(function(boton) {
        boton.addEventListener("click", function() {
            abrirSeccionArchivoSindical(boton.dataset.archivoSeccion);
        });
    });
    document.getElementById("archivoSindicalDetalleVolver").addEventListener("click", function() {
        document.getElementById("archivoSindicalActasCatalogo")?.classList.add("hidden");
        document.getElementById("archivoSindicalActasFederativasCatalogo")?.classList.add("hidden");
        document.getElementById("archivoSindicalDetalle").classList.add("hidden");
        document.getElementById("archivoSindicalMenu").classList.remove("hidden");
    });
    document.getElementById("archivoDocumentosBuscar").addEventListener("focus", renderizarCatalogoDocumentosSindicales);
    document.getElementById("archivoDocumentosBuscar").addEventListener("input", function () { documentoSindicalSeleccionadoId = null; renderizarCatalogoDocumentosSindicales(); });
    document.getElementById("archivoDocumentosTipoFiltro").addEventListener("change", function () { documentoSindicalSeleccionadoId = null; renderizarCatalogoDocumentosSindicales(); });
    document.addEventListener("click", function (evento) {
        const buscador = document.getElementById("archivoDocumentosBuscar");
        const sugerencias = document.getElementById("archivoDocumentosSugerencias");
        if (buscador && sugerencias && !buscador.contains(evento.target) && !sugerencias.contains(evento.target)) {
            sugerencias.classList.add("hidden");
            buscador.setAttribute("aria-expanded", "false");
        }
    });

    restaurarSesionNEOMEC();

    document.getElementById("loginChoiceButton").addEventListener(
        "click",
        mostrarLogin
    );

    document.getElementById("createAccountChoiceButton").addEventListener(
        "click",
        mostrarCreacionCuenta
    );

    document.getElementById("backFromLoginButton").addEventListener(
        "click",
        volverBienvenida
    );

    document.getElementById("backFromAccountButton").addEventListener(
        "click",
        volverTipoCuenta
    );

    document.getElementById("personalAccountChoiceButton").addEventListener(
        "click",
        mostrarCuentaPersonal
    );

    document.getElementById("unionAccountChoiceButton").addEventListener(
        "click",
        mostrarCuentaSindical
    );

    document.getElementById("federationAccountChoiceButton").addEventListener("click", mostrarCuentaFederacion);
    document.getElementById("backFromFederationFormButton").addEventListener("click", volverTipoCuenta);
    document.getElementById("federationAccountForm").addEventListener("submit", validarSolicitudFederacion);
    document.getElementById("editFederationDataButton").addEventListener("click", editarDatosCuentaFederacion);
    document.getElementById("confirmFederationCreationButton").addEventListener("click", confirmarCreacionCuentaFederacion);
    document.getElementById("finishFederationCreationButton").addEventListener("click", finalizarAltaFederacion);

    document.getElementById("backFromAccountTypeButton").addEventListener(
        "click",
        volverBienvenida
    );

    document.getElementById("backFromUnionFormButton").addEventListener(
        "click",
        volverTipoCuenta
    );

    document.getElementById("unionAccountForm").addEventListener(
        "submit",
        validarSolicitudSindical
    );

    document.getElementById("editUnionDataButton").addEventListener("click", editarDatosCuentaSindical);
    document.getElementById("confirmUnionCreationButton").addEventListener("click", confirmarCreacionCuentaSindical);
    document.getElementById("finishUnionCreationButton").addEventListener("click", finalizarAltaSindical);

    document.getElementById("editAccountButton").addEventListener(
        "click",
        editarCuenta
    );

    document.getElementById("confirmAccountButton").addEventListener(
        "click",
        confirmarCreacionCuenta
    );

    document.getElementById("exitNeomecButton").addEventListener(
        "click",
        salirNEOMEC
    );

    document.getElementById("openContextToolsButton").addEventListener("click", function(){ if(NEOMEC.contextoActivo) mostrarPanelHerramientas(NEOMEC.contextoActivo); });
    document.getElementById("centroSocioForm").addEventListener("submit", enviarCentroComunicacion);
    document.getElementById("centroFederacionEnvioForm").addEventListener("submit", enviarCentroInterinstitucional);
    document.getElementById("centroFederacionSindicatoFiltro").addEventListener("change", function(e){const opt=e.target.options[e.target.selectedIndex];centroFederacionSindicatoSeleccionado=e.target.value||"";centroFederacionSindicatoNombreSeleccionado=centroFederacionSindicatoSeleccionado&&opt?opt.textContent:"";centroInstitucionalSnapshot=null;mostrarCentroSeccion(centroCategoriaActiva==="CASO_LABORAL"?"solicitudes":"comunicaciones");});
    document.getElementById("centroComunicacionesActualizar").addEventListener("click", function(){
        const c=NEOMEC.contextoActivo;
        // La actualización solicitada por la persona debe consultar y volver a pintar
        // siempre el estado actual del servidor, sin reutilizar la instantánea visual.
        centroInstitucionalSnapshot=null;
        if(c&&c.tipo==="FEDERACION"){cargarCentroInterinstitucional();return;}
        cargarCentroComunicaciones();
        if(c&&c.tipo==="SINDICATO"){
            cargarCentroInterinstitucional();
            const b=document.getElementById("bandejaSolicitudesSocios");
            if(b&&!b.classList.contains("hidden"))cargarBandejaSolicitudesSocios(b);
        }
    });
    document.getElementById("centroVerComunicaciones").addEventListener("click", function(){mostrarCentroSeccion("comunicaciones");});
    document.getElementById("centroVerSolicitudes").addEventListener("click", function(){mostrarCentroSeccion("solicitudes");});
    document.getElementById("centroLineaSelector").addEventListener("change", function(e){mostrarCentroSeccion(e.target.value==="institucional"?"institucional":"linea-socios");});
    document.getElementById("centroSolicitudesActualizar").addEventListener("click", function(){if(NEOMEC.contextoActivo&&NEOMEC.contextoActivo.tipo==="PERSONA")cargarMisSolicitudesSindicales();else{const b=document.getElementById("bandejaSolicitudesSocios");if(b)cargarBandejaSolicitudesSocios(b);}});
    document.getElementById("socioOpenConsulta").addEventListener("click", function(){ cambiarVistaSocios("listado"); abrirListadoSocios(); });
    document.getElementById("socioOpenBase").addEventListener("click", function(){ cambiarVistaSocios("base"); });
    document.getElementById("socioOpenConfig").addEventListener("click",function(){cambiarVistaSocios("configurar");socioCargarConfiguracion();});
    document.getElementById("socioOpenHistorial").addEventListener("click", socioAbrirHistorial);
    document.getElementById("socioOpenNuevo").addEventListener("click", function(){ reiniciarFormularioSocio(); cambiarVistaSocios("nuevo"); document.getElementById("socioRut").focus(); });
    document.getElementById("socioBaseBack").addEventListener("click", function(){ cambiarVistaSocios("menu"); });
    document.getElementById("socioHistorialBack").addEventListener("click", function(){ cambiarVistaSocios("menu"); });
    document.getElementById("socioConfigBack").addEventListener("click",function(){cambiarVistaSocios("menu");});
    document.getElementById("socioDatabaseBack").addEventListener("click",function(){cambiarVistaSocios("base");});
    document.getElementById("socioConfigAdd").addEventListener("click",socioAgregarColumna);
    document.getElementById("socioConfigSave").addEventListener("click",socioGuardarConfiguracion);
    document.getElementById("socioDatabaseRefresh").addEventListener("click",socioAbrirBaseDatos);
    document.getElementById("socioDatabaseExport").addEventListener("click",socioExportarBaseDatosExcel);
    document.getElementById("socioDatabaseSearch").addEventListener("input",socioRenderDatabase);
    document.getElementById("socioHistorialLoad").addEventListener("click",socioAbrirHistorial);
    document.getElementById("socioBaseImportar").addEventListener("click",async function(){cambiarVistaSocios("importar");await socioImportCargarPendiente();});
    document.getElementById("socioBaseConfigurar").addEventListener("click",function(){cambiarVistaSocios("configurar");socioCargarConfiguracion();});
    document.getElementById("socioBaseVisualizar").addEventListener("click",socioAbrirBaseDatos);
    document.getElementById("socioBaseEliminar").addEventListener("click",socioEliminarBaseCalculo);
    document.getElementById("socioBaseRestaurar").addEventListener("click",socioRestaurarBaseCalculo);
    document.getElementById("socioImportBack").addEventListener("click",function(){cambiarVistaSocios("base");});
    document.getElementById("socioImportFile").addEventListener("change",function(e){socioImportSeleccionarArchivo(e.target.files&&e.target.files[0]);});
    document.getElementById("socioImportRead").addEventListener("click",socioImportLeerHoja);
    document.getElementById("socioImportCommit").addEventListener("click",socioImportIncorporar);
    document.getElementById("socioImportPendingProcess").addEventListener("click",socioImportProcesarPendiente);
    document.getElementById("socioChooseSearchButton").addEventListener("click", function(){ cambiarVistaSocios("buscar"); document.getElementById("socioBusquedaRut").focus(); });
    document.getElementById("socioChooseNewButton").addEventListener("click", function(){ reiniciarFormularioSocio(); cambiarVistaSocios("nuevo"); document.getElementById("socioRut").focus(); });
    document.getElementById("socioChooseListButton").addEventListener("click", abrirListadoSocios);
    document.getElementById("socioListRefreshButton").addEventListener("click", consultarListadoSocios);
    document.getElementById("socioListSearchInput").addEventListener("input", function(e){ renderizarListadoSocios(e.target.value); });
    document.getElementById("socioListBackButton").addEventListener("click", function(){ document.getElementById("socioListMessage").textContent=""; cambiarVistaSocios("menu"); });
    document.getElementById("socioConsultarButton").addEventListener("click", consultarSocioSolo);
    document.getElementById("socioSearchBackButton").addEventListener("click", function(){ mensajeBusquedaSocio(""); cambiarVistaSocios("menu"); });
    document.getElementById("socioOptionsBackButton").addEventListener("click", function(){ cambiarVistaSocios("menu"); mensajeSocio(""); mensajeBusquedaSocio(""); });
    document.getElementById("buscarSocioRutButton").addEventListener("click", buscarSocioPorRut);
    document.getElementById("socioContinueButton").addEventListener("click", continuarRegistroSocio);
    document.getElementById("socioBackStepButton").addEventListener("click", function(){ document.getElementById("socioStep2").classList.add("hidden"); document.getElementById("socioStep1").classList.remove("hidden"); });
    document.getElementById("socioRut").addEventListener("input", function () { rutSocioConsultado=""; socioYaActivo=false; document.getElementById("socioContinueButton").disabled=true; document.getElementById("socioStep2").classList.add("hidden"); document.getElementById("socioEmpresa").value=""; });
    document.getElementById("socioBusquedaRut").addEventListener("keydown", function(e){ if(e.key==="Enter"){ e.preventDefault(); consultarSocioSolo(); } });
    document.getElementById("socioForm").addEventListener("submit", guardarInscripcionSocio);
    document.getElementById("volverContextoSociosButton").addEventListener("click", volverContextoDesdeSocios);

    document.getElementById("federacionSindicatoListChoiceButton").addEventListener("click", abrirListadoSindicatosFederacion);
    document.getElementById("federacionSindicatosRefreshButton").addEventListener("click", cargarSindicatosFederacion);
    document.getElementById("federacionSindicatosListBackButton").addEventListener("click", function(){ cambiarVistaSindicatosFederacion("opciones"); });
    document.getElementById("federacionSindicatoNewChoiceButton").addEventListener("click", function(){ reiniciarConsultaSindicatoFederacion(); cambiarVistaSindicatosFederacion("afiliar"); document.getElementById("federacionSindicatoRsu").focus(); });
    document.getElementById("federacionSindicatoVerifyButton").addEventListener("click", verificarSindicatoParaAfiliacionFederacion);
    document.getElementById("federacionSindicatoAffiliateButton").addEventListener("click", afiliarSindicatoAFederacion);
    document.getElementById("federacionSindicatoAffiliationAcceptButton").addEventListener("click", function(){
        reiniciarConsultaSindicatoFederacion();
        document.getElementById("federacionSindicatoRsu").value = "";
        cambiarVistaSindicatosFederacion("opciones");
    });
    document.getElementById("federacionSindicatoAffiliationBackButton").addEventListener("click", function(){ reiniciarConsultaSindicatoFederacion(); cambiarVistaSindicatosFederacion("opciones"); });
    document.getElementById("federacionSindicatoRsu").addEventListener("input", reiniciarConsultaSindicatoFederacion);

    window.addEventListener("message", function(event) {
        const frameMEC = document.getElementById("mecFrame");
        if (event.origin !== window.location.origin || !frameMEC || event.source !== frameMEC.contentWindow) return;
        if (event.data && event.data.type === "neomec:back-to-context") { volverDesdeMEC(); return; }
        if (event.data && event.data.type === "neomec:mec-screen") {
            const boton = document.getElementById("neomecGlobalBackButton");
            if (!boton || !document.getElementById("mecCard") || document.getElementById("mecCard").classList.contains("hidden")) return;
            const estaEnMenu = event.data.screen === "menu-principal";
            boton.dataset.mecView = estaEnMenu ? "menu" : "tool";
            boton.textContent = estaEnMenu ? "Volver al contexto" : "↩ Menu";
            boton.setAttribute("aria-label", estaEnMenu ? "Volver al contexto" : "Volver al menú de herramientas laborales");
        }
    });



    document.getElementById("accessForm").addEventListener(
        "submit",
        iniciarAcceso
    );

    document.getElementById("accountForm").addEventListener(
        "submit",
        crearCuentaYPersona
    );
});

// Una diferencia detectada en herramientas laborales dentro del contexto de Secretaría
// se convierte en una comunicación institucional independiente hacia la Federación afiliada.
async function enviarCasoHerramientaAFederacion(msg,responder){
    const rutasSubidas=[];let comunicacionCreada=false;let comunicacionId=null;
    try{
        const usuario=(await supabaseClient.auth.getUser()).data.user,c=NEOMEC.contextoActivo;
        if(!usuario||!NEOMEC.persona)throw new Error("Inicia sesión nuevamente antes de enviar la consulta.");
        if(!c||c.tipo!=="SINDICATO"||normalizarCargoSindical(c.cargo)!=="SECRETARIO"||c.entidadId!==msg.sindicatoId)throw new Error("La consulta debe enviarse desde la Secretaría del sindicato activo.");
        if(!NEOMEC.relaciones.some(r=>r&&r.entidadTipo==="SINDICATO"&&r.entidadId===c.entidadId&&String(r.estado||"").toUpperCase()==="ACTIVA"))throw new Error("No se pudo verificar la relación activa con este sindicato.");
        const {data:federaciones,error:errorFederaciones}=await supabaseClient.rpc("neomec_mis_federaciones_para_comunicar",{p_sindicato_id:c.entidadId});
        if(errorFederaciones)throw errorFederaciones;
        const afiliaciones=(Array.isArray(federaciones)?federaciones:[]).filter(f=>f&&f.federacion_id&&f.federacion_nombre);
        if(afiliaciones.length!==1)throw new Error(afiliaciones.length===0?"No se encontró una Federación afiliada activa para este sindicato.":"La afiliación federativa no es única; debe revisarse antes de enviar.");
        const federacion=afiliaciones[0];
        const esVacaciones=String(msg.herramienta||"").toUpperCase()==="CALCULO_VACACIONES";
        const archivos=esVacaciones&&Array.isArray(msg.archivos)?msg.archivos.slice():[msg.archivo];
        if(!archivos.length||archivos.some(a=>!a)||(esVacaciones&&archivos.length>7))throw new Error("No se recibió una lista válida de PDF para la consulta.");
        for(const archivo of archivos){if(archivo.type!=="application/pdf"||!/\.pdf$/i.test(archivo.name)||archivo.size<=0||archivo.size>25*1024*1024)throw new Error("Cada adjunto debe ser un PDF válido de hasta 25 MB: "+(archivo.name||"archivo sin nombre"));}
        const herramienta=String(msg.herramienta||"HERRAMIENTA_LABORAL").toUpperCase();
        // La comunicación institucional lleva una síntesis breve; el análisis detallado
        // permanece en la herramienta y el antecedente se revisa mediante el PDF adjunto.
        // No copiar texto extraído, datos personales ni JSON del resultado al mensaje.
        const consulta=String(msg.descripcion||"").trim();
        let mensaje="La herramienta laboral detectó un error o una diferencia que requiere revisión institucional.\nHerramienta: "+herramienta+".";
        if(consulta)mensaje+="\nConsulta de Secretaría: "+consulta;
        mensaje=mensaje.slice(0,2000);
        const asunto=("Consulta de herramienta laboral: "+herramienta).slice(0,160);
        comunicacionId=(window.crypto&&crypto.randomUUID)?crypto.randomUUID():null;
        if(!comunicacionId)throw new Error("Este navegador no permite generar un identificador seguro para la comunicación.");
        const {error:errorInsert}=await supabaseClient.from("centro_comunicaciones_interinstitucionales").insert({id:comunicacionId,sindicato_id:c.entidadId,federacion_id:federacion.federacion_id,asunto,mensaje_inicial:mensaje,categoria:"CASO_LABORAL",estado:"RECIBIDA",creado_por_auth_user_id:usuario.id});
        if(errorInsert)throw errorInsert;
        comunicacionCreada=true;
        const archivosMeta=[];
        for(let i=0;i<archivos.length;i++){
            const archivo=archivos[i],nombreSeguro=archivo.name.replace(/[^a-zA-Z0-9._-]/g,"_").slice(-150)||("documento-"+(i+1)+".pdf");
            const idArchivo=(window.crypto&&crypto.randomUUID)?crypto.randomUUID():(Date.now().toString(36)+Math.random().toString(36).slice(2,12));
            const ruta=comunicacionId+"/"+idArchivo+"_"+nombreSeguro;
            const {error:uploadError}=await supabaseClient.storage.from(CENTRO_ARCHIVOS_BUCKET).upload(ruta,archivo,{contentType:"application/pdf",upsert:false});
            if(uploadError)throw uploadError;
            rutasSubidas.push(ruta);archivosMeta.push({comunicacion_id:comunicacionId,subido_por_auth_user_id:usuario.id,nombre_archivo:archivo.name,tipo_mime:"application/pdf",tamano_bytes:archivo.size,ruta_storage:ruta});
        }
        if(archivosMeta.length){const {error:errorMeta}=await supabaseClient.from("centro_comunicaciones_interinstitucionales_archivos").insert(archivosMeta);if(errorMeta)throw errorMeta;}
        responder(true,"Consulta enviada a la Federación afiliada al sindicato. Se adjuntaron "+archivos.length+" PDF para revisar el caso.");
    }catch(error){
        let almacenamientoLimpio=true;
        if(rutasSubidas.length){try{const {error:errorBorrado}=await supabaseClient.storage.from(CENTRO_ARCHIVOS_BUCKET).remove(rutasSubidas);if(errorBorrado)almacenamientoLimpio=false;}catch(_){almacenamientoLimpio=false;}}
        if(comunicacionCreada&&comunicacionId&&almacenamientoLimpio){try{const {error:errorBorrado}=await supabaseClient.from("centro_comunicaciones_interinstitucionales").delete().eq("id",comunicacionId);if(errorBorrado)console.error("NEOMEC - No se pudo revertir la comunicación institucional incompleta:",errorBorrado);}catch(errorBorrado){console.error("NEOMEC - No se pudo revertir la comunicación institucional incompleta:",errorBorrado);}}
        console.error("NEOMEC - No se pudo enviar la consulta institucional desde herramienta laboral:",error);
        responder(false,"No se pudo enviar la consulta a la Federación. "+(error&&error.message?error.message:"Intenta nuevamente.")+(almacenamientoLimpio?"":" No se pudieron limpiar todos los archivos temporales; requiere revisión administrativa."));
    }
}

// Puente autenticado para enviar casos desde las herramientas laborales integradas.
window.addEventListener("message", async function(event) {
    const frame = document.getElementById("mecFrame");
    const msg = event.data;
    if (event.origin !== window.location.origin || !frame || event.source !== frame.contentWindow || !msg || msg.type !== "neomec:solicitud-socio:submit") return;
    const responder = (ok, message) => { try { frame.contentWindow.postMessage({type:"neomec:solicitud-socio:result",requestId:msg.requestId,ok,message},window.location.origin); } catch (_) {} };
    if(String(msg.destinoTipo||"SINDICATO").toUpperCase()==="FEDERACION") { await enviarCasoHerramientaAFederacion(msg,responder); return; }
    const rutasSubidas = [];
    try {
        const usuario = (await supabaseClient.auth.getUser()).data.user;
        if (!usuario || !NEOMEC.persona || !Array.isArray(NEOMEC.afiliacionesSindicales)) throw new Error("Inicia sesión nuevamente y verifica tu afiliación sindical.");
        const afiliacion = NEOMEC.afiliacionesSindicales.find(a => a && a.sindicato_id === msg.sindicatoId && String(a.estado || "").toUpperCase() === "ACTIVA");
        if (!afiliacion || NEOMEC.verificacionAfiliacionSindical !== "VERIFICADA") throw new Error("No se pudo verificar la afiliación activa seleccionada.");
        const esVacaciones = String(msg.herramienta || "").toUpperCase() === "CALCULO_VACACIONES";
        let archivos = esVacaciones && Array.isArray(msg.archivos) ? msg.archivos.slice() : [msg.archivo];
        if (!archivos.length || archivos.some(a => !a) || (esVacaciones && archivos.length > 7)) throw new Error("No se recibió una lista válida de archivos para el caso.");
        for (const archivo of archivos) {
            if (archivo.type !== "application/pdf" || !/\.pdf$/i.test(archivo.name) || archivo.size <= 0 || archivo.size > 25*1024*1024) throw new Error("Cada adjunto debe ser un PDF válido de hasta 25 MB: " + (archivo.name || "archivo sin nombre"));
        }
        if (esVacaciones) {
            const nombreVacaciones = String(msg.resultado && msg.resultado.pdfSeleccionado && msg.resultado.pdfSeleccionado.nombre || "");
            const indiceVacaciones = archivos.findIndex(a => a.name === nombreVacaciones);
            if (indiceVacaciones > 0) archivos.unshift(archivos.splice(indiceVacaciones, 1)[0]);
        }
        const solicitudId = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : null;
        if (!solicitudId) throw new Error("Este navegador no permite generar un identificador seguro para el caso.");
        const adjuntos = [];
        for (let i = 0; i < archivos.length; i++) {
            const archivo = archivos[i];
            const nombreSeguro = archivo.name.replace(/[^a-zA-Z0-9._-]/g,"_").slice(-150) || ("documento-" + (i+1) + ".pdf");
            const ruta = msg.sindicatoId + "/" + solicitudId + "/" + String(i+1).padStart(2,"0") + "_" + nombreSeguro;
            const {error: uploadError} = await supabaseClient.storage.from("neomec-solicitudes-socios").upload(ruta,archivo,{contentType:"application/pdf",upsert:false});
            if (uploadError) throw uploadError;
            rutasSubidas.push(ruta);
            adjuntos.push({nombre_original:archivo.name,ruta_storage:ruta,mime_type:"application/pdf",bytes:archivo.size});
        }
        let rpcError;
        if (esVacaciones) {
            const respuesta = await supabaseClient.rpc("neomec_crear_solicitud_sindical_con_archivos",{
                p_solicitud_id:solicitudId,p_sindicato_id:msg.sindicatoId,p_herramienta:"CALCULO_VACACIONES",
                p_descripcion:String(msg.descripcion||""),p_resultado_original:msg.resultado||{},p_archivos:adjuntos
            });
            rpcError = respuesta.error;
        } else {
            const archivo = adjuntos[0];
            const {error} = await supabaseClient.rpc("neomec_crear_solicitud_sindical",{
                p_solicitud_id:solicitudId,p_sindicato_id:msg.sindicatoId,p_herramienta:String(msg.herramienta||"ANALISIS_LIQUIDACION"),
                p_descripcion:String(msg.descripcion||""),p_resultado_original:msg.resultado||{},p_archivo_nombre:archivo.nombre_original,
                p_archivo_ruta:archivo.ruta_storage,p_archivo_mime:archivo.mime_type,p_archivo_bytes:archivo.bytes
            });
            rpcError = error;
        }
        if (rpcError) throw rpcError;
        responder(true,esVacaciones ? "Caso de vacaciones enviado con " + adjuntos.length + " PDF adjuntos. Quedó registrado en la bandeja privada del sindicato seleccionado." : "Caso enviado correctamente. Quedó registrado en la bandeja privada del sindicato seleccionado.");
    } catch (error) {
        if (rutasSubidas.length) {
            try { await supabaseClient.storage.from("neomec-solicitudes-socios").remove(rutasSubidas); } catch (_) {}
        }
        console.error("NEOMEC - No se pudo enviar la solicitud del socio:",error);
        responder(false,"No se pudo enviar el caso. " + (error && error.message ? error.message : "Intenta nuevamente."));
    }
});
