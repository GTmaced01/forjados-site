"use client";
import { demoFetch } from "../lib/demo-fixture";
import { createContext, useContext, useEffect, useState, useCallback, useRef } from "react";
import { DEFAULT_EDITION, formatEdition, validEdition, type Edition } from "../lib/edition";
const Context=createContext<{edition:Edition|null;label:string;setEdition:(edition:Edition|null)=>void}>({edition:DEFAULT_EDITION,label:formatEdition(DEFAULT_EDITION),setEdition:()=>{}});
export function useEdition(){return useContext(Context);}
export default function EditionProvider({initial,children}:{initial:Edition|null;children:React.ReactNode}){
  const [edition,setCurrent]=useState(initial);
  const generation=useRef(0);
  const setEdition=useCallback((next:Edition|null)=>{generation.current++;setCurrent(next);},[]);
  useEffect(()=>{
    let active=true;
    let pending=false;
    const refresh=async()=>{
      if(pending||document.visibilityState==="hidden")return;
      pending=true;
      const started=generation.current;
      try{
        const r=await demoFetch("/api/edition",{cache:"no-store",signal:AbortSignal.timeout(6000)});
        if(r.ok){const {edition:next}=await r.json();if(active&&started===generation.current&&validEdition(next))setCurrent(next);}
      }catch{}finally{pending=false;}
    };
    void refresh();
    const timer=window.setInterval(refresh,60000);
    window.addEventListener("focus",refresh);
    document.addEventListener("visibilitychange",refresh);
    return()=>{active=false;window.clearInterval(timer);window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",refresh);};
  },[]);
  return <Context.Provider value={{edition,label:formatEdition(edition),setEdition}}>{children}</Context.Provider>;
}
