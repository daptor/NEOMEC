// js/modules/liquidacion/comision-grupal/comision-grupal.constants.js

/*
 * Comisión Grupal / Premio Venta Tienda
 *
 * IMPORTANTE:
 * Este módulo analiza solamente PREMIO VENTA TIENDA AUT.
 *
 * PREMIO CUMPL.GRUPAL NPS debe seguir existiendo en Haberes Gratificables,
 * pero NO debe sumarse como Comisión Grupal / Premio Venta Tienda.
 */

export const CONCEPTOS_COMISION_GRUPAL = [
  'PREMIO VENTA TIENDA AUT.'
];

export const CAMPOS_MANUALES_COMISION_GRUPAL = {
  horasAsesor: 'manualHorasAsesor',
  horasDepartamento: 'manualHorasDepto',
  ventaTienda: 'manualVentaTienda',
  porcentajeDepartamento: 'manualPorcentaje'
};
