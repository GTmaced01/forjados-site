"use client";
import { useEffect, useRef, useState } from "react";

export default function DeleteRegistrationDialog({ nome, busy, error, onConfirm, onCancel }: {
  nome: string; busy: boolean; error: string; onConfirm: () => void; onCancel: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [confirmation, setConfirmation] = useState("");
  useEffect(() => { dialog.current?.showModal(); }, []);
  return (
    <dialog ref={dialog} aria-labelledby="excluir-inscricao-titulo"
      onCancel={(event) => { event.preventDefault(); if (!busy) onCancel(); }}
      className="m-auto w-[calc(100%_-_2rem)] max-w-lg rounded-3xl border border-red-800 bg-[#121212] p-6 text-white shadow-2xl backdrop:bg-black/80">
      <h2 id="excluir-inscricao-titulo" className="text-2xl font-black">Excluir inscrição?</h2>
      <p className="mt-4 text-gray-300">A inscrição de <strong className="text-white">{nome}</strong> e seus anexos serão removidos permanentemente.</p>
      <p className="mt-3 text-gray-400">Se precisar guardar a ficha, faça o backup geral antes de excluir.</p>
      <label className="mt-5 block text-sm text-gray-300">
        Digite <strong>EXCLUIR</strong> para confirmar
        <input autoFocus value={confirmation} onChange={(event) => setConfirmation(event.target.value)}
          disabled={busy} autoComplete="off"
          className="mt-2 w-full rounded-xl border border-[#444] bg-black p-3 text-white focus:border-red-500 focus:outline-none" />
      </label>
      {error && <p role="alert" className="mt-4 text-red-300">{error}</p>}
      <div className="mt-6 flex justify-end gap-3">
        <button type="button" onClick={onCancel} disabled={busy} className="rounded-xl border border-[#444] px-4 py-3 font-bold disabled:opacity-50">Cancelar</button>
        <button type="button" onClick={onConfirm} disabled={busy || confirmation.trim() !== "EXCLUIR"}
          className="rounded-xl bg-[#B71C1C] px-4 py-3 font-bold disabled:opacity-50">
          {busy ? "Excluindo..." : "Excluir permanentemente"}
        </button>
      </div>
    </dialog>
  );
}
