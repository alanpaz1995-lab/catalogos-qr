"use client";

import Link from "next/link";

import {

  useCallback,

  useEffect,

  useMemo,

  useState,

} from "react";

import { supabase } from "@/lib/supabase";

import HeaderDashboard from "@/components/dashboard/HeaderDashboard";

import KPICards, {

  type KPIItem,

} from "@/components/dashboard/KPICards";

import ModuleGrid, {

  type ModuloDashboard,

} from "@/components/dashboard/ModuleGrid";

import AlertsPanel, {

  type AlertaDashboard,

} from "@/components/dashboard/AlertsPanel";

import RecentActivity, {

  type ActividadReciente,

} from "@/components/dashboard/RecentActivity";

type Pedido = {

  id: number;

  numero: number;

  total: number;

  estado: string;

  estado_pago: string;

  cliente_id?: number | null;

  cliente_nombre: string;

  created_at: string;

};

type ClienteResumen = {

  id: number;

  nombre: string;

  total_comprado: number;

  total_pagado: number;

  saldo_pendiente: number;

  ultima_compra?: string | null;

  created_at: string;

};

type Producto = {

  id: number;

  nombre: string;

  stock?: number | null;

  controlar_stock?: boolean | null;

  estado: string;

  created_at: string;

};

type DetallePedido = {

  id: number;

  pedido_id: number;

  producto_id?: number | null;

  producto_nombre: string;

  cantidad: number;

  subtotal: number;

};

type Caja = {

  id: number;

  estado: string;

  saldo_inicial: number;

  abierta_at: string;

};

type PagoPedido = {

  id: number;

  pedido_id: number;

  importe: number;

  metodo_pago: string;

  anulado: boolean;

  created_at: string;

  caja_id?: number | null;

};

type EmpresaDashboard = {

  id: number;

  nombre: string;

  slug: string;

  descripcion?: string | null;

  rubro?: string | null;

  logo?: string | null;

  portada?: string | null;

  whatsapp?: string | null;

  direccion?: string | null;

  ciudad?: string | null;

  provincia?: string | null;

  horarios_semana?: unknown;

  color_principal?: string | null;

  color_secundario?: string | null;

  plan: string;

  estado_suscripcion: string;

  prueba_inicio?: string | null;

  prueba_fin?: string | null;

  suscripcion_activa: boolean;

};

const STOCK_BAJO = 5;

const HORAS_PEDIDO_DEMORADO = 24;

export default function DashboardPage() {

  const [pedidosHoy, setPedidosHoy] =

    useState<Pedido[]>([]);

  const [pedidosMes, setPedidosMes] =

    useState<Pedido[]>([]);

  const [pedidosPendientes, setPedidosPendientes] =

    useState<Pedido[]>([]);

  const [pedidosConDeuda, setPedidosConDeuda] =

    useState<Pedido[]>([]);

  const [pagosDeudas, setPagosDeudas] =

    useState<PagoPedido[]>([]);

  const [clientes, setClientes] =

    useState<ClienteResumen[]>([]);

  const [productos, setProductos] =

    useState<Producto[]>([]);

  const [detallesMes, setDetallesMes] =

    useState<DetallePedido[]>([]);

  const [caja, setCaja] =

    useState<Caja | null>(null);

  const [pagosCaja, setPagosCaja] =

    useState<PagoPedido[]>([]);

  const [empresa, setEmpresa] =

    useState<EmpresaDashboard | null>(null);

  const [cargando, setCargando] =

    useState(true);

  const [error, setError] = useState("");

  const [activandoPlan, setActivandoPlan] =

    useState(false);

  const [errorSuscripcion, setErrorSuscripcion] =

    useState("");

  const [modoOscuro, setModoOscuro] =

    useState(false);

  // La numeración visible se obtiene de la RPC autenticada, no de pedidos.numero.
  const [numerosOperacion, setNumerosOperacion] = useState<Record<number, number | null>>({});

  function etiquetaPedido(id: number): string {
    const numero = numerosOperacion[id];
    if (numero === undefined) return "Pedido · Consultando número";
    if (numero === null) return "Pedido · Número no disponible";
    return `Pedido N.º ${String(Math.floor(numero / 100)).padStart(5, "0")}-${String(numero % 100).padStart(2, "0")}`;
  }


  useEffect(() => {

    const aplicarTema = () => {

      setModoOscuro(

        window.localStorage.getItem("comersys-modo-oscuro") === "true"

      );

    };

    aplicarTema();

    const manejarCambioTema = (event: Event) => {

      const evento = event as CustomEvent<boolean>;

      setModoOscuro(Boolean(evento.detail));

    };

    window.addEventListener(

      "comersys-modo-oscuro-cambio",

      manejarCambioTema

    );

    return () => {

      window.removeEventListener(

        "comersys-modo-oscuro-cambio",

        manejarCambioTema

      );

    };

  }, []);

const cargarDashboard = useCallback(async () => {

    setCargando(true);

    setError("");

    const {

      data: { user },

      error: errorUsuario,

    } = await supabase.auth.getUser();

    if (errorUsuario || !user) {

      setError(

        errorUsuario?.message ||

          "Tu sesión no está activa. Iniciá sesión nuevamente."

      );

      setCargando(false);

      return;

    }

    // Los datos de suscripcion se leen solo desde la API autenticada.
    // No modificar la funcion activarPlanProfesional ni las rutas de Mercado Pago.
    const { data: { session }, error: errorSesion } = await supabase.auth.getSession();

    if (errorSesion || !session?.access_token) {
      setError("Tu sesion no esta activa. Inicia sesion nuevamente.");
      setCargando(false);
      return;
    }

    let empresaData: EmpresaDashboard;
    try {
      const respuesta = await fetch("/api/empresa/dashboard", {
        method: "GET",
        headers: { Authorization: `Bearer ${session.access_token}` },
        cache: "no-store",
      });
      const datos: { ok?: boolean; empresa?: EmpresaDashboard; error?: string } =
        await respuesta.json();
      if (!respuesta.ok || datos.ok !== true || !datos.empresa) {
        throw new Error(datos.error || "No se pudo cargar la empresa.");
      }
      empresaData = datos.empresa;
    } catch (errorDesconocido) {
      setError(errorDesconocido instanceof Error
        ? errorDesconocido.message
        : "No se pudo cargar la empresa.");
      setCargando(false);
      return;
    }

    const empresaActual =

      empresaData as EmpresaDashboard;

    const empresaId = empresaActual.id;

    setEmpresa(empresaActual);

    const inicioHoy = obtenerInicioDelDia();

    const inicioMes = obtenerInicioDelMes();

    const [

      { data: pedidosHoyData, error: pedidosHoyError },

      { data: pedidosMesData, error: pedidosMesError },

      { data: pendientesData, error: pendientesError },

      { data: pedidosConDeudaData, error: pedidosConDeudaError },

      { data: clientesData, error: clientesError },

      { data: productosData, error: productosError },

      { data: cajaData, error: cajaError },

    ] = await Promise.all([

      supabase

        .from("pedidos")

        .select(

          "id, numero, total, estado, estado_pago, cliente_id, cliente_nombre, created_at"

        )

        .eq("empresa_id", empresaId)

        .gte("created_at", inicioHoy)

        .order("created_at", { ascending: false }),

      supabase

        .from("pedidos")

        .select(

          "id, numero, total, estado, estado_pago, cliente_id, cliente_nombre, created_at"

        )

        .eq("empresa_id", empresaId)

        .gte("created_at", inicioMes)

        .order("created_at", { ascending: false }),

      supabase

        .from("pedidos")

        .select(

          "id, numero, total, estado, estado_pago, cliente_id, cliente_nombre, created_at"

        )

        .eq("empresa_id", empresaId)

        .in("estado", [

          "Pendiente",

          "Confirmado",

          "Preparando",

          "Listo",

        ])

        .order("created_at", { ascending: false })

        .limit(12),

      supabase

        .from("pedidos")

        .select(

          "id, numero, total, estado, estado_pago, cliente_id, cliente_nombre, created_at"

        )

        .eq("empresa_id", empresaId)

        .in("estado_pago", ["Pendiente", "Parcial"])

        .neq("estado", "Cancelado")

        .order("created_at", { ascending: true }),

      supabase

        .from("clientes_resumen")

        .select(

          "id, nombre, total_comprado, total_pagado, saldo_pendiente, ultima_compra, created_at"

        )

        .eq("empresa_id", empresaId)

        .order("total_comprado", {

          ascending: false,

        }),

      supabase

        .from("productos")

        .select(

          "id, nombre, stock, controlar_stock, estado, created_at"

        )

        .eq("empresa_id", empresaId)

        .eq("estado", "Activo")

        .order("created_at", {

          ascending: false,

        }),

      supabase

        .from("cajas")

        .select(

          "id, estado, saldo_inicial, abierta_at"

        )

        .eq("empresa_id", empresaId)

        .eq("estado", "Abierta")

        .order("abierta_at", {

          ascending: false,

        })

        .limit(1)

        .maybeSingle(),

    ]);

    const primerError =

      pedidosHoyError ||

      pedidosMesError ||

      pendientesError ||

      pedidosConDeudaError ||

      clientesError ||

      productosError ||

      cajaError;

    if (primerError) {

      setError(

        `No se pudo cargar el dashboard: ${primerError.message}`

      );

      setCargando(false);

      return;

    }

    const pedidosDelMes =

      (pedidosMesData as Pedido[]) || [];

    const pedidosIds = pedidosDelMes.map(

      (pedido) => pedido.id

    );

    let detallesCargados: DetallePedido[] = [];

    if (pedidosIds.length > 0) {

      const {

        data: detallesData,

        error: detallesError,

      } = await supabase

        .from("pedido_detalles")

        .select(

          "id, pedido_id, producto_id, producto_nombre, cantidad, subtotal"

        )

        .in("pedido_id", pedidosIds);

      if (detallesError) {

        setError(

          `No se pudieron cargar los productos vendidos: ${detallesError.message}`

        );

        setCargando(false);

        return;

      }

      detallesCargados =

        (detallesData as DetallePedido[]) || [];

    }

    const cajaActual =

      (cajaData as Caja | null) || null;

    let pagosCargados: PagoPedido[] = [];

    if (cajaActual) {

      const {

        data: pagosData,

        error: pagosError,

      } = await supabase

        .from("pagos_pedido")

        .select(

          "id, pedido_id, importe, metodo_pago, anulado, created_at, caja_id"

        )

        .eq("empresa_id", empresaId)

        .eq("caja_id", cajaActual.id)

        .eq("anulado", false)

        .order("created_at", {

          ascending: false,

        });

      if (pagosError) {

        setError(

          `No se pudieron cargar los movimientos de caja: ${pagosError.message}`

        );

        setCargando(false);

        return;

      }

      pagosCargados =

        (pagosData as PagoPedido[]) || [];

    }

    setPedidosHoy(

      (pedidosHoyData as Pedido[]) || []

    );

    setPedidosMes(pedidosDelMes);

    setPedidosPendientes(

      (pendientesData as Pedido[]) || []

    );

    const pedidosDeudaCargados =

      (pedidosConDeudaData as Pedido[]) || [];

    let pagosDeudasCargados: PagoPedido[] = [];

    if (pedidosDeudaCargados.length > 0) {

      const idsPedidosConDeuda = pedidosDeudaCargados.map(

        (pedido) => pedido.id

      );

      const {

        data: pagosDeudasData,

        error: pagosDeudasError,

      } = await supabase

        .from("pagos_pedido")

        .select(

          "id, pedido_id, importe, metodo_pago, anulado, created_at, caja_id"

        )

        .eq("empresa_id", empresaId)

        .in("pedido_id", idsPedidosConDeuda)

        .eq("anulado", false)

        .order("created_at", { ascending: false });

      if (pagosDeudasError) {

        setError(

          `No se pudieron cargar los pagos de las deudas: ${pagosDeudasError.message}`

        );

        setCargando(false);

        return;

      }

      pagosDeudasCargados =

        (pagosDeudasData as PagoPedido[]) || [];

    }

    setPedidosConDeuda(pedidosDeudaCargados);

    setPagosDeudas(pagosDeudasCargados);

    setClientes(

      (clientesData as ClienteResumen[]) || []

    );

    setProductos(

      (productosData as Producto[]) || []

    );

    setDetallesMes(detallesCargados);

    setCaja(cajaActual);

    setPagosCaja(pagosCargados);

    setCargando(false);

  }, []);

  useEffect(() => {

    cargarDashboard();

  }, [cargarDashboard]);

  // Un único conjunto de pedidos alimenta alertas, actividad reciente y agenda.
  // La RPC comprueba en Supabase que el pedido pertenezca a la sesión actual.
  const idsParaNumeracion = useMemo(() =>
    [...new Set([
      ...pedidosHoy.map(p => p.id),
      ...pedidosMes.map(p => p.id),
      ...pedidosPendientes.map(p => p.id),
      ...pedidosConDeuda.map(p => p.id),
    ])].sort((a, b) => a - b).join(","),
    [pedidosHoy, pedidosMes, pedidosPendientes, pedidosConDeuda]
  );

  useEffect(() => {
    let cancelado = false;
    const ids = idsParaNumeracion.split(",").filter(Boolean).map(Number);
    setNumerosOperacion({});
    if (!empresa?.id || !ids.length) return () => { cancelado = true; };

    async function cargarNumeros() {
      const valores: Record<number, number | null> = {};
      for (let inicio = 0; inicio < ids.length; inicio += 8) {
        if (cancelado) return;
        const lote = ids.slice(inicio, inicio + 8);
        await Promise.all(lote.map(async (id) => {
          const { data, error: errorNumero } = await supabase.rpc(
            "comersys_numero_operacion_pedido",
            { p_pedido_id: id }
          );
          const numero = Number(data);
          valores[id] = !errorNumero && data !== null &&
            Number.isSafeInteger(numero) && numero > 0 ? numero : null;
        }));
      }
      if (!cancelado) setNumerosOperacion(valores);
    }
    void cargarNumeros();
    return () => { cancelado = true; };
  }, [idsParaNumeracion, empresa?.id]);

  const pedidosHoyValidos = useMemo(

    () =>

      pedidosHoy.filter(

        (pedido) =>

          pedido.estado !== "Cancelado"

      ),

    [pedidosHoy]

  );

  const pedidosMesValidos = useMemo(

    () =>

      pedidosMes.filter(

        (pedido) =>

          pedido.estado !== "Cancelado"

      ),

    [pedidosMes]

  );

  const ventasHoy = useMemo(

    () =>

      pedidosHoyValidos.reduce(

        (total, pedido) =>

          total + Number(pedido.total),

        0

      ),

    [pedidosHoyValidos]

  );

  const ventasMes = useMemo(

    () =>

      pedidosMesValidos.reduce(

        (total, pedido) =>

          total + Number(pedido.total),

        0

      ),

    [pedidosMesValidos]

  );

  const ticketPromedioMes =

    pedidosMesValidos.length > 0

      ? ventasMes /

        pedidosMesValidos.length

      : 0;

  const productosStockBajo = useMemo(

    () =>

      productos.filter(

        (producto) =>

          producto.controlar_stock !== false &&

          typeof producto.stock ===

            "number" &&

          producto.stock <= STOCK_BAJO

      ),

    [productos]

  );

  const productosNuevos = useMemo(() => {

    const hace30Dias = new Date();

    hace30Dias.setDate(

      hace30Dias.getDate() - 30

    );

    return productos.filter(

      (producto) =>

        new Date(producto.created_at) >=

        hace30Dias

    );

  }, [productos]);

  const pedidosDemorados = useMemo(() => {

    const limite =

      Date.now() -

      HORAS_PEDIDO_DEMORADO *

        60 *

        60 *

        1000;

    return pedidosPendientes.filter(

      (pedido) =>

        pedido.estado !== "Listo" &&

        new Date(

          pedido.created_at

        ).getTime() < limite

    );

  }, [pedidosPendientes]);

  const pedidosConPagoPendiente =

    useMemo(

      () =>

        pedidosPendientes.filter(

          (pedido) =>

            pedido.estado_pago ===

              "Pendiente" ||

            pedido.estado_pago ===

              "Parcial"

        ),

      [pedidosPendientes]

    );

  const clientesConDeuda = useMemo(

    () =>

      clientes

        .filter(

          (cliente) =>

            Number(

              cliente.saldo_pendiente || 0

            ) > 0

        )

        .sort(

          (a, b) =>

            Number(

              b.saldo_pendiente || 0

            ) -

            Number(

              a.saldo_pendiente || 0

            )

        ),

    [clientes]

  );

  const deudasConAntiguedad = useMemo(() => {

    const ahora = Date.now();

    const quinceDiasMs = 15 * 24 * 60 * 60 * 1000;

    return pedidosConDeuda.map((pedido) => {

      const pagosDelPedido = pagosDeudas

        .filter((pago) => pago.pedido_id === pedido.id && !pago.anulado)

        .sort(

          (a, b) =>

            new Date(b.created_at).getTime() -

            new Date(a.created_at).getTime()

        );

      const ultimoPago = pagosDelPedido[0] || null;

      const fechaReferencia =

        ultimoPago?.created_at || pedido.created_at;

      const diasSinPago = Math.max(

        0,

        Math.floor(

          (ahora - new Date(fechaReferencia).getTime()) /

            (24 * 60 * 60 * 1000)

        )

      );

      return {

        pedido,

        fechaReferencia,

        diasSinPago,

        vencida15Dias:

          ahora - new Date(fechaReferencia).getTime() >

          quinceDiasMs,

      };

    });

  }, [pedidosConDeuda, pagosDeudas]);

  const clientesNuevosMes = useMemo(() => {

    const inicioMes = new Date(

      obtenerInicioDelMes()

    );

    return clientes.filter(

      (cliente) =>

        new Date(cliente.created_at) >=

        inicioMes

    );

  }, [clientes]);

  const clientePrincipal =

    clientes[0] || null;

  const productoMasVendido = useMemo(() => {

    const acumulado = new Map<

      string,

      {

        nombre: string;

        cantidad: number;

        total: number;

      }

    >();

    for (const detalle of detallesMes) {

      const clave =

        detalle.producto_id !== null &&

        detalle.producto_id !== undefined

          ? String(detalle.producto_id)

          : detalle.producto_nombre;

      const actual =

        acumulado.get(clave) || {

          nombre:

            detalle.producto_nombre,

          cantidad: 0,

          total: 0,

        };

      actual.cantidad += Number(

        detalle.cantidad

      );

      actual.total += Number(

        detalle.subtotal

      );

      acumulado.set(clave, actual);

    }

    return (

      Array.from(

        acumulado.values()

      ).sort(

        (a, b) =>

          b.cantidad - a.cantidad

      )[0] || null

    );

  }, [detallesMes]);

  const ingresosCaja = useMemo(

    () =>

      pagosCaja.reduce(

        (total, pago) =>

          total + Number(pago.importe),

        0

      ),

    [pagosCaja]

  );

  const saldoPendienteTotal = useMemo(

    () =>

      clientes.reduce(

        (total, cliente) =>

          total +

          Number(

            cliente.saldo_pendiente || 0

          ),

        0

      ),

    [clientes]

  );

  const estadoPrueba = useMemo(() => {

    if (

      !empresa ||

      empresa.plan !== "prueba" ||

      empresa.suscripcion_activa ||

      !empresa.prueba_fin

    ) {

      return null;

    }

    const ahora = Date.now();

    const fin = new Date(empresa.prueba_fin).getTime();

    const diferencia = fin - ahora;

    const diasRestantes = Math.max(

      0,

      Math.ceil(diferencia / (1000 * 60 * 60 * 24))

    );

    return {

      diasRestantes,

      vencida: diferencia <= 0,

      mostrarAviso: diferencia <= 2 * 24 * 60 * 60 * 1000,

      fechaFin: empresa.prueba_fin,

    };

  }, [empresa]);

  const nombreDia =

    new Intl.DateTimeFormat("es-AR", {

      weekday: "long",

      day: "numeric",

      month: "long",

    }).format(new Date());

  const kpis: KPIItem[] = [

    {

      titulo: "Ventas de hoy",

      valor: formatearPrecio(ventasHoy),

      detalle: `${pedidosHoyValidos.length} pedido(s)`,

      icono: "💰",

      variante: "verde",

      href: "/admin/pedidos",

    },

    {

      titulo: "Ventas del mes",

      valor: formatearPrecio(ventasMes),

      detalle: `${pedidosMesValidos.length} pedido(s)`,

      icono: "📈",

      variante: "azul",

      href: "/admin/pedidos",

    },

    {

      titulo: "Ticket promedio",

      valor: formatearPrecio(

        ticketPromedioMes

      ),

      detalle: "Promedio del mes",

      icono: "🧾",

      variante: "violeta",

      href: "/admin/pedidos",

    },

    {

      titulo: "Saldo por cobrar",

      valor: formatearPrecio(

        saldoPendienteTotal

      ),

      detalle: `${clientesConDeuda.length} cliente(s) con deuda`,

      icono: "💳",

      variante: "naranja",

      href: "/admin/clientes",

    },

    {

      titulo: "Productos activos",

      valor: String(productos.length),

      detalle: productos.some((producto) => producto.controlar_stock !== false)
        ? `${productosStockBajo.length} con stock bajo`
        : "Control de stock deshabilitado",

      icono: "📦",

      variante: "azul",

      href: "/admin/productos",

    },

    {

      titulo: "Clientes",

      valor: String(clientes.length),

      detalle: `${clientesNuevosMes.length} nuevo(s) este mes`,

      icono: "👥",

      variante: "verde",

      href: "/admin/clientes",

    },

    {

      titulo: "Pedidos pendientes",

      valor: String(

        pedidosPendientes.length

      ),

      detalle: `${pedidosDemorados.length} demorado(s)`,

      icono: "⏰",

      variante: "naranja",

      href: "/admin/pedidos",

    },

    {

      titulo: "Ingresos de caja",

      valor: formatearPrecio(

        ingresosCaja

      ),

      detalle: caja

        ? "Caja abierta"

        : "Caja cerrada",

      icono: "💵",

      variante: caja

        ? "verde"

        : "gris",

      href: "/admin/caja",

    },

  ];

  const modulos: ModuloDashboard[] = [

    {

      titulo: "Productos",

      descripcion:

        "Administrá el catálogo, stock e imágenes de tus productos.",

      icono: "📦",

      color: "azul",

      accesos: [

        {

          texto: "👁️ Ver productos",

          href: "/admin/productos",

        },

        {

          texto: "➕ Nuevo producto",

          href: "/admin/productos/nuevo",

        },

        {

          texto: "🏷️ Categorías",

          href: "/admin/categorias",

        },

        {

          texto: "📋 Listas de catálogos",

          href: "/admin/listas-catalogos",

        },

      ],

    },

    {

      titulo: "Clientes",

      descripcion:

        "Gestioná clientes, saldos, historial y cuentas corrientes.",

      icono: "👥",

      color: "verde",

      accesos: [

        {

          texto: "👥 Ver clientes",

          href: "/admin/clientes",

        },

        {

          texto: "➕ Nuevo cliente",

          href: "/admin/clientes/nuevo",

        },

        {

          texto: "📄 Presupuesto para cliente",

          href: "/admin/clientes/presupuesto",

        },

        {

          texto: "💳 Cuentas corrientes",

          href: "/admin/clientes",

        },

      ],

    },

    {

      titulo: "Pedidos",

      descripcion:

        "Creá pedidos, controlá estados y realizá cobros.",

      icono: "🧾",

      color: "violeta",

      accesos: [

        {

          texto: "📋 Ver pedidos",

          href: "/admin/pedidos",

        },

        {

          texto: "➕ Nuevo pedido",

          href: "/admin/pedidos",

        },

        {

          texto: "💳 Cobrar pedidos",

          href: "/admin/pedidos",

        },

      ],

    },

    {

      titulo: "Caja",

      descripcion:

        "Controlá ingresos, movimientos y el estado actual de la caja.",

      icono: "💰",

      color: "naranja",

      accesos: [

        {

          texto: caja

            ? "💵 Ver caja abierta"

            : "🔓 Abrir caja",

          href: "/admin/caja",

        },

        {

          texto: "📈 Ver movimientos",

          href: "/admin/caja",

        },

      ],

    },

    {

      titulo: "Ganancias",

      descripcion:

        "Analizá ventas, costos y la rentabilidad de los productos vendidos.",

      icono: "💹",

      color: "verde",

      accesos: [

        {

          texto: "💰 Ver ganancias",

          href: "/admin/ganancias",

        },

        {

          texto: "📊 Rentabilidad por producto",

          href: "/admin/ganancias",

        },

      ],

    },

    {

      titulo: "Actualización de precios",

      descripcion:

        "Aumentá o disminuí precios minoristas y mayoristas de varios productos y listas a la vez.",

      icono: "📈",

      color: "rosa",

      accesos: [

        {

          texto: "📈 Actualización masiva de precios",

          href: "/admin/productos/actualizacion-masiva",

        },

      ],

    },

  ];

  const alertas: AlertaDashboard[] =

    useMemo(() => {

      const items: AlertaDashboard[] = [];

      if (

        productosStockBajo.length > 0

      ) {

        items.push({

          id: "stock-bajo",

          titulo: `${productosStockBajo.length} producto(s) con stock bajo`,

          descripcion:

            "Revisá los productos que necesitan reposición.",

          tipo: "warning",

        });

      }

      if (pedidosDemorados.length > 0) {

        items.push({

          id: "pedidos-demorados",

          titulo: `${pedidosDemorados.length} pedido(s) demorados`,

          descripcion: `Llevan más de ${HORAS_PEDIDO_DEMORADO} horas abiertos.`,

          tipo: "error",

        });

      }

      if (

        pedidosConPagoPendiente.length > 0

      ) {

        items.push({

          id: "pagos-pendientes",

          titulo: `${pedidosConPagoPendiente.length} pedido(s) sin cobrar completamente`,

          descripcion:

            "Incluye pagos pendientes y parciales.",

          tipo: "warning",

        });

      }

      deudasConAntiguedad.forEach(

        ({

          pedido,

          fechaReferencia,

          diasSinPago,

          vencida15Dias,

        }) => {

          items.push({

            id: `deuda-pedido-${pedido.id}`,

            titulo: pedido.cliente_nombre || "Cliente sin nombre",

            descripcion: `${etiquetaPedido(pedido.id)} · Pedido: ${formatearFechaSoloDia(

              pedido.created_at

            )} · ${

              pedido.estado_pago === "Parcial"

                ? `Último pago: ${formatearFechaSoloDia(

                    fechaReferencia

                  )}`

                : "Sin pagos registrados"

            } · ${diasSinPago} día(s) sin pago`,

            tipo: vencida15Dias ? "error" : "info",

          });

        }

      );

      return items;

    }, [

      productosStockBajo.length,

      pedidosDemorados.length,

      pedidosConPagoPendiente.length,

      deudasConAntiguedad,
      numerosOperacion,

    ]);

  const actividades: ActividadReciente[] =

    useMemo(() => {

      const items: Array<

        ActividadReciente & {

          timestamp: number;

        }

      > = [];

      pedidosPendientes

        .slice(0, 4)

        .forEach((pedido) => {

          items.push({

            id: `pedido-${pedido.id}`,

            titulo: etiquetaPedido(pedido.id),

            descripcion: `${pedido.cliente_nombre} · ${pedido.estado} · ${formatearPrecio(

              Number(pedido.total)

            )}`,

            fecha: formatearFechaCorta(

              pedido.created_at

            ),

            icono: "🧾",

            timestamp: new Date(

              pedido.created_at

            ).getTime(),

          });

        });

      productos

        .slice(0, 3)

        .forEach((producto) => {

          items.push({

            id: `producto-${producto.id}`,

            titulo: "Producto agregado",

            descripcion:

              producto.nombre,

            fecha: formatearFechaCorta(

              producto.created_at

            ),

            icono: "📦",

            timestamp: new Date(

              producto.created_at

            ).getTime(),

          });

        });

      clientes

        .slice(0, 2)

        .forEach((cliente) => {

          items.push({

            id: `cliente-${cliente.id}`,

            titulo: "Cliente registrado",

            descripcion:

              cliente.nombre,

            fecha: formatearFechaCorta(

              cliente.created_at

            ),

            icono: "👤",

            timestamp: new Date(

              cliente.created_at

            ).getTime(),

          });

        });

      return items

        .sort(

          (a, b) =>

            b.timestamp - a.timestamp

        )

        .slice(0, 6)

        .map(

          ({

            timestamp: _timestamp,

            ...actividad

          }) => actividad

        );

    }, [

      pedidosPendientes,

      productos,

      clientes,
      numerosOperacion,

    ]);

  const activarPlanProfesional = async () => {

    if (!empresa) {

      setErrorSuscripcion(

        "No encontramos la empresa asociada a tu cuenta."

      );

      return;

    }

    setActivandoPlan(true);

    setErrorSuscripcion("");

    try {

      const {

        data: { user },

        error: errorUsuario,

      } = await supabase.auth.getUser();

      if (errorUsuario || !user?.email) {

        throw new Error(

          "No pudimos obtener el correo de tu cuenta."

        );

      }

      const respuesta = await fetch(

        "/api/mercadopago/crear-suscripcion",

        {

          method: "POST",

          headers: {

            "Content-Type": "application/json",

          },

          body: JSON.stringify({

            empresaId: empresa.id,

            email: user.email,

          }),

        }

      );

      const data = await respuesta.json();

      if (!respuesta.ok) {

        console.error(

          "Error al iniciar suscripción:",

          data

        );

        throw new Error(

          data?.detalle?.message ||

            data?.error ||

            "No se pudo iniciar la suscripción."

        );

      }

      if (!data?.initPoint) {

        throw new Error(

          "Mercado Pago no devolvió el enlace de pago."

        );

      }

      window.location.href = data.initPoint;

    } catch (error) {

      const mensaje =

        error instanceof Error

          ? error.message

          : "No se pudo iniciar la suscripción.";

      setErrorSuscripcion(mensaje);

      setActivandoPlan(false);

    }

  };

  if (cargando) {

    return (

      <main className="flex min-h-screen items-center justify-center bg-[#F8FAFC] p-8">

        <div className="text-center">

          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-slate-200 border-t-[#2563EB]" />

          <p className="mt-4 text-slate-500">

            Cargando Dashboard PRO...

          </p>

        </div>

      </main>

    );

  }

  if (estadoPrueba?.vencida) {

    return (

      <main className="flex min-h-screen items-center justify-center bg-[#F8FAFC] p-5 text-[#1E293B] sm:p-8">

        <section className="w-full max-w-2xl rounded-3xl border border-red-200 bg-white p-7 text-center shadow-xl sm:p-10">

          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-red-50 text-3xl">

            🔒

          </div>

          <p className="mt-6 text-xs font-black uppercase tracking-[0.2em] text-red-600">

            Suscripción requerida

          </p>

          <h1 className="mt-3 text-3xl font-black text-slate-900">

            Tu prueba gratuita finalizó

          </h1>

          <p className="mx-auto mt-4 max-w-xl text-base leading-7 text-slate-600">

            El período de prueba de ComerSyS terminó el{" "}

            <strong>{formatearFechaSoloDia(estadoPrueba.fechaFin)}</strong>.

            Para continuar usando el panel de administración, activá el Plan

            Profesional.

          </p>

          <div className="mt-8 rounded-2xl bg-slate-50 p-5">

            <p className="text-sm text-slate-500">Plan Profesional</p>

            <p className="mt-1 text-2xl font-black text-slate-900">

              $17.500 por mes

            </p>

          </div>

          <button

            type="button"

            onClick={activarPlanProfesional}

            disabled={activandoPlan}

            className="mt-7 w-full rounded-2xl bg-[#2563EB] px-6 py-4 font-black text-white shadow-md transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"

          >

            {activandoPlan

              ? "Abriendo Mercado Pago..."

              : "Activar Plan Profesional"}

          </button>

          {errorSuscripcion && (

            <p className="mx-auto mt-4 max-w-lg text-sm font-semibold text-red-600">

              {errorSuscripcion}

            </p>

          )}

          <p className="mt-6 text-sm text-slate-500">

            Tus datos permanecen guardados. El acceso se restablecerá cuando la

            suscripción quede activa.

          </p>

        </section>

      </main>

    );

  }

  return (

    <main

      className={`dashboard-comersys min-h-screen p-5 transition-colors sm:p-8 ${

        modoOscuro

          ? "bg-slate-950 text-slate-100"

          : "bg-[#F8FAFC] text-[#1E293B]"

      }`}

    >

      {modoOscuro && (

        <style jsx global>{`

          .dashboard-comersys .bg-white {

            background-color: #0f172a !important;

          }

          .dashboard-comersys .bg-slate-50,

          .dashboard-comersys .bg-slate-100 {

            background-color: #111827 !important;

          }

          .dashboard-comersys .border-slate-100,

          .dashboard-comersys .border-slate-200,

          .dashboard-comersys .border-slate-300 {

            border-color: #334155 !important;

          }

          .dashboard-comersys .text-slate-900,

          .dashboard-comersys .text-slate-800,

          .dashboard-comersys .text-slate-700 {

            color: #f1f5f9 !important;

          }

          .dashboard-comersys .text-slate-600 {

            color: #cbd5e1 !important;

          }

          .dashboard-comersys .text-slate-500,

          .dashboard-comersys .text-slate-400 {

            color: #94a3b8 !important;

          }

          /* Las tarjetas de alertas son claras en ambos temas.
             El tema oscuro no debe blanquear sus títulos ni descripciones. */
          .dashboard-comersys .alertas-legibles .bg-red-50,
          .dashboard-comersys .alertas-legibles .bg-red-50 :is(div, h3, h4, p, strong, span),
          .dashboard-comersys .alertas-legibles .bg-rose-50,
          .dashboard-comersys .alertas-legibles .bg-rose-50 :is(div, h3, h4, p, strong, span) {
            color: #b91c1c !important;
          }

          .dashboard-comersys .alertas-legibles .bg-amber-50,
          .dashboard-comersys .alertas-legibles .bg-amber-50 :is(div, h3, h4, p, strong, span),
          .dashboard-comersys .alertas-legibles .bg-yellow-50,
          .dashboard-comersys .alertas-legibles .bg-yellow-50 :is(div, h3, h4, p, strong, span) {
            color: #b45309 !important;
          }

          .dashboard-comersys .alertas-legibles .bg-blue-50,
          .dashboard-comersys .alertas-legibles .bg-blue-50 :is(div, h3, h4, p, strong, span) {
            color: #1d4ed8 !important;
          }

          .dashboard-comersys input,

          .dashboard-comersys textarea,

          .dashboard-comersys select {

            background-color: #111827 !important;

            border-color: #475569 !important;

            color: #f8fafc !important;

          }

          .dashboard-comersys input::placeholder,

          .dashboard-comersys textarea::placeholder {

            color: #64748b !important;

          }

        `}</style>

      )}

      <div className="mx-auto max-w-7xl space-y-8">

        <HeaderDashboard

          fecha={nombreDia}

          cargando={cargando}

          onActualizar={cargarDashboard}

          nombreEmpresa={empresa?.nombre}

          descripcionEmpresa={empresa?.descripcion}

          rubroEmpresa={empresa?.rubro}

          logo={empresa?.logo}

          portada={empresa?.portada}

          colorPrincipal={

            empresa?.color_principal || "#2563EB"

          }

          colorSecundario={

            empresa?.color_secundario || "#7C3AED"

          }

          slugEmpresa={empresa?.slug}

          whatsapp={empresa?.whatsapp}

          direccion={empresa?.direccion}

          ciudad={empresa?.ciudad}

          provincia={empresa?.provincia}

          horariosSemana={empresa?.horarios_semana}

        />

        {error && (

          <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-red-700">

            {error}

          </div>

        )}

        {empresa?.id === 1 && (

          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">

            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">

              <div>

                <p className="text-xs font-black uppercase tracking-[0.18em] text-slate-400">

                  ALAAN PAZ

                </p>

                <h2 className="mt-1 text-lg font-black text-slate-900">

                  Administración de ComerSys

                </h2>

                <p className="mt-1 text-sm text-slate-500">

                  Acceso privado para administrar suscriptores, pruebas y pagos.

                </p>

              </div>

              <Link

                href="/admin-comersys"

                className="shrink-0 rounded-2xl bg-slate-900 px-5 py-3 text-center text-sm font-black text-white shadow-sm transition hover:bg-slate-800"

              >

                ⚙️ Ir a administración de suscripciones

              </Link>

            </div>

          </section>

        )}

        {empresa?.id === 1 && (
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-black uppercase tracking-[0.18em] text-slate-400">
                  MÓDULO EXCLUSIVO · EMPRESA ID 1
                </p>
                <h2 className="mt-1 text-lg font-black text-slate-900">
                  Catálogos Externos
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Creá y administrá catálogos independientes, solo de consulta por WhatsApp, sin carrito ni Mercado Pago.
                </p>
              </div>
              <Link
                href="/admin-comersys/catalogos-externos"
                className="shrink-0 rounded-2xl bg-[#2563EB] px-5 py-3 text-center text-sm font-black text-white shadow-sm transition hover:bg-blue-700"
              >
                📚 Administrar catálogos externos
              </Link>
            </div>
          </section>
        )}

        {empresa?.id === 1 && (
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-black uppercase tracking-[0.18em] text-slate-400">
                  MÓDULO EXCLUSIVO · EMPRESA ID 1
                </p>
                <h2 className="mt-1 text-lg font-black text-slate-900">
                  Presupuestos Alaan
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Creá presupuestos y remitos de servicios desde un módulo independiente,
                  sin utilizar productos, clientes ni pedidos de ComerSys.
                </p>
              </div>
              <Link
                href="/admin/presupuestos-alaan"
                className="shrink-0 rounded-2xl bg-emerald-700 px-5 py-3 text-center text-sm font-black text-white shadow-sm transition hover:bg-emerald-800"
              >
                📄 Abrir Presupuestos Alaan
              </Link>
            </div>
          </section>
        )}

        {empresa?.id === 1 && (
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-black uppercase tracking-[0.18em] text-slate-400">
                  MÓDULO EXCLUSIVO · EMPRESA ID 1
                </p>
                <h2 className="mt-1 text-lg font-black text-slate-900">
                  Presupuestos de Catálogos
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Creá presupuestos para catálogos online, con planes por cantidad de productos,
                  costo de creación y mantenimiento mensual.
                </p>
              </div>
              <Link
                href="/admin/presupuestos-catalogos"
                className="shrink-0 rounded-2xl bg-[#c70058] px-5 py-3 text-center text-sm font-black text-white shadow-sm transition hover:bg-[#a9004b]"
              >
                📑 Abrir Presupuestos de Catálogos
              </Link>
            </div>
          </section>
        )}

        {empresa?.id === 1 && (
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-black uppercase tracking-[0.18em] text-slate-400">
                  MÓDULO EXCLUSIVO · EMPRESA ID 1
                </p>
                <h2 className="mt-1 text-lg font-black text-slate-900">
                  Organizador Personal
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Agenda, alertas, notas y control de ingresos, gastos y compromisos personales.
                </p>
              </div>
              <button type="button" className="rounded-2xl bg-slate-950 px-5 py-3 font-bold text-cyan-200 hover:bg-slate-800"
                onClick={() => {
                  const office = window.open("/oficina", "ComerSysOficina", "popup,width=1280,height=760,resizable=yes");
                  if (office) office.focus();
                  else window.alert("Permití ventanas emergentes para abrir la oficina.");
                }}>Oficina virtual ↗</button>
              <Link
                href="/admin/organizador-personal"
                className="shrink-0 rounded-2xl bg-indigo-700 px-5 py-3 text-center text-sm font-black text-white shadow-sm transition hover:bg-indigo-800"
              >
                🗓️ Abrir Organizador Personal
              </Link>
            </div>
          </section>
        )}

        {empresa?.id === 1 && (
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-black uppercase tracking-[0.18em] text-slate-400">
                  MÓDULO EXCLUSIVO · EMPRESA ID 1
                </p>
                <h2 className="mt-1 text-lg font-black text-slate-900">
                  Mateando
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Gestión de la fábrica de mates. Empezamos con el catálogo de insumos y sus costos por mate, sin control de stock.
                </p>
              </div>
              <Link
                href="/admin/mateando"
                className="shrink-0 rounded-2xl bg-amber-700 px-5 py-3 text-center text-sm font-black text-white shadow-sm transition hover:bg-amber-800"
              >
                🧉 Abrir Mateando
              </Link>
            </div>
          </section>
        )}

        {estadoPrueba?.mostrarAviso && (

          <section

            className={`rounded-3xl border p-6 shadow-sm ${

              estadoPrueba.vencida

                ? "border-red-300 bg-red-50"

                : estadoPrueba.diasRestantes <= 1

                  ? "border-orange-300 bg-orange-50"

                  : "border-amber-300 bg-amber-50"

            }`}

          >

            <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">

              <div className="flex gap-4">

                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white text-2xl shadow-sm">

                  {estadoPrueba.vencida ? "🔒" : "⏳"}

                </div>

                <div>

                  <p className="text-xs font-black uppercase tracking-[0.18em] text-slate-500">

                    Plan de ComerSys

                  </p>

                  <h2 className="mt-1 text-xl font-black text-slate-900">

                    {estadoPrueba.vencida

                      ? "Tu prueba gratuita finalizó"

                      : estadoPrueba.diasRestantes === 1

                        ? "Te queda 1 día de prueba gratuita"

                        : `Te quedan ${estadoPrueba.diasRestantes} días de prueba gratuita`}

                  </h2>

                  <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">

                    {estadoPrueba.vencida

                      ? "Activá el Plan Profesional para continuar usando ComerSys."

                      : `Tu prueba termina el ${formatearFechaSoloDia(

                          estadoPrueba.fechaFin

                        )}. Podés activar el Plan Profesional por $17.500 por mes.`}

                  </p>

                </div>

              </div>

              <div className="shrink-0">

                <button

                  type="button"

                  onClick={activarPlanProfesional}

                  disabled={activandoPlan}

                  className="rounded-2xl bg-[#2563EB] px-6 py-3 text-center font-black text-white shadow-md transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"

                >

                  {activandoPlan

                    ? "Abriendo Mercado Pago..."

                    : "Activar Profesional · $17.500"}

                </button>

                {errorSuscripcion && (

                  <p className="mt-2 max-w-xs text-sm font-semibold text-red-600">

                    {errorSuscripcion}

                  </p>

                )}

              </div>

            </div>

          </section>

        )}

        <KPICards items={kpis} />

        <ModuleGrid modulos={modulos} />

        <div className="grid gap-6 xl:grid-cols-[1fr_1.15fr]">

          <div className="alertas-legibles">
            <AlertsPanel alertas={alertas} />
          </div>

          <RecentActivity

            actividades={actividades}

          />

        </div>

        <div className="grid gap-6 xl:grid-cols-[1.25fr_1fr]">

          <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">

            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-5">

              <div>

                <h2 className="text-xl font-bold">

                  Agenda del día

                </h2>

                <p className="mt-1 text-sm text-slate-500">

                  Pedidos que necesitan seguimiento.

                </p>

              </div>

              <Link

                href="/admin/pedidos"

                className="text-sm font-semibold text-[#2563EB]"

              >

                Ver todos

              </Link>

            </div>

            {pedidosPendientes.length === 0 ? (

              <div className="p-10 text-center text-slate-500">

                No hay pedidos pendientes.

              </div>

            ) : (

              <div className="divide-y divide-slate-100">

                {pedidosPendientes

                  .slice(0, 6)

                  .map((pedido) => {

                    const demorado =

                      pedidosDemorados.some(

                        (item) =>

                          item.id === pedido.id

                      );

                    return (

                      <article

                        key={pedido.id}

                        className="p-6"

                      >

                        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">

                          <div>

                            <div className="flex flex-wrap items-center gap-2">

                              <h3 className="font-bold">

                                                                 {etiquetaPedido(pedido.id)}
                              </h3>

                              <span

                                className={`rounded-full px-3 py-1 text-xs font-semibold ${clasesEstado(

                                  pedido.estado

                                )}`}

                              >

                                {

                                  pedido.estado

                                }

                              </span>

                              {pedido.estado_pago !==

                                "Pagado" && (

                                <span className="rounded-full bg-red-100 px-3 py-1 text-xs font-semibold text-red-700">

                                  Pago{" "}

                                  {pedido.estado_pago.toLowerCase()}

                                </span>

                              )}

                              {demorado && (

                                <span className="rounded-full bg-orange-100 px-3 py-1 text-xs font-semibold text-orange-700">

                                  Demorado

                                </span>

                              )}

                            </div>

                            <p className="mt-2 text-sm text-slate-500">

                              {

                                pedido.cliente_nombre

                              }{" "}

                              ·{" "}

                              {formatearFecha(

                                pedido.created_at

                              )}

                            </p>

                          </div>

                          <div className="flex flex-col gap-2 sm:items-end">

                            <p className="text-xl font-bold">

                              {formatearPrecio(

                                Number(

                                  pedido.total

                                )

                              )}

                            </p>

                            <Link

                              href={`/admin/pedidos/${pedido.id}`}

                              className="rounded-xl bg-[#2563EB] px-4 py-2 text-center text-sm font-semibold text-white"

                            >

                              Abrir pedido

                            </Link>

                          </div>

                        </div>

                      </article>

                    );

                  })}

              </div>

            )}

          </section>

          <div className="space-y-6">

            <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">

              <div className="flex items-start justify-between gap-4">

                <div>

                  <h2 className="text-xl font-bold">

                    Estado de la caja

                  </h2>

                  <p className="mt-1 text-sm text-slate-500">

                    Situación actual

                  </p>

                </div>

                <span

                  className={`rounded-full px-3 py-1 text-xs font-semibold ${

                    caja

                      ? "bg-green-100 text-green-700"

                      : "bg-slate-100 text-slate-600"

                  }`}

                >

                  {caja

                    ? "Abierta"

                    : "Cerrada"}

                </span>

              </div>

              {caja ? (

                <div className="mt-5 space-y-4">

                  <div className="rounded-2xl bg-green-50 p-5">

                    <p className="text-sm text-green-700">

                      Ingresos registrados

                    </p>

                    <p className="mt-2 text-3xl font-bold text-green-700">

                      {formatearPrecio(

                        ingresosCaja

                      )}

                    </p>

                  </div>

                  <p className="text-sm text-slate-500">

                    Abierta el{" "}

                    {formatearFecha(

                      caja.abierta_at

                    )}

                  </p>

                  <Link

                    href="/admin/caja"

                    className="block rounded-xl bg-slate-900 px-5 py-3 text-center font-semibold text-white"

                  >

                    Ver Caja PRO

                  </Link>

                </div>

              ) : (

                <div className="mt-5 rounded-2xl bg-slate-50 p-5 text-center">

                  <p className="font-semibold">

                    La caja está cerrada

                  </p>

                  <Link

                    href="/admin/caja"

                    className="mt-4 inline-block rounded-xl bg-[#2563EB] px-5 py-3 font-semibold text-white"

                  >

                    Abrir caja

                  </Link>

                </div>

              )}

            </section>

            <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">

              <h2 className="text-xl font-bold">

                Destacados del mes

              </h2>

              <div className="mt-5 space-y-4">

                <Destacado

                  titulo="Producto más vendido"

                  principal={

                    productoMasVendido?.nombre ||

                    "Sin ventas registradas"

                  }

                  detalle={

                    productoMasVendido

                      ? `${productoMasVendido.cantidad} unidad(es) · ${formatearPrecio(

                          productoMasVendido.total

                        )}`

                      : "Todavía no hay información suficiente."

                  }

                  icono="🏆"

                />

                <Destacado

                  titulo="Mejor cliente"

                  principal={

                    clientePrincipal?.nombre ||

                    "Sin clientes"

                  }

                  detalle={

                    clientePrincipal

                      ? `${formatearPrecio(

                          Number(

                            clientePrincipal.total_comprado ||

                              0

                          )

                        )} comprado`

                      : "Todavía no hay información suficiente."

                  }

                  icono="⭐"

                />

                <Destacado

                  titulo="Productos nuevos"

                  principal={`${productosNuevos.length} producto(s)`}

                  detalle="Agregados durante los últimos 30 días."

                  icono="🆕"

                />

              </div>

            </section>

          </div>

        </div>

      </div>

    </main>

  );

}

function obtenerInicioDelDia() {

  const fecha = new Date();

  fecha.setHours(0, 0, 0, 0);

  return fecha.toISOString();

}

function obtenerInicioDelMes() {

  const fecha = new Date();

  fecha.setDate(1);

  fecha.setHours(0, 0, 0, 0);

  return fecha.toISOString();

}

function formatearPrecio(

  precio: number

) {

  return new Intl.NumberFormat("es-AR", {

    style: "currency",

    currency: "ARS",

    minimumFractionDigits: 0,

    maximumFractionDigits: 2,

  }).format(precio);

}

function formatearFecha(

  fecha: string

) {

  return new Intl.DateTimeFormat("es-AR", {

    dateStyle: "short",

    timeStyle: "short",

  }).format(new Date(fecha));

}

function formatearFechaCorta(

  fecha: string

) {

  return new Intl.DateTimeFormat("es-AR", {

    day: "2-digit",

    month: "2-digit",

    hour: "2-digit",

    minute: "2-digit",

  }).format(new Date(fecha));

}

function formatearFechaSoloDia(

  fecha: string

) {

  return new Intl.DateTimeFormat("es-AR", {

    day: "2-digit",

    month: "2-digit",

    year: "numeric",

  }).format(new Date(fecha));

}

function clasesEstado(

  estado: string

) {

  switch (estado) {

    case "Pendiente":

      return "bg-amber-100 text-amber-700";

    case "Confirmado":

      return "bg-blue-100 text-blue-700";

    case "Preparando":

      return "bg-violet-100 text-violet-700";

    case "Listo":

      return "bg-cyan-100 text-cyan-700";

    case "Entregado":

      return "bg-green-100 text-green-700";

    case "Cancelado":

      return "bg-red-100 text-red-700";

    default:

      return "bg-slate-100 text-slate-700";

  }

}

function Destacado({

  titulo,

  principal,

  detalle,

  icono,

}: {

  titulo: string;

  principal: string;

  detalle: string;

  icono: string;

}) {

  return (

    <div className="rounded-2xl bg-slate-50 p-4">

      <div className="flex gap-3">

        <span className="text-2xl">

          {icono}

        </span>

        <div>

          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">

            {titulo}

          </p>

          <p className="mt-1 font-bold">

            {principal}

          </p>

          <p className="mt-1 text-sm text-slate-500">

            {detalle}

          </p>

        </div>

      </div>

    </div>

  );

}