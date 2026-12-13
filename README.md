# 喵獵場 Cat Hunt

給家貓玩的網頁捕獵遊戲原型（v0.1.1）。玩家是貓咪：螢幕上的老鼠會探索、停頓、奔跑、沿牆跑、躲到布下並探頭，被拍中就會翻身「被抓到」，等一下再出現。

**Play:** https://lucypigr.github.io/Cat-game/

![gameplay](docs/media/m01.1/game-tablet-landscape.jpg)

- 手機、平板、桌機，直向與橫向都會填滿畫面；旋轉不會重來，計時與捕獲數保留。
- 獵物大小：極小 6% / 小型 10% / 中型 15% / **大型 20%（預設）** / 特大 28%，或自訂 5–35%（身體長度占螢幕短邊，不含尾巴）。設定頁有即時預覽。
- 行為模式：注意力、自然、快速、躲藏、聲音探索。背景淺/深與標準/高對比，老鼠顏色自動對比或灰/棕/白/深。
- **貓咪反應測試**：短時間測試，自動記錄時間、拍擊、捕獲、首次拍擊時間，由飼主選擇觀察到的反應；紀錄只存在本機，可匯出 JSON。
- 停止：長按右上角「停止」約 1 秒（防貓爪誤觸），電腦可按 Esc。
- 請固定裝置、全程陪同；貓咪可隨時離開。結束後請用實體玩具讓貓咪真正抓到一次，再給點零食。
- 頁面只從自己的網域載入內容（Content-Security-Policy），沒有廣告、追蹤或第三方請求。

| 獵物大小比較 | 設定頁（桌機寬版） |
|---|---|
| ![sizes](docs/media/m01.1/size-comparison.jpg) | ![menu](docs/media/m01.1/menu-desktop.jpg) |

Demo video: [`docs/media/cat-hunt-demo.mp4`](docs/media/cat-hunt-demo.mp4) · more screenshots in [`docs/media/m01.1/`](docs/media/m01.1/)

Docs: [HANDOFF.md](HANDOFF.md) · [PLAN.md](PLAN.md) · [RESEARCH.md](RESEARCH.md) · [ASSET_CREDITS.md](ASSET_CREDITS.md) · [AGENTS.md](AGENTS.md)

```bash
npm ci && npm run dev      # develop
npm test && npm run test:e2e
node scripts/screenshots.mjs http://localhost:4173/Cat-game/ docs/media/m01.1   # docs screenshots
```
