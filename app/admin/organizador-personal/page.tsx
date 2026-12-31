"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";

type EstadoAcceso = "verificando" | "autorizado" | "denegado" | "error";
type Vista = "inicio" | "agregar" | "tareas" | "completadas";

type Repeticion = "ninguna" | "diaria" | "semanal" | "mensual";
const BUCKET_FOTOS = "op-tareas-fotos";
const MAX_FOTO_BYTES = 5 * 1024 * 1024;
const FORMATOS_FOTO: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif",
};
type Tarea = {
  id: string;
  usuario_id: string;
  nombre: string;
  nombre_cliente: string | null;
  hora: string | null;
  vencimiento: string;
  repeticion: Repeticion;
  descripcion: string | null;
  detalles: string | null;
  foto_path: string | null;
  completada: boolean;
  fecha_completada: string | null;
};
type Ocurrencia = {
  id: string;
  tarea_id: string;
  fecha: string;
  completada: boolean;
  fecha_completada: string | null;
};
type TareaVisible = Tarea & { claveInstancia: string; tareaBaseId: string; esRepeticion: boolean };

// Las fechas de recurrencia se calculan en UTC para evitar desplazamientos por huso horario.
function fechaUTC(clave: string): Date { return new Date(`${clave}T12:00:00Z`); }
function claveUTC(fecha: Date): string { return fecha.toISOString().slice(0, 10); }
function sumarDiasUTC(clave: string, dias: number): string {
  const fecha = fechaUTC(clave);
  fecha.setUTCDate(fecha.getUTCDate() + dias);
  return claveUTC(fecha);
}
function coincideRepeticion(tarea: Tarea, dia: string): boolean {
  if (dia < tarea.vencimiento) return false;
  if (tarea.repeticion === "ninguna") return dia === tarea.vencimiento;
  const distancia = Math.round((fechaUTC(dia).getTime() - fechaUTC(tarea.vencimiento).getTime()) / 86400000);
  if (tarea.repeticion === "diaria") return true;
  if (tarea.repeticion === "semanal") return distancia % 7 === 0;
  const inicio = fechaUTC(tarea.vencimiento);
  const actual = fechaUTC(dia);
  const meses = (actual.getUTCFullYear() - inicio.getUTCFullYear()) * 12 + actual.getUTCMonth() - inicio.getUTCMonth();
  if (meses < 0) return false;
  const ultimoDia = new Date(Date.UTC(actual.getUTCFullYear(), actual.getUTCMonth() + 1, 0)).getUTCDate();
  return actual.getUTCDate() === Math.min(inicio.getUTCDate(), ultimoDia);
}
function instanciasEnRango(tarea: Tarea, desde: string, hasta: string, overrides: Map<string, Ocurrencia>): TareaVisible[] {
  if (tarea.repeticion === "ninguna") {
    return [{ ...tarea, claveInstancia: tarea.id, tareaBaseId: tarea.id, esRepeticion: false }];
  }
  const resultado: TareaVisible[] = [];
  const inicio = tarea.vencimiento > desde ? tarea.vencimiento : desde;
  for (let fecha = inicio; fecha <= hasta; fecha = sumarDiasUTC(fecha, 1)) {
    if (!coincideRepeticion(tarea, fecha)) continue;
    const guardada = overrides.get(`${tarea.id}|${fecha}`);
    resultado.push({
      ...tarea, vencimiento: fecha,
      completada: guardada?.completada ?? false,
      fecha_completada: guardada?.fecha_completada ?? null,
      claveInstancia: `${tarea.id}|${fecha}`,
      tareaBaseId: tarea.id,
      esRepeticion: true,
    });
  }
  return resultado;
}
function ordenarPorFecha(a: TareaVisible, b: TareaVisible) {
  return a.vencimiento.localeCompare(b.vencimiento) || (a.hora ?? "99:99").localeCompare(b.hora ?? "99:99") || a.nombre.localeCompare(b.nombre);
}

const ETIQUETAS_REPETICION: Record<Repeticion, string> = { ninguna: "", diaria: "Diaria", semanal: "Semanal", mensual: "Mensual" };

type DiaCalendario = { fecha: Date; actual: boolean; clave: string };
const DIAS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
function claveFecha(fecha: Date): string {
  const y = fecha.getFullYear();
  const m = String(fecha.getMonth() + 1).padStart(2, "0");
  const d = String(fecha.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
function cambiarMes(fecha: Date, diferencia: number): Date {
  return new Date(fecha.getFullYear(), fecha.getMonth() + diferencia, 1);
}
function armarDias(mes: Date): DiaCalendario[] {
  const primero = new Date(mes.getFullYear(), mes.getMonth(), 1);
  const desplazamiento = (primero.getDay() + 6) % 7;
  const totalDias = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate();
  const totalCeldas = Math.ceil((desplazamiento + totalDias) / 7) * 7;
  return Array.from({ length: totalCeldas }, (_, indice) => {
    const fecha = new Date(mes.getFullYear(), mes.getMonth(), indice - desplazamiento + 1);
    return { fecha, clave: claveFecha(fecha), actual: fecha.getMonth() === mes.getMonth() };
  });
}

export default function OrganizadorPersonalPage() {
  const [estado, setEstado] = useState<EstadoAcceso>("verificando");
  const [detalleError, setDetalleError] = useState("");
  const [vista, setVista] = useState<Vista>("inicio");
  const [menuAbierto, setMenuAbierto] = useState(false);
  const [hoy, setHoy] = useState(() => new Date());
  const [mes, setMes] = useState(() => {
    const ahora = new Date();
    return new Date(ahora.getFullYear(), ahora.getMonth(), 1);
  });
  const [seleccionada, setSeleccionada] = useState(() => claveFecha(new Date()));
  const [nombreTarea, setNombreTarea] = useState("");
  const [nombreCliente, setNombreCliente] = useState("");
  const [horaTarea, setHoraTarea] = useState("");
  const [vencimiento, setVencimiento] = useState(() => claveFecha(new Date()));
  const [repetir, setRepetir] = useState<Repeticion>("ninguna");
  const [descripcion, setDescripcion] = useState("");
  const [detallesAbiertos, setDetallesAbiertos] = useState(false);
  const [detalles, setDetalles] = useState("");
  const [fotoNueva, setFotoNueva] = useState<File | null>(null);
  const [fotoPreview, setFotoPreview] = useState<string | null>(null);
  const [quitarFoto, setQuitarFoto] = useState(false);
  const [fotosFirmadas, setFotosFirmadas] = useState<Record<string, string>>({});
  const [tareas, setTareas] = useState<Tarea[]>([]);
  const [ocurrencias, setOcurrencias] = useState<Ocurrencia[]>([]);
  const [cargandoTareas, setCargandoTareas] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [accionandoId, setAccionandoId] = useState<string | null>(null);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [errorTareas, setErrorTareas] = useState("");
  const [aviso, setAviso] = useState("");

  useEffect(() => {
    if (!fotoNueva) { setFotoPreview(null); return; }
    const url = URL.createObjectURL(fotoNueva);
    setFotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [fotoNueva]);

  useEffect(() => {
    let activo = true;
    async function verificarAcceso() {
      try {
        const { data: { session }, error: errorSesion } = await supabase.auth.getSession();
        if (errorSesion || !session?.user || !session.access_token) {
          if (activo) setEstado("denegado");
          return;
        }
        const respuesta = await fetch("/api/empresa/dashboard", {
          headers: { Authorization: `Bearer ${session.access_token}` },
          cache: "no-store",
        });
        const datos: { ok?: boolean; empresa?: { id?: number } } = await respuesta.json();
        if (!respuesta.ok || datos.ok !== true || datos.empresa?.id !== 1) {
          if (activo) setEstado("denegado");
          return;
        }
        const { data: acceso, error: errorAcceso } = await supabase
          .from("op_accesos")
          .select("habilitado")
          .eq("usuario_id", session.user.id)
          .maybeSingle();
        if (errorAcceso) throw errorAcceso;
        if (activo) setEstado(acceso?.habilitado === true ? "autorizado" : "denegado");
      } catch (error) {
        console.error("Error verificando acceso al Organizador:", error);
        if (activo) {
          setDetalleError(error instanceof Error ? error.message : "No se pudo verificar el acceso.");
          setEstado("error");
        }
      }
    }
    void verificarAcceso();
    return () => { activo = false; };
  }, []);

  const cargarTareas = useCallback(async () => {
    setCargandoTareas(true);
    setErrorTareas("");
    try {
      const { data: { user }, error: errorUsuario } = await supabase.auth.getUser();
      if (errorUsuario || !user) throw new Error("No se pudo verificar la sesión.");
      const [consultaTareas, consultaOcurrencias] = await Promise.all([
        supabase.from("op_tareas_nuevas")
          .select("id,usuario_id,nombre,nombre_cliente,hora,vencimiento,repeticion,descripcion,detalles,foto_path,completada,fecha_completada")
          .eq("usuario_id", user.id)
          .order("vencimiento", { ascending: true }),
        supabase.from("op_tarea_ocurrencias")
          .select("id,tarea_id,fecha,completada,fecha_completada")
          .eq("usuario_id", user.id)
          .order("fecha", { ascending: true }),
      ]);
      if (consultaTareas.error) throw consultaTareas.error;
      if (consultaOcurrencias.error) throw consultaOcurrencias.error;
      const tareasCargadas = (consultaTareas.data ?? []) as Tarea[];
      setTareas(tareasCargadas);
      setOcurrencias((consultaOcurrencias.data ?? []) as Ocurrencia[]);
      const fotos = await Promise.all(
        tareasCargadas.filter(t => t.foto_path).map(async t => {
          const { data, error } = await supabase.storage.from(BUCKET_FOTOS).createSignedUrl(t.foto_path!, 3600);
          return { path: t.foto_path!, url: error ? "" : (data?.signedUrl ?? "") };
        })
      );
      setFotosFirmadas(Object.fromEntries(fotos.filter(f => f.url).map(f => [f.path, f.url])));
    } catch (error) {
      setErrorTareas(error instanceof Error ? error.message : "No se pudieron cargar las tareas.");
    } finally {
      setCargandoTareas(false);
    }
  }, []);

  useEffect(() => {
    if (estado === "autorizado") void cargarTareas();
  }, [estado, cargarTareas]);

  const ocurrenciasPorClave = useMemo(() => new Map(ocurrencias.map(o => [`${o.tarea_id}|${o.fecha}`, o])), [ocurrencias]);
  const tareasVisibles = useMemo(() => {
    // Calendario: mes visible más días adyacentes. Listado: vencidas recientes y próximas 90 jornadas.
    const hoyClave = claveFecha(hoy);
    const inicio = sumarDiasUTC(hoyClave, -30);
    const fin = sumarDiasUTC(hoyClave, 90);
    const desdeMes = claveFecha(new Date(mes.getFullYear(), mes.getMonth(), -6));
    const hastaMes = claveFecha(new Date(mes.getFullYear(), mes.getMonth() + 1, 7));
    const desde = inicio < desdeMes ? inicio : desdeMes;
    const hasta = fin > hastaMes ? fin : hastaMes;
    const todas = tareas.flatMap(t => instanciasEnRango(t, desde, hasta, ocurrenciasPorClave));
    return todas.sort(ordenarPorFecha);
  }, [tareas, ocurrenciasPorClave, mes, hoy]);
  const tareasPendientes = useMemo(() => tareasVisibles.filter(t => !t.completada), [tareasVisibles]);
  const tareasCompletadas = useMemo(() => tareasVisibles.filter(t => t.completada), [tareasVisibles]);
  const tareasDelDia = useMemo(() => tareasPendientes.filter(t => t.vencimiento === seleccionada), [tareasPendientes, seleccionada]);
  const tareasPorFecha = useMemo(() => {
    const mapa = new Map<string, TareaVisible[]>();
    for (const tarea of tareasPendientes) {
      const grupo = mapa.get(tarea.vencimiento) ?? [];
      grupo.push(tarea);
      mapa.set(tarea.vencimiento, grupo);
    }
    return mapa;
  }, [tareasPendientes]);

  function limpiarFormulario(fecha = seleccionada) {
    setEditandoId(null);
    setNombreTarea("");
    setNombreCliente("");
    setHoraTarea("");
    setVencimiento(fecha);
    setRepetir("ninguna");
    setDescripcion("");
    setDetalles("");
    setDetallesAbiertos(false);
    setFotoNueva(null);
    setQuitarFoto(false);
  }

  async function guardarTarea(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (guardando) return;
    if (!nombreTarea.trim() || !vencimiento) { setErrorTareas("Completá el nombre y el vencimiento."); return; }
    if (fotoNueva && (!FORMATOS_FOTO[fotoNueva.type] || fotoNueva.size > MAX_FOTO_BYTES)) {
      setErrorTareas("La foto debe ser JPG, PNG, WebP o GIF y pesar hasta 5 MB.");
      return;
    }
    setGuardando(true);
    setErrorTareas("");
    setAviso("");
    let subidaNueva: string | null = null;
    try {
      const { data: { user }, error: errorUsuario } = await supabase.auth.getUser();
      if (errorUsuario || !user) throw new Error("Iniciá sesión para guardar tareas.");
      const anterior = editandoId ? tareas.find(t => t.id === editandoId)?.foto_path ?? null : null;
      if (fotoNueva) {
        const extension = FORMATOS_FOTO[fotoNueva.type];
        subidaNueva = `${user.id}/${crypto.randomUUID()}.${extension}`;
        const { error: errorFoto } = await supabase.storage.from(BUCKET_FOTOS).upload(subidaNueva, fotoNueva, {
          upsert: false,
          contentType: fotoNueva.type,
        });
        if (errorFoto) throw new Error(`No se pudo subir la foto: ${errorFoto.message}`);
      }
      const fotoPath = subidaNueva ?? (quitarFoto ? null : anterior);
      const registro = {
        nombre: nombreTarea.trim(),
        nombre_cliente: nombreCliente.trim() || null,
        hora: horaTarea || null,
        vencimiento,
        repeticion: repetir,
        descripcion: descripcion.trim() || null,
        detalles: detalles.trim() || null,
        foto_path: fotoPath,
        updated_at: new Date().toISOString(),
      };
      if (editandoId) {
        const { data, error } = await supabase.from("op_tareas_nuevas")
          .update(registro).eq("id", editandoId).eq("usuario_id", user.id).select("id").single();
        if (error) throw error;
        if (!data) throw new Error("No se pudo confirmar la edición.");
      } else {
        const { data, error } = await supabase.from("op_tareas_nuevas")
          .insert({ ...registro, usuario_id: user.id }).select("id").single();
        if (error) throw error;
        if (!data) throw new Error("No se pudo confirmar la creación.");
      }
      if (anterior && anterior !== fotoPath) {
        const { error: borrarAnterior } = await supabase.storage.from(BUCKET_FOTOS).remove([anterior]);
        if (borrarAnterior) console.warn("Foto anterior no eliminada:", borrarAnterior.message);
      }
      subidaNueva = null; // Ya quedó vinculada a una tarea guardada.
      setSeleccionada(vencimiento);
      const [anio, numeroMes] = vencimiento.split("-").map(Number);
      setMes(new Date(anio, numeroMes - 1, 1));
      setAviso(editandoId ? "Tarea actualizada correctamente." : "Tarea guardada correctamente.");
      limpiarFormulario(vencimiento);
      await cargarTareas();
      setVista("inicio");
    } catch (error) {
      if (subidaNueva) await supabase.storage.from(BUCKET_FOTOS).remove([subidaNueva]);
      setErrorTareas(error instanceof Error ? error.message : "No se pudo guardar la tarea.");
    } finally { setGuardando(false); }
  }

  function editarTarea(tarea: TareaVisible) {
    setEditandoId(tarea.tareaBaseId);
    const original = tareas.find(t => t.id === tarea.tareaBaseId) ?? tarea;
    setNombreTarea(original.nombre);
    setNombreCliente(original.nombre_cliente ?? "");
    setHoraTarea(original.hora?.slice(0, 5) ?? "");
    setVencimiento(original.vencimiento);
    setRepetir(original.repeticion);
    setDescripcion(original.descripcion ?? "");
    setDetalles(original.detalles ?? "");
    setDetallesAbiertos(Boolean(original.detalles));
    setFotoNueva(null);
    setQuitarFoto(false);
    setErrorTareas("");
    setAviso("");
    setVista("agregar");
    setMenuAbierto(false);
  }

  async function alternarCompletada(tarea: TareaVisible) {
    if (accionandoId) return;
    setAccionandoId(tarea.claveInstancia);
    setErrorTareas("");
    try {
      const { data: { user }, error: errorUsuario } = await supabase.auth.getUser();
      if (errorUsuario || !user) throw new Error("Iniciá sesión nuevamente.");
      const ahoraCompletada = !tarea.completada;
      const fechaCompletada = ahoraCompletada ? new Date().toISOString() : null;
      if (tarea.esRepeticion) {
        // Cada ocurrencia se guarda por tarea y fecha: no modifica las demás.
        const { error } = await supabase.from("op_tarea_ocurrencias").upsert({
          tarea_id: tarea.tareaBaseId,
          usuario_id: user.id,
          fecha: tarea.vencimiento,
          completada: ahoraCompletada,
          fecha_completada: fechaCompletada,
        }, { onConflict: "tarea_id,fecha" });
        if (error) throw error;
      } else {
        const { data, error } = await supabase.from("op_tareas_nuevas")
          .update({ completada: ahoraCompletada, fecha_completada: fechaCompletada, updated_at: new Date().toISOString() })
          .eq("id", tarea.tareaBaseId).eq("usuario_id", user.id).select("id").single();
        if (error) throw error;
        if (!data) throw new Error("No se pudo confirmar el cambio.");
      }
      setAviso(ahoraCompletada ? "Fecha de tarea completada." : "Fecha de tarea reabierta.");
      await cargarTareas();
    } catch (error) {
      setErrorTareas(error instanceof Error ? error.message : "No se pudo actualizar la tarea.");
    } finally { setAccionandoId(null); }
  }

  async function eliminarTarea(tarea: TareaVisible) {
    const confirmacion = tarea.esRepeticion
      ? `¿Eliminar toda la serie «${tarea.nombre}» y sus fechas? Esta acción no se puede deshacer.`
      : `¿Eliminar definitivamente la tarea «${tarea.nombre}»? Esta acción no se puede deshacer.`;
    if (accionandoId || !window.confirm(confirmacion)) return;
    setAccionandoId(tarea.claveInstancia);
    setErrorTareas("");
    try {
      const { data: { user }, error: errorUsuario } = await supabase.auth.getUser();
      if (errorUsuario || !user) throw new Error("Iniciá sesión nuevamente.");
      const { data, error } = await supabase.from("op_tareas_nuevas")
        .delete().eq("id", tarea.tareaBaseId).eq("usuario_id", user.id).select("id").single();
      if (error) throw error;
      if (!data) throw new Error("No se pudo confirmar la eliminación.");
      const fotoPath = tareas.find(t => t.id === tarea.tareaBaseId)?.foto_path;
      if (fotoPath) {
        const { error: errorFoto } = await supabase.storage.from(BUCKET_FOTOS).remove([fotoPath]);
        if (errorFoto) console.warn("Foto de tarea eliminada pendiente de limpieza:", errorFoto.message);
      }
      setAviso("Tarea eliminada.");
      await cargarTareas();
    } catch (error) {
      setErrorTareas(error instanceof Error ? error.message : "No se pudo eliminar la tarea.");
    } finally { setAccionandoId(null); }
  }

  function listadoTareas(elementos: TareaVisible[], vacio: string) {
    if (cargandoTareas) return <p className="rounded-xl border border-white/10 p-5 text-slate-400">Cargando tareas...</p>;
    if (!elementos.length) return <p className="rounded-xl border border-dashed border-white/15 px-4 py-9 text-center text-slate-400">{vacio}</p>;
    return <div className="space-y-2">{elementos.map(tarea => (
      <article key={tarea.claveInstancia} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-white/10 bg-[#171e2c] px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <strong className={`break-words ${tarea.completada ? "text-slate-400 line-through" : "text-slate-100"}`}>{tarea.nombre}</strong>
            {tarea.repeticion !== "ninguna" && <span className="rounded-full bg-indigo-400/15 px-2 py-0.5 text-xs text-indigo-200">↻ {ETIQUETAS_REPETICION[tarea.repeticion]}</span>}
          </div>
          <p className="mt-1 text-sm text-slate-400">{tarea.vencimiento.split("-").reverse().join("/")}{tarea.hora ? ` · ${tarea.hora.slice(0, 5)}` : ""}{tarea.nombre_cliente ? ` · ${tarea.nombre_cliente}` : ""}</p>
          {tarea.descripcion && <p className="mt-1 whitespace-pre-wrap text-sm text-slate-300">{tarea.descripcion}</p>}
          {tarea.detalles && <p className="mt-1 whitespace-pre-wrap text-xs text-slate-400">Detalles: {tarea.detalles}</p>}
          {tarea.foto_path && fotosFirmadas[tarea.foto_path] && (
            <a href={fotosFirmadas[tarea.foto_path]} target="_blank" rel="noopener noreferrer" className="mt-3 inline-block" title="Ver fotografía de la tarea">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={fotosFirmadas[tarea.foto_path]} alt={`Foto adjunta de ${tarea.nombre}`} className="max-h-36 max-w-48 rounded-xl border border-white/10 bg-slate-900 object-contain" />
            </a>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={Boolean(accionandoId)} onClick={() => void alternarCompletada(tarea)} className="rounded-lg bg-indigo-500/15 px-3 py-2 text-xs font-bold text-indigo-100 hover:bg-indigo-500/25 disabled:opacity-40">{tarea.completada ? "Reabrir" : "Completar"}</button>
          <button type="button" onClick={() => editarTarea(tarea)} className="rounded-lg border border-white/15 px-3 py-2 text-xs font-bold hover:bg-white/10">Editar</button>
          <button type="button" disabled={Boolean(accionandoId)} onClick={() => void eliminarTarea(tarea)} className="rounded-lg border border-red-400/25 px-3 py-2 text-xs font-bold text-red-300 hover:bg-red-400/10 disabled:opacity-40">Eliminar</button>
        </div>
      </article>
    ))}</div>;
  }

  const dias = useMemo(() => armarDias(mes), [mes]);
  const hoyClave = claveFecha(hoy);
  const fechaSeleccionada = useMemo(() => {
    const [ano, numeroMes, dia] = seleccionada.split("-").map(Number);
    return new Date(ano, numeroMes - 1, dia);
  }, [seleccionada]);
  const encabezadoFecha = new Intl.DateTimeFormat("es-AR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(fechaSeleccionada);

  function elegirVista(nueva: Vista) {
    if (nueva === "agregar" && vista !== "agregar") limpiarFormulario(seleccionada);
    setVista(nueva);
    setMenuAbierto(false);
  }
  function nuevaTareaEnDia(dia: DiaCalendario) {
    setSeleccionada(dia.clave);
    setMes(new Date(dia.fecha.getFullYear(), dia.fecha.getMonth(), 1));
    limpiarFormulario(dia.clave);
    setVista("agregar");
    setMenuAbierto(false);
  }
  function volverAHoy() {
    const ahora = new Date();
    setHoy(ahora);
    setMes(new Date(ahora.getFullYear(), ahora.getMonth(), 1));
    setSeleccionada(claveFecha(ahora));
    elegirVista("inicio");
  }
  function elegirDia(dia: DiaCalendario) {
    setSeleccionada(dia.clave);
    if (!dia.actual) setMes(new Date(dia.fecha.getFullYear(), dia.fecha.getMonth(), 1));
    setVista("inicio");
  }

  if (estado !== "autorizado") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#080b11] px-4 text-slate-100">
        <section className="w-full max-w-md rounded-2xl border border-white/10 bg-[#121821] p-7 text-center shadow-xl">
          <h1 className="text-xl font-bold">{estado === "verificando" ? "Verificando acceso..." : estado === "denegado" ? "Acceso restringido" : "No se pudo verificar tu acceso"}</h1>
          <p className="mt-3 text-sm leading-6 text-slate-400">{estado === "verificando" ? "Estamos comprobando los permisos de tu cuenta." : estado === "denegado" ? "Este organizador es privado y solo está disponible para la cuenta autorizada." : detalleError || "Revisá tu conexión e intentá nuevamente."}</p>
          {estado !== "verificando" && <Link href="/admin" className="mt-6 inline-flex rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-500">Volver a ComerSyS</Link>}
        </section>
      </main>
    );
  }

  const menu: { id: Vista; icono: string; nombre: string }[] = [
    { id: "inicio", icono: "⌂", nombre: "Inicio" },
    { id: "agregar", icono: "+", nombre: "Agregar tareas" },
    { id: "tareas", icono: "☷", nombre: "Tareas" },
    { id: "completadas", icono: "✓", nombre: "Completadas" },
  ];

  return (
    <main className="min-h-screen bg-[#080b11] text-slate-100">
      <div className="flex min-h-screen w-full flex-col lg:flex-row">
        <div className="flex items-center justify-between border-b border-white/10 bg-[#10151f] px-4 py-3 lg:hidden">
          <span className="font-black">Organizador de Tareas</span>
          <button type="button" onClick={() => setMenuAbierto(v => !v)} aria-expanded={menuAbierto} aria-controls="menu-organizador" className="rounded-xl border border-white/15 px-3 py-2 text-sm">{menuAbierto ? "Cerrar" : "☰ Menú"}</button>
        </div>
        <aside id="menu-organizador" className={`${menuAbierto ? "block" : "hidden"} w-full shrink-0 border-b border-white/10 bg-[#10151f] lg:sticky lg:top-0 lg:block lg:h-screen lg:w-[270px] lg:overflow-y-auto lg:border-b-0 lg:border-r`}>
          <div className="flex h-full flex-col px-5 py-7">
            <div className="mb-8 hidden px-2 lg:block"><h1 className="text-xl font-black tracking-tight">Organizador</h1><p className="mt-1 text-xs text-slate-400">Mis tareas personales</p></div>
            <nav aria-label="Menú del organizador" className="space-y-1">
              {menu.map(item => (
                <button key={item.id} type="button" onClick={() => elegirVista(item.id)} aria-current={vista === item.id ? "page" : undefined} className={`flex w-full items-center gap-3 rounded-xl px-4 py-3.5 text-left text-base font-semibold transition ${vista === item.id ? "bg-indigo-600 text-white" : "text-slate-300 hover:bg-white/10 hover:text-white"}`}>
                  <span className="flex h-6 w-6 items-center justify-center text-lg" aria-hidden="true">{item.icono}</span>{item.nombre}
                </button>
              ))}
            </nav>
            <div className="mt-8 border-t border-white/10 pt-4 lg:mt-auto"><Link href="/admin" className="block rounded-xl px-3 py-3 text-sm text-slate-400 transition hover:bg-white/10 hover:text-white">← Volver a ComerSyS</Link></div>
          </div>
        </aside>

        <section className="min-w-0 flex-1 px-3 py-5 sm:px-6 lg:px-7 lg:py-7 2xl:px-10">
          <div className="w-full space-y-6">
            {errorTareas && <div role="alert" className="rounded-xl border border-red-400/30 bg-red-950/30 px-4 py-3 text-sm text-red-200">{errorTareas}</div>}
            {aviso && <div role="status" className="rounded-xl border border-emerald-400/30 bg-emerald-950/20 px-4 py-3 text-sm text-emerald-200">{aviso}</div>}
            {vista === "inicio" ? (
              <>
                <header className="flex flex-wrap items-center justify-between gap-3">
                  <div><p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-300">Mi organizador</p><h2 className="mt-1 text-3xl font-black sm:text-4xl">Calendario de tareas</h2></div>
                  <button type="button" onClick={() => elegirVista("agregar")} className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-indigo-500">+ Agregar tarea</button>
                </header>
                <div className="overflow-hidden rounded-[26px] border border-indigo-300/15 bg-[#121821] shadow-[0_18px_55px_rgba(0,0,0,0.38)]">
                  <div className="relative flex flex-wrap items-center justify-between gap-4 overflow-hidden border-b border-indigo-300/15 bg-gradient-to-r from-[#172541] via-[#1d2547] to-[#2a2052] px-4 py-5 sm:px-7 sm:py-6">
                    <div className="relative z-10 flex items-center gap-4">
                      <div className="hidden h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-violet-300/20 bg-white/10 text-2xl shadow-inner sm:flex" aria-hidden="true">✦</div>
                      <div><p className="mb-1 text-[11px] font-extrabold uppercase tracking-[0.22em] text-indigo-200/80">Tu mes, de un vistazo</p><h3 className="text-2xl font-black capitalize tracking-tight text-white sm:text-3xl">{MESES[mes.getMonth()]} <span className="font-semibold text-indigo-200">{mes.getFullYear()}</span></h3></div>
                    </div>
                    <div className="relative z-10 flex items-center gap-2">
                      <button type="button" onClick={() => setMes(v => cambiarMes(v, -1))} aria-label="Mes anterior" className="rounded-xl border border-white/20 bg-white/5 px-3.5 py-2.5 text-white transition hover:border-indigo-300/40 hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-300">←</button>
                      <button type="button" onClick={volverAHoy} className="rounded-xl border border-indigo-300/30 bg-indigo-300/15 px-5 py-2.5 text-sm font-bold text-indigo-100 transition hover:bg-indigo-300/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-300">Hoy</button>
                      <button type="button" onClick={() => setMes(v => cambiarMes(v, 1))} aria-label="Mes siguiente" className="rounded-xl border border-white/20 bg-white/5 px-3.5 py-2.5 text-white transition hover:border-indigo-300/40 hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-300">→</button>
                    </div>
                  </div>
                  <div className="grid grid-cols-7 border-b border-white/10 bg-[#182339]">
                    {DIAS.map((dia, indice) => <div key={dia} className={`border-r border-white/5 px-1 py-4 text-center text-xs font-extrabold uppercase tracking-wider last:border-r-0 sm:text-sm ${indice >= 5 ? "text-violet-300" : "text-slate-300"}`}>{dia}</div>)}
                  </div>
                  <div className="grid grid-cols-7 gap-px bg-white/10">
                    {dias.map(dia => {
                      const esHoy = dia.clave === hoyClave;
                      const elegida = dia.clave === seleccionada;
                      const esFinDeSemana = dia.fecha.getDay() === 0 || dia.fecha.getDay() === 6;
                      return <button key={dia.clave} type="button" onClick={() => elegirDia(dia)} onDoubleClick={() => nuevaTareaEnDia(dia)} title="Un clic: ver tareas · Doble clic: nueva tarea" aria-label={`Seleccionar ${dia.fecha.toLocaleDateString("es-AR")}`} aria-pressed={elegida} className={`group relative flex min-h-[70px] min-w-0 flex-col items-start gap-1 overflow-hidden p-1.5 text-left transition-all duration-200 hover:z-10 hover:bg-[#222a47] focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-violet-300 sm:min-h-[125px] sm:p-3 lg:min-h-[155px] xl:min-h-[175px] 2xl:min-h-[195px] ${elegida ? "bg-gradient-to-br from-[#27325d] to-[#241d46] ring-2 ring-inset ring-indigo-400/90" : !dia.actual ? "bg-[#0c111b]" : esFinDeSemana ? "bg-[#171a2b]" : "bg-[#121821]"}`}>
                        {elegida && <span className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-indigo-400 via-violet-400 to-fuchsia-400" aria-hidden="true" />}
                        <div className="flex w-full items-start justify-between gap-1">
                          <span className={`inline-flex h-8 min-w-8 items-center justify-center rounded-xl px-1 text-sm font-extrabold transition-transform group-hover:scale-105 sm:h-10 sm:min-w-10 sm:text-base ${esHoy ? "bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-[0_3px_16px_rgba(125,92,255,0.45)]" : elegida ? "bg-white/15 text-white" : dia.actual ? "text-slate-200" : "text-slate-600"}`}>{dia.fecha.getDate()}</span>
                          {esHoy && <span className="mt-1 hidden rounded-full bg-indigo-400/15 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-indigo-200 sm:inline-flex">Hoy</span>}
                        </div>
                        {elegida && <span className="mt-auto hidden rounded-full border border-indigo-300/20 bg-indigo-400/10 px-2.5 py-1 text-[11px] font-semibold text-indigo-200 sm:inline-flex">Día seleccionado</span>}
                        <div className="w-full space-y-1">
                          {(tareasPorFecha.get(dia.clave) ?? []).slice(0, 3).map(t => (
                            <span key={t.id} className="block truncate rounded-md bg-indigo-400/15 px-1.5 py-1 text-[10px] font-semibold text-indigo-100 sm:text-xs" title={t.nombre}>
                              {t.hora ? `${t.hora.slice(0, 5)} · ` : ""}{t.nombre}
                            </span>
                          ))}
                          {(tareasPorFecha.get(dia.clave)?.length ?? 0) > 3 && <span className="block text-[10px] text-slate-300">+{(tareasPorFecha.get(dia.clave)?.length ?? 0) - 3} más</span>}
                        </div>
                      </button>;
                    })}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/10 bg-[#101827] px-4 py-3 text-xs text-slate-400 sm:px-7">
                    <span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-indigo-500" /> Hoy</span>
                    <span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm border border-indigo-300 bg-indigo-400/30" /> Fecha seleccionada</span>
                    <span className="ml-auto hidden text-slate-500 sm:inline">Un clic: consultar · Doble clic: crear tarea</span>
                  </div>
                </div>
                <div className="rounded-2xl border border-white/10 bg-[#121821] p-5 sm:p-7">
                  <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-lg font-black">Tareas del día seleccionado</h3><p className="mt-1 text-sm capitalize text-slate-400">{encabezadoFecha}</p></div><span className="rounded-full bg-white/5 px-3 py-1.5 text-xs text-slate-400">{tareasDelDia.length} tarea(s)</span></div>
                  <div className="mt-4">{listadoTareas(tareasDelDia, "Todavía no hay tareas pendientes para esta fecha.")}</div>
                </div>
                <div className="rounded-2xl border border-white/10 bg-[#121821] p-5 sm:p-7"><div><h3 className="text-lg font-black">Todas las tareas por vencimiento</h3><p className="mt-1 text-sm text-slate-400">Ordenadas por fecha. Se muestran repeticiones recientes y de los próximos 90 días, más el mes visible.</p></div><div className="mt-4">{listadoTareas(tareasPendientes, "Todavía no hay tareas pendientes.")}</div></div>
              </>
            ) : (
              <>
                <header className="rounded-2xl border border-indigo-400/15 bg-gradient-to-r from-[#111827] to-[#201b4b] p-6"><p className="text-xs font-bold uppercase tracking-widest text-indigo-300">Organizador de Tareas</p><h2 className="mt-2 text-2xl font-black">{vista === "agregar" ? "Agregar tareas" : vista === "tareas" ? "Todas las tareas" : "Tareas completadas"}</h2></header>
                {vista === "agregar" ? (
                  <div className="rounded-[26px] border border-indigo-300/15 bg-[#121821] p-5 shadow-xl sm:p-8">
                    <div className="mb-7 flex flex-wrap items-start justify-between gap-3">
                      <div><h3 className="text-2xl font-black">{editandoId ? "Editar tarea" : "Nueva tarea"}</h3><p className="mt-2 text-sm text-slate-400">Completá los datos y guardalos en tu organizador privado.</p></div>
                      <button type="button" onClick={() => elegirVista("inicio")} className="rounded-xl border border-white/15 px-4 py-2.5 text-sm font-semibold hover:bg-white/10">← Volver al calendario</button>
                    </div>
                    <form onSubmit={e => void guardarTarea(e)} className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                      <label className="block lg:col-span-2"><span className="mb-2 block text-sm font-semibold text-slate-200">Nombre de la tarea <span className="text-amber-400">*</span></span><input required maxLength={200} value={nombreTarea} onChange={e => setNombreTarea(e.target.value)} placeholder="Ej.: Preparar pedido de mates" className="w-full rounded-xl border border-white/15 bg-[#222731] px-4 py-3.5 text-base text-white outline-none transition focus:border-indigo-400" /></label>
                      <label className="block lg:col-span-2"><span className="mb-2 block text-sm font-semibold text-slate-200">Nombre del cliente</span><input value={nombreCliente} onChange={e => setNombreCliente(e.target.value)} placeholder="Ej.: Nombre del cliente (si corresponde)" className="w-full rounded-xl border border-white/15 bg-[#222731] px-4 py-3.5 text-base text-white outline-none transition focus:border-indigo-400" /></label>
                      <label className="block"><span className="mb-2 block text-sm font-semibold text-slate-200">Hora de la tarea</span><input type="time" value={horaTarea} onChange={e => setHoraTarea(e.target.value)} className="w-full rounded-xl border border-white/15 bg-[#222731] px-4 py-3.5 text-base text-white outline-none transition focus:border-indigo-400 [color-scheme:dark]" /></label>
                      <label className="block"><span className="mb-2 block text-sm font-semibold text-slate-200">Vencimiento <span className="text-amber-400">*</span></span><input type="date" required value={vencimiento} onChange={e => setVencimiento(e.target.value)} className="w-full rounded-xl border border-white/15 bg-[#222731] px-4 py-3.5 text-base text-white outline-none transition focus:border-indigo-400 [color-scheme:dark]" /></label>
                      <label className="block lg:col-span-2"><span className="mb-2 block text-sm font-semibold text-slate-200">Repetir</span><select value={repetir} onChange={e => setRepetir(e.target.value as Repeticion)} className="w-full rounded-xl border border-white/15 bg-[#222731] px-4 py-3.5 text-base text-white outline-none transition focus:border-indigo-400"><option value="ninguna">No repetir</option><option value="diaria">Diariamente</option><option value="semanal">Semanalmente</option><option value="mensual">Mensualmente</option></select></label>
                      <label className="block lg:col-span-2"><span className="mb-2 block text-sm font-semibold text-slate-200">Descripción</span><textarea rows={4} value={descripcion} onChange={e => setDescripcion(e.target.value)} placeholder="Descripción de la tarea..." className="w-full resize-y rounded-xl border border-white/15 bg-[#222731] px-4 py-3.5 text-base text-white outline-none transition focus:border-indigo-400" /></label>
                      <div className="lg:col-span-2 rounded-xl border border-white/10 bg-[#171e2d] p-4">
                        <label htmlFor="foto-adjunta-tarea" className="mb-2 block text-sm font-semibold text-slate-200">📷 Foto de la tarea <span className="font-normal text-slate-400">(opcional)</span></label>
                        <input id="foto-adjunta-tarea" type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={e => {
                          setFotoNueva(e.target.files?.[0] ?? null);
                          if (e.target.files?.length) setQuitarFoto(false);
                        }} className="w-full rounded-xl border border-white/15 bg-[#222731] px-3 py-3 text-sm text-slate-200 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-600 file:px-3 file:py-2 file:font-bold file:text-white" />
                        <p className="mt-2 text-xs text-slate-400">JPG, PNG, WebP o GIF. Hasta 5 MB. Si no adjuntás una foto, la tarea se guarda normalmente.</p>
                        {fotoPreview && (
                          <div className="mt-3 flex flex-wrap items-start gap-3">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={fotoPreview} alt="Vista previa de la foto seleccionada" className="max-h-44 max-w-52 rounded-xl border border-white/10 object-contain" />
                            <button type="button" className="rounded-lg border border-white/15 px-3 py-2 text-xs hover:bg-white/10" onClick={() => { setFotoNueva(null); const input = document.getElementById("foto-adjunta-tarea") as HTMLInputElement | null; if (input) input.value = ""; }}>Quitar selección</button>
                          </div>
                        )}
                        {!fotoNueva && !quitarFoto && editandoId && tareas.find(t => t.id === editandoId)?.foto_path && (
                          <div className="mt-3 flex flex-wrap items-center gap-3">
                            {fotosFirmadas[tareas.find(t => t.id === editandoId)!.foto_path!] && (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={fotosFirmadas[tareas.find(t => t.id === editandoId)!.foto_path!]} alt="Fotografía actual" className="max-h-32 max-w-40 rounded-lg object-contain" />
                            )}
                            <button type="button" onClick={() => setQuitarFoto(true)} className="rounded-lg border border-red-400/30 px-3 py-2 text-xs text-red-300">Quitar foto actual</button>
                          </div>
                        )}
                        {quitarFoto && <p className="mt-2 text-xs text-amber-300">La foto actual se quitará cuando guardes los cambios.</p>}
                      </div>
                      <div className="lg:col-span-2">
                        <button type="button" aria-expanded={detallesAbiertos} aria-controls="detalles-tarea" onClick={() => setDetallesAbiertos(v => !v)} className="rounded-xl border border-indigo-400/30 bg-indigo-500/10 px-4 py-3 text-sm font-bold text-indigo-200 hover:bg-indigo-500/20">{detallesAbiertos ? "− Ocultar detalles" : "+ Detalles"}</button>
                        {detallesAbiertos && <div id="detalles-tarea" className="mt-4 rounded-xl border border-white/10 bg-[#171e2d] p-4"><label className="block"><span className="mb-2 block text-sm font-semibold">Detalles adicionales (opcional)</span><textarea rows={3} value={detalles} onChange={e => setDetalles(e.target.value)} placeholder="Notas o información adicional..." className="w-full resize-y rounded-xl border border-white/15 bg-[#222731] px-4 py-3 text-base text-white outline-none focus:border-indigo-400" /></label></div>}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-6 lg:col-span-2"><p className="text-sm text-slate-400">Las tareas repetitivas aparecen en el calendario y podés completar cada fecha por separado. Al editarlas, se modifica toda la serie.</p><button type="submit" disabled={guardando} className="rounded-xl bg-indigo-600 px-6 py-3 font-bold text-white hover:bg-indigo-500 disabled:opacity-50">{guardando ? "Guardando..." : editandoId ? "Guardar cambios" : "Guardar tarea"}</button></div>
                    </form>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-white/10 bg-[#121821] p-5 sm:p-7">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-slate-400">{vista === "tareas" ? `${tareasPendientes.length} tareas pendientes por vencimiento` : `${tareasCompletadas.length} tareas completadas`}</p><button type="button" onClick={() => void cargarTareas()} className="rounded-lg border border-white/15 px-3 py-2 text-sm hover:bg-white/10">Actualizar</button></div>
                    {listadoTareas(vista === "tareas" ? tareasPendientes : tareasCompletadas, vista === "tareas" ? "Todavía no hay tareas pendientes." : "Todavía no hay tareas completadas.")}
                  </div>
                )}
              </>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
