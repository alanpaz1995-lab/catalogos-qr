"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { supabase } from "@/lib/supabase/client";

type Estado = "verificando" | "autorizado" | "denegado" | "error";
type TipoVenta = "minorista" | "mayorista" | "manual";
type Filtro = "todas" | "pendientes" | "pagadas";
type Venta = {
  id: string;
  producto_id: string | null;
  nombre_producto: string;
  fecha_venta: string;
  tipo_venta: TipoVenta;
  cantidad: number;
  precio_unitario: number;
  costo_unitario: number;
  total_venta: number;
  costo_total: number;
  ganancia_bruta: number;
};
type Pago = {
  id: string;
  venta_id: string;
  monto: number;
  fecha_pago: string;
  observaciones: string | null;
};
type VentaVista = Venta & { pagos: Pago[]; cobrado: number; saldo: number; pagada: boolean };
const ars = (v: number) => new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format(v);
const fecha = (v: string) => new Date(v).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const centavos = (v: number) => Math.round(v * 100);

export default function MateandoVentasPage() {
  const [estado, setEstado] = useState<Estado>("verificando");
  const [menuAbierto, setMenuAbierto] = useState(false);
  const [ventas, setVentas] = useState<Venta[]>([]);
  const [pagos, setPagos] = useState<Pago[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [busqueda, setBusqueda] = useState("");
  const [ventaAbierta, setVentaAbierta] = useState<string | null>(null);
  const [monto, setMonto] = useState("");
  const [observaciones, setObservaciones] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [eliminandoId, setEliminandoId] = useState<string | null>(null);

  useEffect(() => {
    let activo = true;
    void (async () => {
      try {
        const { data: { user }, error: errAuth } = await supabase.auth.getUser();
        if (!activo) return;
        if (errAuth || !user) { setEstado("denegado"); return; }
        const { data, error: err } = await supabase.from("mateando_autorizados")
          .select("usuario_id").eq("usuario_id", user.id).maybeSingle();
        if (!activo) return;
        setEstado(err ? "error" : data ? "autorizado" : "denegado");
      } catch { if (activo) setEstado("error"); }
    })();
    return () => { activo = false; };
  }, []);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError("");
    try {
      const { data: cabeceras, error: errorVentas } = await supabase.from("mateando_ventas")
        .select("id, producto_id, nombre_producto, fecha_venta, tipo_venta, cantidad, precio_unitario, costo_unitario, total_venta, costo_total, ganancia_bruta")
        .order("fecha_venta", { ascending: false });
      if (errorVentas) throw errorVentas;
      const lista = (cabeceras ?? []) as Venta[];
      // Paginar si la cantidad de ventas aumenta; por ahora se consulta el historial reciente.
      const ids = lista.map(v => v.id);
      let entregas: Pago[] = [];
      if (ids.length) {
        const { data, error: errorPagos } = await supabase.from("mateando_venta_pagos")
          .select("id, venta_id, monto, fecha_pago, observaciones")
          .in("venta_id", ids).order("fecha_pago", { ascending: true });
        if (errorPagos) throw errorPagos;
        entregas = (data ?? []) as Pago[];
      }
      setVentas(lista);
      setPagos(entregas);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudieron consultar las ventas.");
    } finally { setCargando(false); }
  }, []);

  useEffect(() => { if (estado === "autorizado") void cargar(); }, [estado, cargar]);

  const vista = useMemo<VentaVista[]>(() => ventas.map(v => {
    const entregas = pagos.filter(p => p.venta_id === v.id);
    const cobrado = entregas.reduce((s,p) => s + centavos(Number(p.monto)), 0) / 100;
    const total = Number(v.total_venta);
    const saldoCentavos = Math.max(0, centavos(total) - centavos(cobrado));
    return { ...v, pagos: entregas, cobrado, saldo: saldoCentavos / 100, pagada: saldoCentavos === 0 };
  }), [ventas, pagos]);

  const filtradas = useMemo(() => vista.filter(v => {
    if (filtro === "pagadas" && !v.pagada) return false;
    if (filtro === "pendientes" && v.pagada) return false;
    return v.nombre_producto.toLocaleLowerCase("es-AR").includes(busqueda.trim().toLocaleLowerCase("es-AR"));
  }), [vista, filtro, busqueda]);

  const cantidadPendiente = vista.filter(v => !v.pagada).length;
  const totalPendiente = vista.reduce((s, v) => s + centavos(v.saldo), 0) / 100;
  const totalCobrado = vista.reduce((s, v) => s + centavos(v.cobrado), 0) / 100;
  const pagoNuevo = monto.trim() ? Number(monto) : NaN;
  const ventaSeleccionada = vista.find(v => v.id === ventaAbierta);
  const valido = !!ventaSeleccionada && Number.isFinite(pagoNuevo) && pagoNuevo > 0 &&
    Math.abs(pagoNuevo * 100 - Math.round(pagoNuevo * 100)) < 0.00001 &&
    centavos(pagoNuevo) <= centavos(ventaSeleccionada.saldo);

  const abrir = (id: string) => {
    setVentaAbierta(prev => prev === id ? null : id);
    setMonto("");
    setObservaciones("");
    setError("");
    setMensaje("");
  };

  async function registrarPago(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!ventaSeleccionada || !valido || guardando) return;
    setGuardando(true);
    setError(""); setMensaje("");
    try {
      // La función del servidor valida el saldo bajo un bloqueo de la venta.
      const { error: errorPago } = await supabase.rpc("mateando_registrar_pago", {
        p_venta_id: ventaSeleccionada.id,
        p_monto: pagoNuevo,
        p_observaciones: observaciones.trim() || null,
      });
      if (errorPago) throw errorPago;
      setMensaje(`Entrega de ${ars(pagoNuevo)} registrada para ${ventaSeleccionada.nombre_producto}.`);
      setMonto(""); setObservaciones("");
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo registrar la entrega.");
    } finally { setGuardando(false); }
  }

  async function eliminarVenta(v: VentaVista) {
    if (guardando || eliminandoId) return;
    const confirmado = window.confirm(
      `¿Eliminar definitivamente la venta de ${v.cantidad} × ${v.nombre_producto} por ${ars(Number(v.total_venta))}?\n\n` +
      `También se eliminarán sus ${v.pagos.length} entrega(s) registrada(s). ` +
      `Los importes dejarán de sumar en Ventas y Ganancias.\n\n` +
      `Esta acción no se puede deshacer. Las ventas ya liquidadas no se pueden eliminar.`
    );
    if (!confirmado) return;
    setEliminandoId(v.id);
    setError(""); setMensaje("");
    try {
      const { error: errorEliminar } = await supabase.rpc("mateando_eliminar_venta", {
        p_venta_id: v.id,
      });
      if (errorEliminar) throw errorEliminar;
      if (ventaAbierta === v.id) setVentaAbierta(null);
      await cargar();
      setMensaje(`Venta de ${v.cantidad} × ${v.nombre_producto} eliminada correctamente.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo eliminar la venta.");
    } finally { setEliminandoId(null); }
  }

  if (estado !== "autorizado") return (
    <main className="flex min-h-screen items-center justify-center bg-[#080b11] p-5 text-white">
      <div className="max-w-lg rounded-2xl border border-white/15 bg-[#151b26] p-8 text-center">
        <h1 className="text-xl font-black">{estado === "verificando" ? "Verificando acceso a Mateando..." : estado === "error" ? "No se pudo verificar tu acceso" : "Acceso restringido"}</h1>
        <p className="mt-3 text-sm text-slate-300">Esta sección es privada para cuentas autorizadas.</p>
        {estado !== "verificando" && <Link href="/admin" className="mt-5 inline-block rounded-xl bg-indigo-600 px-5 py-3 font-bold">Volver a ComerSyS</Link>}
      </div>
    </main>
  );

  return (
    <main className="min-h-screen bg-[#080b11] text-slate-100">
      <div className="mx-auto flex min-h-screen w-full max-w-[1900px] flex-col lg:flex-row">
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 lg:hidden">
          <span className="text-lg font-black">🧉 Mateando</span>
          <button type="button" aria-expanded={menuAbierto} onClick={() => setMenuAbierto(v => !v)} className="rounded-xl border border-white/15 px-4 py-2 text-sm font-bold">☰ Menú</button>
        </div>
        <aside className={`${menuAbierto ? "block" : "hidden"} w-full shrink-0 border-b border-white/10 bg-[#10151f] lg:sticky lg:top-0 lg:block lg:h-screen lg:w-[260px] lg:overflow-y-auto lg:border-b-0 lg:border-r`}>
          <div className="flex min-h-full flex-col px-4 py-6">
            <div className="mb-8 hidden lg:block"><p className="text-2xl font-black">🧉 Mateando</p><p className="mt-1 text-xs text-slate-400">Gestión de fabricación</p></div>
            <nav className="space-y-5" aria-label="Navegación de Mateando">
              <Link href="/admin/mateando" className="block rounded-xl px-3 py-3 text-sm font-bold text-slate-200 hover:bg-white/10">🏠 Inicio</Link>
              <div><p className="mb-2 px-3 text-xs font-black uppercase tracking-widest text-slate-500">Insumos Brutos</p><Link href="/admin/mateando/insumos-brutos" className="block rounded-xl px-3 py-3 text-sm font-semibold text-slate-200 hover:bg-white/10">📦 Registrar y consultar compras</Link></div>
              <div><p className="mb-2 px-3 text-xs font-black uppercase tracking-widest text-slate-500">Insumos</p><Link href="/admin/mateando/insumos" className="block rounded-xl px-3 py-3 text-sm font-semibold text-slate-200 hover:bg-white/10">➕ Cargar insumos</Link><Link href="/admin/mateando/insumos" className="block rounded-xl px-3 py-3 text-sm font-semibold text-slate-200 hover:bg-white/10">✏️ Editar insumos</Link></div>
              <div><p className="mb-2 px-3 text-xs font-black uppercase tracking-widest text-slate-500">Productos</p><Link href="/admin/mateando/productos" className="block rounded-xl px-3 py-3 text-sm font-semibold text-slate-200 hover:bg-white/10">➕ Crear producto</Link><Link href="/admin/mateando" className="block rounded-xl px-3 py-3 text-sm font-semibold text-slate-200 hover:bg-white/10">🧉 Ver productos</Link></div>
              <div><p className="mb-2 px-3 text-xs font-black uppercase tracking-widest text-slate-500">Ventas</p><Link href="/admin/mateando/ventas" className="block rounded-xl bg-indigo-600 px-3 py-3 text-sm font-bold text-white">💰 Historial y cobros</Link></div>
              <div><p className="mb-2 px-3 text-xs font-black uppercase tracking-widest text-slate-500">Ganancias</p><Link href="/admin/mateando/ganancias" className="block rounded-xl px-3 py-3 text-sm font-semibold text-slate-200 hover:bg-white/10">📊 Cierres semanales</Link></div>
            <div><p className="mb-2 px-3 text-xs font-black uppercase tracking-widest text-slate-500">Socio</p><Link href="/admin/mateando/socio" className="block rounded-xl px-3 py-3 text-sm font-semibold text-slate-200 hover:bg-white/10">🤝 Configurar socio</Link></div>
            </nav>
            <div className="mt-8 border-t border-white/10 pt-5 lg:mt-auto"><Link href="/admin" className="block rounded-xl px-3 py-3 text-sm font-semibold text-slate-400 hover:bg-white/10">← Volver a ComerSyS</Link></div>
          </div>
        </aside>
        <section className="min-w-0 flex-1 px-4 py-6 sm:px-8 lg:px-10 lg:py-10">
          <div className="mx-auto max-w-[1450px] space-y-6">
            <header className="rounded-3xl border border-indigo-400/15 bg-gradient-to-br from-[#111827] via-[#17213a] to-[#201b4b] p-6 sm:p-8">
              <p className="text-xs font-black uppercase tracking-[0.2em] text-indigo-300">Fábrica de mates</p>
              <h1 className="mt-2 text-3xl font-black">💰 Ventas</h1>
              <p className="mt-2 text-sm text-slate-300">Historial, entregas recibidas y saldos pendientes de cobro.</p>
            </header>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-white/10 bg-[#151b26] p-4"><p className="text-xs text-slate-400">Dinero recibido</p><p className="mt-2 text-xl font-black text-emerald-300">{ars(totalCobrado)}</p></div>
              <div className="rounded-2xl border border-white/10 bg-[#151b26] p-4"><p className="text-xs text-slate-400">Saldos por cobrar</p><p className="mt-2 text-xl font-black text-amber-300">{ars(totalPendiente)}</p></div>
              <div className="rounded-2xl border border-white/10 bg-[#151b26] p-4"><p className="text-xs text-slate-400">Ventas pendientes</p><p className="mt-2 text-xl font-black">{cantidadPendiente}</p></div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <input aria-label="Buscar venta por nombre de producto" value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Buscar producto..." className="min-w-0 flex-1 rounded-xl border border-white/15 bg-slate-800 px-4 py-3 text-sm sm:max-w-sm" />
              <select aria-label="Filtrar estado de cobro" value={filtro} onChange={e => setFiltro(e.target.value as Filtro)} className="rounded-xl border border-white/15 bg-slate-800 px-4 py-3 text-sm"><option value="todas">Todas</option><option value="pendientes">Pendientes</option><option value="pagadas">Pagadas</option></select>
              <button type="button" disabled={cargando || guardando} onClick={() => void cargar()} className="rounded-xl border border-white/20 px-4 py-3 text-sm font-bold disabled:opacity-50">↻ Actualizar</button>
            </div>
            {mensaje && <div role="status" className="rounded-xl border border-emerald-500/25 bg-emerald-950/40 p-4 text-sm text-emerald-200">{mensaje}</div>}
            {error && <div role="alert" className="rounded-xl border border-red-500/25 bg-red-950/40 p-4 text-sm text-red-200">{error}</div>}
            {cargando ? <p className="rounded-xl bg-[#151b26] p-8 text-center text-slate-300">Cargando ventas...</p> : filtradas.length === 0 ? <p className="rounded-xl border border-dashed border-white/15 bg-[#151b26] p-10 text-center text-slate-300">No hay ventas para mostrar con estos filtros.</p> : (
              <div className="space-y-3">
                {filtradas.map(v => (
                  <article key={v.id} className="rounded-2xl border border-white/10 bg-[#151b26] p-4 sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="text-lg font-black">{v.nombre_producto}</h2>
                        <p className="mt-1 text-xs text-slate-400">{fecha(v.fecha_venta)} · {v.cantidad} unidad(es) · {v.tipo_venta === "manual" ? "Precio manual" : v.tipo_venta === "mayorista" ? "Mayorista" : "Minorista"}</p>
                        <p className="mt-2 text-xs text-slate-400">Precio unitario: {ars(Number(v.precio_unitario))} · Costo total: {ars(Number(v.costo_total))} · Ganancia bruta: {ars(Number(v.ganancia_bruta))}</p>
                      </div>
                      <span className={`rounded-full px-3 py-1 text-xs font-black ${v.pagada ? "bg-emerald-500/20 text-emerald-200" : "bg-amber-500/20 text-amber-200"}`}>{v.pagada ? "Pagada" : "Pendiente de cobro"}</span>
                    </div>
                    <div className="mt-4 grid grid-cols-1 gap-3 border-t border-white/10 pt-3 text-sm sm:grid-cols-3">
                      <div><p className="text-xs text-slate-400">Total de venta</p><b>{ars(Number(v.total_venta))}</b></div>
                      <div><p className="text-xs text-slate-400">Entregó</p><b className="text-emerald-300">{ars(v.cobrado)}</b></div>
                      <div><p className="text-xs text-slate-400">Saldo pendiente</p><b className="text-amber-300">{ars(v.saldo)}</b></div>
                    </div>
                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      <button type="button" onClick={() => abrir(v.id)} disabled={guardando || !!eliminandoId} className="rounded-xl border border-white/20 px-4 py-2 text-xs font-bold hover:bg-white/10 disabled:opacity-50">{ventaAbierta === v.id ? "Cerrar detalles" : v.pagada ? "Ver entregas" : "Ver entregas / agregar pago"}</button>
                      <button type="button" onClick={() => void eliminarVenta(v)} disabled={guardando || !!eliminandoId} className="rounded-xl border border-red-500/40 px-4 py-2 text-xs font-bold text-red-300 hover:bg-red-500/10 disabled:opacity-50">{eliminandoId === v.id ? "Eliminando..." : "Eliminar venta"}</button>
                    </div>
                    {ventaAbierta === v.id && (
                      <div className="mt-4 rounded-xl border border-white/10 bg-slate-900 p-4">
                        <h3 className="text-sm font-black">Entregas registradas</h3>
                        {v.pagos.length === 0 ? <p className="mt-2 text-xs text-slate-400">Todavía no recibió entregas registradas.</p> : <div className="mt-3 space-y-2">{v.pagos.map((p,i) => <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-white/5 pb-2 text-sm"><div><p>Entrega {i+1} · {fecha(p.fecha_pago)}</p>{p.observaciones && <p className="text-xs text-slate-400">{p.observaciones}</p>}</div><b>{ars(Number(p.monto))}</b></div>)}</div>}
                        {!v.pagada && <form onSubmit={e => void registrarPago(e)} className="mt-5 space-y-3 border-t border-white/10 pt-4">
                          <div><label htmlFor={`monto-${v.id}`} className="mb-2 block text-xs font-semibold">Nueva entrega ($)</label><input id={`monto-${v.id}`} value={monto} onChange={e=>setMonto(e.target.value)} type="number" min="0.01" step="0.01" max={v.saldo} required placeholder={`Hasta ${ars(v.saldo)}`} className="w-full rounded-xl border border-white/15 bg-slate-800 px-4 py-3 text-sm" /></div>
                          <div><label htmlFor={`obs-${v.id}`} className="mb-2 block text-xs font-semibold">Observación (opcional)</label><input id={`obs-${v.id}`} value={observaciones} onChange={e=>setObservaciones(e.target.value)} maxLength={200} placeholder="Ej.: entrega en efectivo" className="w-full rounded-xl border border-white/15 bg-slate-800 px-4 py-3 text-sm" /></div>
                          <button type="submit" disabled={guardando || !valido} className="rounded-xl bg-emerald-600 px-5 py-3 text-sm font-black disabled:opacity-50">{guardando ? "Guardando..." : "Registrar entrega"}</button>
                        </form>}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
            <p className="text-xs leading-5 text-slate-500">Las ganancias del cierre semanal del sábado se calcularán únicamente sobre ventas totalmente cobradas. Ese módulo se implementará después. Las ventas registradas antes del control de entregas figurarán pendientes hasta que registres el cobro real.</p>
          </div>
        </section>
      </div>
    </main>
  );
}
