/// <reference path="../src/card-sdk.d.ts" />


interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
}


const W = CardSDK.gfx.width;
const H = CardSDK.gfx.height;


let px = W / 2;
let py = H / 2;
let score = 0;
let bestScore = 0;
let spawnTimer = 0;
let gameOver = false;
let bullets: Bullet[] = [];


function resetGame(seed?: string) {
  CardSDK.rng.setSeed(seed ?? Date.now());
  px = W / 2;
  py = H / 2;
  score = 0;
  spawnTimer = 0;
  gameOver = false;
  bullets = [];
  CardSDK.audio.playSynth({ wave: 'triangle', freqStart: 300, freqEnd: 600, durationSec: 0.15 });
}


CardSDK.registerGame({
  async onInit() {
    const saved = await CardSDK.storage.load<number>('best_score');
    if (typeof saved === 'number') bestScore = saved;


    // 开启黄金档 CRT + 暗角后处理滤镜
    CardSDK.shader.setPostProcess([
      { effect: 'crt' },
      { effect: 'vignette' },
    ]);
    resetGame('VNES-2026');
  },


  onUpdate(dt: number) {
    if (gameOver) {
      if (CardSDK.input.isJustPressed('A') || CardSDK.input.getPointer().isJustPressed) {
        resetGame();
      }
      return;
    }


    score += dt * 10;


    // 兼容键盘/手柄方向轴 与 触屏/鼠标点击跟随
    const axis = CardSDK.input.getAxis();
    const ptr = CardSDK.input.getPointer();
    const speed = 185;
    if (axis.x !== 0 || axis.y !== 0) {
      px += axis.x * speed * dt;
      py += axis.y * speed * dt;
    } else if (ptr.isDown) {
      px += (ptr.x - px) * Math.min(1, dt * 10);
      py += (ptr.y - py) * Math.min(1, dt * 10);
    }
    px = Math.max(12, Math.min(W - 12, px));
    py = Math.max(12, Math.min(H - 12, py));


    // 随机生成弹幕
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnTimer = Math.max(0.12, 0.55 - score * 0.0012);
      const fromLeft = CardSDK.rng.chance(0.5);
      const bx = fromLeft ? -10 : W + 10;
      const by = CardSDK.rng.int(20, H - 20);
      const angle = Math.atan2(py - by, px - bx) + (CardSDK.rng.float() - 0.5) * 0.4;
      const spd = CardSDK.rng.int(90, 175);
      bullets.push({
        x: bx,
        y: by,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        r: CardSDK.rng.int(4, 7),
        color: CardSDK.rng.pick(['#f43f5e', '#fb923c', '#facc15', '#c084fc']),
      });
    }


    // 更新弹幕与碰撞检测
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.x < -30 || b.x > W + 30 || b.y < -30 || b.y > H + 30) {
        bullets.splice(i, 1);
        continue;
      }
      if (Math.hypot(b.x - px, b.y - py) < b.r + 6) {
        gameOver = true;
        CardSDK.audio.playSynth({ wave: 'noise', freqStart: 200, durationSec: 0.35, volume: 0.6 });
        if (Math.floor(score) > bestScore) {
          bestScore = Math.floor(score);
          void CardSDK.storage.save('best_score', bestScore);
        }
        break;
      }
    }
  },


  onRender() {
    CardSDK.gfx.clear('#090d16');
    CardSDK.gfx.setBlendMode('add');


    // 玩家飞船（发光矩形+核心）
    CardSDK.gfx.fillCircle(px, py, 10, '#38bdf8', 0.35);
    CardSDK.gfx.fillCircle(px, py, 6, '#e0f2fe', 1);


    // 弹幕
    for (const b of bullets) {
      CardSDK.gfx.fillCircle(b.x, b.y, b.r + 3, b.color, 0.25);
      CardSDK.gfx.fillCircle(b.x, b.y, b.r, b.color, 1);
    }


    CardSDK.gfx.setBlendMode('normal');
    CardSDK.gfx.drawText(`SCORE: ${Math.floor(score)}   BEST: ${bestScore}`, 14, 12, {
      size: 14,
      color: '#f8fafc',
      outlineColor: '#000000',
      outlineWidth: 2,
    });
    CardSDK.gfx.drawText(`FPS: ${CardSDK.env.fps}`, W - 14, 12, {
      size: 12,
      color: '#94a3b8',
      align: 'right',
    });


    if (gameOver) {
      CardSDK.gfx.fillRect(0, 0, W, H, '#000000', 0.55);
      CardSDK.gfx.drawText('GAME OVER', W / 2, H / 2 - 22, {
        size: 32,
        color: '#f43f5e',
        align: 'center',
        baseline: 'middle',
      });
      CardSDK.gfx.drawText('按 A 键或点击屏幕重新开始', W / 2, H / 2 + 18, {
        size: 14,
        color: '#e2e8f0',
        align: 'center',
        baseline: 'middle',
      });
    }
  },
});