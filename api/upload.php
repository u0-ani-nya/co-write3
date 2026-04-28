<?php
// api/upload.php
session_start();
header('Content-Type: application/json');

// 🔥 调试开关
$debug = true;
if ($debug) {
    error_log("=== 上传调试开始 ===");
    error_log("时间: " . date('Y-m-d H:i:s'));
    error_log("请求方法: " . $_SERVER['REQUEST_METHOD']);
    error_log("POST数据: " . print_r($_POST, true));
    error_log("FILES数据: " . print_r($_FILES, true));
    error_log("SESSION状态: " . (isset($_SESSION['is_login']) ? '已登录' : '未登录'));
}

// 🔥 修复：从多个来源获取 docid
$docid = $_POST['docid'] ?? $_GET['docid'] ?? 'unknown';

// 如果还是unknown，尝试从referer获取
if ($docid === 'unknown' && isset($_SERVER['HTTP_REFERER'])) {
    $referer = $_SERVER['HTTP_REFERER'];
    if (preg_match('/doc=doc(\d+)/', $referer, $matches)) {
        $docid = $matches[0];
        error_log("从referer获取docid: " . $docid);
    }
}

error_log("最终使用的docid: " . $docid);

// 检查登录状态
if (!isset($_SESSION['is_login']) || $_SESSION['is_login'] !== true) {
    http_response_code(401);
    echo json_encode(['msg' => '未登录', 'code' => 401]);
    exit;
}

// 检查请求方法
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['msg' => '方法不允许', 'code' => 405]);
    exit;
}

// 检查文件上传
if (!isset($_FILES['file'])) {
    http_response_code(400);
    echo json_encode(['msg' => '没有上传文件', 'code' => 400]);
    exit;
}

$file = $_FILES['file'];
$docid = $_POST['docid'] ?? 'unknown';

// 检查错误
if ($file['error'] !== UPLOAD_ERR_OK) {
    $errorMsg = match($file['error']) {
        UPLOAD_ERR_INI_SIZE => '文件大小超过服务器限制',
        UPLOAD_ERR_FORM_SIZE => '文件大小超过表单限制',
        UPLOAD_ERR_PARTIAL => '文件只有部分被上传',
        UPLOAD_ERR_NO_FILE => '没有文件被上传',
        UPLOAD_ERR_NO_TMP_DIR => '找不到临时文件夹',
        UPLOAD_ERR_CANT_WRITE => '文件写入失败',
        default => '未知上传错误'
    };
    
    http_response_code(400);
    echo json_encode(['msg' => $errorMsg, 'code' => 400]);
    exit;
}

// 文件大小限制（10MB）
$maxSize = 10 * 1024 * 1024;
if ($file['size'] > $maxSize) {
    http_response_code(400);
    echo json_encode(['msg' => '文件大小不能超过10MB', 'code' => 400]);
    exit;
}

// 允许的文件类型
$allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/bmp', 'image/webp'];
if (!in_array($file['type'], $allowedTypes)) {
    http_response_code(400);
    echo json_encode(['msg' => '不支持的文件类型', 'code' => 400]);
    exit;
}

// 创建上传目录
$uploadDir = __DIR__ . '/../uploads/' . $docid . '/';
if (!is_dir($uploadDir)) {
    mkdir($uploadDir, 0755, true);
}

// 生成安全的文件名
$originalName = pathinfo($file['name'], PATHINFO_FILENAME);
$extension = strtolower(pathinfo($file['name'], PATHINFO_EXTENSION));
$safeName = preg_replace('/[^a-zA-Z0-9_-]/', '', $originalName);
$fileName = $safeName . '_' . time() . '.' . $extension;
$filePath = $uploadDir . $fileName;

// 移动文件
// 在文件末尾修改：
// 在 move_uploaded_file 成功后，修改URL生成逻辑：

if (move_uploaded_file($file['tmp_name'], $filePath)) {
    // 🔥 修正：获取正确的项目根路径
    $scriptDir = dirname(dirname($_SERVER['SCRIPT_NAME']));
    $basePath = rtrim($scriptDir, '/');
    
    // 生成正确的Web路径（从项目根目录开始）
    $webPath = $basePath . '/uploads/' . $docid . '/' . $fileName;
    
    // 去除开头的 "./"（如果有）
    $webPath = ltrim($webPath, './');
    
    // 🔥 重要：确保路径以 / 开头
    if (strpos($webPath, '/') !== 0) {
        $webPath = '/' . $webPath;
    }
    
    $response = [
        'msg' => '上传成功',
        'code' => 0,
        'data' => [
            'errFiles' => [],
            'succMap' => [
                $file['name'] => $webPath  // 🔥 使用正确的绝对路径
            ]
        ],
        'debug' => [
            'web_path' => $webPath,
            'script_dir' => $scriptDir,
            'base_path' => $basePath,
            'request_uri' => $_SERVER['REQUEST_URI'],
            'document_root' => $_SERVER['DOCUMENT_ROOT']
        ]
    ];
    
    if ($debug) {
        error_log("上传成功，返回路径: " . $webPath);
        error_log("完整响应: " . json_encode($response));
    }
    
    echo json_encode($response, JSON_UNESCAPED_SLASHES);
    
} else {
    http_response_code(500);
    $response = ['msg' => '文件保存失败', 'code' => 500];
    if ($debug) {
        $response['debug'] = [
            'tmp_name' => $file['tmp_name'],
            'target_path' => $filePath,
            'move_uploaded_file_error' => error_get_last()
        ];
    }
    echo json_encode($response);
}
?>