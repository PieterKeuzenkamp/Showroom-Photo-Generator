import type { SupabaseClient } from "@supabase/supabase-js";

export const STUDIO_GENERATIONS_BUCKET = "studio-generations";

export type GenerationStatus = "queued" | "processing" | "succeeded" | "failed";

export interface GenerationHistoryItem {
  id: string;
  result: string | null;
  resultPath: string | null;
  status: GenerationStatus;
  timestamp: number;
  sourceLabel: string | null;
  occasionId: string | null;
  imageIndex: number | null;
  errorMessage: string | null;
}

interface CreateGenerationJobInput {
  client: SupabaseClient;
  userId: string;
  editMode: "showroom" | "plate-only";
  imageSize: string;
  batchId?: string;
  occasionId?: string;
  imageIndex?: number;
  sourceLabel?: string;
}

export async function createGenerationJob(input: CreateGenerationJobInput): Promise<string> {
  const id = crypto.randomUUID();
  const { error } = await input.client.from("studio_generation_jobs").insert({
    id,
    user_id: input.userId,
    batch_id: input.batchId ?? null,
    occasion_id: input.occasionId ?? null,
    image_index: Number.isInteger(input.imageIndex) ? input.imageIndex : null,
    status: "processing",
    edit_mode: input.editMode,
    image_size: input.imageSize,
    source_label: input.sourceLabel?.slice(0, 240) || null,
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(`Generatie kon niet in Supabase worden gestart: ${error.message}`);
  return id;
}

export async function markGenerationJobFailed(
  client: SupabaseClient,
  jobId: string,
  message: string,
): Promise<void> {
  const now = new Date().toISOString();
  const { error } = await client
    .from("studio_generation_jobs")
    .update({
      status: "failed",
      error_message: message.slice(0, 1000),
      updated_at: now,
      completed_at: now,
    })
    .eq("id", jobId);
  if (error) console.warn("Generatiestatus kon niet worden bijgewerkt.");
}

export async function loadGenerationHistory(
  client: SupabaseClient,
  limit = 20,
): Promise<GenerationHistoryItem[]> {
  const { data, error } = await client
    .from("studio_generation_jobs")
    .select("id, status, result_path, source_label, occasion_id, image_index, error_message, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Supabase-historie kon niet worden geladen: ${error.message}`);

  const rows = Array.isArray(data) ? data : [];
  const paths = rows
    .map((row) => row.result_path)
    .filter((path): path is string => typeof path === "string" && path.length > 0);
  const signedByPath = new Map<string, string>();

  if (paths.length > 0) {
    const { data: signed, error: signedError } = await client.storage
      .from(STUDIO_GENERATIONS_BUCKET)
      .createSignedUrls(paths, 60 * 60);
    if (signedError) throw new Error(`Opgeslagen Studio-beelden konden niet worden geopend: ${signedError.message}`);
    for (const item of signed ?? []) {
      if (item.path && item.signedUrl) signedByPath.set(item.path, item.signedUrl);
    }
  }

  return rows.map((row) => ({
    id: row.id,
    result: row.result_path ? signedByPath.get(row.result_path) ?? null : null,
    resultPath: row.result_path ?? null,
    status: row.status as GenerationStatus,
    timestamp: new Date(row.created_at).getTime(),
    sourceLabel: row.source_label ?? null,
    occasionId: row.occasion_id ?? null,
    imageIndex: Number.isInteger(row.image_index) ? row.image_index : null,
    errorMessage: row.error_message ?? null,
  }));
}
