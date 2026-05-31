const COLS = 10;
const ROWS = 20;
const BLOCK = 30;
const PREVIEW_BLOCK = 24;

const SHAPES = {
  I: [[1, 1, 1, 1]],
  J: [
    [1, 0, 0],
    [1, 1, 1],
  ],
  L: [
    [0, 0, 1],
    [1, 1, 1],
  ],
  O: [
    [1, 1],
    [1, 1],
  ],
  S: [
    [0, 1, 1],
    [1, 1, 0],
  ],
  T: [
    [0, 1, 0],
    [1, 1, 1],
  ],
  Z: [
    [1, 1, 0],
    [0, 1, 1],
  ],
};

const COLORS = {
  I: "#4bd9ff",
  J: "#5b7cff",
  L: "#ffad42",
  O: "#ffdf52",
  S: "#44e087",
  T: "#c77dff",
  Z: "#ff5f7e",
};

const DIFFICULTIES = {
  easy: { speed: 850, levelStep: 12 },
  normal: { speed: 700, levelStep: 10 },
  hard: { speed: 460, levelStep: 8 },
};

const SCORE_TABLE = [0, 100, 300, 500, 800];

const canvas = document.querySelector("#board");
const ctx = canvas.getContext("2d");
const nextCanvas = document.querySelector("#next");
const nextCtx = nextCanvas.getContext("2d");
const holdCanvas = document.querySelector("#hold");
const holdCtx = holdCanvas.getContext("2d");

const scoreEl = document.querySelector("#score");
const levelEl = document.querySelector("#level");
const linesEl = document.querySelector("#lines");
const bestEl = document.querySelector("#best");
const gameOverEl = document.querySelector("#gameOver");
const countdownEl = document.querySelector("#countdown");
const startBtn = document.querySelector("#startBtn");
const pauseBtn = document.querySelector("#pauseBtn");
const restartBtn = document.querySelector("#restartBtn");
const difficultyEl = document.querySelector("#difficulty");
const speedEl = document.querySelector("#speed");
const speedValueEl = document.querySelector("#speedValue");
const touchButtons = document.querySelectorAll(".touch-btn");

let board;
let current;
let next;
let hold = null;
let canHold = true;
let bag = [];
let score = 0;
let lines = 0;
let level = 1;
let best = Number(localStorage.getItem("tetris-best") || 0);
let dropCounter = 0;
let dropInterval = DIFFICULTIES.normal.speed;
let lastTime = 0;
let running = false;
let paused = false;
let over = false;
let clearFlash = [];
let touchRepeatTimer = null;

bestEl.textContent = best;

function createBoard() {
  return Array.from({ length: ROWS }, () => Array(COLS).fill(null));
}

function cloneShape(shape) {
  return shape.map((row) => [...row]);
}

function refillBag() {
  const pieces = Object.keys(SHAPES);
  for (let i = pieces.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [pieces[i], pieces[j]] = [pieces[j], pieces[i]];
  }
  bag.push(...pieces);
}

function takePieceType() {
  if (bag.length === 0) refillBag();
  return bag.shift();
}

function createPiece(type = takePieceType()) {
  const matrix = cloneShape(SHAPES[type]);
  return {
    type,
    matrix,
    x: Math.floor((COLS - matrix[0].length) / 2),
    y: -getTopPadding(matrix),
  };
}

function getTopPadding(matrix) {
  let rows = 0;
  for (const row of matrix) {
    if (row.some(Boolean)) break;
    rows += 1;
  }
  return rows;
}

function resetGame() {
  board = createBoard();
  bag = [];
  current = createPiece();
  next = createPiece();
  hold = null;
  canHold = true;
  score = 0;
  lines = 0;
  level = 1;
  dropCounter = 0;
  lastTime = 0;
  running = false;
  paused = false;
  over = false;
  clearFlash = [];
  gameOverEl.classList.add("hidden");
  pauseBtn.textContent = "暂停";
  applyDifficulty(false);
  updateStats();
  draw();
}

function applyDifficulty(resetSpeed = true) {
  const mode = difficultyEl.value;
  if (mode !== "custom") {
    dropInterval = DIFFICULTIES[mode].speed;
    speedEl.value = dropInterval;
  } else {
    dropInterval = Number(speedEl.value);
  }
  if (resetSpeed) dropCounter = 0;
  speedValueEl.textContent = `${dropInterval}ms`;
}

function computedInterval() {
  const speedUp = (level - 1) * 42;
  return Math.max(70, dropInterval - speedUp);
}

function updateStats() {
  scoreEl.textContent = score;
  levelEl.textContent = level;
  linesEl.textContent = lines;
  bestEl.textContent = best;
}

function collide(piece, offsetX = 0, offsetY = 0, matrix = piece.matrix) {
  for (let y = 0; y < matrix.length; y += 1) {
    for (let x = 0; x < matrix[y].length; x += 1) {
      if (!matrix[y][x]) continue;
      const nx = piece.x + x + offsetX;
      const ny = piece.y + y + offsetY;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function merge(piece) {
  piece.matrix.forEach((row, y) => {
    row.forEach((value, x) => {
      if (!value) return;
      const by = piece.y + y;
      const bx = piece.x + x;
      if (by >= 0) board[by][bx] = piece.type;
    });
  });
}

function rotateMatrix(matrix) {
  const result = Array.from({ length: matrix[0].length }, () => Array(matrix.length).fill(0));
  for (let y = 0; y < matrix.length; y += 1) {
    for (let x = 0; x < matrix[y].length; x += 1) {
      result[x][matrix.length - 1 - y] = matrix[y][x];
    }
  }
  return result;
}

function rotateCurrent() {
  if (!running || paused || over) return;
  if (current.type === "O") return;

  const rotated = rotateMatrix(current.matrix);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(current, kick, 0, rotated)) {
      current.x += kick;
      current.matrix = rotated;
      draw();
      return;
    }
  }
}

function moveCurrent(dir) {
  if (!running || paused || over) return;
  if (!collide(current, dir, 0)) {
    current.x += dir;
    draw();
  }
}

function softDrop() {
  if (!running || paused || over) return;
  if (!collide(current, 0, 1)) {
    current.y += 1;
    score += 1;
    dropCounter = 0;
  } else {
    lockPiece();
  }
  updateStats();
  draw();
}

function hardDrop() {
  if (!running || paused || over) return;
  let distance = 0;
  while (!collide(current, 0, 1)) {
    current.y += 1;
    distance += 1;
  }
  score += distance * 2;
  lockPiece();
  updateStats();
  draw();
}

function holdCurrent() {
  if (!running || paused || over || !canHold) return;
  const oldType = current.type;
  if (hold) {
    current = createPiece(hold);
    hold = oldType;
  } else {
    hold = oldType;
    current = next;
    next = createPiece();
  }
  canHold = false;
  if (collide(current)) endGame();
  draw();
}

function runControlAction(action) {
  switch (action) {
    case "left":
      moveCurrent(-1);
      break;
    case "right":
      moveCurrent(1);
      break;
    case "down":
      softDrop();
      break;
    case "rotate":
      rotateCurrent();
      break;
    case "hardDrop":
      hardDrop();
      break;
    case "hold":
      holdCurrent();
      break;
    case "pause":
      togglePause();
      break;
    default:
      break;
  }
}

function lockPiece() {
  merge(current);
  clearLines();
  current = next;
  next = createPiece();
  canHold = true;
  if (collide(current)) endGame();
}

function clearLines() {
  const fullRows = [];
  board.forEach((row, index) => {
    if (row.every(Boolean)) fullRows.push(index);
  });
  if (fullRows.length === 0) return;

  clearFlash = fullRows;
  fullRows.forEach((rowIndex) => {
    board.splice(rowIndex, 1);
    board.unshift(Array(COLS).fill(null));
  });

  const cleared = fullRows.length;
  lines += cleared;
  level = Math.floor(lines / levelStep()) + 1;
  score += SCORE_TABLE[cleared] * level;
  if (score > best) {
    best = score;
    localStorage.setItem("tetris-best", String(best));
  }
  updateStats();

  window.setTimeout(() => {
    clearFlash = [];
    draw();
  }, 120);
}

function levelStep() {
  const mode = difficultyEl.value;
  return mode === "custom" ? 10 : DIFFICULTIES[mode].levelStep;
}

function endGame() {
  over = true;
  running = false;
  paused = false;
  gameOverEl.classList.remove("hidden");
  startBtn.textContent = "开始";
  pauseBtn.textContent = "暂停";
  if (score > best) {
    best = score;
    localStorage.setItem("tetris-best", String(best));
    updateStats();
  }
}

function togglePause() {
  if (!running || over) return;
  paused = !paused;
  pauseBtn.textContent = paused ? "继续" : "暂停";
  lastTime = performance.now();
  if (!paused) requestAnimationFrame(update);
  draw();
}

async function startGame() {
  if (over) resetGame();
  if (running && paused) {
    togglePause();
    return;
  }
  if (running) return;

  running = true;
  paused = false;
  startBtn.textContent = "进行中";
  pauseBtn.textContent = "暂停";
  await runCountdown();
  if (!running || paused || over) return;
  lastTime = performance.now();
  requestAnimationFrame(update);
}

function restartGame() {
  resetGame();
  startGame();
}

function runCountdown() {
  return new Promise((resolve) => {
    const values = ["3", "2", "1", "GO"];
    let index = 0;
    countdownEl.classList.remove("hidden");

    const tick = () => {
      countdownEl.textContent = values[index];
      countdownEl.style.animation = "none";
      countdownEl.offsetHeight;
      countdownEl.style.animation = "";
      index += 1;
      if (index < values.length) {
        window.setTimeout(tick, 520);
      } else {
        countdownEl.classList.add("hidden");
        resolve();
      }
    };

    tick();
  });
}

function update(time = 0) {
  if (!running || paused || over) return;
  const delta = time - lastTime;
  lastTime = time;
  dropCounter += delta;

  if (dropCounter >= computedInterval()) {
    if (!collide(current, 0, 1)) {
      current.y += 1;
    } else {
      lockPiece();
    }
    dropCounter = 0;
  }

  draw();
  requestAnimationFrame(update);
}

function drawCell(context, x, y, size, color, alpha = 1) {
  context.save();
  context.globalAlpha = alpha;
  const px = x * size;
  const py = y * size;
  const radius = Math.max(4, size * 0.16);
  context.fillStyle = color;
  roundedRect(context, px + 1, py + 1, size - 2, size - 2, radius);
  context.fill();
  context.fillStyle = "rgba(255, 255, 255, 0.24)";
  roundedRect(context, px + 4, py + 4, size - 8, Math.max(3, size * 0.18), radius / 2);
  context.fill();
  context.strokeStyle = "rgba(0, 0, 0, 0.26)";
  context.lineWidth = 2;
  roundedRect(context, px + 1, py + 1, size - 2, size - 2, radius);
  context.stroke();
  context.restore();
}

function roundedRect(context, x, y, width, height, radius) {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.lineTo(x + width - radius, y);
  context.quadraticCurveTo(x + width, y, x + width, y + radius);
  context.lineTo(x + width, y + height - radius);
  context.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  context.lineTo(x + radius, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - radius);
  context.lineTo(x, y + radius);
  context.quadraticCurveTo(x, y, x + radius, y);
  context.closePath();
}

function drawGrid() {
  ctx.fillStyle = "#0d0f14";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.045)";
  ctx.lineWidth = 1;
  for (let x = 1; x < COLS; x += 1) {
    ctx.beginPath();
    ctx.moveTo(x * BLOCK + 0.5, 0);
    ctx.lineTo(x * BLOCK + 0.5, canvas.height);
    ctx.stroke();
  }
  for (let y = 1; y < ROWS; y += 1) {
    ctx.beginPath();
    ctx.moveTo(0, y * BLOCK + 0.5);
    ctx.lineTo(canvas.width, y * BLOCK + 0.5);
    ctx.stroke();
  }
}

function ghostPiece() {
  const ghost = {
    ...current,
    matrix: current.matrix,
  };
  while (!collide(ghost, 0, 1)) ghost.y += 1;
  return ghost;
}

function drawPiece(piece, context = ctx, size = BLOCK, alpha = 1, offsetX = 0, offsetY = 0) {
  piece.matrix.forEach((row, y) => {
    row.forEach((value, x) => {
      if (!value) return;
      const drawY = piece.y + y + offsetY;
      if (drawY < 0) return;
      drawCell(context, piece.x + x + offsetX, drawY, size, COLORS[piece.type], alpha);
    });
  });
}

function drawBoardCells() {
  board.forEach((row, y) => {
    row.forEach((type, x) => {
      if (!type) return;
      const flashing = clearFlash.includes(y);
      drawCell(ctx, x, y, BLOCK, flashing ? "#ffffff" : COLORS[type], flashing ? 0.88 : 1);
    });
  });
}

function drawPreview(context, type) {
  context.clearRect(0, 0, context.canvas.width, context.canvas.height);
  context.fillStyle = "rgba(13, 15, 20, 0.68)";
  context.fillRect(0, 0, context.canvas.width, context.canvas.height);
  if (!type) return;

  const matrix = SHAPES[type];
  const width = matrix[0].length * PREVIEW_BLOCK;
  const height = matrix.length * PREVIEW_BLOCK;
  const startX = Math.floor((context.canvas.width - width) / 2 / PREVIEW_BLOCK);
  const startY = Math.floor((context.canvas.height - height) / 2 / PREVIEW_BLOCK);
  drawPiece({ type, matrix, x: startX, y: startY }, context, PREVIEW_BLOCK);
}

function drawPausedOverlay() {
  if (!paused || over) return;
  ctx.save();
  ctx.fillStyle = "rgba(13, 15, 20, 0.68)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#f7f2e8";
  ctx.font = "900 42px 'Noto Sans SC', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("已暂停", canvas.width / 2, canvas.height / 2);
  ctx.restore();
}

function draw() {
  drawGrid();
  drawBoardCells();
  if (current && !over) {
    drawPiece(ghostPiece(), ctx, BLOCK, 0.2);
    drawPiece(current);
  }
  drawPausedOverlay();
  drawPreview(nextCtx, next?.type);
  drawPreview(holdCtx, hold);
}

document.addEventListener("keydown", (event) => {
  const keys = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " ", "Spacebar"];
  if (keys.includes(event.key)) event.preventDefault();

  if (event.key === "Enter" && over) {
    restartGame();
    return;
  }
  if (event.key.toLowerCase() === "p") {
    togglePause();
    return;
  }
  if (event.key.toLowerCase() === "c") {
    holdCurrent();
    return;
  }

  switch (event.key) {
    case "ArrowLeft":
      moveCurrent(-1);
      break;
    case "ArrowRight":
      moveCurrent(1);
      break;
    case "ArrowDown":
      softDrop();
      break;
    case "ArrowUp":
      rotateCurrent();
      break;
    case " ":
    case "Spacebar":
      hardDrop();
      break;
    default:
      break;
  }
});

startBtn.addEventListener("click", startGame);
pauseBtn.addEventListener("click", togglePause);
restartBtn.addEventListener("click", restartGame);
gameOverEl.addEventListener("click", restartGame);

touchButtons.forEach((button) => {
  const action = button.dataset.action;

  button.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    button.setPointerCapture?.(event.pointerId);
    button.classList.add("is-pressed");
    runControlAction(action);

    if (action === "down" || action === "left" || action === "right") {
      window.clearInterval(touchRepeatTimer);
      touchRepeatTimer = window.setInterval(() => runControlAction(action), action === "down" ? 75 : 110);
    }
  });

  const stopTouchAction = () => {
    button.classList.remove("is-pressed");
    window.clearInterval(touchRepeatTimer);
    touchRepeatTimer = null;
  };

  button.addEventListener("pointerup", stopTouchAction);
  button.addEventListener("pointercancel", stopTouchAction);
  button.addEventListener("pointerleave", stopTouchAction);
});

difficultyEl.addEventListener("change", () => {
  const custom = difficultyEl.value === "custom";
  speedEl.disabled = !custom;
  applyDifficulty();
});

speedEl.addEventListener("input", () => {
  difficultyEl.value = "custom";
  speedEl.disabled = false;
  applyDifficulty();
});

speedEl.disabled = true;
resetGame();
