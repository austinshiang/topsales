/**
 * 前端公開設定：GitHub Pages 是公開網站，這裡只能放「公開值」。
 * 安裝時只需修改 LIFF_ID 與 API_URL 兩項（見 安裝說明 第 4 步）。
 * 絕對不可放：Channel secret、任何密碼或金鑰。
 */
export const CONFIG = Object.freeze({
  APP_VERSION: '2.2.0',
  LIFF_ID: '2012975473-hQsBz2MR',          // LINE Developers → LIFF 分頁的 LIFF ID，例如 2001234567-AbCdEfGh
  API_URL: 'https://script.google.com/macros/s/AKfycbxKuQwJV-ybQ2YO_tCmAn8T3Q8bOdktpcAMUdYRVydO0D_5n90ct5_w6twgzd0TUQKN/exec',          // Apps Script 網頁應用程式網址，結尾為 /exec
  API_MODE: 'direct',             // direct：LIFF 直接呼叫 Apps Script（預設）｜gateway：經 Cloudflare 安全閘道（選用）
  LIFF_SDK_URL: 'https://static.line-scdn.net/liff/edge/2/sdk.js'
});

export const isConfigured = () => !/REPLACE_ME/.test(CONFIG.LIFF_ID + CONFIG.API_URL);
