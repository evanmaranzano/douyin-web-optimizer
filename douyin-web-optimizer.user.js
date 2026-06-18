// ==UserScript==
// @name         抖音网页版优化
// @description  保留抖音原始颜色；自动福袋/红包；进入直播间默认隐藏底部送礼物栏；修复关注页直播列表折叠；优化权限、外链、定时器、路由监听、快捷键和镜像范围
// @namespace    https://github.com/evanmaranzano/douyin-web-optimizer
// @author       Howie
// @license      MIT
// @version      0.0.1
// @match        https://www.douyin.com/*
// @match        https://live.douyin.com/*
// @run-at       document-end
// @grant        GM_setValue
// @grant        GM_getValue
// @noframes
// @updateURL    https://raw.githubusercontent.com/evanmaranzano/douyin-web-optimizer/main/douyin-web-optimizer.user.js
// @downloadURL  https://raw.githubusercontent.com/evanmaranzano/douyin-web-optimizer/main/douyin-web-optimizer.user.js
// @homepageURL  https://github.com/evanmaranzano/douyin-web-optimizer
// @supportURL   https://github.com/evanmaranzano/douyin-web-optimizer/issues
// ==/UserScript==

/* eslint-env browser, es2021 */
/* global GM_setValue, GM_getValue */
/* eslint-disable no-console */

(() => {
  "use strict";

  /*****************************************************************
   * 抖音网页版优化
   *
   * 保留：
   * - 自动福袋 / 红包逻辑
   * - 进入直播间默认隐藏底部送礼物 / 支付栏
   * - 礼物 / 系统提示过滤
   * - 自动清晰度
   * - 网页全屏快捷键
   * - 视频镜像快捷键
   * - 关注页直播排序
   *
   * 修复：
   * - 修复关注页直播列表被压扁 / 折叠
   * - 修复直播间底部送礼物 / 支付栏隐藏不稳定
   *
   * 移除 / 优化：
   * - 移除全黑主题覆盖
   * - 移除 howler 依赖
   * - 移除外部 HTTP 空音频保活
   * - 移除无用权限
   * - 不依赖 jQuery，避免 eslint no-undef `$`
   * - 缩小脚本作用域
   * - 使用 history 路由监听代替 URL 轮询
   *****************************************************************/

  const CONFIG_KEY = "douyin_web_optimizer_howie_config_001";

  const DEFAULT_CONFIG = {
    autoLucky: true,
    hidePayment: true,
    giftFilter: true,
    autoQuality: true,
    liveSort: true,
    log: true,
    redPacketRetry: 3, // 红包点击重试次数
    redPacketSensitivity: "medium", // 红包识别敏感度: low, medium, high
    redPacketDebug: false, // 红包调试日志
  };

  const state = {
    config: loadConfig(),
    currentUrl: location.href,
    initialized: false,
    routeWatcherStarted: false,
    routeScheduleCheck: null,
    routeChangeTimeout: null,
    timers: [],
    originalPushState: null,
    originalReplaceState: null,
    mirroredVideo: null,
    originalVideoTransform: "",
    originalVideoWebkitTransform: "",
    liveSortDone: false,
    liveOriginalHtml: "",
    lastLiveIndex: 0,
    deleteCount: 0,
    isLogged: true,
    redWaitUntil: 0,
    luckyWaitUntil: 0,
    lastClickAt: 0,
    preferredLiveIds: [],
    secondaryLiveIds: [],
    redPacketStats: {
      attempts: 0,
      successes: 0,
      lastAttemptAt: 0,
    },
    qualitySettled: false,
  };

  const SELECTORS = {
    paymentAreas: [
      "#BottomLayout",
      "div.aqK_4_5U",
      'div[data-e2e="bottom-layout"]',
      'div[data-e2e="live-bottom-layout"]',
      '#_douyin_live_scroll_container_ div[class*="BottomLayout"]',
      '#_douyin_live_scroll_container_ div[class*="bottomLayout"]',
      'div[data-e2e="living-container"] div[class*="BottomLayout"]',
      'div[data-e2e="living-container"] div[class*="bottomLayout"]',
    ].join(", "),

    video: [
      "#PlayerLayout > div > div > div > div > video",
      "#sliderVideo video",
      "#_douyin_live_scroll_container_ video",
      'div[data-e2e="living-container"] video',
      "video",
    ],

    pageFullscreenIcons: [
      "#sliderVideo xg-icon.xgplayer-page-full-screen > div.xgplayer-icon",
      "xg-controls xg-icon > div > div:nth-child(2)",
      'div[data-e2e="living-container"] xg-icon > div > div',
    ],

    chatItems: [
      "div.webcast-chatroom___item.webcast-chatroom___enter-done:not([data-dy-processed])",
      "xg-danmu > div:not([data-dy-processed])",
      "pace-island > div > div.pZzS8QUV > div > div.Ij9il8sm > div > div > div:not([data-dy-processed])",
    ].join(", "),

    liveQualityCurrent:
      '#_douyin_live_scroll_container_ xg-controls div[data-e2e="quality"]',
    liveQualityOptions:
      '#_douyin_live_scroll_container_ xg-controls div[data-e2e="quality-selector"] > div',
    liveQualityButton:
      '#_douyin_live_scroll_container_ xg-controls div[data-e2e="quality"]',

    videoQualityCurrent:
      "xg-controls xg-icon.xgplayer-playclarity-setting > div > div.btn",
    videoQualityOptions:
      "xg-controls xg-icon.xgplayer-playclarity-setting > div > div.virtual > div",
    videoQualityButton:
      "xg-controls xg-icon.xgplayer-playclarity-setting > div > div.btn",

    continuePlayButton:
      "body > div > div > div > div.elw1KV8O > div.JL05k7eS.OG51D9OO",

    loginPanelTitle: "#login-pannel > div.login-pannel__header > div",

    redPacketDialog: "#short_touch_land_redpacket_land",
    redPacketSuccessButton:
      "div > div.Le1F9H3f.wzo_eGOx > div.xXBYooJe.MsPOwasn > div",
    redPacketTryButton:
      "div > div.Le1F9H3f.wzo_eGOx > div.n_SHjkN2.LQcnZAyL > div > div.LyXHvflO.cNg0AbVM",

    luckyDialog: "#lottery_close_cotainer",
    luckyCloseButtons: "div > div > div.YnybGvCL, div > div > div.hJ3SHYaQ",

    shortTouchItems: "#ShortTouchLayout > div > div > div > div > div",
  };

  const GIFT_NOISE_KEYWORDS = [
    "送出",
    "送给",
    "为主播加了",
    "想听",
    "刚刚升级至",
    "成为在线观众TOP",
    "推荐直播给",
    "成功冠名了",
    "恭喜主播成功点亮了",
  ];

  // 画质优先级：数值越高优先级越高
  // 直播：原画 > 蓝光 > 超清 > 高清 > 标清
  // 视频：超清2K > 高清1080P > 高清720P > 标清540P
  const QUALITY_PRIORITY = [
    { keyword: "原画", score: 100 },
    { keyword: "蓝光", score: 90 },
    { keyword: "2K", score: 85 },
    { keyword: "超清", score: 80 },
    { keyword: "1080", score: 75 },
    { keyword: "高清", score: 60 },
    { keyword: "720", score: 55 },
    { keyword: "标清", score: 40 },
    { keyword: "540", score: 35 },
    { keyword: "流畅", score: 20 },
    { keyword: "360", score: 15 },
    { keyword: "自动", score: 0 },
  ];

  // 日志样式常量，避免重复创建
  const STYLE_MAP = {
    red: "color:#dc2626;font-weight:bold",
    green: "color:#16a34a;font-weight:bold",
    yellow: "color:#ca8a04;font-weight:bold",
    blue: "color:#2563eb;font-weight:bold",
    magenta: "color:#c026d3;font-weight:bold",
    cyan: "color:#0891b2;font-weight:bold",
    white: "color:#4b5563",
    gray: "color:#6b7280",
  };

  start();

  function start() {
    onReady(() => {
      setTimeout(() => {
        log("magenta", "=== 抖音优化脚本启动 ===");
        installCoreStyle();
        installRouteWatcher();
        installHotkey();
        initializeScript();
      }, 1200);
    });

    window.addEventListener("beforeunload", () => {
      cleanupModules();
      restoreRouteWatcher();
    });
  }

  /*****************************************************************
   * 基础工具
   *****************************************************************/

  function onReady(callback) {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", callback, { once: true });
    } else {
      callback();
    }
  }

  function qs(selector, root = document) {
    try {
      return root.querySelector(selector);
    } catch (error) {
      log("red", "无效选择器：", selector, error);
      return null;
    }
  }

  function qsa(selector, root = document) {
    try {
      return Array.from(root.querySelectorAll(selector));
    } catch (error) {
      log("red", "无效选择器：", selector, error);
      return [];
    }
  }

  function textOf(node) {
    return (node && node.textContent ? node.textContent : "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function htmlTextOf(node) {
    if (!node) return "";
    return `${node.textContent || ""} ${node.innerHTML || ""}`;
  }

  function log(color, ...args) {
    if (!state.config.log) return;

    // 红包调试日志控制
    if (color === "magenta" && !state.config.redPacketDebug) return;

    console.log(
      "%c[Douyin Optimizer]",
      STYLE_MAP[color] || STYLE_MAP.gray,
      ...args,
    );
  }

  function setTimer(callback, delay, name) {
    const id = window.setInterval(callback, delay);
    state.timers.push({ id, name });
    return id;
  }

  function clearTimer(id) {
    window.clearInterval(id);
    state.timers = state.timers.filter((item) => item.id !== id);
  }

  function clearAllTimers() {
    state.timers.forEach((item) => window.clearInterval(item.id));
    state.timers = [];
  }

  function addStyle(id, css) {
    removeStyle(id);

    const style = document.createElement("style");
    style.id = id;
    style.textContent = css;
    document.documentElement.appendChild(style);

    return style;
  }

  function removeStyle(id) {
    const node = document.getElementById(id);
    if (node) node.remove();
  }

  function clickNode(node, reason) {
    if (!node) return false;

    log("cyan", reason || "点击元素", node);
    node.click();
    return true;
  }

  function clickAll(selector, root, reason, filter) {
    const nodes = qsa(selector, root);
    let clicked = 0;

    nodes.forEach((node) => {
      if (filter && !filter(node)) return;
      if (clickNode(node, reason)) clicked += 1;
    });

    return clicked;
  }

  function isEditableTarget(target) {
    if (!target) return false;

    const tagName = target.tagName ? target.tagName.toLowerCase() : "";

    return (
      target.isContentEditable ||
      tagName === "input" ||
      tagName === "textarea" ||
      tagName === "select"
    );
  }

  function timestampToDatetime(timestamp) {
    const date = new Date(timestamp);
    const pad = (num) => String(num).padStart(2, "0");

    return [
      date.getFullYear(),
      "-",
      pad(date.getMonth() + 1),
      "-",
      pad(date.getDate()),
      " ",
      pad(date.getHours()),
      ":",
      pad(date.getMinutes()),
      ":",
      pad(date.getSeconds()),
    ].join("");
  }

  /*****************************************************************
   * 配置
   *****************************************************************/

  function loadConfig() {
    const saved = GM_getValue(CONFIG_KEY, {});

    const config = {
      ...DEFAULT_CONFIG,
      ...(saved && typeof saved === "object" ? saved : {}),

      // 0.0.1 默认恢复原版体验：直播间自动隐藏底部送礼物 / 支付栏。
      // 如果用户后续按 = 或 * 手动切换，则尊重保存值。
      hidePayment:
        saved && Object.prototype.hasOwnProperty.call(saved, "hidePayment")
          ? saved.hidePayment
          : true,
    };

    // 验证配置值
    if (typeof config.redPacketRetry !== "number" || config.redPacketRetry < 1 || config.redPacketRetry > 10) {
      config.redPacketRetry = DEFAULT_CONFIG.redPacketRetry;
    }

    if (!["low", "medium", "high"].includes(config.redPacketSensitivity)) {
      config.redPacketSensitivity = DEFAULT_CONFIG.redPacketSensitivity;
    }

    return config;
  }

  function saveConfig() {
    GM_setValue(CONFIG_KEY, state.config);
  }

  function setConfig(key, value) {
    state.config[key] = value;
    saveConfig();
  }

  function toggleConfig(key) {
    setConfig(key, !state.config[key]);
    return state.config[key];
  }

  /*****************************************************************
   * 基础样式：不改原色，只做功能辅助
   *****************************************************************/

  function installCoreStyle() {
    addStyle(
      "dy-opt-core-style",
      `
      /* 原色模式：不覆盖抖音主题色、背景色和文字色 */
      .dy-opt-hidden {
        display: none !important;
      }

      .dy-opt-sorted-live-list {
        max-height: 90vh !important;
        overflow-y: auto !important;
        overflow-x: hidden !important;
        box-sizing: border-box !important;
      }
    `,
    );
  }

  function applyPaymentStyle() {
    removeStyle("dy-opt-payhide-style");

    if (!state.config.hidePayment || !isLivePage()) {
      log("green", "底部送礼物 / 支付栏：显示");
      return;
    }

    addStyle(
      "dy-opt-payhide-style",
      `
      ${SELECTORS.paymentAreas} {
        display: none !important;
      }
    `,
    );

    hidePaymentFallback();

    log("red", "直播间底部送礼物 / 支付栏：隐藏");
  }

  const PAYMENT_KEYWORDS = ["送礼物", "礼物", "抖币", "充值", "粉丝团"];

  // 支付栏扫描范围（不再扫描 body，避免全量 DOM 遍历引发 forced layout）
  const PAYMENT_ROOT_SELECTORS = [
    "#_douyin_live_scroll_container_",
    'div[data-e2e="living-container"]',
  ];

  function hidePaymentFallback() {
    if (!state.config.hidePayment || !isLivePage()) return;

    // 精确选择器直接隐藏（性能开销小）
    qsa(SELECTORS.paymentAreas).forEach((node) => {
      node.style.setProperty("display", "none", "important");
    });

    // 只对已知容器做一次扫描 + 启动 MutationObserver 监听后续新增
    PAYMENT_ROOT_SELECTORS.forEach((rootSelector) => {
      const root = qs(rootSelector);
      if (!root) return;

      // 首次扫描：仅对直接子节点做关键字匹配
      scanPaymentNodes(root);

      // 启动 observer 监听子树新增节点
      startPaymentObserver(root);
    });
  }

  function scanPaymentNodes(root) {
    qsa("div", root).forEach((node) => {
      tryHidePaymentBar(node);
    });
  }

  function tryHidePaymentBar(node) {
    if (!node || node.dataset.dyPaymentChecked === "1") return;

    const text = textOf(node);
    if (!text) return;

    if (!PAYMENT_KEYWORDS.some((keyword) => text.includes(keyword))) return;

    node.dataset.dyPaymentChecked = "1";

    const rect = node.getBoundingClientRect();

    const nearBottom =
      rect.bottom > window.innerHeight - 220 &&
      rect.top > window.innerHeight - 280;

    const looksLikeBottomBar =
      rect.width > 240 && rect.height > 24 && rect.height < 180;

    if (nearBottom && looksLikeBottomBar) {
      node.style.setProperty("display", "none", "important");
    }
  }

  function startPaymentObserver(root) {
    // 每个 root 只挂一个 observer，避免重复
    if (root._dyPaymentObserver) return;

    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        mutation.addedNodes.forEach((node) => {
          if (node.nodeType !== Node.ELEMENT_NODE) return;
          // 直接检测新增节点本身 + 其子节点
          tryHidePaymentBar(node);
          qsa("div", node).forEach(tryHidePaymentBar);
        });
      });
    });

    observer.observe(root, { childList: true, subtree: true });
    root._dyPaymentObserver = observer;
  }

  function stopPaymentObservers() {
    PAYMENT_ROOT_SELECTORS.forEach((rootSelector) => {
      const root = qs(rootSelector);
      if (!root || !root._dyPaymentObserver) return;

      root._dyPaymentObserver.disconnect();
      delete root._dyPaymentObserver;
    });
  }

  /*****************************************************************
   * 快捷键
   *****************************************************************/

  function installHotkey() {
    document.removeEventListener("keydown", handleKeydown, false);
    document.addEventListener("keydown", handleKeydown, false);
  }

  function handleKeydown(event) {
    if (isEditableTarget(event.target)) return;

    if (event.key === "-") {
      event.preventDefault();
      pageFullscreen();
      return;
    }

    if (event.key === "=" || event.key === "*") {
      event.preventDefault();
      const enabled = toggleConfig("hidePayment");
      applyPaymentStyle();
      log(
        enabled ? "red" : "green",
        enabled
          ? "已隐藏直播间底部送礼物 / 支付栏"
          : "已显示直播间底部送礼物 / 支付栏",
      );
      return;
    }

    if (event.key === "/") {
      event.preventDefault();
      toggleVideoMirror();
      return;
    }

    if (event.code === "Numpad9") {
      event.preventDefault();
      const enabled = toggleConfig("autoLucky");
      log(
        enabled ? "green" : "yellow",
        enabled ? "自动福袋/红包：开启" : "自动福袋/红包：关闭",
      );
    }

    // Numpad8: 切换红包识别敏感度
    if (event.code === "Numpad8") {
      event.preventDefault();
      const sensitivityLevels = ["low", "medium", "high"];
      const currentIndex = sensitivityLevels.indexOf(state.config.redPacketSensitivity);
      const nextIndex = (currentIndex + 1) % sensitivityLevels.length;
      const newSensitivity = sensitivityLevels[nextIndex];
      
      setConfig("redPacketSensitivity", newSensitivity);
      log(
        "magenta",
        `红包识别敏感度：${newSensitivity}`,
      );
    }

    // Numpad7: 切换红包调试日志
    if (event.code === "Numpad7") {
      event.preventDefault();
      const debugEnabled = toggleConfig("redPacketDebug");
      log(
        debugEnabled ? "magenta" : "gray",
        debugEnabled ? "红包调试日志：开启" : "红包调试日志：关闭",
      );
    }

    // Numpad6: 显示红包点击统计
    if (event.code === "Numpad6") {
      event.preventDefault();
      const stats = state.redPacketStats;
      const successRate = stats.attempts > 0 ? (stats.successes / stats.attempts * 100).toFixed(1) : "0.0";
      log(
        "blue",
        `红包点击统计：${stats.attempts}次尝试，${stats.successes}次成功，成功率${successRate}%`,
      );
    }

    // Numpad5: 重置红包配置
    if (event.code === "Numpad5") {
      event.preventDefault();
      setConfig("redPacketRetry", DEFAULT_CONFIG.redPacketRetry);
      setConfig("redPacketSensitivity", DEFAULT_CONFIG.redPacketSensitivity);
      setConfig("redPacketDebug", DEFAULT_CONFIG.redPacketDebug);
      log(
        "green",
        "红包配置已重置为默认值",
      );
    }
  }

  function pageFullscreen() {
    let clicked = false;

    SELECTORS.pageFullscreenIcons.some((selector) => {
      return qsa(selector).some((node) => {
        const parentText = textOf(node.parentElement || node);
        const directSelector = selector.includes("page-full-screen");
        const hasText = parentText.includes("网页全屏");

        if (!directSelector && !hasText) return false;

        clicked = clickNode(node, "触发网页全屏");
        return clicked;
      });
    });

    if (!clicked) {
      log("yellow", "未找到网页全屏按钮");
    }
  }

  function findPlayerVideo() {
    for (const selector of SELECTORS.video) {
      const node = qs(selector);
      if (node) return node;
    }

    return null;
  }

  function toggleVideoMirror() {
    const video = findPlayerVideo();

    if (!video) {
      log("yellow", "未找到视频元素");
      return;
    }

    if (state.mirroredVideo && state.mirroredVideo !== video) {
      restoreMirroredVideo();
    }

    if (state.mirroredVideo === video) {
      restoreMirroredVideo();
      log("green", "关闭当前视频镜像");
      return;
    }

    state.originalVideoTransform = video.style.transform || "";
    state.originalVideoWebkitTransform = video.style.webkitTransform || "";

    video.style.transform =
      `${state.originalVideoTransform} rotateY(180deg)`.trim();
    video.style.webkitTransform =
      `${state.originalVideoWebkitTransform} rotateY(180deg)`.trim();

    state.mirroredVideo = video;

    log("red", "开启当前视频镜像");
  }

  function restoreMirroredVideo() {
    if (!state.mirroredVideo) return;

    state.mirroredVideo.style.transform = state.originalVideoTransform || "";
    state.mirroredVideo.style.webkitTransform =
      state.originalVideoWebkitTransform || "";

    state.mirroredVideo = null;
    state.originalVideoTransform = "";
    state.originalVideoWebkitTransform = "";
  }

  /*****************************************************************
   * SPA 路由监听
   *****************************************************************/

  function installRouteWatcher() {
    if (state.routeWatcherStarted) return;

    state.routeWatcherStarted = true;
    state.currentUrl = location.href;
    state.originalPushState = history.pushState;
    state.originalReplaceState = history.replaceState;

    state.routeScheduleCheck = () => {
      setTimeout(checkUrlChange, 120);
    };

    history.pushState = function patchedPushState(...args) {
      const result = state.originalPushState.apply(history, args);
      state.routeScheduleCheck();
      return result;
    };

    history.replaceState = function patchedReplaceState(...args) {
      const result = state.originalReplaceState.apply(history, args);
      state.routeScheduleCheck();
      return result;
    };

    window.addEventListener("popstate", state.routeScheduleCheck);

    log("green", "URL 监听启动成功：history + popstate");
  }

  function restoreRouteWatcher() {
    if (!state.routeWatcherStarted) return;

    if (state.originalPushState) history.pushState = state.originalPushState;
    if (state.originalReplaceState)
      history.replaceState = state.originalReplaceState;
    if (state.routeScheduleCheck) {
      window.removeEventListener("popstate", state.routeScheduleCheck);
    }

    state.routeWatcherStarted = false;
    state.routeScheduleCheck = null;
  }

  function checkUrlChange() {
    if (location.href === state.currentUrl) return;

    log("blue", "检测到 URL 变化：", state.currentUrl, " -> ", location.href);

    state.currentUrl = location.href;

    if (state.routeChangeTimeout) {
      clearTimeout(state.routeChangeTimeout);
    }

    state.routeChangeTimeout = setTimeout(() => {
      state.routeChangeTimeout = null;
      cleanupModules();
      initializeScript();
    }, 800);
  }

  /*****************************************************************
   * 初始化与清理
   *****************************************************************/

  function initializeScript() {
    if (state.initialized) return;

    state.initialized = true;

    log("green", "开始初始化脚本：", location.href);

    preparePreferredLiveIds();
    applyPaymentStyle();

    if (state.config.hidePayment) {
      let paymentHideAttempts = 0;

      const paymentHideTimer = setTimer(
        () => {
          if (!state.initialized) {
            clearTimer(paymentHideTimer);
            return;
          }

          paymentHideAttempts += 1;
          applyPaymentStyle();

          if (paymentHideAttempts >= 20) {
            clearTimer(paymentHideTimer);
          }
        },
        1000,
        "paymentHide",
      );
    }

    if (state.config.liveSort && location.href.includes("douyin.com/follow")) {
      setupFollowLivePage();
    }

    if (state.config.giftFilter) {
      setupGiftFilter();
    }

    if (state.config.autoQuality) {
      setupAutoQuality();
    }

    if (isLivePage()) {
      setupLuckyAutomation();
    }

    log("green", "脚本初始化完成");
  }

  function cleanupModules() {
    clearAllTimers();

    if (state.routeChangeTimeout) {
      clearTimeout(state.routeChangeTimeout);
      state.routeChangeTimeout = null;
    }

    stopPaymentObservers();

    removeStyle("dy-opt-live-style");
    removeStyle("dy-opt-payhide-style");

    restoreMirroredVideo();

    state.initialized = false;
    state.liveSortDone = false;
    state.liveOriginalHtml = "";
    state.lastLiveIndex = 0;
    state.deleteCount = 0;
    state.isLogged = true;
    state.redWaitUntil = 0;
    state.luckyWaitUntil = 0;
    state.qualitySettled = false;
    // lastClickAt 不重置：跨路由保持节流，防止刷新后重复点击入口

    // 重置红包统计（可选，保留跨页面统计）
    // state.redPacketStats = { attempts: 0, successes: 0, lastAttemptAt: 0 };

    document.removeEventListener("keydown", handleKeydown, false);
    installHotkey();
  }

  function isLivePage() {
    return (
      location.hostname === "live.douyin.com" ||
      location.href.includes("live.douyin.com/") ||
      Boolean(qs("#_douyin_live_scroll_container_")) ||
      Boolean(qs('div[data-e2e="living-container"]'))
    );
  }

  /*****************************************************************
   * 关注页直播排序
   *****************************************************************/

  function preparePreferredLiveIds() {
    const defaultPrimary = [];
    const defaultSecondary = [];

    // 旧 key 迁移（第一次运行）
    const oldPrimary = GM_getValue("zz", []);
    const oldSecondary = GM_getValue("zzb", []);
    if (oldPrimary.length || oldSecondary.length) {
      GM_setValue("douyin_opt_preferred_live_ids", oldPrimary);
      GM_setValue("douyin_opt_secondary_live_ids", oldSecondary);
      GM_setValue("zz", null); // 清理旧 key
      GM_setValue("zzb", null);
    }

    // 读取新 key
    const savedPrimary = GM_getValue("douyin_opt_preferred_live_ids", []);
    const savedSecondary = GM_getValue("douyin_opt_secondary_live_ids", []);

    let primary = normalizeKeywordList(savedPrimary);
    let secondary = normalizeKeywordList(savedSecondary);

    primary = uniqueArray(primary.concat(normalizeKeywordList(defaultPrimary)));
    secondary = uniqueArray(
      secondary.concat(normalizeKeywordList(defaultSecondary)),
    );

    secondary = secondary.filter((item) => !primary.includes(item));

    GM_setValue("douyin_opt_preferred_live_ids", primary);
    GM_setValue("douyin_opt_secondary_live_ids", secondary);

    state.preferredLiveIds = primary;
    state.secondaryLiveIds = secondary;
  }

  function normalizeKeywordList(list) {
    if (!Array.isArray(list)) return [];

    return list
      .filter((item) => item && item !== "null")
      .map((item) => String(item).trim().toLowerCase())
      .filter((item) => item && item.length < 40);
  }

  function uniqueArray(list) {
    return Array.from(new Set(list));
  }

  function setupFollowLivePage() {
    addStyle(
      "dy-opt-live-style",
      `
      .semi-avatar-additionalBorder {
        border: none !important;
      }

      .QecmPpxX .RUVTDzAp,
      ._dJyrFnU .gsOyYJvT,
      .semi-avatar-circle {
        border-radius: 0% !important;
      }

      .Jt6LO5RK .qOwBZHet .trexWhDY,
      .yP48EXrf .NvKO9tgN .jnhlhsXZ,
      .QecmPpxX .RUVTDzAp,
      ._dJyrFnU .gsOyYJvT,
      .MqFz1fuL .YI8dpeaX,
      .semi-avatar-animated {
        animation: none !important;
      }

      .Jt6LO5RK .qOwBZHet .y5X4PaKT,
      .Jt6LO5RK .qOwBZHet .o4w20gFP,
      div.XcEg0PrM,
      div.Lo8QPz5R,
      div.QecmPpxX.TrKWAgc9 > svg,
      div.QecmPpxX.TrKWAgc9 > div.X0v0tibw,
      div.QecmPpxX.TrKWAgc9 > div.XQ9v_nAP,
      ul > li > a > div > svg,
      ul > li > a > div > div.WDUuX4lo,
      ul > li > a > div > div.SDfWCx4A,
      #douyin-right-container > div.parent-route-container.route-scroll-container > div > div > div > div.eHY_F2xy.rc3osMc2,
      div[class="iLXEZpcn Wza3QO3S"],
      div.zhL4qBq2,
      .yP48EXrf .NvKO9tgN .Pj8z3gc4,
      div.WQmhtggS,
      div[data-e2e="recommend-guide-mask"],
      div.WDUuX4lo,
      div.SDfWCx4A,
      #douyin-right-container > div.jRsgdw_0 > div > div.Cts4MhxF > ul > li > div > div.frvzAIi8 > a > div > span > div > span:nth-child(2),
      #douyin-right-container > div.jRsgdw_0 > div > div.Cts4MhxF > ul > li > div > div.frvzAIi8 > a > div > span > div > span:nth-child(3) {
        display: none !important;
      }
    `,
    );

    const timer = setTimer(liveSort, 500, "liveSort");
    log("blue", "启动直播排序定时器：", timer);
  }

  function findLiveList() {
    const fixedSelector =
      "#douyin-right-container > div > div > div > div > div > ul";
    const fixedNode = qs(fixedSelector);

    if (fixedNode && fixedNode.children.length > 0) {
      return fixedNode;
    }

    const lists = qsa("#douyin-right-container ul");
    return lists.find((list) => qsa(":scope > li", list).length > 0) || null;
  }

  function liveSort() {
    const liveList = findLiveList();

    hideFollowPageNoise();

    if (!liveList) return;

    if (state.liveSortDone || liveList.dataset.dySorted === "1") return;

    const items = qsa(":scope > li", liveList);

    if (items.length <= 0) {
      if (state.liveOriginalHtml) {
        const container = qs("#douyin-right-container");
        if (container) container.innerHTML = state.liveOriginalHtml;
      }
      return;
    }

    log("blue", "当前直播个数：", items.length);

    const primary = [];
    const secondary = [];
    const gift = [];
    const red = [];
    const other = [];
    const processedHrefKeys = new Set();

    items.forEach((item) => {
      const link = qs("a[href]", item);
      const href = link ? link.getAttribute("href") || "" : "";

      if (!href) {
        other.push(item);
        return;
      }

      const idMatch = href.match(/https?:\/\/[^/]+\/(\d+)/);
      const hrefKey = idMatch ? idMatch[1] : href;

      if (processedHrefKeys.has(hrefKey)) {
        item.style.display = "none";
        return;
      }

      processedHrefKeys.add(hrefKey);

      const itemHtmlText = htmlTextOf(item);
      const hasGift = itemHtmlText.includes("福袋");
      const hasRed = itemHtmlText.includes("红包");

      if (state.preferredLiveIds.some((id) => id && href.includes(id))) {
        if (hasGift || hasRed) {
          primary.unshift(item);
        } else {
          primary.push(item);
        }
        return;
      }

      if (state.secondaryLiveIds.some((id) => id && href.includes(id))) {
        if (hasGift || hasRed) {
          secondary.unshift(item);
        } else {
          secondary.push(item);
        }
        return;
      }

      if (hasGift) {
        gift.push(item);
        return;
      }

      if (hasRed) {
        red.push(item);
        return;
      }

      other.push(item);
    });

    const sorted = primary.concat(secondary, gift, red, other);

    if (!sorted.length) return;

    const fragment = document.createDocumentFragment();

    sorted.forEach((item) => {
      item.dataset.dyProcessed = "1";

      // 关键修复：不再强制修改 li / a / div 的定位和高度。
      // 原先的 position:absolute + height:36px 会导致关注页直播列表折叠。
      item.style.display = "";

      fragment.appendChild(item);
    });

    liveList.replaceChildren(fragment);
    liveList.dataset.dySorted = "1";
    liveList.classList.add("dy-opt-sorted-live-list");

    const container = qs("#douyin-right-container");
    if (container) state.liveOriginalHtml = container.innerHTML;

    state.liveSortDone = true;
    state.lastLiveIndex = 1;

    log("blue", "直播列表已按关注 / 福袋 / 红包重排");

    const liveSortTimer = state.timers.find((item) => item.name === "liveSort");
    if (liveSortTimer) clearTimer(liveSortTimer.id);
  }

  function hideFollowPageNoise() {
    qsa("#douyin-right-container li:not([data-dy-noise-checked])").forEach(
      (item) => {
        item.dataset.dyNoiseChecked = "1";

        if (textOf(item).includes("个作品未看")) {
          item.style.display = "none";
          log("blue", "隐藏作品未看");
        }
      },
    );

    qsa("#douyin-right-container div:not([data-dy-noise-checked])").forEach(
      (item) => {
        item.dataset.dyNoiseChecked = "1";

        if (textOf(item).includes("精选关注人")) {
          item.style.display = "none";
          log("blue", "隐藏精选关注人");
        }
      },
    );

    if (state.deleteCount < 1) {
      qsa(
        "#douyin-right-container > div.jRsgdw_0 > div > div.Cts4MhxF",
      ).forEach((container) => {
        Array.from(container.children).forEach((child) => {
          if (child.dataset.dyNonLiveChecked === "1") return;
          if (child.tagName.toLowerCase() === "ul") return;

          child.dataset.dyNonLiveChecked = "1";
          child.style.display = "none";
          state.deleteCount += 1;

          log("blue", "隐藏非直播模块");
        });
      });
    }
  }

  /*****************************************************************
   * 礼物 / 系统提示过滤
   *****************************************************************/

  function setupGiftFilter() {
    const timer = setTimer(filterGift, 1000, "giftFilter");
    filterGift();
    log("blue", "启动礼物过滤定时器：", timer);
  }

  function filterGift() {
    qsa(SELECTORS.chatItems).forEach((item) => {
      item.dataset.dyProcessed = "1";

      const content = textOf(item);
      if (!content) return;

      if (GIFT_NOISE_KEYWORDS.some((keyword) => content.includes(keyword))) {
        item.style.display = "none";
        log("white", "隐藏礼物 / 系统提示：", content);
      }
    });
  }

  /*****************************************************************
   * 自动清晰度
   *****************************************************************/

  function setupAutoQuality() {
    state.qualitySettled = false;
    let attempts = 0;
    const maxAttempts = 60;

    const timer = setTimer(
      () => {
        attempts += 1;

        const done = isLivePage()
          ? trySelectBestQuality(
              SELECTORS.liveQualityCurrent,
              SELECTORS.liveQualityOptions,
              SELECTORS.liveQualityButton,
            )
          : trySelectBestQuality(
              SELECTORS.videoQualityCurrent,
              SELECTORS.videoQualityOptions,
              SELECTORS.videoQualityButton,
            );

        if (done) {
          state.qualitySettled = true;
          clearTimer(timer);
        } else if (attempts >= maxAttempts) {
          log("yellow", "自动清晰度：超过最大尝试次数，停止");
          clearTimer(timer);
        }
      },
      1000,
      "autoQuality",
    );

    log("blue", "启动自动清晰度定时器：", timer);
  }

  function getQualityScore(text) {
    const lower = text.toLowerCase();
    for (const item of QUALITY_PRIORITY) {
      if (lower.includes(item.keyword.toLowerCase())) {
        return item.score;
      }
    }
    return -1;
  }

  function isQualityLocked(text) {
    return (
      text.includes("登录即享") ||
      text.includes("开通") ||
      text.includes("付费") ||
      text.includes("VIP") ||
      text.includes("会员")
    );
  }

  function trySelectBestQuality(currentSelector, optionSelector, buttonSelector) {
    // 先尝试点击画质按钮打开菜单（部分场景需要手动展开）
    const button = qs(buttonSelector);
    const optionsContainer = qs(optionSelector);

    if (!optionsContainer && button) {
      button.click();
      return false;
    }

    const current = textOf(qs(currentSelector));
    const options = qsa(optionSelector)
      .map((node) => ({
        node,
        text: textOf(node),
      }))
      .filter((item) => item.text);

    if (!options.length) return false;

    const usable = options
      .filter((item) => !isQualityLocked(item.text))
      .map((item) => ({
        ...item,
        score: getQualityScore(item.text),
      }))
      .sort((a, b) => b.score - a.score);

    if (!usable.length) return false;

    const best = usable[0];

    log("white", "当前清晰度 ", current || "未知", " 最高可选 ", best.text);

    if (current && best.text.includes(current)) {
      return true;
    }

    best.node.click();
    log("green", "已切换到最高画质：", best.text);
    return true;
  }

  /*****************************************************************
   * 自动福袋 / 红包
   *****************************************************************/

  function setupLuckyAutomation() {
    const timer = setTimer(autoLuckyTick, 1000, "autoLucky");
    log("blue", "启动红包福袋定时器：", timer);
  }

  function autoLuckyTick() {
    if (!state.config.autoLucky) return;

    const now = Date.now();
    const currentTime = new Date(now).toLocaleString();

    // 性能监控
    const startTime = performance.now();

    handleContinuePlay(now, currentTime);
    handleLoginPanel(currentTime);

    if (!state.isLogged) return;

    handleRedPacket(now, currentTime);

    const foundLuckyDialog = handleLuckyDialog(now, currentTime);

    // 红包弹窗已打开则跳过入口点击，避免无意义重复
    const redPacketDialogOpen = Boolean(qs(SELECTORS.redPacketDialog));

    if (!foundLuckyDialog && !redPacketDialogOpen) {
      handleShortTouchEntry(now, currentTime);
    }

    // 性能监控：记录执行时间
    const executionTime = performance.now() - startTime;
    if (executionTime > 100) { // 如果执行时间超过100ms，记录警告
      log("yellow", `autoLuckyTick执行时间过长：${executionTime.toFixed(2)}ms`);
    }
  }

  function handleContinuePlay(now, currentTime) {
    qsa(SELECTORS.continuePlayButton).forEach((button) => {
      if (!textOf(button).includes("继续播放")) return;

      log("green", "点击继续播放 ", textOf(button), currentTime);

      button.click();
      state.lastClickAt = now;
    });
  }

  function handleLoginPanel(currentTime) {
    const panels = qsa(SELECTORS.loginPanelTitle);

    if (!panels.length) {
      state.isLogged = true;
      return;
    }

    panels.forEach((panel) => {
      if (textOf(panel).includes("登录即可抢红包")) {
        log("yellow", "未登录，暂停红包 / 福袋自动操作 ", currentTime);
        state.isLogged = false;
      } else {
        state.isLogged = true;
      }
    });
  }

  function handleRedPacket(now, currentTime) {
    qsa(SELECTORS.redPacketDialog).forEach((dialog) => {
      const content = textOf(dialog);

      if (content.includes("一键送出")) {
        log("green", "抢到红包 ", currentTime);

        clickAll(
          SELECTORS.redPacketSuccessButton,
          dialog,
          "红包成功后点击确认 / 关闭",
        );

        return;
      }

      if (!content.includes("下次抓住")) {
        const waitSeconds = parseChineseCountdownSeconds(content);

        if (waitSeconds > 0) {
          log("blue", "红包等待 ", waitSeconds, " 秒", currentTime);
          state.redWaitUntil = now + waitSeconds * 1000 - 1000;
          log("blue", "至", timestampToDatetime(state.redWaitUntil));
          return;
        }

        log("yellow", "尝试抢红包 ", currentTime);

        clickAll(SELECTORS.redPacketTryButton, dialog, "点击红包尝试按钮");

        return;
      }

      log("red", "没抢到红包 ", currentTime);

      clickAll(
        SELECTORS.redPacketSuccessButton,
        dialog,
        "红包未中后点击确认 / 关闭",
      );
    });
  }

  function handleLuckyDialog(now, currentTime) {
    let found = false;

    qsa(SELECTORS.luckyDialog).forEach((dialog) => {
      found = true;
      dialog.dataset.dyProcessed = "1";

      const content = textOf(dialog);

      if (content.includes("没抽中福袋")) {
        log("red", "没抽中福袋 ", currentTime);

        clickAll('div[role="button"]', dialog, "点击知道了", (button) => {
          return (
            content.includes("知道了") || textOf(button).includes("知道了")
          );
        });

        state.lastClickAt = now;
        return;
      }

      if (
        now <= state.lastClickAt + 200 ||
        now <= state.luckyWaitUntil + 2000
      ) {
        return;
      }

      state.luckyWaitUntil = now;

      const waitSeconds = parseColonCountdownSeconds(content);
      if (waitSeconds > 0) {
        log("blue", "福袋等待 ", waitSeconds, " 秒", currentTime);
        state.luckyWaitUntil = now + waitSeconds * 1000 - 1000;
        log("blue", "至", timestampToDatetime(state.luckyWaitUntil));
      }

      if (content.includes("已参与")) {
        clickLastTinyCloseButton(
          dialog,
          "已参与，点击关闭按钮",
          content,
          currentTime,
        );
        state.lastClickAt = now;
        return;
      }

      if (
        content.includes("倒计时") ||
        content.includes("加载中") ||
        content.includes("一键发评论参与福袋")
      ) {
        let canAuto = 0;

        qsa('div[role="button"]', dialog).forEach((button) => {
          if (content.includes("一键发评论参与福袋")) {
            log("cyan", "点击发评论参与福袋 ", content);
            button.click();

            state.lastClickAt = now;
            canAuto = 1;
          }

          if (content.includes("已参与")) {
            canAuto = 2;
          }
        });

        if (canAuto === 0) {
          log("yellow", "该福袋需要消费，不自动领取");
        }

        return;
      }

      if (content.includes("恭喜你")) {
        log("green", content, " ", currentTime);
        clickLastTinyCloseButton(
          dialog,
          "已中奖，点击关闭按钮",
          content,
          currentTime,
        );
        state.lastClickAt = now;
        return;
      }

      if (!content.includes("加入") && !content.includes("提升")) {
        log("yellow", content, " ", currentTime);
        clickLastTinyCloseButton(
          dialog,
          "需升级或异常状态，点击关闭按钮",
          content,
          currentTime,
        );
        state.lastClickAt = now;
        return;
      }

      log("yellow", "该福袋需要新加入粉丝团或提升等级，不自动领取");
    });

    return found;
  }

  function handleShortTouchEntry(now, currentTime) {
    // 抖音改版常改 ShortTouchLayout 内部层级，原 5 层 div 直系路径一旦失配就点不开入口；
    // 这里在失配时改按倒计时文字兜底定位福袋入口块，点击内部元素靠冒泡触发，重复匹配由下方 lastClickAt 60s 节流兜住只点一次
    let items = qsa(SELECTORS.shortTouchItems);

    if (!items.length) {
      const root = qs("#ShortTouchLayout");
      if (root) {
        items = qsa("div", root).filter((el) => {
          const c = textOf(el);
          return /\d{1,2}:\d{2}/.test(c) && !c.includes("00:00");
        });
      }
    }

    // 增加红包特征识别：查找包含红包相关特征的元素
    // 限制扫描频率，避免性能问题
    const shouldScanRedPackets = now - state.redPacketStats.lastAttemptAt > 5000; // 5秒内不重复扫描
    const redPacketItems = shouldScanRedPackets ? findRedPacketItems() : [];

    // 合并福袋和红包入口
    const allItems = [...items, ...redPacketItems];

    allItems.forEach((item) => {
      // 跳过已处理的入口
      if (item.dataset.dyProcessed === "1") return;

      const content = textOf(item);

      // 福袋入口：包含倒计时格式
      if (content.includes(":") && !content.includes("00:00")) {
        if (now - state.luckyWaitUntil > 0 && now - state.lastClickAt > 60000) {
          log("cyan", "点击福袋 ", content, currentTime);

          item.dataset.dyProcessed = "1";
          item.click();
          state.lastClickAt = now;
        }

        return;
      }

      // 红包入口识别：多种特征判断
      if (isRedPacketEntry(item, content)) {
        if (now - state.lastClickAt < 60000) return;

        // 增加重试机制，使用配置的重试次数
        const maxRetries = state.config.redPacketRetry || 3;
        item.dataset.dyProcessed = "1";
        clickWithRetry(item, "红包入口", maxRetries, currentTime);
        state.lastClickAt = now;
      }
    });
  }

  // 查找红包相关特征的元素
  function findRedPacketItems() {
    const root = qs("#ShortTouchLayout");
    if (!root) return [];

    const candidates = [];
    const debug = state.config.redPacketDebug;

    // 方法1：查找包含红包图标的元素（通常有特定的类名或属性）
    qsa("div", root).forEach((el) => {
      const html = el.outerHTML || "";
      const classes = el.className || "";

      // 红包常见特征
      const hasRedPacketFeature =
        classes.includes("red") ||
        classes.includes("packet") ||
        classes.includes("hongbao") ||
        html.includes("redpacket") ||
        html.includes("hongbao") ||
        el.querySelector('img[src*="red"]') ||
        el.querySelector('img[src*="packet"]');

      if (hasRedPacketFeature) {
        candidates.push(el);
        if (debug) {
          log("magenta", "发现红包特征元素（方法1）", el);
        }
      }
    });

    // 方法2：查找位置特征（通常在屏幕右下角）
    qsa("div", root).forEach((el) => {
      const rect = el.getBoundingClientRect();
      const isInCorner =
        rect.right > window.innerWidth - 200 &&
        rect.bottom > window.innerHeight - 200;

      if (isInCorner && !candidates.includes(el)) {
        // 检查是否有点击交互特征
        const hasClickHandler =
          el.onclick ||
          el.getAttribute("onclick") ||
          el.dataset.click ||
          el.style.cursor === "pointer";

        if (hasClickHandler) {
          candidates.push(el);
          if (debug) {
            log("magenta", "发现红包特征元素（方法2）", el);
          }
        }
      }
    });

    if (debug) {
      log("magenta", `红包特征元素查找完成，共${candidates.length}个候选`);
    }

    return candidates;
  }

  // 判断是否是红包入口
  function isRedPacketEntry(element, content) {
    const sensitivity = state.config.redPacketSensitivity || "medium";

    // 特征1：内容为空（原有逻辑）
    if (content.length === 0) {
      return true;
    }

    // 特征2：包含红包相关文字
    const redPacketKeywords = ["红包", "red", "packet", "hongbao"];
    if (redPacketKeywords.some((keyword) => content.toLowerCase().includes(keyword))) {
      return true;
    }

    // 高敏感度模式下，检查更多特征
    if (sensitivity === "high") {
      // 特征3：元素属性包含红包标识
      const attrs = element.attributes || {};
      for (let i = 0; i < attrs.length; i++) {
        const attrValue = attrs[i].value || "";
        if (redPacketKeywords.some((keyword) => attrValue.toLowerCase().includes(keyword))) {
          return true;
        }
      }

      // 特征4：子元素包含红包图标
      const hasRedIcon =
        element.querySelector('img[src*="red"]') ||
        element.querySelector('img[src*="packet"]') ||
        element.querySelector('svg[class*="red"]') ||
        element.querySelector('div[class*="red"]');

      if (hasRedIcon) {
        return true;
      }
    }

    // 中等敏感度模式下，检查部分特征
    if (sensitivity === "medium") {
      // 特征3：元素属性包含红包标识
      const attrs = element.attributes || {};
      for (let i = 0; i < attrs.length; i++) {
        const attrValue = attrs[i].value || "";
        if (redPacketKeywords.some((keyword) => attrValue.toLowerCase().includes(keyword))) {
          return true;
        }
      }
    }

    return false;
  }

  // 带重试的点击函数（指数退避）
  function clickWithRetry(element, reason, maxRetries, currentTime) {
    let retries = 0;
    const baseDelay = 800; // 基础延迟800ms

    // 更新统计数据
    state.redPacketStats.attempts++;
    state.redPacketStats.lastAttemptAt = Date.now();

    const attemptClick = () => {
      retries++;
      const delay = baseDelay * Math.pow(1.5, retries - 1); // 指数退避
      log("cyan", `尝试点击${reason}（第${retries}次）`, currentTime);

      // 模拟更真实的点击行为
      simulateRealClick(element);

      // 检查是否成功（可以通过检查弹窗是否出现）
      setTimeout(() => {
        const redPacketDialog = qs(SELECTORS.redPacketDialog);
        if (!redPacketDialog && retries < maxRetries) {
          log("yellow", `${reason}点击可能失败，${Math.round(delay)}ms后重试`, currentTime);
          setTimeout(attemptClick, delay);
        } else if (redPacketDialog) {
          log("green", `${reason}点击成功，弹窗已出现`, currentTime);
          state.redPacketStats.successes++;
        } else {
          log("red", `${reason}点击${maxRetries}次后仍失败`, currentTime);
        }

        // 每10次尝试输出一次统计
        if (state.redPacketStats.attempts % 10 === 0) {
          const successRate = (state.redPacketStats.successes / state.redPacketStats.attempts * 100).toFixed(1);
          log("blue", `红包点击统计：${state.redPacketStats.attempts}次尝试，${state.redPacketStats.successes}次成功，成功率${successRate}%`);
        }
      }, 500);
    };

    attemptClick();
  }

  // 模拟真实点击行为
  function simulateRealClick(element) {
    if (!element) return;

    // 触发完整的鼠标事件序列
    const events = ["mousedown", "mouseup", "click"];

    events.forEach((eventType) => {
      const event = new MouseEvent(eventType, {
        bubbles: true,
        cancelable: true,
        view: window,
      });
      element.dispatchEvent(event);
    });

    // 也尝试直接调用click方法
    element.click();
  }

  function clickLastTinyCloseButton(dialog, reason, content, currentTime) {
    const buttons = qsa(SELECTORS.luckyCloseButtons, dialog);
    const button = buttons[buttons.length - 1];

    if (!button) return false;

    if (textOf(button).length >= 3) return false;

    button.click();

    log("cyan", reason, content, currentTime);

    return true;
  }

  function parseChineseCountdownSeconds(content) {
    const match = content.match(/[0-9]{1,2}分[0-9]{1,2}秒后?/);
    if (!match) return 0;

    const minutePart = match[0].split("分")[0];
    const secondPart = match[0].split("分")[1].split("秒")[0];

    return Number(minutePart) * 60 + Number(secondPart);
  }

  function parseColonCountdownSeconds(content) {
    const match = content.match(/[0-9]{1,2}:[0-9]{1,2}/);
    if (!match) return 0;

    const parts = match[0].split(":");

    return Number(parts[0]) * 60 + Number(parts[1]);
  }
})();
