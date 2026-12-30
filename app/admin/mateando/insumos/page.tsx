"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase/client";

type Insumo = {
  id: string;
  nombre: string;
  costo_por_mate: number;
  observaciones: string | null;
  created_at: string;
};

type Vista = "cargar" | "editar";
type ModoCosto = "manual" | "bruto";
type InsumoBruto = {
  id: string;
  nombre: string;
  insumo_id: string | null;
  fecha_compra: string;
  precio_compra: number;
  rendimiento_mates: number;
  costo_por_mate: number;
};

const normalizar = (texto: string) => texto.trim().toLocaleLowerCase("es-AR");

const pesos = (valor: number) =>
  new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format(valor);

export default function MateandoInsumosPage() {
  const [autorizado, setAutorizado] = useState<boolean | null>(null);
  const [vista, setVista] = useState<Vista>("cargar");
  const [insumos, setInsumos] = useState<Insumo[]>([]);
  const [comprasBrutas, setComprasBrutas] = useState<InsumoBruto[]>([]);
  const [errorBrutos, setErrorBrutos] = useState("");
  const [modoCosto, setModoCosto] = useState<ModoCosto>("manual");
  const [compraSeleccionadaId, setCompraSeleccionadaId] = useState("");
  const [cargando, setCargando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [nombre, setNombre] = useState("");
  const [costo, setCosto] = useState("");
  const [observaciones, setObservaciones] = useState("");

  useEffect(() => {
    let cancelado = false;

    async function iniciar() {
      try {
        const { data: { user }, error: errorUsuario } = await supabase.auth.getUser();
        if (cancelado) return;
        if (errorUsuario || !user) {
          setError("Iniciá sesión para acceder a Mateando.");
          setAutorizado(false);
          return;
        }

        // La autorización se comprueba para el usuario actual y está protegida por RLS.
        const { data, error: errorAcceso } = await supabase
          .from("mateando_autorizados")
          .select("usuario_id")
          .eq("usuario_id", user.id)
          .maybeSingle();
        if (cancelado) return;
        if (errorAcceso) {
          setError("No se pudo verificar tu autorización. Volvé a intentarlo.");
          setAutorizado(false);
          return;
        }
        if (!data) {
          setError("Tu cuenta no tiene autorización para ingresar a Mateando.");
          setAutorizado(false);
          return;
        }
        setAutorizado(true);
      } catch {
        if (!cancelado) {
          setError("No se pudo verificar tu acceso. Reintentá más tarde.");
          setAutorizado(false);
        }
      }
    }

    void iniciar();
    return () => { cancelado = true; };
  }, []);

  useEffect(() => {
    if (!autorizado) return;
    let cancelado = false;
    async function cargar() {
      setCargando(true);
      setError("");
      const { data, error: errorCarga } = await supabase
        .from("mateando_insumos")
        .select("id, nombre, costo_por_mate, observaciones, created_at")
        .order("nombre", { ascending: true });
      if (cancelado) return;
      if (errorCarga) setError("No se pudieron cargar los insumos. Primero debemos crear la tabla privada en Supabase.");
      else setInsumos((data ?? []) as Insumo[]);
      const { data: brutos, error: errorCompras } = await supabase
        .from("mateando_insumos_brutos")
        .select("id, nombre, insumo_id, fecha_compra, precio_compra, rendimiento_mates, costo_por_mate")
        .order("fecha_compra", { ascending: false })
        .order("created_at", { ascending: false });
      if (cancelado) return;
      if (errorCompras) {
        setErrorBrutos("No se pudieron consultar los Insumos Brutos. Podés seguir ingresando el costo manualmente.");
      } else {
        setErrorBrutos("");
        setComprasBrutas((brutos ?? []) as InsumoBruto[]);
      }
      setCargando(false);
    }
    void cargar();
    return () => { cancelado = true; };
  }, [autorizado]);

  const filtrados = useMemo(() => insumos.filter((item) =>
    item.nombre.toLocaleLowerCase("es-AR").includes(busqueda.trim().toLocaleLowerCase("es-AR"))
  ), [insumos, busqueda]);

  // Primero se prioriza el vínculo al insumo en edición; para insumos nuevos,
  // la coincidencia por nombre permite encontrar la compra sin buscarla a mano.
  const comprasDisponibles = useMemo(() => comprasBrutas.filter((compra) =>
    (editandoId && compra.insumo_id === editandoId) ||
    (normalizar(nombre) !== "" && normalizar(compra.nombre) === normalizar(nombre))
  ), [comprasBrutas, editandoId, nombre]);

  const compraElegida = comprasDisponibles.find((compra) => compra.id === compraSeleccionadaId)
    ?? comprasDisponibles[0] ?? null;
  const costoBruto = compraElegida ? Number(compraElegida.costo_por_mate) : null;

  function limpiarFormulario() {
    setEditandoId(null);
    setNombre("");
    setCosto("");
    setObservaciones("");
    setModoCosto("manual");
    setCompraSeleccionadaId("");
  }

  function comenzarEdicion(item: Insumo) {
    setEditandoId(item.id);
    setNombre(item.nombre);
    setCosto(String(item.costo_por_mate));
    setObservaciones(item.observaciones ?? "");
    setModoCosto("manual");
    setCompraSeleccionadaId("");
    setVista("editar");
    setError("");
    setMensaje("");
  }

  async function guardar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMensaje("");
    const nombreLimpio = nombre.trim();
    const valor = modoCosto === "bruto" ? costoBruto : Number(costo.replace(",", "."));
    if (!nombreLimpio || (modoCosto === "manual" && costo.trim() === "") || valor === null || !Number.isFinite(valor) || valor < 0) {
      setError("Ingresá el nombre y un costo válido (igual o mayor que cero).");
      return;
    }
    setGuardando(true);
    // Se guarda el costo como valor fijo. Las compras futuras no cambian este insumo.
    const datos = { nombre: nombreLimpio, costo_por_mate: valor, observaciones: observaciones.trim() || null };
    const consulta = editandoId
      ? supabase.from("mateando_insumos").update(datos).eq("id", editandoId)
      : supabase.from("mateando_insumos").insert(datos);
    const { error: errorGuardado } = await consulta;
    if (errorGuardado) {
      setError(`No se pudo guardar el insumo: ${errorGuardado.message}`);
    } else {
      setMensaje(editandoId ? "Insumo actualizado correctamente." : "Insumo cargado correctamente.");
      limpiarFormulario();
      const { data, error: errorCarga } = await supabase.from("mateando_insumos")
        .select("id, nombre, costo_por_mate, observaciones, created_at")
        .order("nombre", { ascending: true });
      if (!errorCarga) setInsumos((data ?? []) as Insumo[]);
    }
    setGuardando(false);
  }

  async function eliminar(item: Insumo) {
    if (!window.confirm(`¿Eliminar el insumo «${item.nombre}»?`)) return;
    setError("");
    setMensaje("");
    const { error: errorEliminar } = await supabase.from("mateando_insumos").delete().eq("id", item.id);
    if (errorEliminar) setError(`No se pudo eliminar: ${errorEliminar.message}`);
    else {
      setInsumos((actuales) => actuales.filter((insumo) => insumo.id !== item.id));
      if (editandoId === item.id) limpiarFormulario();
      setMensaje("Insumo eliminado.");
    }
  }

  if (autorizado === null) {
    return <main className="min-h-screen bg-slate-950 p-8 text-center text-white">Comprobando acceso a Mateando...</main>;
  }
  if (!autorizado) {
    return <main className="flex min-h-screen flex-col items-center justify-center gap-5 bg-slate-950 px-5 text-center text-white">
      <h1 className="text-2xl font-bold">Acceso restringido</h1>
      <p className="max-w-md text-slate-300">{error}</p>
      <Link href="/admin" className="rounded-xl bg-amber-500 px-5 py-3 font-bold text-slate-950">Volver al panel</Link>
    </main>;
  }

  return <main className="min-h-screen bg-slate-950 px-4 py-8 text-slate-100 sm:px-8">
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="mb-2 text-sm font-bold uppercase tracking-widest text-amber-400">Mateando · Fabricación de mates</p>
          <h1 className="text-3xl font-black sm:text-4xl">🧉 Insumos</h1>
          <p className="mt-2 text-sm text-slate-300">Costos de los materiales utilizados para fabricar cada mate. Sin control de stock.</p>
        </div>
        <Link href="/admin/mateando" className="rounded-xl border border-slate-600 px-4 py-3 text-sm font-semibold hover:bg-slate-800">← Volver a Mateando</Link>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={() => { setVista("cargar"); limpiarFormulario(); setError(""); setMensaje(""); }}
          className={`rounded-2xl border p-4 text-left font-bold transition ${vista === "cargar" ? "border-amber-400 bg-amber-400 text-slate-950" : "border-slate-700 bg-slate-900 hover:bg-slate-800"}`}>➕ Cargar insumos</button>
        <button type="button" onClick={() => { setVista("editar"); limpiarFormulario(); setError(""); setMensaje(""); }}
          className={`rounded-2xl border p-4 text-left font-bold transition ${vista === "editar" ? "border-amber-400 bg-amber-400 text-slate-950" : "border-slate-700 bg-slate-900 hover:bg-slate-800"}`}>✏️ Editar insumos</button>
      </div>

      {error && <p role="alert" className="rounded-xl border border-red-500/40 bg-red-950/40 p-4 text-sm text-red-100">{error}</p>}
      {mensaje && <p role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 p-4 text-sm text-emerald-100">{mensaje}</p>}

      {(vista === "cargar" || editandoId) && <section className="rounded-2xl border border-slate-700 bg-slate-900 p-5 sm:p-7">
        <h2 className="mb-5 text-xl font-black">{editandoId ? "Editar insumo" : "Nuevo insumo"}</h2>
        <form onSubmit={guardar} className="space-y-4">
          <div><label htmlFor="nombre" className="mb-2 block text-sm font-semibold">Nombre del insumo</label>
            <input id="nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={120} required placeholder="Ej.: Baqueta" className="w-full rounded-xl border border-slate-600 bg-slate-800 px-4 py-3 outline-none focus:border-amber-400" /></div>
          <fieldset className="space-y-3 rounded-xl border border-slate-700 p-4">
            <legend className="px-2 text-sm font-semibold">¿De dónde tomamos el costo?</legend>
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input type="radio" name="modoCosto" checked={modoCosto === "bruto"} onChange={() => setModoCosto("bruto")} />
              Usar precio de Insumos Brutos
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input type="radio" name="modoCosto" checked={modoCosto === "manual"} onChange={() => setModoCosto("manual")} />
              Ingresar costo manualmente
            </label>
            {modoCosto === "bruto" ? <div className="space-y-3">
              {errorBrutos && <p role="alert" className="text-sm text-amber-300">{errorBrutos}</p>}
              {comprasDisponibles.length === 0 ? (
                <p className="rounded-lg bg-slate-800 p-3 text-sm text-slate-300">
                  No encontramos compras de «{nombre.trim() || "este insumo"}» en Insumos Brutos.
                  Escribí el mismo nombre que usaste allí o elegí el costo manual.
                </p>
              ) : <>
                <label htmlFor="compraBruta" className="block text-sm font-semibold">Compra registrada</label>
                <select id="compraBruta" value={compraElegida?.id ?? ""}
                  onChange={(e) => setCompraSeleccionadaId(e.target.value)}
                  className="w-full rounded-xl border border-slate-600 bg-slate-800 px-4 py-3">
                  {comprasDisponibles.map((compra) => <option key={compra.id} value={compra.id}>
                    {compra.fecha_compra} · {compra.nombre} · {pesos(Number(compra.costo_por_mate))} por mate
                  </option>)}
                </select>
                {compraElegida && <div className="rounded-xl bg-amber-400/10 p-4">
                  <p className="text-sm text-slate-300">Precio de compra: {pesos(Number(compraElegida.precio_compra))} · Rendimiento: {Number(compraElegida.rendimiento_mates)} mates</p>
                  <p className="mt-2 text-lg font-black text-amber-300">Costo a aplicar: {pesos(Number(compraElegida.costo_por_mate))} por mate</p>
                </div>}
              </>}
            </div> : <div>
              <label htmlFor="costo" className="mb-2 block text-sm font-semibold">Costo utilizado en un mate (ARS)</label>
              <input id="costo" inputMode="decimal" value={costo} onChange={(e) => setCosto(e.target.value)} required placeholder="Ej.: 1500" className="w-full rounded-xl border border-slate-600 bg-slate-800 px-4 py-3 outline-none focus:border-amber-400" />
              <p className="mt-1 text-xs text-slate-400">Ingresá el costo que corresponde a un mate, no al paquete completo.</p>
            </div>}
          </fieldset>
          <div><label htmlFor="observaciones" className="mb-2 block text-sm font-semibold">Observaciones (opcional)</label>
            <textarea id="observaciones" value={observaciones} onChange={(e) => setObservaciones(e.target.value)} rows={3} maxLength={500} placeholder="Ej.: Baqueta color suela" className="w-full rounded-xl border border-slate-600 bg-slate-800 px-4 py-3 outline-none focus:border-amber-400" /></div>
          <div className="flex flex-wrap gap-3">
            <button disabled={guardando || (modoCosto === "bruto" && !compraElegida)} type="submit" className="rounded-xl bg-amber-400 px-6 py-3 font-black text-slate-950 hover:bg-amber-300 disabled:opacity-50">{guardando ? "Guardando..." : editandoId ? "Guardar cambios" : "Guardar insumo"}</button>
            {editandoId && <button type="button" onClick={limpiarFormulario} className="rounded-xl border border-slate-600 px-6 py-3 font-semibold">Cancelar edición</button>}
          </div>
        </form>
      </section>}

      <section className="rounded-2xl border border-slate-700 bg-slate-900 p-5 sm:p-7">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="text-xl font-black">Insumos registrados</h2><p className="text-sm text-slate-400">{insumos.length} insumo(s) cargado(s)</p></div>
          <input aria-label="Buscar insumo" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar insumo..." className="w-full rounded-xl border border-slate-600 bg-slate-800 px-4 py-2 text-sm sm:w-64" />
        </div>
        {cargando ? <p className="text-slate-400">Cargando insumos...</p> : filtrados.length === 0 ? <p className="rounded-xl bg-slate-800 p-5 text-sm text-slate-300">Todavía no hay insumos que coincidan con la búsqueda.</p> :
          <div className="divide-y divide-slate-700">{filtrados.map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div className="min-w-0"><p className="font-bold">{item.nombre}</p><p className="text-sm font-semibold text-amber-300">{pesos(Number(item.costo_por_mate))} por mate</p>{item.observaciones && <p className="mt-1 text-xs text-slate-400">{item.observaciones}</p>}</div>
            <div className="flex gap-2"><button type="button" onClick={() => comenzarEdicion(item)} className="rounded-lg border border-slate-500 px-3 py-2 text-sm font-semibold hover:bg-slate-800">Editar</button>
              <button type="button" onClick={() => void eliminar(item)} className="rounded-lg border border-red-500/40 px-3 py-2 text-sm font-semibold text-red-300 hover:bg-red-950/40">Eliminar</button></div>
          </div>)}</div>}
      </section>
      <p className="text-xs text-slate-400">Más adelante, en Fabricación, vas a elegir estos insumos para cada modelo y sumar sus costos automáticamente.</p>
    </div>
  </main>;
}
