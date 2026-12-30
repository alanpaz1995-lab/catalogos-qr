"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase/client";

type Insumo = {
  id: string;
  nombre: string;
  costo_por_mate: number;
};

type Producto = {
  id: string;
  nombre: string;
  foto_path: string | null;
  precio_mayorista: number;
  precio_minorista: number;
  created_at: string;
};

type LineaGuardada = {
  id: string;
  producto_id: string;
  insumo_id: string | null;
  nombre_insumo: string;
  cantidad: number;
  costo_unitario: number;
};

type LineaEditor = {
  clave: string;
  insumo_id: string;
  nombre: string;
  cantidad: string;
  costo_unitario: number;
};

type ProductoListado = Producto & {
  lineas: LineaGuardada[];
  costo: number;
  foto: string | null;
};

type EstadoAcceso = "verificando" | "autorizado" | "denegado" | "error";

const formatoARS = (valor: number) =>
  new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format(valor);

const numero = (texto: string) => Number(texto.replace(",", "."));
const crearClave = () => crypto.randomUUID();
const BUCKET = "mateando-productos";

export default function MateandoProductosPage() {
  const [estadoAcceso, setEstadoAcceso] = useState<EstadoAcceso>("verificando");
  const [insumos, setInsumos] = useState<Insumo[]>([]);
  const [productos, setProductos] = useState<ProductoListado[]>([]);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [editorAbierto, setEditorAbierto] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [nombre, setNombre] = useState("");
  const [precioMayorista, setPrecioMayorista] = useState("");
  const [precioMinorista, setPrecioMinorista] = useState("");
  const [lineas, setLineas] = useState<LineaEditor[]>([]);
  const [insumoElegido, setInsumoElegido] = useState("");
  const [fotoNueva, setFotoNueva] = useState<File | null>(null);
  const [fotoPath, setFotoPath] = useState<string | null>(null);
  const [fotoPreview, setFotoPreview] = useState<string | null>(null);
  const [menuAbierto, setMenuAbierto] = useState(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError("");
    const [resultadoInsumos, resultadoProductos, resultadoLineas] = await Promise.all([
      supabase.from("mateando_insumos").select("id, nombre, costo_por_mate").order("nombre"),
      supabase.from("mateando_productos").select("id, nombre, foto_path, precio_mayorista, precio_minorista, created_at").order("created_at", { ascending: false }),
      supabase.from("mateando_producto_insumos").select("id, producto_id, insumo_id, nombre_insumo, cantidad, costo_unitario"),
    ]);
    if (resultadoInsumos.error || resultadoProductos.error || resultadoLineas.error) {
      setError("No se pudieron cargar los productos. Primero debemos crear las tablas privadas de Productos en Supabase.");
      setCargando(false);
      return;
    }
    const materiales = (resultadoInsumos.data ?? []) as Insumo[];
    const registros = (resultadoProductos.data ?? []) as Producto[];
    const detalles = (resultadoLineas.data ?? []) as LineaGuardada[];
    const paths = registros.filter((p) => p.foto_path).map((p) => p.foto_path as string);
    const imagenes = new Map<string, string>();
    if (paths.length) {
      const resultados = await Promise.all(paths.map(async (path) => {
        const { data } = await supabase.storage.from(BUCKET).createSignedUrl(path, 3600);
        return { path, url: data?.signedUrl ?? null };
      }));
      resultados.forEach((r) => { if (r.url) imagenes.set(r.path, r.url); });
    }
    setInsumos(materiales);
    setProductos(registros.map((p) => {
      const propios = detalles.filter((d) => d.producto_id === p.id);
      return {
        ...p,
        lineas: propios,
        costo: propios.reduce((suma, d) => suma + Number(d.cantidad) * Number(d.costo_unitario), 0),
        foto: p.foto_path ? imagenes.get(p.foto_path) ?? null : null,
      };
    }));
    setCargando(false);
  }, []);

  useEffect(() => {
    let activo = true;
    async function verificar() {
      try {
        const { data: { user }, error: errorUsuario } = await supabase.auth.getUser();
        if (!activo) return;
        if (errorUsuario || !user) { setEstadoAcceso("denegado"); return; }
        const { data, error: errorAcceso } = await supabase.from("mateando_autorizados")
          .select("usuario_id").eq("usuario_id", user.id).maybeSingle();
        if (!activo) return;
        setEstadoAcceso(errorAcceso ? "error" : data ? "autorizado" : "denegado");
      } catch {
        if (activo) setEstadoAcceso("error");
      }
    }
    void verificar();
    return () => { activo = false; };
  }, []);

  useEffect(() => { if (estadoAcceso === "autorizado") void cargar(); }, [estadoAcceso, cargar]);

  useEffect(() => {
    if (!fotoNueva) { setFotoPreview(null); return; }
    const url = URL.createObjectURL(fotoNueva);
    setFotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [fotoNueva]);

  const costoTotal = useMemo(() => lineas.reduce((suma, l) => {
    const cant = numero(l.cantidad);
    return suma + (Number.isFinite(cant) && cant > 0 ? cant * l.costo_unitario : 0);
  }, 0), [lineas]);

  const listaFiltrada = useMemo(() => productos.filter((p) =>
    p.nombre.toLocaleLowerCase("es-AR").includes(busqueda.trim().toLocaleLowerCase("es-AR"))
  ), [productos, busqueda]);

  function limpiar() {
    setEditandoId(null);
    setNombre("");
    setPrecioMayorista("");
    setPrecioMinorista("");
    setLineas([]);
    setInsumoElegido("");
    setFotoNueva(null);
    setFotoPath(null);
  }

  function nuevoProducto() {
    limpiar();
    setError("");
    setMensaje("");
    setEditorAbierto(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function editar(p: ProductoListado) {
    setEditandoId(p.id);
    setNombre(p.nombre);
    setPrecioMayorista(String(p.precio_mayorista));
    setPrecioMinorista(String(p.precio_minorista));
    setFotoPath(p.foto_path);
    setFotoNueva(null);
    setLineas(p.lineas.map((l) => ({
      clave: crearClave(),
      insumo_id: l.insumo_id ?? "",
      nombre: l.nombre_insumo,
      cantidad: String(l.cantidad),
      costo_unitario: Number(l.costo_unitario),
    })));
    setEditorAbierto(true);
    setError("");
    setMensaje("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function agregarInsumo() {
    const insumo = insumos.find((x) => x.id === insumoElegido);
    if (!insumo) return;
    if (lineas.some((l) => l.insumo_id === insumo.id)) {
      setError("Ese insumo ya fue agregado. Podés cambiar su cantidad.");
      return;
    }
    setError("");
    setLineas((actuales) => [...actuales, {
      clave: crearClave(), insumo_id: insumo.id, nombre: insumo.nombre,
      cantidad: "1", costo_unitario: Number(insumo.costo_por_mate),
    }]);
    setInsumoElegido("");
  }

  async function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (guardando) return;
    setError("");
    setMensaje("");
    const nombreFinal = nombre.trim();
    const mayorista = numero(precioMayorista);
    const minorista = numero(precioMinorista);
    if (!nombreFinal || !precioMayorista.trim() || !precioMinorista.trim() ||
      !Number.isFinite(mayorista) || !Number.isFinite(minorista) || mayorista < 0 || minorista < 0) {
      setError("Completá el nombre y ambos precios de venta con valores válidos.");
      return;
    }
    if (!lineas.length) { setError("Agregá al menos un insumo al producto."); return; }
    const detalles = lineas.map((l) => ({
      insumo_id: l.insumo_id || null,
      nombre_insumo: l.nombre,
      cantidad: numero(l.cantidad),
      costo_unitario: l.costo_unitario,
    }));
    if (detalles.some((d) => !Number.isFinite(d.cantidad) || d.cantidad <= 0 || !Number.isFinite(d.costo_unitario) || d.costo_unitario < 0)) {
      setError("Revisá las cantidades de los insumos: deben ser mayores que cero.");
      return;
    }
    if (fotoNueva && (!fotoNueva.type.startsWith("image/") || fotoNueva.size > 5 * 1024 * 1024)) {
      setError("La foto debe ser una imagen de 5 MB como máximo.");
      return;
    }
    setGuardando(true);
    let rutaFoto = fotoPath;
    let subidaNueva: string | null = null;
    try {
      if (fotoNueva) {
        const ext = (fotoNueva.name.split(".").pop() || "jpg").toLowerCase();
        const extPermitida = ["jpg", "jpeg", "png", "webp", "gif"].includes(ext) ? ext : "jpg";
        subidaNueva = `${crypto.randomUUID()}.${extPermitida}`;
        const { error: errorFoto } = await supabase.storage.from(BUCKET).upload(subidaNueva, fotoNueva, {
          upsert: false,
          contentType: fotoNueva.type,
        });
        if (errorFoto) throw new Error(`No se pudo subir la foto: ${errorFoto.message}`);
        rutaFoto = subidaNueva;
      }
      // La función SQL guarda la cabecera y sus insumos en una única transacción.
      // Así evitamos dejar productos parcialmente guardados ante un error.
      const { error: errorGuardado } = await supabase.rpc("mateando_guardar_producto", {
        p_id: editandoId,
        p_nombre: nombreFinal,
        p_foto_path: rutaFoto,
        p_precio_mayorista: mayorista,
        p_precio_minorista: minorista,
        p_insumos: detalles,
      });
      if (errorGuardado) throw new Error(errorGuardado.message);
      setMensaje(editandoId ? "Producto actualizado correctamente." : "Producto creado correctamente.");
      limpiar();
      setEditorAbierto(false);
      await cargar();
    } catch (fallo) {
      if (subidaNueva) await supabase.storage.from(BUCKET).remove([subidaNueva]);
      setError(fallo instanceof Error ? fallo.message : "No se pudo guardar el producto.");
    } finally {
      setGuardando(false);
    }
  }

  async function eliminar(p: ProductoListado) {
    if (!window.confirm(`¿Eliminar el producto «${p.nombre}»?`)) return;
    setError("");
    setMensaje("");
    const { error: errorEliminar } = await supabase.from("mateando_productos").delete().eq("id", p.id);
    if (errorEliminar) { setError(`No se pudo eliminar: ${errorEliminar.message}`); return; }
    // Conservamos la foto en Storage por seguridad ante posibles referencias futuras.
    setMensaje("Producto eliminado correctamente.");
    if (editandoId === p.id) { limpiar(); setEditorAbierto(false); }
    await cargar();
  }

  if (estadoAcceso !== "autorizado") {
    return <main className="flex min-h-screen items-center justify-center bg-slate-950 p-5 text-white">
      <section className="max-w-lg rounded-3xl border border-white/10 bg-slate-900 p-8 text-center">
        <h1 className="text-2xl font-black">{estadoAcceso === "verificando" ? "Verificando acceso a Mateando..." : estadoAcceso === "error" ? "No se pudo verificar tu acceso" : "Acceso restringido"}</h1>
        <p className="mt-3 text-sm text-slate-300">{estadoAcceso === "verificando" ? "Comprobando la autorización de tu cuenta." : "Este módulo solo está disponible para usuarios autorizados."}</p>
        {estadoAcceso !== "verificando" && <Link href="/admin" className="mt-5 inline-block rounded-xl bg-indigo-600 px-5 py-3 font-bold">Volver a ComerSyS</Link>}
      </section>
    </main>;
  }

  return <main className="min-h-screen bg-[#080b11] text-slate-100">
    <div className="mx-auto flex min-h-screen w-full max-w-[1900px] flex-col lg:flex-row">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 lg:hidden">
        <span className="text-lg font-black">🧉 Mateando</span>
        <button type="button" onClick={() => setMenuAbierto((v) => !v)} className="rounded-xl border border-white/15 px-4 py-2 text-sm font-bold">☰ Menú</button>
      </div>
      <aside className={`${menuAbierto ? "block" : "hidden"} w-full shrink-0 border-b border-white/10 bg-[#10151f] lg:sticky lg:top-0 lg:block lg:h-screen lg:w-[260px] lg:overflow-y-auto lg:border-r lg:border-b-0`}>
        <div className="flex min-h-full flex-col px-4 py-6">
          <div className="mb-8 hidden lg:block"><p className="text-2xl font-black">🧉 Mateando</p><p className="mt-1 text-xs text-slate-400">Gestión de fabricación</p></div>
          <nav className="space-y-2 text-sm font-semibold">
            <Link href="/admin/mateando" className="block rounded-xl px-3 py-3 text-slate-300 hover:bg-white/10">🏠 Inicio</Link>
            <Link href="/admin/mateando/insumos-brutos" className="block rounded-xl px-3 py-3 text-slate-300 hover:bg-white/10">📦 Insumos Brutos</Link>
            <Link href="/admin/mateando/insumos" className="block rounded-xl px-3 py-3 text-slate-300 hover:bg-white/10">🧰 Insumos</Link>
            <div className="rounded-xl bg-indigo-600 px-3 py-3 text-white">🧉 Productos</div>
            <button type="button" onClick={() => { nuevoProducto(); setMenuAbierto(false); }} className="w-full rounded-xl px-6 py-2 text-left text-slate-300 hover:bg-white/10">➕ Crear producto</button>
            <button type="button" onClick={() => { setEditorAbierto(false); setMenuAbierto(false); }} className="w-full rounded-xl px-6 py-2 text-left text-slate-300 hover:bg-white/10">📋 Ver productos</button>
          </nav>
          <div className="mt-8 border-t border-white/10 pt-5 lg:mt-auto"><Link href="/admin" className="block rounded-xl px-3 py-3 text-sm text-slate-400 hover:bg-white/10">← Volver a ComerSyS</Link></div>
        </div>
      </aside>
      <section className="min-w-0 flex-1 px-4 py-6 sm:px-8 lg:px-10 lg:py-10">
        <div className="mx-auto max-w-[1450px] space-y-6">
          <header className="rounded-3xl border border-indigo-400/15 bg-gradient-to-br from-[#111827] via-[#17213a] to-[#201b4b] p-6 sm:p-8">
            <p className="text-xs font-black uppercase tracking-[0.2em] text-indigo-300">Fábrica de mates</p>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
              <h1 className="text-3xl font-black sm:text-4xl">🧉 Productos</h1>
              <button type="button" onClick={nuevoProducto} className="rounded-xl bg-amber-400 px-5 py-3 text-sm font-black text-slate-950 hover:bg-amber-300">➕ Crear producto</button>
            </div>
            <p className="mt-3 text-sm text-slate-300">Modelos, insumos, costos por mate y precios de venta.</p>
          </header>

          {error && <p role="alert" className="rounded-xl border border-red-500/40 bg-red-950/40 p-4 text-sm text-red-100">{error}</p>}
          {mensaje && <p role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 p-4 text-sm text-emerald-100">{mensaje}</p>}

          {editorAbierto && <form onSubmit={(e) => void guardar(e)} className="space-y-5 rounded-3xl border border-white/10 bg-[#121821] p-5 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-black">{editandoId ? "Editar producto" : "Nuevo producto"}</h2><button type="button" onClick={() => { setEditorAbierto(false); limpiar(); }} className="rounded-xl border border-white/20 px-4 py-2 text-sm">Cerrar</button></div>
            <div><label htmlFor="nombre-producto" className="mb-2 block text-sm font-semibold">Nombre del producto</label><input id="nombre-producto" required maxLength={120} value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej.: Mate Camionero" className="w-full rounded-xl border border-white/20 bg-slate-800 px-4 py-3 outline-none focus:border-amber-400" /></div>
            <div><label htmlFor="foto-producto" className="mb-2 block text-sm font-semibold">Foto del mate (opcional)</label><input id="foto-producto" type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => setFotoNueva(e.target.files?.[0] ?? null)} className="block w-full rounded-xl border border-white/20 bg-slate-800 p-3 text-sm" /><p className="mt-1 text-xs text-slate-400">JPG, PNG, WEBP o GIF. Máximo 5 MB.</p>{fotoPreview && <img src={fotoPreview} alt="Vista previa" className="mt-3 h-36 w-36 rounded-xl object-contain bg-slate-900 p-2" />}{editandoId && fotoPath && !fotoNueva && <p className="mt-2 text-xs text-slate-400">El producto ya tiene una foto. Si no elegís otra, se conserva.</p>}</div>
            <div className="space-y-3 rounded-2xl border border-white/10 bg-slate-900 p-4">
              <h3 className="text-lg font-black">Insumos utilizados</h3>
              <div className="flex flex-col gap-2 sm:flex-row"><select aria-label="Elegir insumo" value={insumoElegido} onChange={(e) => setInsumoElegido(e.target.value)} className="min-w-0 flex-1 rounded-xl border border-white/20 bg-slate-800 px-3 py-3 text-sm"><option value="">Seleccionar insumo registrado...</option>{insumos.map((i) => <option value={i.id} key={i.id}>{i.nombre} — {formatoARS(Number(i.costo_por_mate))}</option>)}</select><button type="button" disabled={!insumoElegido} onClick={agregarInsumo} className="rounded-xl bg-indigo-600 px-5 py-3 text-sm font-bold disabled:opacity-50">➕ Agregar insumo</button></div>
              {!insumos.length && <p className="text-xs text-amber-300">Todavía no tenés insumos. <Link className="underline" href="/admin/mateando/insumos">Cargalos aquí.</Link></p>}
              {lineas.map((l) => <div key={l.clave} className="rounded-xl border border-white/10 bg-slate-800 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="font-bold">{l.nombre}</p><button type="button" onClick={() => setLineas((v) => v.filter((x) => x.clave !== l.clave))} className="rounded-lg border border-red-400/30 px-3 py-1 text-xs font-semibold text-red-300">Quitar</button></div><div className="mt-3 flex flex-wrap items-end justify-between gap-3"><div><label className="mb-1 block text-xs text-slate-300">Cantidad</label><input inputMode="decimal" value={l.cantidad} onChange={(e) => setLineas((v) => v.map((x) => x.clave === l.clave ? { ...x, cantidad: e.target.value } : x))} className="w-28 rounded-lg border border-white/20 bg-slate-900 px-3 py-2" /></div><div className="text-right text-sm"><p className="text-slate-400">{formatoARS(l.costo_unitario)} c/u</p><p className="font-black text-amber-300">{formatoARS(Math.max(0, numero(l.cantidad) || 0) * l.costo_unitario)}</p></div></div></div>)}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/20 bg-amber-500/10 p-4"><span className="font-bold">Costo total de insumos</span><strong className="text-2xl text-amber-300">{formatoARS(costoTotal)}</strong></div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div><label htmlFor="mayorista" className="mb-2 block text-sm font-semibold">Venta mayorista (ARS)</label><input id="mayorista" required inputMode="decimal" value={precioMayorista} onChange={(e) => setPrecioMayorista(e.target.value)} placeholder="Ej.: 25000" className="w-full rounded-xl border border-white/20 bg-slate-800 px-4 py-3" /><p className="mt-2 text-xs text-slate-400">Ganancia bruta: {precioMayorista.trim() && Number.isFinite(numero(precioMayorista)) ? formatoARS(numero(precioMayorista) - costoTotal) : "—"}</p></div>
              <div><label htmlFor="minorista" className="mb-2 block text-sm font-semibold">Venta minorista (ARS)</label><input id="minorista" required inputMode="decimal" value={precioMinorista} onChange={(e) => setPrecioMinorista(e.target.value)} placeholder="Ej.: 35000" className="w-full rounded-xl border border-white/20 bg-slate-800 px-4 py-3" /><p className="mt-2 text-xs text-slate-400">Ganancia bruta: {precioMinorista.trim() && Number.isFinite(numero(precioMinorista)) ? formatoARS(numero(precioMinorista) - costoTotal) : "—"}</p></div>
            </div>
            <button type="submit" disabled={guardando} className="rounded-xl bg-amber-400 px-6 py-3 font-black text-slate-950 hover:bg-amber-300 disabled:opacity-50">{guardando ? "Guardando..." : editandoId ? "Guardar cambios" : "Guardar producto"}</button>
          </form>}

          <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-black">Productos cargados</h2><p className="text-xs text-slate-400">{productos.length} modelo(s) registrados</p></div><input aria-label="Buscar productos" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar producto..." className="w-full rounded-xl border border-white/20 bg-slate-800 px-4 py-3 text-sm sm:w-64" /></div>
          {cargando ? <div className="rounded-2xl bg-slate-900 p-8 text-center text-slate-300">Cargando productos...</div> : listaFiltrada.length === 0 ? <div className="rounded-3xl border border-dashed border-white/20 bg-[#121821] px-5 py-16 text-center"><p className="text-4xl">🧉</p><h3 className="mt-4 text-xl font-black">Todavía no hay productos para mostrar</h3><p className="mt-2 text-sm text-slate-400">Creá el primer modelo utilizando los insumos registrados.</p></div> : <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">{listaFiltrada.map((p) => <article key={p.id} className="overflow-hidden rounded-2xl border border-white/10 bg-[#121821]"><div className="flex h-36 items-center justify-center bg-slate-900">{p.foto ? <img src={p.foto} alt={p.nombre} className="h-full w-full object-contain p-2" /> : <span className="text-5xl">🧉</span>}</div><div className="space-y-2 p-4"><h3 className="text-lg font-black">{p.nombre}</h3><p className="text-sm text-slate-300">Costo de insumos: <b>{formatoARS(p.costo)}</b></p><p className="text-sm text-slate-300">Mayorista: {formatoARS(Number(p.precio_mayorista))}</p><p className="text-sm text-slate-300">Minorista: {formatoARS(Number(p.precio_minorista))}</p><p className="text-xs text-slate-400">{p.lineas.length} insumo(s)</p><div className="flex gap-2 pt-2"><button type="button" onClick={() => editar(p)} className="rounded-lg border border-white/20 px-4 py-2 text-sm font-semibold hover:bg-white/10">Editar</button><button type="button" onClick={() => void eliminar(p)} className="rounded-lg border border-red-400/30 px-4 py-2 text-sm font-semibold text-red-300">Eliminar</button></div></div></article>)}</div>}
        </div>
      </section>
    </div>
  </main>;
}
