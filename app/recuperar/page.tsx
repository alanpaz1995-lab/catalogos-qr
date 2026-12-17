"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase/client";

export default function RecuperarPage() {
  const [email, setEmail] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [error, setError] = useState("");

  async function enviar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (enviando) return;
    setEnviando(true);
    setError("");
    try {
      const limpio = email.trim().toLowerCase();
      if (!limpio) throw new Error("Ingresá tu correo electrónico.");
      const { error: errorEnvio } = await supabase.auth.resetPasswordForEmail(limpio, {
        redirectTo: `${window.location.origin}/restablecer`,
      });
      if (errorEnvio) throw errorEnvio;
      setEnviado(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo procesar la solicitud.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#020817] px-4 py-10">
      <section className="w-full max-w-md rounded-3xl border border-white/15 bg-white p-7 shadow-2xl sm:p-9">
        <p className="text-xs font-black uppercase tracking-widest text-blue-700">ComerSyS · Acceso seguro</p>
        <h1 className="mt-3 text-3xl font-black text-slate-900">Recuperar contraseña</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">Escribí el correo con el que te registraste en ComerSyS. Te enviaremos un enlace para crear una contraseña nueva.</p>
        {enviado ? (
          <div role="status" className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            Si el correo corresponde a una cuenta, recibirás un enlace de recuperación. Revisá también la carpeta de spam. Podés volver a solicitarlo si vence.
          </div>
        ) : (
          <form onSubmit={enviar} className="mt-6 space-y-4">
            <label className="block text-sm font-bold text-slate-700" htmlFor="correo-recuperacion">Correo electrónico</label>
            <input id="correo-recuperacion" required type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="tu@correo.com" className="w-full rounded-xl border border-slate-300 px-4 py-3 text-slate-900 outline-none focus:border-blue-600" />
            {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
            <button disabled={enviando} type="submit" className="w-full rounded-xl bg-blue-700 px-4 py-3 font-bold text-white disabled:opacity-60">{enviando ? "Enviando..." : "Enviar enlace de recuperación"}</button>
          </form>
        )}
        <Link href="/login" className="mt-6 block text-center text-sm font-semibold text-blue-700">← Volver a iniciar sesión</Link>
      </section>
    </main>
  );
}
