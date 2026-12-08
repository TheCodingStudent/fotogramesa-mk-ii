// === Constantes de la UI ===
let currentFrame = 0;
const framesPerRev = 60;
const canvas = document.getElementById('flightCanvas');
const ctx = canvas.getContext('2d');

let width = 0;
let height = 0;
const img = document.getElementById('last-photo');
let flightStartTime = 0;

// === Control de la simulación del vuelo ===
let flightController = null;  // AbortController del vuelo en curso
let flightSeq = 0;            // Identificador para descartar vuelos cancelados antes de iniciar
let cameraStream = null;
let cameraVideo = null;
let photoCount = 0;

let droneX = 0;
let droneY = 0;
let targetX = 0;
let targetY = 0;
let currentTime = performance.now();
let elapsedTime = 0;

window.flying = false;
let showPreview = false;
let showFlight = false;

// === Parámetros de la mesa ===
let calculatedPoints = [];
let traveledPoints = [];
let traveledCheckpoints = [];

// === Márgenes internos ===
const paddingX = { left: 30, right: 30 };
const paddingY = { top: 30, bottom: 30 };
let innerWidth = width - (paddingX.left + paddingX.right);
let innerHeight = height - (paddingY.top + paddingY.bottom);
let scaleX = 0;
let scaleY = 0;

// === Parámetros de la cuadrícula ===
const minorInterval = 5;
const majorInterval = 20;
const canvasFont = '"JetBrains Mono", ui-monospace, Consolas, monospace';
const gridTextColor = 'rgba(182, 196, 210, 0.85)';
const majorLines = 'rgba(94, 225, 255, 0.16)';
const minorLines = 'rgba(94, 225, 255, 0.06)';
const tableOutline = 'rgba(94, 225, 255, 0.45)';

// === Colores del vuelo ===
const pathColor = 'rgba(232, 241, 248, 0.75)';
const accentColor = 'rgba(94, 225, 255, 1)';
const flightAreaOutline = 'rgba(94, 225, 255, 0.6)';
const flightAreaFill = 'rgba(94, 225, 255, 0.07)';
const traveledColor = 'rgba(79, 240, 166, 1)';
const photoOutline = 'rgba(79, 240, 166, 0.6)';
const photoFill = 'rgba(79, 240, 166, 0.1)';

// === Sonidos y mensajes de voz ===
const cameraSound = 'static/sounds/camera.mp3';
const messages = {
  "El vuelo ha sido cancelado": [
    "Cancelando operación y regresando al punto de origen.",
    "Vuelo detenido. Iniciando secuencia de retorno a posición inicial.",
    "Cancelación completada. Todos los sistemas vuelven a estado de espera."
  ],

  "Vuelo finalizado con éxito": [
    "Vuelo completado con éxito. Los datos fueron almacenados correctamente.",
    "Operación concluida. Información disponible para su análisis.",
    "Misión finalizada con éxito. Resultados listos para su revisión."
  ],

  "En línea": [
    "Sistemas de vuelo y cámara conectados. Todo listo para iniciar operaciones.",
    "Conexión establecida. Los sistemas responden correctamente.",
    "Protocolos activos y comunicación establecida. Listo para proceder."
  ],

  "Realice la previsualización del vuelo": [
    "No hay un plan de vuelo definido. Se requiere previsualización antes de continuar.",
    "Previsualización pendiente. No se puede iniciar un vuelo sin planificar el recorrido.",
    "Debe generarse una ruta antes de ejecutar el vuelo. Recomiendo previsualizar."
  ],

  "No hay ningún vuelo activo": [
    "No hay ningún vuelo en curso para cancelar.",
    "La cancelación no es posible sin un vuelo activo.",
    "No se puede detener lo que aún no ha comenzado."
  ]
};


// === Funciones auxiliares ===
function cmToPx(x, y){
  let px = x*scaleX + paddingX.left;
  let py = innerHeight - y*scaleY + paddingY.top;
  return [px, py];
}


function parseTime(seconds) {
  seconds = Math.max(seconds, 0);
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(Math.ceil(secs)).padStart(2, '0')}`;
}


function validate(property, min, max, units=''){
  const input = document.getElementById(property);
  let value = parseFloat(input.value);
  if (isNaN(value)) input.value = value = min;
  if (value < min || value > max){
    showAlert(`El valor de ${property} debe estar entre ${min}${units} y ${max}${units}.`);
    value = Math.max(Math.min(value, max), min);
    input.value = value;
  }
  return value;
}


function speak(message) {
  const mensaje = new SpeechSynthesisUtterance(message);
  mensaje.lang = "es-MX";
  mensaje.rate = 1;
  mensaje.pitch = 1;

  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(mensaje);
}


// === Funciones para dibujar ===
function line(x0, y0, x1, y1, color, width=1){
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(...cmToPx(x0, y0));
    ctx.lineTo(...cmToPx(x1, y1));
    ctx.stroke();
}


function path(points, color, width=1){
  if (points.length === 0) return;

  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.moveTo(...cmToPx(...points[0]));

  for (let i = 1; i < points.length; i++) ctx.lineTo(...cmToPx(...points[i]));
  ctx.stroke();
}


function text(x, y, string, color, offsetx=0, offsety=10, size=11, font=canvasFont, style='', width=1){
  ctx.fillStyle = color;
  ctx.font = `${style} ${size}px ${font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';

  ctx.save();
  ctx.translate(...cmToPx(x, y));
  ctx.scale(width, 1);
  ctx.fillText(string, offsetx, offsety);
  ctx.restore();
}


function point(x, y, color, radius=3){
  ctx.beginPath();
  ctx.arc(...cmToPx(x, y), radius, 0, 2*Math.PI);
  ctx.fillStyle = color;
  ctx.fill();
}


function rectangle(x0, y0, x1, y1, stroke, fill=null, width=3){
    let rwidth = Math.abs((x1 - x0) * scaleX);
    let rheight = Math.abs((y1 - y0) * scaleY);
    let [rx, ry] = cmToPx(Math.min(x0, x1), Math.max(y0, y1));

    if (fill){
      ctx.fillStyle = fill;
      ctx.fillRect(rx, ry, rwidth, rheight);
    }

    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.strokeRect(rx, ry, rwidth, rheight);
}


function diamond(cx, cy, width, height, angle = 0) {
    const halfWidth = width / 2;
    const halfHeight = height / 2;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);

    ctx.beginPath();
    ctx.moveTo(0, -halfHeight);
    ctx.lineTo(halfWidth, 0);
    ctx.lineTo(0, halfHeight);
    ctx.lineTo(-halfWidth, 0);
    ctx.closePath();

    ctx.fill();
    ctx.restore();
}


function drawGrid() {
  rectangle(0, 0, window.config.tableWidth, window.config.tableHeight, tableOutline, null, 1);
  text(0, 0, 'cm', gridTextColor, -paddingX.left/2, 20);

  for (let x = minorInterval; x <= window.config.tableWidth; x += minorInterval) line(x, 0, x, window.config.tableHeight, minorLines);
  for (let y = minorInterval; y <= window.config.tableHeight; y += minorInterval) line(0, y, window.config.tableWidth, y, minorLines);

  for (let x = 0; x <= window.config.tableWidth; x += majorInterval) {
    line(x, 0, x, window.config.tableHeight, majorLines);
    if (x !== 0) text(x, 0, `${x}`, gridTextColor, 0, 20);
  }

  for (let y = 0; y <= window.config.tableHeight; y += majorInterval) {
    line(0, y, window.config.tableWidth, y, majorLines);
    if (y !== 0) text(0, y, `${y}`, gridTextColor, -paddingX.left/2);
  }
}


async function drawLineAnimated(x1, y1, x2, y2, duration=1000) {
  return new Promise(resolve => {
    const startTime = performance.now();

    function animate(now) {
      const elapsed = now - startTime;
      const t = Math.min(elapsed / duration, 1);
      const currentX = x1 + (x2 - x1) * t;
      const currentY = y1 + (y2 - y1) * t;
      line(x1, y1, currentX, currentY, pathColor);

      if (t < 1) requestAnimationFrame(animate);
      else resolve();
    }

    requestAnimationFrame(animate);
  });
}


function drawArea() {
  rectangle(
    parseFloat(document.getElementById('x1').value),
    parseFloat(document.getElementById('y1').value),
    parseFloat(document.getElementById('x2').value),
    parseFloat(document.getElementById('y2').value),
    flightAreaOutline,
    flightAreaFill
  );
}


function drawFlight() {
  path(calculatedPoints, pathColor);
  path(traveledPoints, traveledColor, 3);
  for (let p of calculatedPoints) point(p[0], p[1], pathColor);
  for (let p of traveledCheckpoints) point(p[0], p[1], traveledColor);

  drawDrone();

  document.getElementById('distance').textContent = parseTime((performance.now() - flightStartTime) / 1000);
}


function drawDrone() {
  elapsedTime = performance.now() - currentTime;

  const dx = (targetX - droneX) / window.config.x_cm_per_rev;
  const dy = (targetY - droneY) / window.config.y_cm_per_rev;
  let axis = ''
  if (dx !== 0) {
    axis = 'x';
  } else if (dy !== 0) {
    axis = 'y';
  }

  let currentX = 0;
  let currentY = 0;

  if (axis !== '') {
    const expectedTime = Math.abs(window.config.flight_speed * (dx + dy));
    const t = Math.min(elapsedTime / (1000 * expectedTime), 1);
    currentX = droneX + (targetX - droneX) * t;
    currentY = droneY + (targetY - droneY) * t;
  }

  if (traveledCheckpoints.length > 0 && traveledCheckpoints.length < calculatedPoints.length) {
    const lastPoint = traveledCheckpoints[traveledCheckpoints.length-1];
    line(...lastPoint, currentX, currentY, traveledColor, 3);
  }

  let w = parseFloat(document.getElementById('surfX').textContent);
  let h = parseFloat(document.getElementById('surfY').textContent);
  rectangle(
    Math.max(currentX-w/2, 0),
    Math.max(currentY-h/2, 0),
    Math.min(currentX+w/2, window.config.tableWidth),
    Math.min(currentY+h/2, window.config.tableHeight),
    photoOutline, photoFill
  );

  const [tx, ty] = cmToPx(targetX, targetY);
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(tx, ty, 6, 0, 2 * Math.PI);
  ctx.moveTo(tx - 11, ty); ctx.lineTo(tx - 3, ty);
  ctx.moveTo(tx + 3, ty); ctx.lineTo(tx + 11, ty);
  ctx.moveTo(tx, ty - 11); ctx.lineTo(tx, ty - 3);
  ctx.moveTo(tx, ty + 3); ctx.lineTo(tx, ty + 11);
  ctx.stroke();

  const scale = 1.2;

  const curveRadius = 1;
  const offset = 20 * scale;
  const rotorRadius = 8 * scale;
  const length =  0.8 * 4 * rotorRadius

  const rotorSpeed = 2;
  const angle = 2 * Math.PI * rotorSpeed * (currentFrame / framesPerRev);
  const rotors = [
    [-offset, -offset],
    [offset, -offset],
    [-offset, offset],
    [offset, offset]
  ];

  ctx.save();
  ctx.translate(...cmToPx(currentX, currentY));
  ctx.lineWidth = 1;
  ctx.fillStyle = 'rgba(232, 241, 248, 0.35)';
  ctx.strokeStyle = 'rgba(232, 241, 248, 0.35)';
  
  rotors.forEach(([dx, dy], i) => {
    ctx.beginPath();
    ctx.arc(dx, dy, 2*rotorRadius, 0, Math.PI * 2);
    ctx.stroke();
  });

  ctx.fillStyle = accentColor;
  ctx.strokeStyle = accentColor;
  ctx.shadowColor = accentColor;
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.moveTo(rotors[0][0], rotors[0][1]);
  ctx.quadraticCurveTo(0, -curveRadius, rotors[1][0], rotors[1][1]);
  ctx.quadraticCurveTo(curveRadius, 0, rotors[3][0], rotors[3][1]);
  ctx.quadraticCurveTo(0, curveRadius, rotors[2][0], rotors[2][1]);
  ctx.quadraticCurveTo(-curveRadius, 0, rotors[0][0], rotors[0][1]);
  ctx.closePath();
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(238, 245, 251, 0.7)';
  ctx.strokeStyle = 'rgba(238, 245, 251, 0.7)';

  diamond(rotors[0][0], rotors[0][1], length, length/3, angle);
  diamond(rotors[3][0], rotors[3][1], length, length/3, angle);
  diamond(rotors[1][0], rotors[1][1], length, length/3, angle);
  diamond(rotors[2][0], rotors[2][1], length, length/3, angle);

  ctx.fillStyle = 'rgba(232, 241, 248, 0.6)';
  ctx.strokeStyle = 'rgba(232, 241, 248, 0.6)';
  
  rotors.forEach(([dx, dy], i) => {
    ctx.beginPath();
    ctx.arc(dx, dy, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });

  ctx.restore();
  text(currentX, currentY, 'REMY', '#04070c', 0, 4, 7, canvasFont, '600', 0.8);
}


function drawMain() {
  ctx.clearRect(0, 0, width, height);
  drawGrid();

  if (showPreview || window.flying) drawArea();
  if (showPreview && !window.flying) {
    path(calculatedPoints, pathColor);
    for(let p of calculatedPoints) point(...p, pathColor);
  }

  if (window.flying) drawFlight();

  currentFrame = (currentFrame + 1) % framesPerRev;
  requestAnimationFrame(drawMain);
}


// === Funciones para actualizar la interfaz ===
function updateIndicator(state, message){
  const indicador = document.getElementById('statusIndicator');
  const indicadorTexto = document.getElementById('statusText');

  indicador.classList.remove('offline');
  indicador.classList.remove('online');
  indicador.classList.remove('warning');
  indicador.classList.remove('default');
  // AL VOLVER AL ESTADO BASE DURANTE UN VUELO SE INDICA QUE SIGUE EN CURSO
  const inFlight = state === 'default' && message === '' && window.flying;
  indicador.classList.add(inFlight ? 'online' : state);
  indicadorTexto.textContent = inFlight ? 'En vuelo' : message;

  const options = messages[message];
  if (options) {
    const index = Math.floor(Math.random() * options.length);
    const phrase = options[index];
    speak(phrase);
  }

  if (state !== 'default' || message !== ''){
    setTimeout(() => {
      updateIndicator('default', '');
    }, 4000);
  }
  
}


async function preview() {
  const previewBtn = document.getElementById('preview-btn');
  const flightBtn = document.getElementById('flight-btn');
  
  traveledCheckpoints = [];
  traveledPoints = [];
  
  speak('Calculando datos de vuelo.');
  setTimeout(() => {
    previewBtn.disabled = true;
    flightBtn.disabled = true;
  }, 1500);
  
  setTimeout(async () => {
    updateIndicator('default', '');
    showPreview = true;
    await calculate();
    previewBtn.disabled = false;
    flightBtn.disabled = false;
  }, 3000);
  
}


async function calculate() {
  // === Obtener valores del usuario ===
  const h = validate('altura', window.config.minZ, window.config.maxZ, 'cm');
  const x0 = validate('x1', window.config.minX, window.config.maxX, 'cm');
  const y0 = validate('y1', window.config.minY, window.config.maxY, 'cm');
  const x1 = validate('x2', window.config.minX, window.config.maxX, 'cm');
  const y1 = validate('y2', window.config.minY, window.config.maxY, 'cm');
  const trasH = validate('traslapeH', 30, 90, '%') / 100;
  const trasV = validate('traslapeV', 30, 90, '%') / 100;

  // === Calcular parámetros métricos ===
  const scanWidth = Math.abs(x0 - x1);
  const scanHeight = Math.abs(y0 - y1);
  const fovx = 2 * Math.atan(window.config.sensorWidth / (2 * window.config.f));
  const fovy = 2 * Math.atan(window.config.sensorHeight / (2 * window.config.f));
  const surfaceWidth = 2 * h * Math.tan(fovx / 2);
  const surfaceHeight = 2 * h * Math.tan(fovy / 2);
  const d = surfaceHeight * (1 - trasV);
  const a = surfaceWidth * (1 - trasH);
  
  // === Calcular valores ideales del vuelo ===
  let lines = Math.ceil(scanHeight / d) + 1;
  let photosPerLine = Math.ceil(scanWidth / a) + 4;
  let flightWidth = a * photosPerLine;
  let flightHeight = d * lines;
  let dx = (scanWidth - flightWidth) / 2;
  let dy = (scanHeight - flightHeight) / 2;
  let sx = Math.min(x0, x1) + dx;
  let sy = Math.min(y0, y1) + dy;
  let ex = sx + flightWidth;
  let ey = sy + flightHeight;

  while (sx < a/2) { sx += a; photosPerLine--; }
  while (ex > window.config.tableWidth - 5) { ex -= a; photosPerLine--; }
  while (sy < a/2) { sy += d; lines--; }
  while (ey > window.config.tableHeight - 5) { ey -= d; lines--; }
  photosPerLine += 1;
  lines += 1;
  
  // === Reajustar valores del vuelo para que no exceda los límites ===
  flightWidth = a * (photosPerLine - 1);
  flightHeight = d * (lines - 1);
  dx = (scanWidth - flightWidth) / 2;
  dy = (scanHeight - flightHeight) / 2;
  sx = Math.min(x0, x1) + dx;
  sy = Math.min(y0, y1) + dy;
  ex = sx + flightWidth;
  ey = sy + flightHeight;
  
  // === Calcular parámetros secundarios ===
  const displacementX = a * (photosPerLine - 1) * lines + 2*sx;
  const displacementY = d * (lines - 1) + 2*sy;
  const distance = displacementX + displacementY;
  const totalPhotos = lines * photosPerLine;
  const gsdX = surfaceWidth / window.config.imageWidth;
  const gsdY = surfaceHeight / window.config.imageHeight;

  // const stimatedTime = 7 * distance / 10;
  const timeX = displacementX / window.config.x_cm_per_rev;
  const timeY = displacementY / window.config.y_cm_per_rev;
  const timePhoto = 2 * totalPhotos * (window.config.photo_delay + 1);
  const stimatedTime = (timeX + timeY) * window.config.flight_speed + timePhoto;
  let x = Math.min(Math.max(sx, 0), window.config.tableWidth-flightWidth);
  let y = Math.min(Math.max(sy, 0), window.config.tableHeight-flightHeight);

  // === Actualizar los valores en la interfaz ===
  document.getElementById('surfX').textContent = surfaceWidth.toFixed(2) + " cm";
  document.getElementById('surfY').textContent = surfaceHeight.toFixed(2) + " cm";
  document.getElementById('gsdX').textContent = (10*gsdX).toFixed(2) + " mm/px";
  document.getElementById('gsdY').textContent = (10*gsdY).toFixed(2) + " mm/px";

  document.getElementById('photos').textContent = photosPerLine;
  document.getElementById('lines').textContent = lines;
  document.getElementById('totalPhotos').textContent = totalPhotos;
  document.getElementById('time').textContent = parseTime(stimatedTime);
  document.getElementById('scale').textContent = `1:${(10 * h / window.config.f).toFixed(2)}`;
  
  // document.getElementById('distance').textContent = (distance / 100).toFixed(2) + " m";
  document.getElementById('distance').textContent = parseTime(0);
  document.getElementById('coverH').textContent = a.toFixed(2) + " cm";
  document.getElementById('coverV').textContent = d.toFixed(2) + " cm";

  speak(`Tiempo estimado de vuelo: ${Math.ceil(stimatedTime / 60)} minutos y un total de ${totalPhotos} fotos.`);
  
  // === Calcular puntos en patrón de zig zag ===
  const lineDuration = 2000 / totalPhotos;
  calculatedPoints = [];
  async function animatePoints() {
    for (let j = 0; j < lines; j++){
      for (let i = 0; i < photosPerLine; i++){
        
        if (calculatedPoints.length > 0) {
          await drawLineAnimated(...calculatedPoints[calculatedPoints.length-1], x, y, lineDuration);
        }
        
        calculatedPoints.push([x, y]);
        await new Promise(res => setTimeout(res, lineDuration));
        if (i < photosPerLine - 1) { x += (j % 2 === 0 ? a : -a); }
      }
      if (j < lines - 1) {y += d;}
    }
  }
  
  await animatePoints();
}


// === Simulación del vuelo (antes se ejecutaba en el servidor) ===
function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const id = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => { clearTimeout(id); reject(signal.reason); }, { once: true });
  });
}


async function startCamera(seq) {
  // LA CAMARA DEL NAVEGADOR ES OPCIONAL: SI NO HAY, SE NIEGA EL PERMISO O NO RESPONDE
  // EN 5 SEGUNDOS (P. EJ. PERMISO SIN CONTESTAR) EL VUELO SIGUE CON FOTOS SIMULADAS
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
  const timeout = ms => new Promise((_, reject) => setTimeout(() => reject(new Error('La cámara no respondió')), ms));

  const request = navigator.mediaDevices.getUserMedia({ video: true, audio: false });
  // SI EL STREAM LLEGA TARDE O EL VUELO YA SE CANCELO, SE APAGA PARA NO DEJAR LA CAMARA ENCENDIDA
  request.then(stream => setTimeout(() => {
    if (stream !== cameraStream) stream.getTracks().forEach(track => track.stop());
  }, 0)).catch(() => {});

  try {
    const stream = await Promise.race([request, timeout(5000)]);
    if (seq !== flightSeq) return;
    cameraStream = stream;
    cameraVideo = document.createElement('video');
    cameraVideo.muted = true;
    cameraVideo.playsInline = true;
    cameraVideo.srcObject = stream;
    await Promise.race([cameraVideo.play(), timeout(3000)]);
  } catch (err) {
    console.warn('Cámara no disponible, se usarán fotos simuladas:', err);
    if (seq === flightSeq) stopCamera();
  }
}


function stopCamera() {
  if (cameraStream) cameraStream.getTracks().forEach(track => track.stop());
  cameraStream = null;
  cameraVideo = null;
}


function takePhoto(x, y) {
  photoCount++;
  const photo = document.createElement('canvas');
  const pctx = photo.getContext('2d');

  if (cameraVideo && cameraVideo.videoWidth > 0) {
    photo.width = cameraVideo.videoWidth;
    photo.height = cameraVideo.videoHeight;
    pctx.drawImage(cameraVideo, 0, 0);
  } else {
    // FOTO SIMULADA CON LA MISMA PROPORCION QUE EL SENSOR
    photo.width = 640;
    photo.height = Math.round(640 * window.config.imageHeight / window.config.imageWidth);
    pctx.fillStyle = '#070d16';
    pctx.fillRect(0, 0, photo.width, photo.height);
    pctx.strokeStyle = 'rgba(94, 225, 255, 0.22)';
    for (let gx = 0; gx <= photo.width; gx += 40) { pctx.beginPath(); pctx.moveTo(gx, 0); pctx.lineTo(gx, photo.height); pctx.stroke(); }
    for (let gy = 0; gy <= photo.height; gy += 40) { pctx.beginPath(); pctx.moveTo(0, gy); pctx.lineTo(photo.width, gy); pctx.stroke(); }
    pctx.fillStyle = '#ffffff';
    pctx.textAlign = 'center';
    pctx.font = `600 34px ${canvasFont}`;
    pctx.fillText(`FOTO ${String(photoCount).padStart(4, '0')}`, photo.width / 2, photo.height / 2 - 10);
    pctx.font = `20px ${canvasFont}`;
    pctx.fillText(`X: ${x.toFixed(1)} cm   Y: ${y.toFixed(1)} cm`, photo.width / 2, photo.height / 2 + 30);
  }

  img.src = photo.toDataURL('image/jpeg', 0.85);
}


function onProgress({ x, y, target_x, target_y, photo }) {
  if (!photo) {
    elapsedTime = 0;
    currentTime = performance.now();
    droneX = x;
    droneY = y;
    targetX = target_x;
    targetY = target_y;
    return;
  }

  new Audio(cameraSound).play().catch(() => {});
  traveledPoints.push([x, y]);
  traveledCheckpoints.push([x, y]);
}


async function runFlight(points, z, signal) {
  const cfg = window.config;

  // MUEVE UN SOLO EJE Y ESPERA EL TIEMPO QUE TARDARIA EL MOTOR A PASOS
  async function move(axis, x0, y0, x1, y1, dz = 0) {
    const distance = { x: x1 - x0, y: y1 - y0, z: dz }[axis];
    const revs = distance / cfg[`${axis}_cm_per_rev`];
    if (revs === 0) return;

    onProgress({ x: x0, y: y0, target_x: x1, target_y: y1, photo: false });
    await sleep(1000 * cfg.flight_speed * Math.abs(revs), signal);
  }

  async function photo(x, y) {
    await sleep(1000 * cfg.photo_delay, signal);
    takePhoto(x, y);
    onProgress({ x, y, target_x: x, target_y: y, photo: true });
    await sleep(1000 * cfg.photo_delay, signal);
  }

  // SUBE A LA ALTURA DE VUELO, RECORRE LOS PUNTOS (UN EJE A LA VEZ) Y REGRESA AL ORIGEN
  const dz = z - cfg.z_base;
  let x = 0, y = 0;
  await move('z', 0, 0, 0, 0, dz);

  for (const [x1, y1] of points) {
    await move('x', x, y, x1, y);
    await move('y', x1, y, x1, y1);
    await photo(x1, y1);
    x = x1;
    y = y1;
  }

  await move('x', x, y, 0, y);
  await move('y', 0, y, 0, 0);
  await move('z', 0, 0, 0, 0, -dz);
  onProgress({ x: 0, y: 0, target_x: 0, target_y: 0, photo: false });
}


function flight() {
  const z = validate('altura', window.config.minZ, window.config.maxZ, 'cm');

  if (calculatedPoints.length === 0) return updateIndicator('warning', 'Realice la previsualización del vuelo');
  if (window.flying) return;
  window.flying = true;
  updateIndicator('online', 'En línea');

  traveledPoints = [];
  traveledCheckpoints = [];
  photoCount = 0;
  flightStartTime = performance.now() + 5000;
  const seq = ++flightSeq;
  const cameraReady = startCamera(seq);

  setTimeout(async () => {
    await cameraReady;
    if (seq !== flightSeq) return;  // EL VUELO SE CANCELO ANTES DE DESPEGAR
    flightStartTime = performance.now() + 1000;  // POR SI EL PERMISO DE CAMARA TARDO

    flightController = new AbortController();
    try {
      await runFlight(calculatedPoints, z, flightController.signal);
      window.flying = false;
      updateIndicator('online', 'Vuelo finalizado con éxito');
    } catch (err) {
      if (flightController.signal.aborted) return;  // CANCELADO POR EL USUARIO
      console.error('Error en la simulación del vuelo:', err);
      window.flying = false;
      updateIndicator('warning', 'Error en el vuelo');
    } finally {
      flightController = null;
      if (seq === flightSeq) stopCamera();
    }
  }, 4000);
}


function cancel() {
  if (!window.flying) {
    updateIndicator('offline', 'No hay ningún vuelo activo');
    return
  }

  flightSeq++;
  if (flightController) flightController.abort();
  stopCamera();

  window.flying = false;
  showPreview = false;

  traveledPoints = [];
  traveledCheckpoints = [];

  droneX = 0;
  droneY = 0;
  targetX = 0;
  targetY = 0;

  updateIndicator('offline', 'El vuelo ha sido cancelado');
}


function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  width = rect.width;
  height = rect.height;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  innerWidth = width - (paddingX.left + paddingX.right);
  innerHeight = height - (paddingY.top + paddingY.bottom);
  scaleX = innerWidth / window.config.tableWidth;
  scaleY = innerHeight / window.config.tableHeight;
}


// === Acciones al iniciar la pagina ===
function main() {
  window.config = CONFIG;
  resizeCanvas();
  currentTime = performance.now();

  if (Math.random() > 0.95) {
    document.getElementById("fotogramesa-title").innerHTML = `
      FITOGRAMESA <a href="#" class="mk" onclick="goTo('pages/thanks.html'); return false;">MK II</a>
    `;
  }

  // EL CANVAS SE REDIMENSIONA CON SU CONTENEDOR (VENTANA, CAMBIO DE LAYOUT O CARGA DE FUENTES)
  if ('ResizeObserver' in window) new ResizeObserver(resizeCanvas).observe(canvas);
  else window.addEventListener('resize', resizeCanvas);
  drawMain();
}


main();
