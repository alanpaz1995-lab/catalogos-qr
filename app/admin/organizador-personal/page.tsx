"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";

type EstadoAcceso = "verificando" | "autorizado" | "denegado";
type TipoActividad = "Tarea" | "Evento" | "Pago" | "Compra" | "Venta" | "Nota";

const diasSemana = ["L", "M", "M", "J", "V", "S", "D"];
const opciones: { etiqueta: string; icono: string }[] = [
  { etiqueta: "Inicio", icono: "🏠" },
  { etiqueta: "Alertas", icono: "🔔" },
  { etiqueta: "Tareas", icono: "✅" },
  { etiqueta: "Eventos", icono: "📅" },
  { etiqueta: "Notas", icono: "📝" },
  { etiqueta: "Ingresos", icono: "📈" },
  { etiqueta: "Gastos", icono: "📉" },
  { etiqueta: "Por cobrar", icono: "🤝" },
  { etiqueta: "Por pagar", icono: "💳" },
  { etiqueta: "Clientes", icono: "👥" },
  { etiqueta: "Fechas de pago de suscripciones", icono: "🔁" },
];

function claveDia(fecha: Date) {
  const y = fecha.getFullYear();
  const m = String(fecha.getMonth() + 1).padStart(2, "0");
  const d = String(fecha.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export default function OrganizadorPersonalPage() {
  const [estadoAcceso, setEstadoAcceso] = useState<EstadoAcceso>("verificando");
  const [mensajeError, setMensajeError] = useState("");
  const [mesVisible, setMesVisible] = useState(() => {
    const hoy = new Date();
    return new Date(hoy.getFullYear(), hoy.getMonth(), 1);
  });
  const [fechaElegida, setFechaElegida] = useState(() => claveDia(new Date()));
  const [tipoElegido, setTipoElegido] = useState<TipoActividad | null>(null);
  const [seccionActiva, setSeccionActiva] = useState("Inicio");

  useEffect(() => {
    let activo = true;
    async function comprobar() {
      try {
        const { data: { session }, error } = await supabase.auth.getSession();
        if (error || !session?.access_token) throw new Error("Iniciá sesión para ingresar.");
        const respuesta = await fetch("/api/empresa/dashboard", {
          headers: { Authorization: `Bearer ${session.access_token}` },
          cache: "no-store",
        });
        const datos: { ok?: boolean; empresa?: { id?: number } } = await respuesta.json();
        if (!respuesta.ok || datos.ok !== true || datos.empresa?.id !== 1) {
          throw new Error("Este módulo es privado y no está disponible para esta cuenta.");
        }
        if (activo) setEstadoAcceso("autorizado");
      } catch (error) {
        if (activo) {
          setMensajeError(error instanceof Error ? error.message : "No se pudo verificar el acceso.");
          setEstadoAcceso("denegado");
        }
      }
    }
    void comprobar();
    return () => { activo = false; };
  }, []);

  const calendario = useMemo(() => {
    const primerDia = new Date(mesVisible.getFullYear(), mesVisible.getMonth(), 1);
    const espacioInicial = (primerDia.getDay() + 6) % 7;
    const cantidadDias = new Date(mesVisible.getFullYear(), mesVisible.getMonth() + 1, 0).getDate();
    const celdas: Array<{ clave: string; dia: number } | null> = Array.from({ length: espacioInicial }, () => null);
    for (let dia = 1; dia <= cantidadDias; dia++) {
      const fecha = new Date(mesVisible.getFullYear(), mesVisible.getMonth(), dia);
      celdas.push({ clave: claveDia(fecha), dia });
    }
    return celdas;
  }, [mesVisible]);

  const cambiarMes = (pasos: number) => {
    setMesVisible((actual) => new Date(actual.getFullYear(), actual.getMonth() + pasos, 1));
    setTipoElegido(null);
  };

  if (estadoAcceso === "verificando") {
    return <main className="min-h-screen bg-slate-50 p-10 text-center text-slate-600">Verificando acceso al Organizador Personal...</main>;
  }
  if (estadoAcceso === "denegado") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <section className="max-w-lg rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-2xl font-bold text-slate-900">Acceso restringido</h1>
          <p className="mt-3 text-slate-600">{mensajeError}</p>
          <Link href="/admin" className="mt-6 inline-block rounded-xl bg-slate-900 px-5 py-3 font-bold text-white">Volver al panel</Link>
        </section>
      </main>
    );
  }

  const tituloMes = new Intl.DateTimeFormat("es-AR", { month: "long", year: "numeric" }).format(mesVisible);
  const fechaTexto = new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${fechaElegida}T12:00:00Z`));

  return (
    <main className="min-h-screen bg-slate-100 p-3 text-slate-900 sm:p-5 2xl:p-7">
      <div className="mx-auto max-w-[2200px]">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-indigo-700">ComerSyS · Módulo privado</p>
            <h1 className="text-2xl font-black sm:text-3xl">Organizador Personal</h1>
          </div>
          <Link href="/admin" className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold hover:bg-slate-50">← Volver a ComerSyS</Link>
        </div>

        <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Segunda etapa: navegación y secciones de clientes, cobros, pagos y suscripciones. Los datos todavía no se guardan; falta implementar la base privada y la autorización del servidor.
        </p>

        <div className="grid gap-4 xl:grid-cols-[175px_240px_minmax(0,1fr)_340px] 2xl:grid-cols-[200px_280px_minmax(0,1fr)_390px]">
          <aside className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-black uppercase tracking-wide text-slate-500">Panel principal</h2>
            <nav className="space-y-1">
              {opciones.map(({ etiqueta, icono }) => (
                <button key={etiqueta} type="button" onClick={() => setSeccionActiva(etiqueta)} aria-current={seccionActiva === etiqueta ? "page" : undefined}
                  className={`flex w-full items-center gap-2 rounded-xl px-3 py-3 text-left text-sm font-semibold transition hover:bg-indigo-50 ${seccionActiva === etiqueta ? "bg-indigo-50 text-indigo-800" : "text-slate-600"}`}>
                  <span aria-hidden="true">{icono}</span><span>{etiqueta}</span>
                </button>
              ))}
            </nav>
          </aside>

          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="text-lg font-black">🔔 Próximas alertas</h2>
            <p className="mt-1 text-xs text-slate-500">Vencimientos, tareas y eventos por orden de fecha</p>
            <div className="mt-5 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center text-sm text-slate-500">
              Tus alertas aparecerán acá cuando activemos el guardado de datos.
            </div>
          </section>

          <section className="min-w-0 space-y-4">
            {seccionActiva !== "Inicio" && (
              <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-5 shadow-sm">
                <h2 className="text-xl font-black text-indigo-950">{seccionActiva}</h2>
                {seccionActiva === "Clientes" ? (
                  <>
                    <p className="mt-2 text-sm text-indigo-900">Acá vas a tener tu agenda de personas y clientes, con sus datos de contacto y el historial de lo que te deben o les debés.</p>
                    <p className="mt-4 rounded-xl bg-white p-4 text-sm text-slate-600">Todavía no hay clientes registrados en el organizador. El formulario y el guardado privado se incorporarán en la siguiente etapa.</p>
                  </>
                ) : seccionActiva === "Fechas de pago de suscripciones" ? (
                  <>
                    <p className="mt-2 text-sm text-indigo-900">Control de servicios recurrentes: importe, moneda, fecha de renovación, frecuencia, medio de pago y renovación automática.</p>
                    <div className="mt-4 grid gap-2 sm:grid-cols-2">
                      <div className="rounded-xl bg-white p-4"><p className="text-xs font-semibold text-slate-500">Total mensual en pesos</p><p className="mt-2 text-lg font-bold text-slate-800">Sin datos</p></div>
                      <div className="rounded-xl bg-white p-4"><p className="text-xs font-semibold text-slate-500">Total mensual en dólares</p><p className="mt-2 text-lg font-bold text-slate-800">Sin datos</p></div>
                    </div>
                    <p className="mt-3 rounded-xl bg-white p-4 text-sm text-slate-600">Todavía no hay suscripciones cargadas. Cuando habilitemos el guardado, se mostrarán por próximo vencimiento y se conectarán con las alertas y el calendario.</p>
                  </>
                ) : (
                  <p className="mt-2 text-sm text-indigo-900">Seleccionaste {seccionActiva}. Esta sección se conectará con los registros reales del organizador en una próxima etapa.</p>
                )}
              </div>
            )}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-xl font-black">Control general</h2>
              <p className="mt-1 text-sm text-slate-500">Notas, eventos, movimientos y compromisos</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                {[{ t: "Ingresos", v: "$ —", c: "text-emerald-700" }, { t: "Egresos", v: "$ —", c: "text-rose-700" }, { t: "Saldo disponible", v: "$ —", c: "text-indigo-700" }].map(item => (
                  <div key={item.t} className="rounded-xl bg-slate-50 p-4">
                    <p className="text-xs font-bold text-slate-500">{item.t}</p>
                    <p className={`mt-2 text-xl font-black ${item.c}`}>{item.v}</p>
                  </div>
                ))}
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 p-4">
                  <h3 className="font-bold">🤝 Por cobrar</h3>
                  <p className="mt-1 text-xs text-slate-500">Pendientes ordenados por vencimiento más próximo.</p>
                  <div className="mt-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-500">No hay cobros registrados todavía.</div>
                </div>
                <div className="rounded-xl border border-slate-200 p-4">
                  <h3 className="font-bold">💳 Por pagar</h3>
                  <p className="mt-1 text-xs text-slate-500">Deudas y cuotas pendientes, con vencidas primero.</p>
                  <div className="mt-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-500">No hay pagos pendientes registrados todavía.</div>
                </div>
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-black">Carga rápida</h2>
              <p className="mt-1 text-sm text-slate-500">Desde acá vas a registrar una nota, evento, ingreso, gasto o deuda.</p>
              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {["📝 Nota", "📅 Evento", "✅ Tarea", "📈 Ingreso", "📉 Gasto", "💳 Deuda"].map(texto => (
                  <div key={texto} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-center text-sm font-bold text-slate-600">{texto}</div>
                ))}
              </div>
              <p className="mt-3 text-xs text-slate-500">Los formularios y el guardado se habilitarán en la siguiente etapa.</p>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-black capitalize">{tituloMes}</h2>
              <div className="flex gap-1">
                <button type="button" onClick={() => cambiarMes(-1)} aria-label="Mes anterior" className="rounded-lg bg-slate-100 px-3 py-2 font-bold hover:bg-slate-200">‹</button>
                <button type="button" onClick={() => cambiarMes(1)} aria-label="Mes siguiente" className="rounded-lg bg-slate-100 px-3 py-2 font-bold hover:bg-slate-200">›</button>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-7 gap-1 text-center">
              {diasSemana.map((dia, idx) => <div key={idx} className="py-2 text-xs font-bold text-slate-400">{dia}</div>)}
              {calendario.map((celda, idx) => (
                celda ? (
                  <button key={celda.clave} type="button" title={`${celda.dia}: sin actividades registradas`} onClick={() => { setFechaElegida(celda.clave); setTipoElegido(null); }}
                    className={`group relative aspect-square rounded-lg text-sm font-semibold transition hover:bg-indigo-100 ${fechaElegida === celda.clave ? "bg-indigo-700 text-white hover:bg-indigo-800" : "text-slate-700"}`}>
                    {celda.dia}
                  </button>
                ) : <div key={`vacio-${idx}`} />
              ))}
            </div>
            <div className="mt-5 rounded-xl border border-indigo-100 bg-indigo-50 p-4">
              <p className="text-xs font-bold uppercase text-indigo-700">Fecha seleccionada</p>
              <p className="mt-1 font-black capitalize">{fechaTexto}</p>
              <p className="mt-2 text-xs text-slate-600">¿Qué querés registrar en esta fecha?</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {(["Tarea", "Evento", "Pago", "Compra", "Venta", "Nota"] as TipoActividad[]).map(tipo => (
                  <button type="button" key={tipo} onClick={() => setTipoElegido(tipo)} className={`rounded-lg border px-3 py-2 text-xs font-bold ${tipoElegido === tipo ? "border-indigo-700 bg-indigo-700 text-white" : "border-indigo-200 bg-white text-indigo-800"}`}>{tipo}</button>
                ))}
              </div>
              {tipoElegido && <p className="mt-3 text-xs font-semibold text-indigo-800">Seleccionaste «{tipoElegido}» para esta fecha. El formulario se implementará en la siguiente etapa.</p>}
            </div>
            <p className="mt-3 text-xs text-slate-500">Cuando haya actividades, los días estarán marcados y mostrarán un resumen flotante al pasar el mouse.</p>
          </section>
        </div>
      </div>
    </main>
  );
}
