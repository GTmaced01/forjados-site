"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import SiteFooter from "../../_components/SiteFooter";
import { FAQ_GROUPS, filterFaq, FORM_STEPS, JOURNEY, ROLE_GROUPS, TEAM_FAQ, TEAM_REGISTRATION_PATH, TEAM_ROLES } from "./team-content";
import styles from "./team-page.module.css";

const NAV = [
  {href:"#proposito",label:"Propósito"},
  {href:"#areas",label:"Áreas de serviço"},
  {href:"#ficha",label:"A ficha"},
  {href:"#duvidas",label:"Dúvidas"},
] as const;
type RoleFilter = (typeof ROLE_GROUPS)[number]["key"];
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
    box:<><path d="m3 7 9-4 9 4-9 4-9-4Z"/><path d="M3 7v10l9 4 9-4V7M12 11v10"/></>,
    pot:<><path d="M4 10h16v7a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3zM2 10h20M6 7h12M10 7V4h4v3"/></>,
    prayer:<><path d="m8 12 4-8 4 8-2 4v4h-4v-4zM8 12l-5 3v5h7M16 12l5 3v5h-7"/><path d="M12 3V1"/></>,
    camera:<><rect x="3" y="7" width="18" height="13" rx="2"/><path d="m8 7 2-3h4l2 3"/><circle cx="12" cy="13.5" r="3.5"/></>,
    health:<><path d="M12 21S3 15 3 8a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 7-9 13-9 13z"/><path d="M7 12h3l2-4 2 7 2-3h3"/></>,
    stage:<><rect x="3" y="4" width="18" height="16" rx="1"/><path d="M8 4v7l4 3 4-3V4M3 17h18"/></>,
    people:<><circle cx="9" cy="7" r="3"/><circle cx="18" cy="9" r="2"/><path d="M2 20v-3a6 6 0 0 1 12 0v3M15 14a4 4 0 0 1 7 3v3"/></>,
    door:<><path d="M4 21h16M6 21V3h12v18M13 12h3"/></>,
    compass:<><circle cx="12" cy="12" r="9"/><path d="m15 9-2 5-4 1 2-5 4-1z"/></>,
    mask:<><path d="M3 8c3-2 6-2 9 0 3-2 6-2 9 0v5c0 5-5 8-9 5-4 3-9 0-9-5z"/><path d="M6 12h3M15 12h3"/></>,
    shield:<><path d="m12 3 8 3v6c0 4-4 7-8 9-4-2-8-5-8-9V6z"/><path d="M12 8v5M12 16v.2"/></>,
    eye:<><path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/><path d="m4 20 16-16"/></>,
    light:<><path d="M12 2v5M12 17v5M2 12h5M17 12h5M5 5l4 4M15 15l4 4M5 19l4-4M15 9l4-4"/><circle cx="12" cy="12" r="3"/></>,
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
  return <Link href={TEAM_REGISTRATION_PATH} className={styles.cta+" "+className}><span>{label}</span><Icon name="arrow"/></Link>;
}
export default function TeamExperience(){
  const root=useRef<HTMLElement>(null);
  const [menuOpen,setMenuOpen]=useState(false);
  const [roleGroup,setRoleGroup]=useState<RoleFilter>("todas");
  const [faqGroup,setFaqGroup]=useState<FaqFilter>("todas");
  const [query,setQuery]=useState("");
  const visibleRoles=TEAM_ROLES.filter(r=>roleGroup==="todas"||r.group===roleGroup);
  const visibleFaq=filterFaq(query,faqGroup);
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
  return <main ref={root} className={styles.shell} id="inicio">
    <a href="#conteudo" className="skip-link">Ir para o conteúdo</a>
    <div data-team-progress className={styles.progress} aria-hidden="true"/>
    <header className={styles.header}>
      <Link href="/equipe" className={styles.brand} aria-label="Equipe FORJADOS — início"><Image src="/logo-forjados.png" alt="" width={120} height={54} priority className={styles.logo}/><span><b>FORJADOS</b><small>EQUIPE · SERVIR</small></span></Link>
      <nav className={styles.desktopNav} aria-label="Navegação da equipe">{NAV.map(n=><a key={n.href} href={n.href}>{n.label}</a>)}</nav>
      <RegistrationCTA label="INSCREVER-SE" className={styles.headerCta}/>
      <button type="button" className={styles.menuButton} onClick={()=>setMenuOpen(v=>!v)} aria-label={menuOpen?"Fechar menu":"Abrir menu"} aria-expanded={menuOpen} aria-controls="team-mobile-menu"><Icon name={menuOpen?"close":"menu"}/></button>
      {menuOpen&&<nav id="team-mobile-menu" className={styles.mobileNav} aria-label="Navegação móvel">{NAV.map(n=><a key={n.href} href={n.href} onClick={()=>setMenuOpen(false)}>{n.label}</a>)}<Link href={TEAM_REGISTRATION_PATH} onClick={()=>setMenuOpen(false)}>Inscrever-se na equipe <Icon name="arrow"/></Link></nav>}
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
          <p className={styles.heroHint} data-team-hero-copy>Inscrição exclusiva da equipe · IEST</p>
        </div>
        <div className={styles.heroCard} data-team-hero-copy aria-label="Uma equipe, muitas funções">
          <div className={styles.heroCardTop}><span>O CHAMADO</span><span>01 / 05</span></div>
          <div className={styles.heroCardNumber}>14<span>ÁREAS<br/>DE SERVIÇO</span></div>
          <div className={styles.heroCardLine}/>
          <p>Funções diferentes.<br/><strong>Um só propósito.</strong></p>
          <a href="#areas">Encontre sua forma de servir <Icon name="arrow"/></a>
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
      <section id="areas" className={styles.section+" "+styles.alternate}>
        <div className={styles.container}>
          <div data-team-reveal><SectionHeading number="02" kicker="Áreas de atuação" title="Muitas funções." accent="Uma mesma missão." description="Conheça as 14 opções disponíveis na ficha. As descrições apresentam o propósito geral de cada área; as atribuições, requisitos e roteiros serão definidos pela organização."/></div>
          <div data-team-reveal className={styles.notice}><Icon name="shield"/><div><b>Interesse não é escala confirmada.</b><p>É possível selecionar várias áreas ou não selecionar nenhuma. A coordenação define a atuação final conforme perfil, preparo, disponibilidade e necessidade do retiro.</p></div></div>
          <div className={styles.filters} aria-label="Filtrar áreas de atuação">{ROLE_GROUPS.map(g=><button key={g.key} type="button" aria-pressed={roleGroup===g.key} onClick={()=>setRoleGroup(g.key)}>{g.label}{g.key==="todas"&&<span>14</span>}</button>)}</div>
          <p className={styles.results} aria-live="polite">{visibleRoles.length} {visibleRoles.length===1?"área":"áreas"} de serviço</p>
          <div className={styles.roleGrid}>
            {visibleRoles.map(role=><article className={styles.roleCard} key={role.value} data-role={role.value}><div className={styles.roleTop}><span className={styles.roleIcon}><Icon name={role.icon}/></span><span className={styles.roleNumber}>/ {role.number}</span></div><span className={styles.rolePrinciple}>{role.principle}</span><h3>{role.label}</h3><p>{role.description}</p><div className={styles.commitment}><span>O QUE PEDE DE VOCÊ</span><p>{role.commitment}</p></div></article>)}
          </div>
          <div className={styles.areaBottom} data-team-reveal><div><span className={styles.micro}>QUAL É O SEU CHAMADO?</span><p>Marque suas áreas de interesse na ficha de inscrição.</p></div><RegistrationCTA label="INDICAR MEU INTERESSE"/></div>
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
          <div data-team-reveal><SectionHeading number="05" kicker="Central de dúvidas" title="Antes de servir," accent="saiba como funciona." description={`${TEAM_FAQ.length} respostas organizadas por assunto para esclarecer a missão, a inscrição, as funções e os próximos passos.`}/></div>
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
                return items.length===0?null:<section key={group.key} aria-label={group.label} className={styles.faqGroup}><h3>{group.label}<span>{String(items.length).padStart(2,"0")}</span></h3>{items.map(q=><details className={styles.faqItem} key={q.question}><summary><span>{q.question}</span><i aria-hidden="true"/></summary><div><p>{q.answer}</p>{q.link&&(q.link.href.startsWith("/")&&!q.link.href.endsWith(".pdf")?<Link href={q.link.href}>{q.link.label} <Icon name="arrow"/></Link>:<a href={q.link.href} {...(q.link.href.endsWith(".pdf")?{target:"_blank",rel:"noopener noreferrer"}:{})}>{q.link.label} <Icon name="arrow"/></a>)}</div></details>)}</section>;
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
      <SiteFooter/>
    </div>
    <div className={styles.mobileBottom}><RegistrationCTA label="INSCRIÇÃO DA EQUIPE"/></div>
  </main>;
}
