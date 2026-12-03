# XIAO Sense IMU 監控儀表板

適用於 **Seeed Studio XIAO nRF52840 Sense** 板載 LSM6DS3TR-C。桌面 Chrome／Edge 透過 USB 序列埠連線。網頁顯示三軸加速度、估算速度，並可切換硬體量程及匯出 CSV。不需安裝網頁套件、後端或自訂 GitHub Actions 工作流程；量測資料只在瀏覽器處理，不上傳。

## 部署到 GitHub Pages

1. 解壓縮 ZIP，將 **`xiao-imu-dashboard` 資料夾裡的內容** 放到 GitHub repository 的 `main` 分支根目錄。不要把外層資料夾或 ZIP 本身上傳成單一檔案。GitHub 的 Code 頁應能直接看到 `index.html`。
2. 請保留根目錄的空白檔 `.nojekyll`，避免 Jekyll 處理靜態原始碼。如果在 Mac Finder 看不到它，按 **⌘ ⇧ .** 顯示隱藏檔；也可以在 GitHub 根目錄用 **Add file → Create new file** 建立 `.nojekyll`。
3. 在 GitHub 開啟 **Settings → Pages**。Source 選 **Deploy from a branch**，分支選 **main**，資料夾選 **/(root)**，再按 **Save**。部署完成後從此頁的 **Visit site** 開啟。若有 **Enforce HTTPS** 選項請啟用；硬體連線需要 HTTPS 或 localhost。
4. 在網頁按「模擬模式」就能先檢查兩張圖、切換量程和匯出 CSV，不需要插開發板。

[GitHub Pages 官方部署說明](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## 接上實體板

1. Arduino IDE 裝 **Seeed nRF52 Boards（非 mbed）**，選 **Seeed XIAO nRF52840 Sense**。用 USB 資料線連接，開啟 `firmware/XIAO_IMU/XIAO_IMU.ino` 並上傳一次。不需額外安裝 IMU 函式庫。[Seeed 開發板設定](https://wiki.seeedstudio.com/XIAO_BLE/)
2. 關掉 Arduino 序列監控視窗，用桌面 Chrome 或 Edge 開啟網站，按「連線 USB」並選開發板序列埠。連線後把板子靜置約 1.3 秒。
3. 設定所需量程後按「套用量程」，等畫面顯示裝置已確認。之後改量程不需重刷。板子斷電重啟後回到 ±4 g／±500 °/s。

加速度圖顯示本體三軸，含重力；速度圖顯示扣除重力後積分的估算值，Z 軸向上，XY 不代表地理方向。速度適合觀察短時間變化；平穩等速滑行可能被自動歸零判為靜止，可關閉該選項，但積分誤差仍會累積。

## 在電腦上先試跑

在解壓縮後的資料夾內執行 `python3 -m http.server 8000 --bind 127.0.0.1`，再用 Chrome／Edge 開啟 `http://localhost:8000/`。若已安裝 Node.js，可執行 `node tests/estimator.cjs` 檢查量程轉換與速度估算。
