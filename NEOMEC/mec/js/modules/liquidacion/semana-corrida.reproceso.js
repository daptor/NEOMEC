// ============================================================
// MEC 1.1 — REPROCESO INVERSO SEMANA CORRIDA
// ============================================================
//
// Este módulo NO modifica el cálculo original de Semana Corrida.
//
// Su función es tomar:
//   - Semana Corrida pagada por empresa
//   - Base calculada por MEC
//   - Días usados como divisor
//   - Días de Semana Corrida
//
// y reconstruir matemáticamente la base implícita que habría
// utilizado la empresa.
//
// Permite detectar:
//   1) Posibles conceptos EXCLUIDOS por la empresa.
//   2) Posibles conceptos AGREGADOS por la empresa.
//   3) Combinaciones de varios conceptos.
//
// IMPORTANTE:
// El resultado expresa COMPATIBILIDAD MATEMÁTICA.
// No determina por sí solo si existe una obligación legal.
// ============================================================


function numero(valor, fallback = 0) {
  const n = Number(valor);

  return Number.isFinite(n)
    ? n
    : fallback;
}


function normalizarConcepto(item) {
  return String(item || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}


/**
 * Normaliza y elimina duplicados de candidatos.
 */
function prepararCandidatos(lista) {

  const resultado = [];
  const vistos = new Set();

  for (const concepto of Array.isArray(lista) ? lista : []) {

    const item =
      String(
        concepto?.item ??
        concepto?.nombre ??
        ''
      ).trim();

    const monto =
      numero(
        concepto?.monto
      );

    if (!item || monto <= 0) {
      continue;
    }

    const clave =
      `${normalizarConcepto(item)}|${monto}`;

    if (vistos.has(clave)) {
      continue;
    }

    vistos.add(clave);

    resultado.push({
      item,
      monto
    });
  }

  return resultado;
}


/**
 * Busca combinaciones de conceptos cuya suma explique
 * el delta de base detectado.
 *
 * Todos los montos son positivos.
 *
 * Se limita la búsqueda a maxConceptos para evitar explosión
 * combinatoria en liquidaciones con muchos conceptos.
 */
function buscarCombinaciones(
  candidatos,
  objetivo,
  tolerancia,
  maxConceptos = 4,
  maxResultados = 8
) {

  const resultados = [];

  if (
    !Array.isArray(candidatos) ||
    candidatos.length === 0 ||
    objetivo <= 0
  ) {
    return resultados;
  }

  const limite =
    objetivo + tolerancia;

  /*
   * Como todos los conceptos son positivos,
   * no tiene sentido considerar un concepto individual
   * cuyo monto ya exceda el objetivo.
   */
  const disponibles =
    candidatos
      .filter(c => c.monto <= limite)
      .sort((a, b) => b.monto - a.monto);

  function registrar(combinacion, suma) {

    const diferencia =
      suma - objetivo;

    if (Math.abs(diferencia) > tolerancia) {
      return;
    }

    const clave =
      combinacion
        .map(c => `${normalizarConcepto(c.item)}|${c.monto}`)
        .sort()
        .join('||');

    if (
      resultados.some(
        r => r.clave === clave
      )
    ) {
      return;
    }

    resultados.push({
      clave,
      conceptos: combinacion.map(c => ({
        item: c.item,
        monto: c.monto
      })),
      suma,
      diferenciaObjetivo:
        diferencia
    });
  }


  function recorrer(
    inicio,
    combinacion,
    suma
  ) {

    if (
      combinacion.length >= maxConceptos
    ) {
      return;
    }

    for (
      let i = inicio;
      i < disponibles.length;
      i++
    ) {

      const candidato =
        disponibles[i];

      const nuevaSuma =
        suma + candidato.monto;

      /*
       * Como todos son positivos,
       * si superamos el límite ya no necesitamos
       * seguir agregando conceptos.
       */
      if (nuevaSuma > limite) {
        continue;
      }

      const nuevaCombinacion =
        [
          ...combinacion,
          candidato
        ];

      /*
       * Revisamos coincidencia después
       * de agregar cada concepto.
       */
      registrar(
        nuevaCombinacion,
        nuevaSuma
      );

      if (
        resultados.length >= maxResultados
      ) {
        return;
      }

      recorrer(
        i + 1,
        nuevaCombinacion,
        nuevaSuma
      );

      if (
        resultados.length >= maxResultados
      ) {
        return;
      }
    }
  }


  recorrer(
    0,
    [],
    0
  );


  /*
   * Primero las coincidencias más exactas.
   * Después las de menor cantidad de conceptos.
   */
  resultados.sort(
    (a, b) => {

      const diferenciaA =
        Math.abs(
          a.diferenciaObjetivo
        );

      const diferenciaB =
        Math.abs(
          b.diferenciaObjetivo
        );

      if (
        diferenciaA !== diferenciaB
      ) {
        return diferenciaA - diferenciaB;
      }

      return (
        a.conceptos.length -
        b.conceptos.length
      );
    }
  );


  return resultados;
}


/**
 * Motor principal.
 */
export function analizarSemanaCorridaInversa({
  modalidad = 'MENSUAL',

  semanaCorrida = {},

  /*
   * Base que MEC utilizó para calcular
   * Semana Corrida.
   */
  baseMEC = 0,

  /*
   * Divisor de la fórmula:
   *
   * HRA:
   * días trabajados del mes
   *
   * Mensual:
   * diasParaCalculo
   */
  diasBase = 0,

  /*
   * Domingos/Festivos utilizados
   * por Semana Corrida.
   */
  diasSemanaCorrida = 0,

  /*
   * En HRA viene directamente del cálculo.
   *
   * En mensual lo resolveremos desde
   * la existencia de una base calculable.
   */
  corresponde = true,

  /*
   * Conceptos que forman parte de la base MEC.
   * Se utilizan para detectar EXCLUSIONES.
   */
  conceptosBase = [],

  /*
   * Conceptos que fueron detectados en la liquidación
   * pero NO forman parte de la base MEC.
   *
   * Se utilizan para detectar ADICIONES.
   */
  conceptosExtra = [],

  /*
   * Tolerancia matemática en pesos.
   * Si no se entrega, se calcula según la proporción
   * de la fórmula.
   */
  toleranciaBase = null,

  maxConceptos = 4,

  maxResultados = 8

} = {}) {


  const pagado =
    numero(
      semanaCorrida?.pagado
    );

  const esperado =
    numero(
      semanaCorrida?.esperado
    );

  const base =
    numero(baseMEC);

  const divisor =
    numero(diasBase);

  const diasSC =
    numero(diasSemanaCorrida);


  /*
   * --------------------------------------------------------
   * VALIDACIONES
   * --------------------------------------------------------
   */

  if (!corresponde) {

    return {
      disponible: false,
      motivo:
        'Semana Corrida no corresponde según el criterio utilizado por MEC.',
      modalidad
    };
  }


  if (
    pagado <= 0 ||
    base <= 0 ||
    divisor <= 0 ||
    diasSC <= 0
  ) {

    return {
      disponible: false,
      motivo:
        'No existe base suficiente para realizar el reproceso inverso.',
      modalidad,
      semanaCorridaPagada: pagado,
      semanaCorridaEsperada: esperado,
      baseMEC: base,
      diasBase: divisor,
      diasSemanaCorrida: diasSC
    };
  }


  /*
   * --------------------------------------------------------
   * TOLERANCIA
   * --------------------------------------------------------
   *
   * Como el monto pagado de Semana Corrida normalmente
   * termina expresado en pesos enteros, permitimos una
   * pequeña diferencia al reconstruir la base.
   */
  const tolerancia =
    toleranciaBase !== null
      ? Math.max(
          0,
          numero(toleranciaBase)
        )
      : Math.max(
          5,
          (divisor / diasSC) * 0.6
        );


  /*
   * --------------------------------------------------------
   * BASE IMPLÍCITA DE LA EMPRESA
   * --------------------------------------------------------
   *
   * Fórmula original:
   *
   *     Semana Corrida =
   *       (Base / díasBase) × díasSC
   *
   * Despejando Base:
   *
   *     Base empresa =
   *       Semana Corrida pagada × díasBase / díasSC
   */
  const baseImplicitaEmpresa =
    (
      pagado *
      divisor
    ) /
    diasSC;


  /*
   * Delta:
   *
   * positivo:
   * empresa habría usado una base mayor
   *
   * negativo:
   * empresa habría usado una base menor
   */
  const diferenciaBase =
    baseImplicitaEmpresa -
    base;


  /*
   * Si la diferencia es prácticamente cero,
   * no existe materia para reproceso.
   */
  if (
    Math.abs(diferenciaBase) <= tolerancia
  ) {

    return {
      disponible: true,
      modalidad,

      semanaCorridaPagada: pagado,
      semanaCorridaEsperada: esperado,

      diferenciaSemanaCorrida:
        pagado - esperado,

      diasBase: divisor,
      diasSemanaCorrida: diasSC,

      baseMEC: base,
      baseImplicitaEmpresa,

      diferenciaBase,

      tipo: 'SIN_DIFERENCIA',

      coincidencias: [],

      toleranciaBase: tolerancia
    };
  }


  /*
   * --------------------------------------------------------
   * DETERMINAR DIRECCIÓN
   * --------------------------------------------------------
   */

  const tipo =
    diferenciaBase < 0
      ? 'EXCLUSION'
      : 'ADICION';


  const objetivo =
    Math.abs(
      diferenciaBase
    );


  /*
   * --------------------------------------------------------
   * SELECCIÓN DE CANDIDATOS
   * --------------------------------------------------------
   *
   * EXCLUSION:
   * buscamos dentro de la base MEC.
   *
   * ADICION:
   * buscamos conceptos que fueron detectados
   * pero que no forman parte de la base MEC.
   */
  const lista =
    tipo === 'EXCLUSION'
      ? conceptosBase
      : conceptosExtra;


  const candidatos =
    prepararCandidatos(
      lista
    );


  /*
   * --------------------------------------------------------
   * BUSCAR COMBINACIONES
   * --------------------------------------------------------
   */
  const combinaciones =
    buscarCombinaciones(
      candidatos,
      objetivo,
      tolerancia,
      maxConceptos,
      maxResultados
    );


  /*
   * Convertimos las combinaciones al formato final.
   */
  const coincidencias =
    combinaciones.map(
      combinacion => {

        const diferenciaBaseCombinacion =
          combinacion.suma -
          objetivo;

        const efectoSemanaCorrida =
          (
            combinacion.suma /
            divisor
          ) *
          diasSC;


        const confianza =
          Math.abs(
            diferenciaBaseCombinacion
          ) <= 0.01
            ? 'exacta'
            : 'aproximada';


        return {

          tipo,

          conceptos:
            combinacion.conceptos,

          montoConceptos:
            combinacion.suma,

          diferenciaBase:
            diferenciaBaseCombinacion,

          efectoSemanaCorrida,

          confianza
        };
      }
    );


  return {

    disponible: true,

    modalidad,

    semanaCorridaPagada:
      pagado,

    semanaCorridaEsperada:
      esperado,

    diferenciaSemanaCorrida:
      pagado - esperado,

    diasBase:
      divisor,

    diasSemanaCorrida:
      diasSC,

    baseMEC:
      base,

    baseImplicitaEmpresa,

    diferenciaBase,

    tipo,

    objetivoBase:
      objetivo,

    toleranciaBase:
      tolerancia,

    coincidencias,

    /*
     * Esto es importante para la UI:
     * si no hubo combinación compatible,
     * no afirmamos que no existe una diferencia.
     */
    explicable:
      coincidencias.length > 0

  };
}