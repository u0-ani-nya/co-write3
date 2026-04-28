/**
 * 🎵 歌单管理模块 - 动态更新 APlayer 歌单
 * 作者: GitHub Copilot
 * 日期: 2025-08-17
 * 功能: 无刷新更新网易云音乐歌单
 */

/**
 * 🎵 歌单管理器类
 */
class PlaylistManager {
    constructor() {
        this.currentPlaylistId = '812754'; // 默认歌单ID
        this.metingElement = null;
        this.statusElement = null;
        this.init();
    }

    /**
     * 🚀 初始化歌单管理器
     */
    init() {
        // 等待DOM加载完成
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', () => this.setupEventListeners());
        } else {
            this.setupEventListeners();
        }
    }

    /**
     * 🎧 设置事件监听器
     */
    setupEventListeners() {
        const playlistForm = document.getElementById('playlist-form');
        const playlistInput = document.getElementById('playlist-id');
        
        if (!playlistForm || !playlistInput) {
            console.warn('[歌单管理器] 未找到歌单表单元素');
            return;
        }

        this.statusElement = document.getElementById('playlist-status');
        this.metingElement = document.querySelector('meting-js');

        // 从当前meting-js元素获取歌单ID
        if (this.metingElement) {
            this.currentPlaylistId = this.metingElement.getAttribute('id') || this.currentPlaylistId;
            playlistInput.value = this.currentPlaylistId;
        }

        // 表单提交事件
        playlistForm.addEventListener('submit', (e) => this.handleFormSubmit(e));

        // 输入框回车事件
        playlistInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                this.handleFormSubmit(e);
            }
        });

        // 输入框粘贴事件 - 自动提取歌单ID
        playlistInput.addEventListener('paste', (e) => {
            setTimeout(() => {
                const inputValue = playlistInput.value.trim();
                const extractedId = this.extractPlaylistId(inputValue);
                if (extractedId && extractedId !== inputValue) {
                    playlistInput.value = extractedId;
                    this.showStatus('已自动提取歌单ID', 'info');
                }
            }, 10);
        });

        console.log('[歌单管理器] 初始化完成，当前歌单ID:', this.currentPlaylistId);
    }

    /**
     * 📝 处理表单提交
     */
    async handleFormSubmit(event) {
        event.preventDefault();

        const playlistInput = document.getElementById('playlist-id');
        const playlistBtn = document.querySelector('.playlist-btn');
        const inputValue = playlistInput.value.trim();

        // 从输入值中提取歌单ID
        const extractedPlaylistId = this.extractPlaylistId(inputValue);
        
        // 验证歌单ID
        if (!this.validatePlaylistId(extractedPlaylistId)) {
            return;
        }

        // 如果是相同的歌单ID，跳过更新
        if (extractedPlaylistId === this.currentPlaylistId) {
            this.showStatus('当前已是该歌单，无需更新', 'success');
            return;
        }

        // 禁用表单控件
        this.setFormDisabled(true);
        playlistBtn.textContent = '🔄 更新中...';

        this.showStatus('正在更新歌单...', 'loading');

        try {
            await this.updatePlaylist(extractedPlaylistId);
            this.showStatus('✅ 歌单更新成功！', 'success');
            this.currentPlaylistId = extractedPlaylistId;
            
            // 更新输入框显示为提取后的ID
            playlistInput.value = extractedPlaylistId;
            
        } catch (error) {
            this.showStatus('❌ 更新失败: ' + error.message, 'error');
            console.error('[歌单管理器] 更新失败:', error);
        } finally {
            // 重新启用表单控件
            setTimeout(() => {
                this.setFormDisabled(false);
                playlistBtn.textContent = '🔄 更新歌单';
            }, 1000);
        }
    }

    /**
     * 🎯 从多种格式中提取歌单ID
     * 支持的格式：
     * 1. 纯数字ID: "812754"
     * 2. 完整URL: "https://music.163.com/#/playlist?id=306576219"
     * 3. 短链接: "https://y.music.163.com/m/playlist?id=306576219"
     * 4. 带参数的: "https://music.163.com/playlist/306576219"
     * 5. 带分享链接: "https://music.163.com/playlist?id=306576219&userid=123456"
     */
    extractPlaylistId(input) {
        if (!input) return null;

        // 移除前后空格
        input = input.trim();

        // 1. 如果是纯数字，直接返回
        if (/^\d+$/.test(input)) {
            return input;
        }

        // 2. 如果是URL，尝试提取歌单ID
        if (input.includes('music.163.com')) {
            // 处理各种URL格式
            let playlistId = null;
            
            // 方法1: 从查询参数中提取
            const urlParams = new URLSearchParams(input.split('?')[1] || '');
            playlistId = urlParams.get('id');
            
            if (playlistId && /^\d+$/.test(playlistId)) {
                return playlistId;
            }
            
            // 方法2: 从路径中提取（如 /playlist/306576219）
            const pathMatch = input.match(/\/playlist\/(\d+)/);
            if (pathMatch && pathMatch[1]) {
                return pathMatch[1];
            }
            
            // 方法3: 从锚点中提取（如 #/playlist?id=306576219）
            const hashMatch = input.match(/[#&?]id=(\d+)/);
            if (hashMatch && hashMatch[1]) {
                return hashMatch[1];
            }
        }

        // 3. 如果输入中包含数字，尝试提取数字部分
        const numberMatch = input.match(/\d+/);
        if (numberMatch) {
            return numberMatch[0];
        }

        return input; // 返回原始输入，让后续验证处理
    }

    /**
     * ✅ 验证歌单ID格式
     */
    validatePlaylistId(playlistId) {
        if (!playlistId) {
            this.showStatus('请输入歌单ID或链接', 'error');
            return false;
        }

        // 允许纯数字ID
        if (!/^\d+$/.test(playlistId)) {
            this.showStatus('歌单ID格式错误（仅允许数字）', 'error');
            return false;
        }

        if (playlistId.length < 6 || playlistId.length > 15) {
            this.showStatus('歌单ID长度不合理（6-15位数字）', 'error');
            return false;
        }

        return true;
    }

    /**
     * 🔄 更新歌单（核心功能）
     */
    async updatePlaylist(newPlaylistId) {
        return new Promise((resolve, reject) => {
            try {
                // 🎯 方法1：直接更新现有meting-js元素的属性
                if (this.metingElement) {
                    console.log('[歌单管理器] 更新现有meting-js元素');
                    
                    // 保存当前播放状态
                    const wasPlaying = this.isPlayerPlaying();
                    
                    // 更新歌单ID属性
                    this.metingElement.setAttribute('id', newPlaylistId);
                    
                    // 强制重新初始化meting-js
                    if (window.MetingJSElement && this.metingElement.aplayer) {
                        this.metingElement.aplayer.destroy();
                    }
                    
                    // 重新加载meting-js
                    this.reloadMetingJS().then(() => {
                        console.log('[歌单管理器] meting-js重新加载完成');
                        resolve();
                    }).catch(reject);
                    
                } else {
                    // 🎯 方法2：创建新的meting-js元素
                    console.log('[歌单管理器] 创建新的meting-js元素');
                    this.createNewMetingElement(newPlaylistId);
                    
                    setTimeout(() => {
                        resolve();
                    }, 2000);
                }
                
            } catch (error) {
                reject(error);
            }
        });
    }

    /**
     * 🔄 重新加载meting-js组件
     */
    async reloadMetingJS() {
        return new Promise((resolve, reject) => {
            try {
                // 清除现有的aplayer实例
                if (this.metingElement && this.metingElement.aplayer) {
                    this.metingElement.aplayer.destroy();
                }
                
                // 移除并重新添加meting-js元素
                const parent = this.metingElement.parentNode;
                const newMetingElement = this.metingElement.cloneNode(true);
                
                parent.removeChild(this.metingElement);
                parent.appendChild(newMetingElement);
                
                this.metingElement = newMetingElement;
                
                // 等待新元素初始化
                let retryCount = 0;
                const checkInit = () => {
                    if (retryCount > 50) { // 最多等待5秒
                        reject(new Error('meting-js初始化超时'));
                        return;
                    }
                    
                    if (this.metingElement.aplayer) {
                        console.log('[歌单管理器] meting-js初始化完成');
                        resolve();
                    } else {
                        retryCount++;
                        setTimeout(checkInit, 100);
                    }
                };
                
                checkInit();
                
            } catch (error) {
                reject(error);
            }
        });
    }

    /**
     * 🎵 创建新的meting-js元素
     */
    createNewMetingElement(playlistId) {
        const musicPlayer = document.getElementById('music-player');
        if (!musicPlayer) {
            throw new Error('未找到音乐播放器容器');
        }

        // 移除旧的meting-js元素
        const oldMeting = musicPlayer.querySelector('meting-js');
        if (oldMeting) {
            musicPlayer.removeChild(oldMeting);
        }

        // 创建新的meting-js元素
        const newMeting = document.createElement('meting-js');
        newMeting.setAttribute('server', 'netease');
        newMeting.setAttribute('type', 'playlist');
        newMeting.setAttribute('id', playlistId);
        newMeting.setAttribute('fixed', 'true');
        newMeting.setAttribute('narrow', 'true');
        newMeting.setAttribute('autoplay', 'false');
        newMeting.setAttribute('theme', '#ad7a86');
        newMeting.setAttribute('loop', 'all');
        newMeting.setAttribute('order', 'list');
        newMeting.setAttribute('preload', 'auto');
        newMeting.setAttribute('volume', '0.7');
        newMeting.setAttribute('lrc-type', '0');

        musicPlayer.appendChild(newMeting);
        this.metingElement = newMeting;

        console.log('[歌单管理器] 新meting-js元素已创建');
    }

    /**
     * 🎵 检查播放器是否正在播放
     */
    isPlayerPlaying() {
        if (this.metingElement && this.metingElement.aplayer) {
            return !this.metingElement.aplayer.audio.paused;
        }
        return false;
    }

    /**
     * 🔧 设置表单控件状态
     */
    setFormDisabled(disabled) {
        const playlistInput = document.getElementById('playlist-id');
        const playlistBtn = document.querySelector('.playlist-btn');

        if (playlistInput) playlistInput.disabled = disabled;
        if (playlistBtn) playlistBtn.disabled = disabled;
    }

    /**
     * 💬 显示状态信息
     */
    showStatus(message, type = 'loading') {
        if (!this.statusElement) return;

        this.statusElement.textContent = message;
        this.statusElement.className = `playlist-status ${type}`;

        // 非加载状态的消息3秒后自动清除
        if (type !== 'loading') {
            setTimeout(() => {
                this.clearStatus();
            }, 3000);
        }
    }

    /**
     * 🧹 清除状态信息
     */
    clearStatus() {
        if (this.statusElement) {
            this.statusElement.textContent = '';
            this.statusElement.className = 'playlist-status';
        }
    }

    /**
     * 🔗 获取示例链接
     */
    getExampleLinks() {
        return [
            {
                text: '示例1: 纯数字ID',
                value: '812754'
            },
            {
                text: '示例2: 完整URL',
                value: 'https://music.163.com/#/playlist?id=306576219'
            },
            {
                text: '示例3: 短链接',
                value: 'https://y.music.163.com/m/playlist?id=306576219'
            },
            {
                text: '示例4: 带用户ID',
                value: 'https://music.163.com/playlist?id=306576219&userid=123456'
            }
        ];
    }
}

// 🚀 自动初始化歌单管理器
let playlistManager;

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        playlistManager = new PlaylistManager();
        window.playlistManager = playlistManager;
    });
} else {
    playlistManager = new PlaylistManager();
    window.playlistManager = playlistManager;
}

console.log('[歌单管理器] 模块加载完成');