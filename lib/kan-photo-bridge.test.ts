import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  KAN_ADMIN_ORIGIN,
  KAN_PHOTO_STUDIO_MESSAGES,
  createStoredKanPhotoIntent,
  getKanPhotoRequest,
  groupKanPhotoSaveItems,
  isTrustedKanSessionMessage,
  normalizeKanPhotoSelection,
  readStoredKanPhotoIntent,
} from "./kan-photo-bridge.ts";

const occasionId = "11111111-1111-4111-8111-111111111111";
const requestId = "22222222-2222-4222-8222-222222222222";
const search = `?occasionId=${occasionId}&imageIndex=2&requestId=${requestId}`;

describe("Kan occasionfoto-koppeling", () => {
  test("valideert occasion-id, foto-index en optionele request-id", () => {
    assert.deepEqual(getKanPhotoRequest(search), { occasionId, imageIndex: 2, requestId });
    assert.equal(getKanPhotoRequest(`?occasionId=ongeldig&imageIndex=2`), null);
    assert.equal(getKanPhotoRequest(`?occasionId=${occasionId}&imageIndex=30`), null);
    assert.equal(getKanPhotoRequest(`?occasionId=${occasionId}&requestId=ongeldig`), null);
  });

  test("vertrouwt alleen de exacte Kan-origin, opener, nonce en volledige sessie", () => {
    const opener = {} as WindowProxy;
    const message = {
      origin: KAN_ADMIN_ORIGIN,
      source: opener,
      data: {
        type: KAN_PHOTO_STUDIO_MESSAGES.session,
        requestId,
        accessToken: "access-test",
        refreshToken: "refresh-test",
      },
    };
    assert.equal(isTrustedKanSessionMessage(message, opener, requestId), true);
    assert.equal(isTrustedKanSessionMessage({ ...message, origin: "https://example.com" }, opener, requestId), false);
    assert.equal(isTrustedKanSessionMessage({ ...message, source: {} as WindowProxy }, opener, requestId), false);
    assert.equal(isTrustedKanSessionMessage({
      ...message,
      data: { ...message.data, requestId: occasionId },
    }, opener, requestId), false);
    assert.equal(isTrustedKanSessionMessage({
      ...message,
      data: { ...message.data, refreshToken: "" },
    }, opener, requestId), false);
  });

  test("bewaart een geldige OAuth-fallback maximaal tien minuten", () => {
    const stored = createStoredKanPhotoIntent(search, 1_000);
    assert.equal(readStoredKanPhotoIntent(stored, 1_000 + 60_000), search);
    assert.equal(readStoredKanPhotoIntent(stored, 1_000 + 11 * 60_000), null);
    assert.equal(createStoredKanPhotoIntent("?occasionId=ongeldig", 1_000), null);
  });

  test("normaliseert maximaal tien unieke occasionfoto's voor een batch", () => {
    assert.deepEqual(normalizeKanPhotoSelection([
      { occasionId, imageIndex: 0 },
      { occasionId, imageIndex: 0 },
      { occasionId: requestId, imageIndex: 2 },
    ]), [
      { occasionId, imageIndex: 0 },
      { occasionId: requestId, imageIndex: 2 },
    ]);
    assert.deepEqual(normalizeKanPhotoSelection([{ occasionId: "ongeldig", imageIndex: 0 }]), []);
    assert.deepEqual(normalizeKanPhotoSelection(Array.from(
      { length: 11 },
      (_, imageIndex) => ({ occasionId, imageIndex }),
    )), []);
  });

  test("groepeert opslag per occasion en behoudt de fotovolgorde", () => {
    const otherOccasionId = requestId;
    assert.deepEqual(groupKanPhotoSaveItems([
      { id: "a", occasionId, imageIndex: 0 },
      { id: "b", occasionId: otherOccasionId, imageIndex: 2 },
      { id: "c", occasionId, imageIndex: 3 },
    ]), [
      [
        { id: "a", occasionId, imageIndex: 0 },
        { id: "c", occasionId, imageIndex: 3 },
      ],
      [
        { id: "b", occasionId: otherOccasionId, imageIndex: 2 },
      ],
    ]);
  });
});
