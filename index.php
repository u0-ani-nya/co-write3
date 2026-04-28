<?php
file_put_contents('./debug_co_write.log', date('Y-m-d H:i:s') . " REQUEST: " . $_SERVER['REQUEST_URI'] . " QUERY: " . ($_SERVER['QUERY_STRING'] ?? 'empty') . "\n", FILE_APPEND);
// 调试开关
$debug = true;
ini_set('display_errors', 1);
error_reporting(E_ALL);

session_start();
define('EDIT_PASS', 'Mark_233'); // 修改为你的密码
$doc_dir = __DIR__ . "/docs";

// 调试信息
if ($debug) {
    echo "<!-- 当前脚本目录: " . __DIR__ . " -->\n";
    echo "<!-- 文档存储目录: $doc_dir -->\n";
}

// 保证目录存在和可写
if (!is_dir($doc_dir)) {
    if ($debug) echo "<!-- 尝试创建目录: $doc_dir -->\n";
    if (!mkdir($doc_dir, 0777, true)) {
        die("无法创建文档目录，请检查权限。");
    }
}
if (!is_writable($doc_dir)) {
    die("文档目录不可写，请检查权限。");
}

// 🔥 新增：密码Cookie管理函数
function setPasswordCookie($password) {
    global $debug;
    
    // 设置明文密码Cookie（供WebSocket使用）
    setcookie('co_write_password_plain', $password, time() + (86400 * 1), '/', '', false, false); // 1天有效期
    
    // 设置哈希密码Cookie（备用验证）
    $password_hash = hash('sha256', $password . 'websocket_salt');
    setcookie('co_write_password_hash', $password_hash, time() + (86400 * 1), '/', '', false, true);
    
    // 设置登录时间戳Cookie
    setcookie('co_write_login_time', time(), time() + (86400 * 1), '/', '', false, false);
    
    if ($debug) {
        echo "<!-- 密码Cookie设置完成 -->\n";
        echo "<!-- 明文密码Cookie: co_write_password_plain -->\n";
        echo "<!-- 哈希密码Cookie: co_write_password_hash -->\n";
        echo "<!-- 登录时间Cookie: co_write_login_time -->\n";
    }
}

function clearPasswordCookies() {
    setcookie('co_write_password_plain', '', time() - 3600, '/', '', false, false);
    setcookie('co_write_password_hash', '', time() - 3600, '/', '', false, true);
    setcookie('co_write_login_time', '', time() - 3600, '/', '', false, false);
}

function validateCookieAuth() {
    global $debug;
    
    // 检查是否存在登录时间Cookie
    if (!isset($_COOKIE['co_write_login_time'])) {
        if ($debug) echo "<!-- Cookie验证失败: 缺少登录时间 -->\n";
        return false;
    }
    
    // 检查登录是否过期（1天）
    $login_time = intval($_COOKIE['co_write_login_time']);
    if (time() - $login_time > 86400) {
        if ($debug) echo "<!-- Cookie验证失败: 登录已过期 -->\n";
        clearPasswordCookies();
        return false;
    }
    
    // 检查是否存在密码Cookie
    if (!isset($_COOKIE['co_write_password_plain']) && !isset($_COOKIE['co_write_password_hash'])) {
        if ($debug) echo "<!-- Cookie验证失败: 缺少密码Cookie -->\n";
        return false;
    }
    
    if ($debug) echo "<!-- Cookie验证通过 -->\n";
    return true;
}

// 🔥 新增：处理退出登录
if (isset($_GET['logout'])) {
    session_destroy();
    clearPasswordCookies();
    if ($debug) echo "<!-- 用户退出登录 -->\n";
    header("Location: index.php");
    exit;
}

// 获取下一个可用的文档序号
function get_next_doc_number($doc_dir) {
    global $debug;
    $files = scandir($doc_dir);
    $used_numbers = [];
    
    foreach ($files as $file) {
        if (preg_match('/^(new_)?doc(\d+)\.txt$/', $file, $matches)) {
            $used_numbers[] = intval($matches[2]);
        }
    }
    
    // 找到最小的未使用编号
    $next_number = 1;
    while (in_array($next_number, $used_numbers)) {
        $next_number++;
    }
    
    if ($debug) {
        echo "<!-- 已使用序号: " . implode(',', $used_numbers) . " -->\n";
        echo "<!-- 下一个可用序号: $next_number -->\n";
    }
    
    return $next_number;
}

// 获取最新的空文档（new_开头的文档）
function get_latest_empty_doc($doc_dir) {
    global $debug;
    $files = scandir($doc_dir);
    $empty_docs = [];
    
    foreach ($files as $file) {
        if (preg_match('/^new_doc(\d+)\.txt$/', $file, $matches)) {
            $empty_docs[] = [
                'number' => intval($matches[1]),
                'filename' => $file
            ];
        }
    }
    
    if ($debug) {
        echo "<!-- 发现空文档: " . count($empty_docs) . " 个 -->\n";
        foreach ($empty_docs as $doc) {
            echo "<!-- 空文档: " . $doc['filename'] . " -->\n";
        }
    }
    
    if (empty($empty_docs)) {
        return null;
    }
    
    // 按序号排序，获取最大序号的空文档
    usort($empty_docs, function($a, $b) {
        return $b['number'] - $a['number'];
    });
    
    return 'new_doc' . $empty_docs[0]['number'];
}

// 检查docid是否存在（包括new_和普通格式）
function doc_exists($doc_dir, $docid) {
    global $debug;
    
    // 检查普通格式
    if (file_exists("$doc_dir/$docid.txt")) {
        if ($debug) echo "<!-- 找到普通格式文档: $doc_dir/$docid.txt -->\n";
        return "$doc_dir/$docid.txt";
    }
    // 检查new_格式
    if (file_exists("$doc_dir/new_$docid.txt")) {
        if ($debug) echo "<!-- 找到new_格式文档: $doc_dir/new_$docid.txt -->\n";
        return "$doc_dir/new_$docid.txt";
    }
    
    if ($debug) echo "<!-- 文档不存在: $docid -->\n";
    return false;
}

// 🔥 修改：登录处理（支持Cookie自动登录）
if (!isset($_SESSION['is_login']) || $_SESSION['is_login'] !== true) {
    // 🔥 首先尝试Cookie自动登录
    if (validateCookieAuth()) {
        $_SESSION['is_login'] = true;
        if ($debug) echo "<!-- Cookie自动登录成功 -->\n";
    } else {
        // Cookie验证失败，显示登录表单
        $error = '';
        if ($_SERVER['REQUEST_METHOD'] === 'POST') {
            if (isset($_POST['password']) && $_POST['password'] === EDIT_PASS) {
                $_SESSION['is_login'] = true;
                
                // 🔥 设置密码Cookie
                setPasswordCookie($_POST['password']);
                
                if ($debug) echo "<!-- 手动登录成功，密码已存储到Cookie -->\n";
                header("Location: ./");
                exit;
            } else {
                $error = "密码错误";
                // 清除可能存在的无效Cookie
                clearPasswordCookies();
            }
        }
        ?>
        <!DOCTYPE html>
        <html>
        <head>
            <title>一起写 - 登录</title>
            <link rel="icon" href="./favicon.ico">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <link rel="stylesheet" href="./css/styles.css">
            <style>
                .login-center {
                    position: fixed;
                    top: 50%;
                    left: 50%;
                    transform: translate(-50%, -50%);
                    padding: 30px;
                    border-radius: 10px;
                    text-align: center;
                    min-width: 300px;
                }
                .login-center h3 {
                    margin-bottom: 20px;
                }
                .login-center input[type="password"] {
                    width: 200px;
                    padding: 10px;
                    margin: 10px 0;
                    border: 2px solid #ddd;
                    border-radius: 5px;
                    font-size: 16px;
                }
                .login-center input[type="submit"] {
                    width: 100px;
                    padding: 10px;
                    margin: 10px 0;
                    background: #007cba;
                    color: white;
                    border: none;
                    border-radius: 5px;
                    cursor: pointer;
                    font-size: 16px;
                }
                .login-center input[type="submit"]:hover {
                    background: #005a87;
                }
                .error-message {
                    color: #d32f2f;
                    margin-top: 10px;
                }
                .login-info {
                    font-size: 12px;
                    color: #666;
                    margin-top: 15px;
                }
            </style>
        </head>
        <body>
            <div class="login-center">
                <form method="POST">
                    <h3>请输入密码：</h3>
                    <input type="password" name="password" placeholder="请输入密码" required />
                    <br>
                    <input type="submit" value="登录" />
                    <?php if ($error) echo "<p class='error-message'>$error</p>"; ?>
                    <div class="login-info">
                         一起写-登 录
                    </div>
                </form>
            </div>
            
            <script>
                // 检查是否是从会话过期跳转过来的
                const urlParams = new URLSearchParams(window.location.search);
                if (urlParams.get('expired') === '1') {
                    alert('会话已过期，请重新登录');
                    // 清除URL参数
                    window.history.replaceState({}, document.title, window.location.pathname);
                }
                
                // 自动聚焦到密码输入框
                document.querySelector('input[name="password"]').focus();
            </script>
        </body>
        </html>
        <?php
        exit;
    }
}

// 🔥🔥🔥 关键修复：完全移除任何自动清理和重命名逻辑
// ⚠️ 不再调用 cleanup_orphaned_new_docs() 函数
// ⚠️ 不再执行任何自动文件操作
// ⚠️ 让文档保持原始状态，只有用户点击编辑按钮才处理

// 直接从URL提取docid
$url_docid = $_GET['doc'] ?? null;
$default_content = "# 新文档标题\n\n开始编写你的内容..."; // 默认新文档内容

echo "<!-- DEBUG START -->";
echo "<!-- url_docid from GET: [" . ($url_docid ?? 'NULL') . "] -->";
echo "<!-- REQUEST_URI: [" . $_SERVER['REQUEST_URI'] . "] -->";
echo "<!-- QUERY_STRING: [" . ($_SERVER['QUERY_STRING'] ?? 'empty') . "] -->";
echo "<!-- DEBUG END -->";

if ($debug) {
    echo "<!-- 从URL提取的docid: $url_docid -->\n";
    echo "<!-- ⚠️ 不执行任何自动清理操作 -->\n";
}

// 文档处理逻辑
if ($url_docid) {
    // 验证 docid 格式（只允许 doc + 数字）
    if (!preg_match('/^doc\d+$/', $url_docid)) {
        if ($debug) echo "<!-- 无效的 docid 格式: $url_docid，跳转到主页 -->\n";
        header("Location: ./");
        exit;
    }
    
    if ($debug) echo "<!-- 处理URL docid: $url_docid -->\n";
    
    $filename = doc_exists($doc_dir, $url_docid);
    
    if ($filename) {
        $content = file_get_contents($filename);
        if ($debug) echo "<!-- 打开已存在文档: $filename -->\n";
        
        // 判断是否为new_开头的文档（需要标记脏位）
        $is_new_doc = strpos(basename($filename), 'new_') === 0;
        
        if ($debug) {
            echo "<!-- 文件名: " .basename($filename) . " -->\n";
            echo "<!-- 是否为新文档: " . ($is_new_doc ? 'true' : 'false') . " -->\n";
            echo "<!-- 实际文件路径: $filename -->\n";
        }
        
    } else {
        if ($debug) echo "<!-- 文档不存在: $url_docid，跳转到主页 -->\n";
        header("Location: ./");
        exit;
    }
} else {
    // 🔥 修复主页逻辑：严格控制文档创建
    $latest_empty_doc = get_latest_empty_doc($doc_dir);
    
    if ($latest_empty_doc) {
        // 存在空文档，跳转到该文档，绝对不创建新文档
        $clean_docid = str_replace('new_', '', $latest_empty_doc);
        if ($debug) echo "<!-- 存在空文档 $latest_empty_doc，跳转到 $clean_docid，绝对不创建新文档 -->\n";
        header("Location:?doc=$clean_docid");
        exit;
    }
    
    // 只有在没有任何空文档时才创建新的空文档
    $next_number = get_next_doc_number($doc_dir);
    $new_docid = "new_doc$next_number";
    $filename = "$doc_dir/$new_docid.txt";
    $clean_docid = "doc$next_number";
    
    if ($debug) echo "<!-- 没有任何空文档，创建唯一新空文档: $filename，序号: $next_number -->\n";
    if (file_put_contents($filename, $default_content) === false) {
        die("无法写入新文档文件，请检查目录权限。");
    }
    
    header("Location:?doc=$clean_docid");
    exit;
}

// 直接使用URL中的docid
$docid = $url_docid;

if ($debug) {
    echo "<!-- 最终确定的docid: $docid -->\n";
}
?>
<!DOCTYPE html>
<html>
<head>
    <title>一起写 - 编辑区</title>
    <link rel="icon" href="./favicon.ico">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <link rel="stylesheet" href="./css/APlayer.min.css">
    <script src="./js/APlayer.min.js"></script>
    <script src="./js/Meting.min.js"></script>
    <!-- 🎯 引入拆分的CSS文件 -->
    <link rel="stylesheet" href="./css/styles.css">
    <!-- 🎯 引入 wangeditor CSS 和 JS -->
    <link rel="stylesheet" href="./css/wang.css">
    <script src="./js/wang.js"></script>
    <script src="./js/initwang.js"></script>
    <!-- 🔥 引入修改后的同步脚本 -->
    <script src="./js/sync2.js"></script>
    <script src="./js/ajax.js"></script>
    <script src="./js/playlist.js"></script>
    <script src="./js/cursor.js"></script>
</head>
<body>
    <div id="container">
        <button id="sidebar-toggle" onclick="toggleSidebar()">
            📚 <span class="btn-text">书架</span>
        </button>
        
        <div class="sidebar-overlay" onclick="closeSidebar()"></div>
        
        <div id="bookshelf-panel">
            <?php include "bookshelf.php"; ?>
        </div>
        <div id="editor-panel">
            <!-- 🎯 编辑器控制栏 -->
            <div class="editor-controls" id="editor-controls">
                <div class="controls-top">
                    <button id="mode-toggle" onclick="toggleEditMode()">🔒 锁定</button>
                    <button id="logout-btn" onclick="confirmLogout()">🚪 退出</button>
                </div>
                <br>
            </div>
            
            <!-- 编辑器内容区（仅wangEditor） -->
            <div class="editor-content" id="editor-content">
                <!-- wangEditor 容器将自动插入到此处 -->
                <div id="editor-lock-overlay" class="editor-lock-overlay">
                    <div class="editor-lock-message">
                        <div style="font-size: 24px; margin-bottom: 8px;">🔒</div>
                        <div>文档已锁定</div>
                        <div style="font-size: 12px; margin-top: 4px; opacity: 0.8;">点击"解锁"按钮开始编辑</div>
                    </div>
                </div>
                <div id="char-count-container" style="margin-top: 10px;"></div>
            </div>
    
    <div id="statusbar"></div>
    
    <div id="music-player">
        <meting-js
          server="netease"
          type="playlist"
          id="812754"
          fixed="true"
          narrow="true"
          autoplay="false"
          theme="#ad7a86"
          loop="all"
          order="list"
          preload="auto"
          volume="0.7"
          lrc-type="0">
        </meting-js>
    </div>
    
    <script>
        // ==================== 全局变量 ====================
        let isEditMode = false; // wangEditor 默认锁定
        let isSidebarOpen = false;
        let statusBarTimer = null;
        let isNewDoc = <?php echo isset($is_new_doc) && $is_new_doc ? 'true' : 'false'; ?>;
        let docId = new URLSearchParams(window.location.search).get('doc') || "<?php echo $docid; ?>";
        let hasUserClickedEdit = false;
        let wangEditorInstance = null; // wangEditor 实例
        window.docId = docId;
        window.isNewDoc = isNewDoc;
        window.hasUserClickedEdit = hasUserClickedEdit;
        
        // 🔥 新增：会话管理相关变量
        let sessionCheckInterval = null;
        let lastPasswordCheck = Date.now();
        
        // ==================== 工具函数 ====================
        // 替换现有的 logDebug 函数或在文件开头添加
function logDebug(message, data) {
    const timestamp = new Date().toLocaleTimeString();
    let output = `[${timestamp}] ${message}`;
    
    if (data !== undefined && data !== null) {
        try {
            if (typeof data === 'object') {
                output += ' ' + JSON.stringify(data);
            } else {
                output += ' ' + String(data);
            }
        } catch (e) {
            output += ' [无法序列化数据]';
        }
    }
    
    console.log('[调试]', output);
}
        
        // 🔥 新增：获取Cookie函数
        function getCookie(name) {
            let match = document.cookie.match(new RegExp('(^| )' + name + '=([^;]+)'));
            if (match) return decodeURIComponent(match[2]);
            return null;
        }
        
        // 🔥 新增：获取Cookie中的密码
        function getCookiePassword() {
            return getCookie('co_write_password_plain') || getCookie('co_write_password_hash');
        }
        
        // 🔥 新增：验证会话状态
        function validateSession() {
            const password = getCookiePassword();
            const loginTime = getCookie('co_write_login_time');
            
            if (!password || !loginTime) {
                logDebug('会话验证失败: 缺少必要的Cookie');
                handleSessionExpired();
                return false;
            }
            
            // 检查登录是否过期（24小时 = 86400秒）
            const now = Math.floor(Date.now() / 1000);
            const loginTimestamp = parseInt(loginTime);
            
            if (now - loginTimestamp > 86400) {
                logDebug('会话验证失败: 登录已过期');
                handleSessionExpired();
                return false;
            }
            
            logDebug('会话验证通过');
            return true;
        }
        
        // 🔥 新增：处理会话过期
        function handleSessionExpired() {
            if (sessionCheckInterval) {
                clearInterval(sessionCheckInterval);
            }
            showStatusBar('会话已过期，即将跳转到登录页面...');
            
            setTimeout(() => {
                alert('会话已过期，请重新登录');
                window.location.href = 'index.php?expired=1';
            }, 2000);
        }
        
        // 🔥 新增：开始会话检查
        function startSessionCheck() {
            // 每60秒检查一次会话状态
            sessionCheckInterval = setInterval(() => {
                const now = Date.now();
                
                // 避免频繁检查
                if (now - lastPasswordCheck < 60000) return;
                
                lastPasswordCheck = now;
                
                if (!validateSession()) {
                    logDebug('定期会话检查失败');
                }
            }, 60000); // 60秒
            
            logDebug('会话检查已启动');
        }
        
        // 🔥 新增：停止会话检查
        function stopSessionCheck() {
            if (sessionCheckInterval) {
                clearInterval(sessionCheckInterval);
                sessionCheckInterval = null;
                logDebug('会话检查已停止');
            }
        }
        
        // 🔥 新增：退出登录确认
        function confirmLogout() {
            const shouldLogout = confirm('确定要退出登录吗？\n这将清除所有会话信息。');
            
            if (shouldLogout) {
                logDebug('用户确认退出登录');
                logout();
            }
        }
        
        // 🔥 新增：执行退出登录
        function logout() {
            stopSessionCheck();
            showStatusBar('正在退出登录...');
            
            // 清理前端状态
            if (typeof cleanup === 'function') {
                cleanup();
            }
            
            // 跳转到登录页面
            setTimeout(() => {
                window.location.href = 'index.php?logout=1';
            }, 1000);
        }
        
        // ==================== 状态栏函数 ====================
        function showStatusBar(message) {
            const statusbar = document.getElementById('statusbar');
            const musicPlayer = document.getElementById('music-player');
            
            if (message && message.trim() !== '') {
                statusbar.textContent = message;
                statusbar.classList.add('show');
                musicPlayer.classList.add('statusbar-active');
                
                if (statusBarTimer) {
                    clearTimeout(statusBarTimer);
                }
                
                if (!message.includes('已连接') && !message.includes('正在连接') && !message.includes('正在标记') && !message.includes('过期')) {
                    statusBarTimer = setTimeout(() => {
                        hideStatusBar();
                    }, 3000);
                }
            }
        }
        
        function hideStatusBar() {
            const statusbar = document.getElementById('statusbar');
            const musicPlayer = document.getElementById('music-player');
            
            statusbar.classList.remove('show');
            musicPlayer.classList.remove('statusbar-active');
            
            if (statusBarTimer) {
                clearTimeout(statusBarTimer);
                statusBarTimer = null;
            }
        }
        
        // ==================== 编辑模式切换（优化：始终锁定，点击解锁才可编辑） ====================
// 🔥 修复：编辑模式切换函数（针对 wangEditor）
async function toggleEditMode() {
    if (!validateSession()) return;
    
    const modeToggle = document.getElementById('mode-toggle');
    const lockOverlay = document.getElementById('editor-lock-overlay');
    
    if (!isEditMode) {
        // 当前为锁定，点击后解锁
        isEditMode = true;
        logDebug('点击解锁，编辑器可编辑');
        
        // 启用编辑器
        if (wangEditorInstance) {
            try {
                if (wangEditorInstance.enable) {
                    wangEditorInstance.enable();
                } else if (wangEditorInstance.setConfig) {
                    wangEditorInstance.setConfig({
                        readOnly: false
                    });
                }
                logDebug('✅ 编辑器已启用');
            } catch (e) {
                logDebug('启用编辑器失败:', e);
            }
        }
        
        // 隐藏遮罩
        if (lockOverlay) {
            lockOverlay.classList.add('hidden');
            logDebug('✅ 解锁：遮罩已隐藏');
        }
        
        // 更新按钮为"锁定"
        if (modeToggle) {
            modeToggle.innerHTML = '🔒 锁定';
            modeToggle.style.background = 'var(--button-bg)';
            logDebug('✅ 按钮更新为"锁定"');
        }
        
        showStatusBar('编辑器已解锁，可以编辑');
        
        // 如果是新文档，标记为已编辑
        await markDocumentAsEdited();
        
    } else {
        // 当前为解锁，点击后重新锁定
        isEditMode = false;
        logDebug('点击锁定，编辑器只读');
        
        // 禁用编辑器
        if (wangEditorInstance) {
            try {
                if (wangEditorInstance.disable) {
                    wangEditorInstance.disable();
                } else if (wangEditorInstance.setConfig) {
                    wangEditorInstance.setConfig({
                        readOnly: true
                    });
                }
                logDebug('✅ 编辑器已禁用');
            } catch (e) {
                logDebug('禁用编辑器失败:', e);
            }
        }
        
        // 显示遮罩
        if (lockOverlay) {
            lockOverlay.classList.remove('hidden');
            logDebug('✅ 锁定：遮罩已显示');
        }
        
        // 更新按钮为"解锁"
        if (modeToggle) {
            modeToggle.innerHTML = '🔓 解锁';
            modeToggle.style.background = '#4CAF50';
            logDebug('✅ 按钮更新为"解锁"');
        }
        
        showStatusBar('编辑器已锁定，只读模式');
    }
}
        
        // ==================== 文档标记函数 ====================
        async function markDocumentAsEdited() {
            if (hasUserClickedEdit) {
                logDebug('文档已经被标记过，跳过重复操作');
                return;
            }
            
            if (!isNewDoc) {
                logDebug('文档不是新文档，跳过标记操作');
                return;
            }
            
            logDebug('用户开始编辑新文档，开始标记文档为已编辑状态');
            hasUserClickedEdit = true;
            showStatusBar('正在标记文档...');
            
            try {
                const response = await fetch('file_operations.php', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/x-www-form-urlencoded',
                    },
                    body: 'action=mark_edited&docid=' + encodeURIComponent(docId)
                });
                
                const result = await response.text();
                logDebug('服务器响应: ' + result);
                
                if (result.includes('success')) {
                    isNewDoc = false;
                    showStatusBar('文档已标记为编辑状态');
                    
                    setTimeout(() => {
                        logDebug('发送 WebSocket 加入请求');
                        if (typeof window.sendJoinReliable === 'function') {
                            window.sendJoinReliable();
                        }
                        // 无需刷新页面
                    }, 1000);
                } else {
                    showStatusBar('标记失败: ' + result);
                    hasUserClickedEdit = false;
                }
                
            } catch (error) {
                logDebug('标记文档失败: ' + error.message);
                showStatusBar('标记文档失败: ' + error.message);
                hasUserClickedEdit = false;
            }
        }
        
        // ==================== 侧边栏控制 ====================
        function toggleSidebar() {
            const sidebar = document.getElementById('bookshelf-panel');
            const editorPanel = document.getElementById('editor-panel');
            const overlay = document.querySelector('.sidebar-overlay');
            const toggleBtn = document.getElementById('sidebar-toggle');
            const musicPlayer = document.getElementById('music-player');
            
            if (window.innerWidth <= 768) {
                // 📱 移动端：同步显示/隐藏播放器
                isSidebarOpen = !isSidebarOpen;
                if (isSidebarOpen) {
                    sidebar.classList.add('show');
                    overlay.classList.add('show');
                    toggleBtn.innerHTML = '✕ <span class="btn-text">关闭书架</span>';
                    // 🎵 移动端：显示播放器
                    if (musicPlayer) musicPlayer.style.display = 'block';
                } else {
                    sidebar.classList.remove('show');
                    overlay.classList.remove('show');
                    toggleBtn.innerHTML = '📚 <span class="btn-text">书架</span>';
                    // 🎵 移动端：隐藏播放器
                    if (musicPlayer) musicPlayer.style.display = 'none';
                }
            } else {
                // 💻 PC端：只控制书架，不控制播放器
                isSidebarOpen = !isSidebarOpen;
                if (isSidebarOpen) {
                    sidebar.classList.remove('hidden');
                    editorPanel.classList.remove('expanded');
                    toggleBtn.innerHTML = '📚 <span class="btn-text">书架</span>';
                } else {
                    sidebar.classList.add('hidden');
                    editorPanel.classList.add('expanded');
                    toggleBtn.innerHTML = '📖 <span class="btn-text">展开书架</span>';
                    toggleBtn.classList.add('desktop');
                }
            }
        }
        
        function closeSidebar() {
            if (window.innerWidth <= 768 && isSidebarOpen) {
                toggleSidebar();
            }
        }
        
 


// ==================== wangEditor 初始化 ====================
function initWangEditor() {
    logDebug('开始初始化 wangEditor');
    
    try {
        // 1. 首先等待 wangEditor 加载完成
        if (typeof window.wangEditor === 'undefined') {
            showStatusBar('等待 wangEditor 加载...');
            setTimeout(initWangEditor, 100); // 100ms 后重试
            return;
        }
        
        // 2. 获取编辑器区域
        const editorContentDiv = document.getElementById('editor-content');
        if (!editorContentDiv) {
            showStatusBar('找不到编辑器挂载点');
            return;
        }
        
        // 🔥 修复：不再暴力替换整个结构，而是检查并创建必要的容器
        // 检查是否已经有编辑器容器
        let editorWrapper = document.getElementById('editor-wrapper');
        let toolbarContainer = document.getElementById('toolbar-container');
        let editorContainer = document.getElementById('editor-container');
        
        if (!editorWrapper) {
            editorWrapper = document.createElement('div');
            editorWrapper.id = 'editor-wrapper';
            editorWrapper.style.border = '1px solid #ccc';
            editorWrapper.style.zIndex = '100';
            editorContentDiv.insertBefore(editorWrapper, editorContentDiv.firstChild);
        }
        
        if (!toolbarContainer) {
            toolbarContainer = document.createElement('div');
            toolbarContainer.id = 'toolbar-container';
            toolbarContainer.style.borderBottom = '1px solid #ccc';
            editorWrapper.appendChild(toolbarContainer);
        }
        
        if (!editorContainer) {
            editorContainer = document.createElement('div');
            editorContainer.id = 'editor-container';
            editorContainer.style.height = '500px';
            editorWrapper.appendChild(editorContainer);
        }
        
        // 3. 获取 PHP 中的文档内容（注意转义）
        const phpContent = `<?php 
            if (isset($content)) {
                // 移除可能存在的 BOM 和其他特殊字符
                $cleanContent = htmlspecialchars($content);
                // 如果是 Markdown，需要适当处理
                if (strpos($cleanContent, '# ') === 0) {
                    // Markdown 标题，保持原样
                    echo $cleanContent;
                } else {
                    echo $cleanContent;
                }
            } else {
                echo '<p><br></p>';
            }
        ?>`;
        
        // 4. 初始化 wangEditor
        const { createEditor, createToolbar } = window.wangEditor;
        
        const editorConfig = {
            placeholder: '请输入内容...',
            readOnly: true, // 🔥 初始为只读（锁定状态）
            onChange: (editor) => {
                const html = editor.getHtml();
                logDebug('编辑器内容变化:', html.length + '字符');
                
                // 🔥 触发同步检测
                if (typeof window.detectAndSyncChanges === 'function') {
                    if (window._editorChangeDebounceTimer) {
                        clearTimeout(window._editorChangeDebounceTimer);
                    }
                    window._editorChangeDebounceTimer = setTimeout(() => {
                        window.detectAndSyncChanges('wang-editor-change');
                    }, 50);
                }
            },
            onFocus: () => {
                logDebug('编辑器获得焦点');
            },
            onBlur: () => {
                logDebug('编辑器失去焦点');
            }
        };
        
        // 创建编辑器实例
        const editor = createEditor({
            selector: '#editor-container',
            html: phpContent || '<p><br></p>',
            config: editorConfig,
            mode: 'default',
        });
        
        // 创建工具栏
        const toolbar = createToolbar({
            editor: editor,
            selector: '#toolbar-container',
            config: {},
            mode: 'default',
        });
        
        // 5. 保存实例引用
        wangEditorInstance = editor;
        
        // 🔥 修复：确保锁定遮罩层存在且正确设置
        const lockOverlay = document.getElementById('editor-lock-overlay');
        const modeToggle = document.getElementById('mode-toggle');
        
        // 设置初始状态为只读（锁定）
        isEditMode = false;
        
        // 确保编辑器禁用（只读模式）
        if (wangEditorInstance && wangEditorInstance.disable) {
            wangEditorInstance.disable();
        }
        
        // 🔥 关键修复：确保遮罩层在正确位置且可见
        if (lockOverlay) {
            // 确保遮罩层在编辑器容器之上
            lockOverlay.style.position = 'absolute';
            lockOverlay.style.top = '0';
            lockOverlay.style.left = '0';
            lockOverlay.style.width = '100%';
            lockOverlay.style.height = '100%';
            lockOverlay.style.zIndex = '1'; // 🔥 确保在编辑器之上
        }
    if (lockOverlay) {
    // 确保遮罩层在编辑器容器之上
    lockOverlay.style.position = 'absolute';
    lockOverlay.style.top = '0';
    lockOverlay.style.left = '0';
    lockOverlay.style.width = '100%';
    lockOverlay.style.height = '100%';
    lockOverlay.style.zIndex = '1'; // 🔥 确保在编辑器之上
        } else {
            logDebug('❌ 锁定遮罩元素未找到！');
            // 尝试重新创建遮罩
            createLockOverlayIfMissing();
        }
        
        // 更新按钮状态
        if (modeToggle) {
            if (isNewDoc) {
                modeToggle.innerHTML = '🔓 解锁';
                modeToggle.style.background = '#4CAF50';
            } else {
                modeToggle.innerHTML = '🔒 锁定';
                modeToggle.style.background = 'var(--button-bg)';
            }
        }
        
        logDebug('wangEditor 初始化成功');
        showStatusBar('编辑器准备就绪');
        
        // 🔥 导出调试函数
        window.debugWangEditor = function() {
            console.log('=== wangEditor 调试信息 ===');
            console.log('实例:', wangEditorInstance);
            console.log('当前docId:', docId);
            console.log('是否为新文档:', isNewDoc);
            console.log('当前编辑模式:', isEditMode ? '可编辑' : '只读');
            console.log('遮罩元素:', document.getElementById('editor-lock-overlay'));
            console.log('遮罩是否隐藏:', document.getElementById('editor-lock-overlay')?.classList.contains('hidden'));
            console.log('编辑器容器:', {
                wrapper: document.getElementById('editor-wrapper'),
                toolbar: document.getElementById('toolbar-container'),
                editor: document.getElementById('editor-container')
            });
            console.log('可用方法:', {
                disable: typeof wangEditorInstance?.disable,
                enable: typeof wangEditorInstance?.enable,
                getHtml: typeof wangEditorInstance?.getHtml,
                setHtml: typeof wangEditorInstance?.setHtml
            });
        };
        
       // 初始化编辑器状态
initEditorState();
return editor;
        
    } catch (error) {
        logDebug('wangEditor 初始化失败: ' + error.message);
        showStatusBar('编辑器初始化失败: ' + error.message);
        console.error('wangEditor 错误详情:', error);
    }
}


// 🔥 新增：检查并创建锁定遮罩层
function createLockOverlayIfMissing() {
    const editorContentDiv = document.getElementById('editor-content');
    if (!editorContentDiv) return null;
    
    // 检查是否已存在
    let lockOverlay = document.getElementById('editor-lock-overlay');
    if (lockOverlay) return lockOverlay;
    
    logDebug('创建缺失的锁定遮罩层...');
    
    // 创建遮罩层
    lockOverlay = document.createElement('div');
    lockOverlay.id = 'editor-lock-overlay';
    lockOverlay.className = 'editor-lock-overlay';
    
    // 设置样式
    lockOverlay.style.position = 'absolute';
    lockOverlay.style.top = '0';
    lockOverlay.style.left = '0';
    lockOverlay.style.width = '100%';
    lockOverlay.style.height = '100%';
    lockOverlay.style.backgroundColor = 'rgba(255, 255, 255, 0.9)';
    lockOverlay.style.display = 'flex';
    lockOverlay.style.justifyContent = 'center';
    lockOverlay.style.alignItems = 'center';
    lockOverlay.style.zIndex = '200';
    lockOverlay.style.cursor = 'not-allowed';
    lockOverlay.style.backdropFilter = 'blur(3px)';
    
    // 创建消息内容
    const messageDiv = document.createElement('div');
    messageDiv.className = 'editor-lock-message';
    messageDiv.style.textAlign = 'center';
    messageDiv.style.color = '#666';
    
    messageDiv.innerHTML = `
        <div style="font-size: 24px; margin-bottom: 8px;">🔒</div>
        <div>文档已锁定</div>
        <div style="font-size: 12px; margin-top: 4px; opacity: 0.8;">点击"解锁"按钮开始编辑</div>
    `;
    
    lockOverlay.appendChild(messageDiv);
    
    // 添加到编辑器内容区
    editorContentDiv.appendChild(lockOverlay);
    
    logDebug('✅ 锁定遮罩层已创建');
    return lockOverlay;
}
   
// ==================== 初始化编辑器状态 ====================
function initEditorState() {
    const modeToggle = document.getElementById('mode-toggle');
    const lockOverlay = document.getElementById('editor-lock-overlay');
    
    logDebug('初始化编辑器状态（强制锁定）:', {
        isNewDoc: isNewDoc,
        lockOverlayExists: !!lockOverlay,
        modeToggleExists: !!modeToggle
    });
    
    // 🔥🔥🔥 强制锁定：无论新旧文档，初始都为锁定状态
    isEditMode = false;
    
    // 禁用编辑器
    if (wangEditorInstance) {
        try {
            if (wangEditorInstance.disable) {
                wangEditorInstance.disable();
            } else if (wangEditorInstance.setConfig) {
                wangEditorInstance.setConfig({
                    readOnly: true
                });
            }
            logDebug('✅ 编辑器已禁用（强制锁定）');
        } catch (e) {
            logDebug('禁用编辑器失败:', e);
        }
    }
    
    // 显示遮罩层
    if (lockOverlay) {
        lockOverlay.classList.remove('hidden');
        logDebug('✅ 遮罩已显示（强制锁定）');
    } else {
        createLockOverlayIfMissing();
        logDebug('重新创建遮罩层');
    }
    
    // 更新按钮为"解锁"
    if (modeToggle) {
        modeToggle.innerHTML = '🔓 解锁';
        modeToggle.style.background = '#4CAF50';
        logDebug('✅ 按钮更新为"解锁"');
    }
    
    logDebug('所有文档初始状态：已锁定');
    showStatusBar('文档已锁定，点击"解锁"按钮开始编辑');
}

// 🔥 添加辅助函数
function getCurrentDocIdFromUrl() {
    const params = new URLSearchParams(window.location.search);
    return params.get('doc') || docId || 'unknown';
}

function processImageUrl(url, docid) {
    // 如果已经是完整URL，直接返回
    if (url.startsWith('http')) return url;
    
    // 处理相对路径
    let processedUrl = url;
    
    // 去除开头的 ./
    if (processedUrl.startsWith('./')) {
        processedUrl = processedUrl.substring(2);
    }
    
    // 确保路径包含正确的文档ID目录
    const expectedPath = `uploads/${docid}/`;
    if (!processedUrl.includes(expectedPath)) {
        // 尝试修正路径
        const fileName = processedUrl.split('/').pop();
        processedUrl = `uploads/${docid}/${fileName}`;
    }
    
    // 确保以 / 开头
    if (!processedUrl.startsWith('/')) {
        processedUrl = '/' + processedUrl;
    }
    
    return processedUrl;
}



        
        // ==================== 页面初始化 ====================
        window.addEventListener('DOMContentLoaded', function() {
            logDebug('页面加载完成，开始初始化');
            logDebug('URL docid: ' + new URLSearchParams(window.location.search).get('doc'));
            logDebug('PHP传递的docid: <?php echo $docid; ?>');
            logDebug('最终使用的docId: ' + docId);
            logDebug('isNewDoc: ' + isNewDoc);
            
            // 🔥 新增：初始化时验证会话并启动检查
            if (!validateSession()) {
                logDebug('初始化时会话验证失败');
                return;
            }
            
            startSessionCheck();
            
            // 🔥 初始化时更新书架高亮
            updateInitialBookshelfHighlight();
            
            // 设置侧边栏初始状态
            if (window.innerWidth > 768) {
                isSidebarOpen = true;
            } else {
                isSidebarOpen = false;
            }
            
            showStatusBar('正在初始化编辑器...');
            
            // 初始化 wangEditor
            initWangEditor();

            
            // 🎵 新增：移动端初始隐藏播放器
            const musicPlayer = document.getElementById('music-player');
            if (musicPlayer && window.innerWidth <= 768) {
                // 移动端：根据书架状态决定是否显示
                const bookshelfPanel = document.getElementById('bookshelf-panel');
                if (bookshelfPanel && bookshelfPanel.classList.contains('show')) {
                    musicPlayer.style.display = 'block';
                } else {
                    musicPlayer.style.display = 'none';
                }
            }
        });
        
        // ==================== 辅助函数 ====================
        function updateInitialBookshelfHighlight() {
            const currentDocId = docId;
            if (!currentDocId) {
                logDebug('初始化高亮：docId 为空');
                return;
            }
            
            const links = document.querySelectorAll('.bookshelf-link');
            let foundActive = false;
            
            links.forEach(function(link) {
                const linkDocId = link.getAttribute('data-docid');
                if (linkDocId === currentDocId) {
                    link.classList.add('active');
                    foundActive = true;
                    logDebug('初始化高亮：激活 ' + linkDocId);
                } else {
                    link.classList.remove('active');
                }
            });
            
            if (!foundActive) {
                logDebug('初始化高亮：未找到匹配的文档 ' + currentDocId);
            }
        }
        
        // ==================== 窗口调整事件 ====================
        window.addEventListener('resize', function() {
            const sidebar = document.getElementById('bookshelf-panel');
            const editorPanel = document.getElementById('editor-panel');
            const overlay = document.querySelector('.sidebar-overlay');
            const toggleBtn = document.getElementById('sidebar-toggle');
            
            if (window.innerWidth > 768) {
                sidebar.classList.remove('show');
                overlay.classList.remove('show');
                if (isSidebarOpen) {
                    sidebar.classList.remove('hidden');
                    editorPanel.classList.remove('expanded');
                    toggleBtn.innerHTML = '📚 <span class="btn-text">书架</span>';
                } else {
                    toggleBtn.innerHTML = '📖 <span class="btn-text">展开书架</span>';
                }
            } else {
                sidebar.classList.remove('hidden');
                editorPanel.classList.remove('expanded');
                toggleBtn.classList.remove('desktop');
                if (isSidebarOpen) {
                    sidebar.classList.add('show');
                    overlay.classList.add('show');
                    toggleBtn.innerHTML = '✕ <span class="btn-text">关闭书架</span>';
                } else {
                    toggleBtn.innerHTML = '📚 <span class="btn-text">书架</span>';
                }
            }
        });
        
        // ==================== 页面卸载清理 ====================
        window.addEventListener('beforeunload', function() {
            stopSessionCheck();
            if (typeof cleanup === 'function') {
                cleanup();
            }
        });
        
        // ==================== 导出全局函数 ====================
        window.showStatusBar = showStatusBar;
        window.hideStatusBar = hideStatusBar;
        window.getVditorInstance = function() {
            return vditorInstance;
        };
        
        // 🔥 导出会话相关功能供调试使用
        window.sessionDebug = {
            validateSession: validateSession,
            getCookiePassword: getCookiePassword,
            handleSessionExpired: handleSessionExpired,
            logout: logout
        };
    </script>
    
    <?php
        if ($debug) {
            echo "<!-- SESSION 状态: "; var_export($_SESSION); echo " -->\n";
            echo "<!-- 当前文档内容前100字符: "; echo htmlspecialchars(substr($content,0,100)); echo " -->\n";
            echo "<!-- URL docid: $url_docid -->\n";
            echo "<!-- 最终 docid: $docid -->\n";
            echo "<!-- 实际文件路径: $filename -->\n";
            echo "<!-- 是否为新文档: " . (isset($is_new_doc) && $is_new_doc ? 'true' : 'false') . " -->\n";
            echo "<!-- Cookie状态: "; 
            echo "password_plain=" . (isset($_COOKIE['co_write_password_plain']) ? '***' : 'not_set') . ", ";
            echo "password_hash=" . (isset($_COOKIE['co_write_password_hash']) ? '***' : 'not_set') . ", ";
            echo "login_time=" . (isset($_COOKIE['co_write_login_time']) ? $_COOKIE['co_write_login_time'] : 'not_set');
            echo " -->\n";
        }
    ?>
    
    <iframe id="vditorExportIframe" style="position: fixed; left: -9999px; top: -9999px; width: 0; height: 0; border: none;"></iframe>
</body>
</html>