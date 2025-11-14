<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <title>Dino Ultra Run</title>
  <style>
    *{margin:0;padding:0;box-sizing:border-box;}
    body{
      background:#0f1115;
      display:flex;
      align-items:center;
      justify-content:center;
      height:100vh;
      font-family:system-ui;
      overflow:hidden;
      color:#fff;
    }
    canvas{
      border-radius:16px;
      box-shadow:0 0 40px rgba(0,0,0,.6);
      background:#fafafa;
    }
    .start{
      position:absolute;
      top:0;left:0;
      width:100%;height:100%;
      background:rgba(0,0,0,.65);
      display:flex;
      align-items:center;
      justify-content:center;
      flex-direction:column;
      backdrop-filter:blur(4px);
      font-size:26px;
      animation:fade .8s ease forwards;
      z-index:10;
    }
    @keyframes fade{from{opacity:0}to{opacity:1}}
  </style>
</head>
<body>
  <div class="start">
    <div style="font-size:42px;font-weight:700;margin-bottom:10px;">DINO ULTRA RUN 🦖</div>
    <div style="font-size:18px;opacity:.8;margin-bottom:28px;">Tap · Espace · ↑ pour jouer</div>
    <div style="font-size:14px;opacity:.6;">Développé pour toi — Version Pro</div>
  </div>

  <canvas id="game" width="960" height="280"></canvas>

<script>
const cvs=document.getElementById("game");
const c=cvs.getContext("2d");

const GROUND=220;
let speed=8, score=0, hiscore=0, over=false, frame=0;
let started=false;
let night=false;

let dino={
  x:80,
  y:GROUND-48,
  w:46,
  h:48,
  vy:0,
  onGround:true,
  runTick:0,
  duck:false
};

let clouds=[], obstacles=[], stars=[];

// ---------- UTILS ----------
function rand(a,b){return Math.random()*(b-a)+a}

function reset(){
  speed=8;
  score=0;
  over=false;
  frame=0;
  dino.y=GROUND-dino.h;
  dino.vy=0;
  dino.onGround=true;
  dino.runTick=0;
  dino.duck=false;
  clouds=[];
  obstacles=[];
  stars=[];
}

// ---------- SPAWN ----------
function spawnCloud(){
  clouds.push({
    x:cvs.width+rand(20,100),
    y:rand(20,80),
    speed:rand(0.5,1.5)
  });
}

function spawnStar(){
  stars.push({
    x:cvs.width+rand(0,200),
    y:rand(10,120),
    s:rand(1,3)
  });
}

function spawnObstacle(){
  let t=Math.random();
  if(t<0.65){
    // CACTUS
    let w=rand(24,42), h=rand(40,70);
    obstacles.push({
      x:cvs.width+40,
      y:GROUND-h,
      w:w,
      h:h,
      type:"cactus"
    });
  } else {
    // BIRD
    obstacles.push({
      x:cvs.width+40,
      y:rand(GROUND-120,GROUND-80),
      w:50,
      h:34,
      wing:0,
      type:"bird"
    });
  }
}

// ---------- DRAW ----------
function drawGround(){
  c.strokeStyle="#dcdcdc";
  c.lineWidth=2;
  c.beginPath();
  c.moveTo(0,GROUND);
  c.lineTo(cvs.width,GROUND);
  c.stroke();
}

function drawCloud(cl){
  c.fillStyle="#d9d9d9";
  c.beginPath();
  c.arc(cl.x, cl.y, 18, 0, Math.PI*2);
  c.arc(cl.x+22, cl.y+6, 16, 0, Math.PI*2);
  c.arc(cl.x-18, cl.y+4, 14, 0, Math.PI*2);
  c.fill();
}

function drawStar(s){
  c.fillStyle="#fff";
  c.fillRect(s.x, s.y, s.s, s.s);
}

function drawDino(){
  let x=dino.x, y=dino.y, w=dino.w, h=dino.h;

  // Corps
  c.fillStyle="#1c1f25";
  c.fillRect(x, y+10, w-10, h-10);

  // Tête
  c.fillRect(x+w-24, y, 24, 20);

  // Œil
  c.fillStyle="#fff";
  c.fillRect(x+w-12, y+6, 6, 6);
  c.fillStyle="#1c1f25";
  c.fillRect(x+w-11, y+7, 3, 3);

  // Queue
  c.fillStyle="#1c1f25";
  c.fillRect(x-5, y+h-14, 12, 4);
  c.fillRect(x-2, y+h-18, 8, 4);

  // Bras
  c.fillRect(x+12, y+20, 12, 4);

  // Jambes animées
  dino.runTick+=0.25;
  let phase=Math.floor(dino.runTick)%2;
  let legY=y+h-6;
  c.fillRect(x+8, legY, 10, 6);
  c.fillRect(x+22, legY, 10, 6);
  if(phase===0) c.clearRect(x+22, legY, 10, 3);
  else c.clearRect(x+8, legY, 10, 3);

  // Position accroupie
  if(dino.duck){
    c.fillStyle="#1c1f25";
    c.fillRect(x, y+22, w, 20);
  }
}

function drawObstacle(o){
  c.fillStyle="#1c1f25";
  if(o.type==="cactus"){
    c.fillRect(o.x, o.y, o.w, o.h);
  } else {
    // Bird
    o.wing+=0.15;
    let flap=Math.floor(o.wing)%2;
    c.fillRect(o.x, o.y+8, o.w, 10);
    if(flap===0) c.fillRect(o.x+12, o.y, 18, 8);
    else c.fillRect(o.x+12, o.y+16, 18, 8);
    c.fillRect(o.x+o.w-8, o.y+4, 8, 6);
  }
}

function drawHUD(){
  c.fillStyle="#111";
  c.font="16px system-ui";
  c.textAlign="right";
  c.fillText("HI "+String(Math.floor(hiscore)).padStart(5,"0"), cvs.width-10, 28);
  c.fillText(String(Math.floor(score)).padStart(5,"0"), cvs.width-10, 52);
  c.textAlign="left";
}

function gameOverScreen(){
  c.fillStyle="rgba(0,0,0,.55)";
  c.fillRect(0,0,cvs.width,cvs.height);

  c.fillStyle="#fff";
  c.font="32px system-ui";
  c.textAlign="center";
  c.fillText("GAME OVER", cvs.width/2, cvs.height/2-10);

  c.font="16px system-ui";
  c.fillText("Espace / Tap pour rejouer", cvs.width/2, cvs.height/2+24);
  c.textAlign="left";
}

// ---------- PHYSICS ----------
function update(){
  if(!started){
    requestAnimationFrame(update);
    return;
  }

  c.clearRect(0,0,cvs.width,cvs.height);

  frame++;
  speed+=0.002;
  score+=0.2;
  if(score>hiscore) hiscore=score;

  // Sky
  c.fillStyle = night ? "#1b1e26" : "#fafafa";
  c.fillRect(0,0,cvs.width,cvs.height);

  // Parallax (nuages / étoiles)
  if(night){
    if(frame%30===0) spawnStar();
    stars.forEach(s=>{s.x-=0.5; if(s.x<-5) stars.shift();});
    stars.forEach(drawStar);
  } else {
    if(frame%120===0) spawnCloud();
    clouds.forEach(cl=>{cl.x-=cl.speed; if(cl.x<-50) clouds.shift();});
    clouds.forEach(drawCloud);
  }

  drawGround();

  // SPAWN obstacles
  if(frame%75===0) spawnObstacle();

  // Obstacles update
  for(let i=obstacles.length-1;i>=0;i--){
    let o=obstacles[i];
    o.x-=speed;
    if(o.x+o.w<0) obstacles.splice(i,1);
    else{
      drawObstacle(o);
      // collision
      if(
        dino.x<o.x+o.w &&
        dino.x+dino.w>o.x &&
        dino.y<o.y+o.h &&
        dino.y+dino.h>o.y
      ){
        over=true;
      }
    }
  }

  // Dino physics
  dino.vy+=0.7;
  dino.y+=dino.vy;
  if(dino.y+dino.h>=GROUND){
    dino.y=GROUND-dino.h;
    dino.vy=0;
    dino.onGround=true;
  } else dino.onGround=false;

  drawDino();
  drawHUD();

  // NIGHT / DAY
  if(frame%1000===0) night=!night;

  if(over){
    gameOverScreen();
    return;
  }

  requestAnimationFrame(update);
}

// ---------- CONTROLS ----------
function jump(){
  if(over){reset();over=false;}
  if(!started){document.querySelector(".start").remove(); started=true;}
  if(dino.onGround){
    dino.vy=-14;
    dino.onGround=false;
  }
}

document.addEventListener("keydown",e=>{
  if(e.code==="Space"||e.code==="ArrowUp") jump();
  if(e.code==="ArrowDown") dino.duck=true;
});
document.addEventListener("keyup",e=>{
  if(e.code==="ArrowDown") dino.duck=false;
});
cvs.addEventListener("mousedown",jump);
cvs.addEventListener("touchstart",(e)=>{e.preventDefault();jump();});

update();
</script>
</body>
</html>
