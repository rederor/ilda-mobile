let video, cvReady = false, isRecording = false;
let params = { prog: 100, smoothFactor: 2.0, minArea: 200, skip: 1, invert: false, isPaused: false, showPoints: true, showBlanking: true };
let ildaWriter = new IldaWriter();
let currentIldaFrame = [];
let procCanvas = document.createElement('canvas');
let procCtx = procCanvas.getContext('2d', { willReadFrequently: true });
let canvasW, canvasH, previewW, previewH, timelineY, isVertical = false;
let markerStart = 0, markerEnd = 0, dragS = false, dragE = false, dragP = false;

function setup() {
  updateLayout();
  let canvas = createCanvas(canvasW, canvasH);
  canvas.parent('canvas-container');
  canvas.drop(f => { if(f.type==='video') initVideo(f.data); });
  let cvCheck = setInterval(() => {
    if (typeof cv !== 'undefined' && cv.Mat) {
      clearInterval(cvCheck); cvReady = true;
      document.getElementById('status').style.display='none'; document.getElementById('ui').style.display='grid';
      setupUI();
    }
  }, 100);
}

function updateLayout() {
  canvasW = min(windowWidth - 20, 1050);
  isVertical = canvasW < 800;
  previewW = isVertical ? canvasW : (canvasW - 40) / 2;
  previewH = previewW * 0.75;
  timelineY = isVertical ? (previewH * 2) + 35 : previewH + 35;
  canvasH = timelineY + 115;
}

function initVideo(url) {
  if (video) video.remove();
  video = createVideo([url], () => {
    video.elt.loop = false; video.volume(0); video.hide();
    markerStart = 0; markerEnd = video.duration();
    video.elt.onseeked = () => { if(params.isPaused) processFrame(); };
    params.isPaused = false; video.play(); updateUI();
  });
}

function setupUI() {
  document.getElementById('videoUpload').onchange = e => { if(e.target.files[0]) initVideo(URL.createObjectURL(e.target.files[0])); };
  const bnd = (id, p, f=false) => { document.getElementById(id).oninput = e => { params[p] = f ? parseFloat(e.target.value) : parseInt(e.target.value); document.getElementById(id.replace('sl','val')).innerText = params[p]; if(params.isPaused) processFrame(); }; };
  bnd('slProg','prog'); bnd('slSkip','skip'); bnd('slSmooth','smoothFactor',true); bnd('slMinArea','minArea');
  document.getElementById('cbInvert').onchange = e => { params.invert = e.target.checked; if(params.isPaused) processFrame(); };
  document.getElementById('cbPoints').onchange = e => params.showPoints = e.target.checked;
  document.getElementById('cbBlank').onchange = e => params.showBlanking = e.target.checked;
  
  document.getElementById('btnPause').onclick = () => { 
    params.isPaused = !params.isPaused; 
    if(video) params.isPaused ? video.pause() : video.play(); 
    updateUI(); 
  };
  
  document.getElementById('btnPrev').onclick = () => { if(video){ video.pause(); params.isPaused=true; updateUI(); video.time(max(0, video.time()-0.04)); }};
  document.getElementById('btnNext').onclick = () => { if(video){ video.pause(); params.isPaused=true; updateUI(); video.time(min(video.duration(), video.time()+0.04)); }};
  
  document.getElementById('btnRec').onclick = () => { 
    isRecording = !isRecording; 
    document.getElementById('btnRec').innerText = isRecording ? "NAGRYWANIE..." : "NAGRYWAJ";
    document.getElementById('btnRec').classList.toggle('rec-active', isRecording);
  };

  document.getElementById('btnReset').onclick = () => {
    if(confirm("Wyczyścić nagrane klatki?")) { ildaWriter.clear(); updateStats(); }
  };

  document.getElementById('btnSave').onclick = () => { ildaWriter.save(); updateStats(); };
}

function updateUI() { let b = document.getElementById('btnPause'); b.innerText = params.isPaused ? "PLAY" : "PAUZA"; b.classList.toggle('pause-active', params.isPaused); }
function updateStats() { document.getElementById('stats').innerText = "Zapisane klatki: " + ildaWriter.frames.length; }

function draw() {
  background(25); if (!cvReady) return;
  if (video && video.elt.readyState >= 2) {
    if (!dragP && !dragS && !dragE) {
      if (video.time() >= markerEnd) { 
        if(isRecording){ params.isPaused=true; video.pause(); isRecording=false; document.getElementById('btnRec').classList.remove('rec-active'); updateUI(); } 
        else video.time(markerStart); 
      }
      if (video.time() < markerStart - 0.1) video.time(markerStart);
    }
    image(video, 0, 0, previewW, previewH);
    if (!params.isPaused && frameCount % params.skip === 0) processFrame();
  }
  let lx = isVertical ? 0 : previewW + 20, ly = isVertical ? previewH + 10 : 0;
  drawLaserPreview(lx, ly, previewW, previewH);
  rysujTimeline(10, timelineY, canvasW-20, 25);
  updateStats();
}

function processFrame() {
  const AW = 400, AH = 300; 
  procCanvas.width = AW; procCanvas.height = AH; procCtx.drawImage(video.elt, 0, 0, AW, AH);
  let src = cv.matFromImageData(procCtx.getImageData(0,0,AW,AH)), gray = new cv.Mat();
  cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY, 0); cv.blur(gray, gray, new cv.Size(4,4));
  cv.threshold(gray, gray, params.prog, 255, params.invert ? cv.THRESH_BINARY_INV : cv.THRESH_BINARY);
  let cnts = new cv.MatVector(), hi = new cv.Mat();
  cv.findContours(gray, cnts, hi, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
  let raw = [];
  for (let i=0; i<cnts.size(); i++) {
    let c = cnts.get(i);
    if (cv.contourArea(c) > params.minArea) {
      let approx = new cv.Mat(); cv.approxPolyDP(c, approx, params.smoothFactor, true);
      if (approx.rows >= 3) {
        let pts = []; for(let j=0; j<approx.rows; j++) pts.push({x: map(approx.data32S[j*2], 0, AW, -1, 1), y: map(approx.data32S[j*2+1], 0, AH, 1, -1)});
        raw.push(pts);
      }
      approx.delete();
    }
    c.delete();
  }
  // Routing
  let opt = []; if(raw.length > 0) {
    let curr = raw.shift(); opt.push(curr);
    while(raw.length > 0) {
      let lastP = curr[curr.length-1], nIdx = 0, minD = Infinity;
      for(let i=0; i<raw.length; i++) { let d = dist(lastP.x, lastP.y, raw[i][0].x, raw[i][0].y); if(d < minD){ minD = d; nIdx = i; } }
      curr = raw.splice(nIdx, 1)[0]; opt.push(curr);
    }
  }
  currentIldaFrame = [];
  for(let s of opt) {
    currentIldaFrame.push({x:s[0].x, y:s[0].y, blank:true});
    for(let p of s) currentIldaFrame.push({x:p.x, y:p.y, blank:false});
    currentIldaFrame.push({x:s[0].x, y:s[0].y, blank:false});
    currentIldaFrame.push({x:s[0].x, y:s[0].y, blank:true});
  }
  if (isRecording && !params.isPaused && currentIldaFrame.length > 0) ildaWriter.addFrame([...currentIldaFrame]);
  src.delete(); gray.delete(); cnts.delete(); hi.delete();
}

function drawLaserPreview(x, y, w, h) {
  push(); translate(x, y); fill(0); stroke(50); rect(0, 0, w, h);
  if (currentIldaFrame.length > 0) {
    if (params.showBlanking) { stroke(200,0,0,100); drawingContext.setLineDash([4,4]); for(let i=0; i<currentIldaFrame.length-1; i++){ let p1=currentIldaFrame[i], p2=currentIldaFrame[i+1]; if(p1.blank && p2.blank) line(map(p1.x,-1,1,0,w), map(p1.y,1,-1,0,h), map(p2.x,-1,1,0,w), map(p2.y,1,-1,0,h)); } drawingContext.setLineDash([]); }
    stroke(0,255,0); strokeWeight(1.5); noFill();
    for(let i=0; i<currentIldaFrame.length-1; i++){ let p1=currentIldaFrame[i], p2=currentIldaFrame[i+1]; if(!p1.blank && !p2.blank) line(map(p1.x,-1,1,0,w), map(p1.y,1,-1,0,h), map(p2.x,-1,1,0,w), map(p2.y,1,-1,0,h)); }
    if(params.showPoints){ noStroke(); fill(255); for(let p of currentIldaFrame) if(!p.blank) ellipse(map(p.x,-1,1,0,w), map(p.y,1,-1,0,h), 2, 2); }
  }
  pop();
}

function rysujTimeline(x, y, w, h) {
  fill(0); stroke(100); rect(x, y, w, h); if (!video) return;
  let d = video.duration(), c = video.time();
  let sx = x + map(markerStart, 0, d, 0, w), ex = x + map(markerEnd, 0, d, 0, w), px = x + map(c, 0, d, 0, w);
  noStroke(); fill(0, 100, 255, 100); rect(sx, y, ex - sx, h);
  stroke(255, 200, 0); line(sx, y-5, sx, y+h+5); stroke(255, 50, 50); line(ex, y-5, ex, y+h+5); stroke(255); line(px, y-8, px, y+h+8);
  fill(180); noStroke(); textAlign(LEFT, TOP); text(`${c.toFixed(2)}s / ${d.toFixed(2)}s | Pts: ${currentIldaFrame.length}`, x, y + h + 10);
}

function handleM(mx, my) {
  if (!video) return; let d = video.duration();
  let sx = 10 + map(markerStart, 0, d, 0, canvasW-20), ex = 10 + map(markerEnd, 0, d, 0, canvasW-20), px = 10 + map(video.time(), 0, d, 0, canvasW-20);
  if (my > timelineY - 20 && my < timelineY + 50) {
    if (abs(mx - sx) < 25) dragS = true; else if (abs(mx - ex) < 25) dragE = true; else if (abs(mx - px) < 30) { dragP = true; video.pause(); }
    else { video.time(map(constrain(mx, 10, canvasW-10), 10, canvasW-10, 0, d)); }
    return true;
  }
  return false;
}
function mousePressed() { handleM(mouseX, mouseY); }
function mouseDragged() { if(!video) return; let d = video.duration(); let v = map(constrain(mouseX, 10, canvasW-10), 10, canvasW-10, 0, d); if(dragS){ markerStart=v; if(v>markerEnd) markerEnd=v;} else if(dragE){ markerEnd=v; if(v<markerStart) markerStart=v;} else if(dragP) video.time(v); }
function mouseReleased() { dragS = dragE = dragP = false; if(video && !params.isPaused) video.play(); }
function touchStarted() { if (touches.length > 0) return !handleM(touches[0].x, touches[0].y); }
function touchMoved() { if (touches.length > 0 && (dragS || dragE || dragP)) { mouseX = touches[0].x; mouseY = touches[0].y; mouseDragged(); return false; } }
function windowResized() { updateLayout(); resizeCanvas(canvasW, canvasH); }