window.MEC = window.MEC || {};
MEC.modules = MEC.modules || {};
MEC.modules.sobretiempo = MEC.modules.sobretiempo || {};

MEC.modules.sobretiempo.constants = (function () {
  const LISTA_HORA_EXTRA = [
    { horas: "45", factor: 0.0077778 },
    { horas: "44", factor: 0.0079545 },
    { horas: "43", factor: 0.0081395 },
    { horas: "42", factor: 0.0083333 },
    { horas: "41", factor: 0.0085366 },
    { horas: "40", factor: 0.0087500 },
    { horas: "30", factor: 0.0116667 },
    { horas: "25", factor: 0.0140000 },
    { horas: "20", factor: 0.0175000 },
    { horas: "18", factor: 0.0194444 }
  ];

  return {
    LISTA_HORA_EXTRA
  };
})();
