"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { supabase } from "@/lib/supabase/client";

type Estado = "verificando" | "autorizado" | "denegado" | "error";
type Venta = { id:string; nombre_producto:string; cantidad:number; fecha_venta:string; total_venta:number; costo_total:number; ganancia_bruta:number };
type Pago = { venta_id:string; monto:number; fecha_pago:string };
type Cierre = { id:string; nombre_socio:string; porcentaje_socio:number; fecha_cierre:string; total_ventas:number; total_costos:number; ganancia_bruta:number; importe_socio:number; fondo_gastos:number; importe_propietario:number };
type PagoSocio = { id:string; liquidacion_id:string; monto:number; fecha_pago:string; observaciones:string|null };
type Detalle = { id:string; liquidacion_id:string; venta_id:string; nombre_producto:string; cantidad:number; total_venta:number; costo_total:number; ganancia_bruta:number; importe_socio:number };
const ars = (n:number)=>new Intl.NumberFormat("es-AR",{style:"currency",currency:"ARS"}).format(n);
const nro = (n:unknown)=>Number(n)||0;
const fecha = (s:string)=>new Date(s).toLocaleString("es-AR",{timeZone:"America/Argentina/Cordoba",day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"});
export default function MateandoGananciasPage(){
 const [estado,setEstado]=useState<Estado>("verificando");
 const [menuAbierto,setMenuAbierto]=useState(false);
 const [cargando,setCargando]=useState(true);
 const [mensaje,setMensaje]=useState("");
 const [error,setError]=useState("");
 const [ventas,setVentas]=useState<Venta[]>([]);
 const [pagos,setPagos]=useState<Pago[]>([]);
 const [cierres,setCierres]=useState<Cierre[]>([]);
 const [detalles,setDetalles]=useState<Detalle[]>([]);
 const [pagosSocio,setPagosSocio]=useState<PagoSocio[]>([]);
 const [socio,setSocio]=useState<{nombre:string;porcentaje:number}|null>(null);
 const [cierrePago,setCierrePago]=useState<string|null>(null);
 const [monto,setMonto]=useState("");
 const [observaciones,setObservaciones]=useState("");
 const [guardando,setGuardando]=useState(false);
 const [cerrando,setCerrando]=useState(false);
 const [fechaHoy,setFechaHoy]=useState("");
 useEffect(()=>{
  const obtenerHoy=()=>{
   const parts=new Intl.DateTimeFormat("en-US",{timeZone:"America/Argentina/Cordoba",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
   const p=(t:string)=>parts.find(x=>x.type===t)?.value||"";
   setFechaHoy(`${p("year")}-${p("month")}-${p("day")}`);
  };
  obtenerHoy();
 },[]);
 const cargar=useCallback(async()=>{
  setCargando(true);setError("");
  try{
   const r=await Promise.all([
    supabase.from("mateando_ventas").select("id,nombre_producto,cantidad,fecha_venta,total_venta,costo_total,ganancia_bruta").order("fecha_venta",{ascending:false}),
    supabase.from("mateando_venta_pagos").select("venta_id,monto,fecha_pago"),
    supabase.from("mateando_liquidaciones").select("id,nombre_socio,porcentaje_socio,fecha_cierre,total_ventas,total_costos,ganancia_bruta,importe_socio,fondo_gastos,importe_propietario").order("fecha_cierre",{ascending:false}),
    supabase.from("mateando_liquidacion_detalles").select("id,liquidacion_id,venta_id,nombre_producto,cantidad,total_venta,costo_total,ganancia_bruta,importe_socio"),
    supabase.from("mateando_pagos_socios").select("id,liquidacion_id,monto,fecha_pago,observaciones").order("fecha_pago",{ascending:true}),
    supabase.from("mateando_socios").select("nombre,porcentaje").eq("activo",true).maybeSingle()
   ]);
   const falla=r.find(x=>x.error);
   if(falla?.error)throw falla.error;
   setVentas((r[0].data||[]) as Venta[]);setPagos((r[1].data||[]) as Pago[]);setCierres((r[2].data||[]) as Cierre[]);
   setDetalles((r[3].data||[]) as Detalle[]);setPagosSocio((r[4].data||[]) as PagoSocio[]);
   setSocio(r[5].data as {nombre:string;porcentaje:number}|null);
  }catch(e){setError(e instanceof Error?e.message:"No se pudo cargar Ganancias.");}
  finally{setCargando(false)}
 },[]);
 useEffect(()=>{let activo=true;(async()=>{
  const {data:{user},error:e}=await supabase.auth.getUser();
  if(!activo)return;
  if(e||!user){setEstado("denegado");return}
  const {data,error:ea}=await supabase.from("mateando_autorizados").select("usuario_id").eq("usuario_id",user.id).maybeSingle();
  if(!activo)return;
  if(ea){setEstado("error");return}
  setEstado(data?"autorizado":"denegado");
 })();return()=>{activo=false}},[]);
 useEffect(()=>{if(estado==="autorizado")void cargar()},[estado,cargar]);
 const cobrados=useMemo(()=>ventas.map(v=>{
  const recibido=pagos.filter(p=>p.venta_id===v.id).reduce((a,p)=>a+nro(p.monto),0);
  return {...v,recibido,completa:Math.round(recibido*100)>=Math.round(nro(v.total_venta)*100)};
 }),[ventas,pagos]);
 const liquidadas=new Set(detalles.map(d=>d.venta_id));
 const candidatas=cobrados.filter(v=>v.completa&&!liquidadas.has(v.id));
 const sum=(xs:number[])=>xs.reduce((a,b)=>a+b,0);
 const hoyEsSabado=fechaHoy?new Date(`${fechaHoy}T12:00:00Z`).getUTCDay()===6:false;
 const gananciaCandidatas=sum(candidatas.map(v=>nro(v.ganancia_bruta)));
 const porcentajeSocio=nro(socio?.porcentaje);
 const importeSocioEstimado=sum(candidatas.map(v=>Math.round(nro(v.ganancia_bruta)*porcentajeSocio)/100));
 const fondoEstimado=Math.round(gananciaCandidatas*10)/100;
 const propietarioEstimado=gananciaCandidatas-importeSocioEstimado-fondoEstimado;
 const tienePerdidas=candidatas.some(v=>nro(v.ganancia_bruta)<0);
 const cierreHoy=cierres.some(c=>c.fecha_cierre===fechaHoy);
 const listoParaCerrar=Boolean(hoyEsSabado&&socio&&!cierreHoy&&candidatas.length>0&&!tienePerdidas&&!cerrando);
 async function cerrarSemana(){
  if(!listoParaCerrar||!fechaHoy)return;
  if(!window.confirm(`¿Confirmás el cierre del sábado ${fechaHoy}? Se liquidarán las ventas totalmente cobradas que correspondan y se generará una deuda a favor del socio. Esta acción no registra un pago al socio.`))return;
  setCerrando(true);setError("");setMensaje("");
  try{
   const {error:e}=await supabase.rpc("mateando_cerrar_semana",{p_fecha_cierre:fechaHoy});
   if(e)throw e;
   await cargar();
   setMensaje("Cierre semanal registrado. Ahora podés consultar la liquidación y registrar las entregas al socio.");
  }catch(e){setError(e instanceof Error?e.message:"No se pudo cerrar la semana.")}
  finally{setCerrando(false)}
 }
 const cierreTotal=sum(cierres.map(c=>nro(c.importe_socio)));
 const abonadoTotal=sum(pagosSocio.map(p=>nro(p.monto)));
 const saldoTotal=Math.max(0,Math.round((cierreTotal-abonadoTotal)*100)/100);
 const deuda=(c:Cierre)=>Math.max(0,Math.round((nro(c.importe_socio)-sum(pagosSocio.filter(p=>p.liquidacion_id===c.id).map(p=>nro(p.monto))))*100)/100);
 async function registrarPago(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!cierrePago||guardando)return;
  const numero=Number(monto);const liquidacion=cierres.find(c=>c.id===cierrePago);
  if(!liquidacion||!Number.isFinite(numero)||numero<=0||Math.round(numero*100)!==numero*100||numero>deuda(liquidacion)){setError("Ingresá un importe válido que no supere el saldo.");return}
  setGuardando(true);setError("");setMensaje("");
  try{
   const {error:e}=await supabase.rpc("mateando_registrar_pago_socio",{p_liquidacion_id:cierrePago,p_monto:numero,p_observaciones:observaciones.trim()||null});
   if(e)throw e;
   setMensaje(`Entrega de ${ars(numero)} registrada correctamente.`);setCierrePago(null);setMonto("");setObservaciones("");await cargar();
  }catch(e){setError(e instanceof Error?e.message:"No se pudo registrar el pago.")}
  finally{setGuardando(false)}
 }
 if(estado!=="autorizado")return <main className="flex min-h-screen items-center justify-center bg-[#080b11] p-5 text-slate-100"><section className="max-w-lg rounded-2xl border border-white/10 bg-[#151b26] p-8 text-center"><h1 className="text-xl font-bold">{estado==="verificando"?"Verificando acceso a Mateando...":estado==="error"?"No se pudo comprobar el acceso":"Acceso restringido"}</h1><Link href="/admin" className="mt-4 inline-block text-indigo-300">Volver a ComerSyS</Link></section></main>;
 return <main className="min-h-screen bg-[#080b11] text-slate-100"><div className="mx-auto flex min-h-screen w-full max-w-[1900px] flex-col lg:flex-row">
 <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 lg:hidden"><b>🧉 Mateando</b><button type="button" onClick={()=>setMenuAbierto(v=>!v)} className="rounded-xl border border-white/20 px-4 py-2">☰ Menú</button></div>
 <aside className={`${menuAbierto?"block":"hidden"} w-full shrink-0 border-b border-white/10 bg-[#10151f] lg:sticky lg:top-0 lg:block lg:h-screen lg:w-[260px] lg:overflow-y-auto lg:border-b-0 lg:border-r`}><div className="flex min-h-full flex-col px-4 py-6"><div className="mb-8 hidden lg:block"><p className="text-2xl font-black">🧉 Mateando</p><p className="mt-1 text-xs text-slate-400">Gestión de fabricación</p></div><nav className="space-y-5 text-sm" aria-label="Navegación de Mateando">
 <Link href="/admin/mateando" className="block rounded-xl px-3 py-3 font-bold hover:bg-white/10">🏠 Inicio</Link>
 <div><p className="px-3 text-xs font-black uppercase tracking-widest text-slate-500">Insumos Brutos</p><Link href="/admin/mateando/insumos-brutos" className="block rounded-xl px-3 py-3 hover:bg-white/10">📦 Registrar y consultar compras</Link></div>
 <div><p className="px-3 text-xs font-black uppercase tracking-widest text-slate-500">Insumos</p><Link href="/admin/mateando/insumos" className="block rounded-xl px-3 py-3 hover:bg-white/10">➕ Cargar insumos</Link><Link href="/admin/mateando/insumos" className="block rounded-xl px-3 py-3 hover:bg-white/10">✏️ Editar insumos</Link></div>
 <div><p className="px-3 text-xs font-black uppercase tracking-widest text-slate-500">Productos</p><Link href="/admin/mateando/productos" className="block rounded-xl px-3 py-3 hover:bg-white/10">➕ Crear producto</Link><Link href="/admin/mateando/productos" className="block rounded-xl px-3 py-3 hover:bg-white/10">🧉 Ver productos</Link></div>
 <div><p className="px-3 text-xs font-black uppercase tracking-widest text-slate-500">Ventas</p><Link href="/admin/mateando/ventas" className="block rounded-xl px-3 py-3 hover:bg-white/10">💰 Historial y cobros</Link></div>
 <div><p className="px-3 text-xs font-black uppercase tracking-widest text-slate-500">Ganancias</p><Link href="/admin/mateando/ganancias" className="block rounded-xl bg-indigo-600 px-3 py-3 font-bold">📊 Cierres semanales</Link></div>
 <div><p className="px-3 text-xs font-black uppercase tracking-widest text-slate-500">Socio</p><Link href="/admin/mateando/socio" className="block rounded-xl px-3 py-3 hover:bg-white/10">🤝 Configurar socio</Link></div>
 </nav><Link href="/admin" className="mt-8 block border-t border-white/10 px-3 pt-5 text-sm text-slate-400 lg:mt-auto">← Volver a ComerSyS</Link></div></aside>
 <section className="min-w-0 flex-1 px-4 py-6 sm:px-8 lg:px-10 lg:py-10"><div className="mx-auto max-w-[1450px] space-y-6">
 <header className="rounded-3xl border border-indigo-400/15 bg-gradient-to-br from-[#111827] via-[#17213a] to-[#201b4b] p-6 sm:p-8"><p className="text-xs font-black uppercase tracking-[0.2em] text-indigo-300">Fábrica de mates</p><h1 className="mt-2 text-3xl font-black">📊 Ganancias</h1><p className="mt-2 text-sm text-slate-300">Cierres semanales, rendiciones de los sábados y cuenta corriente del socio.</p></header>
 {mensaje&&<div role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 p-4 text-sm text-emerald-200">{mensaje}</div>}
 {error&&<div role="alert" className="rounded-xl border border-red-500/30 bg-red-950/30 p-4 text-sm text-red-200">{error}</div>}
 {cargando?<p className="rounded-2xl bg-[#151b26] p-8">Cargando ganancias...</p>:<>
 <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
 <div className="rounded-2xl border border-white/10 bg-[#151b26] p-5"><p className="text-xs text-slate-400">Ventas cobradas sin liquidar</p><p className="mt-2 text-xl font-black">{candidatas.length}</p></div>
 <div className="rounded-2xl border border-white/10 bg-[#151b26] p-5"><p className="text-xs text-slate-400">Ganancia bruta por liquidar</p><p className="mt-2 text-xl font-black">{ars(sum(candidatas.map(v=>nro(v.ganancia_bruta))))}</p></div>
 <div className="rounded-2xl border border-white/10 bg-[#151b26] p-5"><p className="text-xs text-slate-400">Importe liquidado al socio</p><p className="mt-2 text-xl font-black">{ars(cierreTotal)}</p></div>
 <div className="rounded-2xl border border-white/10 bg-[#151b26] p-5"><p className="text-xs text-slate-400">Deuda pendiente con el socio</p><p className="mt-2 text-xl font-black text-amber-300">{ars(saldoTotal)}</p></div>
 </div>
 <section className="space-y-3 rounded-2xl border border-amber-500/20 bg-amber-500/10 p-5">
 <h2 className="font-bold text-amber-200">Cierre semanal de los sábados</h2>
 <p className="text-sm text-amber-100/80">Solo se liquidan ventas totalmente cobradas y aún no liquidadas hasta la fecha de cierre. El socio conserva su porcentaje histórico y el 10 % se reserva para luz y gastos. No se marca nada como pagado al socio automáticamente.</p>
 <p className="text-sm">Socio activo: <strong>{socio?`${socio.nombre} (${nro(socio.porcentaje)} %)`:"Sin socio activo"}</strong></p>
 <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-4">
 <div className="rounded-xl bg-black/25 p-3"><p className="text-xs text-slate-400">Ganancia bruta estimada</p><b>{ars(gananciaCandidatas)}</b></div>
 <div className="rounded-xl bg-black/25 p-3"><p className="text-xs text-slate-400">Socio ({porcentajeSocio} %)</p><b>{ars(importeSocioEstimado)}</b></div>
 <div className="rounded-xl bg-black/25 p-3"><p className="text-xs text-slate-400">Fondo gastos (10 %)</p><b>{ars(fondoEstimado)}</b></div>
 <div className="rounded-xl bg-black/25 p-3"><p className="text-xs text-slate-400">Tu parte ({Math.max(0,90-porcentajeSocio)} %)</p><b>{ars(propietarioEstimado)}</b></div>
 </div>
 <div className="flex flex-wrap items-center gap-3"><button type="button" disabled={!listoParaCerrar} onClick={()=>void cerrarSemana()} className="rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-40 hover:bg-indigo-500">{cerrando?"Cerrando...":"Confirmar cierre del sábado"}</button><span className="text-xs text-amber-100/80">{!hoyEsSabado?"Disponible los sábados (hora de Argentina).":!socio?"Primero configurá el socio.":cierreHoy?"Este sábado ya tiene un cierre.":tienePerdidas?"Hay ventas con pérdida; revisalas antes de cerrar.":candidatas.length===0?"No hay ventas cobradas por liquidar.":"Revisá los importes antes de confirmar."}</span></div>
 <p className="text-xs text-slate-400">Vista previa informativa: al confirmar, Supabase verifica los cobros y calcula el cierre con los valores válidos de ese sábado. Una venta cobrada después del cierre queda para un sábado posterior.</p>
 </section>
 <section className="space-y-3"><h2 className="text-xl font-black">Ventas cobradas pendientes de liquidación</h2>
 {candidatas.length===0?<p className="rounded-2xl border border-white/10 bg-[#151b26] p-5 text-sm text-slate-400">No hay ventas totalmente cobradas sin liquidar. Las ventas con saldo pendiente no aparecen aquí.</p>:<div className="space-y-2">{candidatas.map(v=><div key={v.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#151b26] p-4"><div><p className="font-bold">{v.nombre_producto} · {v.cantidad} unidad(es)</p><p className="mt-1 text-xs text-slate-400">{fecha(v.fecha_venta)} · Venta {ars(nro(v.total_venta))} · Costo {ars(nro(v.costo_total))}</p></div><div className="text-right"><p className="text-xs text-slate-400">Ganancia bruta</p><p className="font-black">{ars(nro(v.ganancia_bruta))}</p></div></div>)}</div>}
 </section>
 <section className="space-y-3"><h2 className="text-xl font-black">Liquidaciones y pagos al socio</h2>
 {cierres.length===0?<div className="rounded-2xl border border-dashed border-white/20 bg-[#151b26] p-7 text-sm text-slate-400">Todavía no hay cierres semanales. Cuando se genere el primero, vas a ver las ventas incluidas, lo que le corresponde al socio y los botones para registrar entregas.</div>:cierres.map(c=>{const saldo=deuda(c);const pagosC=pagosSocio.filter(p=>p.liquidacion_id===c.id);const detalleC=detalles.filter(d=>d.liquidacion_id===c.id);return <article key={c.id} className="space-y-4 rounded-2xl border border-white/10 bg-[#151b26] p-5 sm:p-6">
 <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-black">Sábado {c.fecha_cierre.split("-").reverse().join("/")}</h3><p className="mt-1 text-sm text-slate-400">{c.nombre_socio} · {c.porcentaje_socio} %</p></div><span className={`rounded-full px-3 py-1 text-xs font-bold ${saldo<0.005?"bg-emerald-500/15 text-emerald-300":"bg-amber-500/15 text-amber-300"}`}>{saldo<0.005?"Pagado":"No pagado / parcial"}</span></div>
 <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5"><div><p className="text-xs text-slate-400">Ventas incluidas</p><b>{ars(nro(c.total_ventas))}</b></div><div><p className="text-xs text-slate-400">Ganancia bruta</p><b>{ars(nro(c.ganancia_bruta))}</b></div><div><p className="text-xs text-slate-400">Le corresponde al socio</p><b>{ars(nro(c.importe_socio))}</b></div><div><p className="text-xs text-slate-400">Fondo de gastos (10 %)</p><b>{ars(nro(c.fondo_gastos))}</b></div><div><p className="text-xs text-slate-400">Tu parte</p><b>{ars(nro(c.importe_propietario))}</b></div></div>
 <div className="space-y-1 border-t border-white/10 pt-3">{detalleC.map(d=><div key={d.id} className="flex flex-wrap justify-between gap-2 py-1 text-sm"><span>{d.nombre_producto} · {d.cantidad} unidad(es)</span><span className="text-slate-300">Ganancia {ars(nro(d.ganancia_bruta))} · Socio <b>{ars(nro(d.importe_socio))}</b></span></div>)}</div>
 <div className="border-t border-white/10 pt-3 text-sm"><p>Entregado al socio: <b className="text-emerald-300">{ars(sum(pagosC.map(p=>nro(p.monto))))}</b></p><p className="mt-1">Saldo pendiente: <b className="text-amber-300">{ars(saldo)}</b></p>{pagosC.map(p=><p key={p.id} className="mt-2 text-xs text-slate-400">{fecha(p.fecha_pago)} · Entrega {ars(nro(p.monto))}{p.observaciones?` · ${p.observaciones}`:""}</p>)}</div>
 {saldo>0.005&&(cierrePago===c.id?<form onSubmit={e=>void registrarPago(e)} className="space-y-3 rounded-xl border border-indigo-500/20 bg-[#10151f] p-4"><h4 className="font-bold">Registrar entrega a {c.nombre_socio}</h4><label className="block text-sm">Monto entregado ($)<input required type="number" min="0.01" step="0.01" max={saldo} value={monto} onChange={e=>setMonto(e.target.value)} className="mt-1 w-full rounded-xl border border-white/20 bg-slate-800 p-3" /></label><label className="block text-sm">Observaciones (opcional)<input maxLength={300} value={observaciones} onChange={e=>setObservaciones(e.target.value)} className="mt-1 w-full rounded-xl border border-white/20 bg-slate-800 p-3" /></label><div className="flex gap-2"><button disabled={guardando} className="rounded-xl bg-emerald-600 px-4 py-2 font-bold disabled:opacity-50">{guardando?"Guardando...":"Confirmar entrega"}</button><button type="button" onClick={()=>setCierrePago(null)} className="rounded-xl border border-white/20 px-4 py-2">Cancelar</button></div></form>:<button type="button" onClick={()=>{setCierrePago(c.id);setMonto("");setObservaciones("")}} className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-bold hover:bg-emerald-600">Registrar pago al socio</button>)}
 </article>})}
 </section>
 <button onClick={()=>void cargar()} className="rounded-xl border border-white/20 px-4 py-2 text-sm font-bold hover:bg-white/10">↻ Actualizar datos</button>
 </>}
 </div></section></div></main>
}
