# 喵獵場 Cat Hunt

給家貓玩的網頁捕獵遊戲原型（v0.1.0）。玩家是貓咪：螢幕上的老鼠會探索、停頓、奔跑、沿牆跑、躲到布下，被拍中就會翻身「被抓到」，等一下再出現。

**Play:** https://lucypigr.github.io/Cat-game/

![gameplay](docs/media/play-light.jpg)

- 飼主設定：時間（1/3/5/10/15 分）、速度、大小、數量、淺/深色背景、聲音與音量、試聽
- 停止：長按右上角「停止」約 1 秒（防貓爪誤觸），電腦可按 Esc
- 請固定裝置、全程陪同；貓咪可隨時離開。結束後請用實體玩具讓貓咪真正抓到一次，再給點零食。

Demo video: [`docs/media/cat-hunt-demo.mp4`](docs/media/cat-hunt-demo.mp4)

Docs: [PLAN.md](PLAN.md) · [RESEARCH.md](RESEARCH.md) · [ASSET_CREDITS.md](ASSET_CREDITS.md) · [AGENTS.md](AGENTS.md)

```bash
npm ci && npm run dev      # develop
npm test && npm run test:e2e
```
