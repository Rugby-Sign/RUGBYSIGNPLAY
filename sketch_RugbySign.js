// PC専用 ラグビー作戦ボード v15 (DEFENSE同期ロジック完全修正版)
// 修正点：DEFENSEの速度計算を「描画時」ではなく「PLAY開始直前」に行うよう変更（完全同期）

// ==========================================
// 1. クラス定義
// ==========================================
class Player {
  constructor(x, y, n) {
    this.x = x; this.y = y; this.number = n;
    this.dragging = false; this.offsetX = 0; this.offsetY = 0;
  }
  display() {
    let s = PLAYER_SIZE_M * PPM;
    push(); translate(this.x, this.y);
    noStroke(); fill(0, 50); ellipse(s*0.05, s*0.05, s*1.1, s*1.1);
    stroke(255); strokeWeight(2); fill(0, 100, 255);
    ellipse(0, 0, s, s);
    fill(255); noStroke(); textStyle(BOLD); textSize(s*0.5); textAlign(CENTER, CENTER);
    text(this.number, 0, 1); pop();
  }
  drag() {
    if (this.dragging) {
      let lx = width * 0.05, rx = width * 0.95;
      this.x = constrain(mouseX + this.offsetX, lx, rx);
      this.y = (mouseY - scrollY) + this.offsetY;
    }
  }
  dragLockedX(fx) {
    if (this.dragging) {
      this.x = fx; this.y = (mouseY - scrollY) + this.offsetY;
    }
  }
  clicked() {
    let s = PLAYER_SIZE_M * PPM;
    let d = dist(mouseX, mouseY - scrollY, this.x, this.y);
    if (d < s / 2 + 10) {
      this.offsetX = this.x - mouseX;
      this.offsetY = this.y - (mouseY - scrollY);
      return true;
    }
    return false;
  }
  getPos() { return createVector(this.x, this.y); }
}

class ScrumPlayer extends Player {
  display() {
    let s = PLAYER_SIZE_M * PPM;
    push(); translate(this.x, this.y);
    noStroke(); fill(0, 50); ellipse(s*0.05, s*0.05, s*1.1, s*1.1);
    stroke(255); strokeWeight(2); fill(30);
    ellipse(0, 0, s, s);
    fill(255); noStroke(); textStyle(BOLD); textSize(s*0.5); textAlign(CENTER, CENTER);
    text(this.number, 0, 1); pop();
  }
}

class DefPlayer extends Player {
  display() {
    let s = PLAYER_SIZE_M * PPM;
    push(); translate(this.x, this.y);
    noStroke(); fill(0, 50); ellipse(s*0.05, s*0.05, s*1.1, s*1.1);
    stroke(255); strokeWeight(2); fill(255, 50, 50); 
    ellipse(0, 0, s, s);
    fill(255); noStroke(); textStyle(BOLD); textSize(s*0.5); textAlign(CENTER, CENTER);
    text(this.number, 0, 1); pop();
  }
}

class DefScrumPlayer extends Player {
  display() {
    let s = PLAYER_SIZE_M * PPM;
    push(); translate(this.x, this.y);
    noStroke(); fill(0, 50); ellipse(s*0.05, s*0.05, s*1.1, s*1.1);
    stroke(255); strokeWeight(2); fill(139, 69, 19); 
    ellipse(0, 0, s, s);
    fill(255); noStroke(); textStyle(BOLD); textSize(s*0.5); textAlign(CENTER, CENTER);
    text(this.number, 0, 1); pop();
  }
}

class PassAction {
  constructor(f, t, ti, ci, tp, cp, g) {
    this.from = f; this.to = t;
    this.throwPathIndex = ti; this.catchPathIndex = ci;
    this.throwPos = tp; this.catchPos = cp;
    this.isGhost = g; this.flightTime = 0;
  }
}

class RunAction {
  constructor(p) {
    this.p = p;
    this.path = [createVector(p.x, p.y)];
    this.arrivalTimes = [0]; 
    this.currentTargetIdx = 1;
    this.segmentSpeeds = {};
    // ★追加: スナップしたターゲット情報の保存用
    this.snapTarget = null; // { targetRun: RunAction, targetIdx: int }
  }

  addPoint(x, y) {
    let lx = width * 0.05, rx = width * 0.95;
    let np = createVector(constrain(x, lx, rx), y);
    let lastP = this.path[this.path.length - 1];
    let distM = dist(lastP.x, lastP.y, np.x, np.y) / PPM;
    let time = distM / SPRINT_SPEED_M; 
    let lastTime = this.arrivalTimes[this.arrivalTimes.length - 1];
    
    this.path.push(np);
    this.arrivalTimes.push(lastTime + time);
  }
  
  // ★変更: ここでは速度計算せず、ターゲット情報だけ保存してポイント追加
  addSyncedPoint(pos, targetRun, targetIdx) {
    this.path.push(createVector(pos.x, pos.y));
    this.snapTarget = { targetRun: targetRun, targetIdx: targetIdx };
    // 仮の時間を入れておく（再生時に再計算されるので影響なし）
    this.arrivalTimes.push(this.arrivalTimes[this.arrivalTimes.length-1] + 1.0); 
  }

  setSpeedForRange(s, e, sp) {
    for (let i = s; i < e; i++) this.segmentSpeeds[i] = sp;
  }
  getSpeedAt(i) {
    return this.segmentSpeeds[i] || (SPRINT_SPEED_M * PPM);
  }
  getDistanceBetween(s, e) {
    let d = 0, as = max(0, s), ae = min(this.path.length - 1, e);
    if (as >= ae) return 0;
    for (let i = as; i < ae; i++) d += dist(this.path[i].x, this.path[i].y, this.path[i+1].x, this.path[i+1].y);
    return d;
  }
}

class NodeHit {
  constructor(r, i, p) {
    this.run = r; this.index = i; this.pos = p;
  }
}

class Button {
  constructor(l, x, y, w, h, c, a) {
    this.label = l; this.x = x; this.y = y; this.w = w; this.h = h; this.baseColor = c; this.action = a;
  }
  display() {
    let o = mouseX > this.x && mouseX < this.x + this.w && mouseY > this.y && mouseY < this.y + this.h;
    push(); translate(this.x, this.y);
    noStroke(); fill(0, 50); rect(4, 4, this.w, this.h, 10);
    fill(o ? lerpColor(this.baseColor, color(255), 0.2) : this.baseColor);
    stroke(255); strokeWeight(2); rect(0, 0, this.w, this.h, 10);
    fill(255); noStroke(); textStyle(BOLD); textSize(this.w < 120 ? 14 : 18);
    textAlign(CENTER, CENTER); text(this.label, this.w / 2, this.h / 2);
    pop();
    return o;
  }
  click() {
    if (mouseX > this.x && mouseX < this.x + this.w && mouseY > this.y && mouseY < this.y + this.h) {
      this.action(); return true;
    }
    return false;
  }
}

// ==========================================
// 2. 定数・グローバル変数定義
// ==========================================
let PPM = 1.0;
const FIELD_W_M = 70, FIELD_H_M = 120;
const PLAYER_SIZE_M = 2.5, SPRINT_SPEED_M = 0.8, BALL_SPEED_M = 0.8;

let BK = new Array(7).fill(null);
let scrum = new Array(8).fill(null);
let enemyBK = new Array(7).fill(null);
let enemyScrum = new Array(8).fill(null);

let scrumRelPos = [], bkRelPos = [];
let enemyScrumRelPos = [], enemyBkRelPos = [];

let currentBallHolder = null; 
let ballPos = null; 
let hookerFixedX = 0;
let isLeftSide = true;

let state = "TITLE"; 
let lastState = "START";
let currentMode = ""; 
let playing = false;
let ballMoving = false;
let playSpeed = 1.0;

let passes = [];
let runs = [];
let currentRecordingRun = null;

let tempPassSenderRun = null; 
let tempPassSenderIdx = -1;   
let currentPassIndex = 0;
let isGhostMode = false;

let topUiHeight = 80;
let bottomUiHeight = 100;
let allDragging = false;
let fileInput;
let isRotated = false; 

// ★ここに追加：TV_VIEW時の線表示フラグ
let hideLinesInTv = false;

let scrollY = 0;
let minScroll = 0, maxScroll = 0;
let isFieldScrolling = false;
let scrollClickY = 0, scrollBaseY = 0;
const SCROLL_EDGE_MARGIN = 60;
const AUTO_SCROLL_SPEED = 10;

// タイミングキャッシュ用（今回は未使用だが互換性のため残す）
let attackTimings = new Map();

function setup() {
  createCanvas(windowWidth, windowHeight);
  canvas.oncontextmenu = () => false; 
  fileInput = createFileInput(handleFile);
  fileInput.position(0, 0);
  fileInput.hide();
  updatePPM();
  for(let i=0; i<8; i++) scrumRelPos[i] = createVector(0,0);
  for(let i=0; i<7; i++) bkRelPos[i] = createVector(0,0);
  for(let i=0; i<8; i++) enemyScrumRelPos[i] = createVector(0,0);
  for(let i=0; i<7; i++) enemyBkRelPos[i] = createVector(0,0);
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  updatePPM();
}

function updatePPM() {
  let w = max(windowWidth, 100);
  PPM = (w * 0.9) / FIELD_W_M;
  if (PPM < 0.1) PPM = 0.1;
  let fh = FIELD_H_M * PPM;
  let viewH = height - topUiHeight - bottomUiHeight;
  minScroll = viewH - fh - 50;
  maxScroll = 50;
  if(minScroll > topUiHeight) minScroll = topUiHeight;
  scrollY = topUiHeight;
}

function getMX() { return mouseX; }
function getMY() { return mouseY - scrollY; }
function getFieldCenterY() { return 60 * PPM; }

function mouseWheel(event) {
  if (state === "TITLE" || playing) return false;
  let speed = 20;
  if (event.delta > 0) scrollY -= speed;
  else scrollY += speed;
  scrollY = constrain(scrollY, minScroll, maxScroll);
  return false;
}

function draw() {
  background(34, 139, 34); 
  if (!playing && mouseIsPressed) checkAutoScroll();
  if (state === "TITLE") drawTitle();
  else if (state === "TV_VIEW") drawTvView();
  else drawMainGame();
}

function checkAutoScroll() {
  if (state === "TV_VIEW" || state === "TITLE") return;
  if (isFieldScrolling) return;
  if (mouseY <= topUiHeight || mouseY >= height - bottomUiHeight) return;
  if (mouseY < topUiHeight + SCROLL_EDGE_MARGIN) scrollY += AUTO_SCROLL_SPEED;
  else if (mouseY > height - bottomUiHeight - SCROLL_EDGE_MARGIN) scrollY -= AUTO_SCROLL_SPEED;
  scrollY = constrain(scrollY, minScroll, maxScroll);
}

// ------------------------------------------------------------------
// 描画関連
// ------------------------------------------------------------------
function drawTitle() {
  drawField();
  noStroke(); fill(30);
  rect(0, 0, width, topUiHeight);
  rect(0, height - bottomUiHeight, width, bottomUiHeight);
  textAlign(CENTER, CENTER); fill(40); textStyle(BOLD); textSize(60);
  text("RUGBY SIGN", width / 2, height * 0.25 + 30);
  textSize(40); fill(50);
  text("CHOOSE SET PIECE", width / 2, height * 0.25 + 80);
  let btns = getTitleBtns();
  for (let b of btns) b.display();
  drawUIButtons(width, height);
}

function getTitleBtns() {
  let bw = 200, bh = 50, gap = 20;
  let sx = (width - bw) / 2;
  let startY = height * 0.45;
  let l = [];
  l.push(new Button("SCRUM", sx, startY, bw, bh, color(76, 175, 80), () => { 
      currentMode = "SCRUM"; resetAll(); 
  }));
  l.push(new Button("RIGHT LINEOUT", sx, startY + bh + gap, bw, bh, color(33, 150, 243), () => { currentMode = "LINEOUT"; isLeftSide=false; resetAll(); }));
  l.push(new Button("LEFT LINEOUT", sx, startY + (bh + gap) * 2, bw, bh, color(33, 150, 243), () => { currentMode = "LINEOUT"; isLeftSide=true; resetAll(); }));
  return l;
}

function drawTvView() {
  push();
  let fw = FIELD_W_M * PPM;
  let fh = FIELD_H_M * PPM;
  if (isRotated) {
    let scaleW = width / fh; let scaleH = height / fw;
    let s = min(scaleW, scaleH) * 0.95;
    translate(width / 2, height / 2 + 30); 
    rotate(-HALF_PI); scale(s); translate(-fw / 2, -fh / 2);
  } else {
    let scaleX = width / (width * 0.95); let scaleY = height / fh;
    let s = min(scaleX, scaleY) * 0.95;
    translate((width - (width * 0.9 * s)) / 2, 20); scale(s);
  }
  drawField(); 
  
  // ★ここを変更：TV_VIEWで hideLinesInTv がオンなら drawRuns() を呼ばない
  if (!hideLinesInTv) {
    drawRuns(); 
    drawPasses();
  }
  
   drawPlayers(); drawBall();
  if (playing) updatePlay();
  pop();
  let btnW = 100, btnH = 50, ctrlW = 120, ctrlH = 50;
  let cExit = color(200, 50, 50);
  new Button("EXIT", width - 120, 20, btnW, btnH, cExit, () => exitTvView()).display();
  new Button("🔄 ROTATE", width - 120, 85, btnW, btnH, color(100, 100, 100), () => { isRotated = !isRotated; }).display();
  new Button("▶ SLOW", 20, height - 70, ctrlW, ctrlH, color(255, 152, 0), () => startPlay(0.2)).display();
  new Button("▶ PLAY", 20, height - 130, ctrlW, ctrlH, color(76, 175, 80), () => startPlay(0.4)).display();
  
  // ★ここに追加：TV_VIEW専用の HIDE LINES ボタン
  new Button(hideLinesInTv ? "SHOW LINES" : "HIDE LINES", 20, height - 190, ctrlW, ctrlH, color(100, 150, 200), () => { hideLinesInTv = !hideLinesInTv; }).display();
}

function drawMainGame() {
  push(); translate(0, scrollY);
  drawField();
  if (state !== "PLAY") avoidOverlap();
  drawRuns();
  drawPasses();
  drawPlayers();
  drawBall();
  if (state === "PASS") { highlightBallHolder(); highlightNearestNode(); if (tempPassSenderRun) highlightCurrentTargets(); }
  if (state === "DEFENSE" && currentRecordingRun) highlightSnapTarget(getMX(), getMY());
  if (playing) updatePlay();
  pop();
  noStroke(); fill(30); rect(0, 0, width, topUiHeight); rect(0, height - bottomUiHeight, width, bottomUiHeight);
  drawUIButtons(width, height); drawInstructions();
}

function highlightSnapTarget(mx, my){
    let snapDist = 20; let best = null; let minD = snapDist;
    for(let r of runs){
        // 味方（アタック）のRUNのみ対象
        if(enemyBK.includes(r.p) || enemyScrum.includes(r.p)) continue;
        for(let i=0; i<r.path.length; i++){
            let p = r.path[i]; let d = dist(mx, my, p.x, p.y);
            if(d < minD){ minD = d; best = p; }
        }
    }
    if(best){ noFill(); stroke(255, 0, 255); strokeWeight(3); ellipse(best.x, best.y, 25, 25); }
}

// ------------------------------------------------------------------
// 操作系
// ------------------------------------------------------------------
function mousePressed() {
  if (state === "TITLE") { for (let b of getTitleBtns()) if (b.click()) return; }
  if (state === "TV_VIEW") {
    let cExit = color(200, 50, 50);
    if (new Button("EXIT", width - 120, 20, 100, 50, cExit, () => exitTvView()).click()) return;
    if (new Button("🔄 ROTATE", width - 120, 85, 100, 50, color(100,100,100), () => { isRotated = !isRotated; }).click()) return;
    let ctrlW = 120, ctrlH = 50;
    if (new Button("▶ SLOW", 20, height - 70, ctrlW, ctrlH, color(255, 152, 0), () => startPlay(0.2)).click()) return;
    if (new Button("▶ PLAY", 20, height - 130, ctrlW, ctrlH, color(76, 175, 80), () => startPlay(0.4)).click()) return;
    
    // ★ここに追加：TV_VIEW専用の HIDE LINES ボタンのクリック処理
    if (new Button(hideLinesInTv ? "SHOW LINES" : "HIDE LINES", 20, height - 190, ctrlW, ctrlH, color(100, 150, 200), () => { hideLinesInTv = !hideLinesInTv; }).click()) return;
    return;
  }
  for (let b of getButtons(width, height)) if (b.click()) return;
  if (mouseButton === RIGHT) { if (state === "RUN" || state === "DEFENSE") finishCurrentRun(); return; }
  
  let pHit = getClickedPlayer();
  let isFieldArea = (mouseY > topUiHeight && mouseY < height - bottomUiHeight);
  if (!pHit && !isFieldArea) return;

  if (state === "START") { if (pHit) { allDragging = true; updateRelPosForGroupDrag(); } else { isFieldScrolling = true; scrollClickY = mouseY; scrollBaseY = scrollY; } }
  else if (state === "SET") { if (pHit) pHit.dragging = true; else { isFieldScrolling = true; scrollClickY = mouseY; scrollBaseY = scrollY; } }
  else if (state === "RUN") {
    if (currentRecordingRun) currentRecordingRun.addPoint(getMX(), getMY());
    else if (pHit) { 
        let isEnemy = (enemyBK.includes(pHit) || enemyScrum.includes(pHit));
        if(!isEnemy) { removeRunFor(pHit); currentRecordingRun = new RunAction(pHit); }
    } else { isFieldScrolling = true; scrollClickY = mouseY; scrollBaseY = scrollY; }
  }
  else if (state === "DEFENSE") {
    if (currentRecordingRun) {
        let snapP = getSnapPointAndRun(getMX(), getMY());
        if(snapP) {
            // ★変更: 速度計算はせず、ターゲットRunとIndexを保存して終了
            currentRecordingRun.addSyncedPoint(snapP.pos, snapP.run, snapP.index);
            finishCurrentRun();
        } else {
            currentRecordingRun.addPoint(getMX(), getMY());
        }
    } else if (pHit) {
        let isEnemy = (enemyBK.includes(pHit) || enemyScrum.includes(pHit));
        if(isEnemy) { removeRunFor(pHit); currentRecordingRun = new RunAction(pHit); }
    } else { isFieldScrolling = true; scrollClickY = mouseY; scrollBaseY = scrollY; }
  }
  else if (state === "PASS") {
    let hit = getNearestNode(getMX(), getMY());
    if (hit || pHit) handleNodePassSelection(getMX(), getMY(), isGhostMode);
    else if (tempPassSenderRun) { tempPassSenderRun = null; tempPassSenderIdx = -1; return; }
    else { isFieldScrolling = true; scrollClickY = mouseY; scrollBaseY = scrollY; }
  } else { if (isFieldArea) { isFieldScrolling = true; scrollClickY = mouseY; scrollBaseY = scrollY; } }
}

// ★スナップ時にRun情報も返すように拡張
function getSnapPointAndRun(mx, my){
    let snapDist = 20; let best = null; let minD = snapDist;
    for(let r of runs){
        if(enemyBK.includes(r.p) || enemyScrum.includes(r.p)) continue;
        for(let i=0; i<r.path.length; i++){
            let p = r.path[i]; let d = dist(mx, my, p.x, p.y);
            if(d < minD){ minD = d; best = { pos: p, run: r, index: i }; }
        }
    }
    return best;
}
function getSnapPoint(mx, my){ let r = getSnapPointAndRun(mx, my); return r ? {pos: r.pos} : null; }

function mouseDragged() {
  if (state === "TV_VIEW") return;
  if (isFieldScrolling) { scrollY = constrain(scrollBaseY + (mouseY - scrollClickY), minScroll, maxScroll); return; }
  if (state === "START" && allDragging) {
    let l = (currentMode === "LINEOUT"), lx = width * 0.05, rx = width * 0.95;
    for (let i = 0; i < 8; i++) if (scrum[i]) { if (!l) scrum[i].x = constrain(getMX() + scrumRelPos[i].x, lx, rx); scrum[i].y = getMY() + scrumRelPos[i].y; }
    for (let i = 0; i < 7; i++) if (BK[i]) { if (!l) BK[i].x = constrain(getMX() + bkRelPos[i].x, lx, rx); BK[i].y = getMY() + bkRelPos[i].y; }
    for (let i = 0; i < 8; i++) if (enemyScrum[i]) { if (!l) enemyScrum[i].x = constrain(getMX() + enemyScrumRelPos[i].x, lx, rx); enemyScrum[i].y = getMY() + enemyScrumRelPos[i].y; }
    for (let i = 0; i < 7; i++) if (enemyBK[i]) { if (!l) enemyBK[i].x = constrain(getMX() + enemyBkRelPos[i].x, lx, rx); enemyBK[i].y = getMY() + enemyBkRelPos[i].y; }
    if (l && scrum[1]) hookerFixedX = scrum[1].x;
  } else if (state === "SET") {
    let lx = width * 0.05, rx = width * 0.95;
    for (let p of BK) if (p) p.drag();
    for (let s of scrum) if (s) { if (currentMode === "LINEOUT" && s.number === 2) s.dragLockedX(hookerFixedX); else s.drag(); }
    for (let s of enemyScrum) if(s && s.dragging) { s.x = constrain(getMX(), lx, rx); s.y = getMY(); }
    for (let p of enemyBK) if(p && p.dragging) { p.x = constrain(getMX(), lx, rx); p.y = getMY(); }
  }
}

function mouseReleased() {
  allDragging = false; isFieldScrolling = false;
  for (let p of BK) if (p) p.dragging = false; for (let s of scrum) if (s) s.dragging = false;
  for (let p of enemyBK) if(p) p.dragging = false; for (let s of enemyScrum) if(s) s.dragging = false;
}

function exitTvView() {
  playing = false; ballPos = null; resetPositionsForReplay();
  if (lastState === "PLAY" || lastState === "PASS_END") state = "PASS_END"; else state = lastState;
}

// ------------------------------------------------------------------
// 初期配置
// ------------------------------------------------------------------
// (以降の関数：initScrumPlayers, initDefensePlayers, drawRuns 等は元のコードのまま変更なしで保持してください)
// ------------------------------------------------------------------
// 初期配置
// ------------------------------------------------------------------
function initScrumPlayers(){
  let cx=width/2, cy=getFieldCenterY();
  let f1y = cy + 1.2 * PPM, f2y = f1y + 1.5 * PPM, f3y = f2y + 1.5 * PPM, sp = 2.5 * PPM; 
  scrum[0]=new ScrumPlayer(cx-sp-8, f1y, 1); scrum[1]=new ScrumPlayer(cx, f1y, 2); scrum[2]=new ScrumPlayer(cx+sp+8, f1y, 3);
  scrum[3]=new ScrumPlayer(cx-sp*0.6, f2y, 4); scrum[4]=new ScrumPlayer(cx+sp*0.6, f2y, 5);
  scrum[5]=new ScrumPlayer(cx-sp*1.2, f3y, 6); scrum[6]=new ScrumPlayer(cx, f3y, 8); scrum[7]=new ScrumPlayer(cx+sp*1.2, f3y, 7);
  let bk_r1_y = f3y + 4.0*PPM, bk_r2_y = bk_r1_y + 5.0*PPM, bk_r3_y = bk_r2_y + 5.0*PPM, gx=4.0*PPM;
  BK[0]=new Player(cx, bk_r1_y, 9); BK[2]=new Player(cx-gx, bk_r2_y, 12); BK[1]=new Player(cx, bk_r2_y, 10); 
  BK[3]=new Player(cx+gx, bk_r2_y, 13); BK[4]=new Player(cx-gx*1.5, bk_r3_y, 11); BK[5]=new Player(cx, bk_r3_y, 15); BK[6]=new Player(cx+gx*1.5, bk_r3_y, 14);
  initDefensePlayers(); 
}

function initDefensePlayers(){
  let cx=width/2, cy=getFieldCenterY();
  let f1y = cy - 1.2 * PPM, f2y = f1y - 1.5 * PPM, f3y = f2y - 1.5 * PPM, sp = 2.5 * PPM;
  enemyScrum[0]=new DefScrumPlayer(cx-sp-8, f1y, 1); enemyScrum[1]=new DefScrumPlayer(cx, f1y, 2); enemyScrum[2]=new DefScrumPlayer(cx+sp+8, f1y, 3);
  enemyScrum[3]=new DefScrumPlayer(cx-sp*0.6, f2y, 4); enemyScrum[4]=new DefScrumPlayer(cx+sp*0.6, f2y, 5);
  enemyScrum[5]=new DefScrumPlayer(cx-sp*1.2, f3y, 6); enemyScrum[6]=new DefScrumPlayer(cx, f3y, 8); enemyScrum[7]=new DefScrumPlayer(cx+sp*1.2, f3y, 7);
  let bk_r1_y = f3y - 4.0*PPM, bk_r2_y = bk_r1_y - 5.0*PPM, bk_r3_y = bk_r2_y - 5.0*PPM, gx=4.0*PPM;
  enemyBK[0]=new DefPlayer(cx, bk_r1_y, 9); enemyBK[2]=new DefPlayer(cx-gx, bk_r2_y, 12); enemyBK[1]=new DefPlayer(cx, bk_r2_y, 10); 
  enemyBK[3]=new DefPlayer(cx+gx, bk_r2_y, 13); enemyBK[4]=new DefPlayer(cx-gx*1.5, bk_r3_y, 11); enemyBK[5]=new DefPlayer(cx, bk_r3_y, 15); enemyBK[6]=new DefPlayer(cx+gx*1.5, bk_r3_y, 14);
}

function initLineoutPlayers(l){
  isLeftSide=l;
  let cy=getFieldCenterY();
  let tx=l?width*0.05:width*0.95; let fx=l?tx+5*PPM:tx-5*PPM; let dir=l?1:-1;                 
  hookerFixedX=l?tx-0.5*PPM:tx+0.5*PPM;
  scrum[1]=new ScrumPlayer(hookerFixedX,cy,2);
  let gap=1.0*PPM; let ord=[1,3,4,5,6,8,7]; let idx=[0,2,3,4,5,6,7];
  for(let i=0;i<ord.length;i++) scrum[idx[i]]=new ScrumPlayer(fx+(i*gap*dir)+gap*dir, cy, ord[i]);
  let bc = fx + (15*PPM*dir), by = cy + 10*PPM, gx = 7.0*PPM;           
  BK[0]=new Player(bc - gx*dir, by, 9); BK[1]=new Player(bc, by, 10); BK[2]=new Player(bc + gx*dir, by, 12); BK[3]=new Player(bc + gx*2*dir, by, 13); 
  let back3Y = by + 6*PPM;
  BK[4]=new Player(width/2 - 15*PPM, back3Y, 11); BK[5]=new Player(width/2, back3Y, 15); BK[6]=new Player(width/2 + 15*PPM, back3Y, 14);
  initDefenseLineout(l); 
}

function initDefenseLineout(l){
  let cy = getFieldCenterY();
  let df_y = cy - 2.5 * PPM; 
  let tx = l ? width*0.05 : width*0.95; let fx = l ? tx+5*PPM : tx-5*PPM; let dir = l ? 1 : -1;                 
  let hookerX = l ? tx-0.5*PPM : tx+0.5*PPM;
  enemyScrum[1] = new DefScrumPlayer(hookerX, df_y, 2);
  let gap = 1.0*PPM; let ord = [1,3,4,5,6,8,7]; let idx = [0,2,3,4,5,6,7];
  for(let i=0; i<ord.length; i++){ let lx = fx + (i*gap*dir) + gap*dir; enemyScrum[idx[i]] = new DefScrumPlayer(lx, df_y, ord[i]); }
  let bk_y = cy - 12.0*PPM, bc = fx + (15*PPM*dir), gx = 7.0*PPM;
  enemyBK[0] = new DefPlayer(bc - gx*dir, bk_y, 9); enemyBK[1] = new DefPlayer(bc, bk_y, 10); enemyBK[2] = new DefPlayer(bc + gx*dir, bk_y, 12); enemyBK[3] = new DefPlayer(bc + gx*2*dir, bk_y, 13);
  let back3Y = bk_y - 6*PPM;
  enemyBK[4] = new DefPlayer(width/2 - 15*PPM, back3Y, 11); enemyBK[5] = new DefPlayer(width/2, back3Y, 15); enemyBK[6] = new DefPlayer(width/2 + 15*PPM, back3Y, 14);
}

function determineFirstHolder(){currentBallHolder=null;if(currentMode==="LINEOUT"&&scrum[1])currentBallHolder=scrum[1];else if(scrum[6])currentBallHolder=scrum[6];else if(BK[0])currentBallHolder=BK[0];}

function drawField(){
 let tl=width*0.05,tr=width*0.95,fh=FIELD_H_M*PPM;noStroke();fill(0,100,0,30);let sw=5*PPM;for(let x=tl;x<tr;x+=sw*2)rect(x,0,sw,fh);
 stroke(255,200);strokeWeight(4);line(tl,0,tl,fh);line(tr,0,tr,fh);
 let yLines=[{m:10,w:4,a:255},{m:32,w:1,a:150},{m:50,w:1,a:100},{m:60,w:4,a:255},{m:70,w:1,a:100},{m:88,w:1,a:150},{m:110,w:4,a:255}];
 for(let l of yLines){let y=l.m*PPM;stroke(255,l.a);strokeWeight(l.w);line(tl,y,tr,y);}
 strokeWeight(1);stroke(255,100);let d5=5*PPM,d15=15*PPM;
 line(tl+d5,0,tl+d5,fh);line(tl+d15,0,tl+d15,fh);line(tr-d5,0,tr-d5,fh);line(tr-d15,0,tr-d15,fh);
 stroke(255);let cx=width/2,gw=5.6*PPM,ty=10*PPM;
 strokeWeight(4);line(cx-gw/2,ty,cx-gw/2,ty-5*PPM);line(cx+gw/2,ty,cx+gw/2,ty-5*PPM);strokeWeight(2);line(cx-gw/2,ty-2.5*PPM,cx+gw/2,ty-2.5*PPM);fill(255);noStroke();ellipse(cx-gw/2,ty,8,8);ellipse(cx+gw/2,ty,8,8);
 let by=110*PPM;stroke(255);strokeWeight(4);line(cx-gw/2,by,cx-gw/2,by+5*PPM);line(cx+gw/2,by,cx+gw/2,by+5*PPM);strokeWeight(2);line(cx-gw/2,by+2.5*PPM,cx+gw/2,by+2.5*PPM);noStroke();ellipse(cx-gw/2,by,8,8);ellipse(cx+gw/2,by,8,8);
}

function avoidOverlap(){
    let all=[];
    for(let s of scrum)if(s)all.push(s); for(let b of BK)if(b)all.push(b);
    for(let s of enemyScrum)if(s)all.push(s); for(let b of enemyBK)if(b)all.push(b);
    let limit=PLAYER_SIZE_M*PPM;
    for(let i=0;i<all.length;i++){
        for(let j=i+1;j<all.length;j++){
            let p1=all[i],p2=all[j],d=dist(p1.x,p1.y,p2.x,p2.y);
            if(d<limit&&d>0){
                let overlap=limit-d,v=createVector(p2.x-p1.x,p2.y-p1.y).normalize().mult(overlap*0.5);
                if(!p1.dragging){p1.x-=v.x;p1.y-=v.y;}
                if(!p2.dragging){p2.x+=v.x;p2.y+=v.y;}
            }
        }
    }
}

function drawUIButtons(w, h){for(let b of getButtons(w, h))b.display();}

function getButtons(uiW, uiH){
  let l=[];
  let ty=(topUiHeight-50)/2, by=uiH-bottomUiHeight/2-25;
  let cDef=color(96,125,139),cAct=color(255,87,34),cSave=color(63,81,181);

  if(state==="TITLE"){
    l.push(new Button("📂 LOAD",uiW-220,ty,200,50,cDef,()=>triggerFileLoad()));
    return l;
  }
  l.push(new Button("⬅ TITLE",20,ty,100,50,color(100),()=>backToTitle()));
  l.push(new Button("💾 SAVE",uiW-120,ty,100,50,cSave,()=>saveData()));
  
  let lx=20;
  l.push(new Button("RESET",lx,by,100,50,color(244,67,54),()=>resetAll()));
  lx+=120; 
  if(state!=="START" && state!=="SET") l.push(new Button("UNDO",uiW-120,by,100,50,color(255,193,7),()=>undoAction()));

  let wvX = uiW - 290;
  if(state!=="TITLE") l.push(new Button("📺 WIDE VIEW", wvX, by, 160, 50, color(156,39,176), ()=>{lastState=state; state="TV_VIEW";}));
  
  let mw=180;
  if(state==="START") l.push(new Button("SETUP PLAYERS",lx,by,mw,50,cAct,()=>state="SET"));
  else if(state==="SET") l.push(new Button("CONFIRM POS",lx,by,mw,50,cAct,()=>state="RUN"));
  else if(state==="RUN"){
    if(currentRecordingRun) l.push(new Button("FINISH PATH",lx,by,mw,50,cAct,()=>finishCurrentRun()));
    else l.push(new Button("LOCK RUNS",lx,by,mw,50,cAct,()=>{
      state="PASS";
      currentRecordingRun=null;
      determineFirstHolder();
      isGhostMode=false; 
    }));
  }
  else if(state==="PASS"){
    let modeLabel = isGhostMode ? "TYPE: DECOY" : "TYPE: NORMAL";
    let modeColor = isGhostMode ? color(156,39,176) : cAct;
    l.push(new Button(modeLabel, lx, by, 180, 50, modeColor, () => { isGhostMode = !isGhostMode; }));
    
    let finishLabel = tempPassSenderRun ? "CANCEL" : "NEXT: DEFENSE";
    let finishColor = tempPassSenderRun ? color(255, 193, 7) : color(0,150,136); 
    l.push(new Button(finishLabel, lx + 190, by, 180, 50, finishColor, () => { 
        if(tempPassSenderRun) {
            tempPassSenderRun = null; 
            tempPassSenderIdx = -1;
        } else {
            state="DEFENSE"; 
        }
    }));
  }
  else if(state==="DEFENSE"){
    if(currentRecordingRun) l.push(new Button("FINISH PATH", lx, by, 180, 50, cAct, () => finishCurrentRun()));
    else l.push(new Button("FINISH", lx, by, 180, 50, color(76,175,80), () => { state="PASS_END"; resetPositionsForReplay(); }));
  }
  else if(state==="PASS_END"||state==="PLAY"){
    l.push(new Button("▶ SLOW",lx,by,100,50,color(255,152,0),()=>startPlay(0.2)));
    l.push(new Button("▶ PLAY",lx+110,by,100,50,color(76,175,80),()=>startPlay(0.4)));
  }
  return l;
}

function drawInstructions(){
  fill(255);textAlign(CENTER,CENTER);textSize(20);let y=topUiHeight/2;
  if(state==="RUN") text("Draw Runs (R-Click to Finish)",width/2,y);
  else if(state==="PASS") {
    if (tempPassSenderRun) text("Select Target (R-Click to Unlock Node)", width/2, y);
    else text("Select Passer (Node)",width/2,y);
  } else if(state==="DEFENSE"){
    text("Drag Enemy. Snap to Attack Nodes to SYNC & TACKLE.", width/2, y);
  }
}

function drawPlayers(){
    for(let p of BK)if(p){p.display();if(state==="SET")p.drag();}
    for(let s of scrum)if(s){
        s.display();
        if(state==="SET"){
            if(currentMode==="LINEOUT"&&s.number===2)s.dragLockedX(hookerFixedX);
            else s.drag();
        }
    }
    for(let p of enemyBK)if(p)p.display();
    for(let s of enemyScrum)if(s)s.display();
}

function drawRuns(){
  for(let r of runs){
      if(!r.p)continue;
      let isEnemy = (enemyBK.includes(r.p) || enemyScrum.includes(r.p));
      let c= isEnemy ? color(255, 100, 100) : color(0,255,255);
      stroke(c);strokeWeight(3);noFill();beginShape();for(let p of r.path)vertex(p.x,p.y);endShape();fill(c);noStroke();for(let p of r.path)ellipse(p.x,p.y,8,8);drawArrow(r.path[Math.max(0,r.path.length-2)],r.path[r.path.length-1],c);
  }
  if((state==="RUN"||state==="DEFENSE")&&currentRecordingRun){
      stroke(255,100,100);strokeWeight(3);noFill();beginShape();for(let p of currentRecordingRun.path)vertex(p.x,p.y);vertex(getMX(),getMY());endShape();noStroke();fill(255,100,100);for(let p of currentRecordingRun.path)ellipse(p.x,p.y,8,8);
  }
}
function drawPasses(){for(let p of passes){if(!p.from||!p.to)continue;strokeWeight(3);stroke(p.isGhost?color(255,150):color(255,255,0));if(p.isGhost)drawingContext.setLineDash([10,10]);line(p.throwPos.x,p.throwPos.y,p.catchPos.x,p.catchPos.y);drawingContext.setLineDash([]);let mid=p5.Vector.add(p.throwPos,p.catchPos).div(2);drawArrowSmall(p.throwPos,mid);noStroke();fill(255,255,0);ellipse(p.throwPos.x,p.throwPos.y,10,10);ellipse(p.catchPos.x,p.catchPos.y,10,10);}}
function drawBall(){if(ballPos){push();translate(ballPos.x,ballPos.y);fill(255);stroke(0);strokeWeight(1);ellipse(0,0,20,14);pop();}}
function highlightBallHolder(){if(currentBallHolder){noFill();stroke(255,255,0);strokeWeight(5);let s=PLAYER_SIZE_M*PPM*1.5;ellipse(currentBallHolder.x,currentBallHolder.y,s,s);}}

function highlightNearestNode(){
    let mx = getMX();
    let my = getMY();
    if (!tempPassSenderRun) {
        let hit = getNearestNode(mx, my);
        if(hit){
            noFill(); stroke(255, 0, 0); strokeWeight(2);
            ellipse(hit.pos.x, hit.pos.y, 15, 15);
        } else {
            let p = getClickedPlayer();
            if(p && (isGhostMode || !currentBallHolder || p === currentBallHolder)){
                noFill(); stroke(255, 0, 0); strokeWeight(3);
                ellipse(p.x, p.y, PLAYER_SIZE_M * PPM * 1.5, PLAYER_SIZE_M * PPM * 1.5);
            }
        }
        return;
    }
    let sp = tempPassSenderRun.path[tempPassSenderIdx];
    noFill(); stroke(255, 0, 0); strokeWeight(3);
    ellipse(sp.x, sp.y, 30, 30);

    let hasNormalPass = false;
    for (let p of passes) {
        if (p.from === tempPassSenderRun.p && p.throwPathIndex === tempPassSenderIdx && !p.isGhost) {
            hasNormalPass = true;
            break;
        }
    }
    let showPreviewLine = isGhostMode || !hasNormalPass;
    if (showPreviewLine) {
        stroke(255, 255, 0, 150); strokeWeight(2);
        if (isGhostMode) drawingContext.setLineDash([10, 10]);
        line(sp.x, sp.y, mx, my);
        drawingContext.setLineDash([]);
    }
    if (showPreviewLine) {
        let hit = getNearestNode(mx, my);
        let tx = mx, ty = my;
        let isTargetValid = false;
        if (hit) {
            if (hit.run.p !== tempPassSenderRun.p) {
                tx = hit.pos.x; ty = hit.pos.y;
                isTargetValid = true;
            }
        } else {
            let p = getClickedPlayer();
            if (p && p !== tempPassSenderRun.p) {
                tx = p.x; ty = p.y;
                isTargetValid = true;
            }
        }
        if (isTargetValid) {
            noFill(); stroke(255, 0, 0); strokeWeight(2);
            ellipse(tx, ty, 15, 15);
        }
    }
}

function highlightCurrentTargets() {
    if (!tempPassSenderRun) return;
    let senderRun = tempPassSenderRun;
    let senderIdx = tempPassSenderIdx;
    
    for (let p of passes) {
        if (p.from === senderRun.p && p.throwPathIndex === senderIdx) {
            let target = p.to;
            if (!target) continue;
            noFill();
            strokeWeight(3);
            let s = PLAYER_SIZE_M * PPM * 1.5;
            if (p.isGhost) {
                stroke(156, 39, 176);
                drawingContext.setLineDash([5, 5]);
                ellipse(target.x, target.y, s, s);
                drawingContext.setLineDash([]);
            } else {
                stroke(255, 87, 34);
                ellipse(target.x, target.y, s, s);
            }
        }
    }
}

function getClickedPlayer(){
    for(let p of BK)if(p&&p.clicked())return p;
    for(let s of scrum)if(s&&s.clicked())return s;
    for(let p of enemyBK)if(p&&p.clicked())return p;
    for(let s of enemyScrum)if(s&&s.clicked())return s;
    return null;
}

function removeRunFor(p){for(let i=runs.length-1;i>=0;i--)if(runs[i].p.number===p.number && runs[i].p.constructor === p.constructor)runs.splice(i,1);}
function getRunFor(p){for(let r of runs)if(r.p===p)return r;return null;}
function finishCurrentRun(){if(currentRecordingRun&&currentRecordingRun.path.length>1)runs.push(currentRecordingRun);currentRecordingRun=null;}

function updateRelPosForGroupDrag(){
    let mx=getMX(),my=getMY();
    for(let i=0;i<8;i++)if(scrum[i])scrumRelPos[i].set(scrum[i].x-mx,scrum[i].y-my);
    for(let i=0;i<7;i++)if(BK[i])bkRelPos[i].set(BK[i].x-mx,BK[i].y-my);
    for(let i=0;i<8;i++)if(enemyScrum[i])enemyScrumRelPos[i].set(enemyScrum[i].x-mx,enemyScrum[i].y-my);
    for(let i=0;i<7;i++)if(enemyBK[i])enemyBkRelPos[i].set(enemyBK[i].x-mx,enemyBK[i].y-my);
}

function backToTitle(){resetAll();state="TITLE";}

function resetAll(){
    passes=[]; runs=[]; ballPos=null; playing=false; state="START"; currentRecordingRun=null; isGhostMode=false; tempPassSenderRun=null;
    
    enemyBK = new Array(7).fill(null);
    enemyScrum = new Array(8).fill(null);
    
    if(currentMode==="SCRUM"){
        initScrumPlayers();
    }
    else {
        initLineoutPlayers(isLeftSide);
    }
    
    determineFirstHolder();
    let centerOnScreen = height / 2;
    let fieldCenterY = getFieldCenterY();
    scrollY = constrain(centerOnScreen - fieldCenterY, minScroll, maxScroll);
}

function undoAction(){
  if(playing){
    playing=false;
    resetPositionsForReplay();
    ballPos=null; 
    state="PASS_END";
    return;
  }
  if(currentRecordingRun){currentRecordingRun=null;return;}
  
  if(state==="DEFENSE"){
      if(runs.length > 0) {
          let r = runs[runs.length-1];
          let isEnemy = (enemyBK.includes(r.p) || enemyScrum.includes(r.p));
          if (isEnemy) {
              runs.pop();
              return; 
          }
      }
      state = "PASS";
      return;
  }
  
  if(state==="PASS_END"){
      state="DEFENSE"; 
  }
  else if(state==="PASS"){
    if(passes.length>0) {
        let p = passes.pop();
        if (!p.isGhost) currentBallHolder = p.from;
    } else {
        tempPassSenderRun=null;
        tempPassSenderIdx = -1;
        state="RUN";
        isGhostMode=false; 
        determineFirstHolder();
    }
  }
  else if(state==="RUN"){
    if(runs.length>0)runs.pop();
    else state="SET";
  }
}

function drawArrow(s,e,c){push();translate(e.x,e.y);rotate(atan2(e.y-s.y,e.x-s.x));fill(c);noStroke();triangle(0,0,-14,-7,-14,7);pop();}
function drawArrowSmall(s,e){push();translate(e.x,e.y);rotate(atan2(e.y-s.y,e.x-s.x));fill(255,255,0);noStroke();triangle(0,0,-10,-5,-10,5);pop();}
// ==========================================
// セーブ＆ロード完全対応版（差し替え用）
// ==========================================

// 補助1：選手がどのグループの何番目かを正確に特定する
function getPlayerId(p) {
  if (!p) return null;
  let idx;
  idx = scrum.indexOf(p); if (idx !== -1) return { group: "scrum", idx: idx };
  idx = BK.indexOf(p); if (idx !== -1) return { group: "BK", idx: idx };
  idx = enemyScrum.indexOf(p); if (idx !== -1) return { group: "enemyScrum", idx: idx };
  idx = enemyBK.indexOf(p); if (idx !== -1) return { group: "enemyBK", idx: idx };
  return null;
}

// 補助2：IDから選手オブジェクトを正確に復元する
function getPlayerFromId(info) {
  if (!info) return null;
  if (info.group === "scrum") return scrum[info.idx];
  if (info.group === "BK") return BK[info.idx];
  if (info.group === "enemyScrum") return enemyScrum[info.idx];
  if (info.group === "enemyBK") return enemyBK[info.idx];
  return null;
}

// 補助3：★修正点★ 選手の「走り出す前のスタート位置」を保存する
function getSavePos(p) {
  if (!p) return null;
  let r = runs.find(run => run.p === p);
  // もし走る予定があるなら、その線の最初の座標を保存（これがないと再生後の位置が保存されてしまう）
  if (r && r.path.length > 0) {
    return { x: r.path[0].x, y: r.path[0].y };
  }
  return { x: p.x, y: p.y };
}

// セーブ関数
function saveData() {
  let data = {
    mode: currentMode,
    isLeftSide: isLeftSide,
    // ★追加：現在の場面（state）を保存する。再生中ならDEFENSE画面として保存
    state: (state === "PLAY" || state === "TV_VIEW") ? "DEFENSE" : state, 

    scrum: scrum.map(p => getSavePos(p)),
    BK: BK.map(p => getSavePos(p)),
    enemyScrum: enemyScrum.map(p => getSavePos(p)),
    enemyBK: enemyBK.map(p => getSavePos(p)),
    runs: runs.map(r => {
      let snapInfo = null;
      if (r.snapTarget) {
        let trIdx = runs.indexOf(r.snapTarget.targetRun);
        if (trIdx !== -1) snapInfo = { runIdx: trIdx, targetIdx: r.snapTarget.targetIdx };
      }
      return {
        p_info: getPlayerId(r.p),
        path: r.path.map(pt => ({x: pt.x, y: pt.y})),
        snapInfo: snapInfo
      };
    }),
    passes: passes.map(pa => ({
      from_info: getPlayerId(pa.from),
      to_info: getPlayerId(pa.to),
      throwIdx: pa.throwPathIndex,
      catchIdx: pa.catchPathIndex,
      throwPos: {x: pa.throwPos.x, y: pa.throwPos.y},
      catchPos: {x: pa.catchPos.x, y: pa.catchPos.y},
      isGhost: pa.isGhost
    })),
    actionHistory: (typeof actionHistory !== 'undefined' ? actionHistory : []).map(act => {
      if (act.type === "RUN") return { type: "RUN", p_info: getPlayerId(act.run.p) };
      if (act.type === "PASS") return { type: "PASS", from_info: getPlayerId(act.pass.from) };
      return null;
    }).filter(act => act !== null)
  };
  saveJSON(data, 'rugby_play.json');
}

// ロード関数
function handleFile(f) {
  if (f.subtype !== 'json' && !f.name.endsWith('.json')) return;
  
  resetAll(); 
  let j = f.data;
  currentMode = j.mode;
  isLeftSide = j.isLeftSide;
  
  if (currentMode === "SCRUM") {
    initScrumPlayers();
  } else {
    initLineoutPlayers(isLeftSide);
  }
  if (typeof initDefensePlayers === "function") initDefensePlayers();

  for (let i = 0; i < 8; i++) {
    if (j.scrum && j.scrum[i] && scrum[i]) { scrum[i].x = j.scrum[i].x; scrum[i].y = j.scrum[i].y; }
    if (j.enemyScrum && j.enemyScrum[i] && enemyScrum[i]) { enemyScrum[i].x = j.enemyScrum[i].x; enemyScrum[i].y = j.enemyScrum[i].y; }
  }
  for (let i = 0; i < 7; i++) {
    if (j.BK && j.BK[i] && BK[i]) { BK[i].x = j.BK[i].x; BK[i].y = j.BK[i].y; }
    if (j.enemyBK && j.enemyBK[i] && enemyBK[i]) { enemyBK[i].x = j.enemyBK[i].x; enemyBK[i].y = j.enemyBK[i].y; }
  }

  runs = [];
  if (j.runs) {
    for (let ro of j.runs) {
      let p = getPlayerFromId(ro.p_info);
      if (p) {
        let r = new RunAction(p);
        r.path = ro.path.map(pt => createVector(pt.x, pt.y));
        r.arrivalTimes = [0];
        for (let i = 1; i < r.path.length; i++) {
           let d = p5.Vector.dist(r.path[i-1], r.path[i]) / PPM;
           r.arrivalTimes.push(r.arrivalTimes[i-1] + (d / SPRINT_SPEED_M));
        }
        runs.push(r);
      }
    }
    for (let i = 0; i < j.runs.length; i++) {
       let ro = j.runs[i];
       if (ro.snapInfo && runs[ro.snapInfo.runIdx]) {
           runs[i].snapTarget = {
               targetRun: runs[ro.snapInfo.runIdx],
               targetIdx: ro.snapInfo.targetIdx
           };
       }
    }
  }

  passes = [];
  if (j.passes) {
    for (let po of j.passes) {
      let fp = getPlayerFromId(po.from_info);
      let tp = getPlayerFromId(po.to_info);
      if (fp) {
        let tPos = createVector(po.throwPos.x, po.throwPos.y);
        let cPos = createVector(po.catchPos.x, po.catchPos.y);
        passes.push(new PassAction(fp, tp, po.throwIdx, po.catchIdx, tPos, cPos, po.isGhost));
      }
    }
  }

  // ★追加：UNDO履歴（場面）の復元
  if (typeof actionHistory !== 'undefined') {
    actionHistory = [];
    if (j.actionHistory) {
      for (let act of j.actionHistory) {
        if (act.type === "RUN") {
          let p = getPlayerFromId(act.p_info);
          let r = runs.find(run => run.p === p);
          if (r) actionHistory.push({ type: "RUN", run: r });
        } else if (act.type === "PASS") {
          let p = getPlayerFromId(act.from_info);
          let pass = passes.find(pa => pa.from === p);
          if (pass) actionHistory.push({ type: "PASS", pass: pass });
        }
      }
    }
  }
  
 // 再生準備完了状態にセット
  if (typeof determineFirstHolder === 'function') determineFirstHolder();
  if (typeof resetPlay === 'function') resetPlay();
  
  // 引きかけの線をリセット（これがないとロード後におかしくなることがあります）
  currentRecordingRun = null;
  tempPassSenderRun = null;
  tempPassSenderIdx = -1;
  
  // ★変更：保存した時の場面（state）にそのまま復帰する
  state = j.state || "DEFENSE"; 
}
function triggerFileLoad(){let e=document.querySelector('input[type="file"]');if(e)e.click();}
function getP(n){for(let p of BK)if(p&&p.number===n)return p;for(let s of scrum)if(s&&s.number===n)return s;return null;}

function getNearestNode(mx,my){let minD=30,best=null;for(let r of runs)for(let i=0;i<r.path.length;i++){let d=dist(mx,my,r.path[i].x,r.path[i].y);if(d<minD){minD=d;best=new NodeHit(r,i,r.path[i]);}}return best;}

function handleNodePassSelection(mx,my,g){
    if(!tempPassSenderRun){
        let hit=getNearestNode(mx,my);
        let sr=null, si=-1, spl=null;
        
        if(hit){
            sr=hit.run; si=hit.index; spl=hit.run.p;
        } else {
            let p=getClickedPlayer();
            if(p){
                spl=p;
                let r=getRunFor(p);
                if(!r){ r=new RunAction(p); runs.push(r); }
                sr=r; si=0;
            }
        }
        if(sr){
            if(!g && currentBallHolder && spl !== currentBallHolder) return;
            tempPassSenderRun = sr;
            tempPassSenderIdx = si;
        }
        return;
    }

    let hit = getNearestNode(mx,my);
    let targetP = null;
    let targetRun = null;
    let targetIdx = 0;
    
    if (hit) {
        targetP = hit.run.p;
        targetRun = hit.run;
        targetIdx = hit.index;
    } else {
        targetP = getClickedPlayer();
        if (targetP) {
            let r = getRunFor(targetP);
            if (!r) { r = new RunAction(targetP); runs.push(r); }
            targetRun = r;
            targetIdx = 0;
        }
    }

    if (!targetP || targetP === tempPassSenderRun.p) return;

    let sp = tempPassSenderRun.path[tempPassSenderIdx];
    let cp = (targetRun && targetIdx < targetRun.path.length) ? targetRun.path[targetIdx] : targetP.getPos();

    let hasNormalPass = false;
    for (let p of passes) {
        if (p.from === tempPassSenderRun.p && p.throwPathIndex === tempPassSenderIdx && !p.isGhost) {
            hasNormalPass = true;
            break;
        }
    }

    if (!g && hasNormalPass) return; 
    
    passes.push(new PassAction(tempPassSenderRun.p, targetP, tempPassSenderIdx, targetIdx, sp, cp, g));
    
    if (!g) currentBallHolder = targetP;

    tempPassSenderRun = null;
    tempPassSenderIdx = -1;
}

function calculateTimings(){for(let r of runs){r.segmentSpeeds={};}let prt={},pli={};for(let r of runs){prt[r.p.number]=0;pli[r.p.number]=0;}let sp=SPRINT_SPEED_M*PPM,bp=BALL_SPEED_M*PPM;for(let pa of passes){if(!pa.from||!pa.to)continue;let sn=pa.from.number,sr=getRunFor(pa.from),srd=prt[sn]||0,spi=pli[sn]||0,ds=sr?sr.getDistanceBetween(spi,pa.throwPathIndex):0,tt=srd+(ds/sp),db=dist(pa.throwPos.x,pa.throwPos.y,pa.catchPos.x,pa.catchPos.y);pa.flightTime=db/bp;let ct=tt+pa.flightTime,rn=pa.to.number,rr=getRunFor(pa.to),rrd=prt[rn]||0,rpi=pli[rn]||0,dr=rr?rr.getDistanceBetween(rpi,pa.catchPathIndex):0,ta=ct-rrd;if(rr&&dr>0)rr.setSpeedForRange(rpi,pa.catchPathIndex,ta>0.001?min(dr/ta,sp*4.0):sp);prt[sn]=tt;pli[sn]=pa.throwPathIndex;prt[rn]=ct;pli[rn]=pa.catchPathIndex;}}

// ★追加：Play開始時に全ディフェンスの速度を一括計算する
function finalizeDefenseSpeeds(){
    // まずアタックのタイミング計算を確定させる
    calculateTimings();
    
    // 各ディフェンスRunについて
    for(let dr of runs){
        // スナップ情報がある場合のみ計算
        if(dr.snapTarget){
            let targetRun = dr.snapTarget.targetRun;
            let targetIdx = dr.snapTarget.targetIdx;
            
            // 1. ターゲット（アタック）がその節に到達する正確な時間を計算
            // calculateTimings()でアタックのsegmentSpeedsは確定しているはず
            let attackArrivalTime = 0;
            for(let i=0; i<targetIdx; i++){
                let p1 = targetRun.path[i];
                let p2 = targetRun.path[i+1];
                let d = dist(p1.x, p1.y, p2.x, p2.y);
                let s = targetRun.segmentSpeeds[i] || (SPRINT_SPEED_M * PPM);
                attackArrivalTime += d / s;
            }
            // さらに、もしそのアタックRunの開始自体が遅れている場合（パス待ちなど）を考慮
            // ※現状の実装ではRun開始時刻は全員0だが、パス待ちで途中の速度が遅くなっていることで調整されている
            
            // 2. ディフェンスの総距離
            let defenseDist = 0;
            for(let i=0; i<dr.path.length-1; i++){
                defenseDist += dist(dr.path[i].x, dr.path[i].y, dr.path[i+1].x, dr.path[i+1].y);
            }
            
            // 3. 速度決定
            if(attackArrivalTime <= 0.01) attackArrivalTime = 0.01;
            let avgSpeed = defenseDist / attackArrivalTime;
            
            // 4. ディフェンスの全区間に適用
            for(let i=0; i<dr.path.length-1; i++){
                dr.segmentSpeeds[i] = avgSpeed;
            }
        }
    }
}

function startPlay(speed=1.0){
    resetPositionsForReplay();
    passes.sort((a, b) => {
        if (a.from === b.from && a.throwPathIndex === b.throwPathIndex) {
            if (a.isGhost && !b.isGhost) return -1;
            if (!a.isGhost && b.isGhost) return 1;
            return 0;
        }
        return 0; 
    });
    
    // ★変更：ここでディフェンス速度を最終決定
    finalizeDefenseSpeeds();

    playSpeed=speed;
    let h=(currentMode==="LINEOUT"&&scrum[1])?scrum[1]:(scrum[6]?scrum[6]:(BK[0]?BK[0]:null));
    if(h)ballPos=h.getPos();
    currentPassIndex=0;
    ballMoving=false;
    playing=true;
    if(state!=="TV_VIEW")state="PLAY";
}

function resetPositionsForReplay(){for(let r of runs)if(r.p){r.p.x=r.path[0].x;r.p.y=r.path[0].y;r.currentTargetIdx=1;}}

function updatePlay(){
  let spMult=playSpeed;
  for(let r of runs){
    if(!r.p||r.currentTargetIdx>=r.path.length)continue;
    let t=r.path[r.currentTargetIdx],spd=(r.segmentSpeeds[r.currentTargetIdx-1]||SPRINT_SPEED_M*PPM)*spMult,d=p5.Vector.sub(t,createVector(r.p.x,r.p.y));
    if(d.mag()<=spd){r.p.x=t.x;r.p.y=t.y;r.currentTargetIdx++;}
    else{r.p.x+=d.normalize().x*spd;r.p.y+=d.y*spd;}
  }
  if(ballPos){
    if(currentPassIndex < passes.length){
      let pa=passes[currentPassIndex];
      let sr=getRunFor(pa.from);
      if(!sr || sr.currentTargetIdx > pa.throwPathIndex){
        if(pa.isGhost){
          currentPassIndex++;
        } else if(ballMoving){
          let d=p5.Vector.sub(pa.catchPos,ballPos);
          if(d.mag()<(BALL_SPEED_M*PPM*spMult)){
            ballPos.set(pa.catchPos.x,pa.catchPos.y);
            ballMoving=false;
            currentPassIndex++;
          } else {
            ballPos.add(d.normalize().mult(BALL_SPEED_M*PPM*spMult));
          }
        } else {
          ballMoving=true;
        }
      } else {
        ballPos.set(pa.from.x,pa.from.y);
      }
    } else {
      let finalHolder = currentBallHolder; 
      for (let i = passes.length - 1; i >= 0; i--) {
        if (!passes[i].isGhost) {
          finalHolder = passes[i].to;
          break;
        }
      }
      if (finalHolder) {
        ballPos.set(finalHolder.x, finalHolder.y);
      }
    }
  }
  if (ballPos && state !== "TV_VIEW") { let targetY = (height / 2) - ballPos.y; scrollY = constrain(targetY, minScroll, maxScroll); }
}