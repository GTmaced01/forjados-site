"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import TeamFooter from "../../_components/TeamFooter";
import EditionCountdown from "../../_components/EditionCountdown";
import { PARTICIPATION_PATH } from "../../lib/participation";
import { useEdition } from "../../_components/EditionProvider";
import { FAQ_GROUPS, filterFaq, FORM_STEPS, JOURNEY, TEAM_FAQ, TEAM_REGISTRATION_PATH } from "./team-content";
import styles from "./team-page.module.css";

const NAV = [
  {href:"#proposito",label:"Propósito"},
  {href:"#preparacao",label:"Preparação"},
  {href:"#ficha",label:"A ficha"},
  {href:"#duvidas",label:"Dúvidas"},
] as const;
type FaqFilter = "todas" | (typeof FAQ_GROUPS)[number]["key"];
const PRINCIPLES = [
  {number:"01",title:"Serviço acima do ego",text:"Não importa se a função é visível ou discreta. O propósito é cooperar, não competir por reconhecimento."},
  {number:"02",title:"Honra e unidade",text:"Respeitar a liderança, trabalhar em equipe, cumprir os combinados e cuidar uns dos outros."},
  {number:"03",title:"Cuidado acima da dinâmica",text:"A integridade física, emocional e espiritual vem antes de qualquer atividade. Não existe autorização para violência ou humilhação."},
  {number:"04",title:"Privacidade e sigilo",text:"Não divulgar histórias pessoais, registros não autorizados ou detalhes reservados do processo. Honrar a confiança de quem participa."},
];

function Icon({name,className}:{name:string;className?:string}) {
  const paths:Record<string,React.ReactNode>={
    arrow:<><path d="M4 12h15"/><path d="m13 6 6 6-6 6"/></>,
    down:<><path d="M12 4v15"/><path d="m6 13 6 6 6-6"/></>,
    calendar:<><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18M8 14h2M14 14h2M8 17h2"/></>,
    people:<><circle cx="9" cy="7" r="3"/><circle cx="18" cy="9" r="2"/><path d="M2 20v-3a6 6 0 0 1 12 0v3M15 14a4 4 0 0 1 7 3v3"/></>,
    shield:<><path d="m12 3 8 3v6c0 4-4 7-8 9-4-2-8-5-8-9V6z"/><path d="M12 8v5M12 16v.2"/></>,
    plus:<><circle cx="12" cy="12" r="9"/><path d="M12 7v10M7 12h10"/></>,
    check:<path d="m5 12 4 4L19 6"/>,
    search:<><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></>,
    file:<><path d="M6 3h8l4 4v14H6zM14 3v5h4M9 13h6M9 17h6"/></>,
    download:<><path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/></>,
    menu:<><path d="M4 7h16M4 12h16M4 17h16"/></>,
    close:<path d="m6 6 12 12M18 6 6 18"/>,
  };
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]||paths.plus}</svg>;
}
function SectionHeading({number,kicker,title,accent,description}:{number:string;kicker:string;title:string;accent:string;description?:string}) {
  return <div className={styles.sectionHeading}><div className={styles.sectionKicker}><span>{number}</span><i/>{kicker}</div><h2>{title} <em>{accent}</em></h2>{description&&<p>{description}</p>}</div>;
}
function RegistrationCTA({label="QUERO SERVIR NA EQUIPE",className=""}:{label?:string;className?:string}) {
  return <Link prefetch={false} href={TEAM_REGISTRATION_PATH} className={styles.cta+" "+className}><span>{label}</span><Icon name="arrow"/></Link>;
}
export default function TeamExperience(){
  const {label:editionLabel}=useEdition();
  const root=useRef<HTMLElement>(null);
  const footerRef = useRef<HTMLDivElement>(null);
  const [footerVisible, setFooterVisible] = useState(false);
  const [menuOpen,setMenuOpen]=useState(false);
  const [faqGroup,setFaqGroup]=useState<FaqFilter>("todas");
  const [query,setQuery]=useState("");
  const visibleFaq=filterFaq(query,faqGroup,editionLabel);
  useEffect(() => {
    const footer = footerRef.current;
    if (!footer || !window.IntersectionObserver) return;
    const observer = new window.IntersectionObserver(entries => {
      setFooterVisible(entries[entries.length - 1].isIntersecting);
    });
    observer.observe(footer);
    return () => observer.disconnect();
  }, []);
  useEffect(()=>{
    const onEscape=(e:KeyboardEvent)=>{if(e.key==="Escape")setMenuOpen(false)};
    window.addEventListener("keydown",onEscape);
    return()=>window.removeEventListener("keydown",onEscape);
  },[]);
  useEffect(()=>{
    gsap.registerPlugin(ScrollTrigger);
    const mm=gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)",()=>{
      const context=gsap.context(()=>{
        gsap.fromTo("[data-team-hero-copy]",{opacity:0,y:26},{opacity:1,y:0,stagger:.10,duration:.8,ease:"power3.out",clearProps:"transform,opacity"});
        gsap.to("[data-team-progress]",{scaleX:1,ease:"none",scrollTrigger:{trigger:root.current,start:"top top",end:"bottom bottom",scrub:.25}});
        gsap.to("[data-team-hero-image]",{yPercent:16,scale:1.12,ease:"none",scrollTrigger:{trigger:"[data-team-hero]",start:"top top",end:"bottom top",scrub:.7}});
        gsap.to("[data-team-hero-glow]",{scale:1.25,opacity:.45,ease:"none",scrollTrigger:{trigger:"[data-team-hero]",start:"top top",end:"bottom top",scrub:.8}});
        gsap.utils.toArray<HTMLElement>("[data-team-reveal]").forEach(el=>{
          gsap.fromTo(el,{y:32,opacity:0},{y:0,opacity:1,duration:.75,ease:"power3.out",clearProps:"transform,opacity",scrollTrigger:{trigger:el,start:"top 92%",once:true}});
        });
        gsap.to("[data-team-journey-line]",{scaleY:1,ease:"none",scrollTrigger:{trigger:"[data-team-journey]",start:"top 68%",end:"bottom 60%",scrub:.45}});
        gsap.fromTo("[data-team-manifesto-line]",{y:32,opacity:.2},{y:0,opacity:1,stagger:.12,ease:"none",scrollTrigger:{trigger:"[data-team-manifesto]",start:"top 86%",end:"center 48%",scrub:.5}});
      },root);
      return()=>context.revert();
    });
    return()=>mm.revert();
  },[]);
  return <><main ref={root} className={styles.shell} id="inicio">
    <a href="#conteudo" className="skip-link">Ir para o conteúdo</a>
    <div data-team-progress className={styles.progress} aria-hidden="true"/>
    <header className={styles.header}>
      <Link href="/equipe" className={styles.brand} aria-label="Equipe FORJADOS — início"><Image src="/logo-forjados.png" alt="" width={120} height={54} priority className={styles.logo}/><span><b>FORJADOS</b><small>EQUIPE · SERVIR</small></span></Link>
      <nav className={styles.desktopNav} aria-label="Navegação da equipe">{NAV.map(n=><a key={n.href} href={n.href}>{n.label}</a>)}</nav>
      <RegistrationCTA label="INSCREVER-SE" className={styles.headerCta}/>
      <button type="button" className={styles.menuButton} onClick={()=>setMenuOpen(v=>!v)} aria-label={menuOpen?"Fechar menu":"Abrir menu"} aria-expanded={menuOpen} aria-controls="team-mobile-menu"><Icon name={menuOpen?"close":"menu"}/></button>
      {menuOpen&&<nav id="team-mobile-menu" className={styles.mobileNav} aria-label="Navegação móvel">{NAV.map(n=><a key={n.href} href={n.href} onClick={()=>setMenuOpen(false)}>{n.label}</a>)}<Link prefetch={false} href={TEAM_REGISTRATION_PATH} onClick={()=>setMenuOpen(false)}>Inscrever-se na equipe <Icon name="arrow"/></Link></nav>}
    </header>
    <section data-team-hero className={styles.hero} aria-labelledby="team-title">
      <div className={styles.heroImage} data-team-hero-image aria-hidden="true"><Image src="/forjados/home/forjados-forge.webp" alt="" fill priority sizes="100vw" className={styles.cover}/></div>
      <div className={styles.heroShade}/><div data-team-hero-glow className={styles.heroGlow} aria-hidden="true"/>
      <div className={styles.embers} aria-hidden="true">{Array.from({length:18},(_,i)=><i key={i} style={{"--x":((i*31+7)%100)+"%","--duration":(6+i%5*1.3)+"s","--delay":-(i*1.27)+"s","--size":(2+i%3)+"px"} as CSSProperties}/>)}</div>
      <div className={styles.heroInner}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow} data-team-hero-copy><span className={styles.liveDot}/> FORJADOS · EQUIPE DE SERVIÇO</p>
          <h1 id="team-title" data-team-hero-copy>O fogo nos forjou.<br/><em>O propósito nos faz servir.</em></h1>
          <p className={styles.heroDescription} data-team-hero-copy>Por trás de cada jornada de cura, perdão, identidade e propósito, existe uma equipe disposta a servir com amor, honra e responsabilidade.</p>
          <div className={styles.heroActions} data-team-hero-copy><RegistrationCTA/><a href="#proposito" className={styles.secondary}>Conhecer a missão <Icon name="down"/></a></div>
          <p className={styles.heroHint} data-team-hero-copy>Já preencheu a ficha? <Link href={PARTICIPATION_PATH} className="font-semibold text-[#F3D294] underline underline-offset-4">Confirme sua participação</Link>.</p>
        </div>
        <div className={styles.heroCard} data-team-hero-copy>
          <EditionCountdown compact/>
        </div>
      </div>
      <a className={styles.scrollCue} href="#conteudo"><span>O propósito começa aqui</span><Icon name="down"/></a>
    </section>
    <div id="conteudo">
      <div className={styles.valueStrip}><div><span>01</span><strong>Somos uma equipe</strong><small>Não uma plateia</small></div><div><span>02</span><strong>Servimos a Deus</strong><small>Cuidando de pessoas</small></div><div><span>03</span><strong>Preservamos o propósito</strong><small>Com honra e responsabilidade</small></div></div>
      <section id="proposito" className={styles.section}>
        <div className={styles.container}>
          <div data-team-reveal className={styles.split}>
            <SectionHeading number="01" kicker="O coração do FORJADOS" title="Não é sobre aparecer." accent="É sobre servir." description="A forja não era para te destruir. Era para te transformar. No FORJADOS, o mesmo propósito que conduz o participante à reflexão também chama a equipe a viver o serviço."/>
            <div className={styles.storyCard}><span className={styles.micro}>UMA EXPERIÊNCIA DE RESTAURAÇÃO</span><p>O FORJADOS é um retiro cristão misto de cura, restauração e transformação espiritual, organizado pela Igreja Evangélica Sal da Terra — IEST.</p><p>O foco não é intensidade por si só, nem entretenimento. É apontar para Cristo, para a reconciliação, a maturidade espiritual e uma vida com propósito.</p><p className={styles.quote}>“Curados para curar. Forjados para servir.”</p></div>
          </div>
          <div data-team-reveal className={styles.journeyIntro}><span className={styles.micro}>A TRAVESSIA · QUATRO PILARES</span><h3>O que a equipe ajuda a sustentar</h3><p>Cada etapa representa um princípio do enredo, não um roteiro operacional das dinâmicas.</p></div>
          <div data-team-journey className={styles.journey}>
            <div className={styles.journeyTrack} aria-hidden="true"><div data-team-journey-line/></div>
            {JOURNEY.map(stage=><article key={stage.number} data-team-reveal className={styles.journeyRow}><span className={styles.journeyNumber}>{stage.number}</span><h3>{stage.title}</h3><div><b>{stage.subtitle}</b><p>{stage.text}</p></div></article>)}
          </div>
        </div>
      </section>
      <section className={styles.manifesto} data-team-manifesto aria-label="Manifesto da equipe">
        <div className={styles.manifestoImage} aria-hidden="true"><Image src="/forjados/home/forjados-forge.webp" alt="" fill sizes="100vw" className={styles.cover}/></div>
        <div className={styles.manifestoShade}/>
        <div className={styles.manifestoCopy}><span className={styles.micro}>NOS BASTIDORES DA TRANSFORMAÇÃO</span><p data-team-manifesto-line>Você não precisa estar no centro.</p><p data-team-manifesto-line>Você precisa estar <em>no propósito.</em></p><small>O servir é tão importante quanto o que se vê.</small></div>
      </section>
      <section id="preparacao" className={styles.section+" "+styles.alternate}>
        <div className={styles.container}>
          <div data-team-reveal><SectionHeading number="02" kicker="Prepare-se para servir" title="Antes da forja," accent="prepare o coração." description="O serviço começa muito antes do retiro. Organize-se para viver essa missão com responsabilidade, disposição e maturidade."/></div>
          <div className={styles.preparationGrid}>
            <article className={styles.preparationCard} data-team-reveal><span className={styles.preparationIcon}><Icon name="calendar"/></span><h3>Reserve as datas</h3><p>A primeira edição acontece em {editionLabel}. Organize seus compromissos e informe à coordenação qualquer limitação de disponibilidade.</p></article>
            <article className={styles.preparationCard} data-team-reveal><span className={styles.preparationIcon}><Icon name="people"/></span><h3>Esteja em unidade</h3><p>Converse com sua liderança, prepare-se em oração e mantenha seus contatos atualizados para receber as orientações da equipe.</p></article>
            <article className={styles.preparationCard} data-team-reveal><span className={styles.preparationIcon}><Icon name="shield"/></span><h3>Preserve a experiência</h3><p>As funções, os detalhes e as orientações internas do retiro são tratados pela coordenação. Não compartilhe informações reservadas nem antecipe a experiência de quem irá participar.</p></article>
          </div>
          <div data-team-reveal className={styles.notice}><Icon name="shield"/><div><b>Interesse não é escala confirmada.</b><p>O envio da ficha demonstra sua disponibilidade. A coordenação avaliará os perfis, as necessidades e a preparação de cada pessoa antes de comunicar as funções e os próximos passos.</p></div></div>
          <div className={styles.preparationBottom} data-team-reveal><div><span className={styles.micro}>O PRÓXIMO PASSO</span><p>Coloque-se à disposição para servir.</p></div><RegistrationCTA label="QUERO ME INSCREVER"/></div>
        </div>
      </section>
      <section className={styles.section}>
        <div className={styles.container}>
          <div data-team-reveal><SectionHeading number="03" kicker="Compromissos da equipe" title="A forma de servir" accent="também é uma mensagem." description="Mais do que preencher uma função, é assumir uma postura de cuidado, compromisso e responsabilidade."/></div>
          <div className={styles.principles}>{PRINCIPLES.map(p=><article data-team-reveal key={p.number}><span>{p.number}</span><h3>{p.title}</h3><p>{p.text}</p></article>)}</div>
          <div data-team-reveal className={styles.legalNotice}><Icon name="shield"/><div><strong>Segurança e dignidade são inegociáveis.</strong><p>Leia o Termo de Ciência, Responsabilidade e Participação. Em caso de risco ou desconforto, comunique os responsáveis. A experiência não substitui acompanhamento profissional de saúde.</p><Link href="/termo-de-ciencia" target="_blank" rel="noopener noreferrer">Consultar o Termo de Ciência <Icon name="arrow"/></Link></div></div>
        </div>
      </section>
      <section id="ficha" className={styles.section+" "+styles.alternate}>
        <div className={styles.container}>
          <div data-team-reveal><SectionHeading number="04" kicker="Guia da inscrição" title="Prepare sua ficha." accent="Chegue com clareza." description="O formulário é exclusivo para a equipe. Veja o que será solicitado e separe os documentos antes de iniciar."/></div>
          <div className={styles.formGrid}>
            <div className={styles.steps}>{FORM_STEPS.map(step=><article key={step.number} data-team-reveal className={styles.formStep}><span>{step.number}</span><div><small>{step.tag}</small><h3>{step.title}</h3><p>{step.text}</p></div></article>)}</div>
            <aside data-team-reveal className={styles.checklist}>
              <span className={styles.micro}>ANTES DE COMEÇAR</span><h3>Tenha em mãos</h3>
              <ul>{["CPF, WhatsApp e e-mail atualizados","Foto de rosto nítida","CEP e número da residência","Tamanho da camisa","Informações de saúde e contato de emergência","Autorizações, quando exigidas"].map(item=><li key={item}><Icon name="check"/>{item}</li>)}</ul>
              <div className={styles.docLinks}><h4>Modelos oficiais</h4><a href="/modelo-autorizacao-menor.pdf" target="_blank" rel="noopener noreferrer"><Icon name="file"/><span>Autorização de menor<small>Modelo PDF · responsável legal</small></span><Icon name="download"/></a><a href="/modelo-autorizacao-pastoral.pdf" target="_blank" rel="noopener noreferrer"><Icon name="file"/><span>Autorização pastoral<small>Modelo PDF · outra igreja</small></span><Icon name="download"/></a></div>
              <p className={styles.small}>Foto: JPG, PNG ou WebP. Autorizações: JPG, PNG, WebP ou PDF. Até 5 MB por arquivo.</p><RegistrationCTA label="ABRIR FICHA DA EQUIPE"/>
            </aside>
          </div>
          <div className={styles.after} data-team-reveal><span className={styles.micro}>O QUE ACONTECE DEPOIS?</span><div><article><b>01</b><h3>Envie a ficha</h3><p>Revise suas informações e aguarde a mensagem de sucesso.</p></article><Icon name="arrow"/><article><b>02</b><h3>Aguarde análise</h3><p>A organização avalia perfil, documentação e necessidades.</p></article><Icon name="arrow"/><article><b>03</b><h3>Receba orientações</h3><p>A confirmação, escala e próximos passos serão comunicados pelos canais oficiais.</p></article></div></div>
        </div>
      </section>
      <section id="duvidas" className={styles.section}>
        <div className={styles.container}>
          <div data-team-reveal><SectionHeading number="05" kicker="Central de dúvidas" title="Antes de servir," accent="saiba como funciona." description={`${TEAM_FAQ.length} respostas organizadas por assunto para esclarecer a missão, a inscrição, a preparação e os próximos passos.`}/></div>
          <div className={styles.faqLayout}>
            <aside className={styles.faqSidebar}>
              <span className={styles.micro}>ENCONTRE A RESPOSTA</span>
              <label className={styles.search} htmlFor="team-faq-search"><Icon name="search"/><input id="team-faq-search" type="search" aria-label="Pesquisar dúvidas frequentes" placeholder="Ex.: CEP, autorização, saúde" value={query} onChange={e=>setQuery(e.target.value)}/></label>
              <div className={styles.faqNav} aria-label="Filtrar perguntas frequentes"><button type="button" aria-pressed={faqGroup==="todas"} onClick={()=>setFaqGroup("todas")}>Todos os assuntos<span>{TEAM_FAQ.length}</span></button>{FAQ_GROUPS.map(g=><button type="button" key={g.key} aria-pressed={faqGroup===g.key} onClick={()=>setFaqGroup(g.key)}>{g.label}<span>{TEAM_FAQ.filter(q=>q.group===g.key).length}</span></button>)}</div>
              <p>Não encontrou sua dúvida? <a href="mailto:forjados.ofc@gmail.com">Fale com a organização.</a></p>
            </aside>
            <div className={styles.faqList}>
              <div className={styles.faqCount}><p aria-live="polite">{visibleFaq.length} {visibleFaq.length===1?"resposta":"respostas"}</p>{(query||faqGroup!=="todas")&&<button type="button" onClick={()=>{setQuery("");setFaqGroup("todas")}}>Limpar filtros</button>}</div>
              {visibleFaq.length===0?<div role="status" className={styles.empty}>Nenhuma resposta localizada. Tente outra palavra ou entre em contato com a organização.</div>:FAQ_GROUPS.map(group=>{
                const items=visibleFaq.filter(q=>q.group===group.key);
                return items.length===0?null:<section key={group.key} aria-label={group.label} className={styles.faqGroup}><h3>{group.label}<span>{String(items.length).padStart(2,"0")}</span></h3>{items.map(q=><details className={styles.faqItem} key={q.question}><summary><span>{q.question}</span><i aria-hidden="true"/></summary><div><p>{q.answer}</p>{q.link&&(q.link.href.startsWith("/")&&!q.link.href.endsWith(".pdf")?<Link prefetch={q.link.href===TEAM_REGISTRATION_PATH?false:undefined} href={q.link.href}>{q.link.label} <Icon name="arrow"/></Link>:<a href={q.link.href} {...(q.link.href.endsWith(".pdf")?{target:"_blank",rel:"noopener noreferrer"}:{})}>{q.link.label} <Icon name="arrow"/></a>)}</div></details>)}</section>;
              })}
            </div>
          </div>
        </div>
      </section>
      <section className={styles.final} aria-labelledby="final-team-title">
        <div className={styles.finalGlow} aria-hidden="true"/><div className={styles.finalInner} data-team-reveal>
          <Image src="/logo-forjados.png" alt="FORJADOS" width={240} height={110} className={styles.finalLogo}/>
          <span className={styles.eyebrow}>FORJADOS · EQUIPE</span><h2 id="final-team-title">O chamado não é aparecer.<br/><em>É se colocar à disposição.</em></h2>
          <p>Se você deseja servir e contribuir com a experiência de cura, perdão, identidade e propósito, preencha a ficha da equipe. A organização orientará os próximos passos.</p>
          <RegistrationCTA label="FAZER MINHA INSCRIÇÃO NA EQUIPE"/><small>O envio da ficha não confirma a participação ou a função.</small><Link href="/" className={styles.backHome}>Voltar ao site principal</Link>
        </div>
      </section>
    </div>
    <div className={styles.mobileBottom} inert={footerVisible}>
      <RegistrationCTA label="INSCRIÇÃO DA EQUIPE"/>
    </div>
  </main>
  <div ref={footerRef}><TeamFooter /></div></>;
}
