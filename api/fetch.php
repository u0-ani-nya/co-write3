<?php
// api/fetch.php
session_start();
header('Content-Type: application/json');

// 检查登录状态
if (!isset($_SESSION['is_login']) || $_SESSION['is_login'] !== true) {
    http_response_code(401);
    echo json_encode(['msg' => '未登录', 'code' => 401]);
    exit;
}

// 检查请求参数
if (!isset($_POST['url'])) {
    http_response_code(400);
    echo json_encode(['msg' => '缺少URL参数', 'code' => 400]);
    exit;
}

$imageUrl = $_POST['url'];
$docid = $_POST['docid'] ?? 'unknown';

// 验证URL格式
if (!filter_var($imageUrl, FILTER_VALIDATE_URL)) {
    http_response_code(400);
    echo json_encode(['msg' => '无效的URL', 'code' => 400]);
    exit;
}

// 检查URL是否指向图片
$imageExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.webp'];
$isImage = false;
foreach ($imageExtensions as $ext) {
    if (stripos($imageUrl, $ext) !== false) {
        $isImage = true;
        break;
    }
}

if (!$isImage) {
    http_response_code(400);
    echo json_encode(['msg' => 'URL不是图片链接', 'code' => 400]);
    exit;
}

// 创建上传目录
$uploadDir = __DIR__ . '/../uploads/' . $docid . '/';
if (!is_dir($uploadDir)) {
    mkdir($uploadDir, 0755, true);
}

try {
    // 下载图片
    $imageData = file_get_contents($imageUrl);
    if ($imageData === false) {
        throw new Exception('无法下载图片');
    }
    
    // 获取图片信息
    $finfo = finfo_open(FILEINFO_MIME_TYPE);
    $mimeType = finfo_buffer($finfo, $imageData);
    finfo_close($finfo);
    
    // 确定文件扩展名
    $extension = match($mimeType) {
        'image/jpeg' => 'jpg',
        'image/png' => 'png',
        'image/gif' => 'gif',
        'image/bmp' => 'bmp',
        'image/webp' => 'webp',
        default => 'jpg'
    };
    
    // 生成文件名
    $fileName = 'fetched_' . md5($imageUrl) . '_' . time() . '.' . $extension;
    $filePath = $uploadDir . $fileName;
    
    // 保存图片
    if (file_put_contents($filePath, $imageData)) {
        $fileUrl = './uploads/' . $docid . '/' . $fileName;
        
        echo json_encode([
            'msg' => '图片转存成功',
            'code' => 0,
            'data' => [
                'originalURL' => $imageUrl,
                'url' => $fileUrl
            ]
        ]);
    } else {
        throw new Exception('图片保存失败');
    }
    
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['msg' => '图片转存失败: ' . $e->getMessage(), 'code' => 500]);
}
?>