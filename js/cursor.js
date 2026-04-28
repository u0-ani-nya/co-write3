/**
 * 远程光标显示系统 - 实时滚动跟随版 + sessionId监控
 * 修改：将光标容器放在Vditor外层，避免被编辑器替换
 * 
 * 🔥 核心特性：
 * 1. 使用 requestAnimationFrame 实现实时跟随
 * 2. 滚动过程中持续更新光标位置
 * 3. 检测 sessionId 变化自动重启
 * 4. 移除了超出范围检测，支持任意位置的光标显示
 * 5. 光标容器放在Vditor外层，避免被编辑器替换
 */

(function () {
    'use strict';

    // ==================== 配置 ====================
    const Config = {
        CURSOR_TIMEOUT: 15000, // 15秒
        UPDATE_INTERVAL: 30,
        CURSOR_HEIGHT: 20,
        CURSOR_WIDTH: 2,
        LABEL_FONT_SIZE: 11,
        Z_INDEX: 1,
        BLINK_INTERVAL: 530,

        // 🔥 垂直偏移修正
        VERTICAL_OFFSET: -3, // 向下偏移18px
        HORIZONTAL_OFFSET: -7,

        // 🔥 滚动优化配置
        SCROLL_THROTTLE: 16, // ~60fps
        RAF_UPDATE: true, // 使用requestAnimationFrame
        VISIBILITY_CHECK: false // 🔥 关闭可见性检查，总是显示光标
    };

    // ==================== 优化后的颜色管理器 ====================
    class ColorManager {
        constructor() {
            // 🔥 优化颜色方案：更丰富的色相，更好的区分度
            // 使用 HSL 色轮均匀分布的 16 种颜色
            this.baseColors = [
            '#FF4757', // 红色
            '#FF6B81', // 浅红
            '#FF9F1A', // 橙色
            '#FFD166', // 浅橙/黄
            '#06D6A0', // 青绿色
            '#118AB2', // 青色
            '#073B4C', // 深青
            '#7209B7', // 紫色
            '#9D4EDD', // 浅紫
            '#FF006E', // 粉红
            '#8338EC', // 蓝紫
            '#3A86FF', // 蓝色
            '#00BBF9', // 浅蓝
            '#00F5D4', // 青蓝
            '#F15BB5', // 洋红
            '#FB5607', // 橙红
            '#9B5DE5', // 紫罗兰
            '#F72585', // 玫红
            '#4CC9F0', // 天蓝
            '#4361EE', // 宝蓝
            '#38B000', // 鲜绿
            '#E63946', // 鲜红
            '#A8DADC', // 淡青
            '#1D3557' // 深蓝
        ];

            // 🔥 补充一些柔和的颜色，用于大量用户
            this.extraColors = [
            '#6A994E', '#BC6C25', '#588157', '#3A5A40',
            '#DDA15E', '#606C38', '#283618', '#FEFAE0',
            '#9E2A2B', '#540B0E', '#335C67', '#FFF3B0',
            '#E09F3E', '#9E2A2B', '#5F0F40', '#9A031E'
        ];

            this.allColors = [...this.baseColors, ...this.extraColors];

            this.colorMap = new Map();
            this.lastAssignedIndex = -1;

            // 🔥 已用颜色跟踪，避免相近颜色连续分配
            this.usedHues = new Set();
            this.assignStrategy = 'maxDistance'; // 'sequential' 或 'maxDistance'
        }

        /**
         * 🔥 优化：智能颜色分配，确保相邻客户端颜色差异大
         */
        getColor(sessionId) {
            if (this.colorMap.has(sessionId)) {
                return this.colorMap.get(sessionId);
            }

            let color;

            if (this.assignStrategy === 'maxDistance' && this.colorMap.size > 0) {
                // 🔥 策略：最大色相差分配
                color = this.getOptimalColor();
            } else {
                // 🔥 策略：顺序分配，但从不同位置开始
                this.lastAssignedIndex = (this.lastAssignedIndex + 1) % this.allColors.length;
                color = this.allColors[this.lastAssignedIndex];
            }

            this.colorMap.set(sessionId, color);

            // 🔥 记录该颜色的色相，用于后续分配
            const hue = this.getHueFromColor(color);
            this.usedHues.add(hue);

            return color;
        }

        /**
         * 🔥 获取最佳颜色：与已用颜色色相差最大的颜色
         */
        getOptimalColor() {
            if (this.colorMap.size === 0) {
                return this.allColors[0];
            }

            // 如果已用颜色较少，优先使用基础颜色
            if (this.colorMap.size < this.baseColors.length) {
                const availableBaseColors = this.baseColors.filter(color =>
                    !Array.from(this.colorMap.values()).includes(color)
                );
                if (availableBaseColors.length > 0) {
                    return availableBaseColors[0];
                }
            }

            // 计算所有颜色的色相
            const colorHues = this.allColors.map(color => ({
                color,
                hue: this.getHueFromColor(color)
            }));

            // 找出与已用色相差异最大的颜色
            let bestColor = this.allColors[0];
            let maxMinDistance = -1;

            for (const item of colorHues) {
                if (Array.from(this.colorMap.values()).includes(item.color)) {
                    continue; // 跳过已用颜色
                }

                // 计算与所有已用色相的最小距离
                let minDistance = Infinity;
                for (const usedHue of this.usedHues) {
                    const distance = this.getHueDistance(item.hue, usedHue);
                    if (distance < minDistance) {
                        minDistance = distance;
                    }
                }

                // 选择最小距离最大的颜色
                if (minDistance > maxMinDistance) {
                    maxMinDistance = minDistance;
                    bestColor = item.color;
                }
            }

            return bestColor;
        }

        /**
         * 🔥 从颜色获取色相值 (0-360)
         */
        getHueFromColor(color) {
            // 简化计算，实际中应该解析RGB
            const colorIndex = this.allColors.indexOf(color);
            if (colorIndex !== -1) {
                // 在色轮上均匀分布
                return (colorIndex * 360 / this.allColors.length) % 360;
            }

            // 备用：解析hex颜色
            return this.hexToHue(color);
        }

        /**
         * 🔥 十六进制颜色转色相
         */
        hexToHue(hex) {
            hex = hex.replace('#', '');
            const r = parseInt(hex.substr(0, 2), 16) / 255;
            const g = parseInt(hex.substr(2, 2), 16) / 255;
            const b = parseInt(hex.substr(4, 2), 16) / 255;

            const max = Math.max(r, g, b);
            const min = Math.min(r, g, b);
            let hue = 0;

            if (max === min) {
                hue = 0;
            } else if (max === r) {
                hue = ((g - b) / (max - min)) * 60;
            } else if (max === g) {
                hue = ((b - r) / (max - min) + 2) * 60;
            } else {
                hue = ((r - g) / (max - min) + 4) * 60;
            }

            if (hue < 0) hue += 360;
            return hue;
        }

        /**
         * 🔥 计算两个色相的距离（考虑色相是循环的）
         */
        getHueDistance(hue1, hue2) {
            const diff = Math.abs(hue1 - hue2);
            return Math.min(diff, 360 - diff);
        }

        /**
         * 🔥 获取对比色（优化版本）
         */
        getContrastColor(bgColor) {
            // 🔥 先尝试计算相对明度
            const hex = bgColor.replace('#', '');
            const r = parseInt(hex.substr(0, 2), 16);
            const g = parseInt(hex.substr(2, 2), 16);
            const b = parseInt(hex.substr(4, 2), 16);

            // 🔥 使用更准确的相对明度公式
            const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

            // 🔥 优化阈值，并考虑颜色的饱和度
            const saturation = this.getSaturation(r, g, b);

            // 🔥 高饱和度深色使用白色，低饱和度使用黑色
            if (luminance < 0.5 && saturation > 0.5) {
                return '#FFFFFF';
            } else if (luminance < 0.6) {
                return '#FFFFFF';
            } else {
                return '#000000';
            }
        }

        /**
         * 🔥 计算颜色饱和度
         */
        getSaturation(r, g, b) {
            const max = Math.max(r, g, b) / 255;
            const min = Math.min(r, g, b) / 255;
            if (max === 0) return 0;
            return (max - min) / max;
        }

        /**
         * 🔥 设置分配策略
         */
        setStrategy(strategy) {
            if (['sequential', 'maxDistance'].includes(strategy)) {
                this.assignStrategy = strategy;
                console.log(`[ColorManager] 颜色分配策略设置为: ${strategy}`);
            }
        }

        /**
         * 🔥 生成独特的颜色（用于大量用户）
         */
        generateDistinctColors(count) {
            const colors = [];
            for (let i = 0; i < count; i++) {
                // 在HSL色轮上均匀分布
                const hue = (i * 360 / count) % 360;
                // 保持较高饱和度和明度
                const saturation = 70 + Math.random() * 20; // 70-90%
                const lightness = 45 + Math.random() * 15; // 45-60%
                colors.push(this.hslToHex(hue, saturation, lightness));
            }
            return colors;
        }

        /**
         * 🔥 HSL转十六进制
         */
        hslToHex(h, s, l) {
            h /= 360;
            s /= 100;
            l /= 100;

            let r, g, b;

            if (s === 0) {
                r = g = b = l;
            } else {
                const hue2rgb = (p, q, t) => {
                    if (t < 0) t += 1;
                    if (t > 1) t -= 1;
                    if (t < 1 / 6) return p + (q - p) * 6 * t;
                    if (t < 1 / 2) return q;
                    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
                    return p;
                };

                const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
                const p = 2 * l - q;

                r = hue2rgb(p, q, h + 1 / 3);
                g = hue2rgb(p, q, h);
                b = hue2rgb(p, q, h - 1 / 3);
            }

            const toHex = x => {
                const hex = Math.round(x * 255).toString(16);
                return hex.length === 1 ? '0' + hex : hex;
            };

            return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
        }

        release(sessionId) {
            if (this.colorMap.has(sessionId)) {
                const color = this.colorMap.get(sessionId);
                this.colorMap.delete(sessionId);

                // 🔥 从已用色相中移除（需要重新计算）
                this.usedHues.clear();
                for (const color of this.colorMap.values()) {
                    this.usedHues.add(this.getHueFromColor(color));
                }
            }
        }

        /**
         * 🔥 获取颜色分配统计
         */
        getColorStats() {
            return {
                totalColors: this.allColors.length,
                usedColors: this.colorMap.size,
                usedHues: Array.from(this.usedHues),
                strategy: this.assignStrategy
            };
        }
    }

    // ==================== 远程光标管理器 ====================
    class RemoteCursorManager {
        constructor() {
            this.cursors = new Map();
            this.cursorElements = new Map();
            this.container = null;
            this.editorRoot = null;
            this.editorScrollable = null;
            this.localSessionId = -1;
            this.isInitialized = false;
            this.colorManager = new ColorManager();
            this.updateQueue = new Map();
            this.updateTimer = null;
            this.cleanupTimer = null;

            // 🔥 实时滚动相关
            this.rafId = null;
            this.lastScrollTime = 0;
            this.scrollState = {
                lastX: 0,
                lastY: 0,
                isScrolling: false,
                velocity: {
                    x: 0,
                    y: 0
                }
            };

            // 🔥 缓存光标的基础位置（相对于编辑器内容）
            this.positionCache = new Map();

            // 🔥 性能监控
            this.performance = {
                updateCount: 0,
                lastUpdate: 0,
                avgUpdateTime: 0
            };

            // 🔥 新增：sessionId 监控
            this.sessionMonitor = {
                lastSessionId: -1,
                monitorTimer: null,
                monitorInterval: 1000, // 1秒检查一次
                hasRestarted: false
            };

            // 🔥 绑定方法
            this.handleScroll = this.handleScroll.bind(this);
            this.rafUpdate = this.rafUpdate.bind(this);
            this.startSessionMonitor = this.startSessionMonitor.bind(this);
            this.stopSessionMonitor = this.stopSessionMonitor.bind(this);
            this.checkAndRestart = this.checkAndRestart.bind(this);
            
            // 🔥 新增：Vditor 容器引用
            this.vditorContainer = null;
            // 🔥 新增：MutationObserver 用于监听编辑器内容变化
            this.mutationObserver = null;
        }

        /**
         * 初始化光标系统
         */
        init(options = {}) {
            if (this.isInitialized) {
                console.log('[Cursor] 已初始化，跳过');
                return true;
            }

            this.localSessionId = options.localSessionId || window.sessionid || -1;
            console.log('[Cursor] 初始化，本地 sessionId:', this.localSessionId);

            // 查找编辑器和可滚动区域
            this.findEditorElements();

            if (!this.editorRoot || !this.vditorContainer) {
                console.warn('[Cursor] 未找到编辑器或Vditor容器，延迟初始化');
                setTimeout(() => this.init(options), 500);
                return false;
            }

            this.container = this.createContainer();
            this.injectStyles();
            this.setupEventListeners();
            this.setupMutationObserver(); // 🔥 新增：设置MutationObserver
            this.startCleanupTimer();

            // 🔥 启动 sessionId 监控
            this.startSessionMonitor();

            // 🔥 启动实时更新循环
            this.startRafLoop();

            this.isInitialized = true;
            console.log('[Cursor] ✅ 初始化完成（Vditor外层版，无范围限制）');
            return true;
        }

        /**
         * 🔥 查找编辑器元素（修改：查找Vditor容器）
         */
        findEditorElements() {
            // 🔥 首先查找Vditor容器（外层）
            const vditorSelectors = [
                '#vditor',
                '.vditor',
                '.vditor-ir',
                '.vditor-wysiwyg'
            ];

            for (const sel of vditorSelectors) {
                const el = document.querySelector(sel);
                if (el) {
                    this.vditorContainer = el;
                    console.log('[Cursor] 找到Vditor容器:', sel);
                    break;
                }
            }

            // 🔥 然后查找编辑器内容区域（内部）
            const editorSelectors = [
                '.vditor-ir .vditor-reset',
                '.vditor-wysiwyg .vditor-reset',
                '.vditor-reset',
                '#vditor .vditor-content'
            ];

            for (const sel of editorSelectors) {
                const el = document.querySelector(sel);
                if (el) {
                    this.editorRoot = el;
                    console.log('[Cursor] 找到编辑器根元素:', sel);
                    break;
                }
            }

            // 🔥 如果没有找到Vditor容器，使用编辑器根元素
            if (!this.vditorContainer && this.editorRoot) {
                this.vditorContainer = this.editorRoot;
            }

            // 查找可滚动容器
            if (this.editorRoot) {
                // 向上查找第一个可滚动父元素
                let parent = this.editorRoot.parentElement;
                while (parent) {
                    const style = window.getComputedStyle(parent);
                    if (style.overflowY === 'auto' || style.overflowY === 'scroll') {
                        this.editorScrollable = parent;
                        console.log('[Cursor] 找到可滚动容器:', parent);
                        break;
                    }
                    parent = parent.parentElement;
                }

                // 如果没找到，编辑器本身可能是可滚动的
                if (!this.editorScrollable) {
                    const style = window.getComputedStyle(this.editorRoot);
                    if (style.overflowY === 'auto' || style.overflowY === 'scroll' ||
                        this.editorRoot.scrollHeight > this.editorRoot.clientHeight) {
                        this.editorScrollable = this.editorRoot;
                    }
                }
            }

            // 默认使用编辑器根元素
            if (!this.editorScrollable) {
                this.editorScrollable = this.editorRoot;
            }
        }

        /**
         * 🔥 启动 sessionId 监控
         */
        startSessionMonitor() {
            this.stopSessionMonitor(); // 先停止现有的监控

            console.log('[Cursor] 启动 sessionId 监控');
            this.sessionMonitor.lastSessionId = this.localSessionId;

            this.sessionMonitor.monitorTimer = setInterval(() => {
                this.checkAndRestart();
            }, this.sessionMonitor.monitorInterval);
        }

        /**
         * 🔥 停止 sessionId 监控
         */
        stopSessionMonitor() {
            if (this.sessionMonitor.monitorTimer) {
                clearInterval(this.sessionMonitor.monitorTimer);
                this.sessionMonitor.monitorTimer = null;
                console.log('[Cursor] 停止 sessionId 监控');
            }
        }

        /**
         * 🔥 检查并重启光标系统（极简版）
         * 🔥 只要 sessionId 有更改就刷新
         */
        checkAndRestart() {
            // 获取当前 sessionId（从全局变量）
            const currentGlobalSessionId = window.sessionid || -1;
            const currentLocalSessionId = this.localSessionId;

            console.log(`[Cursor] 监控检查: 全局=${currentGlobalSessionId}, 本地=${currentLocalSessionId}`);

            // 🔥 核心逻辑：只要 sessionId 有变化，就刷新
            if (currentGlobalSessionId !== this.localSessionId) {
                console.log(
                    `[Cursor] 🔄 检测到 sessionId 变化: 本地 ${this.localSessionId} -> 全局 ${currentGlobalSessionId}`
                    );

                // 更新本地记录
                const oldSessionId = this.localSessionId;
                this.localSessionId = currentGlobalSessionId;
                this.sessionMonitor.lastSessionId = currentGlobalSessionId;

                // 🔥 根据新值决定动作
                if (currentGlobalSessionId === -1) {
                    // 变为 -1：清理光标等待重连
                    console.log(`[Cursor] ⚠️ sessionId 变为 -1，清理光标`);
                    this.cleanupCursors();
                } else if (oldSessionId === -1 && currentGlobalSessionId > 0) {
                    // 从 -1 变为有效值：重启系统
                    console.log(`[Cursor] 🔄 sessionId 从 -1 变为有效值: ${currentGlobalSessionId}`);
                    this.restartWithSession(currentGlobalSessionId);
                } else if (currentGlobalSessionId > 0) {
                    // 任何其他有效值的变化：重启系统
                    console.log(`[Cursor] 🔄 sessionId 变化: ${oldSessionId} -> ${currentGlobalSessionId}`);
                    this.restartWithSession(currentGlobalSessionId);
                }
            } else {
                // 没有变化
                console.log(`[Cursor] ✓ sessionId 一致: ${currentGlobalSessionId}`);
            }
        }

        /**
         * 🔥 清理所有光标但保持系统运行
         */
        cleanupCursors() {
            console.log('[Cursor] 清理所有远程光标（保持系统运行）');

            // 移除所有光标元素
            for (const [sessionId, cursorEl] of this.cursorElements.entries()) {
                if (cursorEl.parentNode) {
                    cursorEl.remove();
                }
            }

            // 清理数据
            this.cursors.clear();
            this.cursorElements.clear();
            this.updateQueue.clear();
            this.positionCache.clear();
            this.colorManager = new ColorManager();

            console.log('[Cursor] ✅ 所有光标已清理，等待重连');
        }

        /**
         * 🔥 使用新 sessionId 重新启动光标系统
         */
        restartWithSession(newSessionId) {
            console.log(`[Cursor] 🔄 使用新 sessionId 重新启动光标系统: ${newSessionId}`);

            // 如果已经初始化，先清理
            if (this.isInitialized) {
                this.cleanup();
            }

            // 重新初始化
            const success = this.init({
                localSessionId: newSessionId
            });

            if (success) {
                console.log(`[Cursor] ✅ 使用 sessionId ${newSessionId} 重新启动成功`);
                this.sessionMonitor.hasRestarted = true;
            } else {
                console.log(`[Cursor] ❌ 使用 sessionId ${newSessionId} 重新启动失败`);
            }
        }

        /**
         * 🔥 创建光标容器（修改：放在Vditor容器层）
         */
        createContainer() {
            const oldContainer = document.getElementById('remote-cursors-container');
            if (oldContainer) oldContainer.remove();

            // 🔥 容器放在Vditor容器层，使用绝对定位覆盖整个编辑器
            const container = document.createElement('div');
            container.id = 'remote-cursors-container';
            container.style.cssText = `
                position: absolute;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                pointer-events: none;
                overflow: visible;
                z-index: ${Config.Z_INDEX};
            `;

            if (this.vditorContainer) {
                // 🔥 确保Vditor容器有相对定位
                const style = window.getComputedStyle(this.vditorContainer);
                if (style.position === 'static') {
                    this.vditorContainer.style.position = 'relative';
                }

                this.vditorContainer.appendChild(container);
                console.log('[Cursor] 容器已添加到Vditor容器内部');
            } else if (this.editorRoot) {
                // 备用方案：放在编辑器根元素
                const style = window.getComputedStyle(this.editorRoot);
                if (style.position === 'static') {
                    this.editorRoot.style.position = 'relative';
                }

                this.editorRoot.appendChild(container);
                console.log('[Cursor] 容器已添加到编辑器内部（备用）');
            } else {
                document.body.appendChild(container);
            }

            return container;
        }

        /**
         * 注入CSS样式
         */
        injectStyles() {
            if (document.getElementById('remote-cursor-styles')) return;

            const style = document.createElement('style');
            style.id = 'remote-cursor-styles';
            style.textContent = `
                .remote-cursor {
                    position: absolute;
                    pointer-events: none;
                    z-index: ${Config.Z_INDEX};
                    will-change: transform, opacity; /* 🔥 性能优化 */
                }
                .remote-cursor-line {
                    width: ${Config.CURSOR_WIDTH}px;
                    background-color: var(--cursor-color);
                    border-radius: 1px;
                    animation: cursor-blink ${Config.BLINK_INTERVAL * 2}ms step-end infinite;
                    box-shadow: 0 0 3px rgba(0,0,0,0.3);
                }
                .remote-cursor-label {
                    position: absolute;
                    left: 0;
                    bottom: 100%;
                    margin-bottom: 2px;
                    padding: 2px 6px;
                    background-color: var(--cursor-color);
                    color: var(--cursor-text-color);
                    font-size: ${Config.LABEL_FONT_SIZE}px;
                    font-weight: 700;
                    border-radius: 3px 3px 3px 0;
                    white-space: nowrap;
                    user-select: none;
                    box-shadow: 0 2px 4px rgba(0,0,0,0.3);
                    max-width: 150px;
                    overflow: hidden;
                    text-overflow: ellipsis;
                }
                
                @keyframes cursor-blink {
                    0%, 50% { opacity: 1; }
                    51%, 100% { opacity: 0.6; }
                }
                
                /* 🔥 优化滚动时的显示 */
                .remote-cursor.scrolling {
                    transition: transform 0.1s linear;
                }
            `;
            document.head.appendChild(style);
        }

        /**
         * 🔥 设置MutationObserver监听编辑器内容变化
         */
        setupMutationObserver() {
            if (!this.editorRoot) return;
            
            // 🔥 清理旧的observer
            if (this.mutationObserver) {
                this.mutationObserver.disconnect();
            }
            
            // 🔥 监听编辑器内容变化
            this.mutationObserver = new MutationObserver((mutations) => {
                let shouldRecalculate = false;
                
                for (const mutation of mutations) {
                    // 检查是否有实质性的内容变化
                    if (mutation.type === 'characterData' || 
                        (mutation.type === 'childList' && mutation.addedNodes.length > 0)) {
                        
                        // 🔥 重要：检查是否是Vditor的段落<p>元素
                        const target = mutation.target;
                        if (target.nodeType === Node.ELEMENT_NODE) {
                            const isParagraph = target.tagName === 'P' || 
                                              target.classList?.contains('vditor-ir__node');
                            
                            if (isParagraph) {
                                console.log('[Cursor] 检测到编辑器段落变化，清除位置缓存');
                                shouldRecalculate = true;
                                break;
                            }
                        } else if (mutation.type === 'characterData') {
                            // 文本节点变化
                            console.log('[Cursor] 检测到编辑器文本变化，清除位置缓存');
                            shouldRecalculate = true;
                            break;
                        }
                    }
                }
                
                if (shouldRecalculate) {
                    // 延迟清除缓存，让Vditor先完成更新
                    setTimeout(() => {
                        this.clearPositionCache();
                        this.updateAllCursors();
                    }, 50);
                }
            });
            
            // 开始观察
            this.mutationObserver.observe(this.editorRoot, {
                childList: true,
                subtree: true,
                characterData: true
            });
            
            console.log('[Cursor] MutationObserver已设置');
        }

        /**
         * 🔥 设置事件监听（重点优化滚动）
         */
        setupEventListeners() {
            if (!this.editorScrollable) return;

            // 🔥 监听滚动事件（不防抖，用于检测滚动状态）
            this.editorScrollable.addEventListener('scroll', this.handleScroll, {
                passive: true,
                capture: true
            });

            // 也监听窗口滚动
            window.addEventListener('scroll', this.handleScroll, {
                passive: true,
                capture: true
            });

            // 监听窗口大小变化
            window.addEventListener('resize', () => {
                this.handleResize();
            }, {
                passive: true
            });

            // 监听页面可见性变化
            document.addEventListener('visibilitychange', () => {
                if (!document.hidden) {
                    this.updateAllCursors();
                }
            });

            // 🔥 监听触摸和鼠标事件，优化交互时的光标显示
            const events = ['mousedown', 'touchstart', 'wheel', 'keydown'];
            events.forEach(event => {
                document.addEventListener(event, () => {
                    this.updateAllCursors();
                }, {
                    passive: true
                });
            });
        }

        /**
         * 🔥 处理滚动事件（实时更新）
         */
        handleScroll() {
            const now = Date.now();
            this.scrollState.isScrolling = true;
            this.lastScrollTime = now;

            // 🔥 立即更新一次位置
            this.updateAllCursors();

            // 标记滚动结束（延迟判断）
            setTimeout(() => {
                const timeSinceLastScroll = Date.now() - this.lastScrollTime;
                if (timeSinceLastScroll > 50) { // 50ms内没有新滚动事件
                    this.scrollState.isScrolling = false;
                }
            }, 50);
        }

        /**
         * 🔥 启动RAF循环
         */
        startRafLoop() {
            if (this.rafId) {
                cancelAnimationFrame(this.rafId);
            }

            const updateLoop = () => {
                this.rafUpdate();
                this.rafId = requestAnimationFrame(updateLoop);
            };

            this.rafId = requestAnimationFrame(updateLoop);
        }

        /**
         * 🔥 RAF更新循环
         */
        rafUpdate() {
            // 🔥 如果正在滚动，持续更新
            if (this.scrollState.isScrolling) {
                this.updateAllCursors();
            }

            // 🔥 每100帧（约1.6秒）强制更新一次，防止积累误差
            this.performance.updateCount++;
            if (this.performance.updateCount % 100 === 0) {
                this.forceUpdateAllCursors();
            }
        }

        /**
         * 🔥 处理窗口大小变化
         */
        handleResize() {
            console.log('[Cursor] 窗口大小变化，重新计算所有光标');
            this.clearPositionCache();
            this.forceUpdateAllCursors();
        }

        /**
         * 🔥 强制更新所有光标（重新计算基础位置）
         */
        forceUpdateAllCursors() {
            console.log('[Cursor] 强制重新计算所有光标位置');
            this.clearPositionCache();

            for (const [sessionId, cursorData] of this.cursors.entries()) {
                const position = this.calculateBasePosition(cursorData.line, cursorData.column);
                if (position) {
                    this.positionCache.set(`${sessionId}_${cursorData.line}_${cursorData.column}`, position);
                }
            }

            this.updateAllCursors();
        }

        /**
         * 🔥 计算光标基础位置（相对于编辑器内容）- 🔥 修改：移除所有范围检测
         */
        calculateBasePosition(line, column) {
            try {
                // 🔥 保存当前光标位置
                const savedSelection = window.getSelection();
                const savedRanges = [];

                for (let i = 0; i < savedSelection.rangeCount; i++) {
                    savedRanges.push(savedSelection.getRangeAt(i).cloneRange());
                }

                // 🔥 使用 sync2.js 的方法设置光标位置
                let success = false;
                if (typeof window.setCursorPosition === 'function') {
                    success = window.setCursorPosition(line, column);
                }

                // 🔥 修改：即使 setCursorPosition 失败，也继续计算位置
                // 不再依赖 setCursorPosition 的成功与否

                // 🔥 获取相对于编辑器内容的位置（不考虑滚动）
                const position = this.getRelativePosition();

                // 恢复原来的光标位置
                this.restoreSelection(savedSelection, savedRanges);

                return position;

            } catch (error) {
                console.error('[Cursor] 计算基础位置失败:', error);
                return this.getFallbackBasePosition(line, column);
            }
        }

        /**
         * 🔥 获取相对于编辑器内容的位置（修改：考虑Vditor容器偏移）
         */
        getRelativePosition() {
            const selection = window.getSelection();
            if (!selection.rangeCount) {
                // 🔥 修改：即使没有选择范围，也返回一个默认位置
                return {
                    left: 0,
                    top: 0,
                    lineHeight: Config.CURSOR_HEIGHT
                };
            }

            const range = selection.getRangeAt(0);
            let rect;

            const clientRects = range.getClientRects();
            if (clientRects.length > 0) {
                rect = clientRects[0];
            } else {
                rect = range.getBoundingClientRect();
            }

            if (!this.editorRoot || !this.vditorContainer) {
                return {
                    left: rect.left,
                    top: rect.top,
                    lineHeight: rect.height || Config.CURSOR_HEIGHT
                };
            }

            // 🔥 修复：计算相对于Vditor容器的位置
            const vditorRect = this.vditorContainer.getBoundingClientRect();
            const editorRect = this.editorRoot.getBoundingClientRect();
            
            // 获取编辑器内容的滚动位置
            const editorScrollLeft = this.editorRoot.scrollLeft || 0;
            const editorScrollTop = this.editorRoot.scrollTop || 0;
            
            // 🔥 计算相对于Vditor容器的位置
            // 注意：光标位置是相对于编辑器内容，但容器是相对于Vditor容器
            const left = rect.left - vditorRect.left;
            const top = rect.top - vditorRect.top;

            let lineHeight = Config.CURSOR_HEIGHT;
            if (rect.height > 0) {
                lineHeight = rect.height;
            }

            return {
                left,
                top,
                lineHeight
            };
        }

        /**
         * 🔥 更新所有光标位置 - 🔥 修改：移除可见性检测
         */
        updateAllCursors() {
            if (!this.isInitialized || this.cursors.size === 0) return;

            const startTime = performance.now();

            // 🔥 修复：获取当前滚动位置（从正确的可滚动元素）
            let scrollTop = 0;
            let scrollLeft = 0;
            
            if (this.editorScrollable) {
                // 检查是否是window或document
                if (this.editorScrollable === window || this.editorScrollable === document.documentElement) {
                    scrollTop = window.scrollY || document.documentElement.scrollTop;
                    scrollLeft = window.scrollX || document.documentElement.scrollLeft;
                } else {
                    scrollTop = this.editorScrollable.scrollTop;
                    scrollLeft = this.editorScrollable.scrollLeft;
                }
            }

            // 🔥 批量更新所有光标
            for (const [sessionId, cursorEl] of this.cursorElements.entries()) {
                const cursorData = this.cursors.get(sessionId);
                if (!cursorData) continue;

                // 🔥 从缓存获取基础位置，然后加上滚动偏移
                const basePosition = this.getCachedPosition(sessionId, cursorData.line, cursorData.column);
                if (basePosition) {
                    // 🔥 修复：计算最终位置时，减去滚动偏移
                    const finalLeft = basePosition.left - scrollLeft + Config.HORIZONTAL_OFFSET;
                    const finalTop = basePosition.top - scrollTop + Config.VERTICAL_OFFSET;

                    // 🔥 使用transform更新位置（性能更好）
                    cursorEl.style.transform = `translate3d(${finalLeft}px, ${finalTop}px, 0)`;

                    // 🔥 修改：移除可见性检测，始终显示光标
                    cursorEl.style.opacity = '1';
                }
            }

            // 🔥 性能监控
            const updateTime = performance.now() - startTime;
            this.performance.avgUpdateTime =
                (this.performance.avgUpdateTime * 0.9) + (updateTime * 0.1);

            if (updateTime > 16) { // 超过一帧时间
                console.warn(`[Cursor] 更新耗时: ${updateTime.toFixed(2)}ms`);
            }
        }
        
        /**
         * 🔥 备用基础位置计算方法 - 🔥 修改：移除所有范围检测
         */
        getFallbackBasePosition(line, column) {
            if (!this.editorRoot || !this.vditorContainer) {
                return {
                    left: 0,
                    top: 0,
                    lineHeight: Config.CURSOR_HEIGHT
                };
            }

            const style = window.getComputedStyle(this.editorRoot);
            const fontSize = parseFloat(style.fontSize) || 16;
            const lineHeight = fontSize * 1.6;
            const paddingTop = parseFloat(style.paddingTop) || 10;
            const paddingLeft = parseFloat(style.paddingLeft) || 10;

            // 🔥 修复：更精确的字符宽度计算
            const charWidth = this.getCharWidth();
            const chineseWidth = charWidth * 1.5; // 中文字符通常比英文字符宽

            // 🔥 修改：不获取实际内容，直接根据行号和列号计算
            // 这样可以支持超出当前文本范围的位置
            const colWidth = column * charWidth;

            // 🔥 修复：考虑编辑器的滚动位置
            const editorScrollLeft = this.editorRoot.scrollLeft || 0;
            const editorScrollTop = this.editorRoot.scrollTop || 0;

            // 🔥 修改：计算相对于Vditor容器的位置
            const editorRect = this.editorRoot.getBoundingClientRect();
            const vditorRect = this.vditorContainer.getBoundingClientRect();
            
            const left = paddingLeft + colWidth + editorScrollLeft + (editorRect.left - vditorRect.left);
            const top = paddingTop + line * lineHeight + editorScrollTop + (editorRect.top - vditorRect.top);

            return {
                left,
                top,
                lineHeight
            };
        }

        /**
         * 🔥 新增：获取字符宽度
         */
        getCharWidth() {
            if (!this.editorRoot) return 8; // 默认值
            
            const style = window.getComputedStyle(this.editorRoot);
            const fontSize = parseFloat(style.fontSize) || 16;
            
            // 根据字体大小和字体族估算字符宽度
            const fontFamily = style.fontFamily || 'monospace';
            
            // 如果是等宽字体
            if (fontFamily.includes('monospace') || fontFamily.includes('Consolas') || fontFamily.includes('Courier')) {
                return fontSize * 0.6;
            }
            
            // 非等宽字体
            return fontSize * 0.5;
        }

        /**
         * 🔥 从缓存获取位置，如果没有则计算并缓存
         */
        getCachedPosition(sessionId, line, column) {
            const cacheKey = `${sessionId}_${line}_${column}`;

            if (this.positionCache.has(cacheKey)) {
                return this.positionCache.get(cacheKey);
            }

            const position = this.calculateBasePosition(line, column);
            if (position) {
                this.positionCache.set(cacheKey, position);
            }

            return position;
        }

        /**
         * 🔥 清除位置缓存
         */
        clearPositionCache() {
            this.positionCache.clear();
        }

        /**
         * 恢复选择
         */
        restoreSelection(selection, savedRanges) {
            try {
                selection.removeAllRanges();
                savedRanges.forEach(range => {
                    try {
                        selection.addRange(range);
                    } catch (e) {
                        // 忽略无效范围
                    }
                });
            } catch (e) {
                console.warn('[Cursor] 恢复选择失败:', e);
            }
        }
        
        /**
         * 🔥 设置颜色分配策略
         */
        setColorStrategy(strategy) {
            this.colorManager.setStrategy(strategy);
            console.log(`[Cursor] 颜色分配策略已设置为: ${strategy}`);
        }

        /**
         * 🔥 重新分配所有颜色
         */
        reassignColors() {
            console.log('[Cursor] 重新分配所有颜色...');

            // 备份当前分配
            const oldAssignments = new Map(this.colorManager.colorMap);

            // 清空重新分配
            this.colorManager.colorMap.clear();
            this.colorManager.usedHues.clear();

            // 重新分配并更新DOM
            for (const [sessionId, cursorEl] of this.cursorElements.entries()) {
                const newColor = this.colorManager.getColor(sessionId);
                const textColor = this.colorManager.getContrastColor(newColor);

                // 更新CSS变量
                cursorEl.style.setProperty('--cursor-color', newColor);
                cursorEl.style.setProperty('--cursor-text-color', textColor);
            }

            console.log('[Cursor] ✅ 颜色重新分配完成');
        }

        /**
         * 🔥 生成颜色预览
         */
        generateColorPreview() {
            const previewContainer = document.createElement('div');
            previewContainer.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        background: white;
        border: 1px solid #ccc;
        padding: 10px;
        border-radius: 8px;
        box-shadow: 0 2px 10px rgba(0,0,0,0.1);
        z-index: 9999;
        max-width: 300px;
        max-height: 400px;
        overflow-y: auto;
    `;

            const title = document.createElement('h4');
            title.textContent = '颜色分配预览';
            title.style.margin = '0 0 10px 0';
            previewContainer.appendChild(title);

            for (const [sessionId, color] of this.colorManager.colorMap) {
                const item = document.createElement('div');
                item.style.cssText = `
            display: flex;
            align-items: center;
            margin: 5px 0;
            padding: 5px;
            border-radius: 4px;
            background: ${this.colorManager.getContrastColor(color) === '#000000' ? '#f5f5f5' : '#333'};
        `;

                const colorBox = document.createElement('div');
                colorBox.style.cssText = `
            width: 20px;
            height: 20px;
            background: ${color};
            border: 1px solid #ccc;
            margin-right: 10px;
            border-radius: 3px;
        `;

                const label = document.createElement('span');
                label.textContent = `用户 ${sessionId}`;
                label.style.color = this.colorManager.getContrastColor(color);
                label.style.fontSize = '12px';

                item.appendChild(colorBox);
                item.appendChild(label);
                previewContainer.appendChild(item);
            }

            document.body.appendChild(previewContainer);

            // 5秒后自动移除
            setTimeout(() => {
                if (previewContainer.parentNode) {
                    previewContainer.remove();
                }
            }, 5000);
        }

        /**
         * 处理远程光标移动消息
         */
        handleRemoteCursorMove(data) {
            if (!this.isInitialized) return;

            const sessionId = data.session_id;
            if (sessionId === this.localSessionId) return;

            // 🔥 更新队列时也更新时间戳
            this.updateQueue.set(sessionId, {
                ...data,
                receivedTime: Date.now()
            });

            if (this.updateTimer) clearTimeout(this.updateTimer);
            this.updateTimer = setTimeout(() => {
                this.processUpdateQueue();
            }, Config.UPDATE_INTERVAL);
        }

        /**
         * 处理更新队列
         */
        processUpdateQueue() {
            for (const [sessionId, data] of this.updateQueue) {
                this.updateCursor(sessionId, data);
            }
            this.updateQueue.clear();
        }

        /**
         * 🔥 更新或创建光标 - 🔥 修改：移除范围验证
         */
        updateCursor(sessionId, data) {
            const {
                line,
                column,
                username,
                receivedTime = Date.now()
            } = data;

            // 🔥 修改：不验证行号和列号是否在范围内，直接接受所有位置
            console.log(`[Cursor] 更新光标 ${sessionId}: 行=${line}, 列=${column}`);

            // 🔥 更新数据
            this.cursors.set(sessionId, {
                line,
                column,
                username: username || `用户${sessionId}`,
                timestamp: receivedTime,
                lastUpdate: Date.now()
            });

            // 🔥 计算并缓存新位置
            const cacheKey = `${sessionId}_${line}_${column}`;
            if (!this.positionCache.has(cacheKey)) {
                const position = this.calculateBasePosition(line, column);
                if (position) {
                    this.positionCache.set(cacheKey, position);
                }
            }

            // 🔥 获取或创建光标元素
            let cursorEl = this.cursorElements.get(sessionId);
            const isNew = !cursorEl;

            if (!cursorEl) {
                cursorEl = this.createCursorElement(sessionId, username);
                this.cursorElements.set(sessionId, cursorEl);
                this.container.appendChild(cursorEl);
                console.log(`[Cursor] 创建新光标: ${sessionId} - ${username}`);
            }

            // 🔥 立即更新位置
            this.updateAllCursors();

            console.log(`[Cursor] ✅ ${sessionId}: (${line},${column})`);
        }

        /**
         * 创建光标DOM元素
         */
        createCursorElement(sessionId, username) {
            const color = this.colorManager.getColor(sessionId);
            const textColor = this.colorManager.getContrastColor(color);
            const shortName = this.getShortUsername(username || `用户${sessionId}`);

            const cursor = document.createElement('div');
            cursor.className = 'remote-cursor';
            cursor.dataset.sessionId = sessionId;
            cursor.title = `${username || `用户${sessionId}`} (${sessionId})`;
            cursor.style.setProperty('--cursor-color', color);
            cursor.style.setProperty('--cursor-text-color', textColor);

            const line = document.createElement('div');
            line.className = 'remote-cursor-line';
            line.style.height = `${Config.CURSOR_HEIGHT}px`;

            const label = document.createElement('div');
            label.className = 'remote-cursor-label';
            label.textContent = shortName;

            cursor.appendChild(line);
            cursor.appendChild(label);

            return cursor;
        }

        /**
         * 生成简短用户名
         */
        getShortUsername(fullName) {
            if (fullName.length <= 8) return fullName;

            if (fullName.startsWith('用户')) {
                const numPart = fullName.substring(2);
                if (/^\d+$/.test(numPart)) {
                    return `用户${numPart}`;
                }
            }

            return fullName.substring(0, 6) + '...';
        }

        /**
         * 获取编辑器内容
         */
        getEditorContent() {
            if (typeof window.getEditorContent === 'function') {
                return window.getEditorContent();
            }

            if (window.vditorInstance && typeof window.vditorInstance.getValue === 'function') {
                return window.vditorInstance.getValue() || '';
            }

            return '';
        }

        /**
         * 启动清理定时器
         */
        startCleanupTimer() {
            if (this.cleanupTimer) clearInterval(this.cleanupTimer);

            this.cleanupTimer = setInterval(() => {
                const now = Date.now();
                let cleanedCount = 0;

                for (const [sessionId, data] of this.cursors) {
                    if (now - data.timestamp > Config.CURSOR_TIMEOUT) {
                        this.removeCursor(sessionId);
                        cleanedCount++;
                    }
                }

                if (cleanedCount > 0) {
                    console.log(`[Cursor] 清理了 ${cleanedCount} 个过期光标`);
                }
            }, 2000);
        }

        /**
         * 移除指定光标
         */
        removeCursor(sessionId) {
            const cursorEl = this.cursorElements.get(sessionId);
            if (cursorEl) {
                cursorEl.style.opacity = '0';
                cursorEl.style.transition = 'opacity 0.5s ease-out';

                setTimeout(() => {
                    if (cursorEl.parentNode) {
                        cursorEl.remove();
                    }
                }, 500);

                this.cursorElements.delete(sessionId);
            }

            this.cursors.delete(sessionId);
            this.colorManager.release(sessionId);

            // 🔥 清除相关缓存
            for (const key of this.positionCache.keys()) {
                if (key.startsWith(`${sessionId}_`)) {
                    this.positionCache.delete(key);
                }
            }

            console.log(`[Cursor] 移除过期光标: ${sessionId}`);
        }

        /**
         * 设置本地sessionId
         */
        setLocalSessionId(sessionId) {
            console.log(`[Cursor] 设置本地 sessionId: ${this.localSessionId} -> ${sessionId}`);
            this.localSessionId = sessionId;
            this.sessionMonitor.lastSessionId = sessionId;

            // 如果自己已经拥有有效 sessionId，清理自己的光标
            if (this.cursors.has(sessionId)) {
                this.removeCursor(sessionId);
            }
        }

        /**
         * 清理所有资源
         */
        cleanup() {
            console.log('[Cursor] 开始清理...');

            // 🔥 停止 sessionId 监控
            this.stopSessionMonitor();

            // 🔥 停止RAF循环
            if (this.rafId) {
                cancelAnimationFrame(this.rafId);
                this.rafId = null;
            }
            
            // 🔥 停止MutationObserver
            if (this.mutationObserver) {
                this.mutationObserver.disconnect();
                this.mutationObserver = null;
            }

            // 移除所有光标
            for (const cursorEl of this.cursorElements.values()) {
                cursorEl.remove();
            }

            // 移除容器
            if (this.container && this.container.parentNode) {
                this.container.remove();
            }

            // 清除定时器
            if (this.updateTimer) clearTimeout(this.updateTimer);
            if (this.cleanupTimer) clearInterval(this.cleanupTimer);

            // 清除数据
            this.cursors.clear();
            this.cursorElements.clear();
            this.updateQueue.clear();
            this.positionCache.clear();
            this.colorManager = new ColorManager();

            // 🔥 重置 sessionId 监控状态
            this.sessionMonitor.lastSessionId = -1;
            this.sessionMonitor.hasRestarted = false;
            
            // 🔥 重置Vditor容器引用
            this.vditorContainer = null;

            this.isInitialized = false;

            console.log('[Cursor] ✅ 清理完成');
        }

        /**
         * 获取所有远程光标
         */
        getAllCursors() {
            return Array.from(this.cursors.entries()).map(([id, data]) => ({
                sessionId: id,
                line: data.line,
                column: data.column,
                username: data.username,
                timestamp: data.timestamp,
                age: Date.now() - data.timestamp
            }));
        }

        /**
         * 🔥 获取性能信息
         */
        getPerformanceInfo() {
            return {
                updateCount: this.performance.updateCount,
                avgUpdateTime: this.performance.avgUpdateTime,
                cursorCount: this.cursors.size,
                cacheSize: this.positionCache.size,
                isScrolling: this.scrollState.isScrolling
            };
        }
    }

    // ==================== 全局实例 ====================
    const cursorManager = new RemoteCursorManager();

    // ==================== 全局API ====================
    window.CursorSystem = {
        init: (options) => {
            console.log('[CursorSystem] 初始化（Vditor外层版）...');
            return cursorManager.init(options);
        },

        // 🔥 调整水平偏移
        setHorizontalOffset: (offset) => {
            Config.HORIZONTAL_OFFSET = offset;
            console.log(`[CursorSystem] 水平偏移设置为: ${offset}px`);
            cursorManager.forceUpdateAllCursors();
            return offset;
        },

        // 🔥 查看当前配置
        getConfig: () => {
            return {
                VERTICAL_OFFSET: Config.VERTICAL_OFFSET,
                HORIZONTAL_OFFSET: Config.HORIZONTAL_OFFSET,
                CURSOR_WIDTH: Config.CURSOR_WIDTH,
                VISIBILITY_CHECK: Config.VISIBILITY_CHECK // 现在为false
            };
        },

        handleRemoteCursorMove: (data) => {
            cursorManager.handleRemoteCursorMove(data);
        },

        setLocalSessionId: (sessionId) => {
            cursorManager.setLocalSessionId(sessionId);
        },

        cleanup: () => {
            cursorManager.cleanup();
        },

        getAllCursors: () => {
            return cursorManager.getAllCursors();
        },

        recalculateAllCursors: () => {
            cursorManager.forceUpdateAllCursors();
        },

        // ==================== 调试工具 ====================
        debug: () => {
            console.group('🔍 远程光标系统状态（Vditor外层版）');
            console.log('初始化:', cursorManager.isInitialized);
            console.log('本地 sessionId:', cursorManager.localSessionId);
            console.log('全局 sessionId:', window.sessionid || -1);
            console.log('Vditor容器:', cursorManager.vditorContainer);
            console.log('编辑器根元素:', cursorManager.editorRoot);
            console.log('可滚动区域:', cursorManager.editorScrollable);
            console.log('远程光标数量:', cursorManager.cursors.size);
            console.log('位置缓存数量:', cursorManager.positionCache.size);
            console.log('是否正在滚动:', cursorManager.scrollState.isScrolling);
            console.log('监控状态:', cursorManager.sessionMonitor.hasRestarted ? '已重启' : '未重启');
            console.log('可见性检查:', Config.VISIBILITY_CHECK ? '开启' : '关闭');

            const perf = cursorManager.getPerformanceInfo();
            console.log('性能信息:', perf);

            const cursors = cursorManager.getAllCursors();
            if (cursors.length > 0) {
                console.group('远程光标列表:');
                cursors.forEach(cursor => {
                    const age = Math.round((Date.now() - cursor.timestamp) / 1000);
                    console.log(
                        `  ${cursor.sessionId}: (${cursor.line},${cursor.column}) - ${cursor.username} (${age}s前更新)`
                        );
                });
                console.groupEnd();
            }
            console.groupEnd();
        },

        /**
         * 测试光标位置
         */
        testPosition: (line, column, sessionId = 9999) => {
            console.log(`[CursorSystem] 测试位置: (${line},${column})`);

            const content = cursorManager.getEditorContent();
            const lines = content.split('\n');
            console.log(`内容行数: ${lines.length}, 测试行: ${line}`);

            const result = cursorManager.calculateBasePosition(line, column);
            console.log('基础位置计算结果:', result);

            cursorManager.handleRemoteCursorMove({
                session_id: sessionId,
                line: line,
                column: column,
                username: '测试光标'
            });

            return result;
        },

        clearTestCursors: () => {
            const testIds = Array.from(cursorManager.cursors.keys())
                .filter(id => id >= 9999);

            testIds.forEach(id => cursorManager.removeCursor(id));
            console.log(`[CursorSystem] 清除 ${testIds.length} 个测试光标`);
        },

        // 🔥 调整垂直偏移
        setVerticalOffset: (offset) => {
            Config.VERTICAL_OFFSET = offset;
            console.log(`[CursorSystem] 垂直偏移设置为: ${offset}px`);
            cursorManager.forceUpdateAllCursors();
            return offset;
        },

        // 🔥 查看颜色分配
        getColorAssignments: () => {
            return Array.from(cursorManager.colorManager.colorMap.entries()).map(([id, color]) => ({
                sessionId: id,
                color: color,
                contrastColor: cursorManager.colorManager.getContrastColor(color)
            }));
        },

        // 🔥 手动触发强制更新
        forceUpdate: () => {
            console.log('[CursorSystem] 手动强制更新所有光标');
            cursorManager.forceUpdateAllCursors();
        },

        // 🔥 获取滚动状态
        getScrollState: () => {
            const scrollable = cursorManager.editorScrollable;
            return {
                scrollX: scrollable ? scrollable.scrollLeft : 0,
                scrollY: scrollable ? scrollable.scrollTop : 0,
                scrollWidth: scrollable ? scrollable.scrollWidth : 0,
                scrollHeight: scrollable ? scrollable.scrollHeight : 0,
                clientWidth: scrollable ? scrollable.clientWidth : 0,
                clientHeight: scrollable ? scrollable.clientHeight : 0,
                isScrolling: cursorManager.scrollState.isScrolling
            };
        },

        // 🔥 模拟滚动测试
        testScroll: () => {
            const scrollable = cursorManager.editorScrollable;
            if (scrollable) {
                const scrollTop = scrollable.scrollTop;
                const target = scrollTop + 500;

                console.log(`[CursorSystem] 模拟滚动: ${scrollTop} -> ${target}`);

                let startTime = null;
                const duration = 1000; // 1秒

                const animateScroll = (timestamp) => {
                    if (!startTime) startTime = timestamp;
                    const elapsed = timestamp - startTime;
                    const progress = Math.min(elapsed / duration, 1);

                    // 缓动函数
                    const easeOut = 1 - Math.pow(1 - progress, 3);
                    scrollable.scrollTop = scrollTop + (target - scrollTop) * easeOut;

                    if (progress < 1) {
                        requestAnimationFrame(animateScroll);
                    }
                };

                requestAnimationFrame(animateScroll);
            }
        },

        // 🔥 新增：手动触发 sessionId 检查
        checkSessionAndRestart: () => {
            console.log('[CursorSystem] 手动触发 sessionId 检查');
            cursorManager.checkAndRestart();
        },

        // 🔥 新增：获取监控状态
        getMonitorStatus: () => {
            return {
                isMonitoring: !!cursorManager.sessionMonitor.monitorTimer,
                lastSessionId: cursorManager.sessionMonitor.lastSessionId,
                currentSessionId: cursorManager.localSessionId,
                globalSessionId: window.sessionid || -1,
                hasRestarted: cursorManager.sessionMonitor.hasRestarted,
                monitorInterval: cursorManager.sessionMonitor.monitorInterval
            };
        },
        
        setColorStrategy: (strategy) => {
            cursorManager.setColorStrategy(strategy);
        },

        reassignColors: () => {
            cursorManager.reassignColors();
        },

        showColorPreview: () => {
            cursorManager.generateColorPreview();
        },

        getColorStats: () => {
            return cursorManager.colorManager.getColorStats();
        },

        // 🔥 新增：设置监控间隔
        setMonitorInterval: (interval) => {
            cursorManager.sessionMonitor.monitorInterval = interval;
            console.log(`[CursorSystem] 监控间隔设置为: ${interval}ms`);

            // 如果正在监控，重新启动监控
            if (cursorManager.sessionMonitor.monitorTimer) {
                cursorManager.startSessionMonitor();
            }
            return interval;
        },

        // 🔥 新增：启用/禁用可见性检查
        setVisibilityCheck: (enabled) => {
            Config.VISIBILITY_CHECK = enabled;
            console.log(`[CursorSystem] 可见性检查: ${enabled ? '启用' : '禁用'}`);
            return enabled;
        }
    };

    // ==================== 自动初始化 ====================
    const autoInit = () => {
        if (!cursorManager.isInitialized) {
            if (typeof window.getCursorPosition === 'function' && typeof window.setCursorPosition ===
                'function') {
                cursorManager.init();
            } else {
                setTimeout(autoInit, 500);
            }
        }
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            setTimeout(autoInit, 1000);
        });
    } else {
        setTimeout(autoInit, 1000);
    }

    // 🔥 新增：监听全局 sessionid 变化（备用方案）
    let lastGlobalSessionId = window.sessionid || -1;
    Object.defineProperty(window, 'sessionid', {
        get() {
            return this._sessionid || -1;
        },
        set(value) {
            const oldValue = this._sessionid || -1;
            this._sessionid = value;

            // 如果从 -1 变为有效值
            if (oldValue === -1 && value > 0) {
                console.log(`[Cursor] 全局 sessionid 变化: ${oldValue} -> ${value}`);

                // 延迟触发检查，确保其他模块已经处理完毕
                setTimeout(() => {
                    if (cursorManager && typeof cursorManager.checkAndRestart === 'function') {
                        cursorManager.checkAndRestart();
                    }
                }, 100);
            }
        }
    });

    console.log('✅ 远程光标系统已加载（Vditor外层版 + sessionId监控）');
    console.log('📖 使用说明:');
    console.log('   1. CursorSystem.init({localSessionId: 123}) - 初始化');
    console.log('   2. CursorSystem.handleRemoteCursorMove(data) - 处理远程光标');
    console.log('   3. CursorSystem.testPosition(0, 0) - 测试位置');
    console.log('   4. CursorSystem.checkSessionAndRestart() - 手动检查 sessionId 并重启');
    console.log('   5. CursorSystem.debug() - 查看状态和性能');
    console.log('   6. CursorSystem.getMonitorStatus() - 查看监控状态');
    console.log('   7. CursorSystem.setVisibilityCheck(false) - 禁用可见性检查');

})();