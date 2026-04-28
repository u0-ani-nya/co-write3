<?php
session_start();
define('EDIT_PASS', 'Mark_233');

// 检查登录状态
if (!isset($_SESSION['is_login']) || $_SESSION['is_login'] !== true) {
    http_response_code(403);
    header('Content-Type: application/json; charset=utf-8');
    exit(json_encode(['error' => 'Unauthorized', 'success' => false]));
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    header('Content-Type:  application/json; charset=utf-8');
    exit(json_encode(['error' => 'Method not allowed', 'success' => false]));
}

$action = $_POST['action'] ?? '';
$docid = $_POST['docid'] ?? '';

// 🔥 支持获取文档内容的 AJAX 请求
if ($action === 'get_document') {
    header('Content-Type: application/json; charset=utf-8');
    
    if (!preg_match('/^doc\d+$/', $docid)) {
        http_response_code(400);
        echo json_encode(['error' => 'Invalid docid format', 'success' => false]);
        exit;
    }

    $doc_dir = __DIR__ . "/docs";
    $filename = "$doc_dir/$docid.txt";
    $new_filename = "$doc_dir/new_$docid.txt";

    // 检查文档是否存在
    if (file_exists($filename)) {
        $content = file_get_contents($filename);
        if ($content === false) {
            http_response_code(500);
            echo json_encode(['error' => 'Failed to read document', 'success' => false]);
            exit;
        }
        $is_new_doc = false;
    } elseif (file_exists($new_filename)) {
        $content = file_get_contents($new_filename);
        if ($content === false) {
            http_response_code(500);
            echo json_encode(['error' => 'Failed to read document', 'success' => false]);
            exit;
        }
        $is_new_doc = true;
    } else {
        http_response_code(404);
        echo json_encode(['error' => 'Document not found', 'success' => false, 'docid' => $docid]);
        exit;
    }

    echo json_encode([
        'success' => true,
        'content' => $content,
        'is_new_doc' => $is_new_doc,
        'docid' => $docid
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

// 🔥 支持获取书架内容的 AJAX 请求
if ($action === 'get_bookshelf') {
    header('Content-Type: text/html; charset=utf-8');
    ob_start();
    include 'bookshelf.php';
    $bookshelf_html = ob_get_clean();
    echo $bookshelf_html;
    exit;
}

// 原有的标记文档为已编辑的逻辑
if ($action === 'mark_edited') {
    header('Content-Type: application/json; charset=utf-8');
    
    if (!preg_match('/^doc\d+$/', $docid)) {
        http_response_code(400);
        echo json_encode(['error' => 'Invalid docid format', 'success' => false]);
        exit;
    }

    $doc_dir = __DIR__ .  "/docs";
    $old_filename = "$doc_dir/new_$docid.txt";
    $new_filename = "$doc_dir/$docid.txt";

    // 记录操作日志
    error_log("file_operations.php: 处理文档标记请求 - docid=[$docid]");

    // 检查文件是否存在且可以重命名
    if (file_exists($old_filename) && !file_exists($new_filename)) {
        if (rename($old_filename, $new_filename)) {
            error_log("file_operations.php: 成功重命名 [$old_filename] -> [$new_filename]");
            echo json_encode(['success' => true, 'message' => 'Document marked as edited']);
        } else {
            error_log("file_operations.php: 重命名失败 [$old_filename] -> [$new_filename]");
            http_response_code(500);
            echo json_encode(['error' => 'Failed to rename file', 'success' => false]);
        }
    } elseif (file_exists($new_filename)) {
        error_log("file_operations.php: 目标文件已存在 [$new_filename]");
        echo json_encode(['success' => true, 'message' => 'Document already marked']);
    } else {
        error_log("file_operations.php: 源文件不存在 [$old_filename]");
        http_response_code(404);
        echo json_encode(['error' => 'Source file not found', 'success' => false]);
    }
    exit;
}

// 未知操作
http_response_code(400);
header('Content-Type: application/json; charset=utf-8');
echo json_encode(['error' => 'Invalid action', 'success' => false]);
?>