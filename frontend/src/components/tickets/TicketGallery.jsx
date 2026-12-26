import { useMemo, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import * as Dialog from "@radix-ui/react-dialog";
import useEmblaCarousel from "embla-carousel-react";
import { Download, ArrowRight, ChevronLeft, ChevronRight, Maximize2, Pause, Play, Ticket, X } from "lucide-react";
import api, { API } from "@/lib/api";
import { useLanguage } from "@/components/AppLayout";
import { ticketCopy } from "./copy";
import { ticketArt } from "./ticketArt.mjs";
import "./gallery.css";

function saveImage(event, image, id) {
  // The link still downloads the vector version if PNG export is unavailable.
  if (!image?.naturalWidth) return;
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth * 2;
  canvas.height = image.naturalHeight * 2;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const png = canvas.toDataURL("image/png");
  if (!png.startsWith("data:image/png")) return;
  const link = document.createElement("a");
  link.download = "WinPulse-"+id+".png";
  link.href = png;
  event.preventDefault();
  link.click();
}

function Slip({ ticket, t, locale, large = false }) {
  const graphic = useRef(null);
  const { date, count, odds, image_id, id } = ticket;
  const art = useMemo(()=>image_id ? null : ticketArt(ticket,t,locale),[image_id,ticket,t,locale]);
  const number = new Intl.NumberFormat(locale,{minimumFractionDigits:2,maximumFractionDigits:2});
  const label = [date || t.date, count+" "+t.matches, t.odds+" "+number.format(odds)].join(" · ");
  if (art) return <span className="tg-slip tg-art">
    <img ref={graphic} className="tg-graphic" src={art.src} alt={art.alt} width="800" height="1090" draggable={false}/>
    {large ? <a onClick={event=>saveImage(event,graphic.current,id)} href={art.src} download={"WinPulse-"+id+".svg"} className="tg-open">
      <Download size={16}/>{t.save}
    </a> : <span className="tg-open"><Maximize2 size={14}/>{t.open}</span>}
  </span>;
  return <span className="tg-slip">
    <span className="tg-top">
      <span><Ticket size={17} />{t.photo}</span>
      <span dir="ltr">{date || t.date}</span>
    </span>
    <img className="tg-photo" alt={label} loading={large ? "eager" : "lazy"}
      src={API+"/ticket-gallery/"+id+"/"+image_id+"/"+(large?"photo":"thumb")} />
    <span className="tg-bottom">
      <span>{count} {t.matches}</span>
      <span>{t.odds} <b>{number.format(odds)}</b></span>
    </span>
    {!large && <span className="tg-open"><Maximize2 size={14}/>{t.open}</span>}
  </span>;
}

function Carousel({ items, visible }) {
  const {language, locale} = useLanguage();
  const t = useMemo(()=>ticketCopy(language),[language]);
  const [viewport, slider] = useEmblaCarousel({ loop:true, containScroll:false, align:"center", duration:36 });
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const [playing, setPlaying] = useState(() => !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [hover, setHover] = useState(false);
  const touch = useRef(null);
  const trigger = useRef(null);
  const many = items.length > 1;
  useEffect(() => {
    if (!slider) return;
    const select = () => setIndex(slider.selectedScrollSnap());
    const pause = () => setPlaying(false);
    slider.on("select",select).on("pointerDown",pause);
    return () => { slider.off("select",select).off("pointerDown",pause); };
  },[slider]);
  useEffect(() => {
    if (!slider || !many || !playing || hover || open || !visible) return;
    const timer = setInterval(() => {
      if (!document.hidden) slider.canScrollNext() ? slider.scrollNext() : slider.scrollTo(0);
    },6000);
    return () => clearInterval(timer);
  },[slider,many,playing,hover,open,visible]);

  function go(i) {
    setPlaying(false);
    const next = (i+items.length)%items.length;
    setIndex(next);
    slider?.scrollTo(next, open || window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }
  function swipe(e) {
    const start = touch.current;
    touch.current = null;
    if (!start || e.changedTouches.length !== 1 || window.visualViewport?.scale > 1) return;
    const dx = start.clientX - e.changedTouches[0].clientX;
    const dy = start.clientY - e.changedTouches[0].clientY;
    if (Math.abs(dx) > Math.max(50, Math.abs(dy)*1.5)) go(index+Math.sign(dx));
  }
  const navigation = <div className="tg-nav" dir="ltr">
    {many && <button type="button" aria-label={t.previous} onClick={()=>go(index-1)}><ChevronLeft/></button>}
    <span>{index+1} / {items.length}</span>
    {many && <button type="button" aria-label={t.next} onClick={()=>go(index+1)}><ChevronRight/></button>}
    {many && !open && <button type="button" aria-label={playing?t.pause:t.play} onClick={()=>setPlaying(!playing)}>
      {playing?<Pause size={17}/>:<Play size={17}/>}
    </button>}
  </div>;

  return <section className="tg-gallery" aria-label={t.title}>
    <div className="tg-heading">
      <span><Ticket size={18}/>{t.subtitle}</span>
      <h2>{t.title}</h2>
    </div>
    <div className="tg-viewport" dir="ltr" ref={viewport}
      onPointerEnter={e=>setHover(e.pointerType==="mouse")} onPointerLeave={()=>setHover(false)}
      onFocus={()=>setPlaying(false)}>
      <div className="tg-track">
        {items.map((item,i)=><div className="tg-slide" key={item.id}>
          <button type="button" className="tg-card" dir={language==="ar"?"rtl":"ltr"}
            data-current={index===i} aria-haspopup="dialog"
            onClick={e=>{trigger.current=e.currentTarget;go(i);setOpen(true);}}>
            <Slip ticket={item} t={t} locale={locale}/>
          </button>
        </div>)}
      </div>
    </div>
    {navigation}
    <p>{t.note}</p>
    <Link to="/resultats">{t.history}<ArrowRight size={15}/></Link>
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="tg-backdrop"/>
        <Dialog.Content className="tg-viewer" aria-describedby={undefined}
          onCloseAutoFocus={e=>{e.preventDefault();trigger.current?.focus({preventScroll:true});}}
          onTouchStart={e=>{touch.current=e.touches.length===1?e.touches[0]:null;}} onTouchEnd={swipe}
          onKeyDown={e=>{if(e.key==="ArrowLeft") go(index-1); if(e.key==="ArrowRight") go(index+1);}}>
          <div className="tg-bar">
            <Dialog.Title>{t.subtitle}</Dialog.Title>
            <Dialog.Close aria-label={t.close}><X/></Dialog.Close>
          </div>
          <div key={items[index].id} className="tg-detail">
            <Slip ticket={items[index]} t={t} locale={locale} large/>
          </div>
          {navigation}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </section>;
}

export default function TicketGallery() {
  const root = useRef(null);
  const [near, setNear] = useState(() => window.location.hash === "#combines");
  const [visible, setVisible] = useState(false);
  useEffect(()=>{
    if (!window.IntersectionObserver) { setNear(true);setVisible(true);return; }
    const preload = new IntersectionObserver(([entry])=>{
      if (entry.isIntersecting) {setNear(true);preload.disconnect();}
    }, {rootMargin:"600px"});
    const active = new IntersectionObserver(([entry])=>setVisible(entry.isIntersecting));
    preload.observe(root.current);
    active.observe(root.current);
    return ()=>{preload.disconnect();active.disconnect();};
  },[]);
  const {data} = useQuery({
    queryKey:["ticket-gallery"], enabled:near, retry:1, staleTime:60000,
    refetchOnWindowFocus:false,
    queryFn:async ({signal})=>(await api.get("/ticket-gallery",{signal,publicJournal:true,timeout:8500})).data.items,
  });
  const ready = Boolean(data?.length);
  useEffect(()=>{
    if (!ready || window.location.hash !== "#combines") return;
    // Results and fixtures above this anchor finish loading independently.
    const element = root.current;
    const align = () => {
      if (window.location.hash === "#combines") element.scrollIntoView({block:"start",behavior:"instant"});
    };
    align();
    if (!window.ResizeObserver) return;
    const observer = new ResizeObserver(align);
    observer.observe(element.parentElement);
    const events = ["pointerdown","wheel","keydown","touchstart"];
    function stop() {
      observer.disconnect();
      clearTimeout(timer);
      events.forEach(event=>window.removeEventListener(event,stop));
    }
    const timer = setTimeout(stop,9000);
    events.forEach(event=>window.addEventListener(event,stop,{passive:true}));
    return stop;
  },[ready]);
  return <div ref={root} id="combines">
    {data?.length>0 && <Carousel key={data.map(item=>item.id).join(",")} items={data} visible={visible}/>}
  </div>;
}
