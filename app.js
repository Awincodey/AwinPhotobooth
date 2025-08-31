/* ============ Step manager ============ */
const SCR_START   = document.getElementById('screenStart');
const SCR_LAYOUTS = document.getElementById('screenLayouts');
const SCR_CAPTURE = document.getElementById('screenCapture');
const SCR_PREVIEW = document.getElementById('screenPreview');
const SCR_FINISH  = document.getElementById('screenFinish');

function showScreen(el){
  [SCR_START, SCR_LAYOUTS, SCR_CAPTURE, SCR_PREVIEW, SCR_FINISH]
    .forEach(s=>s.classList.remove('active'));
  el.classList.add('active');
}

/* Step 0: Start */
document.getElementById('btnStart')
  .addEventListener('click', ()=> showScreen(SCR_LAYOUTS));

/* Step 1: pick layout */
let layoutId = null;
let targetCount = 0;
let shots = [];

const layoutCards = [...document.querySelectorAll('.layout-card')];
const btnContinueToCamera = document.getElementById('btnContinueToCamera');

layoutCards.forEach(card=>{
  card.addEventListener('click', ()=>{
    layoutCards.forEach(c=>c.classList.remove('active'));
    card.classList.add('active');
    layoutId = card.dataset.id;
    targetCount = Number(card.dataset.photos);
    btnContinueToCamera.disabled = false;
  });
});

btnContinueToCamera.addEventListener('click', ()=>{
  document.getElementById('selBadge').textContent =
    `Selected layout: Layout ${layoutId} (${targetCount} photos)`;
  showScreen(SCR_CAPTURE);
  buildPlaceholders();
  ensureCamera();
});

/* Step 2: camera & capture */
const video        = document.getElementById('video');
const liveCanvas   = document.getElementById('liveCanvas');
const stage        = document.getElementById('stage');
const countdownEl  = document.getElementById('countdown');
const selCountdown = document.getElementById('selCountdown');
const safeFrame    = document.getElementById('safeFrame');

const btnStartCapture = document.getElementById('btnStartCapture');
const btnBackLayouts  = document.getElementById('btnBackLayouts');

const shotGrid      = document.getElementById('shotPlaceholders');
const shotCounterEl = document.getElementById('shotCounter');

let stream = null;
let busy = false;

async function ensureCamera(){
  if (stream) return;
  try{
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: {ideal: 1280}, height: {ideal: 960}, facingMode: "user" },
      audio: false
    });
    video.srcObject = stream;
    await video.play();

    // force no-mirror, just in case any default CSS flips it
    video.style.transform = 'scaleX(1)';
    video.style.webkitTransform = 'scaleX(1)';

    syncCanvas();
    window.addEventListener('resize', syncCanvas);
  }catch(e){
    alert('Camera access failed: ' + e.message);
  }
}

function syncCanvas(){
  const r = stage.getBoundingClientRect();
  liveCanvas.width  = r.width  * devicePixelRatio;
  liveCanvas.height = r.height * devicePixelRatio;
}

function sleep(ms){ return new Promise(r=>setTimeout(r, ms)); }
async function doCountdown(n){
  countdownEl.classList.add('show');
  for (let i=n;i>=1;i--){
    countdownEl.textContent = i;
    await sleep(850);
  }
  countdownEl.classList.remove('show');
  await sleep(100);
}

function getSafeRectPx(){
  const st = stage.getBoundingClientRect();
  const sf = safeFrame.getBoundingClientRect();
  const scaleX = liveCanvas.width / st.width;
  const scaleY = liveCanvas.height / st.height;
  return {
    x: Math.round((sf.left - st.left) * scaleX),
    y: Math.round((sf.top  - st.top ) * scaleY),
    w: Math.round(sf.width  * scaleX),
    h: Math.round(sf.height * scaleY),
  };
}

async function captureOne(){
  const ctx = liveCanvas.getContext('2d');
  const w = liveCanvas.width, h = liveCanvas.height;
  const vw = video.videoWidth, vh = video.videoHeight;

  // draw the video to cover the canvas (no mirror)
  const scale = Math.max(w/vw, h/vh);
  const dW = vw*scale, dH = vh*scale;
  const dx = (w - dW)/2, dy = (h - dH)/2;

  ctx.clearRect(0,0,w,h);
  ctx.save();
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(video, dx, dy, dW, dH);
  ctx.restore();

  // crop to safe square
  const r = getSafeRectPx();  
  const tmp = document.createElement('canvas');
  tmp.width = r.w;
  tmp.height = r.h;
  const tctx = tmp.getContext('2d');
  tctx.drawImage(liveCanvas, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);

  return tmp.toDataURL('image/jpeg', 0.92);
}

/* right-side helpers */
function buildPlaceholders(){
  shots = [];
  shotGrid.innerHTML = '';
  for (let i=0;i<targetCount;i++){
    const cell = document.createElement('div');
    cell.className = 'shot';
    cell.dataset.index = i;
    const label = document.createElement('div');
    label.className = 'slot-num';
    label.textContent = String(i+1);
    cell.appendChild(label);
    shotGrid.appendChild(cell);
  }
  updateShotCounter();
}
// replace your current fillPlaceholder() with this
function fillPlaceholder(idx, src){
  const cell = shotGrid.querySelector(`.shot[data-index="${idx}"]`);
  if (!cell) return;
  cell.innerHTML = '';

  const img = new Image();
  img.src = src;

  // ✨ keep the entire square (no crop)
  img.style.width = "100%";
  img.style.height = "100%";
  img.style.objectFit = "contain";   // <-- was 'cover'
  img.style.display = "block";
  img.style.background = "#000";
  img.style.borderRadius = "12px";

  cell.appendChild(img);
  updateShotCounter();
}



function updateShotCounter(){
  shotCounterEl.textContent = `${shots.length}/${targetCount}`;
}

/* Footer (fixed) */
const FOOTER_TITLE = "Awin's Photo Booth";
let lastCaptureAt = null;

/* Step 2 → Step 3 */
btnStartCapture.addEventListener('click', async ()=>{
  if (busy) return;
  if (!stream) { alert('No camera'); return; }
  busy = true;
  shots = [];
  buildPlaceholders();

  btnStartCapture.disabled = true;
  btnBackLayouts.disabled  = true;

  const countSecs = Number(selCountdown.value);
  for (let i=0;i<targetCount;i++){
    await doCountdown(countSecs);
    const snap = await captureOne();
    shots.push(snap);
    fillPlaceholder(i, snap);
    await sleep(250);
  }

  lastCaptureAt = new Date();
  frameColor = '#ffffff';
  const dataUrl = await composeStrip(shots, frameColor, frameBg, FOOTER_TITLE, lastCaptureAt);
  document.getElementById('finalImg').src = dataUrl;
  document.getElementById('previewMeta').textContent =
    `Layout: Layout ${layoutId} (${shots.length} photos)`;
  showScreen(SCR_PREVIEW);

  btnStartCapture.disabled = false;
  btnBackLayouts.disabled  = false;
  busy = false;
});

btnBackLayouts.addEventListener('click', ()=> showScreen(SCR_LAYOUTS));

/* Step 3: preview/customize */
const finalImg    = document.getElementById('finalImg');
const paletteBox  = document.getElementById('palette');
const customColor = document.getElementById('customColor');
const bgChooser   = document.getElementById('bgChooser');
const btnGoFinish = document.getElementById('btnGoFinish');
const btnRetake   = document.getElementById('btnRetake');

let frameColor = '#ffffff';
let frameBg    = 'none';

const PALETTE = [
  ['White', '#ffffff'], ['Black', '#111827'], ['Silver', '#e5e7eb'],
  ['Green', '#33cc66'], ['Blue', '#3b82f6'], ['Yellow','#facc15'],
  ['Purple','#8b5cf6'], ['Maroon','#7B1E3B'], ['Burgundy','#800020']
];
const BG_OPTIONS = [
  { key:'none',   label:'None' },
  { key:'sky',    label:'Sky',    src:'assets/sky.jpg' },
  { key:'sakura', label:'Sakura', src:'assets/sakura.jpg' },
];

/* palette */
PALETTE.forEach(([label, color])=>{
  const b = document.createElement('button');
  b.className = 'swatch';
  b.textContent = label;
  b.addEventListener('click', async ()=>{
    frameColor = color;
    [...paletteBox.children].forEach(x=>x.classList.remove('active'));
    b.classList.add('active');
    finalImg.src = await composeStrip(shots, frameColor, frameBg, FOOTER_TITLE, lastCaptureAt || new Date());
  });
  if (color === '#ffffff') b.classList.add('active');
  paletteBox.appendChild(b);
});
customColor.addEventListener('input', async e=>{
  frameColor = e.target.value;
  [...paletteBox.children].forEach(x=>x.classList.remove('active'));
  finalImg.src = await composeStrip(shots, frameColor, frameBg, FOOTER_TITLE, lastCaptureAt || new Date());
});

/* backgrounds */
if (bgChooser){
  BG_OPTIONS.forEach(opt=>{
    const btn = document.createElement('button');
    btn.className = 'bgbtn' + (opt.key==='none' ? ' none' : '');
    btn.dataset.key = opt.key;
    btn.setAttribute('data-label', opt.label);
    if (opt.src) btn.style.backgroundImage = `url(${opt.src})`;
    btn.textContent = opt.key==='none' ? 'None' : '';
    btn.addEventListener('click', async ()=>{
      frameBg = opt.key;
      [...bgChooser.children].forEach(x=>x.classList.remove('active'));
      btn.classList.add('active');
      finalImg.src = await composeStrip(shots, frameColor, frameBg, FOOTER_TITLE, lastCaptureAt || new Date());
    });
    if (opt.key==='none') btn.classList.add('active');
    bgChooser.appendChild(btn);
  });
}

/* go to finish screen */
btnGoFinish.addEventListener('click', ()=>{
  document.getElementById('finalImg2').src = finalImg.src;
  showScreen(SCR_FINISH);
});
btnRetake.addEventListener('click', ()=> showScreen(SCR_CAPTURE));

/* Step 4: Finish — Print / QR */
const btnPrint        = document.getElementById('btnPrint');
const btnQR           = document.getElementById('btnQR');
const btnBackToPreview= document.getElementById('btnBackToPreview');
const qrBox           = document.getElementById('qrBox');
const qrImg           = document.getElementById('qrImg');
//const shareLinkEl     = document.getElementById('shareLinkEl');
const btnDone         = document.getElementById('btnDone');


btnBackToPreview.addEventListener('click', ()=> showScreen(SCR_PREVIEW));
btnDone.addEventListener('click', goHome);


btnPrint.addEventListener('click', ()=>{
  const src = document.getElementById('finalImg2').src;
  const w = window.open('', '_blank');
  w.document.write(`<html><head><title>Print</title>
    <style>html,body{margin:0;height:100%}img{max-width:100%;height:auto;display:block;margin:0 auto;padding:20px}</style>
  </head><body><img src="${src}" onload="window.print();window.onfocus=function(){window.close();}"></body></html>`);
  w.document.close();
});

/* ====== GoFile upload (with server fallback) ====== */
async function safeJson(resp){
  const text = await resp.text();
  try { return JSON.parse(text); } catch { return { _raw: text }; }
}
async function getGofileServer(){
  try{
    let r = await fetch('https://api.gofile.io/servers');
    let j = await safeJson(r);
    if (j?.status === 'ok' && Array.isArray(j.data?.servers)) {
      const srv = j.data.servers.find(s => s.isOnline) || j.data.servers[0];
      if (srv?.name) return srv.name;
    }
    r = await fetch('https://api.gofile.io/getServer');
    j = await safeJson(r);
    if (j?.status === 'ok' && j.data?.server) return j.data.server;
  }catch{}
  return 'store1';
}
async function tryUploadTo(server, fd){
  const urls = [
    `https://${server}.gofile.io/uploadFile`,
    `https://${server}.gofile.io/upload/file`
  ];
  let lastErr = null;
  for (const url of urls){
    try{
      const r = await fetch(url, { method: 'POST', body: fd });
      const j = await safeJson(r);
      if (j?.status === 'ok' && j.data){
        if (j.data.downloadPage) return j.data.downloadPage;
        if (j.data.code) return `https://gofile.io/d/${j.data.code}`;
      }
      lastErr = j && (j._raw || j.status || 'upload failed');
    }catch(e){ lastErr = e.message; }
  }
  throw new Error(lastErr || 'upload failed');
}
async function uploadToGofile(pngBlob){
  const server = await getGofileServer();
  const fd = new FormData();
  fd.append('file', pngBlob, 'photobooth.png');
  return await tryUploadTo(server, fd);
}

btnQR.addEventListener('click', async ()=>{
  try{
    btnQR.disabled = true; btnQR.textContent = "⏳ Uploading…";

    // 1) PNG from preview
    const pngDataUrl = document.getElementById('finalImg2').src;
    const pngBlob    = dataUrlToBlob(pngDataUrl);

    // 2) Upload to GoFile -> share URL
    const share_url = await uploadToGofile(pngBlob);

    // 3) Generate QR as image (api.qrserver.com)
    const qrUrl = 'https://api.qrserver.com/v1/create-qr-code/?size=240x240&data='
                  + encodeURIComponent(share_url);
    qrImg.src = qrUrl;

    // 4) Show link + QR
    //shareLinkEl.href = share_url;
    //shareLinkEl.textContent = "Open share page";
    qrBox.classList.remove('hidden');

  }catch(e){
    alert("UPLOAD ERROR:\n" + e.message);
  }finally{
    btnQR.disabled = false; btnQR.textContent = "📱 Scan QR to download";
  }
});

/* ===== Composer (photostrip rendering) ===== */
async function composeStrip(images, color='#ffffff', bgKey='none', title="Awin's Photo Booth", capturedAt=new Date()) {
  const STRIP_W  = 700;
  const PADDING  = 60;
  const GAP      = 18;
  const CORNER   = 26;
  const FOOTER_H = 160;

  const count = images.length;
  const cols  = (count === 6 || count === 4) ? 2 : 1;
  const rows  = Math.ceil(count / cols);

  const innerW = STRIP_W - PADDING * 2;
  const tileW  = cols === 2 ? Math.floor((innerW - (cols - 1) * GAP) / cols) : innerW;
  const tileH  = tileW;

  const totalH = PADDING + rows * tileH + (rows - 1) * GAP + FOOTER_H + PADDING;

  const c = document.createElement('canvas');
  c.width = STRIP_W;
  c.height = totalH;
  const ctx = c.getContext('2d');

  // frame + optional bg
  roundRect(ctx, 0, 0, STRIP_W, totalH, CORNER);
  ctx.fillStyle = color;
  ctx.fill();

  if (bgKey !== 'none') {
    const src = BG_OPTIONS.find(o=>o.key===bgKey)?.src;
    if (src) {
      const bg = await loadImage(src);
      ctx.save();
      roundRect(ctx, 0, 0, STRIP_W, totalH, CORNER);
      ctx.clip();
      drawCover(ctx, bg, 0, 0, STRIP_W, totalH);
      ctx.restore();
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(0,0,STRIP_W,totalH);
    }
  }

  // photos
  for (let i = 0; i < count; i++) {
    const img = await loadImage(images[i]);
    const r   = Math.floor(i / cols);
    const col = i % cols;
    const x   = PADDING + col * (tileW + GAP);
    const y   = PADDING + r * (tileH + GAP);

    const sW = img.width, sH = img.height;
    const scale = Math.max(tileW / sW, tileH / sH);
    const dW = sW * scale, dH = sH * scale;
    const dx = x + (tileW - dW) / 2;
    const dy = y + (tileH - dH) / 2;

    ctx.save();
    roundRect(ctx, x, y, tileW, tileH, 16);
    ctx.clip();
    ctx.drawImage(img, dx, dy, dW, dH);
    ctx.restore();

    ctx.fillStyle = "rgba(0,0,0,.12)";
    ctx.font = '800 18px system-ui, -apple-system, Segoe UI, Roboto, Arial';
    ctx.fillText(String(i + 1), x + tileW - 18, y + 24);
  }

  // footer
  const footerTopY = totalH - PADDING - FOOTER_H;
  const centerX    = STRIP_W / 2;

  ctx.strokeStyle = 'rgba(0,0,0,.10)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(PADDING, footerTopY + 12);
  ctx.lineTo(STRIP_W - PADDING, footerTopY + 12);
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'center';
  ctx.font = '700 44px "Brush Script MT","Segoe Script","Pacifico","Great Vibes",cursive';
  ctx.fillText(title, centerX, footerTopY + 64);

  const dateText = formatDate(capturedAt);
  drawTracking(ctx, dateText, centerX, footerTopY + 100,
               '700 14px system-ui, -apple-system, Segoe UI, Roboto, Arial',
               '#334155', 1.8);

  ctx.globalAlpha = .55;
  ctx.font = '700 12px system-ui, -apple-system, Segoe UI, Roboto, Arial';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#111827';
  ctx.fillText("© 2025 JW", STRIP_W - PADDING, totalH - PADDING - 6);
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';

  return c.toDataURL('image/png');
}

/* helpers */
function roundRect(ctx, x,y,w,h,r){
  const rr = Math.min(r, w/2, h/2);
  ctx.beginPath();
  ctx.moveTo(x+rr, y);
  ctx.lineTo(x+w-rr, y);
  ctx.quadraticCurveTo(x+w, y, x+w, y+rr);
  ctx.lineTo(x+w, y+h-rr);
  ctx.quadraticCurveTo(x+w, y+h, x+w-rr, y+h);
  ctx.lineTo(x+rr, y+h);
  ctx.quadraticCurveTo(x, y+h, x, y+h-rr);
  ctx.lineTo(x, y+rr);
  ctx.quadraticCurveTo(x, y, x+rr, y);
  ctx.closePath();
}
function loadImage(src){ return new Promise((resolve)=>{ const img=new Image(); img.onload=()=>resolve(img); img.src=src; }); }
function drawCover(ctx, img, x, y, w, h){
  const sW = img.width, sH = img.height;
  const sc = Math.max(w/sW, h/sH);
  const dW = sW*sc, dH = sH*sc;
  const dx = x + (w - dW)/2;
  const dy = y + (h - dH)/2;
  ctx.drawImage(img, dx, dy, dW, dH);
}
function drawTracking(ctx, text, cx, y, font, color, tracking=2){
  ctx.save(); ctx.font = font; ctx.fillStyle = color;
  let total = 0;
  for (let i=0;i<text.length;i++){
    total += ctx.measureText(text[i]).width;
    if (i < text.length-1) total += tracking;
  }
  let x = cx - total/2;
  for (let i=0;i<text.length;i++){
    ctx.fillText(text[i], x, y);
    x += ctx.measureText(text[i]).width + (i < text.length-1 ? tracking : 0);
  }
  ctx.restore();
}
function formatDate(d){
  const mm = String(d.getMonth()+1).padStart(2,'0');
  const dd = String(d.getDate()).padStart(2,'0');
  const yyyy = d.getFullYear();
  return `${mm}-${dd}-${yyyy}`;
}
function dataUrlToBlob(dataUrl){
  const [hdr, b64] = dataUrl.split(',');
  const mime = (hdr.match(/:(.*?);/) || [])[1] || 'image/png';
  const bin = atob(b64);
  const u8 = new Uint8Array(bin.length);
  for (let i=0;i<bin.length;i++) u8[i] = bin.charCodeAt(i);
  return new Blob([u8], { type: mime });
}


function stopCamera(){
  if (stream){
    stream.getTracks().forEach(t => t.stop());
    stream = null;
  }
  // important: remove the resize listener we added when opening the camera
  window.removeEventListener('resize', syncCanvas);
}

function resetSessionUI(){
  // clear layout selection
  layoutCards.forEach(c => c.classList.remove('active'));
  btnContinueToCamera.disabled = true;
  document.getElementById('selBadge').textContent = 'Selected layout: —';

  // clear counters/grid
  shots = [];
  targetCount = 0;
  shotGrid.innerHTML = '';
  shotCounterEl.textContent = '0/0';

  // clear previews/finals
  frameColor = '#ffffff';
  frameBg = 'none';
  lastCaptureAt = null;
  document.getElementById('finalImg').src  = '';
  document.getElementById('finalImg2').src = '';

  // hide QR area + clear link/img
  qrBox.classList.add('hidden');
  qrImg.removeAttribute('src');
  //shareLinkEl.removeAttribute('href');
  //shareLinkEl.textContent = 'Open share page';
}

function goHome(){
  stopCamera();
  resetSessionUI();
  showScreen(SCR_START); // Step 0
}

function getSafeRectPx(){
  const st = stage.getBoundingClientRect();
  const sf = safeFrame.getBoundingClientRect();
  // liveCanvas width is already DPR-scaled; scale factor = canvasPx / cssPx
  const scaleX = liveCanvas.width / st.width;
  const scaleY = liveCanvas.height / st.height;
  return {
    x: Math.round((sf.left - st.left) * scaleX),
    y: Math.round((sf.top  - st.top ) * scaleY),
    w: Math.round(sf.width  * scaleX),
    h: Math.round(sf.height * scaleY),
  };
}


/* ===== Fullscreen slide-out tray logic ===== */
const fsTray = document.getElementById('fsTray');
const fsBtn  = document.getElementById('btnFsToggle');
const rootEl = document.documentElement;      // pwede ring .container kung gusto mo

// Helper: are we in fullscreen?
function isFs(){
  return document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement;
}

// Request fullscreen (cross-browser)
async function enterFs(el){
  try{
    if (el.requestFullscreen) return await el.requestFullscreen();
    if (el.webkitRequestFullscreen) return el.webkitRequestFullscreen(); // Safari
    if (el.msRequestFullscreen) return el.msRequestFullscreen();
  }catch(e){ /* ignore */ }

  // iOS fallback: kung walang Fullscreen API, subukan i-fullscreen ang video
  try{
    if (video && video.webkitEnterFullscreen) video.webkitEnterFullscreen();
  }catch(e){}
}

// Exit fullscreen (cross-browser)
function exitFs(){
  if (document.exitFullscreen) return document.exitFullscreen();
  if (document.webkitExitFullscreen) return document.webkitExitFullscreen();
  if (document.msExitFullscreen) return document.msExitFullscreen();
}

// Toggle and update button label
async function toggleFs(){
  if (isFs()){
    await exitFs();
  }else{
    await enterFs(rootEl);
  }
}
function refreshFsLabel(){
  fsBtn.textContent = isFs() ? "⤡ Exit Fullscreen" : "⤢ Fullscreen";
}
document.addEventListener('fullscreenchange', refreshFsLabel);
document.addEventListener('webkitfullscreenchange', refreshFsLabel);
fsBtn.addEventListener('click', toggleFs);

// ===== Swipe-to-open behavior (top-right edge) =====
let touchStartX = 0, touchStartY = 0, trayOpened = false;

function openTray(){ fsTray.classList.add('open'); trayOpened = true; }
function closeTray(){ fsTray.classList.remove('open'); trayOpened = false; }

// Open on grab drag (touch)
fsTray.addEventListener('touchstart', (e)=>{
  const t = e.changedTouches[0];
  touchStartX = t.clientX;
  touchStartY = t.clientY;
}, {passive:true});

fsTray.addEventListener('touchmove', (e)=>{
  const t = e.changedTouches[0];
  const dx = t.clientX - touchStartX;
  const dy = Math.abs(t.clientY - touchStartY);

  // horizontal swipe to the left with small vertical movement
  if (dx < -18 && dy < 40) openTray();
}, {passive:true});

fsTray.addEventListener('touchend', (e)=>{
  // tap outside after a while closes it
  setTimeout(()=>{ if (!trayOpened) return; closeTray(); }, 4000);
}, {passive:true});

// Also open on quick tap of the grab (desktop/mobile)
fsTray.querySelector('.fs-grab').addEventListener('click', ()=>{
  if (fsTray.classList.contains('open')) closeTray(); else openTray();
});

// Close when user clicks elsewhere
document.addEventListener('click', (e)=>{
  if (!fsTray.contains(e.target)) closeTray();
});

// Initial label
refreshFsLabel();
