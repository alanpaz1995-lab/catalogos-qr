"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase/client";

type Estado = "verificando" | "listo" | "invalido" | "guardado";

export default function RestablecerPage() {
  const [estado, setEstado] = useState<Estado>("verificando");
  const [clave, setClave] = useState("");
  const [repetida, setRepetida] = useState("");
  const [mostrar, setMostrar] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let activo = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange(evento => {
      if (activo && evento === "PASSWORD_RECOVERY") setEstado("listo");
    });

    async function verificar() {
      try {
        const params = new URLSearchParams(window.location.search);
        const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
        const errorEnlace = params.get("error_description") || hash.get("error_description");
        if (errorEnlace) throw new Error("El enlace venció o no es válido. Solicitá uno nuevo.");

        // Compatible con plantillas que envían token_hash&type=recovery.
        const tokenHash = params.get("token_hash");
        if (tokenHash && params.get("type") === "recovery") {
          const { error: errorOtp } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "recovery" });
          if (errorOtp) throw errorOtp;
          window.history.replaceState(null, "", window.location.pathname);
        } else if (params.get("code")) {
          // Compatible con flujos PKCE cuando el enlace trae un código.
          const { error: errorCodigo } = await supabase.auth.exchangeCodeForSession(params.get("code")!);
          if (errorCodigo) throw errorCodigo;
          window.history.replaceState(null, "", window.location.pathname);
        }

        const { data: { session }, error: errorSesion } = await supabase.auth.getSession();
        if (errorSesion || !session) throw new Error("El enlace venció o no se pudo validar. Solicitá otro.");
        if (activo) setEstado("listo");
      } catch (err) {
        if (activo) {
          setEstado("invalido");
          setError(err instanceof Error ? err.message : "No se pudo validar el enlace.");
        }
      }
    }
    void verificar();
    return () => { activo = false; subscription.unsubscribe(); };
  }, []);

  async function cambiar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (guardando) return;
    setError("");
    if (clave.length < 8) { setError("La contraseña debe tener al menos 8 caracteres."); return; }
    if (clave !== repetida) { setError("Las contraseñas no coinciden."); return; }
    setGuardando(true);
    try {
      const { error: errorActualizacion } = await supabase.auth.updateUser({ password: clave });
      if (errorActualizacion) throw errorActualizacion;
      setClave(""); setRepetida("");
      setEstado("guardado");
      // El enlace de recuperación inicia sesión temporalmente. La cerramos para
      // que la persona vuelva a ingresar de forma explícita con su contraseña.
      await supabase.auth.signOut();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cambiar la contraseña.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#020817] px-4 py-10">
      <section className="w-full max-w-md rounded-3xl border border-white/15 bg-white p-7 shadow-2xl sm:p-9">
        <p className="text-xs font-black uppercase tracking-widest text-blue-700">ComerSyS · Acceso seguro</p>
        <h1 className="mt-3 text-3xl font-black text-slate-900">Nueva contraseña</h1>
        {estado === "verificando" && <p className="mt-5 text-sm text-slate-600">Verificando el enlace de recuperación...</p>}
        {estado === "invalido" && <div className="mt-5 space-y-3"><p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p><Link className="inline-block font-bold text-blue-700 underline" href="/recuperar">Solicitar otro enlace</Link></div>}
        {estado === "guardado" && <div role="status" className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">¡Contraseña actualizada! Ya podés iniciar sesión con tu nueva contraseña.</div>}
        {estado === "listo" && <form onSubmit={cambiar} className="mt-6 space-y-4">
          <p className="text-sm text-slate-600">Ingresá una contraseña nueva para tu cuenta.</p>
          <label htmlFor="nueva-clave" className="block text-sm font-bold text-slate-700">Nueva contraseña</label>
          <input id="nueva-clave" required minLength={8} type={mostrar ? "text" : "password"} autoComplete="new-password" value={clave} onChange={e => setClave(e.target.value)} className="w-full rounded-xl border border-slate-300 px-4 py-3 text-slate-900" />
          <label htmlFor="confirmar-clave" className="block text-sm font-bold text-slate-700">Repetir contraseña</label>
          <input id="confirmar-clave" required minLength={8} type={mostrar ? "text" : "password"} autoComplete="new-password" value={repetida} onChange={e => setRepetida(e.target.value)} className="w-full rounded-xl border border-slate-300 px-4 py-3 text-slate-900" />
          <label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={mostrar} onChange={e => setMostrar(e.target.checked)} /> Mostrar contraseñas</label>
          {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          <button type="submit" disabled={guardando} className="w-full rounded-xl bg-blue-700 px-4 py-3 font-bold text-white disabled:opacity-60">{guardando ? "Guardando..." : "Guardar nueva contraseña"}</button>
        </form>}
        <Link href="/login" className="mt-6 block text-center text-sm font-semibold text-blue-700">← Volver a iniciar sesión</Link>
      </section>
    </main>
  );
}
