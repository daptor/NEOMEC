/* Utilidad de Base de Datos NEOMEC. Motor dinámico de tablas cruzadas, solo lectura. */
(function () {
  "use strict";

  const state = { allRecords: [], unionOptions: [], sourceConfig: [], federationId: null, records: [], fields: [], rows: [], columns: [], filters: [], pending: { rows: "", columns: "", filters: "" }, openCatalog: null, result: null, loading: false, modelStorageKey: "", percentageMode: false };
  const OMIT_FIELDS = new Set([
    "id", "sindicato_id", "persona_id", "afiliacion_id", "dirigencia_id", "rut", "dv",
    "correo", "telefono", "celular", "direccion", "salud", "created_at", "updated_at",
    "creado_en", "actualizado_en", "nombre", "nombres_empleado", "empresa_id"
  ]);
  const SECTION_LABELS = {
    datos_personales: "Datos personales", afiliacion: "Afiliación", antecedentes_laborales: "Antecedentes laborales",
    beneficios: "Beneficios", remuneraciones: "Remuneraciones", otros: "Otros antecedentes"
  };
  const norm = value => String(value == null ? "" : value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  const labelCase = value => String(value || "").replace(/[_.-]+/g, " ").replace(/\b\w/g, c => c.toLocaleUpperCase("es-CL"));
  const escapeHtml = value => String(value == null ? "" : value).replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));

  function parseNumber(value) {
    if (typeof value === "number") return Number.isFinite(value) ? value : null;
    let s = String(value == null ? "" : value).trim();
    if (!s) return null;
    if (/^(si|no|s\/i|n\/a|na|—|-)$/i.test(s)) return null;
    const negative = /^\(.*\)$/.test(s);
    s = s.replace(/[()$\s%]/g, "").replace(/[^0-9,.-]/g, "");
    if (!s || !/[0-9]/.test(s)) return null;
    const comma = s.lastIndexOf(","), dot = s.lastIndexOf(".");
    if (comma >= 0 && dot >= 0) {
      if (comma > dot) s = s.replace(/\./g, "").replace(",", ".");
      else s = s.replace(/,/g, "");
    } else if (comma >= 0) {
      const decimals = s.length - comma - 1;
      s = decimals > 0 && decimals <= 2 ? s.replace(",", ".") : s.replace(/,/g, "");
    } else if ((s.match(/\./g) || []).length > 1) {
      s = s.replace(/\./g, "");
    } else if (dot >= 0 && s.length - dot - 1 === 3 && s.length - dot > 1) {
      s = s.replace(".", "");
    }
    const n = Number(s);
    if (!Number.isFinite(n)) return null;
    return negative ? -n : n;
  }

  function parseDate(value) {
    if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
    const s = String(value == null ? "" : value).trim();
    if (!s) return null;
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) { const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])); return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]) ? d : null; }
    m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/);
    if (m) { const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1])); return d.getFullYear() === Number(m[3]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[1]) ? d : null; }
    return null;
  }

  function formatDate(value) {
    const d = parseDate(value);
    return d ? new Intl.DateTimeFormat("es-CL", { year: "numeric", month: "2-digit", day: "2-digit" }).format(d) : String(value || "");
  }

  function inferType(key, values) {
    const vals = values.filter(v => v !== null && v !== undefined && String(v).trim() !== "");
    if (!vals.length) return "text";
    const k = norm(key);
    if (/(fecha|nacimiento|ingreso|inicio|vigencia)/.test(k)) {
      const valid = vals.filter(v => parseDate(v));
      if (valid.length / vals.length >= 0.65) return "date";
    }
    const numeric = vals.filter(v => parseNumber(v) !== null);
    if (numeric.length / vals.length >= 0.75) return "number";
    return "text";
  }

  function getRaw(record, key) {
    if (key === "__cargo_sindical") {
      const quality = String(record.calidad || "");
      const match = quality.match(/\(([^)]+)\)/);
      if (match) return match[1].split(/[,;|]/).map(x => x.trim()).filter(Boolean);
      return /dirigente/i.test(quality) ? ["Cargo no informado"] : ["Sin cargo sindical"];
    }
    if (key === "__cantidad_cargos_sindicales") {
      const quality = String(record.calidad || "");
      const match = quality.match(/\(([^)]+)\)/);
      return match ? match[1].split(/[,;|]/).map(x => x.trim()).filter(Boolean).length : 0;
    }
    if (key === "__rango_edad") {
      const age = parseNumber(record.edad);
      if (age === null || age < 0 || age > 120) return "Sin dato";
      if (age < 18) return "Menos de 18";
      if (age <= 24) return "18–24";
      if (age <= 34) return "25–34";
      if (age <= 44) return "35–44";
      if (age <= 54) return "45–54";
      if (age <= 64) return "55–64";
      return "65 o más";
    }
    if (key === "__total_bonos_incentivos" || key === "__total_asignaciones" || key === "__total_ingreso_registrado") {
      const groups = {
        __total_bonos_incentivos: ["bono_puntualidad","bono_asistencia","bono_brigasdista","incentivo_confiabiliadad","premio_cumpl_grupal_nps","premio_cumpl_grupal_ventas","comision_connect","bono_trabajo_nocturno","quiebre_stock","bono_inventario","incentivo_produccion_cajas","comision_efectiva","semnana_corrida","bono_click_and_collect","incentivo_tienda_cd_sfs","premio_venta_tienda","incentivo_selft_check_out","premio_click_and_collect","premio_marca","comision_cyd"],
        __total_asignaciones: ["movilizacion","colacion","asignacion_caja"],
        __total_ingreso_registrado: ["sueldo","gratificacion","movilizacion","colacion","asignacion_caja"]
      };
      let values;
      if (key === "__total_ingreso_registrado") {
        const baseSalary = parseNumber(record.sueldo) ?? parseNumber(record.sueldo_convenido);
        values = [baseSalary, parseNumber(record.gratificacion), parseNumber(record.movilizacion), parseNumber(record.colacion), parseNumber(record.asignacion_caja)].filter(v => v !== null);
      } else {
        values = groups[key].map(k => parseNumber(record[k])).filter(v => v !== null);
      }
      return values.length ? values.reduce((a,b) => a+b, 0) : null;
    }
    if (key === "__rango_hijos") {
      const n = parseNumber(record.hijos);
      if (n === null || n < 0) return "Sin dato";
      if (n === 0) return "Sin hijos";
      if (n === 1) return "1 hijo";
      if (n === 2) return "2 hijos";
      return "3 o más hijos";
    }
    if (key === "__tramo_antiguedad" || key === "__mes_ingreso") {
      const date = parseDate(record.fecha_ingreso);
      if (!date) return "Sin dato";
      if (key === "__mes_ingreso") return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
      const years = Math.max(0, (Date.now() - date.getTime()) / 31557600000);
      if (years < 1) return "Menos de 1 año";
      if (years < 4) return "1–3 años";
      if (years < 7) return "4–6 años";
      if (years < 11) return "7–10 años";
      return "Más de 10 años";
    }
    return record[key];
  }

  function buildFieldCatalog(config, records) {
    const fields = [
      { key: "nombre", label: "Nombre del socio/a", section: "Identificación de consulta", type: "text", dimension: true },
      { key: "calidad", label: "Calidad organizacional", section: "Afiliación", type: "text", dimension: true },
      { key: "estado", label: "Estado de afiliación", section: "Afiliación", type: "text", dimension: true },
      { key: "fecha_ingreso", label: "Fecha de ingreso sindical", section: "Afiliación", type: "date", dimension: true },
      { key: "__cargo_sindical", label: "Cargo(s) sindical(es)", section: "Dirigencia", type: "multi", dimension: true, special: true },
      { key: "__cantidad_cargos_sindicales", label: "Cantidad de cargos sindicales", section: "Dirigencia", type: "number", dimension: true, special: true }
    ];
    const known = new Set(fields.map(f => f.key));
    (Array.isArray(config) ? config : []).forEach(row => {
      const key = String(row && row.campo_key || "").trim();
      if (!key || row.activo === false || row.visible === false || OMIT_FIELDS.has(key) || known.has(key)) return;
      const values = records.map(r => r[key]);
      const friendlyLabel = key === "cargo" ? "Cargo laboral / función" : key === "cargo_antiguo" ? "Cargo laboral anterior" : String(row.etiqueta || labelCase(key));
      fields.push({ key, label: friendlyLabel, section: SECTION_LABELS[row.seccion] || labelCase(row.seccion || "otros"), type: inferType(key, values), dimension: true, custom: row.es_personalizado === true });
      known.add(key);
    });
    if (known.has("edad")) fields.push({ key: "__rango_edad", label: "Rango de edad", section: "Datos personales", type: "text", dimension: true, special: true });
    if (known.has("hijos")) fields.push({ key: "__rango_hijos", label: "Rango de hijos", section: "Datos personales", type: "text", dimension: true, special: true });
    if (known.has("fecha_ingreso")) {
      fields.push({ key: "__tramo_antiguedad", label: "Tramo de antigüedad sindical", section: "Afiliación", type: "text", dimension: true, special: true });
      fields.push({ key: "__mes_ingreso", label: "Mes de incorporación sindical", section: "Afiliación", type: "text", dimension: true, special: true });
    }
    const numericKeys = new Set(fields.filter(f => f.type === "number").map(f => f.key));
    const bonusKeys = ["bono_puntualidad","bono_asistencia","bono_brigasdista","incentivo_confiabiliadad","premio_cumpl_grupal_nps","premio_cumpl_grupal_ventas","comision_connect","bono_trabajo_nocturno","quiebre_stock","bono_inventario","incentivo_produccion_cajas","comision_efectiva","bono_click_and_collect","incentivo_tienda_cd_sfs","premio_venta_tienda","incentivo_selft_check_out","premio_click_and_collect","premio_marca","comision_cyd"];
    const assignmentKeys = ["movilizacion","colacion","asignacion_caja"];
    const incomeKeys = ["sueldo","sueldo_convenido","gratificacion","movilizacion","colacion","asignacion_caja"];
    if (bonusKeys.some(k => numericKeys.has(k))) fields.push({ key: "__total_bonos_incentivos", label: "Total registrado de bonos e incentivos", section: "Remuneraciones", type: "number", dimension: false, special: true });
    if (assignmentKeys.some(k => numericKeys.has(k))) fields.push({ key: "__total_asignaciones", label: "Total registrado de asignaciones", section: "Remuneraciones", type: "number", dimension: false, special: true });
    if (["sueldo","sueldo_convenido","gratificacion","movilizacion","colacion","asignacion_caja"].some(k => numericKeys.has(k))) fields.push({ key: "__total_ingreso_registrado", label: "Total registrado de componentes económicos", section: "Remuneraciones", type: "number", dimension: false, special: true });
    return fields;
  }

  function uniqueDimensionValues(records, key) {
    const set = new Set();
    records.forEach(record => {
      const raw = getRaw(record, key);
      const values = Array.isArray(raw) ? raw : [raw];
      values.forEach(v => set.add(v === null || v === undefined || String(v).trim() === "" ? "(Sin dato)" : String(v).trim()));
    });
    return Array.from(set).sort((a,b) => a.localeCompare(b, "es-CL", { numeric: true, sensitivity: "base" }));
  }

  function combinations(valuesByField) {
    return valuesByField.reduce((acc, values) => {
      const next = [];
      acc.forEach(prefix => values.forEach(value => next.push(prefix.concat([value]))));
      return next;
    }, [[]]);
  }

  function metricValue(acc, operation) {
    if (!acc || !acc.count) return null;
    if (operation === "count" || operation === "count_nonempty") return acc.count;
    if (operation === "sum") return acc.sum;
    if (operation === "average") return acc.sum / acc.count;
    if (operation === "min") return acc.min;
    if (operation === "max") return acc.max;
    return acc.count;
  }

  function computePivot(records, fields, config) {
    const rows = (config.rows || []).filter(k => fields.some(f => f.key === k));
    const columns = (config.columns || []).filter(k => fields.some(f => f.key === k));
    const filters = config.filters || [];
    const operation = config.operation || "count";
    const valueField = config.valueField || "";
    const selected = records.filter(record => filters.every(filter => {
      if (!filter || !filter.key || !filter.value || filter.value === "__ALL__") return true;
      const raw = getRaw(record, filter.key);
      const vals = Array.isArray(raw) ? raw.map(String) : [raw == null || String(raw).trim() === "" ? "(Sin dato)" : String(raw).trim()];
      return vals.includes(filter.value);
    }));
    const rowMap = new Map(), colMap = new Map(), cells = new Map(), rowPeople = new Map();
    const overall = { sum: 0, count: 0, min: Infinity, max: -Infinity };
    const overallPeople = new Set();
    const personKey = (record, index) => String(record.rut || record.persona_id || record.afiliacion_id || record.id || `registro-${index}`);
    function normalizeValues(key, record) {
      const raw = getRaw(record, key);
      const arr = Array.isArray(raw) ? raw : [raw];
      return Array.from(new Set(arr.map(v => v == null || String(v).trim() === "" ? "(Sin dato)" : String(v).trim())));
    }
    function add(acc, record) {
      if (operation === "count") { acc.count += 1; return; }
      if (operation === "count_nonempty") {
        const raw = valueField ? getRaw(record, valueField) : null;
        if (raw !== null && raw !== undefined && String(raw).trim() !== "") acc.count += 1;
        return;
      }
      const n = parseNumber(getRaw(record, valueField));
      if (n === null) return;
      acc.sum += n; acc.count += 1; acc.min = Math.min(acc.min, n); acc.max = Math.max(acc.max, n);
    }
    selected.forEach((record, recordIndex) => {
      const person = personKey(record, recordIndex);
      overallPeople.add(person);
      const rowCombos = rows.length ? combinations(rows.map(k => normalizeValues(k, record))) : [[]];
      const colCombos = columns.length ? combinations(columns.map(k => normalizeValues(k, record))) : [[]];
      rowCombos.forEach(rowParts => {
        const rowKey = rowParts.length ? rowParts.join(" › ") : "Total general";
        if (!rowMap.has(rowKey)) rowMap.set(rowKey, rowParts);
        if (!rowPeople.has(rowKey)) rowPeople.set(rowKey, new Set());
        rowPeople.get(rowKey).add(person);
        colCombos.forEach(colParts => {
          const colKey = colParts.length ? colParts.join(" › ") : "Total";
          if (!colMap.has(colKey)) colMap.set(colKey, colParts);
          if (!cells.has(rowKey)) cells.set(rowKey, new Map());
          const rowCells = cells.get(rowKey);
          if (!rowCells.has(colKey)) rowCells.set(colKey, { sum: 0, count: 0, min: Infinity, max: -Infinity });
          add(rowCells.get(colKey), record);
          add(overall, record);
        });
      });
    });
    const sortKeys = map => Array.from(map.keys()).sort((a,b) => a.localeCompare(b, "es-CL", { numeric: true, sensitivity: "base" }));
    const rowKeys = sortKeys(rowMap), allColKeys = sortKeys(colMap), colKeys = columns.length ? allColKeys : [];
    const maxCells = 12000;
    if (rowKeys.length * Math.max(1, allColKeys.length) > maxCells) throw new Error("El cruce genera demasiadas celdas. Reduce los campos o aplica filtros.");
    const headers = [rows.length ? rows.map(k => fields.find(f => f.key === k).label).join(" / ") : "Resultado", ...(columns.length ? colKeys : [rows.length ? "Resultado" : "Cantidad"]), ...(columns.length ? ["Total general"] : []), "Socios (RUT)"];
    const tableRows = rowKeys.map(rowKey => {
      const rowCells = cells.get(rowKey) || new Map();
      const vals = columns.length ? colKeys.map(colKey => metricValue(rowCells.get(colKey), operation)) : [];
      const totalAcc = { sum: 0, count: 0, min: Infinity, max: -Infinity };
      allColKeys.forEach(colKey => {
        const a = rowCells.get(colKey); if (!a) return;
        totalAcc.sum += a.sum; totalAcc.count += a.count;
        if (a.count) { totalAcc.min = Math.min(totalAcc.min, a.min); totalAcc.max = Math.max(totalAcc.max, a.max); }
      });
      return { label: rowKey, values: vals, total: metricValue(rows.length ? totalAcc : overall, operation), socioCount: (rowPeople.get(rowKey) || new Set()).size };
    });
    const grandValues = columns.length ? colKeys.map(colKey => {
      const a = { sum: 0, count: 0, min: Infinity, max: -Infinity };
      rowKeys.forEach(rowKey => { const cell = cells.get(rowKey) && cells.get(rowKey).get(colKey); if (!cell) return; a.sum += cell.sum; a.count += cell.count; if (cell.count) { a.min = Math.min(a.min, cell.min); a.max = Math.max(a.max, cell.max); } });
      return metricValue(a, operation);
    }) : [];
    if (rows.length) tableRows.push({ label: "Total general", values: grandValues, total: metricValue(overall, operation), socioCount: overallPeople.size, grand: true });
    else if (tableRows.length) tableRows[0].socioCount = overallPeople.size;
    const totalPeople = new Set(records.map((record, index) => personKey(record, index))).size;
    return { headers, rows: tableRows, filteredCount: overallPeople.size, totalCount: totalPeople, operation, valueField, rowKeys, colKeys };
  }

  function displayNumber(value) {
    if (value === null || value === undefined || !Number.isFinite(Number(value))) return "—";
    return new Intl.NumberFormat("es-CL", { maximumFractionDigits: 2 }).format(Number(value));
  }

  function el(id) { return document.getElementById(id); }
  function setStatus(message, error) { const node = el("federacionPivotStatus"); if (node) { node.textContent = message; node.classList.toggle("is-error", !!error); } }

  function fieldCoverage(field) {
    let filled = 0;
    state.records.forEach(record => {
      const value = getRaw(record, field.key);
      if (field.key === "__rango_edad" || field.key === "__rango_hijos") { if (value && value !== "Sin dato") filled++; return; }
      if (Array.isArray(value)) { if (value.some(v => v !== "Cargo no informado" && String(v).trim() !== "")) filled++; return; }
      if (value !== null && value !== undefined && String(value).trim() !== "") filled++;
    });
    return `${filled}/${state.records.length} con datos`;
  }

  function typeLabel(field) {
    return field.type === "number" ? "Numérico" : field.type === "date" ? "Fecha" : field.type === "multi" ? "Varios cargos" : "Texto";
  }

  function renderZoneCatalog(zone) {
    const box = el("federacionBasePivotPanel")?.querySelector(`[data-pivot-catalog="${zone}"]`);
    if (!box) return;
    box.replaceChildren();
    const search = document.createElement("input");
    search.type = "search"; search.className = "socio-pivot-catalog-search";
    search.placeholder = "Buscar campo…"; search.setAttribute("aria-label", `Buscar campo para ${zone}`);
    const list = document.createElement("div"); list.className = "socio-pivot-dropdown-list";
    box.append(search, list);
    const draw = () => {
      const term = norm(search.value);
      list.replaceChildren();
      const availableFields = state.fields
        .filter(field => field.dimension
          && !state[zone].some(entry => (zone === "filters" ? entry.key : entry) === field.key)
          && (!term || norm(`${field.label} ${typeLabel(field)}`).includes(term)))
        .sort((a, b) => a.label.localeCompare(b.label, "es-CL", { sensitivity: "base", numeric: true }));
      if (!availableFields.length) {
        const empty = document.createElement("p");
        empty.className = "socio-pivot-empty";
        empty.textContent = "No hay campos disponibles que coincidan con la búsqueda.";
        list.appendChild(empty);
        return;
      }
      availableFields.forEach(field => {
        const option = document.createElement("button");
        option.type = "button";
        option.className = "socio-pivot-field-option";
        const name = document.createElement("span");
        name.textContent = field.label;
        const meta = document.createElement("small");
        meta.textContent = `${typeLabel(field)} · ${fieldCoverage(field)}`;
        option.append(name, meta);
        option.addEventListener("click", () => {
          state.pending[zone] = field.key;
          updateZoneControls(zone);
          closeZoneCatalog(zone);
        });
        list.appendChild(option);
      });
    };
    search.addEventListener("input", draw);
    draw();
  }

  function updateZoneControls(zone) {
    const field = state.fields.find(f => f.key === state.pending[zone]);
    const trigger = el("federacionBasePivotPanel")?.querySelector(`[data-pivot-select="${zone}"]`);
    const add = el("federacionBasePivotPanel")?.querySelector(`[data-pivot-add="${zone}"]`);
    const zoneLabel = zone === "rows" ? "Filas" : zone === "columns" ? "Columnas" : "Filtros";
    if (trigger) trigger.textContent = field ? field.label : "Selecciona un campo";
    if (add) { add.disabled = !field; add.textContent = field ? `Agregar «${field.label}» a ${zoneLabel}` : "Agregar"; }
  }

  function closeZoneCatalog(zone) {
    const box = el("federacionBasePivotPanel")?.querySelector(`[data-pivot-catalog="${zone}"]`);
    const trigger = el("federacionBasePivotPanel")?.querySelector(`[data-pivot-select="${zone}"]`);
    if (box) box.hidden = true;
    if (trigger) trigger.setAttribute("aria-expanded", "false");
    if (state.openCatalog === zone) state.openCatalog = null;
  }

  function toggleZoneCatalog(zone) {
    if (state.openCatalog && state.openCatalog !== zone) closeZoneCatalog(state.openCatalog);
    const box = el("federacionBasePivotPanel")?.querySelector(`[data-pivot-catalog="${zone}"]`);
    const trigger = el("federacionBasePivotPanel")?.querySelector(`[data-pivot-select="${zone}"]`);
    if (!box || !trigger) return;
    if (!box.hidden) { closeZoneCatalog(zone); return; }
    renderZoneCatalog(zone); box.hidden = false; trigger.setAttribute("aria-expanded", "true"); state.openCatalog = zone;
    box.querySelector("input")?.focus();
  }

  function populateValueSelect() {
    const value = el("federacionPivotValueField");
    if (value) {
      const current = value.value;
      value.replaceChildren(new Option("Selecciona un campo", ""));
      state.fields.forEach(f => value.add(new Option(f.label, f.key)));
      if (state.fields.some(f => f.key === current)) value.value = current;
    }
  }

  function renderChips(zone) {
    const box = el(zone === "rows" ? "federacionPivotRows" : zone === "columns" ? "federacionPivotColumns" : "federacionPivotFilters");
    if (!box) return;
    box.replaceChildren();
    const entries = state[zone];
    if (!entries.length) return;
    entries.forEach((entry, index) => {
      const key = zone === "filters" ? entry.key : entry;
      const field = state.fields.find(f => f.key === key);
      const chip = document.createElement("div"); chip.className = "socio-pivot-chip";
      if (zone === "filters") {
        const label = document.createElement("span"); label.textContent = (field?.label || key) + ":"; chip.appendChild(label);
        const select = document.createElement("select"); select.setAttribute("aria-label", "Filtrar " + (field?.label || key));
        select.add(new Option("Todos", "__ALL__"));
        uniqueDimensionValues(state.records, key).forEach(v => select.add(new Option(v, v)));
        select.value = entry.value || "__ALL__";
        select.addEventListener("change", () => { entry.value = select.value; runPivot(); });
        chip.appendChild(select);
      } else {
        const label = document.createElement("span"); label.textContent = field?.label || key; chip.appendChild(label);
      }
      const remove = document.createElement("button"); remove.type = "button"; remove.textContent = "×"; remove.title = "Quitar campo";
      remove.addEventListener("click", () => { state[zone].splice(index, 1); renderBuilder(); runPivot(); });
      chip.appendChild(remove); box.appendChild(chip);
    });
  }

  function renderBuilder() {
    ["rows", "columns", "filters"].forEach(renderChips);
    populateValueSelect();
    ["rows", "columns", "filters"].forEach(updateZoneControls);
    const op = el("federacionPivotOperation"), field = el("federacionPivotValueField");
    if (op && field) {
      const numeric = state.fields.filter(f => f.type === "number");
      Array.from(op.options).forEach(option => { option.disabled = ["sum", "average", "min", "max"].includes(option.value) && !numeric.length; });
      if (["sum", "average", "min", "max"].includes(op.value) && field.value && !numeric.some(f => f.key === field.value)) field.value = numeric[0]?.key || "";
      Array.from(field.options).forEach(option => { option.disabled = ["sum", "average", "min", "max"].includes(op.value) && option.value && !numeric.some(f => f.key === option.value); });
    }
  }

  function addField(zone, key) {
    if (!key || !state.fields.some(f => f.key === key)) return;
    if (zone === "filters") {
      if (!state.filters.some(f => f.key === key)) state.filters.push({ key, value: "__ALL__" });
    } else if (!state[zone].includes(key)) state[zone].push(key);
    renderBuilder(); runPivot();
  }

  function renderResult(result) {
    const wrap = el("federacionPivotTableWrap"), summary = el("federacionPivotResultSummary"), exportButton = el("federacionPivotExport");
    if (!wrap) return;
    wrap.replaceChildren();
    if (summary) summary.textContent = `${result.filteredCount} de ${result.totalCount} socios considerados · ${result.rowKeys.length} fila(s) · ${result.colKeys.length} columna(s)`;
    const table = document.createElement("table"); table.className = "socio-pivot-table";
    const thead = document.createElement("thead"), hr = document.createElement("tr");
    result.headers.forEach((h, i) => { const th = document.createElement("th"); th.textContent = h; if (i === 0) th.scope = "col"; hr.appendChild(th); });
    thead.appendChild(hr);
    const tbody = document.createElement("tbody");
    result.rows.forEach(row => {
      const tr = document.createElement("tr");
      const first = document.createElement("td"); first.textContent = row.label; tr.appendChild(first);
      row.values.forEach(v => { const td = document.createElement("td"); td.className = "socio-pivot-number"; td.textContent = displayNumber(v); tr.appendChild(td); });
      const total = document.createElement("td"); total.className = "socio-pivot-number"; total.textContent = displayNumber(row.total); tr.appendChild(total);
      const people = document.createElement("td"); people.className = "socio-pivot-number"; people.textContent = displayNumber(row.socioCount); tr.appendChild(people);
      tbody.appendChild(tr);
    });
    table.append(thead, tbody); wrap.appendChild(table);
    if (exportButton) exportButton.disabled = !result.rows.length;
    renderChart(result);
  }

  function runPivot() {
    if (!state.records.length || !state.fields.length) return;
    try {
      const operation = el("federacionPivotOperation")?.value || "count";
      const valueField = el("federacionPivotValueField")?.value || "";
      if (operation === "count_nonempty" && !valueField) throw new Error("Selecciona el campo cuyos valores informados quieres contar.");
      if (["sum", "average", "min", "max"].includes(operation)) {
        const field = state.fields.find(f => f.key === valueField);
        if (!field || field.type !== "number") throw new Error("Selecciona un campo numérico para esta operación.");
      }
      const result = computePivot(state.records, state.fields, { rows: state.rows, columns: state.columns, filters: state.filters, operation, valueField });
      if (state.percentageMode && result.columns && result.columns.length) {
        result.rows = result.rows.map(row => {
          if (row.grand) return row;
          const sum = row.values.reduce((total, value) => total + (Number(value) || 0), 0);
          return { ...row, values: row.values.map(value => sum ? Number(((Number(value) || 0) / sum * 100).toFixed(1)) : 0), total: sum ? 100 : 0 };
        });
        const grand = result.rows.find(row => row.grand);
        if (grand) {
          const total = grand.values.reduce((sum, value) => sum + (Number(value) || 0), 0);
          grand.values = grand.values.map(value => total ? Number(((Number(value) || 0) / total * 100).toFixed(1)) : 0);
          grand.total = 100;
        }
        result.percentageMode = true;
      }
      state.result = result; renderResult(result);
    } catch (error) { setStatus(error.message || "No se pudo construir la tabla dinámica.", true); }
  }


  function clearPivot() {
    state.rows = []; state.columns = []; state.filters = [];
    state.pending = { rows: "", columns: "", filters: "" };
    state.result = null;
    ["rows", "columns", "filters"].forEach(closeZoneCatalog);
    const operation = el("federacionPivotOperation"), valueField = el("federacionPivotValueField");
    if (operation) operation.value = "";
    if (valueField) valueField.value = "";
    renderBuilder();
    const summary = el("federacionPivotResultSummary"), wrap = el("federacionPivotTableWrap"), chart = el("federacionPivotChart"), exportButton = el("federacionPivotExport");
    if (summary) summary.textContent = "";
    if (wrap) wrap.textContent = "Tabla dinámica en 0. Selecciona los campos para construir un nuevo análisis.";
    if (chart) chart.textContent = "El gráfico aparecerá al generar un resultado.";
    if (exportButton) exportButton.disabled = true;
    setStatus("Configuración de tabla dinámica borrada. Los datos, sindicatos seleccionados y modelos guardados se mantienen.");
  }

  function currentModelConfig() {
    return { rows: [...state.rows], columns: [...state.columns], filters: state.filters.map(f => ({ key: f.key, value: f.value || "__ALL__" })), operation: el("federacionPivotOperation")?.value || "count", valueField: el("federacionPivotValueField")?.value || "" };
  }
  function readPersonalModels() {
    try { return JSON.parse(localStorage.getItem(state.modelStorageKey) || "[]").filter(m => m && m.id && m.name && m.config); } catch (_) { return []; }
  }
  function refreshPersonalModels(selectedId) {
    const select = el("federacionPivotSavedModels"); if (!select) return;
    select.replaceChildren(new Option("Selecciona un modelo guardado", ""));
    readPersonalModels().forEach(model => select.add(new Option(model.name, model.id)));
    if (selectedId) select.value = selectedId;
    const enabled = !!select.value;
    if (el("federacionPivotApplyModel")) el("federacionPivotApplyModel").disabled = !enabled;
    if (el("federacionPivotDeleteModel")) el("federacionPivotDeleteModel").disabled = !enabled;
  }
  function savePersonalModel() {
    if (!state.modelStorageKey || !state.fields.length) { setStatus("Primero carga los datos de los sindicatos seleccionados para guardar un modelo.", true); return; }
    const name = window.prompt("Nombre para este modelo personal:");
    if (!name || !name.trim()) return;
    const models = readPersonalModels();
    if (models.some(m => m.name.toLocaleLowerCase("es-CL") === name.trim().toLocaleLowerCase("es-CL"))) { setStatus("Ya existe un modelo personal con ese nombre. Elige otro.", true); return; }
    const id = "m_" + Date.now().toString(36) + Math.random().toString(36).slice(2,7);
    models.push({ id, name: name.trim().slice(0,80), config: currentModelConfig(), savedAt: new Date().toISOString() });
    try { localStorage.setItem(state.modelStorageKey, JSON.stringify(models)); refreshPersonalModels(id); setStatus("Modelo personal guardado en este navegador para tu usuario y Federación."); }
    catch (_) { setStatus("No fue posible guardar el modelo en el almacenamiento de este navegador.", true); }
  }
  function applyPersonalModel() {
    const id = el("federacionPivotSavedModels")?.value; const model = readPersonalModels().find(m => m.id === id); if (!model) return;
    const c = model.config;
    state.rows = (c.rows || []).filter(k => state.fields.some(f => f.key === k));
    state.columns = (c.columns || []).filter(k => state.fields.some(f => f.key === k));
    state.filters = (c.filters || []).filter(f => state.fields.some(x => x.key === f.key)).map(f => ({ key:f.key, value:f.value || "__ALL__" }));
    if (el("federacionPivotOperation")) el("federacionPivotOperation").value = c.operation || "count";
    renderBuilder(); if (el("federacionPivotValueField")) el("federacionPivotValueField").value = state.fields.some(f => f.key === c.valueField) ? c.valueField : "";
    runPivot(); setStatus(`Modelo personal «${model.name}» aplicado. Los resultados se recalcularon con los datos actuales.`);
  }
  function deletePersonalModel() {
    const select = el("federacionPivotSavedModels"), id = select?.value; const model = readPersonalModels().find(m => m.id === id); if (!model) return;
    if (!window.confirm(`¿Eliminar el modelo personal «${model.name}»? Esta acción no afecta los datos sindicales.`)) return;
    localStorage.setItem(state.modelStorageKey, JSON.stringify(readPersonalModels().filter(m => m.id !== id))); refreshPersonalModels();
  }
  function renderChart(result) {
    const host = el("federacionPivotChart"); if (!host) return; host.replaceChildren();
    const rows = result.rows.filter(r => !r.grand && r.label !== "Total general");
    if (!rows.length) { host.textContent = "No hay resultados suficientes para graficar."; return; }
    const series = result.headers.slice(1, result.headers.length - (result.rows.some(r => r.values.length && result.headers.length > r.values.length + 1) ? 1 : 0));
    const values = rows.map(r => ({ label:r.label, value: result.columns?.length ? (r.values.reduce((a,v)=>a+(Number(v)||0),0)) : Number(r.total)||0 }));
    const max = Math.max(1, ...values.map(v=>v.value)); const type = el("federacionPivotChartType")?.value || "bar";
    const svgNS = "http://www.w3.org/2000/svg", width = 760, rowH = 38, height = Math.max(100, values.length * rowH + 24);
    const svg = document.createElementNS(svgNS,"svg"); svg.setAttribute("viewBox",`0 0 ${width} ${height}`); svg.setAttribute("role","presentation"); svg.setAttribute("width","100%"); svg.setAttribute("height",String(height));
    values.forEach((item,i)=>{
      const y=i*rowH+8, label=document.createElementNS(svgNS,"text"); label.setAttribute("x","4"); label.setAttribute("y",String(y+17)); label.setAttribute("font-size","12"); label.textContent=item.label.length>30?item.label.slice(0,27)+"…":item.label; svg.append(label);
      const bar=document.createElementNS(svgNS,"rect"); const barWidth=Math.max(2,(item.value/max)*430); bar.setAttribute("x",type==="column"?String(210+i* Math.max(8,500/values.length)):"220"); bar.setAttribute("y",type==="column"?String(8+Math.max(0,220-barWidth)):String(y)); bar.setAttribute("width",type==="column"?String(Math.max(8,Math.min(40,500/values.length-5))):String(barWidth)); bar.setAttribute("height",type==="column"?String(barWidth):"22"); bar.setAttribute("rx","4"); bar.setAttribute("fill","#168b8a"); svg.append(bar);
      const val=document.createElementNS(svgNS,"text"); val.setAttribute("x",type==="column"?String(210+i*Math.max(8,500/values.length)):String(228+barWidth)); val.setAttribute("y",type==="column"?String(18+Math.max(0,220-barWidth)):String(y+16)); val.setAttribute("font-size","11"); val.textContent=displayNumber(item.value); svg.append(val);
    });
    host.appendChild(svg);
  }

  function exportResult() {
    if (!state.result) return;
    const matrix = [state.result.headers];
    state.result.rows.forEach(row => matrix.push([row.label, ...row.values.map(v => v == null ? "" : v), row.total == null ? "" : row.total, row.socioCount == null ? "" : row.socioCount]));
    if (window.XLSX && window.XLSX.utils && typeof window.XLSX.writeFile === "function") {
      const sheet = window.XLSX.utils.aoa_to_sheet(matrix);
      const book = window.XLSX.utils.book_new(); window.XLSX.utils.book_append_sheet(book, sheet, "Tabla dinamica");
      window.XLSX.writeFile(book, "NEOMEC_tabla_dinamica.xlsx");
      return;
    }
    const csv = "\ufeff" + matrix.map(row => row.map(v => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"').join(";")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = "NEOMEC_tabla_dinamica.csv"; a.click(); URL.revokeObjectURL(url);
  }

  function findField(patterns) {
    return state.fields.find(f => patterns.some(p => norm(f.key) === norm(p) || norm(f.label) === norm(p) || norm(f.label).includes(norm(p))));
  }
  const ANALYSIS_BONUS_FIELDS = [
    "bono_puntualidad", "bono_asistencia", "bono_brigasdista", "incentivo_confiabiliadad",
    "premio_cumpl_grupal_nps", "premio_cumpl_grupal_ventas", "comision_connect",
    "bono_trabajo_nocturno", "quiebre_stock", "bono_inventario", "incentivo_produccion_cajas",
    "comision_efectiva", "semnana_corrida", "bono_click_and_collect", "incentivo_tienda_cd_sfs",
    "premio_venta_tienda", "incentivo_selft_check_out", "premio_click_and_collect", "premio_marca", "comision_cyd"
  ];
  function applyExpandedAnalysis(title, dimensions, measureKeys, mode, note) {
    const baseRecords = (state.baseRecords || state.records).slice();
    const baseFields = (state.baseFields || state.fields).slice();
    const available = measureKeys.map(key => baseFields.find(f => norm(f.key) === norm(key) || norm(f.label) === norm(key))).filter(Boolean);
    const dimFields = dimensions.map(key => baseFields.find(f => norm(f.key) === norm(key) || norm(f.label) === norm(key))).filter(Boolean);
    const expanded = [];
    baseRecords.forEach(record => {
      available.forEach(field => {
        const raw = record[field.key];
        const hasValue = raw !== null && raw !== undefined && String(raw).trim() !== "";
        const affirmative = hasValue && !/^(no|false|0|n\/a|na)$/i.test(String(raw).trim());
        const amount = mode === "coverage" ? (affirmative ? 1 : null) : (hasValue ? parseNumber(raw) : null);
        // Mantiene visible cada concepto aunque no tenga valores; los faltantes no se convierten en cero.
        expanded.push({ ...record, __concepto_analisis: field.label, __valor_analisis: amount });
      });
    });
    state.records = expanded;
    state.fields = [...baseFields.filter(f => !["__concepto_analisis", "__valor_analisis"].includes(f.key)),
      { key: "__concepto_analisis", label: "Concepto", section: "Análisis institucional", type: "text", dimension: true, special: true },
      { key: "__valor_analisis", label: mode === "coverage" ? "Socios con dato/beneficio informado" : "Monto registrado ($)", section: "Análisis institucional", type: "number", dimension: false, special: true }];
    state.rows = dimFields.map(f => f.key);
    state.columns = ["__concepto_analisis"];
    state.filters = []; state.percentageMode = false;
    renderBuilder();
    const op = el("federacionPivotOperation"); if (op) op.value = "sum";
    const vf = el("federacionPivotValueField"); if (vf) vf.value = "__valor_analisis";
    runPivot();
    setStatus(`${title} · Cada concepto se calcula por separado. ${note} · Registros de concepto con dato: ${expanded.length}.`, !expanded.length || !available.length || !dimFields.length);
  }

  function applyPreset(name) {
    state.records = (state.baseRecords || state.records).slice();
    state.fields = (state.baseFields || state.fields).slice();
    state.rows = []; state.columns = []; state.filters = []; state.percentageMode = false;
    state.pending = { rows: "", columns: "", filters: "" };
    const find = (...names) => findField(names);
    const cargo = find("cargo_actual", "cargo actual");
    const depto = find("departamento");
    const jornada = find("jornada");
    const genero = find("genero", "género");
    const sueldo = find("sueldo");
    const antiguedad = find("antiguedad", "antigüedad");
    const rangoAntiguedad = find("__tramo_antiguedad_laboral");
    const edad = find("__rango_edad", "edad");
    const estadoCivil = find("estado_civil", "estado civil");
    const hijos = find("hijos", "__rango_hijos");
    const asignacion = find("movilizacion", "colacion", "asignacion_caja", "asignacion caja");
    const totalBonos = find("__total_bonos_incentivos");
    const totalAsignaciones = find("__total_asignaciones");
    const totalIngreso = find("__total_ingreso_registrado");
    const use = (row, column) => { if (row) state.rows.push(row.key); if (column) state.columns.push(column.key); };
    let operation = "count", valueField = "", title = "", note = "";
    switch (name) {
      case "remuneraciones-cargo-departamento":
        title = "Remuneraciones por cargo y departamento"; use(cargo, depto); operation = sueldo ? "average" : "count"; valueField = sueldo?.key || "";
        note = sueldo ? "La tabla presenta el sueldo promedio por cargo y departamento, junto con la cantidad de registros. Los grupos con pocos casos deben interpretarse con cautela." : "No existe un campo Sueldo disponible para calcular promedios."; break;
      case "remuneraciones-antiguedad":
        title = "Remuneraciones según antigüedad laboral"; use(rangoAntiguedad || antiguedad, cargo); operation = sueldo ? "average" : "count"; valueField = sueldo?.key || "";
        note = antiguedad ? "Se utiliza la columna Antigüedad laboral existente; no se activa ni modifica la automatización de antigüedad pausada." : "No se encontró Antigüedad laboral en los campos disponibles."; break;
      case "composicion-ingresos":
        applyExpandedAnalysis("Composición de remuneraciones e ingresos", ["cargo_actual", "departamento"], ["sueldo", "sueldo_convenido", "gratificacion", "movilizacion", "colacion", "asignacion_caja"], "money", "Sueldo y Sueldo Convenido se muestran como conceptos separados; no se suman entre sí. Los vacíos se excluyen."); return;
      case "bonos-cargo":
        applyExpandedAnalysis("Bonos e incentivos por cargo", ["cargo_actual"], ANALYSIS_BONUS_FIELDS, "money", "Desglosa cada bono/comisión por separado y calcula su monto registrado. Los campos vacíos no se consideran pagos de cero."); return;
      case "asignaciones-jornada-departamento":
        applyExpandedAnalysis("Asignaciones económicas por jornada y departamento", ["jornada", "departamento"], ["movilizacion", "colacion", "asignacion_caja"], "money", "Desglosa Movilizacion, Colacion y Asignacion Caja sin sumar conceptos distintos en una sola cifra."); return;
      case "brechas-genero":
        title = "Brechas remuneracionales por género"; use(cargo, genero); operation = sueldo ? "average" : "count"; valueField = sueldo?.key || "";
        note = "Compara promedios dentro de cada cargo. La tabla no demuestra por sí sola discriminación ni controla diferencias de jornada u otras condiciones."; break;
      case "jornada-remuneraciones":
        title = "Jornadas laborales y remuneraciones por departamento"; use(depto, jornada); operation = sueldo ? "average" : "count"; valueField = sueldo?.key || "";
        note = "Muestra cantidad de socios y sueldo promedio por departamento y jornada. No infiere horas efectivamente trabajadas."; break;
      case "beneficios-familiares":
        applyExpandedAnalysis("Beneficios familiares y asignaciones por socio", ["departamento", "estado_civil", "genero", "edad", "hijos"], ["asignacion_familiar", "excelencia_academica", "beneficio_nacimiento", "beneficio_defuncion"], "coverage", "Cuenta socios con información/beneficio registrado por concepto; no interpreta campos vacíos como cero ni presume elegibilidad."); return;
      case "bonos-departamento":
        applyExpandedAnalysis("Bonos e incentivos por departamento", ["departamento"], ANALYSIS_BONUS_FIELDS, "money", "Desglose por cada concepto de bono/comisión y departamento. Los campos vacíos no se consideran pagos de cero."); return;
      case "antiguedad-bonos-cargo":
        applyExpandedAnalysis("Antigüedad y distribución de bonos por cargo", ["antiguedad", "cargo_actual"], ANALYSIS_BONUS_FIELDS, "money", "Cruza la columna Antigüedad laboral con Cargo Actual y desglosa los bonos por concepto. No usa antigüedad sindical."); return;
      default: return;
    }
    renderBuilder();
    const op = el("federacionPivotOperation");
    if (op) op.value = operation;
    const vf = el("federacionPivotValueField");
    if (vf) vf.value = valueField;
    runPivot();
    setStatus(`${title} · Filas: ${state.rows.map(k => state.fields.find(f => f.key === k)?.label || k).join(" / ") || "No disponible"} · Columnas: ${state.columns.map(k => state.fields.find(f => f.key === k)?.label || k).join(" / ") || "Sin desglose"}. ${note}`, !state.rows.length || (operation !== "count" && !valueField));
  }

  function selectedUnionIds() {
    const chosen = Array.from(el("federacionPivotUnionOptions")?.querySelectorAll('input[type="checkbox"]:checked') || []).map(input => input.value).filter(Boolean);
    return chosen.length ? chosen : state.unionOptions.map(u => String(u.id));
  }
  function renderUnionChecklist() {
    const list = el("federacionPivotUnionOptions");
    const all = el("federacionPivotAllUnions");
    if (!list) return;
    list.replaceChildren();
    state.unionOptions.forEach(union => {
      const label = document.createElement("label");
      label.className = "socio-pivot-union-option";
      const input = document.createElement("input");
      input.type = "checkbox"; input.value = String(union.id); input.checked = true;
      const name = document.createElement("span"); name.textContent = union.nombre;
      label.append(input, name); list.append(label);
    });
    if (all) all.checked = true;
  }
  function syncUnionAllCheckbox() {
    const all = el("federacionPivotAllUnions");
    const inputs = Array.from(el("federacionPivotUnionOptions")?.querySelectorAll('input[type="checkbox"]') || []);
    if (all) all.checked = inputs.length > 0 && inputs.every(input => input.checked);
  }
  function applyUnionScope() {
    const chosen = selectedUnionIds();
    state.records = state.allRecords.filter(r => chosen.includes(String(r.sindicato_id)));
    // The RPC catalog contains only visible, active fields configured in the participating
    // union databases. Structural federation metadata is deliberately not a field dimension.
    const config = state.sourceConfig.filter(f => chosen.includes(String(f.sindicato_id)));
    state.fields = buildFieldCatalog(config, state.records);
    state.baseRecords = state.records.slice(); state.baseFields = state.fields.slice();
    state.rows = []; state.columns = []; state.filters = []; state.pending = { rows: "", columns: "", filters: "" }; state.result = null;
    // La tabla dinámica comienza siempre vacía: ningún campo se agrega por defecto.
    // El usuario decide qué dimensiones y medidas incorporar al análisis.
    renderBuilder();
    const wrap = el("federacionPivotTableWrap");
    if (wrap) wrap.textContent = state.records.length
      ? "Tabla dinámica en 0. Selecciona los campos para construir un nuevo análisis."
      : "No hay socios activos en los sindicatos seleccionados.";
    const chart = el("federacionPivotChart");
    if (chart) chart.textContent = "El gráfico aparecerá al generar un resultado.";
    if (el("federacionPivotResultSummary")) el("federacionPivotResultSummary").textContent = "";
    if (el("federacionPivotExport")) el("federacionPivotExport").disabled = true;
    const scopeName = chosen.length === state.unionOptions.length ? "todos los sindicatos" : chosen.length === 1 ? (state.unionOptions.find(u=>String(u.id)===chosen[0])?.nombre || "el sindicato seleccionado") : `${chosen.length} sindicatos seleccionados`;
    state.modelStorageKey = `neomec_modelos_personales_federacion:${state.federationId}:${chosen.slice().sort().join(",")}`;
    refreshPersonalModels();
    setStatus(`${state.records.length} socios activos de ${scopeName}. ${state.fields.length} campos disponibles según las bases sindicales. Consulta de solo lectura.`);
  }
  async function loadData() {
    if (state.loading) return;
    const context = typeof NEOMEC !== "undefined" ? NEOMEC.contextoActivo : null;
    if (!context || context.tipo !== "FEDERACION" || !context.entidadId || typeof window.puedeAdministrarCentroFederacion !== "function" || !window.puedeAdministrarCentroFederacion(context.cargo)) {
      setStatus("Esta herramienta está disponible para directores vigentes de la Federación.", true); return;
    }
    if (!window.NEOMEC_SUPABASE) { setStatus("No se encontró la conexión con Supabase.", true); return; }
    const acceso = await window.NEOMEC_SUPABASE.rpc("neomec_consultar_acceso_servicio", { p_servicio: "ANALISIS_FEDERATIVO", p_nivel: "FEDERACION", p_organizacion_id: context.entidadId });
    if (acceso.error || !acceso.data || acceso.data.permitido !== true) { setStatus((acceso.data && acceso.data.motivo) || (acceso.error && acceso.error.message) || "El plan federativo no habilita Análisis Federativo.", true); return; }
    state.loading = true; state.federationId = context.entidadId; setStatus("Consultando los socios y campos de las bases sindicales afiliadas…");
    const refresh = el("federacionPivotRefresh"); if (refresh) refresh.disabled = true;
    try {
      const [sociosResult, camposResult] = await Promise.all([
        window.NEOMEC_SUPABASE.rpc("neomec_federacion_base_socios_listar",{p_federacion_id:context.entidadId}),
        window.NEOMEC_SUPABASE.rpc("neomec_federacion_base_socios_campos_listar",{p_federacion_id:context.entidadId})
      ]);
      if(sociosResult.error) throw sociosResult.error;
      if(camposResult.error) throw camposResult.error;
      const payload=sociosResult.data||{}, catalog=camposResult.data||{};
      state.allRecords=Array.isArray(payload.listado)?payload.listado:[];
      state.sourceConfig=Array.isArray(catalog.campos)?catalog.campos:[];
      state.unionOptions=Array.isArray(catalog.sindicatos)?catalog.sindicatos.map(u=>({id:String(u.id),nombre:String(u.nombre||"Sindicato")})):[];
      renderUnionChecklist();
      if(!state.unionOptions.length){state.records=[];state.fields=[];renderBuilder();setStatus("No hay sindicatos con socios activos afiliados a esta Federación.");const wrap=el("federacionPivotTableWrap");if(wrap)wrap.textContent="No hay registros para construir una tabla dinámica.";return;}
      applyUnionScope();
    } catch(error) {
      state.allRecords=[];state.records=[];state.fields=[];state.result=null;
      setStatus("No fue posible consultar los datos autorizados. "+(error.message||error),true);
      const wrap=el("federacionPivotTableWrap");if(wrap)wrap.textContent="No se muestran datos de ejemplo ni resultados simulados.";
    } finally {state.loading=false;if(refresh)refresh.disabled=false;}
  }

  function openPanel() {
    const ids={options:"federacionBaseDatosPanel",config:"federacionBaseConfigPanel",pivot:"federacionBasePivotPanel"};
    Object.entries(ids).forEach(([key,id])=>el(id)?.classList.toggle("hidden",key!=="pivot"));
    el("federacionSociosStartOptions")?.classList.add("hidden");
    loadData();
  }
  function bind() {
    const panel=el("federacionBasePivotPanel"); if(!panel)return;
    el("federacionBasePivotChoice")?.addEventListener("click",openPanel);
    el("federacionBasePivotDirect")?.addEventListener("click",openPanel);
    el("federacionBaseDatosChoiceButton")?.addEventListener("click",()=>{});
    el("federacionPivotBack")?.addEventListener("click",()=>{panel.classList.add("hidden");el("federacionBaseDatosPanel")?.classList.add("hidden");el("federacionBaseConfigPanel")?.classList.add("hidden");el("federacionSociosStartOptions")?.classList.remove("hidden");});
    el("federacionPivotRefresh")?.addEventListener("click",loadData);
    el("federacionPivotRun")?.addEventListener("click",runPivot);
    el("federacionPivotClear")?.addEventListener("click",clearPivot);
    el("federacionPivotExport")?.addEventListener("click",exportResult);
    panel.querySelectorAll("[data-pivot-select]").forEach(button=>button.addEventListener("click",()=>toggleZoneCatalog(button.dataset.pivotSelect)));
    panel.querySelectorAll("[data-pivot-add]").forEach(button=>button.addEventListener("click",()=>{const zone=button.dataset.pivotAdd,key=state.pending[zone];if(!key)return;addField(zone,key);state.pending[zone]="";updateZoneControls(zone);}));
    panel.addEventListener("click",event=>{if(!event.target.closest(".socio-pivot-zone"))["rows","columns","filters"].forEach(closeZoneCatalog);});
    el("federacionPivotInstitutionalPreset")?.addEventListener("change",()=>{if(el("federacionPivotApplyPreset"))el("federacionPivotApplyPreset").disabled=!el("federacionPivotInstitutionalPreset").value;});
    el("federacionPivotApplyPreset")?.addEventListener("click",()=>{const value=el("federacionPivotInstitutionalPreset")?.value;if(value)applyPreset(value);});
    el("federacionPivotOperation")?.addEventListener("change",()=>{renderBuilder();runPivot();});
    el("federacionPivotValueField")?.addEventListener("change",runPivot);
    el("federacionPivotSaveModel")?.addEventListener("click",savePersonalModel);
    el("federacionPivotApplyModel")?.addEventListener("click",applyPersonalModel);
    el("federacionPivotDeleteModel")?.addEventListener("click",deletePersonalModel);
    el("federacionPivotSavedModels")?.addEventListener("change",()=>refreshPersonalModels(el("federacionPivotSavedModels").value));
    el("federacionPivotChartType")?.addEventListener("change",()=>{if(state.result)renderChart(state.result);});
    el("federacionPivotUnionOptions")?.addEventListener("change",()=>{syncUnionAllCheckbox();applyUnionScope();});
    el("federacionPivotAllUnions")?.addEventListener("change",event=>{
      const checked=!!event.target.checked;
      el("federacionPivotUnionOptions")?.querySelectorAll('input[type="checkbox"]').forEach(input=>{input.checked=checked;});
      applyUnionScope();
    });
  }

  // Reutiliza el mismo motor cargado por Gestión de Socios; este módulo solo adapta
  // la consulta federativa, el selector de sindicatos y el almacenamiento de modelos.
  const sharedEngine = window.NEOMEC_PIVOT_ENGINE;
  if (sharedEngine) {
    parseNumber = sharedEngine.parseNumber;
    parseDate = sharedEngine.parseDate;
    inferType = sharedEngine.inferType;
    getRaw = sharedEngine.getRaw;
    buildFieldCatalog = sharedEngine.buildFieldCatalog;
    computePivot = sharedEngine.computePivot;
  }
  window.NEOMEC_FEDERACION_PIVOT = { loadData, applyUnionScope };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
  else bind();
})();
