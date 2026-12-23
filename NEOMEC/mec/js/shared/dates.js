window.MEC = window.MEC || {};
MEC.shared = MEC.shared || {};

MEC.shared.dates = (function () {
  const MESES = [
    "ENERO",
    "FEBRERO",
    "MARZO",
    "ABRIL",
    "MAYO",
    "JUNIO",
    "JULIO",
    "AGOSTO",
    "SEPTIEMBRE",
    "OCTUBRE",
    "NOVIEMBRE",
    "DICIEMBRE"
  ];

  function obtenerMesYAnio(texto) {
    const regex = /\b(ENERO|FEBRERO|MARZO|ABRIL|MAYO|JUNIO|JULIO|AGOSTO|SEPTIEMBRE|OCTUBRE|NOVIEMBRE|DICIEMBRE)\s+DE\s+(\d{4})\b/i;
    const resultado = String(texto || "").match(regex);

    if (!resultado) {
      return "Fecha no encontrada";
    }

    return `${resultado[1].toUpperCase()} de ${resultado[2]}`;
  }

  function parseMesAnio(mesAnio) {
    if (!mesAnio) return null;

    const partes = String(mesAnio)
      .split(" de ")
      .map((p) => p.trim().toUpperCase());

    if (partes.length !== 2) return null;

    const mesIndex = MESES.indexOf(partes[0]);
    const anio = parseInt(partes[1], 10);

    if (mesIndex === -1 || Number.isNaN(anio)) return null;

    return {
      mes: partes[0],
      mesIndex,
      anio,
      label: `${partes[0]} de ${anio}`
    };
  }

  function esMesConsecutivo(mesAnioAnterior, mesAnioPosterior) {
    const anterior = parseMesAnio(mesAnioAnterior);
    const posterior = parseMesAnio(mesAnioPosterior);

    if (!anterior || !posterior) return false;

    if (
      posterior.anio === anterior.anio &&
      posterior.mesIndex === anterior.mesIndex + 1
    ) {
      return true;
    }

    if (
      posterior.anio === anterior.anio + 1 &&
      anterior.mesIndex === 11 &&
      posterior.mesIndex === 0
    ) {
      return true;
    }

    return false;
  }

  return {
    MESES,
    obtenerMesYAnio,
    parseMesAnio,
    esMesConsecutivo
  };
})();
