"use client";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

export default function Oficina() {
  const [html,setHtml] = useState("");
  const [message,setMessage] = useState("Verificando acceso…");
  useEffect(()=>{
    document.title="Oficina virtual · ComerSyS";
    let active=true, loaded="", seq=0;
        function lock(){
      loaded="";
      setHtml("");
      setMessage("No se pudo validar el acceso. Revisá tu sesión de ComerSyS.");
    }
    async function verify(){
      const current=++seq;
      try {
        const {data:{session}}=await supabase.auth.getSession();
        if(!active || current!==seq)return;
        if(!session) return lock();
        if(loaded && loaded!==session.user.id)lock();
        const r=await fetch("/api/oficina"+(loaded?"?check=1":""),{
          headers:{Authorization:"Bearer "+session.access_token},cache:"no-store"
        });
        const body=r.status===200?await r.text():"";
        if(!active || current!==seq)return;
        if(r.status===204 && loaded)return;
        if(!r.ok || !body.startsWith("<!doctype html>"))return lock();
        loaded=session.user.id;
        setHtml(body);
      } catch {if(active && current===seq)lock()}
    }
    const {data:{subscription}}=supabase.auth.onAuthStateChange((event,s)=>{
      if(!active)return;
      if(event==="SIGNED_OUT" || (loaded && s?.user.id!==loaded)){seq++;lock()}
      if(event==="SIGNED_IN")setTimeout(()=>{if(active)void verify()},0);
    });
    void verify();
    const timer=setInterval(verify,60000);
    window.addEventListener("focus",verify);
    return ()=>{active=false;clearInterval(timer);subscription.unsubscribe();window.removeEventListener("focus",verify)};
  },[]);
  return html ? <iframe title="Oficina virtual" srcDoc={html} allowFullScreen style={{position:"fixed",inset:0,width:"100%",height:"100dvh",border:0,background:"#040a18"}}/> :
    <main className="grid min-h-screen place-content-center gap-4 bg-slate-950 text-white">{message}<a href="/admin">Volver al panel</a></main>;
}
