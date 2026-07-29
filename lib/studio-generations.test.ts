import assert from "node:assert/strict";
import test from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createGenerationJob,
  loadGenerationHistory,
  markGenerationJobFailed,
} from "./studio-generations.ts";

test("maakt een gebruikersgebonden generatiejob met occasioncontext", async () => {
  let inserted: Record<string, unknown> = {};
  const client = {
    from: () => ({
      insert: async (payload: Record<string, unknown>) => {
        inserted = payload;
        return { error: null };
      },
    }),
  } as unknown as SupabaseClient;

  const id = await createGenerationJob({
    client,
    userId: "00000000-0000-4000-8000-000000000001",
    editMode: "plate-only",
    imageSize: "1K",
    occasionId: "00000000-0000-4000-8000-000000000002",
    imageIndex: 0,
    sourceLabel: "Volvo XC40",
  });

  assert.match(id, /^[0-9a-f-]{36}$/);
  assert.equal(inserted?.user_id, "00000000-0000-4000-8000-000000000001");
  assert.equal(inserted?.status, "processing");
  assert.equal(inserted?.source_label, "Volvo XC40");
});

test("laadt jobstatussen met kortlopende signed URL voor een geslaagd resultaat", async () => {
  const rows = [{
    id: "job-1",
    status: "succeeded",
    result_path: "user/job-1/result.png",
    source_label: "Auto 1",
    occasion_id: null,
    image_index: null,
    error_message: null,
    created_at: "2026-07-29T19:00:00.000Z",
  }];
  const client = {
    from: () => ({
      select: () => ({
        order: () => ({
          limit: async () => ({ data: rows, error: null }),
        }),
      }),
    }),
    storage: {
      from: () => ({
        createSignedUrls: async () => ({
          data: [{ path: "user/job-1/result.png", signedUrl: "https://signed.example/result" }],
          error: null,
        }),
      }),
    },
  } as unknown as SupabaseClient;

  const history = await loadGenerationHistory(client);
  assert.equal(history[0].result, "https://signed.example/result");
  assert.equal(history[0].status, "succeeded");
});

test("markeert een mislukte generatie zonder de fout buiten de eigen job te schrijven", async () => {
  let updated: Record<string, unknown> = {};
  let filteredId = "";
  const client = {
    from: () => ({
      update: (payload: Record<string, unknown>) => {
        updated = payload;
        return {
          eq: async (_column: string, id: string) => {
            filteredId = id;
            return { error: null };
          },
        };
      },
    }),
  } as unknown as SupabaseClient;

  await markGenerationJobFailed(client, "job-2", "Provider tijdelijk niet bereikbaar");
  assert.equal(filteredId, "job-2");
  assert.equal(updated?.status, "failed");
  assert.equal(updated?.error_message, "Provider tijdelijk niet bereikbaar");
});
