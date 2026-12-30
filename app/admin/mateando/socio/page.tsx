"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { supabase } from "@/lib/supabase/client";

type Estado = "verificando" | "autorizado" | "denegado" | "error";
type Socio = { id: string; nombre: string; porcentaje: number; activo: boolean; usuario_id: string; created_at: string };

export default function MateandoSocioPage() {
  const [estado, setEstado] = useState<Estado>("verificando");
  const [menuAbierto, setMenuAbierto] = useState(false);
  const [usuarioId, setUsuarioId] = useState("");
  const [socio, setSocio] = useState<Socio | null>(null);
  const [nombre, setNombre] = useState("");
  const [porcentaje, setPorcentaje] = useState("40");
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");

  useEffect(() => {
    let activo = true;
    void (async () => {
      try {
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (!activo) return;
        if (authError || !user) { setEstado("denegado"); return; }
        const { data, error: accesoError } = await supabase.from("mateando_autorizados")
          .select("usuario_id").eq("usuario_id", user.id).maybeSingle();
        if (!activo) return;
        if (accesoError) { setEstado("error"); return; }
        if (!data) { setEstado("denegado"); return; }
        setUsuarioId(user.id);
        setEstado("autorizado");
      } catch {
        if (activo) setEstado("error");
      }
    })();
    return () => { activo = false; };
  }, []);

  const cargar = useCallback(async () => {
    if (!usuarioId) return;
    setCargando(true);
    setError("");
    try {
      const { data, error: consultaError } = await supabase.from("mateando_socios")
        .select("id, nombre, porcentaje, activo, usuario_id, created_at")
        .eq("usuario_id", usuarioId)
        .eq("activo", true)
        .maybeSingle();
      if (consultaError) throw consultaError;
      const actual = (data ?? null) as Socio | null;
      setSocio(actual);
      setNombre(actual?.nombre ?? "");
      setPorcentaje(actual ? String(actual.porcentaje) : "40");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cargar el socio.");
    } finally {
      setCargando(false);
    }
  }, [usuarioId]);

  useEffect(() => { if (estado === "autorizado") void cargar(); }, [estado, cargar]);

  const numero = Number(porcentaje.replace(",", "."));
  const porcentajeValido = porcentaje.trim() !== "" && Number.isFinite(numero) && numero >= 0 && numero <= 100 && Math.abs(numero * 100 - Math.round(numero * 100)) < 0.000001;
  const nombreValido = nombre.trim().length > 0 && nombre.trim().length <= 120;
  const sinCambios = !!socio && socio.nombre === nombre.trim() && Number(socio.porcentaje) === numero;
  const puedeGuardar = nombreValido && porcentajeValido && !guardando && !cargando && !sinCambios;
  const partePropia = useMemo(() => porcentajeValido ? 100 - numero : null, [numero, porcentajeValido]);

  const guardar = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!puedeGuardar || !usuarioId) return;
    setGuardando(true);
    setError("");
    setMensaje("");
    try {
      if (socio) {
        const { error: actualizarError } = await supabase.from("mateando_socios")
          .update({ nombre: nombre.trim(), porcentaje: numero, updated_at: new Date().toISOString() })
          .eq("id", socio.id).eq("usuario_id", usuarioId).eq("activo", true);
        if (actualizarError) throw actualizarError;
      } else {
        const { error: crearError } = await supabase.from("mateando_socios")
          .insert({ nombre: nombre.trim(), porcentaje: numero, usuario_id: usuarioId, activo: true });
        if (crearError) throw crearError;
      }
      await cargar();
      setMensaje(socio ? "Datos del socio actualizados correctamente." : "Socio registrado correctamente.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudieron guardar los datos del socio.");
    } finally { setGuardando(false); }
  };

  if (estado !== "autorizado") {
    return <main className="flex min-h-screen items-center justify-center bg-[#080b11] p-5 text-slate-100"><section className="max-w-lg rounded-3xl border border-white/10 bg-[#151b26] p-8 text-center"><h1 className="text-2xl font-black">{estado === "verificando" ? "Verificando acceso a Mateando..." : estado === "error" ? "No se pudo verificar tu acceso" : "Acceso restringido"}</h1><p className="mt-3 text-sm text-slate-400">{estado === "verificando" ? "Comprobando los permisos de tu cuenta." : "Este módulo solo está disponible para usuarios autorizados."}</p>{estado !== "verificando" && <Link href="/admin" className="mt-5 inline-block rounded-xl bg-indigo-600 px-5 py-3 font-bold">Volver a ComerSyS</Link>}</section></main>;
  }

  return <main className="min-h-screen bg-[#080b11] text-slate-100">
    <div className="mx-auto flex min-h-screen w-full max-w-[1900px] flex-col lg:flex-row">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 lg:hidden"><span className="text-lg font-black">🧉 Mateando</span><button type="button" onClick={() => setMenuAbierto(v => !v)} aria-expanded={menuAbierto} className="rounded-xl border border-white/15 px-4 py-2 text-sm font-bold">{menuAbierto ? "Cerrar menú" : "☰ Menú"}</button></div>
      <aside className={`${menuAbierto ? "block" : "hidden"} w-full shrink-0 border-b border-white/10 bg-[#10151f] lg:sticky lg:top-0 lg:block lg:h-screen lg:w-[260px] lg:overflow-y-auto lg:border-b-0 lg:border-r`}>
        <div className="flex min-h-full flex-col px-4 py-6"><div className="mb-8 hidden lg:block"><p className="text-2xl font-black">🧉 Mateando</p><p className="mt-1 text-xs text-slate-400">Gestión de fabricación</p></div>
          <nav className="space-y-5" aria-label="Navegación de Mateando">
            <Link href="/admin/mateando" className="block rounded-xl px-3 py-3 text-sm font-bold text-slate-200 hover:bg-white/10">🏠 Inicio</Link>
            <div><p className="mb-2 px-3 text-xs font-black uppercase tracking-widest text-slate-500">Insumos Brutos</p><Link href="/admin/mateando/insumos-brutos" className="block rounded-xl px-3 py-3 text-sm font-semibold text-slate-200 hover:bg-white/10">📦 Registrar y consultar compras</Link></div>
            <div><p className="mb-2 px-3 text-xs font-black uppercase tracking-widest text-slate-500">Insumos</p><Link href="/admin/mateando/insumos" className="block rounded-xl px-3 py-3 text-sm font-semibold text-slate-200 hover:bg-white/10">➕ Cargar insumos</Link><Link href="/admin/mateando/insumos" className="block rounded-xl px-3 py-3 text-sm font-semibold text-slate-200 hover:bg-white/10">✏️ Editar insumos</Link></div>
            <div><p className="mb-2 px-3 text-xs font-black uppercase tracking-widest text-slate-500">Productos</p><Link href="/admin/mateando/productos" className="block rounded-xl px-3 py-3 text-sm font-semibold text-slate-200 hover:bg-white/10">➕ Crear producto</Link><Link href="/admin/mateando" className="block rounded-xl px-3 py-3 text-sm font-semibold text-slate-200 hover:bg-white/10">🧉 Ver productos</Link></div>
            <div><p className="mb-2 px-3 text-xs font-black uppercase tracking-widest text-slate-500">Ventas</p><Link href="/admin/mateando/ventas" className="block rounded-xl px-3 py-3 text-sm font-semibold text-slate-200 hover:bg-white/10">💰 Historial y cobros</Link></div>
            <div><p className="mb-2 px-3 text-xs font-black uppercase tracking-widest text-slate-500">Ganancias</p><Link href="/admin/mateando/ganancias" className="block rounded-xl px-3 py-3 text-sm font-semibold text-slate-200 hover:bg-white/10">📊 Cierres semanales</Link></div>
            <div><p className="mb-2 px-3 text-xs font-black uppercase tracking-widest text-slate-500">Socio</p><Link href="/admin/mateando/socio" className="block rounded-xl bg-indigo-600 px-3 py-3 text-sm font-bold text-white">🤝 Configurar socio</Link></div>
          </nav><div className="mt-8 border-t border-white/10 pt-5 lg:mt-auto"><Link href="/admin" className="block rounded-xl px-3 py-3 text-sm font-semibold text-slate-400 hover:bg-white/10">← Volver a ComerSyS</Link></div>
        </div>
      </aside>
      <section className="min-w-0 flex-1 px-4 py-6 sm:px-8 lg:px-10 lg:py-10"><div className="mx-auto max-w-[1450px] space-y-6">
        <header className="rounded-3xl border border-indigo-400/15 bg-gradient-to-br from-[#111827] via-[#17213a] to-[#201b4b] p-6 sm:p-8"><p className="text-xs font-black uppercase tracking-[0.2em] text-indigo-300">Fábrica de mates</p><h1 className="mt-2 text-3xl font-black">🤝 Socio</h1><p className="mt-2 text-sm text-slate-300">Configurá el nombre y porcentaje de participación de tu socio.</p></header>
        {mensaje && <div role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-950/40 p-4 text-sm text-emerald-200">{mensaje}</div>}
        {error && <div role="alert" className="rounded-xl border border-red-500/30 bg-red-950/40 p-4 text-sm text-red-200">{error}</div>}
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(260px,0.8fr)]">
          <form onSubmit={e => void guardar(e)} className="space-y-5 rounded-2xl border border-white/10 bg-[#151b26] p-5 sm:p-7">
            <div><h2 className="text-xl font-black">{socio ? "Editar socio actual" : "Registrar socio"}</h2><p className="mt-2 text-sm text-slate-400">Estos datos se usarán para los próximos cierres semanales.</p></div>
            {cargando ? <p className="text-sm text-slate-400">Cargando socio...</p> : <>
              <div><label htmlFor="nombre-socio" className="mb-2 block text-sm font-semibold">Nombre del socio</label><input id="nombre-socio" required maxLength={120} value={nombre} onChange={e => setNombre(e.target.value)} placeholder="Escribí su nombre" className="w-full rounded-xl border border-white/20 bg-slate-800 px-4 py-3 text-sm outline-none focus:border-indigo-400" /></div>
              <div><label htmlFor="porcentaje-socio" className="mb-2 block text-sm font-semibold">Porcentaje del socio (%)</label><div className="flex items-center gap-3"><input id="porcentaje-socio" required type="number" min="0" max="100" step="0.01" value={porcentaje} onChange={e => setPorcentaje(e.target.value)} className="w-full rounded-xl border border-white/20 bg-slate-800 px-4 py-3 text-sm outline-none focus:border-indigo-400" /><span className="text-sm text-slate-400">%</span></div><p className="mt-2 text-xs text-slate-400">Podés cambiar este valor cuando lo necesites. Por defecto: 40 %.</p></div>
              <button type="submit" disabled={!puedeGuardar} className="rounded-xl bg-indigo-600 px-6 py-3 text-sm font-black text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50">{guardando ? "Guardando..." : socio ? "Guardar cambios" : "Guardar socio"}</button>
            </>}
          </form>
          <div className="space-y-4"><section className="rounded-2xl border border-white/10 bg-[#151b26] p-5 sm:p-7"><h2 className="text-lg font-black">Distribución prevista</h2><div className="mt-5 space-y-3 text-sm"><div className="flex justify-between gap-3"><span className="text-slate-400">Participación del socio</span><strong>{porcentajeValido ? `${numero.toLocaleString("es-AR")} %` : "—"}</strong></div><div className="flex justify-between gap-3"><span className="text-slate-400">Tu participación restante</span><strong>{partePropia === null ? "—" : `${partePropia.toLocaleString("es-AR")} %`}</strong></div></div><p className="mt-5 text-xs leading-6 text-slate-400">Estos porcentajes son la base del reparto, antes de definir cómo aplicar la reserva del 10 % para luz y otros gastos.</p></section><section className="rounded-2xl border border-white/10 bg-[#151b26] p-5"><h3 className="font-black">Liquidaciones de los sábados</h3><p className="mt-2 text-sm leading-6 text-slate-400">En el próximo módulo Ganancias se tomarán solamente las ventas totalmente cobradas. Cada cierre guardará el nombre y porcentaje utilizados para que los cambios posteriores no alteren liquidaciones cerradas.</p></section></div>
        </div>

        <section className="rounded-2xl border border-white/10 bg-[#151b26] p-5 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="text-xl font-black">Cuenta corriente del socio</h2><p className="mt-2 text-sm text-slate-400">Detalle de cierres, entregas y saldo pendiente.</p></div>
            <Link href="/admin/mateando/ganancias" className="rounded-xl border border-white/20 px-4 py-2 text-sm font-bold hover:bg-white/10">Ver liquidaciones →</Link>
          </div>
          <p className="mt-4 text-sm text-slate-400">Las deudas y los pagos reales se consultan desde Ganancias. Solo las ventas totalmente cobradas entran en cierres definitivos; las ventas pendientes no generan deuda al socio.</p>
        </section>
      </div></section>
    </div>
  </main>;
}
