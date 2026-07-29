<?php
declare(strict_types=1);
require_once __DIR__ . '/bootstrap.php';

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST');
    studio_json(405, ['error' => 'Alleen POST is toegestaan.']);
}

$config = studio_config();
$auth = studio_verify_session($config);
$body = studio_request_body();
$jobId = studio_job_id($body['jobId'] ?? null);
studio_verify_job($config, $auth, $jobId);

$imageSize = $body['imageSize'] ?? '1K';
$aspectRatio = $body['aspectRatio'] ?? '16:9';
$editMode = $body['editMode'] ?? 'showroom';
$customPrompt = $body['customPrompt'] ?? '';

if (!in_array($imageSize, ['512px', '1K', '2K', '4K'], true)
    || !in_array($aspectRatio, ['1:1', '3:2', '4:3', '16:9', '9:16'], true)
    || !in_array($editMode, ['showroom', 'plate-only'], true)
    || !is_string($customPrompt)
    || strlen($customPrompt) > 2000) {
    studio_json(400, ['error' => 'Ongeldige afbeeldingsinstellingen.']);
}

$car = studio_parse_image($body['carImage'] ?? null);
$background = array_key_exists('backgroundImage', $body) && $body['backgroundImage'] !== ''
    ? studio_parse_image($body['backgroundImage'])
    : null;
$plate = array_key_exists('plateHolderImage', $body) && $body['plateHolderImage'] !== ''
    ? studio_parse_image($body['plateHolderImage'])
    : null;

if ($car === null) {
    studio_json(400, ['error' => 'Ongeldig bestandsformaat voor de occasionfoto.']);
}
if (($body['backgroundImage'] ?? '') !== '' && $background === null) {
    studio_json(400, ['error' => 'De showroomachtergrond is ongeldig of te groot.']);
}
if (($body['plateHolderImage'] ?? '') !== '' && $plate === null) {
    studio_json(400, ['error' => 'De kentekenplaathouder is ongeldig of te groot.']);
}
if ($editMode === 'showroom' && $background === null) {
    studio_json(400, ['error' => 'Upload een showroomachtergrond voor de showroommodus.']);
}
if ($editMode === 'plate-only' && $plate === null) {
    studio_json(400, ['error' => 'Upload een kentekenplaathouder voor de modus Alleen kentekenplaathouder.']);
}

$parts = [[
    'inlineData' => ['mimeType' => $car['mimeType'], 'data' => $car['data']],
]];
if ($background !== null) {
    $parts[] = ['inlineData' => ['mimeType' => $background['mimeType'], 'data' => $background['data']]];
}
if ($plate !== null) {
    $parts[] = ['inlineData' => ['mimeType' => $plate['mimeType'], 'data' => $plate['data']]];
}

$prompt = $editMode === 'plate-only'
    ? "You are a professional automotive digital studio editor. Your only task is to replace the visible license plate holder on the provided occasion car image.\n\nRequired Tasks:\n1. Detect the existing license plate and license plate holder on the vehicle, front or rear according to the supplied camera angle.\n2. Replace only that plate/holder area with the supplied replacement graphic. Preserve the supplied brand name and logo exactly, without inventing another dealer name.\n3. Align the replacement naturally with the bumper perspective, scale, lighting and local shadows.\n\nAbsolute preservation rules:\n- Keep the original photo background exactly as it appears. Do not replace, regenerate, clean up, blur or alter the buildings, pavement, trees, sky, people, other vehicles or any other background element.\n- Do not crop, reframe, rotate or change the aspect ratio of the original photo.\n- Keep the vehicle body, paint, reflections, glass, wheels, shadows, camera angle and all details unchanged. Do not add or remove objects.\n- Make no changes outside the immediate license plate and plate holder area.\n\n" . ($customPrompt !== '' ? "Additional User Request: {$customPrompt}\n\n" : '') . "Return the same occasion photo with only the license plate holder replaced. The result must look realistic and ready for a vehicle listing."
    : "You are a professional automotive digital studio editor. Your job is to edit the provided occasion car image with absolute precision and realism.\n\nRequired Tasks:\n1. Remove the entire background of the original car image and place the car seamlessly into the provided luxury showroom background.\n2. Ensure the shadows beneath the car tires are soft, realistic, and match the showroom floor's gloss and reflection.\n3. When a replacement plate-holder graphic is supplied, completely cover and replace the existing plate/holder with that exact graphic. Preserve its supplied brand name and logo without inventing another dealer name.\n4. Keep the vehicle's body color, paint reflections, glass transparency, wheels and all intricate details untouched.\n5. Do not modify the original car shape or add any other objects.\n\n" . ($customPrompt !== '' ? "Additional User Request: {$customPrompt}\n\n" : '') . "Ensure the final result looks highly polished, clean, premium, and ready for a digital automotive showroom listing.";

$parts[] = ['text' => $prompt];
$payload = [
    'contents' => [['parts' => $parts]],
    'generationConfig' => [
        'imageConfig' => [
            'aspectRatio' => $aspectRatio,
            'imageSize' => $imageSize,
        ],
    ],
];

$url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-image:generateContent';
$curl = curl_init($url);
curl_setopt_array($curl, [
    CURLOPT_POST => true,
    CURLOPT_POSTFIELDS => json_encode($payload, JSON_UNESCAPED_SLASHES),
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_TIMEOUT => 90,
    CURLOPT_HTTPHEADER => [
        'Content-Type: application/json',
        'x-goog-api-key: ' . $config['GEMINI_API_KEY'],
        'User-Agent: smart-cardealer-studio/1.0',
    ],
]);
$response = curl_exec($curl);
$status = (int) curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
$curlError = curl_error($curl);
curl_close($curl);

if (!is_string($response) || $status < 200 || $status >= 300) {
    if ($status > 0) studio_gemini_error($status);
    studio_json(503, ['error' => 'Gemini is niet bereikbaar.']);
}

$result = json_decode($response, true);
$parts = $result['candidates'][0]['content']['parts'] ?? [];
$image = null;
foreach (is_array($parts) ? $parts : [] as $part) {
    $data = $part['inlineData']['data'] ?? null;
    if (is_string($data) && $data !== '') {
        $image = [
            'data' => $data,
            'mimeType' => is_string($part['inlineData']['mimeType'] ?? null) ? $part['inlineData']['mimeType'] : 'image/png',
        ];
        break;
    }
}

if ($image === null) {
    studio_json(422, ['error' => 'Het model kon geen bewerkte afbeelding genereren. Controleer de invoerafbeeldingen.']);
}

try {
    $resultPath = studio_persist_result(
        $config,
        $auth,
        $jobId,
        $image['mimeType'],
        $image['data']
    );
} catch (Throwable $persistenceError) {
    try {
        $now = gmdate('c');
        studio_update_job($config, $auth, $jobId, [
            'status' => 'failed',
            'error_message' => $persistenceError->getMessage(),
            'updated_at' => $now,
            'completed_at' => $now,
        ]);
    } catch (Throwable) {
        // De primaire foutmelding blijft leidend; secrets en providerresponses
        // worden bewust niet naar de browser of logs doorgestuurd.
    }
    studio_json(502, ['error' => 'De afbeelding is gegenereerd, maar kon niet veilig in Supabase worden opgeslagen. Probeer opnieuw.']);
}

studio_json(200, [
    'success' => true,
    'persisted' => true,
    'jobId' => $jobId,
    'resultPath' => $resultPath,
    'image' => 'data:' . $image['mimeType'] . ';base64,' . $image['data'],
    'message' => $editMode === 'plate-only'
        ? 'Kentekenplaathouder succesvol toegepast met behoud van de originele achtergrond.'
        : 'Afbeelding succesvol gegenereerd!',
]);
