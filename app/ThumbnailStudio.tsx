"use client";

import { ChangeEvent, DragEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";

type Format = "png" | "jpeg" | "webp";
type Aspect = "horizontal" | "vertical";
type Tweak = { textX: number; textY: number; text2X: number; text2Y: number; imageX: number; imageY: number; zoom: number };
type TextEffect = "outline" | "shadow" | "plate" | "glow";

const FONTS = [
  "Automática", "Impact", "Arial Black", "Trebuchet MS", "Verdana", "Arial", "Georgia", "Times New Roman",
  "Courier New", "Tahoma", "Palatino Linotype", "Lucida Console", "Franklin Gothic Medium", "Gill Sans",
  "Century Gothic", "Bookman Old Style", "Candara", "Calibri", "Cambria", "Rockwell", "Copperplate", "Brush Script MT", "Yellowtail"
];

const YELLOWTAIL_CANVAS_FONT = '900 80px "Yellowtail"';

const STYLES = [
  { id: "future", name: "Futurista", desc: "Brillo eléctrico", colors: ["#635bff", "#d9ff43"] },
  { id: "tech", name: "Tecnológico", desc: "Líneas precisas", colors: ["#00d4ff", "#10182f"] },
  { id: "cinema", name: "Cinematográfico", desc: "Contraste épico", colors: ["#ffb000", "#17110c"] },
  { id: "drama", name: "Dramático", desc: "Rojo intenso", colors: ["#ff304f", "#16070b"] },
  { id: "neon", name: "Neón", desc: "Noche vibrante", colors: ["#ff35c8", "#00f0ff"] },
  { id: "gaming", name: "Gaming", desc: "Energía máxima", colors: ["#b6ff2e", "#6027ff"] },
  { id: "minimal", name: "Minimalista", desc: "Claro y directo", colors: ["#ffffff", "#111111"] },
  { id: "retro", name: "Retro", desc: "Ondas y sol vintage", colors: ["#ff6b35", "#ffd166"] },
  { id: "comic", name: "Cómic", desc: "Explosión de viñeta", colors: ["#fff200", "#ff304f"] },
  { id: "urban", name: "Urbano", desc: "Cinta y trazos", colors: ["#00e5ff", "#ff4dc4"] },
  { id: "luxury", name: "Elegante", desc: "Marcos dorados", colors: ["#d6ad60", "#17120a"] },
  { id: "news", name: "Urgente", desc: "Titular informativo", colors: ["#ff2438", "#ffffff"] },
];

const TEXT_COLORS = [
  "#ffffff", "#f4f4f5", "#d9ff43", "#fff200", "#ffb000", "#ff6b35", "#ff304f", "#ff4dc4",
  "#b35cff", "#635bff", "#335cff", "#00a8ff", "#00e5ff", "#20e3b2", "#55e63b", "#b6ff2e",
  "#c08457", "#10131c"
];

const DEFAULT_TWEAK: Tweak = { textX: 0, textY: 0, text2X: 0, text2Y: 0, imageX: 0, imageY: 0, zoom: 1 };

function clamp(value: number, min: number, max: number) { return Math.min(max, Math.max(min, value)); }

function cleanName(text: string) {
  const cleaned = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[<>:"/\\|?*\x00-\x1F]/g, "").replace(/\s+/g, " ").trim().slice(0, 70);
  return cleaned || "Sin titulo";
}

function optimizeCopy(text: string) {
  const filler = /\b(realmente|básicamente|simplemente|probablemente|quizás)\b/gi;
  let result = text.replace(filler, "").replace(/\s+/g, " ").trim();
  if (result.length > 54) result = result.slice(0, 51).replace(/\s+\S*$/, "") + "…";
  return result.toUpperCase();
}

function openThumbDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("thumbforge-local", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("assets");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function saveLocalImage(file: Blob | null) {
  const db = await openThumbDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("assets", "readwrite");
    if (file) tx.objectStore("assets").put(file, "source"); else tx.objectStore("assets").delete("source");
    tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error);
  });
  db.close();
}

async function loadLocalImage(): Promise<Blob | null> {
  const db = await openThumbDb();
  const blob = await new Promise<Blob | null>((resolve, reject) => {
    const request = db.transaction("assets", "readonly").objectStore("assets").get("source");
    request.onsuccess = () => resolve(request.result || null); request.onerror = () => reject(request.error);
  });
  db.close(); return blob;
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const words = text.split(/\s+/); const lines: string[] = []; let line = "";
  words.forEach((word) => {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) { lines.push(line); line = word; } else line = trial;
  });
  if (line) lines.push(line); return lines.slice(0, 4);
}

function drawThumbnail(canvas: HTMLCanvasElement, image: HTMLImageElement, options: {
  aspect: Aspect; title: string; title2: string; style: string; font: string; font2: string; color: string; color2: string;
  size1: number; size2: number; text1X: number; text1Y: number; text2X: number; text2Y: number; effect1: TextEffect; effect2: TextEffect;
  cropX: number; cropY: number; cropZoom: number; tweak: Tweak; seed: number; exportScale?: boolean;
}) {
  const horizontal = options.aspect === "horizontal";
  const w = options.exportScale ? (horizontal ? 3840 : 2160) : (horizontal ? 960 : 540);
  const h = options.exportScale ? (horizontal ? 2160 : 3840) : (horizontal ? 540 : 960);
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d"); if (!ctx) return;
  const scale = Math.max(w / image.naturalWidth, h / image.naturalHeight) * options.cropZoom * options.tweak.zoom;
  const dw = image.naturalWidth * scale, dh = image.naturalHeight * scale;
  const px = clamp(options.cropX + options.tweak.imageX, 0, 100) / 100;
  const py = clamp(options.cropY + options.tweak.imageY, 0, 100) / 100;
  ctx.drawImage(image, (w - dw) * px, (h - dh) * py, dw, dh);

  const style = STYLES.find((item) => item.id === options.style) || STYLES[0];
  const dark = ctx.createLinearGradient(0, 0, horizontal ? w * .72 : 0, horizontal ? 0 : h);
  dark.addColorStop(0, horizontal ? "rgba(4,7,18,.90)" : "rgba(4,7,18,.20)");
  dark.addColorStop(1, horizontal ? "rgba(4,7,18,.04)" : "rgba(4,7,18,.88)");
  ctx.fillStyle = dark; ctx.fillRect(0, 0, w, h);

  ctx.save();
  const accent = style.colors[0]; const accent2 = style.colors[1]; const unit = Math.min(w, h) / 540;
  ctx.globalAlpha = .92; ctx.lineJoin = "round";
  if (options.style === "future") {
    ctx.fillStyle = accent; ctx.beginPath(); ctx.moveTo(w * .62, 0); ctx.lineTo(w, 0); ctx.lineTo(w, h * .34); ctx.lineTo(w * .76, h * .24); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = accent2; ctx.lineWidth = unit * 7; ctx.translate(w * .84, h * .19); ctx.rotate(options.seed * .025);
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(0, 0, unit * (52 + i * 24), -.5, Math.PI * 1.35); ctx.stroke(); }
    ctx.fillStyle = accent2; ctx.fillRect(-unit * 8, -unit * 8, unit * 16, unit * 16);
  } else if (options.style === "tech") {
    ctx.globalAlpha = .52; ctx.strokeStyle = accent; ctx.lineWidth = unit * 1.5;
    const grid = unit * 42; for (let x = 0; x < w; x += grid) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y < h; y += grid) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    ctx.globalAlpha = 1; ctx.strokeStyle = "#00d4ff"; ctx.lineWidth = unit * 8;
    [[.68,.08,.96,.08],[.96,.08,.96,.32],[.04,.68,.04,.92],[.04,.92,.27,.92]].forEach(([x1,y1,x2,y2])=>{ctx.beginPath();ctx.moveTo(w*x1,h*y1);ctx.lineTo(w*x2,h*y2);ctx.stroke();});
  } else if (options.style === "cinema") {
    ctx.globalAlpha = .98; ctx.fillStyle = "#090807"; ctx.fillRect(0, 0, w, h * .075); ctx.fillRect(0, h * .925, w, h * .075);
    const glow = ctx.createRadialGradient(w * .78, h * .26, 0, w * .78, h * .26, w * .34); glow.addColorStop(0, "rgba(255,176,0,.48)"); glow.addColorStop(1, "rgba(255,176,0,0)"); ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = accent; ctx.fillRect(w * .68, h * .16, w * .27, unit * 8);
  } else if (options.style === "drama") {
    ctx.fillStyle = accent; ctx.beginPath(); ctx.moveTo(w, 0); ctx.lineTo(w, h * .68); ctx.lineTo(w * .72, h * .29); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = .65; ctx.fillStyle = "#ff8a38"; ctx.beginPath(); ctx.moveTo(w * .7, 0); ctx.lineTo(w * .9, 0); ctx.lineTo(w * .6, h * .45); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = .9; ctx.strokeStyle = "#fff"; ctx.lineWidth = unit * 3; for (let i=0;i<3;i++){ctx.beginPath();ctx.moveTo(w*(.76+i*.06),h*.08);ctx.lineTo(w*(.62+i*.08),h*(.36+i*.1));ctx.stroke();}
  } else if (options.style === "neon") {
    ctx.globalCompositeOperation = "screen"; ctx.shadowBlur = unit * 18; ctx.lineWidth = unit * 8;
    [[accent,w*.82,h*.22,unit*92],[accent2,w*.75,h*.3,unit*145]].forEach(([c,x,y,r])=>{ctx.shadowColor=String(c);ctx.strokeStyle=String(c);ctx.beginPath();ctx.arc(Number(x),Number(y),Number(r),0,Math.PI*2);ctx.stroke();});
    ctx.shadowColor = accent; ctx.strokeStyle = accent; ctx.beginPath(); for(let i=0;i<7;i++){const x=w*(.52+i*.08),y=h*(i%2?.14:.28);if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}ctx.stroke(); ctx.globalCompositeOperation="source-over";
  } else if (options.style === "gaming") {
    ctx.fillStyle = accent2; ctx.beginPath(); ctx.moveTo(w*.67,0);ctx.lineTo(w,0);ctx.lineTo(w,h*.46);ctx.closePath();ctx.fill();
    ctx.fillStyle = accent; for(let i=0;i<3;i++){const x=w*(.66+i*.09);ctx.beginPath();ctx.moveTo(x,h*.12);ctx.lineTo(x+w*.07,h*.22);ctx.lineTo(x,h*.32);ctx.lineTo(x+w*.035,h*.22);ctx.closePath();ctx.fill();}
    ctx.strokeStyle="#fff";ctx.lineWidth=unit*4;ctx.strokeRect(w*.72,h*.08,w*.22,h*.3);
  } else if (options.style === "retro") {
    const sun = ctx.createRadialGradient(w*.82,h*.22,unit*8,w*.82,h*.22,unit*125);sun.addColorStop(0,"#ffd166");sun.addColorStop(1,"rgba(255,107,53,0)");ctx.fillStyle=sun;ctx.fillRect(w*.5,0,w*.5,h*.55);
    ctx.strokeStyle=accent;ctx.lineWidth=unit*7;for(let i=0;i<5;i++){ctx.beginPath();ctx.moveTo(w*.58,h*(.1+i*.065));ctx.lineTo(w*.98,h*(.1+i*.065));ctx.stroke();}
  } else if (options.style === "comic") {
    ctx.fillStyle=accent;ctx.translate(w*.82,h*.22);for(let i=0;i<18;i++){ctx.rotate(Math.PI/9);ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(unit*150,-unit*11);ctx.lineTo(unit*150,unit*11);ctx.closePath();ctx.fill();}
    ctx.fillStyle=accent2;ctx.beginPath();ctx.arc(0,0,unit*74,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#111";ctx.lineWidth=unit*7;ctx.stroke();
  } else if (options.style === "urban") {
    ctx.globalAlpha=.84;ctx.fillStyle=accent2;ctx.translate(w*.73,h*.18);ctx.rotate(-.18);for(let i=0;i<4;i++)ctx.fillRect(-w*.13,i*unit*28,w*.42,unit*13);
    ctx.rotate(.18);ctx.strokeStyle=accent;ctx.lineWidth=unit*10;for(let i=0;i<3;i++){ctx.beginPath();ctx.moveTo(-w*.08+i*unit*25,h*.02);ctx.bezierCurveTo(w*.02,h*.18,w*.1,-h*.08,w*.24,h*.15);ctx.stroke();}
  } else if (options.style === "luxury") {
    ctx.strokeStyle=accent;ctx.lineWidth=unit*4;ctx.strokeRect(unit*22,unit*22,w-unit*44,h-unit*44);ctx.lineWidth=unit;ctx.strokeRect(unit*34,unit*34,w-unit*68,h-unit*68);
    ctx.fillStyle=accent;for(const x of [.08,.92])for(const y of [.12,.88]){ctx.beginPath();ctx.arc(w*x,h*y,unit*9,0,Math.PI*2);ctx.fill();}
  } else if (options.style === "news") {
    ctx.fillStyle=accent;ctx.fillRect(0,h*.72,w,h*.28);ctx.fillStyle="#fff";ctx.fillRect(0,h*.68,w,h*.035);ctx.fillStyle="#10131c";ctx.beginPath();ctx.moveTo(w*.72,0);ctx.lineTo(w,0);ctx.lineTo(w,h*.38);ctx.closePath();ctx.fill();
  } else {
    ctx.globalAlpha = .96; ctx.fillStyle = accent; ctx.fillRect(0, horizontal ? h * .76 : h * .67, w, h * .33);
    ctx.fillStyle = accent2; ctx.fillRect(w * .06, h * .08, unit * 18, h * .2); ctx.fillRect(w * .1, h * .08, unit * 5, h * .12);
  }
  ctx.restore();

  const drawTextBlock = (block: { text:string;font:string;color:string;size:number;x:number;y:number;effect:TextEffect;offsetX:number;offsetY:number;secondary?:boolean }) => {
    if (!block.text.trim()) return;
    const fontFamily = block.font === "Automática" ? (block.secondary ? "Arial Black" : "Impact") : block.font;
    let fontSize = (horizontal ? h * .16 : w * .15) * block.size / 100;
    ctx.font = `900 ${fontSize}px "${fontFamily}", Arial, sans-serif`;
    const maxWidth = horizontal ? w * .68 : w * .88;
    let lines = wrapText(ctx, block.text, maxWidth);
    while (lines.some((line) => ctx.measureText(line).width > maxWidth) && fontSize > 20) { fontSize *= .93;ctx.font=`900 ${fontSize}px "${fontFamily}", Arial, sans-serif`;lines=wrapText(ctx,block.text,maxWidth); }
    const lineHeight=fontSize*.91,blockHeight=lines.length*lineHeight;
    const x=clamp(block.x+block.offsetX,2,98)/100*w,y=clamp(block.y+block.offsetY,3,97)/100*h-blockHeight/2;
    const chosenColor=block.color==="auto"?(block.secondary?accent:(options.style==="minimal"?"#10131c":"#ffffff")):block.color;
    ctx.textAlign="center";ctx.textBaseline="top";ctx.lineJoin="round";
    lines.forEach((line,index)=>{const ly=y+index*lineHeight;ctx.font=`900 ${fontSize}px "${fontFamily}", Arial, sans-serif`;const lineW=ctx.measureText(line).width;
      ctx.shadowColor=block.effect==="glow"?chosenColor:"rgba(0,0,0,.72)";ctx.shadowBlur=block.effect==="glow"?fontSize*.32:fontSize*.13;ctx.shadowOffsetY=block.effect==="shadow"?fontSize*.12:fontSize*.05;
      if(block.effect==="plate"){ctx.fillStyle="rgba(6,8,16,.84)";ctx.fillRect(x-lineW/2-fontSize*.18,ly-fontSize*.07,lineW+fontSize*.36,lineHeight*.92);}
      if(block.effect==="outline"){ctx.strokeStyle=options.style==="minimal"?"rgba(255,255,255,.9)":"rgba(4,6,14,.95)";ctx.lineWidth=fontSize*.11;ctx.strokeText(line,x,ly);}
      ctx.fillStyle=chosenColor;ctx.fillText(line,x,ly);
    });ctx.shadowColor="transparent";
  };
  drawTextBlock({text:options.title||"TU TÍTULO",font:options.font,color:options.color,size:options.size1,x:options.text1X,y:options.text1Y,effect:options.effect1,offsetX:options.tweak.textX||0,offsetY:options.tweak.textY||0});
  drawTextBlock({text:options.title2,font:options.font2,color:options.color2,size:options.size2,x:options.text2X,y:options.text2Y,effect:options.effect2,offsetX:options.tweak.text2X||0,offsetY:options.tweak.text2Y||0,secondary:true});
  ctx.shadowColor = "transparent";
  const tag = options.style === "cinema" ? "ESTRENO" : options.style === "tech" ? "NUEVO" : "NO TE LO PIERDAS";
  const tagX = horizontal ? w * .075 : w * .5; const tagY = horizontal ? h * .18 : h * .13;
  ctx.font = `800 ${Math.max(13, w * .018)}px Arial`; const tagW = ctx.measureText(tag).width + w * .035;
  ctx.fillStyle = style.colors[1]; ctx.fillRect(tagX - (horizontal ? 0 : tagW / 2), tagY, tagW, w * .04);
  ctx.fillStyle = options.style === "minimal" ? "#fff" : "#090b14"; ctx.textAlign = horizontal ? "left" : "center";
  ctx.fillText(tag, horizontal ? tagX + w * .0175 : tagX, tagY + w * .009);
}

export default function ThumbnailStudio() {
  const fileInput = useRef<HTMLInputElement>(null);
  const draftCanvas = useRef<HTMLCanvasElement>(null); const draftVerticalCanvas = useRef<HTMLCanvasElement>(null); const horizontalCanvas = useRef<HTMLCanvasElement>(null); const verticalCanvas = useRef<HTMLCanvasElement>(null); const editCanvas = useRef<HTMLCanvasElement>(null);
  const [imageSrc, setImageSrc] = useState(""); const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [fileInfo, setFileInfo] = useState(""); const [title, setTitle] = useState(""); const [font, setFont] = useState("Automática");
  const [color, setColor] = useState("auto"); const [size1, setSize1] = useState(100); const [text1X, setText1X] = useState(32); const [text1Y, setText1Y] = useState(54); const [effect1, setEffect1] = useState<TextEffect>("outline");
  const [title2, setTitle2] = useState(""); const [font2, setFont2] = useState("Arial Black"); const [color2, setColor2] = useState("#d9ff43"); const [size2, setSize2] = useState(58); const [text2X, setText2X] = useState(34); const [text2Y, setText2Y] = useState(78); const [effect2, setEffect2] = useState<TextEffect>("plate");
  const [style, setStyle] = useState("future");
  const [cropX, setCropX] = useState(50); const [cropY, setCropY] = useState(50); const [cropZoom, setCropZoom] = useState(1);
  const [safeZones, setSafeZones] = useState(true); const [consent, setConsent] = useState(false); const [generated, setGenerated] = useState(false);
  const [progress, setProgress] = useState(0); const [message, setMessage] = useState(""); const [error, setError] = useState("");
  const [seeds, setSeeds] = useState({ horizontal: 0, vertical: 2 });
  const [tweaks, setTweaks] = useState<Record<Aspect, Tweak>>({ horizontal: { ...DEFAULT_TWEAK }, vertical: { ...DEFAULT_TWEAK } });
  const [editAspect, setEditAspect] = useState<Aspect | null>(null); const [editBackup, setEditBackup] = useState<Tweak | null>(null);
  const [downloadAspect, setDownloadAspect] = useState<Aspect | null>(null); const [remakeAspect, setRemakeAspect] = useState<Aspect | "all" | null>(null);
  const [formats, setFormats] = useState<Format[]>(["png"]); const [restored, setRestored] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem("thumbforge-settings");
      if (raw) {
        const s = JSON.parse(raw);
        setTitle(s.title || ""); setFont(s.font || "Automática"); setColor(s.color || "auto"); setSize1(s.size1 || (s.prominence ? 70 + s.prominence * 15 : 100)); setText1X(s.text1X ?? 32); setText1Y(s.text1Y ?? 54); setEffect1(s.effect1 || "outline");
        setTitle2(s.title2 || ""); setFont2(s.font2 || "Arial Black"); setColor2(s.color2 || "#d9ff43"); setSize2(s.size2 || 58); setText2X(s.text2X ?? 34); setText2Y(s.text2Y ?? 78); setEffect2(s.effect2 || "plate");
        setStyle(s.style || "future"); setCropX(s.cropX ?? 50); setCropY(s.cropY ?? 50); setCropZoom(s.cropZoom || 1);
        setSafeZones(s.safeZones ?? true); setConsent(s.consent ?? false); setGenerated(s.generated ?? false);
        if (s.tweaks) setTweaks({ horizontal: { ...DEFAULT_TWEAK, ...s.tweaks.horizontal }, vertical: { ...DEFAULT_TWEAK, ...s.tweaks.vertical } }); if (s.seeds) setSeeds(s.seeds);
      }
      loadLocalImage().then((blob) => { if (blob) { setImageSrc(URL.createObjectURL(blob)); setRestored(true); } }).catch(() => undefined);
    } catch { /* the app remains usable without restoration */ }
  }, []);

  useEffect(() => {
    const payload = { title, font, color, size1, text1X, text1Y, effect1, title2, font2, color2, size2, text2X, text2Y, effect2, style, cropX, cropY, cropZoom, safeZones, consent, generated, tweaks, seeds };
    localStorage.setItem("thumbforge-settings", JSON.stringify(payload));
  }, [title, font, color, size1, text1X, text1Y, effect1, title2, font2, color2, size2, text2X, text2Y, effect2, style, cropX, cropY, cropZoom, safeZones, consent, generated, tweaks, seeds]);

  useEffect(() => {
    if (!imageSrc) { setImage(null); return; }
    const next = new Image(); next.onload = () => { setImage(next); setFileInfo(`${next.naturalWidth} × ${next.naturalHeight} px`); };
    next.onerror = () => setError("No se ha podido leer la imagen. Prueba con otro archivo."); next.src = imageSrc;
  }, [imageSrc]);

  const renderOptions = useCallback((aspect: Aspect) => ({ aspect, title, title2, style, font, font2, color, color2, size1, size2, text1X, text1Y, text2X, text2Y, effect1, effect2, cropX, cropY, cropZoom, tweak: tweaks[aspect], seed: seeds[aspect] }), [title, title2, style, font, font2, color, color2, size1, size2, text1X, text1Y, text2X, text2Y, effect1, effect2, cropX, cropY, cropZoom, tweaks, seeds]);

  useEffect(() => {
    if (!image) return;
    let cancelled = false;
    const paint = () => {
      if (cancelled) return;
      if (draftCanvas.current) drawThumbnail(draftCanvas.current, image, renderOptions("horizontal"));
      if (draftVerticalCanvas.current) drawThumbnail(draftVerticalCanvas.current, image, renderOptions("vertical"));
      if (horizontalCanvas.current) drawThumbnail(horizontalCanvas.current, image, renderOptions("horizontal"));
      if (verticalCanvas.current) drawThumbnail(verticalCanvas.current, image, renderOptions("vertical"));
      if (editAspect && editCanvas.current) drawThumbnail(editCanvas.current, image, renderOptions(editAspect));
    };
    if (font === "Yellowtail" || font2 === "Yellowtail") {
      // Canvas does not repaint when a web font finishes loading.
      void document.fonts.load(YELLOWTAIL_CANVAS_FONT).then(paint, paint);
    } else {
      paint();
    }
    return () => { cancelled = true; };
  }, [image, renderOptions, generated, editAspect, font, font2]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (imageSrc || title || title2) { event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("beforeunload", warn); return () => window.removeEventListener("beforeunload", warn);
  }, [imageSrc, title, title2]);

  const processFile = async (file?: File) => {
    setError(""); setMessage(""); if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) { setError("Formato no válido. Usa una imagen PNG, JPG o WebP."); return; }
    if (file.size > 25 * 1024 * 1024) { setError("La imagen supera los 25 MB. Elige un archivo más ligero."); return; }
    const url = URL.createObjectURL(file); const probe = new Image();
    probe.onload = async () => {
      if (probe.naturalWidth < 640 || probe.naturalHeight < 360) { URL.revokeObjectURL(url); setError("La resolución es demasiado baja. Usa al menos 640 × 360 px para un resultado nítido."); return; }
      if (imageSrc.startsWith("blob:")) URL.revokeObjectURL(imageSrc);
      setImageSrc(url); setFileInfo(`${file.name} · ${probe.naturalWidth} × ${probe.naturalHeight} px · ${(file.size / 1048576).toFixed(1)} MB`);
      setGenerated(false); setRestored(false); await saveLocalImage(file).catch(() => setMessage("La imagen funciona, pero no se ha podido guardar para recuperarla después."));
    };
    probe.onerror = () => { URL.revokeObjectURL(url); setError("El archivo parece dañado o no contiene una imagen válida."); };
    probe.src = url;
  };

  const onDrop = (event: DragEvent<HTMLButtonElement>) => { event.preventDefault(); processFile(event.dataTransfer.files[0]); };
  const onFileChange = (event: ChangeEvent<HTMLInputElement>) => processFile(event.target.files?.[0]);

  const generate = () => {
    setError("");
    if (!image) { setError("Añade una imagen antes de generar las miniaturas."); return; }
    if (!title.trim()) { setError("Escribe el texto que aparecerá en la miniatura."); return; }
    if (!consent) { setError("Confirma los derechos de uso de la imagen para continuar."); return; }
    setProgress(12); setMessage("Preparando las composiciones 4K…");
    const timer = window.setInterval(() => setProgress((p) => Math.min(p + 17, 92)), 120);
    window.setTimeout(() => { window.clearInterval(timer); setProgress(100); setGenerated(true); setRemakeAspect(null); setMessage("Dos miniaturas listas. Puedes descargarlas, rehacerlas o retocarlas por separado."); window.setTimeout(() => document.getElementById("resultados")?.scrollIntoView({ behavior: "smooth" }), 80); }, 760);
  };

  const remake = (aspect: Aspect) => {
    setRemakeAspect(aspect); setGenerated(false); setProgress(0); setError("");
    setMessage(`Has vuelto a la configuración desde la versión ${aspect === "horizontal" ? "horizontal" : "vertical"}. Cambia colores, tipografías, textos o estilo y vuelve a generar.`);
    window.setTimeout(() => document.getElementById("configuracion")?.scrollIntoView({ behavior: "smooth" }), 60);
  };

  const openEdit = (aspect: Aspect) => { setEditBackup({ ...tweaks[aspect] }); setEditAspect(aspect); };
  const cancelEdit = () => {
    if (editAspect && editBackup) setTweaks((current) => ({ ...current, [editAspect]: { ...editBackup } }));
    setEditAspect(null); setEditBackup(null);
  };

  const updateTweak = (aspect: Aspect, key: keyof Tweak, value: number) => setTweaks((current) => ({ ...current, [aspect]: { ...current[aspect], [key]: value } }));

  const canvasBlob = (canvas: HTMLCanvasElement, type: string, quality = .93) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

  const downloadSelected = async () => {
    if (!downloadAspect || !image) return;
    setMessage("Creando los archivos 4K en tu dispositivo…");
    try {
      const options = renderOptions(downloadAspect);
      if (options.font === "Yellowtail" || options.font2 === "Yellowtail") {
        try {
          const faces = await document.fonts.load(YELLOWTAIL_CANVAS_FONT);
          if (!faces.length) throw new Error("font unavailable");
        } catch {
          setError("No se ha podido cargar Yellowtail. Recarga la página y vuelve a intentar la descarga.");
          return;
        }
      }
      for (const format of formats) {
        const canvas = document.createElement("canvas");
        drawThumbnail(canvas, image, { ...options, exportScale: true });
        const mime = `image/${format}`; const blob = await canvasBlob(canvas, mime, format === "jpeg" ? .94 : 1);
        if (!blob) throw new Error("export");
        const link = document.createElement("a"); link.href = URL.createObjectURL(blob);
        const orientation = downloadAspect === "horizontal" ? "Horizontal" : "Vertical";
        link.download = `Miniatura - ${cleanName(title)} - ${orientation}.${format === "jpeg" ? "jpg" : format}`; link.click();
        window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      }
      setMessage(`${formats.length === 1 ? "Archivo descargado" : "Archivos descargados"} en calidad 4K.`); setDownloadAspect(null);
    } catch { setError("No se ha podido exportar la imagen. Libera memoria o prueba con otro formato."); }
  };

  const resetAll = async () => {
    if (!window.confirm("Si empiezas de nuevo se perderá el trabajo actual. ¿Quieres continuar?")) return;
    if (imageSrc.startsWith("blob:")) URL.revokeObjectURL(imageSrc);
    setImageSrc(""); setImage(null); setTitle(""); setFont("Automática"); setColor("auto"); setSize1(100); setText1X(32); setText1Y(54); setEffect1("outline");
    setTitle2(""); setFont2("Arial Black"); setColor2("#d9ff43"); setSize2(58); setText2X(34); setText2Y(78); setEffect2("plate"); setStyle("future");
    setCropX(50); setCropY(50); setCropZoom(1); setConsent(false); setGenerated(false); setProgress(0); setMessage(""); setError("");
    setEditAspect(null); setEditBackup(null); setDownloadAspect(null); setRemakeAspect(null);
    setTweaks({ horizontal: { ...DEFAULT_TWEAK }, vertical: { ...DEFAULT_TWEAK } }); localStorage.removeItem("thumbforge-settings"); await saveLocalImage(null).catch(() => undefined); window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const hasWork = Boolean(imageSrc || title || title2 || generated || remakeAspect || editAspect || downloadAspect || font !== "Automática" || color !== "auto" || size1 !== 100 || text1X !== 32 || text1Y !== 54 || effect1 !== "outline" || font2 !== "Arial Black" || color2 !== "#d9ff43" || size2 !== 58 || text2X !== 34 || text2Y !== 78 || effect2 !== "plate" || style !== "future" || cropX !== 50 || cropY !== 50 || cropZoom !== 1);
  const goBack = () => {
    if (downloadAspect) { setDownloadAspect(null); return; }
    if (editAspect) { cancelEdit(); return; }
    if (remakeAspect) { setGenerated(true); setRemakeAspect(null); setProgress(100); setMessage("Has vuelto a los resultados sin perder la configuración."); window.setTimeout(() => document.getElementById("resultados")?.scrollIntoView({ behavior: "smooth" }), 60); return; }
    if (generated) { setGenerated(false); setRemakeAspect("all"); setProgress(0); setMessage("Puedes revisar la configuración. Pulsa Atrás para volver a los resultados."); window.setTimeout(() => document.getElementById("configuracion")?.scrollIntoView({ behavior: "smooth" }), 60); return; }
    if (hasWork) void resetAll();
  };

  const activeStyle = useMemo(() => STYLES.find((item) => item.id === style) || STYLES[0], [style]);

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#inicio" aria-label="ThumbForge, inicio"><span className="brand-mark">TF</span><span>THUMB<span>FORGE</span></span></a>
        <div className="header-actions"><button className="back-button" type="button" onClick={goBack} disabled={!hasWork} aria-label="Volver al paso anterior">← Atrás</button><div className="local-badge"><span /> 100% LOCAL · SIN IA</div>{(imageSrc || title || title2) && <button className="reset-link" onClick={resetAll}>Empezar de nuevo</button>}</div>
      </header>

      {!generated && !remakeAspect && <section className="hero" id="inicio">
        <div className="eyebrow">ESTUDIO DE MINIATURAS 4K</div>
        <h1>Haz que se detengan.<br /><em>Haz que hagan clic.</em></h1>
        <p>Convierte una imagen en dos miniaturas listas para YouTube: horizontal y vertical. Sin subir archivos, sin cuentas y sin inteligencia artificial.</p>
        <div className="hero-pills"><span>3840 × 2160</span><span>2160 × 3840</span><span>PNG · JPG · WEBP</span></div>
      </section>}

      {!generated && <div className="studio-grid" id="configuracion">
        <section className="controls-panel" aria-label="Configuración de la miniatura">
          {remakeAspect && <div className="remake-banner" role="status"><b>← Has vuelto al editor</b><span>{remakeAspect === "all" ? "Revisa los colores, letras y demás opciones. Puedes volver a los resultados con el botón Atrás." : `Estás rehaciendo desde la versión ${remakeAspect === "horizontal" ? "horizontal" : "vertical"}. Modifica lo que necesites y genera de nuevo.`}</span></div>}
          <div className="section-heading"><span>01</span><div><small>IMAGEN BASE</small><h2>Encuadre</h2></div></div>
          {!imageSrc ? (
            <button className="dropzone" type="button" onClick={() => fileInput.current?.click()} onDrop={onDrop} onDragOver={(e) => e.preventDefault()}>
              <span className="upload-icon">↑</span><strong>Arrastra tu imagen aquí</strong><small>o pulsa para buscar en tu dispositivo</small><b>PNG, JPG o WEBP · máximo 25 MB</b>
            </button>
          ) : (
            <div className="file-loaded"><div className="file-check">✓</div><div><strong>Imagen lista</strong><small>{fileInfo}</small>{restored && <small>Trabajo recuperado del navegador</small>}</div><button onClick={() => fileInput.current?.click()}>Cambiar</button></div>
          )}
          <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={onFileChange} />

          {image && <div className="crop-controls">
            <label><span>Zoom <b>{cropZoom.toFixed(2)}×</b></span><input type="range" min="1" max="2.2" step=".02" value={cropZoom} onChange={(e) => setCropZoom(+e.target.value)} /></label>
            <label><span>Posición horizontal <b>{cropX}%</b></span><input type="range" min="0" max="100" value={cropX} onChange={(e) => setCropX(+e.target.value)} /></label>
            <label><span>Posición vertical <b>{cropY}%</b></span><input type="range" min="0" max="100" value={cropY} onChange={(e) => setCropY(+e.target.value)} /></label>
            <div className={cropZoom <= 1.02 ? "zoom-notice important" : "zoom-notice"} role="note"><b>i</b><span>Para desplazar la imagen a los lados o arriba y abajo, aumenta primero el zoom por encima de 1×.</span></div>
          </div>}

          <div className="divider" />
          <div className="section-heading"><span>02</span><div><small>MENSAJE</small><h2>Texto y estilo</h2></div></div>
          <div className="text-editor-card primary-text">
            <div className="text-editor-title"><span>1</span><div><strong>Texto principal</strong><small>El mensaje que más debe destacar</small></div></div>
            <label className="field"><span>Contenido <b>{title.length}/80</b></span><textarea value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder="Ej. El secreto que nadie te contó" /></label>
            <button className="optimize-button" type="button" disabled={!title.trim()} onClick={() => setTitle(optimizeCopy(title))}>✦ Optimizar texto</button>
            <div className="two-fields text-options"><label className="field"><span>Tipografía</span><select value={font} onChange={(e) => setFont(e.target.value)}>{FONTS.map((item) => <option key={item}>{item}</option>)}</select></label><label className="field"><span>Acabado</span><select value={effect1} onChange={(e) => setEffect1(e.target.value as TextEffect)}><option value="outline">Contorno</option><option value="shadow">Sombra</option><option value="plate">Sobre banda</option><option value="glow">Resplandor</option></select></label></div>
            <ColorPalette value={color} onChange={setColor} label="Color del texto principal" />
            <div className="text-transform-controls"><PercentInput label="Tamaño" min={40} max={180} value={size1} onChange={setSize1} /><Range label="Izquierda / derecha" min={5} max={95} value={text1X} onChange={setText1X} /><Range label="Arriba / abajo" min={8} max={92} value={text1Y} onChange={setText1Y} /></div>
          </div>
          <div className="text-editor-card secondary-text">
            <div className="text-editor-title"><span>2</span><div><strong>Segundo texto</strong><small>Opcional e independiente del principal</small></div></div>
            <label className="field"><span>Contenido <b>{title2.length}/60</b></span><textarea value={title2} maxLength={60} onChange={(e) => setTitle2(e.target.value)} placeholder="Ej. Te sorprenderá" /></label>
            <div className="two-fields text-options"><label className="field"><span>Tipografía</span><select value={font2} onChange={(e) => setFont2(e.target.value)}>{FONTS.map((item) => <option key={item}>{item}</option>)}</select></label><label className="field"><span>Acabado</span><select value={effect2} onChange={(e) => setEffect2(e.target.value as TextEffect)}><option value="outline">Contorno</option><option value="shadow">Sombra</option><option value="plate">Sobre banda</option><option value="glow">Resplandor</option></select></label></div>
            <ColorPalette value={color2} onChange={setColor2} label="Color del segundo texto" />
            <div className="text-transform-controls"><PercentInput label="Tamaño" min={30} max={150} value={size2} onChange={setSize2} /><Range label="Izquierda / derecha" min={5} max={95} value={text2X} onChange={setText2X} /><Range label="Arriba / abajo" min={8} max={92} value={text2Y} onChange={setText2Y} /></div>
          </div>

          <div className="divider" />
          <div className="section-heading"><span>03</span><div><small>ATMÓSFERA</small><h2>Estilo visual</h2></div></div>
          <StyleDropdown value={style} onChange={setStyle} />

          <label className="consent"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /><span>Confirmo que tengo derecho a utilizar esta imagen y el consentimiento necesario de las personas representadas.</span></label>
          <button className="generate-button" type="button" onClick={generate} disabled={progress > 0 && progress < 100}><span>Generar miniaturas 4K</span><b>→</b></button>
          {(progress > 0 && progress < 100) && <div className="progress" role="status"><div><span style={{ width: `${progress}%` }} /></div><small>{message} {progress}%</small></div>}
          {error && <div className="alert error" role="alert">! <span>{error}</span><button onClick={() => setError("")} aria-label="Cerrar mensaje">×</button></div>}
          {message && progress === 100 && <div className="alert success" role="status">✓ <span>{message}</span></div>}
        </section>

        <aside className="preview-panel" aria-label="Vista previa en directo">
          <div className="preview-head"><div><small>VISTA PREVIA</small><strong>Horizontal y vertical</strong></div><label><input type="checkbox" checked={safeZones} onChange={(e) => setSafeZones(e.target.checked)} /> Zonas seguras</label></div>
          <div className="preview-canvases"><div className="preview-orientation"><span>16:9 · VÍDEO</span><div className="canvas-wrap horizontal empty-preview">{image ? <canvas ref={draftCanvas} aria-label="Vista previa horizontal" /> : <div className="preview-placeholder"><span>TF</span><strong>Horizontal</strong><small>Añade una imagen</small></div>}{safeZones && image && <div className="safe-zone"><span>ZONA SEGURA</span></div>}</div></div><div className="preview-orientation vertical-preview"><span>9:16 · SHORT</span><div className="canvas-wrap vertical empty-preview">{image ? <canvas ref={draftVerticalCanvas} aria-label="Vista previa vertical" /> : <div className="preview-placeholder"><span>TF</span><strong>Vertical</strong><small>Añade una imagen</small></div>}{safeZones && image && <div className="safe-zone"><span>ZONA SEGURA</span></div>}</div></div></div>
          <div className="preview-help"><b>✎</b><span>Después de generar las miniaturas 4K podrás modificar cada formato por separado.</span></div>
          <div className="preview-spec"><span><i style={{ background: activeStyle.colors[0] }} />{activeStyle.name}</span><span>Salida final: 4K</span></div>
          <div className="privacy-note"><strong>Privado por diseño</strong><p>La imagen y los ajustes se procesan y guardan únicamente en este navegador. Nunca se envían a un servidor.</p></div>
        </aside>
      </div>}

      {generated && <section className="results" id="resultados">
        <div className="results-title"><div><div className="eyebrow">RESULTADOS INDEPENDIENTES</div><h2>Listas para destacar</h2><p>Cada composición se puede descargar, rehacer o retocar sin modificar la otra.</p></div><button className="reset-outline" onClick={resetAll}>↻ Empezar de nuevo</button></div>
        <div className="result-grid">
          <ResultCard aspect="horizontal" canvasRef={horizontalCanvas} safeZones={safeZones} onDownload={setDownloadAspect} onRemake={remake} onEdit={openEdit} />
          <ResultCard aspect="vertical" canvasRef={verticalCanvas} safeZones={safeZones} onDownload={setDownloadAspect} onRemake={remake} onEdit={openEdit} />
        </div>
      </section>}

      <section className="trust-strip"><div><span>⌁</span><strong>Sin subidas</strong><small>La imagen no sale del dispositivo</small></div><div><span>4K</span><strong>Calidad profesional</strong><small>Dos formatos de alta resolución</small></div><div><span>◎</span><strong>Recuperación local</strong><small>Continúa después de una recarga</small></div></section>
      <footer><strong>THUMBFORGE</strong><span>Creación local · Sin IA · Sin bases de datos</span></footer>

      {editAspect && <div className="modal-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && cancelEdit()}><div className="modal edit-modal" role="dialog" aria-modal="true" aria-labelledby="edit-title"><div className="modal-head"><div><small>RETOQUE INDIVIDUAL</small><h2 id="edit-title">Versión {editAspect === "horizontal" ? "horizontal" : "vertical"}</h2></div><button onClick={cancelEdit} aria-label="Volver sin aplicar los cambios">×</button></div><p>Ajusta esta composición viendo el resultado al instante. La otra versión permanecerá intacta.</p><div className="edit-layout"><div className="edit-preview"><div className={`canvas-wrap ${editAspect}`}><canvas ref={editCanvas} aria-label="Previsualización del retoque" />{safeZones && <div className="safe-zone"><span>ZONA SEGURA</span></div>}</div><small>VISTA PREVIA EN DIRECTO</small></div><div className="modal-controls">
        <div className="retouch-group"><strong>Texto principal</strong><Range label="Izquierda / derecha" min={editAspect === "vertical" ? -48 : -30} max={editAspect === "vertical" ? 48 : 30} value={tweaks[editAspect].textX} onChange={(v) => updateTweak(editAspect, "textX", v)} /><Range label="Arriba / abajo" min={-30} max={30} value={tweaks[editAspect].textY} onChange={(v) => updateTweak(editAspect, "textY", v)} /></div>
        {title2.trim() && <div className="retouch-group"><strong>Segundo texto</strong><Range label="Izquierda / derecha" min={editAspect === "vertical" ? -48 : -30} max={editAspect === "vertical" ? 48 : 30} value={tweaks[editAspect].text2X} onChange={(v) => updateTweak(editAspect, "text2X", v)} /><Range label="Arriba / abajo" min={-30} max={30} value={tweaks[editAspect].text2Y} onChange={(v) => updateTweak(editAspect, "text2Y", v)} /></div>}
        <div className={cropZoom * tweaks[editAspect].zoom <= 1.02 ? "zoom-notice important" : "zoom-notice"} role="note"><b>i</b><span>El desplazamiento de la imagen necesita algo de zoom. Auméntalo por encima de 1× para crear espacio de movimiento.</span></div>
        <Range label="Reencuadrar imagen horizontal" min={-100} max={100} value={tweaks[editAspect].imageX} onChange={(v) => updateTweak(editAspect, "imageX", v)} />
        <Range label="Reencuadrar imagen vertical" min={-100} max={100} value={tweaks[editAspect].imageY} onChange={(v) => updateTweak(editAspect, "imageY", v)} />
        <Range label="Zoom adicional" min={1} max={1.8} step={.02} value={tweaks[editAspect].zoom} onChange={(v) => updateTweak(editAspect, "zoom", v)} suffix="×" />
      </div></div><div className="modal-actions"><button className="secondary-button back-modal-button" onClick={cancelEdit}>← Volver sin aplicar</button><button className="secondary-button" onClick={() => setTweaks((c) => ({ ...c, [editAspect]: { ...DEFAULT_TWEAK } }))}>Restablecer</button><button className="primary-button" onClick={() => { setEditAspect(null); setEditBackup(null); setMessage("Retoque aplicado solo a la miniatura seleccionada."); }}>Aplicar retoque</button></div></div></div>}

      {downloadAspect && <div className="modal-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && setDownloadAspect(null)}><div className="modal download-modal" role="dialog" aria-modal="true" aria-labelledby="download-title"><div className="modal-head"><div><small>EXPORTACIÓN 4K</small><h2 id="download-title">Elige los formatos</h2></div><button onClick={() => setDownloadAspect(null)} aria-label="Volver a los resultados">×</button></div><p>Puedes seleccionar uno o varios. Se descargará únicamente la versión {downloadAspect === "horizontal" ? "horizontal" : "vertical"}.</p><div className="format-options">{(["png", "jpeg", "webp"] as Format[]).map((item) => <label key={item} className={formats.includes(item) ? "active" : ""}><input type="checkbox" checked={formats.includes(item)} onChange={() => setFormats((current) => current.includes(item) ? current.filter((f) => f !== item) : [...current, item])} /><strong>{item === "jpeg" ? "JPG" : item.toUpperCase()}</strong><small>{item === "png" ? "Máxima fidelidad" : item === "jpeg" ? "Menor tamaño" : "Web optimizada"}</small></label>)}</div><div className="file-name">Miniatura - {cleanName(title)} - {downloadAspect === "horizontal" ? "Horizontal" : "Vertical"}.[formato]</div><div className="modal-actions download-actions"><button className="secondary-button" onClick={() => setDownloadAspect(null)}>← Volver</button><button className="generate-button" disabled={!formats.length} onClick={downloadSelected}><span>Descargar {formats.length || ""} {formats.length === 1 ? "archivo" : "archivos"}</span><b>↓</b></button></div></div></div>}
    </main>
  );
}

function ColorPalette({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  const close = (target: HTMLElement) => target.closest("details")?.removeAttribute("open");
  return <div className="compact-field"><span>{label}</span><details className="color-dropdown"><summary><i className={value === "auto" ? "selected-color auto" : "selected-color"} style={value === "auto" ? undefined : { background: value }}>{value === "auto" ? "A" : ""}</i><strong>{value === "auto" ? "Automático" : "Color seleccionado"}</strong><b>⌄</b></summary><div className="color-dropdown-menu"><div className="color-palette"><button type="button" className={value === "auto" ? "color-swatch auto active" : "color-swatch auto"} onClick={(e) => { onChange("auto"); close(e.currentTarget); }} aria-label="Color automático" title="Color automático">A</button>{TEXT_COLORS.map((item) => <button key={item} type="button" className={value === item ? "color-swatch active" : "color-swatch"} style={{ background: item }} onClick={(e) => { onChange(item); close(e.currentTarget); }} aria-label={`Seleccionar color ${item}`} title={item} />)}<label className="color-swatch custom" title="Elegir otro color"><input type="color" value={value === "auto" ? "#ffffff" : value} onChange={(e) => onChange(e.target.value)} aria-label="Elegir un color personalizado" /><span>+</span></label></div></div></details></div>;
}

function StyleDropdown({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const active = STYLES.find((item) => item.id === value) || STYLES[0];
  return <div className="compact-field"><span>Estilo seleccionado</span><details className="style-dropdown"><summary><i className={`style-preview ${active.id}`} style={{ background: `linear-gradient(135deg,${active.colors[0]},${active.colors[1]})` }} /><div><strong>{active.name}</strong><small>{active.desc}</small></div><b>⌄</b></summary><div className="style-dropdown-menu">{STYLES.map((item) => <button key={item.id} type="button" className={value === item.id ? "style-option active" : "style-option"} onClick={(e) => { onChange(item.id); e.currentTarget.closest("details")?.removeAttribute("open"); }} aria-pressed={value === item.id}><i className={`style-preview ${item.id}`} style={{ background: `linear-gradient(135deg,${item.colors[0]},${item.colors[1]})` }} /><span><strong>{item.name}</strong><small>{item.desc}</small></span>{value === item.id && <b>✓</b>}</button>)}</div></details></div>;
}

function PercentInput({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (value: number) => void }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const commit = () => { const parsed = Number(draft.replace(",", ".")); const next = Number.isFinite(parsed) && draft.trim() ? clamp(parsed, min, max) : value; setDraft(String(next)); onChange(next); };
  return <label className="number-field"><span>{label}</span><div><input type="number" min={min} max={max} value={draft} onChange={(e) => { const next = e.target.value; setDraft(next); const parsed = Number(next); if (next !== "" && Number.isFinite(parsed) && parsed >= min && parsed <= max) onChange(parsed); }} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} /><b>%</b></div></label>;
}

function Range({ label, value, min, max, step = 1, suffix = "%", onChange }: { label: string; value: number; min: number; max: number; step?: number; suffix?: string; onChange: (value: number) => void }) {
  return <label className="range"><span>{label}<b>{value}{suffix}</b></span><input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} /></label>;
}

function ResultCard({ aspect, canvasRef, safeZones, onDownload, onRemake, onEdit }: { aspect: Aspect; canvasRef: React.RefObject<HTMLCanvasElement | null>; safeZones: boolean; onDownload: (a: Aspect) => void; onRemake: (a: Aspect) => void; onEdit: (a: Aspect) => void }) {
  const horizontal = aspect === "horizontal";
  return <article className={`result-card ${aspect}`}><div className="result-label"><div><span>{horizontal ? "16:9" : "9:16"}</span><strong>{horizontal ? "Horizontal" : "Vertical"}</strong></div><small>{horizontal ? "3840 × 2160" : "2160 × 3840"} px</small></div><div className={`canvas-wrap ${aspect}`}><canvas ref={canvasRef} aria-label={`Miniatura ${aspect}`} />{safeZones && <div className="safe-zone"><span>ZONA SEGURA</span></div>}</div><div className="result-actions"><button className="download-button" onClick={() => onDownload(aspect)}>↓ Descargar</button><button onClick={() => onRemake(aspect)}>↻ Rehacer</button><button onClick={() => onEdit(aspect)}>✎ Retocar</button></div></article>;
}
