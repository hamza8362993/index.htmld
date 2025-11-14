<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <title>Neo Dino Run</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      background: #111827;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      color: #e5e7eb;
    }
    .wrap {
      text-align: center;
      width: 100%;
      max-width: 960px;
      padding: 16px;
    }
    h1 {
      font-size: 24px;
      margin-bottom: 4px;
    }
    .subtitle {
      font-size: 13px;
      opacity: .75;
      margin-bottom: 12px;
    }
    canvas {
      width: 100%;
      max-width: 960px;
      background: #f9fafb;
      border-radius: 14px;
      box-shadow: 0 18px 45px rgba(0,0,0,0.45);
      display: block;
      margin: 0 auto;
    }
    .hint {
      margin-top: 8px;
      font-size: 12px;
      opacity: .7;
    }
    @media (max-width: 600px) {
      h1 { font-size: 20px; }
      .subtitle { font-size: 12px; }
    }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>Neo Dino Run 🦖</h1>
    <div class="subtitle">ESPACE / ↑ / TAP pour sauter · ↓ pour s’accroupir</div>
    <canvas id="game" width="960" height="260"></canvas>
    <div class="hint">Quand tu perds : ESPACE pour rejouer · La vitesse augmente en continu</div>
  </div>

  <script>
    const canvas = document.getElementById("game");
    const ctx = canvas.getContext("2d");

    const WORLD = {
      width: canvas.width,
      height: canvas.height,
      groundY: 210
    };

    const GRAVITY = 0.7;
    const JUMP_FORCE = 13;

    let dino, obstacles, clouds, speed, score, hiScore, gameOver, frame, ducking;

    function initGame() {
      dino = {
        x: 70,
        y: WORLD.groundY - 46,
        w: 44,
        h: 46,
        vy: 0,
        onGround: true,
        legTick: 0
      };
      obstacles = [];
      clouds = [];
      speed = 7;
      score = 0;
      frame = 0;
      gameOver = false;
      ducking = false;
    }

    hiScore = 0;
    initGame();

    function spawnObstacle() {
      const type = Math.random();
      if (type < 0.7) {
        // cactus simple / triple
        const count = Math.random() < 0.5 ? 1 : 3;
        const baseW = 18;
        const w = baseW * count + (count - 1) * 4;
        const h = 40 + Math.random() * 18;
        obstacles.push({
          kind: "cactus",
          x: WORLD.width + 40,
          y: WORLD.groundY - h,
          w,
          h
        });
      } else {
        // oiseau volant
        const h = 28;
        const yLevels = [WORLD.groundY - 80, WORLD.groundY - 120];
        obstacles.push({
          kind: "bird",
          x: WORLD.width + 40,
          y: yLevels[Math.floor(Math.random() * yLevels.length)],
          w: 46,
          h,
          wingTick: 0
        });
      }
    }

    function spawnCloud() {
      clouds.push({
        x: WORLD.width + Math.random() * 120,
        y: 40 + Math.random() * 60,
        speed: 1 + Math.random() * 0.8
      });
    }

    function jump() {
      if (gameOver) {
        initGame();
        return;
      }
      if (dino.onGround) {
        dino.vy = -JUMP_FORCE;
        dino.onGround = false;
      }
    }

    function setDuck(state) {
      ducking = state;
      if (ducking && dino.onGround) {
        dino.h = 30;
        dino.y = WORLD.groundY - dino.h;
      } else if (!ducking && dino.onGround) {
        dino.h = 46;
        dino.y = WORLD.groundY - dino.h;
      }
    }

    // Controls
    document.addEventListener("keydown", (e) => {
      if (e.code === "Space" || e.code === "ArrowUp") {
        e.preventDefault();
        jump();
      }
      if (e.code === "ArrowDown") {
        setDuck(true);
      }
    });
    document.addEventListener("keyup", (e) => {
      if (e.code === "ArrowDown") {
        setDuck(false);
      }
    });
    canvas.addEventListener("mousedown", jump);
    canvas.addEventListener("touchstart", (e) => { e.preventDefault(); jump(); });

    function update() {
      if (!gameOver) {
        frame++;
        score += 0.15;
        if (score > hiScore) hiScore = score;
        speed += 0.002;

        if (frame % 85 === 0) spawnObstacle();
        if (frame % 150 === 0) spawnCloud();

        // Clouds
        for (let i = clouds.length - 1; i >= 0; i--) {
          const c = clouds[i];
          c.x -= c.speed;
          if (c.x < -80) clouds.splice(i, 1);
        }

        // Dino physics
        dino.vy += GRAVITY;
        dino.y += dino.vy;
        if (dino.y + dino.h >= WORLD.groundY) {
          dino.y = WORLD.groundY - dino.h;
          dino.vy = 0;
          dino.onGround = true;
        }
        dino.legTick += 0.25;

        // Obstacles
        for (let i = obstacles.length - 1; i >= 0; i--) {
          const o = obstacles[i];
          o.x -= speed;
          if (o.kind === "bird") o.wingTick += 0.2;
          if (o.x + o.w < 0) {
            obstacles.splice(i, 1);
            continue;
          }
          // Collision
          if (
            dino.x < o.x + o.w &&
            dino.x + dino.w > o.x &&
            dino.y < o.y + o.h &&
            dino.y + dino.h > o.y
          ) {
            gameOver = true;
          }
        }
      }
      draw();
      requestAnimationFrame(update);
    }

    function drawGround() {
      ctx.strokeStyle = "#d4d4d4";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, WORLD.groundY);
      ctx.lineTo(WORLD.width, WORLD.groundY);
      ctx.stroke();

      ctx.strokeStyle = "#e5e5e5";
      ctx.lineWidth = 1;
      for (let x = 0; x < WORLD.width; x += 26) {
        ctx.beginPath();
        ctx.moveTo(x + (frame % 26), WORLD.groundY + 6);
        ctx.lineTo(x + 12 + (frame % 26), WORLD.groundY + 6);
        ctx.stroke();
      }
    }

    function drawCloud(c) {
      ctx.fillStyle = "#d1d5db";
      ctx.beginPath();
      ctx.arc(c.x, c.y, 14, 0, Math.PI * 2);
      ctx.arc(c.x + 16, c.y + 2, 12, 0, Math.PI * 2);
      ctx.arc(c.x - 14, c.y + 4, 10, 0, Math.PI * 2);
      ctx.fill();
    }

    function drawDino() {
      ctx.fillStyle = "#111827";
      const x = dino.x;
      const y = dino.y;
      const w = dino.w;
      const h = dino.h;

      // Corps
      ctx.fillRect(x, y + 10, w - 8, h - 10);
      // Tête
      ctx.fillRect(x + w - 20, y, 20, 18);
      // Œil
      ctx.fillStyle = "#f9fafb";
      ctx.fillRect(x + w - 10, y + 4, 4, 4);
      ctx.fillStyle = "#111827";
      ctx.fillRect(x + w - 9, y + 5, 2, 2);

      // Bras
      ctx.fillRect(x + 8, y + 18, 10, 4);

      // Queue
      ctx.fillRect(x, y + h - 12, 10, 4);
      ctx.fillRect(x - 4, y + h - 16, 8, 4);

      // Jambes animées
      const phase = Math.floor(dino.legTick) % 2;
      const legY = y + h - 6;
      ctx.fillRect(x + 6, legY, 8, 6);
      ctx.fillRect(x + 18, legY, 8, 6);
      if (phase === 0) {
        ctx.clearRect(x + 18, legY, 8, 3);
      } else {
        ctx.clearRect(x + 6, legY, 8, 3);
      }

      // Position accroupie : léger écrasement déjà géré par hauteur
    }

    function drawObstacle(o) {
      ctx.fillStyle = "#111827";
      if (o.kind === "cactus") {
        // cactus stylisé
        const baseX = o.x;
        const baseY = o.y + o.h;
        ctx.fillRect(baseX, o.y, 12, o.h);
        ctx.fillRect(baseX - 6, o.y + 14, 8, 4);
        ctx.fillRect(baseX + 10, o.y + 8, 8, 4);

        if (o.w > 30) {
          ctx.fillRect(baseX + 22, o.y + 4, 12, o.h - 6);
          ctx.fillRect(baseX + 20, o.y + 12, 8, 4);
        }
      } else {
        // oiseau
        const flap = Math.floor(o.wingTick) % 2;
        ctx.fillRect(o.x, o.y + 10, o.w, 10); // corps
        if (flap === 0) {
          ctx.fillRect(o.x + 6, o.y, 14, 8);   // ailes haut
        } else {
          ctx.fillRect(o.x + 6, o.y + 16, 14, 8); // ailes bas
        }
        ctx.fillRect(o.x + o.w - 6, o.y + 6, 6, 4); // tête
      }
    }

    function drawHUD() {
      ctx.fillStyle = "#374151";
      ctx.font = "14px system-ui";
      ctx.textAlign = "right";
      ctx.fillText("HI " + String(Math.floor(hiScore)).padStart(5, "0"), WORLD.width - 10, 24);
      ctx.fillText(String(Math.floor(score)).padStart(5, "0"), WORLD.width - 10, 44);
      ctx.textAlign = "left";
    }

    function drawGameOver() {
      ctx.fillStyle = "rgba(17,24,39,0.45)";
      ctx.fillRect(0, 0, WORLD.width, WORLD.height);
      ctx.fillStyle = "#111827";
      ctx.fillRect(WORLD.width/2 - 140, WORLD.height/2 - 50, 280, 96);
      ctx.strokeStyle = "#e5e7eb";
      ctx.lineWidth = 2;
      ctx.strokeRect(WORLD.width/2 - 140, WORLD.height/2 - 50, 280, 96);

      ctx.fillStyle = "#f9fafb";
      ctx.font = "20px system-ui";
      ctx.textAlign = "center";
      ctx.fillText("GAME OVER", WORLD.width/2, WORLD.height/2 - 14);
      ctx.font = "13px system-ui";
      ctx.fillText("ESPACE / TAP pour rejouer", WORLD.width/2, WORLD.height/2 + 16);
      ctx.textAlign = "left";
    }

    function draw() {
      ctx.clearRect(0, 0, WORLD.width, WORLD.height);

      // ciel
      ctx.fillStyle = "#f3f4f6";
      ctx.fillRect(0, 0, WORLD.width, WORLD.height);

      clouds.forEach(drawCloud);
      drawGround();
      obstacles.forEach(drawObstacle);
      drawDino();
      drawHUD();

      if (gameOver) drawGameOver();
    }

    update();
  </script>
</body>
</html>
