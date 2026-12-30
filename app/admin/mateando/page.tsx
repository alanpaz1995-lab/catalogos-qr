"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { supabase } from "@/lib/supabase/client";

type EstadoAcceso = "verificando" | "autorizado" | "denegado" | "error";
type Seccion = "inicio" | "productos";
type TipoVenta = "minorista" | "mayorista" | "manual";

type ProductoDB = {
  id: string;
  nombre: string;
  foto_path: string | null;
  precio_mayorista: number;
  precio_minorista: number;
  created_at: string;
};
type InsumoProductoDB = {
  producto_id: string;
  cantidad: number;
  costo_unitario: number;
};
type ProductoVista = ProductoDB & {
  costo: number;
  cantidadInsumos: number;
  fotoUrl: string | null;
};

const BUCKET_FOTOS = "mateando-productos";
const formatoARS = (valor: number) =>
  new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format(valor);

export default function MateandoPage() {
  const [estado, setEstado] = useState<EstadoAcceso>("verificando");
  const [seccion, setSeccion] = useState<Seccion>("inicio");
  const [menuAbierto, setMenuAbierto] = useState(false);
  const [productos, setProductos] = useState<ProductoVista[]>([]);
  const [cargandoProductos, setCargandoProductos] = useState(false);
  const [errorProductos, setErrorProductos] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [productoVenta, setProductoVenta] = useState<ProductoVista | null>(null);
  const [tipoVenta, setTipoVenta] = useState<TipoVenta>("minorista");
  const [cantidadVenta, setCantidadVenta] = useState("1");
  const [precioManual, setPrecioManual] = useState("");
  const [pagadoTotal, setPagadoTotal] = useState(false);
  const [montoEntregado, setMontoEntregado] = useState("");
  const [guardandoVenta, setGuardandoVenta] = useState(false);
  const [errorVenta, setErrorVenta] = useState("");
  const [mensajeVenta, setMensajeVenta] = useState("");

  useEffect(() => {
    let activo = true;

    async function comprobarAcceso() {
      try {
        const { data: usuario, error: errorUsuario } = await supabase.auth.getUser();
        if (errorUsuario || !usuario.user) {
          if (activo) setEstado("denegado");
          return;
        }

        // La tabla tiene RLS: cada usuario consulta solamente su propia autorización.
        const { data, error } = await supabase
          .from("mateando_autorizados")
          .select("usuario_id")
          .eq("usuario_id", usuario.user.id)
          .maybeSingle();

        if (!activo) return;
        if (error) {
          console.error("No se pudo verificar el acceso a Mateando:", error.message);
          setEstado("error");
          return;
        }
        setEstado(data ? "autorizado" : "denegado");
      } catch (error) {
        console.error("Error verificando acceso a Mateando:", error);
        if (activo) setEstado("error");
      }
    }

    void comprobarAcceso();
    return () => { activo = false; };
  }, []);

  const cargarProductos = useCallback(async () => {
    setCargandoProductos(true);
    setErrorProductos("");
    try {
      // Solo lectura. Las tablas y Storage están protegidos con RLS.
      const { data: productosData, error: errorCabeceras } = await supabase
        .from("mateando_productos")
        .select("id, nombre, foto_path, precio_mayorista, precio_minorista, created_at")
        .order("created_at", { ascending: false });
      if (errorCabeceras) throw errorCabeceras;

      const cabeceras = (productosData ?? []) as ProductoDB[];
      if (cabeceras.length === 0) {
        setProductos([]);
        return;
      }

      const { data: detallesData, error: errorDetalles } = await supabase
        .from("mateando_producto_insumos")
        .select("producto_id, cantidad, costo_unitario")
        .in("producto_id", cabeceras.map((producto) => producto.id));
      if (errorDetalles) throw errorDetalles;

      const resumen = new Map<string, { costo: number; cantidad: number }>();
      for (const detalle of (detallesData ?? []) as InsumoProductoDB[]) {
        const previo = resumen.get(detalle.producto_id) ?? { costo: 0, cantidad: 0 };
        previo.costo += Number(detalle.cantidad) * Number(detalle.costo_unitario);
        previo.cantidad += 1;
        resumen.set(detalle.producto_id, previo);
      }

      // El bucket es privado: se usan URLs temporales, nunca públicas.
      const fotos = await Promise.all(cabeceras.map(async (producto) => {
        if (!producto.foto_path) return null;
        const { data, error } = await supabase.storage
          .from(BUCKET_FOTOS)
          .createSignedUrl(producto.foto_path, 3600);
        if (error) {
          console.warn("No se pudo obtener una foto de Mateando:", error.message);
          return null;
        }
        return data?.signedUrl ?? null;
      }));

      setProductos(cabeceras.map((producto, indice) => ({
        ...producto,
        costo: resumen.get(producto.id)?.costo ?? 0,
        cantidadInsumos: resumen.get(producto.id)?.cantidad ?? 0,
        fotoUrl: fotos[indice],
      })));
    } catch (error) {
      console.error("Error cargando productos de Mateando:", error);
      setErrorProductos(error instanceof Error ? error.message : "No se pudieron cargar los productos.");
    } finally {
      setCargandoProductos(false);
    }
  }, []);

  useEffect(() => {
    if (estado === "autorizado") void cargarProductos();
  }, [estado, cargarProductos]);

  const productosFiltrados = useMemo(() => {
    const termino = busqueda.trim().toLocaleLowerCase("es-AR");
    return productos.filter((producto) => producto.nombre.toLocaleLowerCase("es-AR").includes(termino));
  }, [productos, busqueda]);

  const cambiarSeccion = (nueva: Seccion) => {
    setSeccion(nueva);
    setMenuAbierto(false);
  };

  const abrirVenta = (producto: ProductoVista) => {
    setProductoVenta(producto);
    setTipoVenta("minorista");
    setCantidadVenta("1");
    setPrecioManual("");
    setPagadoTotal(false);
    setMontoEntregado("");
    setErrorVenta("");
    setMensajeVenta("");
  };

  const cerrarVenta = () => {
    if (guardandoVenta) return;
    setProductoVenta(null);
    setErrorVenta("");
  };

  const cantidadNumero = Number(cantidadVenta);
  const precioVentaActual = productoVenta
    ? tipoVenta === "minorista"
      ? Number(productoVenta.precio_minorista)
      : tipoVenta === "mayorista"
        ? Number(productoVenta.precio_mayorista)
        : precioManual.trim() === "" ? NaN : Number(precioManual)
    : 0;
  const cantidadValida = Number.isSafeInteger(cantidadNumero) && cantidadNumero > 0;
  const precioValido = Number.isFinite(precioVentaActual) && precioVentaActual >= 0 &&
    Math.round(precioVentaActual * 100) === precioVentaActual * 100;
  const totalVenta = cantidadValida && precioValido ? Number((cantidadNumero * precioVentaActual).toFixed(2)) : NaN;
  const entregadoNumero = montoEntregado.trim() === "" ? 0 : Number(montoEntregado);
  const entregadoActual = pagadoTotal ? totalVenta : entregadoNumero;
  const entregaValida = Number.isFinite(entregadoActual) && entregadoActual >= 0 &&
    entregadoActual <= totalVenta && Math.round(entregadoActual * 100) === entregadoActual * 100;
  const saldoPendiente = entregaValida ? Number((totalVenta - entregadoActual).toFixed(2)) : NaN;

  async function registrarVenta(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!productoVenta || guardandoVenta) return;
    if (!cantidadValida || !precioValido || !entregaValida) {
      setErrorVenta("Revisá la cantidad, el precio y el monto entregado. La entrega no puede superar el total.");
      return;
    }

    setGuardandoVenta(true);
    setErrorVenta("");
    try {
      // Primer paso: crear la venta con sus valores históricos.
      const { data, error } = await supabase.from("mateando_ventas").insert({
        producto_id: productoVenta.id,
        nombre_producto: productoVenta.nombre,
        tipo_venta: tipoVenta,
        cantidad: cantidadNumero,
        precio_unitario: precioVentaActual,
        costo_unitario: Number(productoVenta.costo.toFixed(2)),
      }).select("id").single();
      if (error) throw error;
      if (!data?.id) throw new Error("La venta se creó, pero no se pudo recuperar su identificador. Revisá el historial antes de repetirla.");

      // Segundo paso: registrar la primera entrega usando la validación de Supabase.
      // Si la entrega es cero, se guarda la venta pendiente sin generar un pago ficticio.
      if (entregadoActual > 0) {
        const { error: errorPago } = await supabase.rpc("mateando_registrar_pago", {
          p_venta_id: data.id,
          p_monto: entregadoActual,
          p_observaciones: "Entrega al registrar la venta",
        });
        if (errorPago) {
          // No reintentar automáticamente: la venta ya existe y no debemos duplicarla.
          setProductoVenta(null);
          setMensajeVenta("");
          setErrorVenta("");
          alert(`La venta se registró, pero NO se pudo guardar la entrega de ${formatoARS(entregadoActual)}: ${errorPago.message}. No vuelvas a confirmar esta venta: debemos corregir el cobro desde el historial de Ventas.`);
          return;
        }
      }

      const estadoCobro = saldoPendiente === 0 ? "Pagada totalmente" : `Pendiente: ${formatoARS(saldoPendiente)}`;
      setMensajeVenta(`Venta registrada: ${cantidadNumero} × ${productoVenta.nombre}, total ${formatoARS(totalVenta)}. Entregado: ${formatoARS(entregadoActual)}. ${estadoCobro}.`);
      setProductoVenta(null);
    } catch (error) {
      console.error("No se pudo registrar la venta de Mateando:", error);
      setErrorVenta(error instanceof Error ? error.message : "No se pudo registrar la venta.");
    } finally {
      setGuardandoVenta(false);
    }
  }

  if (estado !== "autorizado") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 text-slate-900">
        <section className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-2xl font-black">
            {estado === "verificando"
              ? "Verificando acceso a Mateando..."
              : estado === "error"
                ? "No se pudo verificar tu acceso"
                : "Acceso restringido"}
          </h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            {estado === "verificando"
              ? "Estamos comprobando los permisos de tu cuenta."
              : estado === "error"
                ? "Revisá tu conexión e intentá nuevamente."
                : "Este módulo es privado y tu cuenta no tiene autorización para ingresar."}
          </p>
          {estado !== "verificando" && (
            <Link href="/admin" className="mt-6 inline-block rounded-xl bg-indigo-700 px-5 py-3 font-bold text-white hover:bg-indigo-800">
              Volver al panel de ComerSyS
            </Link>
          )}
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#080b11] text-slate-100">
      <div className="mx-auto flex min-h-screen w-full max-w-[1900px] flex-col lg:flex-row">
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 lg:hidden">
          <span className="text-lg font-black">🧉 Mateando</span>
          <button
            type="button"
            onClick={() => setMenuAbierto((actual) => !actual)}
            aria-expanded={menuAbierto}
            aria-controls="menu-mateando"
            className="rounded-xl border border-white/15 bg-white/10 px-4 py-2 text-sm font-bold"
          >
            {menuAbierto ? "Cerrar menú" : "☰ Menú"}
          </button>
        </div>

        <aside
          id="menu-mateando"
          className={`${menuAbierto ? "block" : "hidden"} w-full shrink-0 border-b border-white/10 bg-[#10151f] lg:sticky lg:top-0 lg:block lg:h-screen lg:w-[260px] lg:overflow-y-auto lg:border-b-0 lg:border-r`}
        >
          <div className="flex min-h-full flex-col px-4 py-6">
            <div className="mb-8 hidden lg:block">
              <p className="text-2xl font-black">🧉 Mateando</p>
              <p className="mt-1 text-xs text-slate-400">Gestión de fabricación</p>
            </div>

            <nav aria-label="Navegación de Mateando" className="space-y-6">
              <div>
                <button
                  type="button"
                  onClick={() => cambiarSeccion("inicio")}
                  className={`w-full rounded-xl px-3 py-3 text-left text-sm font-bold transition ${seccion === "inicio" ? "bg-indigo-600 text-white" : "text-slate-300 hover:bg-white/10"}`}
                >
                  🏠 Inicio
                </button>
              </div>

              <div>
                <p className="mb-2 px-3 text-xs font-black uppercase tracking-widest text-slate-500">Insumos Brutos</p>
                <Link href="/admin/mateando/insumos-brutos" className="block rounded-xl px-3 py-3 text-sm font-semibold text-slate-200 transition hover:bg-white/10">
                  📦 Registrar y consultar compras
                </Link>
              </div>

              <div>
                <p className="mb-2 px-3 text-xs font-black uppercase tracking-widest text-slate-500">Insumos</p>
                <div className="space-y-1">
                  <Link href="/admin/mateando/insumos" className="block rounded-xl px-3 py-3 text-sm font-semibold text-slate-200 transition hover:bg-white/10">
                    ➕ Cargar insumos
                  </Link>
                  <Link href="/admin/mateando/insumos" className="block rounded-xl px-3 py-3 text-sm font-semibold text-slate-200 transition hover:bg-white/10">
                    ✏️ Editar insumos
                  </Link>
                </div>
              </div>

              <div>
                <p className="mb-2 px-3 text-xs font-black uppercase tracking-widest text-slate-500">Productos</p>
                <div className="space-y-1">
                  <Link href="/admin/mateando/productos" className="block rounded-xl px-3 py-3 text-sm font-semibold text-slate-200 transition hover:bg-white/10">
                    ➕ Crear producto
                  </Link>
                  <button
                    type="button"
                    onClick={() => cambiarSeccion("productos")}
                    className={`block w-full rounded-xl px-3 py-3 text-left text-sm font-semibold transition ${seccion === "productos" ? "bg-indigo-600 text-white" : "text-slate-200 hover:bg-white/10"}`}
                  >
                    🧉 Ver productos
                  </button>
                </div>
              </div>
              <div>
                <p className="mb-2 px-3 text-xs font-black uppercase tracking-widest text-slate-500">Ventas</p>
                <Link href="/admin/mateando/ventas" className="block rounded-xl px-3 py-3 text-sm font-semibold text-slate-200 transition hover:bg-white/10">
                  💰 Historial y cobros
                </Link>
              </div>
              <div><p className="mb-2 px-3 text-xs font-black uppercase tracking-widest text-slate-500">Ganancias</p><Link href="/admin/mateando/ganancias" className="block rounded-xl px-3 py-3 text-sm font-semibold text-slate-200 hover:bg-white/10">📊 Cierres semanales</Link></div>
              <div>
                <p className="mb-2 px-3 text-xs font-black uppercase tracking-widest text-slate-500">Socio</p>
                <Link href="/admin/mateando/socio" className="block rounded-xl px-3 py-3 text-sm font-semibold text-slate-200 transition hover:bg-white/10">🤝 Configurar socio</Link>
              </div>
            </nav>

            <div className="mt-8 border-t border-white/10 pt-5 lg:mt-auto">
              <Link href="/admin" className="block rounded-xl px-3 py-3 text-sm font-semibold text-slate-400 transition hover:bg-white/10 hover:text-white">
                ← Volver a ComerSyS
              </Link>
            </div>
          </div>
        </aside>

        <section className="min-w-0 flex-1 px-4 py-6 sm:px-8 lg:px-10 lg:py-10">
          <div className="mx-auto max-w-[1450px] space-y-8">
            <header className="rounded-3xl border border-indigo-400/15 bg-gradient-to-br from-[#111827] via-[#17213a] to-[#201b4b] p-6 shadow-xl sm:p-8">
              <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-indigo-300">Fábrica de mates</p>
              <h1 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">
                {seccion === "productos" ? "Productos" : "Panel de Mateando"}
              </h1>
              <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-300">
                {seccion === "productos"
                  ? "Consultá los modelos de mates creados con sus insumos y costos."
                  : "Tus modelos de mates y costos de fabricación, todo en un mismo lugar."}
              </p>
            </header>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-black sm:text-2xl">Productos cargados</h2>
                <p className="mt-1 text-sm text-slate-400">Modelos de mate y costos de fabricación</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-300">
                  {productos.length} producto(s)
                </span>
                <button type="button" onClick={() => void cargarProductos()} disabled={cargandoProductos} className="rounded-xl border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10 disabled:opacity-50">
                  {cargandoProductos ? "Actualizando..." : "↻ Actualizar"}
                </button>
                <Link href="/admin/mateando/productos" className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-500">
                  ➕ Crear producto
                </Link>
              </div>
            </div>

            <input
              aria-label="Buscar productos de Mateando"
              value={busqueda}
              onChange={(event) => setBusqueda(event.target.value)}
              placeholder="Buscar producto por nombre..."
              className="w-full rounded-xl border border-white/15 bg-[#121821] px-4 py-3 text-sm text-white outline-none placeholder:text-slate-500 focus:border-indigo-400 sm:max-w-sm"
            />

            {mensajeVenta && (
              <div role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-950/40 p-4 text-sm text-emerald-200">
                {mensajeVenta}
              </div>
            )}

            {errorProductos && (
              <p role="alert" className="rounded-xl border border-red-500/30 bg-red-950/40 p-4 text-sm text-red-200">
                No se pudieron cargar los productos: {errorProductos}
              </p>
            )}

            {cargandoProductos ? (
              <div className="rounded-3xl border border-white/10 bg-[#121821] p-10 text-center text-slate-300">Cargando productos...</div>
            ) : productosFiltrados.length === 0 ? (
              <div className="flex min-h-[300px] flex-col items-center justify-center rounded-3xl border border-dashed border-white/20 bg-[#121821] px-6 py-12 text-center">
                <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-3xl bg-indigo-500/10 text-4xl">🧉</div>
                <h3 className="text-xl font-black">{productos.length === 0 ? "Todavía no hay productos para mostrar" : "No encontramos productos con ese nombre"}</h3>
                <p className="mt-3 max-w-lg text-sm leading-7 text-slate-400">{productos.length === 0 ? "Creá el primer mate en Productos y aparecerá acá con sus costos y precios." : "Probá con otra búsqueda."}</p>
                {productos.length === 0 && <Link href="/admin/mateando/productos" className="mt-6 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white hover:bg-indigo-500">Crear producto</Link>}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                {productosFiltrados.map((producto) => (
                  <article key={producto.id} className="min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-[#121821]">
                    <div className="flex h-36 items-center justify-center bg-slate-900">
                      {producto.fotoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={producto.fotoUrl} alt={producto.nombre} className="h-full w-full object-contain p-2" />
                      ) : (
                        <span className="text-5xl">🧉</span>
                      )}
                    </div>
                    <div className="space-y-2 p-3 sm:p-4">
                      <h3 className="break-words text-sm font-black sm:text-base">{producto.nombre}</h3>
                      <p className="text-xs text-slate-300">Costo de insumos: <b>{formatoARS(producto.costo)}</b></p>
                      <p className="text-xs text-slate-300">Mayorista: {formatoARS(Number(producto.precio_mayorista))}</p>
                      <p className="text-xs text-slate-300">Minorista: {formatoARS(Number(producto.precio_minorista))}</p>
                      <p className="text-xs text-slate-400">{producto.cantidadInsumos} insumo(s)</p>
                      <div className="flex flex-wrap gap-2">
                        <Link href="/admin/mateando/productos" className="inline-flex rounded-lg border border-white/20 px-3 py-2 text-xs font-semibold text-white hover:bg-white/10">
                          Ver / editar
                        </Link>
                        <button type="button" onClick={() => abrirVenta(producto)} className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25">
                          ✓ Vendido
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {productoVenta && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/80 p-4" role="presentation" onMouseDown={(evento) => { if (evento.target === evento.currentTarget) cerrarVenta(); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="titulo-venta-mateando" className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#151b26] p-5 shadow-2xl sm:p-6">
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h2 id="titulo-venta-mateando" className="text-xl font-black">Registrar venta</h2>
                <p className="mt-1 text-sm text-slate-300">{productoVenta.nombre}</p>
              </div>
              <button type="button" disabled={guardandoVenta} onClick={cerrarVenta} aria-label="Cerrar registro de venta" className="rounded-lg border border-white/20 px-3 py-2 text-sm disabled:opacity-50">✕</button>
            </div>
            <form onSubmit={(evento) => void registrarVenta(evento)} className="space-y-5">
              <div>
                <label htmlFor="mateando-cantidad-venta" className="mb-2 block text-sm font-semibold">Cantidad vendida</label>
                <input id="mateando-cantidad-venta" type="number" min="1" step="1" required value={cantidadVenta} onChange={(evento) => setCantidadVenta(evento.target.value)} className="w-full rounded-xl border border-white/20 bg-slate-800 px-4 py-3 outline-none focus:border-emerald-400" />
              </div>
              <fieldset className="space-y-2">
                <legend className="mb-2 text-sm font-semibold">Tipo de venta</legend>
                {(["minorista", "mayorista", "manual"] as TipoVenta[]).map((tipo) => (
                  <label key={tipo} className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-3 text-sm ${tipoVenta === tipo ? "border-emerald-400 bg-emerald-500/10" : "border-white/15 bg-slate-900"}`}>
                    <span className="flex items-center gap-2"><input type="radio" name="tipo-venta" checked={tipoVenta === tipo} onChange={() => setTipoVenta(tipo)} />{tipo === "minorista" ? "Minorista" : tipo === "mayorista" ? "Mayorista" : "Manual (precio especial)"}</span>
                    <span className="text-xs text-slate-300">{tipo === "minorista" ? formatoARS(Number(productoVenta.precio_minorista)) : tipo === "mayorista" ? formatoARS(Number(productoVenta.precio_mayorista)) : "A definir"}</span>
                  </label>
                ))}
              </fieldset>
              {tipoVenta === "manual" && (
                <div>
                  <label htmlFor="mateando-precio-manual" className="mb-2 block text-sm font-semibold">Precio especial por unidad ($)</label>
                  <input id="mateando-precio-manual" type="number" min="0" step="0.01" required value={precioManual} onChange={(evento) => setPrecioManual(evento.target.value)} placeholder="Ingresá el precio cobrado" className="w-full rounded-xl border border-white/20 bg-slate-800 px-4 py-3 outline-none focus:border-emerald-400" />
                </div>
              )}
              <div className="space-y-2 rounded-xl border border-white/10 bg-slate-900 p-4 text-sm">
                <div className="flex justify-between gap-3"><span className="text-slate-400">Precio por unidad</span><strong>{precioValido ? formatoARS(precioVentaActual) : "—"}</strong></div>
                <div className="flex justify-between gap-3"><span className="text-slate-400">Total de la venta</span><strong>{Number.isFinite(totalVenta) ? formatoARS(totalVenta) : "—"}</strong></div>
                <div className="flex justify-between gap-3"><span className="text-slate-400">Costo de fabricación</span><strong>{cantidadValida ? formatoARS(cantidadNumero * productoVenta.costo) : "—"}</strong></div>
                <div className="flex justify-between gap-3 border-t border-white/10 pt-3"><span className="font-bold">Ganancia bruta</span><strong className="text-emerald-300">{cantidadValida && precioValido ? formatoARS(cantidadNumero * (precioVentaActual - productoVenta.costo)) : "—"}</strong></div>
              </div>
              <div className="space-y-3 rounded-xl border border-emerald-500/20 bg-emerald-950/15 p-4">
                <h3 className="text-sm font-black">Estado del cobro</h3>
                <label className="flex cursor-pointer items-center gap-3 text-sm font-semibold">
                  <input type="checkbox" checked={pagadoTotal} onChange={(evento) => setPagadoTotal(evento.target.checked)} className="h-4 w-4 accent-emerald-500" />
                  Pagado totalmente
                </label>
                {!pagadoTotal && (
                  <div>
                    <label htmlFor="mateando-monto-entregado" className="mb-2 block text-sm font-semibold">Entregó — monto recibido ($)</label>
                    <input id="mateando-monto-entregado" type="number" min="0" step="0.01" max={Number.isFinite(totalVenta) ? totalVenta : undefined} value={montoEntregado} onChange={(evento) => setMontoEntregado(evento.target.value)} placeholder="Ej.: 3000 (vacío = no entregó)" className="w-full rounded-xl border border-white/20 bg-slate-800 px-4 py-3 outline-none focus:border-emerald-400" />
                  </div>
                )}
                <div className="space-y-2 border-t border-white/10 pt-3 text-sm">
                  <div className="flex justify-between gap-2"><span className="text-slate-400">Total de venta</span><b>{Number.isFinite(totalVenta) ? formatoARS(totalVenta) : "—"}</b></div>
                  <div className="flex justify-between gap-2"><span className="text-slate-400">Entregó</span><b>{entregaValida ? formatoARS(entregadoActual) : "—"}</b></div>
                  <div className="flex justify-between gap-2"><span className="text-slate-400">Saldo pendiente</span><b>{entregaValida ? formatoARS(saldoPendiente) : "—"}</b></div>
                  <div className="flex items-center justify-between gap-2 pt-1"><span className="text-slate-400">Estado</span><span className={`rounded-full px-3 py-1 text-xs font-bold ${entregaValida && saldoPendiente === 0 ? "bg-emerald-500/20 text-emerald-200" : "bg-amber-500/20 text-amber-200"}`}>{entregaValida && saldoPendiente === 0 ? "Pagado" : "Pendiente de cobro"}</span></div>
                </div>
                <p className="text-xs leading-5 text-slate-400">Cada entrega queda registrada por separado. Los pagos posteriores se agregarán desde Ventas.</p>
              </div>
              {errorVenta && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-950/40 p-3 text-sm text-red-200">{errorVenta}</p>}
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" disabled={guardandoVenta} onClick={cerrarVenta} className="rounded-xl border border-white/20 px-4 py-3 text-sm font-bold disabled:opacity-50">Cancelar</button>
                <button type="submit" disabled={guardandoVenta || !cantidadValida || !precioValido || !entregaValida} className="rounded-xl bg-emerald-600 px-5 py-3 text-sm font-black text-white hover:bg-emerald-500 disabled:opacity-50">{guardandoVenta ? "Guardando..." : "Confirmar venta"}</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}
