<?php
declare(strict_types=1);

const MAX_REQUEST_BYTES = 24_000_000;
const MAX_IMAGE_BASE64_LENGTH = 20_000_000;

function studio_json(int $status, array $payload): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store, max-age=0');
    echo json_encode($payload, JSON_UNESCAPED_SLASHES);
    exit;
}

function studio_config(): array {
    static $config = null;
    if (is_array($config)) return $config;

    $path = dirname(__DIR__, 3) . '/.smart-cardealer-studio.env';
    if (!is_readable($path)) {
        studio_json(503, ['error' => 'De beeldgenerator is nog niet geconfigureerd.']);
    }

    $values = [];
    foreach (file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [] as $line) {
        $line = trim($line);
        if ($line === '' || str_starts_with($line, '#') || !str_contains($line, '=')) continue;
        [$key, $value] = explode('=', $line, 2);
        $values[trim($key)] = trim($value);
    }

    foreach (['GEMINI_API_KEY', 'SUPABASE_URL', 'SUPABASE_ANON_KEY'] as $required) {
        if (empty($values[$required])) {
            studio_json(503, ['error' => 'De beeldgenerator is nog niet volledig geconfigureerd.']);
        }
    }

    $config = $values;
    return $config;
}

function studio_request_body(): array {
    $length = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
    if ($length > MAX_REQUEST_BYTES) {
        studio_json(413, ['error' => 'De afbeeldingsaanvraag is te groot. Verklein de afbeeldingen en probeer opnieuw.']);
    }

    $raw = file_get_contents('php://input');
    if (!is_string($raw) || strlen($raw) > MAX_REQUEST_BYTES) {
        studio_json(413, ['error' => 'De afbeeldingsaanvraag is te groot. Verklein de afbeeldingen en probeer opnieuw.']);
    }

    $body = json_decode($raw, true);
    if (!is_array($body)) {
        studio_json(400, ['error' => 'Ongeldige JSON-aanvraag.']);
    }
    return $body;
}

function studio_bearer_token(): string {
    $header = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    if (preg_match('/^Bearer\s+(.+)$/i', $header, $matches) !== 1) {
        studio_json(401, ['error' => 'Log eerst in met Google voordat u afbeeldingen genereert.']);
    }
    return trim($matches[1]);
}

function studio_verify_session(array $config): array {
    $token = studio_bearer_token();
    $url = rtrim($config['SUPABASE_URL'], '/') . '/auth/v1/user';
    $curl = curl_init($url);
    curl_setopt_array($curl, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 12,
        CURLOPT_HTTPHEADER => [
            'apikey: ' . $config['SUPABASE_ANON_KEY'],
            'Authorization: Bearer ' . $token,
        ],
    ]);
    $response = curl_exec($curl);
    $status = (int) curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
    curl_close($curl);

    $user = is_string($response) ? json_decode($response, true) : null;
    if ($status !== 200 || !is_array($user) || empty($user['id'])) {
        studio_json(401, ['error' => 'Uw sessie is verlopen. Log opnieuw in en probeer het opnieuw.']);
    }

    // De foto-generator kan Gemini-kosten veroorzaken. Een geldige Google- of
    // Supabase-login alleen is daarom niet genoeg: alleen Kan Automotive-admins
    // mogen de server-side generatiegateway aanroepen.
    $appMetadata = is_array($user['app_metadata'] ?? null) ? $user['app_metadata'] : [];
    if (($appMetadata['app_role'] ?? null) !== 'admin') {
        studio_json(403, ['error' => 'Deze Google-account heeft geen beheerderstoegang tot de fotogenerator.']);
    }

    $providers = is_array($appMetadata['providers'] ?? null) ? $appMetadata['providers'] : [];
    if (($appMetadata['provider'] ?? null) !== 'google' && !in_array('google', $providers, true)) {
        studio_json(403, ['error' => 'Log met de toegestane Google-account in om Smart Car Studio te gebruiken.']);
    }

    return [
        'id' => (string) $user['id'],
        'accessToken' => $token,
    ];
}

function studio_supabase_request(
    array $config,
    string $accessToken,
    string $method,
    string $path,
    string $body = '',
    string $contentType = 'application/json'
): array {
    $curl = curl_init(rtrim($config['SUPABASE_URL'], '/') . $path);
    $headers = [
        'apikey: ' . $config['SUPABASE_ANON_KEY'],
        'Authorization: Bearer ' . $accessToken,
        'Content-Type: ' . $contentType,
    ];
    curl_setopt_array($curl, [
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 30,
        CURLOPT_HTTPHEADER => $headers,
    ]);
    if ($body !== '') curl_setopt($curl, CURLOPT_POSTFIELDS, $body);
    $response = curl_exec($curl);
    $status = (int) curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
    curl_close($curl);
    return [
        'status' => $status,
        'body' => is_string($response) ? $response : '',
    ];
}

function studio_job_id(mixed $value): string {
    if (!is_string($value)
        || preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i', $value) !== 1) {
        studio_json(400, ['error' => 'De Supabase-generatiejob ontbreekt of is ongeldig.']);
    }
    return strtolower($value);
}

function studio_verify_job(array $config, array $auth, string $jobId): void {
    $response = studio_supabase_request(
        $config,
        $auth['accessToken'],
        'GET',
        '/rest/v1/studio_generation_jobs?id=eq.' . rawurlencode($jobId) . '&select=id'
    );
    $rows = json_decode($response['body'], true);
    if ($response['status'] !== 200 || !is_array($rows) || count($rows) !== 1) {
        studio_json(409, ['error' => 'De generatiejob is niet beschikbaar. Vernieuw de pagina en probeer opnieuw.']);
    }
}

function studio_update_job(
    array $config,
    array $auth,
    string $jobId,
    array $changes
): void {
    $response = studio_supabase_request(
        $config,
        $auth['accessToken'],
        'PATCH',
        '/rest/v1/studio_generation_jobs?id=eq.' . rawurlencode($jobId),
        (string) json_encode($changes, JSON_UNESCAPED_SLASHES)
    );
    if ($response['status'] < 200 || $response['status'] >= 300) {
        throw new RuntimeException('De generatiestatus kon niet in Supabase worden opgeslagen.');
    }
}

function studio_persist_result(
    array $config,
    array $auth,
    string $jobId,
    string $mimeType,
    string $base64Data
): string {
    $extensions = [
        'image/jpeg' => 'jpg',
        'image/png' => 'png',
        'image/webp' => 'webp',
    ];
    if (!isset($extensions[$mimeType])) {
        throw new RuntimeException('Het gegenereerde beeldformaat kan niet veilig worden opgeslagen.');
    }
    $binary = base64_decode($base64Data, true);
    if (!is_string($binary) || $binary === '') {
        throw new RuntimeException('Het gegenereerde beeld is ongeldig.');
    }

    $path = $auth['id'] . '/' . $jobId . '/result.' . $extensions[$mimeType];
    $encodedPath = implode('/', array_map('rawurlencode', explode('/', $path)));
    $upload = studio_supabase_request(
        $config,
        $auth['accessToken'],
        'POST',
        '/storage/v1/object/studio-generations/' . $encodedPath,
        $binary,
        $mimeType
    );
    if ($upload['status'] < 200 || $upload['status'] >= 300) {
        throw new RuntimeException('Het gegenereerde beeld kon niet in de private Supabase-opslag worden bewaard.');
    }

    $now = gmdate('c');
    studio_update_job($config, $auth, $jobId, [
        'status' => 'succeeded',
        'result_path' => $path,
        'result_mime' => $mimeType,
        'error_message' => null,
        'updated_at' => $now,
        'completed_at' => $now,
    ]);
    return $path;
}

function studio_parse_image(mixed $value): ?array {
    if (!is_string($value) || $value === '' || strlen($value) > MAX_IMAGE_BASE64_LENGTH) return null;

    $mime = 'image/jpeg';
    $data = $value;
    if (preg_match('/^data:(image\/(?:jpeg|png|webp|avif));base64,([A-Za-z0-9+\/=]+)$/i', $value, $matches) === 1) {
        $mime = strtolower($matches[1]);
        $data = $matches[2];
    }

    if (!in_array($mime, ['image/jpeg', 'image/png', 'image/webp', 'image/avif'], true)) return null;
    if (base64_decode($data, true) === false) return null;
    return ['mimeType' => $mime, 'data' => $data];
}

function studio_gemini_error(int $providerStatus): never {
    if ($providerStatus === 401 || $providerStatus === 403) {
        studio_json(503, ['error' => 'De Gemini-verbinding is niet geautoriseerd.']);
    }
    if ($providerStatus === 404) {
        studio_json(503, ['error' => 'Het ingestelde Gemini-model is niet beschikbaar.']);
    }
    if ($providerStatus === 429) {
        studio_json(429, ['error' => 'De Gemini-limiet is bereikt; probeer het later opnieuw.']);
    }
    if ($providerStatus >= 500) {
        studio_json(503, ['error' => 'Gemini is tijdelijk niet bereikbaar.']);
    }
    studio_json(502, ['error' => 'Gemini heeft de afbeeldingsaanvraag geweigerd.']);
}
