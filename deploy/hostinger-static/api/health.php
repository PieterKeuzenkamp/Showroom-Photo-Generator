<?php
declare(strict_types=1);
require_once __DIR__ . '/bootstrap.php';

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') {
    header('Allow: GET');
    studio_json(405, ['error' => 'Alleen GET is toegestaan.']);
}

try {
    $config = studio_config();
    studio_verify_session($config);
    studio_json(200, [
        'status' => 'ok',
        'imageGenerationConfigured' => !empty($config['GEMINI_API_KEY']),
        'supabaseConfigured' => !empty($config['SUPABASE_URL']) && !empty($config['SUPABASE_ANON_KEY']),
        'authRequired' => true,
    ]);
} catch (Throwable) {
    studio_json(503, [
        'status' => 'unavailable',
        'imageGenerationConfigured' => false,
        'supabaseConfigured' => false,
        'authRequired' => true,
    ]);
}
