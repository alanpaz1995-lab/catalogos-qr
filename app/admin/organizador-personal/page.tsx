"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";

type Persona = { id: string; nombre: string; telefono: string | null; whatsapp: string | null; direccion: string | null; notas: string | null };
type Registro = { id: string; tipo: string; titulo: string; descripcion: string | null; categoria: string; fecha: string; hora: string | null; vencimiento: string | null; persona_id: string | null; suscripcion_id: string | null; importe: number | null; moneda: "ARS" | "USD"; completado: boolean; repeticion: string; serie_id: string | null; periodo: string | null; anulado: boolean; fecha_liquidacion: string | null };
type Abono = { id: string; registro_id: string; fecha: string; importe: number; descripcion: string | null };
type Suscripcion = { id: string; nombre: string; importe: number; moneda: "ARS" | "USD"; frecuencia: string; proximo_vencimiento: string; medio_pago: string | null; renovacion_automatica: boolean; activa: boolean };
type Estado = "verificando" | "autorizado" | "denegado";
type CotizacionOficial = { venta: number; fechaActualizacion: string; fuente: string };
const menu = [
  ["Inicio", "🏠"], ["Alertas", "🔔"], ["Tareas", "✅"], ["Eventos", "📅"], ["Notas", "📝"],
  ["Ingresos", "📈"], ["Gastos", "📉"], ["Por cobrar", "🤝"], ["Por pagar", "💳"],
  ["Clientes", "👥"], ["Fechas de pago de suscripciones", "🔁"],
] as const;
const tipos = ["nota", "tarea", "evento", "ingreso", "gasto", "cobrar", "pagar", "compra", "venta"] as const;
type Tipo = typeof tipos[number];
const tipoLabel: Record<Tipo, string> = { nota: "Nota", tarea: "Tarea", evento: "Evento", ingreso: "Ingreso", gasto: "Gasto", cobrar: "Por cobrar", pagar: "Por pagar", compra: "Compra", venta: "Venta" };
type Repeticion = "ninguna" | "diaria" | "semanal" | "mensual" | "anual";
const pesos = (valor: number, moneda: string) => new Intl.NumberFormat("es-AR", { style: "currency", currency: moneda }).format(valor);
const hoy = () => fechaClave(new Date());
function fechaClave(fecha: Date) { return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, "0")}-${String(fecha.getDate()).padStart(2, "0")}`; }
function fechaVisible(fecha: string | null | undefined) {
  // Los inputs type="date" pueden emitir una cadena vacía mientras el usuario escribe.
  // No formatear fechas parciales o inválidas: Intl.DateTimeFormat lanza RangeError.
  if (!fecha || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return "Fecha sin definir";
  const [anio, mes, dia] = fecha.split("-").map(Number);
  const valor = new Date(Date.UTC(anio, mes - 1, dia, 12));
  if (valor.getUTCFullYear() !== anio || valor.getUTCMonth() !== mes - 1 || valor.getUTCDate() !== dia) {
    return "Fecha sin definir";
  }
  return new Intl.DateTimeFormat("es-AR", {
    day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC",
  }).format(valor);
}
function errorTexto(err: unknown) { return err instanceof Error ? err.message : "Ocurrió un error. Volvé a intentar."; }
function numeroSeguro(texto: string) { const n = Number(texto); return Number.isFinite(n) && n >= 0 ? n : NaN; }

export default function OrganizadorPersonalPage() {
  const [estado, setEstado] = useState<Estado>("verificando");
  const [errorAcceso, setErrorAcceso] = useState("");
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [seccion, setSeccion] = useState("Inicio");
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [registros, setRegistros] = useState<Registro[]>([]);
  const [abonos, setAbonos] = useState<Abono[]>([]);
  const [suscripciones, setSuscripciones] = useState<Suscripcion[]>([]);
  const [mes, setMes] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [fecha, setFecha] = useState(hoy);
  const [tipo, setTipo] = useState<Tipo>("tarea");
  const [repeticion, setRepeticion] = useState<Repeticion>("ninguna");
  const [editandoRegistro, setEditandoRegistro] = useState<Registro | null>(null);
  // Cerrada por defecto en todas las secciones; se abre solo por acción del usuario.
  const [cargaRapidaAbierta, setCargaRapidaAbierta] = useState(false);
  const [titulo, setTitulo] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [categoria, setCategoria] = useState("Personal");
  const [importe, setImporte] = useState("");
  const [moneda, setMoneda] = useState<"ARS" | "USD">("ARS");
  const [personaId, setPersonaId] = useState("");
  const [vencimiento, setVencimiento] = useState("");
  const [nombrePersona, setNombrePersona] = useState("");
  const [telefonoPersona, setTelefonoPersona] = useState("");
  const [whatsappPersona, setWhatsappPersona] = useState("");
  const [direccionPersona, setDireccionPersona] = useState("");
  const [notasPersona, setNotasPersona] = useState("");
  const [editandoPersona, setEditandoPersona] = useState<string | null>(null);
  const [volverASeccion, setVolverASeccion] = useState<string | null>(null);
  const [nombreSuscripcion, setNombreSuscripcion] = useState("");
  const [importeSuscripcion, setImporteSuscripcion] = useState("");
  const [monedaSuscripcion, setMonedaSuscripcion] = useState<"ARS" | "USD">("ARS");
  const [fechaSuscripcion, setFechaSuscripcion] = useState(hoy);
  const [frecuenciaSuscripcion, setFrecuenciaSuscripcion] = useState("mensual");
  const [medioPago, setMedioPago] = useState("");
  const [renovacion, setRenovacion] = useState(true);
  const [pagarSuscripcionId, setPagarSuscripcionId] = useState<string | null>(null);
  const [fechaPagoSuscripcion, setFechaPagoSuscripcion] = useState(hoy);
  const [importePagoArs, setImportePagoArs] = useState("");
  const [proximoPersonalizado, setProximoPersonalizado] = useState("");
  const [montoAbono, setMontoAbono] = useState<Record<string, string>>({});
  const [cotizacion, setCotizacion] = useState<CotizacionOficial | null>(null);
  const [consultandoCotizacion, setConsultandoCotizacion] = useState(false);
  const [errorCotizacion, setErrorCotizacion] = useState("");

  const cargarCotizacion = useCallback(async (senal?: AbortSignal) => {
    setConsultandoCotizacion(true);
    setErrorCotizacion("");
    try {
      const respuesta = await fetch("/api/organizador-personal/cotizacion", { signal: senal, cache: "no-store" });
      const datos: { venta?: number; fechaActualizacion?: string; fuente?: string; error?: string } = await respuesta.json();
      if (!respuesta.ok || typeof datos.venta !== "number" || !Number.isFinite(datos.venta) || datos.venta <= 0 ||
          typeof datos.fechaActualizacion !== "string" || typeof datos.fuente !== "string") {
        throw new Error(datos.error || "No se pudo consultar el dólar oficial.");
      }
      if (!senal?.aborted) setCotizacion({ venta: datos.venta, fechaActualizacion: datos.fechaActualizacion, fuente: datos.fuente });
    } catch (err) {
      if (!senal?.aborted) { setCotizacion(null); setErrorCotizacion(errorTexto(err)); }
    } finally {
      if (!senal?.aborted) setConsultandoCotizacion(false);
    }
  }, []);

  useEffect(() => {
    if (estado !== "autorizado" || seccion !== "Fechas de pago de suscripciones") return;
    const controlador = new AbortController();
    void cargarCotizacion(controlador.signal);
    return () => controlador.abort();
  }, [estado, seccion, cargarCotizacion]);


  const cargar = useCallback(async () => {
    // Actualiza los períodos futuros con seguridad ante reaperturas.
    const { error: errorRepeticiones } = await supabase.rpc("op_generar_repeticiones");
    if (errorRepeticiones) throw new Error(`No se pudieron actualizar las repeticiones: ${errorRepeticiones.message}`);
    const [p, r, a, s] = await Promise.all([
      supabase.from("op_personas").select("id,nombre,telefono,whatsapp,direccion,notas").order("nombre"),
      supabase.from("op_registros").select("id,tipo,titulo,descripcion,categoria,fecha,hora,vencimiento,persona_id,suscripcion_id,importe,moneda,completado,repeticion,serie_id,periodo,anulado,fecha_liquidacion").eq("anulado", false).order("fecha", { ascending: false }).limit(5000),
      supabase.from("op_abonos").select("id,registro_id,fecha,importe,descripcion").order("fecha", { ascending: false }).limit(2000),
      supabase.from("op_suscripciones").select("id,nombre,importe,moneda,frecuencia,proximo_vencimiento,medio_pago,renovacion_automatica,activa").order("proximo_vencimiento"),
    ]);
    const fallo = p.error || r.error || a.error || s.error;
    if (fallo) throw new Error(fallo.message);
    setPersonas((p.data || []) as Persona[]);
    setRegistros((r.data || []) as Registro[]);
    setAbonos((a.data || []) as Abono[]);
    setSuscripciones((s.data || []) as Suscripcion[]);
  }, []);

  useEffect(() => {
    let vivo = true;
    async function iniciar() {
      try {
        const { data: { session }, error: errSesion } = await supabase.auth.getSession();
        if (errSesion || !session?.access_token || !session.user) throw new Error("Iniciá sesión para ingresar.");
        const resp = await fetch("/api/empresa/dashboard", { headers: { Authorization: `Bearer ${session.access_token}` }, cache: "no-store" });
        const json: { ok?: boolean; empresa?: { id?: number } } = await resp.json();
        if (!resp.ok || json.ok !== true || json.empresa?.id !== 1) throw new Error("Esta sección está reservada para tu cuenta privada.");
        const acceso = await supabase.from("op_accesos").select("habilitado").eq("usuario_id", session.user.id).maybeSingle();
        if (acceso.error || acceso.data?.habilitado !== true) throw new Error("Tu usuario no está habilitado para el Organizador Personal.");
        await cargar();
        if (vivo) setEstado("autorizado");
      } catch (err) { if (vivo) { setErrorAcceso(errorTexto(err)); setEstado("denegado"); } }
    }
    void iniciar();
    return () => { vivo = false; };
  }, [cargar]);

  async function ejecutar(accion: () => Promise<void>, exito: string) {
    setOcupado(true); setError(""); setAviso("");
    try { await accion(); await cargar(); setAviso(exito); }
    catch (err) { setError(errorTexto(err)); }
    finally { setOcupado(false); }
  }

  async function guardarPersona(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await ejecutar(async () => {
      const datos = { nombre: nombrePersona.trim(), telefono: telefonoPersona.trim() || null, whatsapp: whatsappPersona.trim() || null, direccion: direccionPersona.trim() || null, notas: notasPersona.trim() || null };
      if (!datos.nombre) throw new Error("Ingresá el nombre.");
      if (editandoPersona) {
        const { error: err } = await supabase.from("op_personas").update(datos).eq("id", editandoPersona);
        if (err) throw err;
      } else {
        const { data: nuevoCliente, error: err } = await supabase.from("op_personas").insert(datos).select("id").single();
        if (err) throw err;
        if (volverASeccion) {
          setPersonaId(nuevoCliente.id);
          setSeccion(volverASeccion);
          setVolverASeccion(null);
        }
      }
      setEditandoPersona(null); setNombrePersona(""); setTelefonoPersona(""); setWhatsappPersona(""); setDireccionPersona(""); setNotasPersona("");
    }, editandoPersona ? "Cliente actualizado." : "Cliente guardado.");
  }
  function agregarClienteDesdeRegistro() {
    setVolverASeccion(seccion);
    setEditandoPersona(null);
    setNombrePersona(""); setTelefonoPersona(""); setWhatsappPersona(""); setDireccionPersona(""); setNotasPersona("");
    setSeccion("Clientes");
  }
  function editarPersona(persona: Persona) {
    setVolverASeccion(null);
    setEditandoPersona(persona.id); setNombrePersona(persona.nombre); setTelefonoPersona(persona.telefono || ""); setWhatsappPersona(persona.whatsapp || ""); setDireccionPersona(persona.direccion || ""); setNotasPersona(persona.notas || "");
    setSeccion("Clientes");
    window.requestAnimationFrame(() => document.getElementById("form-cliente")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }
  function cancelarEdicionRegistro() {
    setEditandoRegistro(null);
    setTipo("tarea"); setRepeticion("ninguna"); setTitulo(""); setDescripcion(""); setCategoria("Personal");
    setFecha(hoy()); setVencimiento(""); setPersonaId(""); setImporte(""); setMoneda("ARS");
  }
  function editarRegistro(r: Registro) {
    setCargaRapidaAbierta(true);
    setEditandoRegistro(r);
    setTipo(r.tipo as Tipo);
    setRepeticion(r.repeticion as Repeticion || "ninguna");
    setTitulo(r.titulo);
    setDescripcion(r.descripcion || "");
    setCategoria(r.categoria);
    setFecha(r.fecha);
    setVencimiento(r.vencimiento || "");
    setPersonaId(r.persona_id || "");
    setImporte(r.importe == null ? "" : String(r.importe));
    setMoneda(r.moneda);
    setSeccion("Inicio");
    setError(""); setAviso("");
    // El formulario existente es el destino de edición.
    window.requestAnimationFrame(() => document.getElementById("form-registro")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }
  async function guardarRegistro(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const eraEdicion = Boolean(editandoRegistro);
    await ejecutar(async () => {
      const requiereImporte = ["ingreso", "gasto", "cobrar", "pagar", "compra", "venta"].includes(tipo);
      const monto = numeroSeguro(importe);
      if (!titulo.trim()) throw new Error("Ingresá un título.");
      if (requiereImporte && (!importe.trim() || !Number.isFinite(monto))) throw new Error("Ingresá un importe válido.");
      if (editandoRegistro && editandoRegistro.serie_id === editandoRegistro.id && (fecha !== editandoRegistro.fecha || vencimiento !== (editandoRegistro.vencimiento || ""))) {
        throw new Error("Para evitar cuotas duplicadas, la fecha original de una serie recurrente no se cambia desde aquí. Podés editar las cuotas por separado o crear una serie nueva.");
      }
      if (editandoRegistro) {
        // Las deudas con abonos no pueden cambiar de naturaleza ni bajar por debajo de lo cobrado/pagado.
        const abonado = abonos.filter(a => a.registro_id === editandoRegistro.id).reduce((n, a) => n + Number(a.importe), 0);
        if (abonado > 0 && (tipo !== editandoRegistro.tipo || moneda !== editandoRegistro.moneda || !requiereImporte || monto < abonado)) {
          throw new Error(`Este registro tiene abonos por ${pesos(abonado, editandoRegistro.moneda)}. Conservá su tipo y moneda, y un importe no menor a lo abonado.`);
        }
      }
      const datos = { tipo, titulo: titulo.trim(), descripcion: descripcion.trim() || null, categoria, fecha, vencimiento: vencimiento || null, persona_id: personaId || null, importe: requiereImporte ? monto : null, moneda };
      if (editandoRegistro) {
        const { data, error: err } = await supabase.from("op_registros").update(datos).eq("id", editandoRegistro.id).select("id").single();
        if (err) throw err;
        if (!data) throw new Error("No se pudo confirmar la actualización del registro.");
      } else {
        const { error: err } = await supabase.from("op_registros").insert({ ...datos, repeticion });
        if (err) throw err;
      }
      cancelarEdicionRegistro();
      setCargaRapidaAbierta(false);
    }, eraEdicion ? "Registro actualizado correctamente." : "Registro guardado correctamente.");
  }
  async function guardarSuscripcion(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await ejecutar(async () => {
      const monto = numeroSeguro(importeSuscripcion);
      if (!nombreSuscripcion.trim() || !importeSuscripcion.trim() || !Number.isFinite(monto)) throw new Error("Completá nombre e importe válido.");
      const { error: err } = await supabase.from("op_suscripciones").insert({ nombre: nombreSuscripcion.trim(), importe: monto, moneda: monedaSuscripcion, frecuencia: frecuenciaSuscripcion, proximo_vencimiento: fechaSuscripcion, medio_pago: medioPago.trim() || null, renovacion_automatica: renovacion });
      if (err) throw err;
      setNombreSuscripcion(""); setImporteSuscripcion(""); setMedioPago("");
    }, "Suscripción guardada. Este registro no realiza pagos automáticos.");
  }
  async function registrarPagoSuscripcion(s: Suscripcion) {
    await ejecutar(async () => {
      const montoArs = numeroSeguro(importePagoArs);
      if (!importePagoArs.trim() || !Number.isFinite(montoArs) || montoArs <= 0 || montoArs > 999999999999.99) {
        throw new Error("Ingresá el importe que realmente pagaste en pesos argentinos.");
      }
      if (s.frecuencia === "personalizada" && (!proximoPersonalizado || proximoPersonalizado <= s.proximo_vencimiento)) {
        throw new Error("Indicá una próxima fecha posterior al vencimiento actual.");
      }
      const { error: err } = await supabase.rpc("op_registrar_pago_suscripcion", {
        p_suscripcion_id: s.id,
        p_fecha_pago: fechaPagoSuscripcion,
        p_importe_ars: montoArs,
        p_proximo_vencimiento: s.frecuencia === "personalizada" ? proximoPersonalizado : null,
      });
      if (err) throw err;
      setPagarSuscripcionId(null);
      setImportePagoArs("");
      setProximoPersonalizado("");
      setFechaPagoSuscripcion(hoy());
    }, "Pago registrado en egresos ARS y próximo vencimiento actualizado.");
  }
  // Las eliminaciones se confirman antes de enviar cualquier cambio a Supabase.
  // Nunca se borran en cascada los movimientos de un cliente ni los pagos de una suscripción.
  async function eliminarCliente(p: Persona) {
    if (ocupado) return;
    const vinculados = registros.filter(r => r.persona_id === p.id);
    if (vinculados.length) {
      window.alert(`No se puede eliminar a ${p.nombre}: tiene ${vinculados.length} registro(s) vinculado(s). Para conservar el historial de deudas y cobros, primero revisá esos movimientos y desvinculalos o eliminá los que correspondan.`);
      return;
    }
    if (!window.confirm(`¿Eliminar definitivamente al cliente «${p.nombre}»?\nEsta acción no se puede deshacer.`)) return;
    await ejecutar(async () => {
      const { data, error: err } = await supabase.from("op_personas").delete().eq("id", p.id).select("id").maybeSingle();
      if (err) throw err;
      if (!data) throw new Error("No se pudo confirmar la eliminación del cliente. Verificá que no tenga movimientos asociados.");
      if (editandoPersona === p.id) {
        setEditandoPersona(null); setNombrePersona(""); setTelefonoPersona(""); setWhatsappPersona(""); setDireccionPersona(""); setNotasPersona("");
      }
      if (personaId === p.id) setPersonaId("");
    }, "Cliente eliminado correctamente.");
  }
  async function eliminarRegistro(r: Registro) {
    if (ocupado) return;
    if (r.suscripcion_id) {
      window.alert("Este gasto proviene del pago de una suscripción. No se puede borrar por separado porque dejaría el vencimiento y el historial inconsistentes. Por ahora conservá el pago; la anulación controlada de pagos se incorporará por separado.");
      return;
    }
    const cantidadAbonos = abonos.filter(a => a.registro_id === r.id).length;
    if (cantidadAbonos > 0) {
      window.alert("Este registro ya tiene pagos o cobros parciales. No se puede eliminar mientras tenga abonos: así protegemos el historial de la caja. Primero necesitamos una función de anulación controlada.");
      return;
    }
    const advertencia = r.serie_id === r.id ? "\nEsto detiene la generación de nuevas repeticiones. Las cuotas futuras ya creadas se conservan para no perder compromisos." : "";
    if (!window.confirm(`¿Eliminar definitivamente ${tipoLabel[r.tipo as Tipo] || "registro"} «${r.titulo}»?${advertencia}\nEsta acción no se puede deshacer.`)) return;
    await ejecutar(async () => {
      const { data, error: err } = r.serie_id
        ? await supabase.from("op_registros").update({ anulado: true, ...(r.serie_id === r.id ? { repeticion: "ninguna" } : {}) }).eq("id", r.id).select("id").maybeSingle()
        : await supabase.from("op_registros").delete().eq("id", r.id).select("id").maybeSingle();
      if (err) throw err;
      if (!data) throw new Error("No se pudo confirmar la eliminación del registro.");
      if (editandoRegistro?.id === r.id) { cancelarEdicionRegistro(); setCargaRapidaAbierta(false); }
      setMontoAbono(actual => { const copia = { ...actual }; delete copia[r.id]; return copia; });
    }, "Registro eliminado correctamente.");
  }
  async function eliminarSuscripcion(s: Suscripcion) {
    if (ocupado) return;
    const pagos = registros.filter(r => r.suscripcion_id === s.id);
    if (pagos.length) {
      window.alert(`La suscripción «${s.nombre}» tiene ${pagos.length} movimiento(s) de pago registrado(s). Para no perder tu historial de egresos, no se puede eliminar todavía. Podés usar «Desactivar» para que deje de generar recordatorios.`);
      return;
    }
    if (!window.confirm(`¿Eliminar definitivamente la suscripción «${s.nombre}»?\nSe quitará del calendario y de las alertas. Esta acción no se puede deshacer.`)) return;
    await ejecutar(async () => {
      const { data, error: err } = await supabase.from("op_suscripciones").delete().eq("id", s.id).select("id").maybeSingle();
      if (err) throw err;
      if (!data) throw new Error("No se pudo confirmar la eliminación de la suscripción.");
      if (pagarSuscripcionId === s.id) setPagarSuscripcionId(null);
    }, "Suscripción eliminada correctamente.");
  }

  const totalAbonado = useCallback((id: string) => abonos.filter(a => a.registro_id === id).reduce((sum, a) => sum + Number(a.importe), 0), [abonos]);
  const pendiente = useCallback((r: Registro) => Math.max(0, Number(r.importe || 0) - totalAbonado(r.id)), [totalAbonado]);
  async function registrarAbono(r: Registro) {
    await ejecutar(async () => {
      const valor = numeroSeguro(montoAbono[r.id] || "");
      if (!Number.isFinite(valor) || valor <= 0 || valor > pendiente(r)) throw new Error("El abono debe ser mayor que cero y no superar el saldo pendiente.");
      const { error: err } = await supabase.from("op_abonos").insert({ registro_id: r.id, importe: valor, fecha: hoy() });
      if (err) throw err;
      setMontoAbono(actual => ({ ...actual, [r.id]: "" }));
    }, r.tipo === "cobrar" ? "Cobro guardado: se sumó a los ingresos del mes correspondiente y bajó la deuda." : "Pago guardado: se sumó a los egresos del mes correspondiente y bajó la deuda.");
  }
  async function detenerRepeticion(r: Registro) {
    if (ocupado || r.serie_id !== r.id || r.repeticion === "ninguna") return;
    if (!window.confirm(`¿Detener las próximas repeticiones de «${r.titulo}»?\nLas cuotas futuras sin pagos se cancelarán. Los abonos, períodos anteriores y movimientos de caja se conservan.`)) return;
    await ejecutar(async () => {
      const { error: err } = await supabase.rpc("op_detener_repeticion", { p_serie_id: r.id });
      if (err) throw err;
    }, "Repetición detenida. Se conservó el historial y se cancelaron las cuotas futuras sin movimientos.");
  }
  async function alternarCompletado(r: Registro) {
    await ejecutar(async () => {
      const { error: err } = await supabase.from("op_registros").update({ completado: !r.completado, fecha_liquidacion: !r.completado && r.serie_id && ["ingreso", "gasto", "venta", "compra"].includes(r.tipo) ? hoy() : null }).eq("id", r.id);
      if (err) throw err;
    }, "Estado actualizado.");
  }
  async function alternarSuscripcion(s: Suscripcion) {
    await ejecutar(async () => {
      const { error: err } = await supabase.from("op_suscripciones").update({ activa: !s.activa }).eq("id", s.id);
      if (err) throw err;
    }, "Suscripción actualizada.");
  }

  const deudas = useMemo(() => registros.filter(r => (r.tipo === "cobrar" || r.tipo === "pagar") && pendiente(r) > 0).sort((a, b) => (a.vencimiento || a.fecha).localeCompare(b.vencimiento || b.fecha)), [registros, pendiente]);
  const proximas = useMemo(() => [
    ...registros.filter(r => !r.completado && !["ingreso", "gasto", "compra", "venta"].includes(r.tipo) && (r.tipo !== "cobrar" && r.tipo !== "pagar" || pendiente(r) > 0)).map(r => ({ id: r.id, fecha: r.vencimiento || r.fecha, texto: r.titulo, tipo: tipoLabel[r.tipo as Tipo] || r.tipo })),
    ...suscripciones.filter(s => s.activa).map(s => ({ id: s.id, fecha: s.proximo_vencimiento, texto: s.nombre, tipo: "Suscripción" })),
  ].filter(item => item.fecha).sort((a, b) => a.fecha.localeCompare(b.fecha)).slice(0, 30), [registros, suscripciones, pendiente]);
  const porFecha = useMemo(() => {
    const mapa = new Map<string, string[]>();
    for (const r of registros) { const key = r.vencimiento || r.fecha; mapa.set(key, [...(mapa.get(key) || []), `${tipoLabel[r.tipo as Tipo] || r.tipo}: ${r.titulo}`]); }
    for (const s of suscripciones.filter(x => x.activa)) mapa.set(s.proximo_vencimiento, [...(mapa.get(s.proximo_vencimiento) || []), `Suscripción: ${s.nombre}`]);
    return mapa;
  }, [registros, suscripciones]);
  const dias = useMemo(() => { const primero = (new Date(mes.getFullYear(), mes.getMonth(), 1).getDay() + 6) % 7; const cantidad = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate(); return [...Array.from({ length: primero }, () => null as string | null), ...Array.from({ length: cantidad }, (_, i) => fechaClave(new Date(mes.getFullYear(), mes.getMonth(), i + 1)))]; }, [mes]);
  const inicioMesActual = hoy().slice(0, 7);
  // Caja personal por movimientos efectivamente registrados. Una deuda no suma al
  // saldo al crearla: sus abonos sí cuentan, en la fecha en que se recibieron/pagaron.
  // Se lee op_abonos directamente para incluir también los abonos ya existentes
  // sin crear un segundo registro que duplicaría el ingreso o egreso.
  const movimientosCaja = useMemo(() => {
    const directos = registros
      .filter(r => r.moneda === "ARS" && ["ingreso", "venta", "gasto", "compra"].includes(r.tipo) && (!r.serie_id || r.completado))
      .map(r => ({
        id: `registro-${r.id}`,
        fecha: r.fecha_liquidacion || r.fecha,
        titulo: r.titulo,
        importe: Number(r.importe || 0),
        clase: ["ingreso", "venta"].includes(r.tipo) ? "ingreso" : "egreso",
        origen: "Registro directo",
      }));
    const porId = new Map(registros.map(r => [r.id, r]));
    const parciales = abonos.flatMap(a => {
      const deuda = porId.get(a.registro_id);
      if (!deuda || deuda.moneda !== "ARS" || !["cobrar", "pagar"].includes(deuda.tipo)) return [];
      return [{
        id: `abono-${a.id}`,
        fecha: a.fecha,
        titulo: deuda.titulo,
        importe: Number(a.importe),
        clase: deuda.tipo === "cobrar" ? "ingreso" : "egreso",
        origen: deuda.tipo === "cobrar" ? "Cobro parcial" : "Pago parcial",
      }];
    });
    return [...directos, ...parciales].sort((a, b) => b.fecha.localeCompare(a.fecha));
  }, [registros, abonos]);
  const movimientosMes = movimientosCaja.filter(m => m.fecha.startsWith(inicioMesActual));
  const ingresos = movimientosMes.filter(m => m.clase === "ingreso").reduce((total, m) => total + m.importe, 0);
  const gastos = movimientosMes.filter(m => m.clase === "egreso").reduce((total, m) => total + m.importe, 0);
  const cobrar = deudas.filter(r => r.tipo === "cobrar");
  const pagar = deudas.filter(r => r.tipo === "pagar");
  const acumuladoVencido = (clase: "cobrar" | "pagar") =>
    deudas.filter(r => r.tipo === clase && r.moneda === "ARS" && (r.vencimiento || r.fecha) <= hoy())
      .reduce((sum, r) => sum + pendiente(r), 0);
  function listadoDeudas(items: Registro[]) {
    return items.length ? items.map(r => <article key={r.id} onDoubleClick={e => { if (!ocupado && !(e.target as HTMLElement).closest("button, input")) editarRegistro(r); }} title="Doble clic sobre la deuda para editarla" className="cursor-pointer rounded-xl border border-slate-200 bg-slate-50 p-3 hover:bg-indigo-50">
      <div className="flex items-start justify-between gap-2"><div><p className="text-sm font-bold">{r.titulo}</p><p className="text-xs text-slate-500">{personas.find(p => p.id === r.persona_id)?.nombre || "Sin persona asignada"} · {fechaVisible(r.vencimiento || r.fecha)}</p></div><div className="text-right"><span className="text-sm font-black">{pesos(pendiente(r), r.moneda)}</span>{(r.vencimiento || r.fecha) > hoy() && <p className="text-xs font-semibold text-indigo-700">Próximo vencimiento</p>}</div></div>
      <p className="mt-1 text-xs text-slate-500">Original: {pesos(Number(r.importe), r.moneda)} · Abonado: {pesos(totalAbonado(r.id), r.moneda)}</p>
      <div className="mt-2 flex gap-2"><input aria-label={`Importe a abonar en ${r.titulo}`} type="number" min="0.01" step="0.01" placeholder="Abono" value={montoAbono[r.id] || ""} onChange={e => setMontoAbono(v => ({ ...v, [r.id]: e.target.value }))} className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2 py-1.5 text-sm"/><button type="button" disabled={ocupado} onClick={() => void registrarAbono(r)} className="rounded-lg bg-indigo-700 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50">Registrar</button><button type="button" disabled={ocupado} onClick={() => void eliminarRegistro(r)} className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-bold text-red-700 disabled:opacity-50">🗑️ Eliminar</button></div>
    </article>) : <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">No hay pendientes registrados.</p>;
  }

  if (estado !== "autorizado") return <main className="min-h-screen bg-slate-100 p-10 text-center text-slate-800"><h1 className="text-xl font-bold">{estado === "verificando" ? "Verificando acceso al Organizador Personal..." : "Acceso restringido"}</h1><p className="mt-3">{errorAcceso}</p><Link className="mt-5 inline-block underline" href="/admin">Volver a ComerSyS</Link></main>;
  return <main className="min-h-screen bg-slate-100 p-3 text-slate-900 sm:p-5 2xl:p-7">
    <div className="mx-auto max-w-[2200px]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-widest text-indigo-700">ComerSyS · Módulo privado</p><h1 className="text-2xl font-black sm:text-3xl">Organizador Personal</h1></div><Link href="/admin" className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold">← Volver a ComerSyS</Link></div>
      {error && <div role="alert" className="mb-3 rounded-xl border border-red-300 bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</div>}
      {aviso && <div role="status" className="mb-3 rounded-xl border border-green-300 bg-green-50 p-3 text-sm font-semibold text-green-800">{aviso}</div>}
      <div className="grid gap-4 xl:grid-cols-[175px_240px_minmax(0,1fr)_340px] 2xl:grid-cols-[200px_280px_minmax(0,1fr)_390px]">
        <aside className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><h2 className="mb-3 text-sm font-black uppercase text-slate-500">Panel principal</h2><nav className="space-y-1">{menu.map(([etiqueta, icono]) => <button key={etiqueta} type="button" onClick={() => { setVolverASeccion(null); setSeccion(etiqueta); }} className={`flex w-full items-center gap-2 rounded-xl px-3 py-3 text-left text-sm font-semibold ${seccion === etiqueta ? "bg-indigo-100 text-indigo-900" : "text-slate-600 hover:bg-slate-100"}`}><span>{icono}</span><span>{etiqueta}</span></button>)}</nav></aside>
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><h2 className="text-lg font-black">🔔 Próximas alertas</h2><p className="mt-1 text-xs text-slate-500">Vencimientos y tareas por fecha, con vencidos primero.</p><div className="mt-4 space-y-2">{proximas.length ? proximas.slice(0, 15).map(a => <div key={`${a.tipo}-${a.id}`} className={`rounded-xl border p-3 text-sm ${a.fecha < hoy() ? "border-red-200 bg-red-50" : "border-slate-200 bg-slate-50"}`}><p className="font-bold">{a.texto}</p><p className="text-xs text-slate-500">{a.tipo} · {fechaVisible(a.fecha)}{a.fecha < hoy() ? " · Vencido" : ""}</p></div>) : <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500">No hay alertas cargadas.</p>}</div></section>
        <section className="min-w-0 space-y-4">
          {seccion === "Clientes" && <section className="rounded-2xl bg-white p-5 shadow-sm"><h2 className="text-xl font-black">👥 Clientes</h2><form id="form-cliente" onSubmit={guardarPersona} className="mt-4 scroll-mt-4 grid gap-2 sm:grid-cols-2"><input required maxLength={160} placeholder="Nombre y apellido *" value={nombrePersona} onChange={e => setNombrePersona(e.target.value)} className="rounded-xl border p-3"/><input placeholder="Teléfono" value={telefonoPersona} onChange={e => setTelefonoPersona(e.target.value)} className="rounded-xl border p-3"/><input placeholder="WhatsApp" value={whatsappPersona} onChange={e => setWhatsappPersona(e.target.value)} className="rounded-xl border p-3"/><input placeholder="Dirección" value={direccionPersona} onChange={e => setDireccionPersona(e.target.value)} className="rounded-xl border p-3"/><textarea placeholder="Observaciones" value={notasPersona} onChange={e => setNotasPersona(e.target.value)} className="rounded-xl border p-3 sm:col-span-2"/><button disabled={ocupado} className="rounded-xl bg-indigo-700 px-4 py-3 font-bold text-white disabled:opacity-50">{editandoPersona ? "Guardar cambios" : "Agregar cliente"}</button>{editandoPersona && <button type="button" onClick={() => { setEditandoPersona(null); setNombrePersona(""); setTelefonoPersona(""); setWhatsappPersona(""); setDireccionPersona(""); setNotasPersona(""); }} className="rounded-xl border px-4 py-3">Cancelar edición</button>}</form><div className="mt-4 space-y-2">{personas.map(p => <div key={p.id} onDoubleClick={e => { if (!ocupado && !(e.target as HTMLElement).closest("button")) editarPersona(p); }} title="Doble clic para editar cliente" className="flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-slate-50 p-3 hover:bg-indigo-50"><div><p className="font-bold">{p.nombre}</p><p className="text-xs text-slate-500">{p.telefono || p.whatsapp || "Sin teléfono"}</p></div><div className="flex items-center gap-2"><button type="button" disabled={ocupado} onClick={() => editarPersona(p)} className="rounded-lg border px-3 py-2 text-sm">Editar</button><button type="button" disabled={ocupado} onClick={() => void eliminarCliente(p)} className="rounded-lg border border-red-300 bg-white px-3 py-2 text-sm font-semibold text-red-700 disabled:opacity-50">🗑️ Eliminar</button></div></div>)}{!personas.length && <p className="text-sm text-slate-500">Todavía no hay clientes cargados.</p>}</div></section>}
          {seccion === "Fechas de pago de suscripciones" && <section className="rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="text-xl font-black">💳 Fechas de pago de suscripciones</h2>
            <p className="mt-1 text-sm text-slate-500">Solo vencimientos y pagos de tus servicios. No realiza cobros automáticos.</p>
            <form onSubmit={guardarSuscripcion} className="mt-4 grid gap-2 sm:grid-cols-2">
              <input required placeholder="Servicio *" value={nombreSuscripcion} onChange={e => setNombreSuscripcion(e.target.value)} className="rounded-xl border p-3" />
              <input required type="number" min="0.01" step="0.01" placeholder="Precio *" value={importeSuscripcion} onChange={e => setImporteSuscripcion(e.target.value)} className="rounded-xl border p-3" />
              <select aria-label="Moneda" value={monedaSuscripcion} onChange={e => setMonedaSuscripcion(e.target.value as "ARS" | "USD")} className="rounded-xl border p-3"><option>ARS</option><option>USD</option></select>
              <label className="text-xs text-slate-500">Próximo vencimiento<input type="date" required value={fechaSuscripcion} onChange={e => setFechaSuscripcion(e.target.value)} className="mt-1 w-full rounded-xl border p-3" /></label>
              <select aria-label="Frecuencia" value={frecuenciaSuscripcion} onChange={e => setFrecuenciaSuscripcion(e.target.value)} className="rounded-xl border p-3"><option value="mensual">Mensual</option><option value="anual">Anual</option><option value="semanal">Semanal</option><option value="personalizada">Personalizada</option></select>
              <input placeholder="Medio de pago" value={medioPago} onChange={e => setMedioPago(e.target.value)} className="rounded-xl border p-3" />
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={renovacion} onChange={e => setRenovacion(e.target.checked)} />Renovación automática del servicio</label>
              <button disabled={ocupado} className="rounded-xl bg-indigo-700 p-3 font-bold text-white disabled:opacity-50">Agregar suscripción</button>
            </form>
             <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50 p-3 !text-slate-900">
               <div>
                 <p className="text-sm font-bold !text-slate-900">Dólar oficial · cotización vendedora</p>
                 {cotizacion ? <>
                   <p className="mt-1 text-lg font-black !text-slate-900">US$ 1 = {pesos(cotizacion.venta, "ARS")}</p>
                   <p className="text-xs !text-slate-700">Fuente: {cotizacion.fuente} · Actualizado: {Number.isFinite(new Date(cotizacion.fechaActualizacion).getTime()) ? new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Argentina/Buenos_Aires" }).format(new Date(cotizacion.fechaActualizacion)) : "Fecha no disponible"}</p>
                 </> : <p className="mt-1 text-xs !text-slate-700">{consultandoCotizacion ? "Consultando cotización..." : errorCotizacion || "Cotización no disponible"}</p>}
                 <p className="mt-1 text-xs !text-slate-700">Estimación informativa: puede diferir del importe final de tu tarjeta.</p>
               </div>
               <button type="button" disabled={consultandoCotizacion} onClick={() => void cargarCotizacion()} className="rounded-lg border border-indigo-300 bg-white px-3 py-2 text-xs font-bold text-indigo-800 disabled:opacity-50">↻ Actualizar cotización</button>
             </div>
             <h3 className="mt-6 text-lg font-bold">Tus suscripciones y próximos pagos</h3>
            <div className="mt-3 space-y-3">
              {suscripciones.length === 0 && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Todavía no cargaste suscripciones.</p>}
              {suscripciones.map(s => {
                const historial = registros.filter(r => r.suscripcion_id === s.id && r.tipo === "gasto").sort((a,b) => b.fecha.localeCompare(a.fecha));
                const abierta = pagarSuscripcionId === s.id;
                const equivalente = numeroSeguro(importePagoArs);
                return <article key={s.id} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div><p className="font-black">{s.nombre} · {pesos(Number(s.importe), s.moneda)}</p>
                       {s.moneda === "USD" && <p className="mt-1 text-sm font-semibold text-emerald-700">{cotizacion ? `≈ ${pesos(Number(s.importe) * cotizacion.venta, "ARS")} (oficial vendedor)` : "Equivalente ARS: cotización no disponible"}</p>}
                      <p className="mt-1 text-sm text-slate-600">{s.frecuencia} · Próximo vencimiento: <strong>{fechaVisible(s.proximo_vencimiento)}</strong>{s.proximo_vencimiento < hoy() && s.activa ? " · Vencida" : ""}</p>
                      <p className="text-xs text-slate-500">{s.medio_pago || "Medio de pago no indicado"} · {s.activa ? "Activa" : "Inactiva"}</p>
                      {historial.length > 0 && <p className="mt-1 text-xs text-emerald-700">Último pago: {fechaVisible(historial[0].fecha)} · {pesos(Number(historial[0].importe || 0), "ARS")}</p>}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {s.activa && <button type="button" disabled={ocupado} onClick={() => { setPagarSuscripcionId(abierta ? null : s.id); setImportePagoArs(s.moneda === "ARS" ? String(s.importe) : ""); setProximoPersonalizado(""); setFechaPagoSuscripcion(hoy()); }} className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">{abierta ? "Cancelar" : "Registrar pago"}</button>}
                      <button type="button" disabled={ocupado} onClick={() => void alternarSuscripcion(s)} className="rounded-lg border px-3 py-2 text-xs">{s.activa ? "Desactivar" : "Activar"}</button>
                      <button type="button" disabled={ocupado} onClick={() => void eliminarSuscripcion(s)} className="rounded-lg border border-red-300 bg-white px-3 py-2 text-xs font-bold text-red-700 disabled:opacity-50">🗑️ Eliminar</button>
                    </div>
                  </div>
                  {abierta && <div className="mt-4 grid gap-3 rounded-xl border border-slate-300 bg-white p-4 sm:grid-cols-2">
                    <label className="text-sm font-semibold">Fecha efectiva del pago<input type="date" value={fechaPagoSuscripcion} onChange={e => setFechaPagoSuscripcion(e.target.value)} className="mt-1 w-full rounded-xl border p-2" /></label>
                    <label className="text-sm font-semibold">Importe realmente pagado (ARS)<input type="number" min="0.01" step="0.01" placeholder="Total debitado en pesos" value={importePagoArs} onChange={e => setImportePagoArs(e.target.value)} className="mt-1 w-full rounded-xl border p-2" /></label>
                    {s.frecuencia === "personalizada" && <label className="text-sm font-semibold">Próxima fecha de vencimiento<input type="date" value={proximoPersonalizado} onChange={e => setProximoPersonalizado(e.target.value)} className="mt-1 w-full rounded-xl border p-2" /></label>}
                    <div className="sm:col-span-2"><p className="text-sm text-slate-700">Egreso que se registrará: <strong>{Number.isFinite(equivalente) && equivalente > 0 ? pesos(equivalente, "ARS") : "Ingresá el pago en pesos"}</strong></p><p className="mt-1 text-xs text-slate-500">{s.moneda === "USD" ? "Cargá el total que te debitó la tarjeta, incluyendo impuestos o recargos. " : ""}Solo al confirmar se agrega al egreso del mes de la fecha de pago y se avanza el próximo vencimiento.</p></div>
                    <button type="button" disabled={ocupado || !Number.isFinite(equivalente) || equivalente <= 0} onClick={() => void registrarPagoSuscripcion(s)} className="rounded-lg bg-indigo-700 p-3 font-bold text-white disabled:opacity-50 sm:col-span-2">Confirmar pago realizado</button>
                  </div>}
                </article>;
              })}
            </div>
          </section>}
          {seccion !== "Fechas de pago de suscripciones" && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="text-xl font-black">Control general</h2><p className="text-xs text-slate-500">Movimientos de {new Intl.DateTimeFormat("es-AR", { month: "long", year: "numeric" }).format(new Date())} en ARS. Incluye cobros y pagos parciales de deudas según su fecha real; crear una deuda no mueve la caja. No equivale a saldo bancario.</p><div className="mt-4 grid gap-3 sm:grid-cols-3">{[{ t: "Ingresos ARS", v: ingresos, c: "text-green-700" }, { t: "Egresos ARS", v: gastos, c: "text-red-700" }, { t: "Diferencia ARS", v: ingresos-gastos, c: "text-indigo-700" }].map(x => <div key={x.t} className="rounded-xl bg-slate-50 p-3"><p className="text-xs font-bold text-slate-500">{x.t}</p><p className={`mt-2 text-xl font-black ${x.c}`}>{pesos(x.v, "ARS")}</p></div>)}</div><div className="mt-3 grid gap-3 sm:grid-cols-2"><div className="rounded-xl border p-3"><h3 className="mb-1 font-bold">🤝 Por cobrar</h3><p className="mb-3 text-xs text-slate-500">Acumulado pendiente hasta hoy (ARS): {pesos(acumuladoVencido("cobrar"), "ARS")}</p><div className="space-y-2">{listadoDeudas(cobrar)}</div></div><div className="rounded-xl border p-3"><h3 className="mb-1 font-bold">💳 Por pagar</h3><p className="mb-3 text-xs text-slate-500">Acumulado pendiente hasta hoy (ARS): {pesos(acumuladoVencido("pagar"), "ARS")}</p><div className="space-y-2">{listadoDeudas(pagar)}</div></div></div><div className="mt-4 rounded-xl border border-slate-200 p-3"><h3 className="text-sm font-black">Movimientos de caja del mes</h3><div className="mt-2 max-h-64 space-y-2 overflow-y-auto">{movimientosMes.length ? movimientosMes.map(m => <div key={m.id} className="flex items-start justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-sm"><div><p className="font-semibold">{m.titulo}</p><p className="text-xs text-slate-500">{m.origen} · {fechaVisible(m.fecha)}</p></div><span className={`shrink-0 font-black ${m.clase === "ingreso" ? "text-green-700" : "text-red-700"}`}>{m.clase === "ingreso" ? "+" : "−"}{pesos(m.importe, "ARS")}</span></div>) : <p className="text-sm text-slate-500">Todavía no hay movimientos de caja registrados este mes.</p>}</div></div></section>}
          {seccion !== "Fechas de pago de suscripciones" && <section id="form-registro" className="scroll-mt-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><button type="button" aria-expanded={cargaRapidaAbierta} aria-controls="contenido-carga-rapida" onClick={() => setCargaRapidaAbierta(abierta => !abierta)} className="flex w-full items-center justify-between gap-3 text-left" ><span className="flex items-center gap-2 text-lg font-black"><span aria-hidden="true">➕</span>{editandoRegistro ? "Editar registro" : "Carga rápida"}</span><span className="rounded-lg bg-indigo-50 px-3 py-1.5 text-sm font-bold text-indigo-700">{cargaRapidaAbierta ? "▲ Cerrar" : "▼ Abrir"}</span></button>{cargaRapidaAbierta && <div id="contenido-carga-rapida"><p className="mt-3 text-sm text-slate-500">{editandoRegistro ? "Modificá los datos y guardá para actualizar el registro existente." : "Guardá actividades, notas, gastos o deudas en Supabase."}</p><form onSubmit={guardarRegistro} className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-sm font-semibold">Tipo<select value={tipo} onChange={e => setTipo(e.target.value as Tipo)} className="mt-1 w-full rounded-xl border p-3">{tipos.map(t => <option key={t} value={t}>{tipoLabel[t]}</option>)}</select></label><label className="text-sm font-semibold">Fecha<input required type="date" value={fecha} onChange={e => setFecha(e.target.value)} className="mt-1 w-full rounded-xl border p-3"/></label><label className="text-sm font-semibold sm:col-span-2">Título<input maxLength={220} required value={titulo} onChange={e => setTitulo(e.target.value)} placeholder="Ej.: Pago de reparación" className="mt-1 w-full rounded-xl border p-3"/></label><label className="text-sm font-semibold sm:col-span-2">Detalle<textarea value={descripcion} onChange={e => setDescripcion(e.target.value)} className="mt-1 w-full rounded-xl border p-3"/></label><label className="text-sm font-semibold">Categoría<select value={categoria} onChange={e => setCategoria(e.target.value)} className="mt-1 w-full rounded-xl border p-3"><option>Personal</option><option>El Remanso</option><option>ComerSyS</option><option>Otros</option></select></label><label className="text-sm font-semibold">Cliente
                <select value={personaId} onChange={e => { if (e.target.value === "__agregar_cliente__") agregarClienteDesdeRegistro(); else setPersonaId(e.target.value); }} className="mt-1 w-full rounded-xl border p-3">
                  <option value="">Sin cliente</option>
                  {personas.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                  <option value="__agregar_cliente__">➕ Agregar cliente</option>
                </select>
              </label>{["ingreso", "gasto", "cobrar", "pagar", "compra", "venta"].includes(tipo) && <><label className="text-sm font-semibold">Importe<input required type="number" min="0" step="0.01" value={importe} onChange={e => setImporte(e.target.value)} className="mt-1 w-full rounded-xl border p-3"/></label><label className="text-sm font-semibold">Moneda<select value={moneda} onChange={e => setMoneda(e.target.value as "ARS" | "USD")} className="mt-1 w-full rounded-xl border p-3"><option>ARS</option><option>USD</option></select></label></>}<label className="text-sm font-semibold">Vencimiento (opcional)<input type="date" value={vencimiento} onChange={e => setVencimiento(e.target.value)} className="mt-1 w-full rounded-xl border p-3"/></label><label className="text-sm font-semibold">Repetir
                <select value={repeticion} disabled={Boolean(editandoRegistro)} onChange={e => setRepeticion(e.target.value as Repeticion)} className="mt-1 w-full rounded-xl border p-3">
                  <option value="ninguna">No repetir</option><option value="diaria">Diariamente</option><option value="semanal">Semanalmente</option><option value="mensual">Mensualmente</option><option value="anual">Anualmente</option>
                </select>
                {editandoRegistro && <span className="mt-1 block text-xs text-slate-500">La frecuencia se define al crear; esta edición modifica solo este registro.</span>}
                {!editandoRegistro && repeticion !== "ninguna" && <span className="mt-1 block text-xs text-slate-500">Cada período genera un pendiente independiente. Las cuotas impagas se acumulan; los movimientos de caja solo cuentan al cobrar o pagar.</span>}
              </label><button disabled={ocupado} className="self-end rounded-xl bg-indigo-700 px-4 py-3 font-bold text-white disabled:opacity-50">{editandoRegistro ? "Guardar cambios" : "Guardar registro"}</button>{editandoRegistro && <button type="button" disabled={ocupado} onClick={cancelarEdicionRegistro} className="self-end rounded-xl border border-slate-300 px-4 py-3 font-bold">Cancelar edición</button>}</form></div>}</section>}
          {seccion !== "Fechas de pago de suscripciones" && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="text-lg font-black">Registros recientes</h2><div className="mt-3 space-y-2">{registros.filter(r => (!r.serie_id || r.fecha <= hoy()) && (seccion === "Inicio" || seccion === "Clientes" || seccion === "Fechas de pago de suscripciones" || (seccion === "Por cobrar" ? r.tipo === "cobrar" : seccion === "Por pagar" ? r.tipo === "pagar" : seccion === "Ingresos" ? r.tipo === "ingreso" : seccion === "Gastos" ? r.tipo === "gasto" : seccion === "Tareas" ? r.tipo === "tarea" : seccion === "Eventos" ? r.tipo === "evento" : seccion === "Notas" ? r.tipo === "nota" : true))).slice(0, 20).map(r => <div key={r.id} onDoubleClick={e => { if (!ocupado && !(e.target as HTMLElement).closest("button")) editarRegistro(r); }} title="Doble clic para editar registro" className="flex cursor-pointer flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 hover:bg-indigo-50"><div><p className="font-bold">{r.titulo}</p><p className="text-xs text-slate-500">{tipoLabel[r.tipo as Tipo] || r.tipo} · {fechaVisible(r.fecha)} · {r.categoria}{r.serie_id ? " · 🔁 Recurrente" : ""}{r.importe !== null ? ` · ${pesos(Number(r.importe), r.moneda)}` : ""}</p></div><div className="flex flex-wrap items-center gap-2"><button type="button" disabled={ocupado} onClick={() => editarRegistro(r)} className="rounded-lg border border-indigo-300 bg-white px-3 py-2 text-xs font-bold text-indigo-700">✏️ Editar</button><button type="button" disabled={ocupado} onClick={() => void eliminarRegistro(r)} className="rounded-lg border border-red-300 bg-white px-3 py-2 text-xs font-bold text-red-700 disabled:opacity-50">🗑️ Eliminar</button>{(["nota", "tarea", "evento"].includes(r.tipo) || (r.serie_id && ["ingreso", "gasto", "venta", "compra"].includes(r.tipo))) && <button type="button" disabled={ocupado} onClick={() => void alternarCompletado(r)} className="rounded-lg border px-3 py-2 text-xs">{r.completado ? "Reabrir" : r.serie_id && ["ingreso", "venta"].includes(r.tipo) ? "Registrar cobro" : r.serie_id && ["gasto", "compra"].includes(r.tipo) ? "Registrar pago" : "Completar"}</button>}{r.serie_id === r.id && r.repeticion !== "ninguna" && <button type="button" disabled={ocupado} onClick={() => void detenerRepeticion(r)} className="rounded-lg border border-amber-400 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800">Detener repetición</button>}</div></div>)}{registros.length === 0 && <p className="text-sm text-slate-500">Todavía no hay registros.</p>}</div></section>}
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><div className="flex items-center justify-between gap-2"><h2 className="text-lg font-black capitalize">{new Intl.DateTimeFormat("es-AR", { month: "long", year: "numeric" }).format(mes)}</h2><div><button aria-label="Mes anterior" onClick={() => setMes(m => new Date(m.getFullYear(), m.getMonth()-1,1))} className="rounded-lg bg-slate-100 px-3 py-2">‹</button><button aria-label="Mes siguiente" onClick={() => setMes(m => new Date(m.getFullYear(), m.getMonth()+1,1))} className="ml-1 rounded-lg bg-slate-100 px-3 py-2">›</button></div></div><div className="mt-4 grid grid-cols-7 gap-1 text-center">{["L", "M", "M", "J", "V", "S", "D"].map((d,i) => <div key={i} className="py-2 text-xs font-bold text-slate-400">{d}</div>)}{dias.map((d,i) => d ? <button title={(porFecha.get(d) || []).join("\n") || "Sin actividades"} key={d} onClick={() => { setFecha(d); setSeccion("Inicio"); }} className={`relative aspect-square rounded-lg text-sm font-bold hover:bg-indigo-100 ${fecha === d ? "bg-indigo-700 text-white" : ""}`}>{Number(d.slice(-2))}{porFecha.has(d) && <span aria-label="Tiene actividades" className={`absolute bottom-1 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full ${fecha===d ? "bg-white" : "bg-indigo-600"}`}/>}</button> : <div key={`vacio-${i}`}/>)}</div><div className="mt-4 rounded-xl !bg-indigo-50 p-4 !text-slate-900"><h3 className="font-bold !text-slate-900">{fechaVisible(fecha)}</h3><div className="mt-2 space-y-1">{(porFecha.get(fecha) || []).map((t,i) => <p key={i} className="text-sm !text-slate-900">• {t}</p>)}{!porFecha.has(fecha) && <p className="text-sm !text-slate-600">Sin actividades.</p>}</div><p className="mt-3 text-xs !text-slate-700">Elegí un día y usá Carga rápida para agregar una actividad. Pasá el mouse sobre un día marcado para ver su resumen.</p></div></section>
      </div>
    </div>
  </main>;
}
