/* NEOMEC · Archivo Federativo
 * Módulo independiente del flujo de Administración de Actas.
 * Replica el catálogo documental del Archivo Sindical y consulta el PDF
 * original publicado en el Archivo Oficial institucional.
 */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const MAX_BYTES = 25 * 1024 * 1024;
  const MIME_BY_EXTENSION = {
    pdf: "application/pdf",
    doc: "application/msword",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    odt: "application/vnd.oasis.opendocument.text",
    xls: "application/vnd.ms-excel",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ods: "application/vnd.oasis.opendocument.spreadsheet",
    ppt: "application/vnd.ms-powerpoint",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    txt: "text/plain",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png"
  };
  const TIPOS = ["Estatutos", "Convenios", "Acta", "Acuerdo", "Reglamento", "Correspondencia", "Proyecto de Ingresos y Gastos", "Informe de Gestión Económica y Financiera", "Otro"];
  let documentosCache = [];
  let documentoSeleccionadoId = null;

  function normalizar(valor) {
    return String(valor || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("es-CL");
  }

  function tipoDocumento(documento) {
    const tipoGuardado = String(documento?.tipo || "").trim();
    const texto = normalizar([documento?.nombre, documento?.archivo_nombre, documento?.observaciones].join(" "));
    if (texto.includes("informe de gestion economica y financiera")) return "Informe de Gestión Económica y Financiera";
    if (texto.includes("proyecto de ingresos y gastos") || /\bproyecto_ingresos_gastos\b/.test(texto)) return "Proyecto de Ingresos y Gastos";
    return tipoGuardado || "Otro";
  }

  function esTesoreroFederacion() {
    const contexto = typeof NEOMEC !== "undefined" ? NEOMEC.contextoActivo : null;
    return Boolean(contexto && contexto.tipo === "FEDERACION" && contexto.entidadId &&
      ["TESORERO", "TESORERA", "TESORERO/A", "TESORERA/O"].includes(normalizarCargoSindical(contexto.cargo)));
  }

  function esSecretarioFederacion() {
    const contexto = typeof NEOMEC !== "undefined" ? NEOMEC.contextoActivo : null;
    return Boolean(contexto && contexto.tipo === "FEDERACION" && contexto.entidadId &&
      ["SECRETARIO", "SECRETARIA", "SECRETARIO/A", "SECRETARIA/O"].includes(normalizarCargoSindical(contexto.cargo)));
  }

  function documentoPerteneceATesoreria(documento) {
    const tipo = tipoDocumento(documento);
    const observaciones = String(documento?.observaciones || "").trim();
    const marcadoTesoreria = /^NEOMEC_TESORERIA(?::|_ETAPA3:)/i.test(observaciones);
    return marcadoTesoreria || ["Proyecto de Ingresos y Gastos", "Informe de Gestión Económica y Financiera"].includes(tipo);
  }

  function puedeEliminarDocumento(documento) {
    const tipo = tipoDocumento(documento);
    const esDocumentoFinanciero = ["Proyecto de Ingresos y Gastos", "Informe de Gestión Económica y Financiera"].includes(tipo);
    if (esSecretarioFederacion()) return !documentoPerteneceATesoreria(documento);
    if (esTesoreroFederacion()) return esDocumentoFinanciero;
    return false;
  }

  function fechaVisible(valor) {
    if (!valor) return "No informada";
    const fecha = new Date(/^\d{4}-\d{2}-\d{2}$/.test(String(valor)) ? valor + "T12:00:00" : valor);
    return Number.isNaN(fecha.getTime()) ? "No informada" : new Intl.DateTimeFormat("es-CL", { dateStyle: "medium" }).format(fecha);
  }

  function contextoArchivoFederativo() {
    const contexto = typeof NEOMEC !== "undefined" ? NEOMEC.contextoActivo : null;
    const cargo = normalizarCargoSindical(contexto?.cargo);
    return Boolean(contexto && contexto.tipo === "FEDERACION" && contexto.entidadId &&
      ["SECRETARIO", "SECRETARIA", "SECRETARIO/A", "SECRETARIA/O", "PRESIDENTE", "PRESIDENTA", "PRESIDENTE/A", "TESORERO", "TESORERA", "TESORERO/A", "TESORERA/O"].includes(cargo));
  }

  function contextoPuedeSubirDocumentos() {
    // La carga documental general corresponde al Directorio de la Federación:
    // Presidencia, Secretaría y Tesorería vigentes. Las políticas RLS validan
    // nuevamente el cargo y la Federación en la base de datos y en Storage.
    return contextoArchivoFederativo();
  }

  function mostrarMensaje(id, texto) {
    const elemento = $(id);
    if (elemento) elemento.textContent = texto || "";
  }

  function abrirArchivoFederativo() {
    if (!contextoArchivoFederativo()) {
      if (typeof establecerMensaje === "function") {
        establecerMensaje("contextMessage", "Archivo Federativo disponible para Presidencia, Secretaría y Tesorería vigentes de la Federación activa.");
      }
      return;
    }
    // Los cargos vigentes del Directorio pueden consultar y agregar documentos federativos.
    document.querySelectorAll('[data-archivo-federativo-seccion="documentos"]').forEach((boton) => boton.classList.remove("hidden"));
    $("archivoFederativoAgregarDocumento")?.classList.toggle("hidden", !contextoPuedeSubirDocumentos());
    $("archivoFederativoCard").classList.remove("vista-detalle-activa");
    $("archivoFederativoMenu").classList.remove("hidden");
    $("archivoFederativoDetalle").classList.add("hidden");
    mostrarMensaje("archivoFederativoMessage", "");
    mostrarPantalla("archivoFederativoCard");
  }

  function crearCampo(campo) {
    const grupo = document.createElement("div");
    grupo.className = "form-group";
    const etiquetaCampo = document.createElement("label");
    etiquetaCampo.htmlFor = "archivoFederativoCampo_" + campo.id;
    etiquetaCampo.textContent = campo.label;
    grupo.appendChild(etiquetaCampo);
    let control;
    if (campo.type === "textarea") {
      control = document.createElement("textarea");
      control.rows = 3;
    } else if (campo.type === "select") {
      control = document.createElement("select");
      const vacio = document.createElement("option");
      vacio.value = "";
      vacio.textContent = "Seleccionar";
      control.appendChild(vacio);
      campo.options.forEach((valor) => {
        const opcion = document.createElement("option");
        opcion.value = valor;
        opcion.textContent = valor;
        control.appendChild(opcion);
      });
    } else {
      control = document.createElement("input");
      control.type = campo.type;
    }
    control.id = "archivoFederativoCampo_" + campo.id;
    control.name = campo.id;
    if (campo.required) control.required = true;
    if (campo.maxLength) control.maxLength = campo.maxLength;
    if (campo.accept) control.accept = campo.accept;
    if (campo.type !== "file") control.autocomplete = "off";
    grupo.appendChild(control);
    return grupo;
  }

  function abrirSeccion(clave) {
    const menu = $("archivoFederativoMenu");
    const detalle = $("archivoFederativoDetalle");
    const formulario = $("archivoFederativoForm");
    const catalogo = $("archivoFederativoDocumentosCatalogo");
    const actas = $("archivoFederativoActasCatalogo");
    if (!contextoArchivoFederativo()) return;

    $("archivoFederativoDetalleTitulo").textContent = clave === "actas" ? "Actas formalizadas" : "Documentos federativos";
    $("archivoFederativoDetalleDescripcion").textContent = "";
    mostrarMensaje("archivoFederativoFormMessage", "");
    menu.classList.add("hidden");
    detalle.classList.remove("hidden");
    $("archivoFederativoCard").classList.add("vista-detalle-activa");
    formulario.replaceChildren();
    formulario.classList.add("hidden");
    catalogo.classList.toggle("hidden", clave !== "documentos");
    actas.classList.toggle("hidden", clave !== "actas");

    if (clave === "documentos") {
      formulario.classList.add("hidden");
      [
        { id: "archivo", label: "Archivo digital (PDF, Office, texto o imagen; máximo 25 MB)", type: "file", required: true, accept: ".pdf,.doc,.docx,.odt,.xls,.xlsx,.ods,.ppt,.pptx,.txt,.jpg,.jpeg,.png" },
        { id: "titulo", label: "Nombre del documento", type: "text", required: true, maxLength: 180 },
        { id: "tipo", label: "Tipo de documento", type: "select", required: true, options: TIPOS },
        { id: "fecha", label: "Fecha del documento", type: "date", required: true },
        { id: "observaciones", label: "Descripción u observaciones", type: "textarea", maxLength: 2000 }
      ].forEach((campo) => formulario.appendChild(crearCampo(campo)));
      const acciones = document.createElement("div");
      acciones.className = "socio-step-actions archivo-sindical-actions";
      const guardar = document.createElement("button");
      guardar.type = "submit";
      guardar.className = "access-button";
      guardar.textContent = "Guardar documento";
      const limpiar = document.createElement("button");
      limpiar.type = "reset";
      limpiar.className = "secondary-button";
      limpiar.textContent = "Limpiar formulario";
      acciones.append(guardar, limpiar);
      formulario.appendChild(acciones);
      formulario.dataset.seccion = "documentos";
      $("archivoFederativoDetalleVolver").textContent = "Volver a los documentos";
      formulario.querySelector('input[type="file"]').addEventListener("change", (evento) => {
        const archivo = evento.target.files?.[0];
        mostrarMensaje("archivoFederativoFormMessage", archivo
          ? "Archivo seleccionado: " + archivo.name + ". Todavía no se ha subido ni guardado."
          : "");
      });
      const filtroTipo = $("archivoFederativoDocumentosTipoFiltro");
      if (filtroTipo) filtroTipo.value = "";
      const busqueda = $("archivoFederativoDocumentosBuscar");
      if (busqueda) busqueda.value = "";
      documentoSeleccionadoId = null;
      cargarDocumentos();
    } else {
      formulario.dataset.seccion = "";
      $("archivoFederativoDetalleVolver").textContent = "Volver al Archivo Federativo";
      cargarActas();
    }
  }

  async function guardarDocumento(evento) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    if (!formulario.reportValidity()) return;
    const contexto = typeof NEOMEC !== "undefined" ? NEOMEC.contextoActivo : null;
    const archivo = formulario.querySelector('input[type="file"]')?.files?.[0];
    const mensaje = $("archivoFederativoFormMessage");
    const boton = formulario.querySelector('button[type="submit"]');
    if (!contextoPuedeSubirDocumentos()) {
      mensaje.textContent = "Solo Presidencia, Secretaría o Tesorería vigentes de la Federación activa pueden incorporar documentos.";
      return;
    }
    if (!archivo || archivo.size <= 0 || archivo.size > MAX_BYTES) {
      mensaje.textContent = "El archivo debe pesar más de 0 bytes y no superar 25 MB.";
      return;
    }
    const extension = (archivo.name.split(".").pop() || "").toLowerCase();
    const mime = MIME_BY_EXTENSION[extension];
    if (!mime) {
      mensaje.textContent = "El formato del archivo no está permitido.";
      return;
    }
    let ruta = null;
    try {
      boton.disabled = true;
      mensaje.textContent = "Verificando sesión y preparando el registro…";
      const { data: usuarioData, error: usuarioError } = await supabaseClient.auth.getUser();
      if (usuarioError) throw usuarioError;
      const usuario = usuarioData?.user;
      if (!usuario) throw new Error("La sesión de usuario no está activa. Vuelve a ingresar a NEOMEC.");
      const id = crypto.randomUUID();
      const nombreSeguro = archivo.name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
        .replace(/[^A-Za-z0-9._-]/g, "_").replace(/_+/g, "_").slice(-140) || "documento";
      ruta = contexto.entidadId + "/" + id + "/" + nombreSeguro;
      const datos = {
        id,
        federacion_id: contexto.entidadId,
        nombre: $("archivoFederativoCampo_titulo").value.trim(),
        tipo: $("archivoFederativoCampo_tipo").value,
        fecha_documento: $("archivoFederativoCampo_fecha").value,
        vigencia_desde: null,
        vigencia_hasta: null,
        observaciones: $("archivoFederativoCampo_observaciones").value.trim(),
        archivo_nombre: archivo.name,
        archivo_ruta: ruta,
        archivo_mime: mime,
        archivo_bytes: archivo.size,
        creado_por: usuario.id
      };
      mensaje.textContent = "Subiendo el archivo al almacenamiento privado de la Federación…";
      const { error: uploadError } = await supabaseClient.storage.from("neomec-documentos-federativos")
        .upload(ruta, archivo, { contentType: mime, upsert: false });
      if (uploadError) throw uploadError;
      mensaje.textContent = "Archivo recibido. Guardando su ficha en el catálogo…";
      const { error: insertError } = await supabaseClient.from("documentos_federativos").insert(datos);
      if (insertError) {
        const { error: rollbackError } = await supabaseClient.storage.from("neomec-documentos-federativos").remove([ruta]);
        if (rollbackError) console.error("NEOMEC · No se pudo retirar el archivo tras fallar el registro:", rollbackError);
        throw insertError;
      }
      formulario.reset();
      mensaje.textContent = "Documento guardado correctamente en el Archivo Federativo. El archivo quedó en almacenamiento privado y su ficha se incorporó al catálogo.";
      await cargarDocumentos();
    } catch (error) {
      console.error("NEOMEC · Archivo Federativo: guardado documental", error);
      mensaje.textContent = "No se pudo completar el guardado. " + (error?.message || "Comprueba la conexión y los permisos e inténtalo nuevamente.");
    } finally {
      if (boton) boton.disabled = false;
    }
  }

  async function cargarDocumentos() {
    const estado = $("archivoFederativoDocumentosCatalogoEstado");
    const lista = $("archivoFederativoDocumentosCatalogoLista");
    const contexto = typeof NEOMEC !== "undefined" ? NEOMEC.contextoActivo : null;
    if (!contextoArchivoFederativo()) {
      documentosCache = [];
      lista.replaceChildren();
      estado.textContent = "No se ha podido verificar la Federación activa y el cargo autorizado.";
      return;
    }
    estado.textContent = "Consultando documentos de la Federación activa…";
    try {
      const { data, error } = await supabaseClient.from("documentos_federativos")
        .select("id,federacion_id,nombre,tipo,fecha_documento,vigencia_desde,vigencia_hasta,observaciones,archivo_nombre,archivo_ruta,archivo_bytes,creado_en")
        .eq("federacion_id", contexto.entidadId)
        .order("fecha_documento", { ascending: false });
      if (error) throw error;
      documentosCache = Array.isArray(data) ? data : [];
      documentoSeleccionadoId = null;
      renderizarCatalogo();
    } catch (error) {
      console.error("NEOMEC · Archivo Federativo: consulta documental", error);
      documentosCache = [];
      lista.replaceChildren();
      estado.textContent = "No se pudo consultar el catálogo. " + (error?.message || "Verifica la sesión y los permisos de la Federación.");
    }
  }

  function documentosFiltrados() {
    const busqueda = $("archivoFederativoDocumentosBuscar").value.trim().toLocaleLowerCase("es-CL");
    const tipo = normalizar($("archivoFederativoDocumentosTipoFiltro").value);
    return documentosCache.filter((documento) => {
      const coincideTipo = Boolean(tipo) && normalizar(tipoDocumento(documento)) === tipo;
      const conjunto = [documento.nombre, documento.observaciones, documento.archivo_nombre].join(" ").toLocaleLowerCase("es-CL");
      return coincideTipo && (!busqueda || conjunto.includes(busqueda));
    });
  }

  function crearTarjetaDocumento(documento) {
    const tarjeta = document.createElement("article");
    tarjeta.className = "archivo-documento-item";
    const titulo = document.createElement("h4");
    titulo.textContent = documento.nombre;
    const detalle = document.createElement("p");
    const tipo = tipoDocumento(documento);
    detalle.textContent = tipo + " · Fecha: " + fechaVisible(documento.fecha_documento);
    const archivo = document.createElement("p");
    archivo.textContent = documento.archivo_nombre + " · " + (Number(documento.archivo_bytes || 0) / (1024 * 1024)).toFixed(2) + " MB";
    tarjeta.append(titulo, detalle, archivo);
    if (documento.observaciones) {
      const observaciones = document.createElement("p");
      observaciones.textContent = documento.observaciones;
      tarjeta.appendChild(observaciones);
    }
    const abrir = document.createElement("button");
    abrir.type = "button";
    abrir.className = "secondary-button";
    abrir.textContent = "Abrir documento";
    abrir.addEventListener("click", () => abrirDocumento(documento, abrir, false));
    const descargar = document.createElement("button");
    descargar.type = "button";
    descargar.className = "secondary-button";
    descargar.textContent = "Descargar";
    descargar.addEventListener("click", () => abrirDocumento(documento, descargar, true));
    const acciones = document.createElement("div");
    acciones.className = "archivo-documento-acciones archivo-acta-acciones";
    acciones.append(abrir, descargar);
    if (puedeEliminarDocumento(documento)) {
      const eliminar = document.createElement("button");
      eliminar.type = "button";
      eliminar.className = "secondary-button";
      eliminar.textContent = "Eliminar documento";
      eliminar.addEventListener("click", () => eliminarDocumento(documento, eliminar));
      acciones.appendChild(eliminar);
    }
    tarjeta.appendChild(acciones);
    return tarjeta;
  }

  function renderizarCatalogo() {
    const estado = $("archivoFederativoDocumentosCatalogoEstado");
    const lista = $("archivoFederativoDocumentosCatalogoLista");
    const sugerencias = $("archivoFederativoDocumentosSugerencias");
    const busqueda = $("archivoFederativoDocumentosBuscar");
    const filtroTipo = $("archivoFederativoDocumentosTipoFiltro");
    const documentos = documentosFiltrados();
    sugerencias.replaceChildren();
    lista.replaceChildren();

    if (!filtroTipo.value) {
      sugerencias.classList.add("hidden");
      busqueda.setAttribute("aria-expanded", "false");
      estado.textContent = documentosCache.length
        ? "Selecciona un tipo de documento para visualizar los documentos de esa categoría."
        : "Todavía no hay documentos guardados para esta Federación.";
      return;
    }

    if (!documentosCache.length) {
      estado.textContent = "Todavía no hay documentos guardados para esta Federación.";
      return;
    }

    if (filtroTipo.value) {
      sugerencias.classList.add("hidden");
      busqueda.setAttribute("aria-expanded", "false");
      if (!documentos.length) {
        estado.textContent = "No hay documentos guardados con el tipo y la búsqueda seleccionados.";
        return;
      }
      estado.textContent = documentos.length + (documentos.length === 1 ? " documento encontrado" : " documentos encontrados");
      documentos.forEach((documento) => lista.appendChild(crearTarjetaDocumento(documento)));
      return;
    }

    if (!documentoSeleccionadoId && documentos.length && (busqueda.value.trim() || document.activeElement === busqueda)) {
      documentos.forEach((documento) => {
        const opcion = document.createElement("button");
        opcion.type = "button";
        opcion.className = "archivo-documento-sugerencia";
        opcion.setAttribute("role", "option");
        const nombre = document.createElement("strong");
        nombre.textContent = documento.nombre;
        const resumen = document.createElement("span");
        resumen.textContent = tipoDocumento(documento) + (documento.observaciones ? " · " + documento.observaciones : "");
        opcion.append(nombre, resumen);
        opcion.addEventListener("click", () => {
          documentoSeleccionadoId = documento.id;
          busqueda.value = documento.nombre;
          sugerencias.classList.add("hidden");
          busqueda.setAttribute("aria-expanded", "false");
          renderizarCatalogo();
        });
        sugerencias.appendChild(opcion);
      });
      sugerencias.classList.toggle("hidden", !sugerencias.childElementCount);
      busqueda.setAttribute("aria-expanded", sugerencias.childElementCount ? "true" : "false");
      estado.textContent = documentos.length + (documentos.length === 1 ? " coincidencia" : " coincidencias") + ". Selecciona un documento para ver sus acciones.";
      return;
    }

    const seleccionado = documentoSeleccionadoId
      ? documentosCache.find((documento) => documento.id === documentoSeleccionadoId)
      : null;
    if (seleccionado && (!busqueda.value.trim() || normalizar(seleccionado.nombre).includes(normalizar(busqueda.value)))) {
      estado.textContent = "Documento seleccionado.";
      lista.appendChild(crearTarjetaDocumento(seleccionado));
      return;
    }
    estado.textContent = "Escribe para buscar y selecciona un documento.";
  }

  async function eliminarDocumento(documento, boton) {
    if (!puedeEliminarDocumento(documento)) {
      const mensaje = esSecretarioFederacion()
        ? "Secretaría no puede eliminar documentos que pertenecen a las facultades de Tesorería."
        : "Solo Tesorería puede eliminar los documentos de su ámbito financiero.";
      mostrarMensaje("archivoFederativoDocumentosCatalogoEstado", mensaje);
      return;
    }
    if (!window.confirm("¿Eliminar definitivamente «" + documento.nombre + "»? Esta acción no se puede deshacer.")) return;
    const textoOriginal = boton.textContent;
    boton.disabled = true;
    boton.textContent = "Eliminando…";
    try {
      if (!documento.archivo_ruta) throw new Error("El registro no contiene una ruta de archivo válida; no se eliminó ningún dato.");
      // Primero se elimina el objeto mientras su ficha aún existe: las políticas RLS
      // de Storage verifican la autorización mediante documentos_federativos.
      const { error: borrarArchivoError } = await supabaseClient.storage
        .from("neomec-documentos-federativos").remove([documento.archivo_ruta]);
      if (borrarArchivoError) throw borrarArchivoError;
      const { error: borrarRegistroError } = await supabaseClient.from("documentos_federativos")
        .delete().eq("id", documento.id).eq("federacion_id", NEOMEC.contextoActivo.entidadId);
      if (borrarRegistroError) {
        console.error("NEOMEC · Archivo retirado; no se pudo eliminar la ficha documental", borrarRegistroError);
        mostrarMensaje("archivoFederativoDocumentosCatalogoEstado", "El archivo se retiró del almacenamiento, pero la ficha documental sigue registrada porque Supabase rechazó su eliminación. Reintenta la eliminación de la ficha.");
        await cargarDocumentos();
        return;
      }
      mostrarMensaje("archivoFederativoDocumentosCatalogoEstado", "Documento y archivo eliminados correctamente.");
      await cargarDocumentos();
    } catch (error) {
      console.error("NEOMEC · Archivo Federativo: eliminación documental", error);
      mostrarMensaje("archivoFederativoDocumentosCatalogoEstado", "No se pudo eliminar el documento. Verifica los permisos de eliminación en Supabase. " + (error?.message || ""));
      boton.disabled = false;
      boton.textContent = textoOriginal;
    }
  }

  async function abrirDocumento(documento, boton, descargar) {
    const popup = descargar ? null : window.open("about:blank", "_blank");
    if (!descargar && !popup) {
      mostrarMensaje("archivoFederativoDocumentosCatalogoEstado", "El navegador bloqueó la ventana emergente. Permite ventanas emergentes para abrir el documento.");
      return;
    }
    const textoOriginal = boton.textContent;
    boton.disabled = true;
    boton.textContent = descargar ? "Descargando…" : "Abriendo…";
    try {
      const { data, error } = await supabaseClient.storage.from("neomec-documentos-federativos").download(documento.archivo_ruta);
      if (error) throw error;
      const url = URL.createObjectURL(data);
      if (descargar) {
        const enlace = document.createElement("a");
        enlace.href = url;
        enlace.download = documento.archivo_nombre || "documento-federativo";
        document.body.appendChild(enlace);
        enlace.click();
        enlace.remove();
      } else {
        popup.location.href = url;
      }
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (error) {
      if (popup) popup.close();
      mostrarMensaje("archivoFederativoDocumentosCatalogoEstado", "No se pudo abrir o descargar el documento. " + (error?.message || "Verifica los permisos de almacenamiento."));
    } finally {
      boton.disabled = false;
      boton.textContent = textoOriginal;
    }
  }

  async function cargarActas() {
    const estado = $("archivoFederativoActasEstado");
    const lista = $("archivoFederativoActasLista");
    lista.replaceChildren();
    if (!contextoArchivoFederativo()) {
      estado.textContent = "No se ha podido verificar la Federación activa y el cargo autorizado.";
      return;
    }
    estado.textContent = "Consultando Acta Oficial…";
    try {
      const contexto = typeof NEOMEC !== "undefined" ? NEOMEC.contextoActivo : null;
      const { data, error } = await supabaseClient.rpc("neomec_acta_listar_archivo_institucional", { p_tipo: "FEDERACION", p_organizacion_id: contexto.entidadId });
      if (error) throw error;
      const filas = Array.isArray(data) ? data : [];
      estado.textContent = filas.length
        ? filas.length + (filas.length === 1 ? " acta oficial" : " actas oficiales")
        : "Todavía no hay actas incorporadas al Acta Oficial Federativa.";
      filas.forEach((fila) => {
        const tarjeta = document.createElement("article");
        tarjeta.className = "archivo-documento-item";
        const titulo = document.createElement("h4");
        titulo.textContent = fila.titulo || "Acta oficial federativa";
        const meta = document.createElement("p");
        meta.textContent = (fila.tipo_reunion || "Reunión") + " · Fecha: " + fechaVisible(fila.fecha_documento);
        const firma = document.createElement("p");
        firma.textContent = "Aceptación institucional: " + (fila.aceptado_por_cargo || "No informada") + " · " + (fila.aceptado_en ? new Date(fila.aceptado_en).toLocaleString("es-CL") : "Fecha no informada");
        const version = document.createElement("p");
        version.textContent = "Resultado Asamblea: " + (fila.decision_asamblea === "RECHAZADA_DEFINITIVA" ? "Rechazada definitivamente" : "Aprobada") + " · Clasificación: " + (fila.categoria === "RECHAZADAS" ? "Actas rechazadas" : "Actas aceptadas") + " · Versión " + (fila.numero_version || "No informada");
        const nota = document.createElement("p");
        nota.textContent = "Documento PDF original conservado sin reconstrucción. La aceptación institucional registra su publicación y mantiene el resultado de la Asamblea.";
        const acciones = document.createElement("div");
        acciones.className = "archivo-documento-acciones archivo-acta-acciones";
        const descargarPdf = document.createElement("button");
        descargarPdf.type = "button";
        descargarPdf.className = "primary-button";
        descargarPdf.textContent = "Descargar PDF oficial";
        descargarPdf.addEventListener("click", async () => {
          descargarPdf.disabled = true;
          const etiquetaOriginal = descargarPdf.textContent;
          descargarPdf.textContent = "Preparando descarga…";
          try {
            const ruta = fila.documento_pdf_path;
            if (!ruta || !fila.bucket_id) throw new Error("Esta acta no tiene un PDF definitivo asociado en el Archivo Federativo.");
            const { data: firmado, error: errorUrl } = await supabaseClient.storage
              .from(fila.bucket_id)
              .createSignedUrl(ruta, 300, { download: (fila.titulo || "Acta oficial federativa") + ".pdf" });
            if (errorUrl || !firmado?.signedUrl) throw errorUrl || new Error("No fue posible preparar el enlace privado de descarga.");
            const enlace = document.createElement("a");
            enlace.href = firmado.signedUrl;
            enlace.target = "_blank";
            enlace.rel = "noopener noreferrer";
            enlace.download = (fila.titulo || "Acta oficial federativa") + ".pdf";
            document.body.appendChild(enlace);
            enlace.click();
            enlace.remove();
          } catch (error) {
            console.error("NEOMEC · Descarga PDF firmado", error);
            estado.textContent = "No se pudo descargar el PDF firmado. " + (error?.message || "Verifica los permisos y vuelve a intentar.");
          } finally {
            descargarPdf.disabled = false;
            descargarPdf.textContent = etiquetaOriginal;
          }
        });
        const consultar = document.createElement("button");
        consultar.type = "button";
        consultar.className = "secondary-button";
        consultar.textContent = "Ver PDF oficial";
        consultar.addEventListener("click", async () => {
          const ventana = window.open("about:blank", "_blank");
          if (!ventana) { estado.textContent = "El navegador bloqueó la ventana emergente."; return; }
          consultar.disabled = true;
          try {
            if (!fila.documento_pdf_path || !fila.bucket_id) throw new Error("No existe el PDF original en el Archivo Federativo.");
            const { data: firmado, error: errorUrl } = await supabaseClient.storage.from(fila.bucket_id)
              .createSignedUrl(fila.documento_pdf_path, 300);
            if (errorUrl || !firmado?.signedUrl) throw errorUrl || new Error("No fue posible abrir el PDF original.");
            ventana.location.href = firmado.signedUrl;
          } catch (error) {
            ventana.close();
            estado.textContent = "No se pudo abrir el PDF oficial. " + (error?.message || "Verifica los permisos.");
          } finally {
            consultar.disabled = false;
          }
        });
        acciones.append(descargarPdf, consultar);
        tarjeta.append(titulo, meta, firma, version, nota, acciones);
        lista.appendChild(tarjeta);
      });
    } catch (error) {
      console.error("NEOMEC · Archivo Federativo: consulta de actas", error);
      estado.textContent = "No se pudo consultar el Archivo Federativo. " + (error?.message || "Verifica la sesión y los permisos.");
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll("[data-archivo-federativo-seccion]").forEach((boton) => {
      boton.addEventListener("click", () => abrirSeccion(boton.dataset.archivoFederativoSeccion));
    });
    $("archivoFederativoAgregarDocumento")?.addEventListener("click", () => {
      const formulario = $("archivoFederativoForm");
      formulario.classList.remove("hidden");
      $("archivoFederativoDocumentosCatalogo").classList.add("hidden");
      $("archivoFederativoDetalleTitulo").textContent = "Agregar documento";
      $("archivoFederativoDetalleVolver").textContent = "Volver a los documentos";
    });
    $("archivoFederativoDetalleVolver")?.addEventListener("click", function () {
      const formulario = $("archivoFederativoForm");
      const catalogo = $("archivoFederativoDocumentosCatalogo");
      if (formulario.dataset.seccion === "documentos" && !formulario.classList.contains("hidden")) {
        formulario.classList.add("hidden");
        catalogo.classList.remove("hidden");
        $("archivoFederativoDetalleTitulo").textContent = "Documentos federativos";
        this.textContent = "Volver al Archivo Federativo";
        mostrarMensaje("archivoFederativoFormMessage", "");
        return;
      }
      $("archivoFederativoDetalle").classList.add("hidden");
      $("archivoFederativoCard").classList.remove("vista-detalle-activa");
      $("archivoFederativoMenu").classList.remove("hidden");
      formulario.reset();
      mostrarMensaje("archivoFederativoFormMessage", "");
    });
    $("archivoFederativoForm")?.addEventListener("submit", guardarDocumento);
    $("archivoFederativoForm")?.addEventListener("reset", () => mostrarMensaje("archivoFederativoFormMessage", ""));
    $("archivoFederativoDocumentosBuscar")?.addEventListener("input", () => {
      documentoSeleccionadoId = null;
      renderizarCatalogo();
    });
    $("archivoFederativoDocumentosTipoFiltro")?.addEventListener("change", () => {
      documentoSeleccionadoId = null;
      renderizarCatalogo();
    });
  });

  window.abrirArchivoFederativo = abrirArchivoFederativo;
})();
