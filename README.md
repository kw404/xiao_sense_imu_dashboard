# XIAO Sense IMU 監控儀表板

適用於 **Seeed Studio XIAO nRF52840 Sense 和 Sense Plus**，使用板載 LSM6DS3TR-C。桌面 Chrome 支援透過 BLE 藍牙或 USB 連線。網頁顯示三軸加速度、估算速度，並可切換硬體量程及匯出 CSV。不需安裝網頁套件、後端或自訂 GitHub Actions 工作流程；量測資料只在瀏覽器處理，不上傳。

## 部署到 GitHub Pages

1. 解壓縮 ZIP，將 **`xiao-imu-dashboard` 資料夾裡的內容** 放到 GitHub repository 的 `main` 分支根目錄。不要把外層資料夾或 ZIP 本身上傳成單一檔案。GitHub 的 Code 頁應能直接看到 `index.html`。
2. 請保留根目錄的空白檔 `.nojekyll`，避免 Jekyll 處理靜態原始碼。如果在 Mac Finder 看不到它，按 **⌘ ⇧ .** 顯示隱藏檔；也可以在 GitHub 根目錄用 **Add file → Create new file** 建立 `.nojekyll`。
3. 在 GitHub 開啟 **Settings → Pages**。Source 選 **Deploy from a branch**，分支選 **main**，資料夾選 **/(root)**，再按 **Save**。部署完成後從此頁的 **Visit site** 開啟。若有 **Enforce HTTPS** 選項請啟用；硬體連線需要 HTTPS 或 localhost。
4. 在網頁按「模擬模式」就能先檢查兩張圖、切換量程和匯出 CSV，不需要插開發板。

[GitHub Pages 官方部署說明](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## 接上實體板

1. Arduino IDE 裝 **Seeed nRF52 Boards（非 mbed；此版以 1.1.13 驗證編譯）**，依硬體選 **Seeed XIAO nRF52840 Sense** 或 **Seeed XIAO nRF52840 Sense Plus**。用 USB 資料線連接，開啟 `firmware/XIAO_IMU/XIAO_IMU.ino` 並上傳一次。兩款板共用同一份 .ino 與網頁，Bluefruit 和 Wire 已隨開發板套件提供；不需額外安裝函式庫。[Seeed 開發板設定](https://wiki.seeedstudio.com/XIAO_BLE/)
2. 用桌面 Chrome 開啟 GitHub Pages 的 HTTPS 網址。**藍牙**：開啟 Mac 藍牙，讓板子用 USB 電源或電池供電，按「連線藍牙」，在 Chrome 裝置清單選 **XIAO IMU**。不用先到 macOS 藍牙設定配對。**USB**：接 USB 資料線，關閉 Arduino 序列監控視窗，按「連線 USB」選序列埠。連線後把板子靜置約 1.3 秒。
3. 設定所需量程後按「套用量程」，等畫面顯示裝置已確認。之後改量程不需重刷。板子斷電重啟後回到 ±4 g／±500 °/s。

加速度圖顯示本體三軸，含重力基準（板子平放靜止時 Z 約 +9.81 m/s²）；速度圖顯示扣除重力後積分的估算值，Z 軸向上，XY 不代表地理方向。速度適合觀察短時間變化；平穩等速滑行可能被自動歸零判為靜止，可關閉該選項，但積分誤差仍會累積。

## 如果找不到藍牙裝置

- 確認板子有供電、已燒錄此包附的新版韌體，並讓板子靠近電腦。先關閉其他已連到這塊板子的網頁或 BLE App，再按一次「連線藍牙」。
- Mac 如提示藍牙權限，請允許 Chrome 使用藍牙。請直接用桌面 Chrome 開啟網址，不要在 Safari 或 App 的內嵌預覽操作。
- 藍牙裝置名稱是 XIAO IMU；一次只用一個網頁操控。開發板未要求 BLE 配對，附近使用相容程式的裝置也可能連線；請在你控制的環境使用。

## 在電腦上先試跑

在解壓縮後的資料夾內執行 `python3 -m http.server 8000 --bind 127.0.0.1`，再用 Chrome／Edge 開啟 `http://localhost:8000/`。若已安裝 Node.js，可執行 `node tests/estimator.cjs` 與 `node tests/ble-packet.cjs`，檢查量程轉換、速度估算及 BLE 資料格式。
