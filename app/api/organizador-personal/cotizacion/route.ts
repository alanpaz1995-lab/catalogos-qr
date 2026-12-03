import { NextResponse } from "next/server";

// Cotización de referencia del dólar oficial vendedor. No es el cargo de tarjeta.
// Los datos públicos provienen de DolarApi; el servidor los cachea hasta 5 minutos.
export async function GET() {
  try {
    const respuesta = await fetch("https://dolarapi.com/v1/dolares/oficial", {
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(8000),
      headers: { Accept: "application/json" },
    });
    if (!respuesta.ok) throw new Error("Servicio de cotizaciones no disponible.");
    const datos: unknown = await respuesta.json();
    if (typeof datos !== "object" || datos === null) throw new Error("Cotización inválida.");
    const json = datos as Record<string, unknown>;
    const venta = json.venta;
    const fechaActualizacion = json.fechaActualizacion;
    if (typeof venta !== "number" || !Number.isFinite(venta) || venta <= 0 ||
        typeof fechaActualizacion !== "string" || !Number.isFinite(new Date(fechaActualizacion).getTime())) {
      throw new Error("El proveedor devolvió una cotización inválida.");
    }
    return NextResponse.json({ venta, fechaActualizacion, fuente: "DolarApi · dólar oficial" },
      { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=60" } });
  } catch {
    return NextResponse.json({ error: "No se pudo obtener la cotización oficial. Reintentá más tarde." },
      { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
