"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase/client";

type CompraBruta = {
  id: string;
  nombre: string;
  insumo_id: string | null;
  fecha_compra: string;
  precio_compra: number;
  rendimiento_mates: number;
  costo_por_mate: number;
  observaciones: string | null;
  created_at: string;
};

type Insumo = { id: string; nombre: string };
type EstadoAcceso = "verificando" | "autorizado" | "denegado" | "error";

const dinero = (n: number) =>
  new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 }).format(n);
const numero = (valor: string) => Number(valor.trim().replace(",", "."));
const claveNombre = (valor: string) => valor.trim().toLocaleLowerCase("es-AR");
const fechaLocal = () => {
  const hoy = new Date();
  return `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}-${String(hoy.getDate()).padStart(2, "0")}`;
};
const mostrarFecha = (fecha: string) => {
  const [anio, mes, dia] = fecha.split("-");
  return `${dia}/${mes}/${anio}`;
};

export default function InsumosBrutosPage() {
  const [acceso, setAcceso] = useState<EstadoAcceso>("verificando");
  const [compras, setCompras] = useState<CompraBruta[]>([]);
  const [insumos, setInsumos] = useState<Insumo[]>([]);
  const [cargando, setCargando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [nombre, setNombre] = useState("");
  const [insumoId, setInsumoId] = useState("");
  const [fecha, setFecha] = useState(fechaLocal);
  const [precio, setPrecio] = useState("");
  const [rendimiento, setRendimiento] = useState("");
  const [observaciones, setObservaciones] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [menuAbierto, setMenuAbierto] = useState(false);

  useEffect(() => {
    let vigente = true;
    async function verificar() {
      try {
        const { data: { user }, error: errorUsuario } = await supabase.auth.getUser();
        if (!vigente) return;
        if (errorUsuario || !user) {
          setAcceso("denegado");
          return;
        }
        const { data, error: errorAcceso } = await supabase
          .from("mateando_autorizados")
          .select("usuario_id")
          .eq("usuario_id", user.id)
          .maybeSingle();
        if (!vigente) return;
        setAcceso(errorAcceso ? "error" : data ? "autorizado" : "denegado");
      } catch {
        if (vigente) setAcceso("error");
      }
    }
    void verificar();
    return () => { vigente = false; };
  }, []);

  const cargarDatos = useCallback(async () => {
    setCargando(true);
    setError("");
    const [rCompras, rInsumos] = await Promise.all([
      supabase.from("mateando_insumos_brutos")
        .select("id, nombre, insumo_id, fecha_compra, precio_compra, rendimiento_mates, costo_por_mate, observaciones, created_at")
        .order("fecha_compra", { ascending: false })
        .order("created_at", { ascending: false }),
      supabase.from("mateando_insumos").select("id, nombre").order("nombre", { ascending: true }),
    ]);
    if (rCompras.error) setError(`No se pudieron cargar las compras: ${rCompras.error.message}`);
    else setCompras((rCompras.data ?? []) as CompraBruta[]);
    if (rInsumos.error) setError((anterior) => `${anterior} No se pudieron consultar los insumos: ${rInsumos.error!.message}`.trim());
    else setInsumos((rInsumos.data ?? []) as Insumo[]);
    setCargando(false);
  }, []);

  useEffect(() => { if (acceso === "autorizado") void cargarDatos(); }, [acceso, cargarDatos]);

  const precioValor = numero(precio);
  const rendimientoValor = numero(rendimiento);
  const costoCalculado = precio.trim() && rendimiento.trim() && Number.isFinite(precioValor) && precioValor >= 0 && Number.isFinite(rendimientoValor) && rendimientoValor > 0
    ? precioValor / rendimientoValor : null;

  const historial = useMemo(() => {
    const agrupado = new Map<string, CompraBruta[]>();
    compras.forEach((compra) => {
      const clave = claveNombre(compra.nombre);
      agrupado.set(clave, [...(agrupado.get(clave) ?? []), compra]);
    });
    return compras.filter((compra) => claveNombre(compra.nombre).includes(claveNombre(busqueda)))
      .map((compra) => {
        const grupo = agrupado.get(claveNombre(compra.nombre)) ?? [];
        const indice = grupo.findIndex((item) => item.id === compra.id);
        const anterior = grupo[indice + 1] ?? null;
        const variacion = anterior && Number(anterior.costo_por_mate) > 0
          ? ((Number(compra.costo_por_mate) / Number(anterior.costo_por_mate)) - 1) * 100 : null;
        return { compra, anterior, variacion };
      });
  }, [compras, busqueda]);

  function limpiar() {
    setEditandoId(null);
    setNombre("");
    setInsumoId("");
    setFecha(fechaLocal());
    setPrecio("");
    setRendimiento("");
    setObservaciones("");
  }

  function editar(compra: CompraBruta) {
    setEditandoId(compra.id);
    setNombre(compra.nombre);
    setInsumoId(compra.insumo_id ?? "");
    setFecha(compra.fecha_compra);
    setPrecio(String(compra.precio_compra));
    setRendimiento(String(compra.rendimiento_mates));
    setObservaciones(compra.observaciones ?? "");
    setAviso("");
    setError("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function seleccionarInsumo(id: string) {
    setInsumoId(id);
    const seleccionado = insumos.find((item) => item.id === id);
    if (seleccionado) setNombre(seleccionado.nombre);
  }

  async function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setError("");
    setAviso("");
    const nombreLimpio = nombre.trim();
    if (!nombreLimpio || nombreLimpio.length > 120 || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)
      || costoCalculado === null || !Number.isFinite(precioValor) || !Number.isFinite(rendimientoValor)) {
      setError("Completá el material, fecha, precio y rendimiento válidos. El rendimiento debe ser mayor a cero.");
      return;
    }
    setGuardando(true);
    const payload = {
      nombre: nombreLimpio,
      insumo_id: insumoId || null,
      fecha_compra: fecha,
      precio_compra: precioValor,
      rendimiento_mates: rendimientoValor,
      observaciones: observaciones.trim() || null,
    };
    const { error: errorGuardar } = editandoId
      ? await supabase.from("mateando_insumos_brutos").update(payload).eq("id", editandoId)
      : await supabase.from("mateando_insumos_brutos").insert(payload);
    if (errorGuardar) setError(`No se pudo guardar: ${errorGuardar.message}`);
    else {
      setAviso(editandoId ? "Compra actualizada correctamente." : "Compra registrada correctamente.");
      limpiar();
      await cargarDatos();
    }
    setGuardando(false);
  }

  async function eliminar(compra: CompraBruta) {
    if (!window.confirm(`¿Eliminar la compra de «${compra.nombre}» del ${mostrarFecha(compra.fecha_compra)}?`)) return;
    setAviso("");
    setError("");
    const { error: errorEliminar } = await supabase.from("mateando_insumos_brutos").delete().eq("id", compra.id);
    if (errorEliminar) setError(`No se pudo eliminar: ${errorEliminar.message}`);
    else {
      if (editandoId === compra.id) limpiar();
      setAviso("Compra eliminada.");
      await cargarDatos();
    }
  }

  if (acceso !== "autorizado") return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 p-5 text-white">
      <div className="max-w-md rounded-3xl border border-slate-700 bg-slate-900 p-8 text-center">
        <h1 className="text-2xl font-black">{acceso === "verificando" ? "Verificando acceso a Mateando..." : acceso === "error" ? "No se pudo verificar tu acceso" : "Acceso restringido"}</h1>
        <p className="mt-3 text-sm text-slate-300">{acceso === "verificando" ? "Comprobando tu autorización." : acceso === "error" ? "Revisá tu conexión y volvé a intentar." : "Tu cuenta no está autorizada para utilizar Mateando."}</p>
        {acceso !== "verificando" && <Link href="/admin" className="mt-5 inline-block rounded-xl bg-amber-400 px-5 py-3 font-bold text-slate-950">Volver al panel</Link>}
      </div>
    </main>
  );

  const entrada = "w-full rounded-xl border border-slate-600 bg-slate-800 px-4 py-3 text-slate-100 outline-none focus:border-amber-400";
  const menu = <nav className="space-y-1 text-sm font-semibold">
    <Link href="/admin/mateando" className="block rounded-xl px-4 py-3 text-slate-300 hover:bg-slate-800">🏠 Inicio</Link>
    <Link href="/admin/mateando/insumos-brutos" aria-current="page" className="block rounded-xl bg-amber-400 px-4 py-3 text-slate-950">📦 Insumos Brutos</Link>
    <Link href="/admin/mateando/insumos" className="block rounded-xl px-4 py-3 text-slate-300 hover:bg-slate-800">🧰 Insumos</Link>
    <div className="rounded-xl px-4 py-3 text-slate-500">🧉 Productos · Próximamente</div>
    <div className="rounded-xl px-4 py-3 text-slate-500">🛒 Ventas · Próximamente</div>
    <div className="rounded-xl px-4 py-3 text-slate-500">📈 Ganancias · Próximamente</div>
    <Link href="/admin" className="mt-6 block rounded-xl border border-slate-700 px-4 py-3 text-slate-300 hover:bg-slate-800">← Volver a ComerSyS</Link>
  </nav>;

  return <main className="min-h-screen bg-slate-950 text-slate-100">
    <div className="mx-auto flex min-h-screen max-w-[1800px] flex-col lg:flex-row">
      <aside className="shrink-0 border-b border-slate-800 bg-slate-900/80 p-4 lg:min-h-screen lg:w-64 lg:border-b-0 lg:border-r lg:p-6">
        <div className="flex items-center justify-between gap-3">
          <Link href="/admin/mateando" className="text-2xl font-black">🧉 Mateando</Link>
          <button type="button" onClick={() => setMenuAbierto(!menuAbierto)} className="rounded-lg border border-slate-600 px-3 py-2 text-sm lg:hidden" aria-expanded={menuAbierto}>{menuAbierto ? "Cerrar" : "Menú"}</button>
        </div>
        <div className={`${menuAbierto ? "mt-5 block" : "hidden"} lg:mt-8 lg:block`}>{menu}</div>
      </aside>

      <div className="min-w-0 flex-1 space-y-6 p-4 sm:p-7 xl:p-10">
        <header>
          <p className="text-sm font-bold uppercase tracking-widest text-amber-400">Costos y rendimiento de materiales</p>
          <h1 className="mt-2 text-3xl font-black sm:text-4xl">📦 Insumos Brutos</h1>
          <p className="mt-2 text-sm text-slate-400">Registrá cuánto pagaste por cada material y para cuántos mates alcanza. No llevamos stock.</p>
        </header>

        {error && <p role="alert" className="rounded-xl border border-red-500/40 bg-red-950/40 p-4 text-sm text-red-100">{error}</p>}
        {aviso && <p role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 p-4 text-sm text-emerald-100">{aviso}</p>}

        <section className="rounded-2xl border border-slate-700 bg-slate-900 p-5 sm:p-7">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-black">{editandoId ? "✏️ Editar compra" : "➕ Registrar compra"}</h2>
            {editandoId && <button type="button" onClick={limpiar} className="rounded-lg border border-slate-600 px-4 py-2 text-sm font-semibold hover:bg-slate-800">Cancelar edición</button>}
          </div>
          <form onSubmit={guardar} className="grid gap-5 md:grid-cols-2">
            <div className="space-y-2 md:col-span-2">
              <label htmlFor="insumo-relacionado" className="block text-sm font-semibold">Vincular a un insumo existente (opcional)</label>
              <select id="insumo-relacionado" value={insumoId} onChange={(e) => seleccionarInsumo(e.target.value)} className={entrada}>
                <option value="">Sin vincular / material nuevo</option>
                {insumos.map((item) => <option value={item.id} key={item.id}>{item.nombre}</option>)}
              </select>
              <p className="text-xs text-slate-400">Si elegís uno, se completa su nombre. También podés registrar primero la compra y crear el insumo después.</p>
            </div>
            <div className="space-y-2">
              <label htmlFor="nombre-bruto" className="block text-sm font-semibold">Nombre del material</label>
              <input id="nombre-bruto" required maxLength={120} value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej.: Baqueta" className={entrada} />
            </div>
            <div className="space-y-2">
              <label htmlFor="fecha-bruto" className="block text-sm font-semibold">Fecha de compra</label>
              <input id="fecha-bruto" type="date" required value={fecha} onChange={(e) => setFecha(e.target.value)} className={entrada} />
            </div>
            <div className="space-y-2">
              <label htmlFor="precio-bruto" className="block text-sm font-semibold">Precio total de compra (ARS)</label>
              <input id="precio-bruto" inputMode="decimal" required value={precio} onChange={(e) => setPrecio(e.target.value)} placeholder="Ej.: 50000" className={entrada} />
            </div>
            <div className="space-y-2">
              <label htmlFor="rendimiento-bruto" className="block text-sm font-semibold">¿Para cuántos mates alcanza?</label>
              <input id="rendimiento-bruto" inputMode="decimal" required value={rendimiento} onChange={(e) => setRendimiento(e.target.value)} placeholder="Ej.: 50" className={entrada} />
            </div>
            <div className="rounded-2xl border border-amber-400/40 bg-amber-400/10 p-5 md:col-span-2">
              <p className="text-sm font-semibold text-amber-200">Costo de este material por mate</p>
              <p className="mt-1 text-3xl font-black text-amber-300">{costoCalculado === null ? "—" : dinero(costoCalculado)}</p>
              <p className="mt-2 text-xs text-slate-300">Precio de compra ÷ cantidad de mates que rinde.</p>
            </div>
            <div className="space-y-2 md:col-span-2">
              <label htmlFor="observaciones-bruto" className="block text-sm font-semibold">Observaciones (opcional)</label>
              <textarea id="observaciones-bruto" rows={2} value={observaciones} onChange={(e) => setObservaciones(e.target.value)} placeholder="Ej.: Proveedor, color, calidad..." className={entrada} />
            </div>
            <div className="md:col-span-2">
              <button type="submit" disabled={guardando} className="rounded-xl bg-amber-400 px-6 py-3 font-black text-slate-950 hover:bg-amber-300 disabled:opacity-50">{guardando ? "Guardando..." : editandoId ? "Guardar cambios" : "Guardar compra"}</button>
            </div>
          </form>
        </section>

        <section className="rounded-2xl border border-slate-700 bg-slate-900 p-5 sm:p-7">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="text-xl font-black">Historial de compras</h2><p className="text-sm text-slate-400">{compras.length} compra(s) registrada(s)</p></div>
            <input aria-label="Buscar material" placeholder="Buscar material..." value={busqueda} onChange={(e) => setBusqueda(e.target.value)} className={`${entrada} max-w-full sm:w-64`} />
          </div>
          {cargando ? <p className="text-slate-400">Cargando...</p> : historial.length === 0 ?
            <p className="rounded-xl bg-slate-800 p-5 text-sm text-slate-300">Todavía no hay compras registradas para mostrar.</p> :
            <div className="space-y-3">{historial.map(({ compra, variacion }) =>
              <article key={compra.id} className="rounded-xl border border-slate-700 bg-slate-800/60 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-bold">{compra.nombre}</h3>
                    <p className="mt-1 text-sm text-slate-400">{mostrarFecha(compra.fecha_compra)} · Compra: {dinero(Number(compra.precio_compra))} · Rinde {Number(compra.rendimiento_mates).toLocaleString("es-AR")} mates</p>
                    <p className="mt-2 text-lg font-black text-amber-300">{dinero(Number(compra.costo_por_mate))} por mate</p>
                    {variacion !== null && <p className={`mt-1 text-xs font-bold ${variacion > 0 ? "text-rose-300" : variacion < 0 ? "text-emerald-300" : "text-slate-300"}`}>
                      {variacion > 0 ? "▲" : variacion < 0 ? "▼" : "="} {Math.abs(variacion).toLocaleString("es-AR", { maximumFractionDigits: 1 })}% {variacion > 0 ? "más caro" : variacion < 0 ? "más barato" : "sin variación"} que la compra anterior por mate
                    </p>}
                    {compra.observaciones && <p className="mt-2 text-xs text-slate-400">{compra.observaciones}</p>}
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => editar(compra)} className="rounded-lg border border-slate-500 px-3 py-2 text-sm font-semibold hover:bg-slate-700">Editar</button>
                    <button type="button" onClick={() => void eliminar(compra)} className="rounded-lg border border-red-500/40 px-3 py-2 text-sm font-semibold text-red-300 hover:bg-red-950/40">Eliminar</button>
                  </div>
                </div>
              </article>
            )}</div>}
        </section>
        <p className="text-xs text-slate-400">Las compras registradas no cambian automáticamente los costos de Insumos ni de Productos. Vos decidís cuándo utilizar cada precio.</p>
      </div>
    </div>
  </main>;
}
