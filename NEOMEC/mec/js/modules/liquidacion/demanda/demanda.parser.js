// MEC 1.1 — Parser Demanda HRA
// Migrado desde MEC 1.0 sin cambiar la lógica funcional.
// Este archivo solo extrae y normaliza datos del PDF.

function procesarMontoCLP(txt) {
  return parseFloat(
    String(txt || "").replace(/\./g, "").replace(",", ".")
  ) || 0;
}

function normalizarTextoPlano(s) {
  return String(s || "")
    .replace(/[^\S\r\n]+/g, " ")
    .replace(/[^\x20-\x7EÁÉÍÓÚÜÑáéíóúüñ().,%$\/\-+]/g, " ")
    .trim();
}

async function leerPdfComoTextoCompletoDemanda(file) {
  if (!file) {
    throw new Error("No se recibió ningún archivo PDF.");
  }

  if (!window.pdfjsLib) {
    throw new Error("PDF.js no está cargado.");
  }

  const data = await file.arrayBuffer();
  const pdf = await window.pdfjsLib.getDocument({ data }).promise;

  let textoCompleto = "";

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const strings = content.items.map((it) => it.str);
    textoCompleto += strings.join(" ") + "\n";
  }

  return normalizarTextoPlano(textoCompleto);
}

function numeroSeguro(n) {
  return Number.isFinite(n) ? n : null;
}


  function parseHoras(txt) {
    if (txt === null || txt === undefined) return null;
    const n = parseFloat(String(txt).replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }

  // -------------------- Identificación Liquidación --------------------
  function limpiarCampoIdentificacionDemandaHRA(valor) {
    return String(valor || "")
      .replace(/\s+/g, " ")
      .replace(/\s*:\s*/g, ": ")
      .trim();
  }

  function normalizarRutDemandaHRA(rut) {
    return String(rut || "")
      .replace(/\s+/g, "")
      .replace(/[^\dkK.\-]/g, "")
      .toUpperCase()
      .trim();
  }

  function extraerPeriodoLiquidacionDemandaHRA(textoCompleto) {
    const t = String(textoCompleto || "").replace(/\s+/g, " ").trim();

    const meses =
      "ENERO|FEBRERO|MARZO|ABRIL|MAYO|JUNIO|JULIO|AGOSTO|SEPTIEMBRE|SETIEMBRE|OCTUBRE|NOVIEMBRE|DICIEMBRE";

    let m = t.match(
      new RegExp("\\b(" + meses + ")\\s+DE\\s+(20\\d{2}|19\\d{2})\\b", "i")
    );

    if (!m) {
      m = t.match(
        new RegExp("\\b(" + meses + ")\\s+(20\\d{2}|19\\d{2})\\b", "i")
      );
    }

    if (!m) {
      return {
        periodoTexto: "No detectado",
        mes: "No detectado",
        anio: "No detectado",
      };
    }

    let mes = String(m[1] || "").toUpperCase();
    if (mes === "SETIEMBRE") mes = "SEPTIEMBRE";

    const anio = String(m[2] || "");

    return {
      periodoTexto: mes + " DE " + anio,
      mes,
      anio,
    };
  }

  function extraerRutDemandaHRA(textoCompleto) {
    const t = String(textoCompleto || "").replace(/\s+/g, " ").trim();

    const m = t.match(/\b(\d{1,2}\.\d{3}\.\d{3}-[\dkK])\b/);

    if (!m) {
      const mSinPuntos = t.match(/\b(\d{7,8}-[\dkK])\b/);
      return mSinPuntos ? normalizarRutDemandaHRA(mSinPuntos[1]) : "";
    }

    return normalizarRutDemandaHRA(m[1]);
  }

  function extraerNombreTrabajadorDemandaHRA(textoCompleto, rutDetectado) {
    const t = String(textoCompleto || "").replace(/\s+/g, " ").trim();
    const rut = rutDetectado ? rutDetectado.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : "";

    const patrones = [
      /\bNOMBRE\s+RUT\s+SUELDO\s+BASE\s+([A-ZÁÉÍÓÚÜÑ\s]+?)\s+\d{1,2}\.\d{3}\.\d{3}-[\dkK]\b/i,
      /\bNOMBRE\s+RUT\s+([A-ZÁÉÍÓÚÜÑ\s]+?)\s+\d{1,2}\.\d{3}\.\d{3}-[\dkK]\b/i,
      /\bTRABAJADOR\s*:?\s*([A-ZÁÉÍÓÚÜÑ\s]+?)\s+\d{1,2}\.\d{3}\.\d{3}-[\dkK]\b/i,
      /\bNOMBRE\s*:?\s*([A-ZÁÉÍÓÚÜÑ\s]+?)\s+(?:RUT|RUN)\s*:?\s*\d{1,2}\.\d{3}\.\d{3}-[\dkK]\b/i,
    ];

    for (const re of patrones) {
      const m = t.match(re);
      if (m && m[1]) {
        const nombre = limpiarCampoIdentificacionDemandaHRA(m[1])
          .replace(/\b(SUELDO|BASE|RUT|RUN|FECHA|INGRESO|CARGO)\b.*$/i, "")
          .trim();

        if (nombre.length >= 5) return nombre;
      }
    }

    if (rut) {
      const idx = t.search(new RegExp(rut, "i"));
      if (idx > 0) {
        const antesRut = t.slice(Math.max(0, idx - 120), idx).trim();
        const palabras = antesRut.split(" ").filter(Boolean);

        const posibles = palabras
          .slice(-6)
          .join(" ")
          .replace(/\b(NOMBRE|RUT|RUN|SUELDO|BASE|LIQUIDACION|REMUNERACION|REMUNERACIONES)\b/gi, "")
          .replace(/\s+/g, " ")
          .trim();

        if (posibles.length >= 5) return posibles;
      }
    }

    return "No detectado";
  }

function extraerCargoDemandaHRA(textoCompleto) {
  const textoOriginal = String(textoCompleto || "");

  const lineas = textoOriginal
    .split(/\r?\n/)
    .map(function (linea) {
      return normalizarTextoPlano(linea || "")
        .replace(/\s+/g, " ")
        .trim();
    })
    .filter(Boolean);

  function limpiarCargoDetectado(valor) {
    let cargo = String(valor || "")
      .replace(/\s+/g, " ")
      .trim();

    cargo = cargo
      .replace(/^\s*[:\-]\s*/, "")
      .replace(/\bCARGO\b\s*[:\-]?\s*/i, "")
      .replace(/\bAFP\b.*$/i, "")
      .replace(/\bFECHA\s+INGRESO\b.*$/i, "")
      .replace(/\b(PROVIDA|HABITAT|CAPITAL|CUPRUM|MODELO|PLANVITAL|UNO)\b.*$/i, "")
      .replace(/\b(FONASA|ISAPRE|CONSALUD|BANMEDICA|BANMÉDICA|CRUZ\s+BLANCA|COLMENA|VIDA\s+TRES|NUEVA\s+MASVIDA)\b.*$/i, "")
      .replace(/\b\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}\b.*$/i, "")
      .replace(/\s+/g, " ")
      .trim();

    if (!cargo) return "";

    if (cargo.length < 3 || cargo.length > 80) return "";

    if (/^\d+$/.test(cargo)) return "";

    if (
      /\b(NOMBRE|RUT|RUN|SUELDO|BASE|CENTRO|COSTO|ISAPRE|DIAS|DÍAS|CARGAS|HABERES|DESCUENTOS|TOTAL|LIQUIDACION|LIQUIDACIÓN)\b/i.test(
        cargo
      )
    ) {
      return "";
    }

    return cargo.toUpperCase();
  }

  /*
    Caso Falabella observado:

    CARGO AFP FECHA INGRESO
    CAJERA(O) - EMPAQUE PROVIDA 20/09/2022

    El cargo está en la línea siguiente, antes de la AFP y la fecha.
  */
  for (let i = 0; i < lineas.length; i++) {
    const linea = lineas[i];

    if (
      /\bCARGO\b/i.test(linea) &&
      /\bAFP\b/i.test(linea) &&
      /\bFECHA\s+INGRESO\b/i.test(linea)
    ) {
      const lineaValores = lineas[i + 1] || "";

      if (lineaValores) {
        const cargo = limpiarCargoDetectado(lineaValores);

        if (cargo) {
          return cargo;
        }
      }
    }
  }

  /*
    Caso directo:
    CARGO: CAJERA(O) - EMPAQUE
    o
    CARGO CAJERA(O) - EMPAQUE AFP PROVIDA
  */
  const textoPlano = normalizarTextoPlano(textoOriginal)
    .replace(/\s+/g, " ")
    .trim();

  const patronesDirectos = [
    /\bCARGO\s*[:\-]?\s*([A-ZÁÉÍÓÚÜÑ0-9()\/.,\-\s]{3,80}?)(?=\s+(?:AFP|FECHA|RUT|RUN|NOMBRE|CENTRO|ISAPRE|FONASA|SUELDO|HABERES|DESCUENTOS|TOTAL)\b|$)/i,

    /\bPUESTO\s*[:\-]?\s*([A-ZÁÉÍÓÚÜÑ0-9()\/.,\-\s]{3,80}?)(?=\s+(?:AFP|FECHA|RUT|RUN|NOMBRE|CENTRO|ISAPRE|FONASA|SUELDO|HABERES|DESCUENTOS|TOTAL)\b|$)/i,

    /\bFUNCI[OÓ]N\s*[:\-]?\s*([A-ZÁÉÍÓÚÜÑ0-9()\/.,\-\s]{3,80}?)(?=\s+(?:AFP|FECHA|RUT|RUN|NOMBRE|CENTRO|ISAPRE|FONASA|SUELDO|HABERES|DESCUENTOS|TOTAL)\b|$)/i,
  ];

  for (const re of patronesDirectos) {
    const m = textoPlano.match(re);

    if (m && m[1]) {
      const cargo = limpiarCargoDetectado(m[1]);

      if (cargo) {
        return cargo;
      }
    }
  }

  /*
    Fallback específico por estructura completa:
    NOMBRE RUT SUELDO BASE
    trabajador rut sueldo
    CARGO AFP FECHA INGRESO
    cargo afp fecha
  */
  const patronEstructuraFalabella =
    /\bCARGO\s+AFP\s+FECHA\s+INGRESO\s+([A-ZÁÉÍÓÚÜÑ0-9()\/.,\-\s]{3,80}?)\s+(?:PROVIDA|HABITAT|CAPITAL|CUPRUM|MODELO|PLANVITAL|UNO)\s+\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}\b/i;

  const mFalabella = textoPlano.match(patronEstructuraFalabella);

  if (mFalabella && mFalabella[1]) {
    const cargo = limpiarCargoDetectado(mFalabella[1]);

    if (cargo) {
      return cargo;
    }
  }

  return "No detectado";
}


  function extraerIdentificacionLiquidacionDemandaHRA(textoCompleto) {
    const periodo = extraerPeriodoLiquidacionDemandaHRA(textoCompleto);
    const rutTrabajador = extraerRutDemandaHRA(textoCompleto);
    const nombreTrabajador = extraerNombreTrabajadorDemandaHRA(
      textoCompleto,
      rutTrabajador
    );
    const cargo = extraerCargoDemandaHRA(textoCompleto);

const identificacionIncompleta =
  nombreTrabajador === "No detectado" ||
  !rutTrabajador ||
  periodo.periodoTexto === "No detectado" ||
  cargo === "No detectado";

    return {
      nombreTrabajador: nombreTrabajador || "No detectado",
      rutTrabajador: rutTrabajador || "No detectado",
      periodoTexto: periodo.periodoTexto || "No detectado",
      mes: periodo.mes || "No detectado",
      anio: periodo.anio || "No detectado",
      cargo: cargo || "No detectado",
      identificacionIncompleta,
      advertenciaIdentificacion: identificacionIncompleta
        ? "No fue posible detectar todos los datos identificatorios de la liquidación. Revisa trabajador, RUT, periodo y cargo antes de usar este informe en un acumulado."
        : "",
    };
  }

  function slugArchivoDemandaHRA(valor) {
    return String(valor || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80);
  }


  // -------------------- Extractores Base Demanda --------------------
  function extraerMontoPorGlosa(textoCompleto, glosaRegex) {
    const m = String(textoCompleto || "").match(glosaRegex);
    if (!m) return 0;

    // Usa el último grupo capturado no vacío.
    for (let i = m.length - 1; i >= 1; i--) {
      if (m[i] !== undefined && m[i] !== null && String(m[i]).trim() !== "") {
        return procesarMontoCLP(m[i]);
      }
    }

    return 0;
  }

  function extraerSueldoBasePartTimeHRA(textoCompleto) {
    const t = String(textoCompleto || "");

    const re =
      /S\.?\s*BASE\s+PART-?TIME\s*\(HRA\)\s*\(?\s*([0-9]+(?:[.,][0-9]+)?)\s*\)?\s*\$?\s*([0-9]{1,3}(?:\.[0-9]{3})*|[0-9]+)\b/i;

    const m = t.match(re);
    if (!m) return null;

    const horas = parseHoras(m[1]);
    const monto = procesarMontoCLP(m[2]);

    return {
      tipo: "part-time-hra",
      glosa: "S.BASE PART-TIME (HRA)",
      dias: null,
      horas: numeroSeguro(horas),
      monto: monto || 0,
    };
  }

  function extraerSueldoBaseMensual(textoCompleto) {
    const t = String(textoCompleto || "");

    const re =
      /\bSUELDO\s+BASE\s*(?:\(\s*([0-9]+(?:[.,][0-9]+)?)\s*\))?\s*\$?\s*([0-9]{1,3}(?:\.[0-9]{3})*|[0-9]+)\b/i;

    const m = t.match(re);
    if (!m) return null;

    const dias = m[1] != null ? parseHoras(m[1]) : null;
    const monto = procesarMontoCLP(m[2]);

    return {
      tipo: "mensual",
      glosa: "SUELDO BASE",
      dias: numeroSeguro(dias),
      horas: null,
      monto: monto || 0,
    };
  }

  function extraerSueldoBaseDemanda(textoCompleto) {
    const sbHRA = extraerSueldoBasePartTimeHRA(textoCompleto);
    if (sbHRA && sbHRA.monto > 0) return sbHRA;

    const sbMensual = extraerSueldoBaseMensual(textoCompleto);
    if (sbMensual && sbMensual.monto > 0) return sbMensual;

    return {
      tipo: "no-detectado",
      glosa: "No detectado",
      dias: null,
      horas: null,
      monto: 0,
    };
  }

  function extraerBonoAsistenciaAut(textoCompleto) {
    return extraerMontoPorGlosa(
      textoCompleto,
      /BONO\s+ASISTENCIA\s+AUT\.?.{0,50}?\$\s*([0-9]{1,3}(?:\.[0-9]{3})*|[0-9]+)\b/i
    );
  }

  function extraerBonoPuntualidadAut(textoCompleto) {
    return extraerMontoPorGlosa(
      textoCompleto,
      /BONO\s+PUNTUALIDAD\s+AUT\.?.{0,50}?\$\s*([0-9]{1,3}(?:\.[0-9]{3})*|[0-9]+)\b/i
    );
  }

  function normalizarBonosPactados(baut, bpaut) {
    let bautNorm = baut || 0;
    let bpautNorm = bpaut || 0;

    if (bautNorm === 0 && bpautNorm > 0) {
      bautNorm = bpautNorm;
    }

    if (bpautNorm === 0 && bautNorm > 0) {
      bpautNorm = bautNorm;
    }

    const ambosCero = bautNorm === 0 && bpautNorm === 0;

    return {
      bautNorm,
      bpautNorm,
      ambosCero,
    };
  }

  function normalizarSueldoBaseMensualPorDias(sueldoBaseObj) {
  const tipo = sueldoBaseObj.tipo;
  const sueldoBaseDetectado = sueldoBaseObj.monto || 0;
  const diasBaseDetectados = sueldoBaseObj.dias ?? null;

  let sueldoBaseNormalizado = sueldoBaseDetectado;
  let sueldoBaseFueNormalizado = false;
  let advertenciaSueldoBase = "";

  if (
    tipo === "mensual" &&
    sueldoBaseDetectado > 0 &&
    diasBaseDetectados != null &&
    diasBaseDetectados > 0 &&
    diasBaseDetectados < 30
  ) {
    sueldoBaseNormalizado = Math.round((sueldoBaseDetectado / diasBaseDetectados) * 30);
    sueldoBaseFueNormalizado = true;

    advertenciaSueldoBase =
      "La liquidación informa menos de 30 días pagados. El sueldo base fue proyectado a 30 días para calcular correctamente el Sueldo Convenido.";
  }

  return {
    sueldoBaseNormalizado,
    sueldoBaseFueNormalizado,
    advertenciaSueldoBase,
  };
}


function extraerSC(textoCompleto) {
  const sueldoBaseObj = extraerSueldoBaseDemanda(textoCompleto);

  const sueldoBaseDetectado = sueldoBaseObj.monto || 0;
  const horasBaseDetectadas = sueldoBaseObj.horas ?? null;
  const diasBaseDetectados = sueldoBaseObj.dias ?? null;
  const tipoSueldoBase = sueldoBaseObj.tipo;
  const glosaSueldoBase = sueldoBaseObj.glosa;

  const normalizacionSB = normalizarSueldoBaseMensualPorDias(sueldoBaseObj);

  const sueldoBaseNormalizado = normalizacionSB.sueldoBaseNormalizado;
  const sueldoBaseFueNormalizado = normalizacionSB.sueldoBaseFueNormalizado;
  const advertenciaSueldoBase = normalizacionSB.advertenciaSueldoBase;

  const baut = extraerBonoAsistenciaAut(textoCompleto);
  const bpaut = extraerBonoPuntualidadAut(textoCompleto);

  const bonosDetectadosEnPdf = baut > 0 || bpaut > 0;

  /*
    Criterio corregido:
    Si la liquidación mensual tiene menos de 30 días pagados y el sueldo base fue
    normalizado a 30 días, los bonos de asistencia/puntualidad detectados en PDF
    pueden estar proporcionalizados.

    Por eso NO se usan automáticamente como bonos pactados mensuales.
    Se muestran como detectados en PDF, pero para el SC inicial se usan $0
    hasta que el usuario ingrese manualmente el monto pactado mensual.
  */
  const bonosProporcionalesPorLiquidacionParcial =
    tipoSueldoBase === "mensual" &&
    sueldoBaseFueNormalizado &&
    diasBaseDetectados != null &&
    diasBaseDetectados > 0 &&
    diasBaseDetectados < 30 &&
    bonosDetectadosEnPdf;

  let bautNorm = 0;
  let bpautNorm = 0;
  let ambosCero = false;
  let requiereBonosManual = false;
  let advertenciaBonos = "";

  if (bonosProporcionalesPorLiquidacionParcial) {
    bautNorm = 0;
    bpautNorm = 0;
    ambosCero = false;
    requiereBonosManual = true;

    advertenciaBonos =
      "La liquidación informa menos de 30 días pagados y contiene bonos de asistencia y/o puntualidad. Esos montos pueden estar proporcionalizados, por lo que no se consideran automáticamente como bonos pactados mensuales para el Sueldo Convenido. Ingresa manualmente los bonos pactados mensuales si corresponde.";
  } else {
    const bonosNorm = normalizarBonosPactados(baut, bpaut);

    bautNorm = bonosNorm.bautNorm;
    bpautNorm = bonosNorm.bpautNorm;
    ambosCero = bonosNorm.ambosCero;
    requiereBonosManual = ambosCero;

    advertenciaBonos = ambosCero
      ? "Ambos bonos aparecen en $0 en esta liquidación. No se debe asumir que no existen; pueden no haberse pagado por licencia, ausencia, atraso u otra causa. Ingresa los bonos pactados para recalcular el Sueldo Convenido."
      : "";
  }

  const sc = sueldoBaseNormalizado + bautNorm + bpautNorm;

  return {
    tipoSueldoBase,
    glosaSueldoBase,

    sueldoBaseDetectado,
    sueldoBaseNormalizado,
    sueldoBaseFueNormalizado,
    advertenciaSueldoBase,

    horasBaseDetectadas,
    diasBaseDetectados,

    sb11: sueldoBaseNormalizado,
    sbHRA_horas: horasBaseDetectadas,

    baut,
    bpaut,

    bautNorm,
    bpautNorm,
    ambosCero,
    requiereBonosManual,
    bonosProporcionalesPorLiquidacionParcial,
    advertenciaBonos,

    sc,
  };
}

  // -------------------- Extractores Sobretiempo --------------------
  function extraerItemConHoras(texto, regex) {
    const m = String(texto || "").match(regex);
    if (!m) {
      return {
        horas: null,
        pagado: 0,
        tieneHoras: false,
        encontrado: false,
      };
    }

    return {
      horas: parseHoras(m[1]),
      pagado: procesarMontoCLP(m[2]),
      tieneHoras: true,
      encontrado: true,
    };
  }

  function extraerItemSoloMonto(texto, regex) {
    const m = String(texto || "").match(regex);
    if (!m) {
      return {
        pagado: 0,
        encontrado: false,
      };
    }

    return {
      pagado: procesarMontoCLP(m[1]),
      encontrado: true,
    };
  }

  function extraerSobretiempoPagado(textoCompleto) {
    const t = String(textoCompleto || "");

    // HORAS EXTRAS 50%
    const hxConHoras = extraerItemConHoras(
      t,
      /HORAS\s*EXTRAS\s*50\s*%\s*\(\s*([0-9]*[.,]?[0-9]+)\s*\)\s*\$?\s*([0-9]{1,3}(?:\.[0-9]{3})*|[0-9]+)\b/i
    );

    const hxSinHoras = !hxConHoras.encontrado
      ? extraerItemSoloMonto(
          t,
          /HORAS\s*EXTRAS\s*50\s*%\s*\$?\s*([0-9]{1,3}(?:\.[0-9]{3})*|[0-9]+)\b/i
        )
      : { pagado: 0, encontrado: false };

    // HORAS EXTRAS DOMINGO
    const hxdConHoras = extraerItemConHoras(
      t,
      /HORAS\s*EXTRAS\s*DOMINGO\s*\(\s*([0-9]*[.,]?[0-9]+)\s*\)\s*\$?\s*([0-9]{1,3}(?:\.[0-9]{3})*|[0-9]+)\b/i
    );

    const hxdSinHoras = !hxdConHoras.encontrado
      ? extraerItemSoloMonto(
          t,
          /HORAS\s*EXTRAS\s*DOMINGO\s*\$?\s*([0-9]{1,3}(?:\.[0-9]{3})*|[0-9]+)\b/i
        )
      : { pagado: 0, encontrado: false };

    // HORAS RECARGO DOMINGO
    const rdConHoras = extraerItemConHoras(
      t,
      /HORAS\s*RECARGO\s*DOMINGO\s*\(\s*([0-9]*[.,]?[0-9]+)\s*\)\s*\$?\s*([0-9]{1,3}(?:\.[0-9]{3})*|[0-9]+)\b/i
    );

    const rdSinHoras = !rdConHoras.encontrado
      ? extraerItemSoloMonto(
          t,
          /HORAS\s*RECARGO\s*DOMINGO\s*\$?\s*([0-9]{1,3}(?:\.[0-9]{3})*|[0-9]+)\b/i
        )
      : { pagado: 0, encontrado: false };

    // RECARGO 50% FESTIVO
    const rfConHoras = extraerItemConHoras(
      t,
      /RECARGO\s*50\s*%\s*FESTIVO\s*\(\s*([0-9]*[.,]?[0-9]+)\s*\)\s*\$?\s*([0-9]{1,3}(?:\.[0-9]{3})*|[0-9]+)\b/i
    );

    const rfSinHoras = !rfConHoras.encontrado
      ? extraerItemSoloMonto(
          t,
          /RECARGO\s*50\s*%\s*FESTIVO\s*\$?\s*([0-9]{1,3}(?:\.[0-9]{3})*|[0-9]+)\b/i
        )
      : { pagado: 0, encontrado: false };

    return {
      horasExtras50: hxConHoras.horas,
      pagadoHorasExtras50: hxConHoras.encontrado
        ? hxConHoras.pagado
        : hxSinHoras.pagado,
      horasExtras50TieneHoras: hxConHoras.tieneHoras,
      horasExtras50Encontrado: hxConHoras.encontrado || hxSinHoras.encontrado,

      horasExtrasDomingo: hxdConHoras.horas,
      pagadoHorasExtrasDomingo: hxdConHoras.encontrado
        ? hxdConHoras.pagado
        : hxdSinHoras.pagado,
      horasExtrasDomingoTieneHoras: hxdConHoras.tieneHoras,
      horasExtrasDomingoEncontrado:
        hxdConHoras.encontrado || hxdSinHoras.encontrado,

      horasRecargoDomingo: rdConHoras.horas,
      pagadoRecargoDomingo: rdConHoras.encontrado
        ? rdConHoras.pagado
        : rdSinHoras.pagado,
      recargoDomingoTieneHoras: rdConHoras.tieneHoras,
      recargoDomingoEncontrado: rdConHoras.encontrado || rdSinHoras.encontrado,

      horasRecargoFestivo: rfConHoras.horas,
      pagadoRecargoFestivo: rfConHoras.encontrado
        ? rfConHoras.pagado
        : rfSinHoras.pagado,
      recargoFestivoTieneHoras: rfConHoras.tieneHoras,
      recargoFestivoEncontrado: rfConHoras.encontrado || rfSinHoras.encontrado,
    };
  }
export {
  extraerPeriodoLiquidacionDemandaHRA,
  extraerRutDemandaHRA,
  extraerNombreTrabajadorDemandaHRA,
  extraerCargoDemandaHRA,
  extraerIdentificacionLiquidacionDemandaHRA,
  slugArchivoDemandaHRA,
  extraerSueldoBaseDemanda,
  extraerSC,
  extraerSobretiempoPagado,
  leerPdfComoTextoCompletoDemanda
};
