# 生活儀表板（第 1 階段）

## 部署
1. 在 Firebase 主控台建立專案，加入「網頁應用程式」，把設定貼進 firebase-config.js。
2. Authentication → 啟用 Google 登入。
3. 建立 Firestore 資料庫，把 firestore.rules 的內容貼到「規則」並發布。
4. 把整個資料夾上傳到 GitHub Pages，或用 Firebase Hosting 部署。
5. 到 Authentication → 設定 → 授權網域，加入你的網址（例如 帳號.github.io）。
6. 手機開啟網址後選「加入主畫面」。第一次要在連線狀態下開啟並登入。

更新檔案後若畫面沒變，把 sw.js 的 life-v1 改成 life-v2。
