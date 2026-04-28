<?php
$doc_dir = __DIR__ . "/docs";

// 使用 CSS 控制标题在移动端隐藏
echo "<h3 class='bookshelf-title'>书架</h3>";
// 🔥 修复：移动端使用足够高度的占位标题
echo "<div class='bookshelf-mob-spacer'></div>";

if (!is_dir($doc_dir)) {
    echo "<p>文档目录不存在，请先创建文档。</p>";
    return;
}

$files = scandir($doc_dir);
$valid_files = [];
foreach ($files as $file) {
    // 跳过隐藏文件，只显示已编辑的文档（不以new_开头）
    if ($file === '.' || $file === '..') continue;
    if (! preg_match('/^doc\d+\.txt$/', $file)) continue;
    $valid_files[] = $file;
}

// 按文档编号排序
usort($valid_files, function($a, $b) {
    preg_match('/^doc(\d+)\.txt$/', $a, $matches_a);
    preg_match('/^doc(\d+)\.txt$/', $b, $matches_b);
    return intval($matches_a[1]) - intval($matches_b[1]);
});

if (empty($valid_files)) {
    echo "<p>暂无文档</p>";
} else {
    // Get current docid for highlighting
    $current_docid = $_GET['doc'] ?? '';

    echo "<ul>";
    foreach ($valid_files as $file) {
        $docid = basename($file, ".txt");
        $firstline = "未命名";
        $fullpath = $doc_dir . "/" . $file;
        if (is_readable($fullpath)) {
            $fp = fopen($fullpath, "r");
            if ($fp) {
                $line = fgets($fp, 256);
                if ($line !== false) {
                    $firstline = trim($line);
                    // 去掉markdown标题符号
                    $firstline = preg_replace('/^#+\s*/', '', $firstline);
                }
                fclose($fp);
            }
        }
        
        $is_active = ($docid === $current_docid);
        $class_list = 'bookshelf-link' . ($is_active ? ' active' :  '');
        
        echo "<li><a href='?doc=" . htmlspecialchars($docid, ENT_QUOTES) . "' class='" . $class_list . "' data-docid='" . htmlspecialchars($docid, ENT_QUOTES) . "' onclick='switchDocumentAjax(event, \"" . htmlspecialchars($docid, ENT_QUOTES) . "\")'>" . htmlspecialchars($firstline) . "</a></li>";
    }
    echo "</ul>";
}

echo "<hr>";
// 修改新建文档按钮，直接跳转到主页让系统智能创建
echo "<a href= './' class='new-doc-btn'>📝 新建文档</a>";

// 🎵 新增：歌单ID表单
echo "<hr class='playlist-divider'>";
echo "<div class='playlist-form-container'>";
echo "<h4 class='playlist-title'>🎵 更新歌单</h4>";
echo "<form id='playlist-form' class='playlist-form'>";
echo "<input type='text' id='playlist-id' placeholder='输入网易云歌单ID' class='playlist-input' value=''>";
echo "<button type='submit' class='playlist-btn'>🔄 更新歌单</button>";
echo "</form>";
echo "<div id='playlist-status' class='playlist-status'></div>";
echo "</div>";
?>

<style>
/* 书架标题样式 */
.bookshelf-title {
    margin: 0 0 16px 0;
    font-size: 1.2em;
    color: var(--sidebar-text);
    border-bottom: 1px solid var(--sidebar-border);
    padding-bottom: 8px;
}

/* 🔥 修复：移动端占位空间，避免被关闭按钮遮挡 */
. bookshelf-mob-spacer {
    display: none;
}

/* 移动端样式 */
@media (max-width: 768px) {
    .bookshelf-title {
        display: none;
    }
    
    /* 🔥 修复：移动端显示占位空间，高度与关闭按钮匹配 */
    .bookshelf-mob-spacer {
        display:  block;
        height: 50px; /* 与关闭按钮高度匹配 */
        min-height: 50px;
    }
    
    /* 🔥 修复：确保书架内容有足够的顶部内边距 */
    #bookshelf-panel ul {
        padding-top: 8px;
    }
    
    /* 🔥 修复：第一个列表项额外的顶部边距 */
    #bookshelf-panel ul li: first-child {
        margin-top:  0;
    }
}

/* 桌面端样式 */
@media (min-width:  769px) {
    .bookshelf-title {
        display: block;
    }
    
    .bookshelf-mob-spacer {
        display: none;
    }
}

/* 书架列表样式 */
#bookshelf-panel ul { 
    list-style: none; 
    padding: 0; 
    margin: 0; 
}

#bookshelf-panel li { 
    margin:  4px 0; 
}

#bookshelf-panel a { 
    display: block; 
    padding: 10px 12px; 
    text-decoration: none; 
    color: var(--sidebar-text); 
    border-radius: 6px;
    transition: all 0.2s ease;
    border: 1px solid transparent;
    font-size: 14px;
    line-height: 1.4;
    word-break: break-word;
}

#bookshelf-panel a:hover { 
    background-color: var(--button-hover);
    border-color: var(--border-color);
    transform: translateX(2px);
}

#bookshelf-panel a.active { 
    background-color: var(--selected-bg) !important; 
    font-weight: bold; 
    color:  var(--selected-text) !important;
    border-color: var(--selected-bg);
    box-shadow: 0 2px 4px rgba(0,0,0,0.1);
}

/* 新建文档按钮样式 */
.new-doc-btn {
    display: inline-block;
    width: 100%;
    padding: 12px;
    margin-top: 8px;
    background:  var(--button-bg);
    color: var(--button-text);
    text-decoration: none;
    border-radius: 6px;
    text-align: center;
    font-weight: 500;
    border: 1px solid var(--border-color);
    transition: all 0.2s ease;
    box-sizing: border-box;
}

.new-doc-btn: hover {
    background: var(--button-hover);
    transform: translateY(-1px);
    box-shadow: 0 2px 6px rgba(0,0,0,0.1);
}

/* 🎵 歌单表单样式 */
. playlist-divider {
    border: none;
    height: 1px;
    background:  var(--sidebar-border);
    margin: 16px 0;
}

.playlist-form-container {
    margin-top: 16px;
}

.playlist-title {
    margin:  0 0 12px 0;
    font-size:  1em;
    color:  var(--sidebar-text);
    font-weight: 500;
    text-align: center;
}

.playlist-form {
    display:  flex;
    flex-direction: column;
    gap: 8px;
}

.playlist-input {
    width: 100%;
    padding: 10px 12px;
    border: 1px solid var(--border-color);
    border-radius: 6px;
    background: var(--input-bg, #fff);
    color: var(--input-text, #333);
    font-size: 14px;
    box-sizing: border-box;
    transition: all 0.2s ease;
}

.playlist-input:focus {
    outline: none;
    border-color: var(--primary-color, #007bff);
    box-shadow: 0 0 0 2px rgba(0, 123, 255, 0.25);
}

.playlist-input::placeholder {
    color: var(--placeholder-text, #999);
}

.playlist-btn {
    width: 100%;
    padding:  10px 12px;
    background: var(--primary-color, #007bff);
    color: white;
    border:  none;
    border-radius: 6px;
    font-size: 14px;
    font-weight: 500;
    cursor:  pointer;
    transition: all 0.2s ease;
    box-sizing: border-box;
}

.playlist-btn:hover {
    background: var(--primary-hover, #0056b3);
    transform: translateY(-1px);
    box-shadow: 0 2px 6px rgba(0,0,0,0.1);
}

.playlist-btn:active {
    transform: translateY(0);
}

.playlist-btn:disabled {
    background: var(--disabled-bg, #ccc);
    cursor: not-allowed;
    transform: none;
    box-shadow: none;
}

. playlist-status {
    margin-top:  8px;
    padding: 8px;
    border-radius: 4px;
    font-size: 12px;
    text-align: center;
    min-height: 20px;
    transition: all 0.2s ease;
}

.playlist-status.success {
    background:  var(--success-bg, #d4edda);
    color: var(--success-text, #155724);
    border:  1px solid var(--success-border, #c3e6cb);
}

.playlist-status.error {
    background: var(--error-bg, #f8d7da);
    color: var(--error-text, #721c24);
    border: 1px solid var(--error-border, #f5c6cb);
}

.playlist-status.loading {
    background: var(--info-bg, #d1ecf1);
    color: var(--info-text, #0c5460);
    border: 1px solid var(--info-border, #bee5eb);
}

/* 分隔线样式 */
#bookshelf-panel hr {
    border:  none;
    height: 1px;
    background: var(--sidebar-border);
    margin: 16px 0;
}

/* 暗黑模式兼容 */
@media (prefers-color-scheme: dark) {
    .playlist-input {
        background: var(--input-bg-dark, #2d3748);
        color: var(--input-text-dark, #e2e8f0);
        border-color: var(--border-color-dark, #4a5568);
    }
    
    .playlist-input::placeholder {
        color: var(--placeholder-text-dark, #a0aec0);
    }
    
    .playlist-status.success {
        background: var(--success-bg-dark, #22543d);
        color: var(--success-text-dark, #9ae6b4);
        border-color: var(--success-border-dark, #38a169);
    }
    
    .playlist-status.error {
        background: var(--error-bg-dark, #742a2a);
        color: var(--error-text-dark, #feb2b2);
        border-color: var(--error-border-dark, #e53e3e);
    }
    
    .playlist-status.loading {
        background: var(--info-bg-dark, #2a4365);
        color: var(--info-text-dark, #90cdf4);
        border-color: var(--info-border-dark, #3182ce);
    }
    
    #bookshelf-panel a:hover {
        background-color:  var(--button-hover);
    }
    
    #bookshelf-panel a. active {
        background-color: var(--selected-bg) !important;
        color: var(--selected-text) !important;
    }
    
    . new-doc-btn {
        background:  var(--button-bg);
        color: var(--button-text);
        border-color: var(--border-color);
    }
    
    .new-doc-btn:hover {
        background: var(--button-hover);
    }
}

/* 移动端优化 */
@media (max-width: 768px) {
    #bookshelf-panel a {
        padding: 12px;
        font-size: 15px;
    }
    
    .new-doc-btn {
        padding: 14px;
        font-size: 15px;
    }
    
    . playlist-input,
    .playlist-btn {
        padding:  12px;
        font-size:  15px;
    }
    
    .playlist-title {
        font-size: 1.1em;
    }
}

/* 长文本处理 */
#bookshelf-panel a {
    overflow:  hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 100%;
}

/* 无文档提示样式 */
#bookshelf-panel p {
    color: var(--sidebar-text);
    font-style:  italic;
    text-align: center;
    padding: 20px 0;
    opacity: 0.7;
}
/* 🎵 核心：当书架面板隐藏时，也隐藏音乐播放器 */
#bookshelf-panel[style*="display: none"] ~ #music-player,
#bookshelf-panel:not(:defined) ~ #music-player {
    display: none !important;
}

/* 可选：当书架面板显示时，确保播放器正常显示 */
#bookshelf-panel:not([style*="display: none"]) ~ #music-player {
    display: block !important;
}
</style>