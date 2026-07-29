export const KAN_ADMIN_ORIGIN = (
  process.env.NEXT_PUBLIC_KAN_ADMIN_API_ORIGIN || "https://kan-automotive.nl"
).replace(/\/$/, "");

export const KAN_PHOTO_STUDIO_MESSAGES = Object.freeze({
  ready: "KAN_PHOTO_STUDIO_READY",
  session: "KAN_PHOTO_STUDIO_SESSION",
  sessionError: "KAN_PHOTO_STUDIO_SESSION_ERROR",
  sessionAck: "KAN_PHOTO_STUDIO_SESSION_ACK",
});

export const KAN_PHOTO_INTENT_STORAGE_KEY = "kan_photo_studio_intent";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_INTENT_AGE_MS = 10 * 60 * 1000;

export interface KanPhotoRequest {
  occasionId: string;
  imageIndex: number;
  requestId: string | null;
}

export interface KanPhotoSelection {
  occasionId: string;
  imageIndex: number;
}

export interface KanPhotoSaveItem {
  occasionId?: string;
}

export interface KanSessionMessage {
  type: string;
  requestId: string;
  accessToken: string;
  refreshToken: string;
  selection?: unknown;
}

export const getKanPhotoRequest = (search: string): KanPhotoRequest | null => {
  const params = new URLSearchParams(search);
  const occasionId = params.get("occasionId") || "";
  const imageIndex = Number(params.get("imageIndex") || "0");
  const requestId = params.get("requestId");

  if (!UUID_PATTERN.test(occasionId)) return null;
  if (!Number.isInteger(imageIndex) || imageIndex < 0 || imageIndex > 29) return null;
  if (requestId && !UUID_PATTERN.test(requestId)) return null;

  return { occasionId, imageIndex, requestId };
};

export const normalizeKanPhotoSelection = (
  selection: unknown,
  fallback?: KanPhotoSelection,
): KanPhotoSelection[] => {
  const candidates = Array.isArray(selection) ? selection : fallback ? [fallback] : [];
  if (candidates.length === 0 || candidates.length > 10) return [];

  const unique = new Map<string, KanPhotoSelection>();
  for (const item of candidates) {
    const occasionId = String(item?.occasionId || "");
    const imageIndex = Number(item?.imageIndex);
    if (!UUID_PATTERN.test(occasionId)) return [];
    if (!Number.isInteger(imageIndex) || imageIndex < 0 || imageIndex > 29) return [];
    unique.set(`${occasionId}:${imageIndex}`, { occasionId, imageIndex });
  }
  return [...unique.values()];
};

export const groupKanPhotoSaveItems = <T extends KanPhotoSaveItem>(items: T[]): T[][] => {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    if (!item.occasionId) continue;
    const group = groups.get(item.occasionId) ?? [];
    group.push(item);
    groups.set(item.occasionId, group);
  }
  return [...groups.values()];
};

export const isTrustedKanSessionMessage = (
  event: Pick<MessageEvent, "origin" | "source" | "data">,
  opener: WindowProxy | null,
  requestId: string,
): event is Pick<MessageEvent, "origin" | "source"> & { data: KanSessionMessage } => {
  const data = event.data as Partial<KanSessionMessage> | null;
  return Boolean(
    opener
    && event.origin === KAN_ADMIN_ORIGIN
    && event.source === opener
    && data?.type === KAN_PHOTO_STUDIO_MESSAGES.session
    && data?.requestId === requestId
    && typeof data?.accessToken === "string"
    && data.accessToken.length > 0
    && typeof data?.refreshToken === "string"
    && data.refreshToken.length > 0
  );
};

export const isTrustedKanSessionError = (
  event: Pick<MessageEvent, "origin" | "source" | "data">,
  opener: WindowProxy | null,
  requestId: string,
) => Boolean(
  opener
  && event.origin === KAN_ADMIN_ORIGIN
  && event.source === opener
  && event.data?.type === KAN_PHOTO_STUDIO_MESSAGES.sessionError
  && event.data?.requestId === requestId
);

export const createStoredKanPhotoIntent = (search: string, createdAt = Date.now()) => {
  if (!getKanPhotoRequest(search)) return null;
  return JSON.stringify({ search, createdAt });
};

export const readStoredKanPhotoIntent = (
  storedValue: string | null,
  now = Date.now(),
): string | null => {
  if (!storedValue) return null;
  try {
    const parsed = JSON.parse(storedValue) as { search?: unknown; createdAt?: unknown };
    if (typeof parsed.search !== "string" || typeof parsed.createdAt !== "number") return null;
    if (now - parsed.createdAt < 0 || now - parsed.createdAt > MAX_INTENT_AGE_MS) return null;
    return getKanPhotoRequest(parsed.search) ? parsed.search : null;
  } catch {
    return null;
  }
};
