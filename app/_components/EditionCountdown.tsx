"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { formatEditionDate, getEditionCountdown } from "../lib/edition";
import { useEdition } from "./EditionProvider";
import styles from "./edition-countdown.module.css";

function subscribe(onChange: () => void) {
  const interval = window.setInterval(onChange, 1000);
  document.addEventListener("visibilitychange", onChange);
  return () => {
    window.clearInterval(interval);
    document.removeEventListener("visibilitychange", onChange);
  };
}
const getSnapshot = (): number | null => Math.floor(Date.now() / 1000) * 1000;
const getServerSnapshot = (): number | null => null;

export default function EditionCountdown({compact = false}: {compact?: boolean}) {
  // The server and first hydration render agree. Time is read on the client.
  const { edition, label } = useEdition();
  const now = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const countdown = now === null || !edition ? null : getEditionCountdown(now, edition);
  const units = [
    {label:"Dias", value:countdown?.days},
    {label:"Horas", value:countdown?.hours},
    {label:"Minutos", value:countdown?.minutes},
    {label:"Segundos", value:countdown?.seconds},
  ];
  return (
    <section className={styles.countdown + (compact ? " " + styles.compact : "")} aria-label="Contagem regressiva para a primeira edição" data-edition-countdown data-edition-start={edition?.start_date} data-edition-end={edition?.end_date}>
      <div className={styles.intro}>
        <span className={styles.kicker}>FORJADOS · 1ª EDIÇÃO</span>
        <h2>{countdown?.status === "edition" ? "Chegou a data da primeira edição!" : countdown?.status === "past" ? "Primeira edição" : "O encontro se aproxima."}</h2>
        <p className={styles.date}>{edition ? <time dateTime={edition.start_date}>{label}</time> : label}</p>
      </div>
      <div className={styles.timer}>
        {!edition ? <p className={styles.note}>Acompanhe a atualização da data pelos canais oficiais.</p> : (!countdown || countdown.status === "upcoming") ? <>
          <p className={styles.timerTitle}>Faltam para {formatEditionDate(edition.start_date, false)}</p>
          <div className={styles.units} role="timer" aria-live="off" aria-label={countdown ? `${countdown.days} dias, ${countdown.hours} horas, ${countdown.minutes} minutos e ${countdown.seconds} segundos` : "Calculando tempo restante"}>
            {units.map(unit => <div className={styles.unit} key={unit.label}><span aria-hidden="true" className={styles.digit}><span key={unit.value ?? "loading"}>{unit.value === undefined ? "–" : String(unit.value).padStart(2,"0")}</span></span><span aria-hidden="true" className={styles.unitLabel}>{unit.label}</span></div>)}
          </div>
          <p className={styles.note}>Contagem até o início da edição, no horário de Brasília.</p>
        </> : <div className={styles.dayMessage} role="status">
          <strong>{countdown.status === "edition" ? "É tempo de viver o propósito." : "O período da primeira edição terminou."}</strong>
          <p>{countdown.status === "edition" ? label : "Acompanhe as próximas orientações pelos canais oficiais."}</p>
        </div>}
        {!compact && edition && (!countdown || countdown.status === "upcoming") && <Link href="/inscricao" className={styles.cta}>FAZER MINHA INSCRIÇÃO <span aria-hidden="true">→</span></Link>}
      </div>
    </section>
  );
}
