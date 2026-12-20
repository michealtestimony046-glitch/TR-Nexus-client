export const MAX_CHAT_TEXT_CHARS = 10_000;
export const MAX_LEGACY_AUDIO_DATA_URL_CHARS = 1_500_000;
export const MAX_LEGACY_AUDIO_BYTES = 1_048_576;

const MESSAGE_TYPES = new Set(["text", "image", "file", "audio", "voice"]);
const AUDIO_DATA_URL = /^data:audio\/(?:mpeg|mp4|webm|ogg|wav|aac|x-m4a)(?:;codecs=[a-z0-9._-]+)?;base64,([a-z0-9+/]+={0,2})$/i;

export function validateMessagePayload(type, content) {
  if (!MESSAGE_TYPES.has(type) || typeof content !== "string" || !content.length) {
    return { ok: false, error: "Invalid message type or content." };
  }
  if (type === "text" && content.length > MAX_CHAT_TEXT_CHARS) {
    return { ok: false, error: "Messages must be 10,000 characters or fewer." };
  }
  if (type === "image" && content.length > 5_000_000) {
    return { ok: false, error: "Image too large. Please compress or use a smaller image." };
  }
  if (type === "file") {
    if (content.length > 2_000) return { ok: false, error: "Invalid file attachment metadata." };
    try {
      const value = JSON.parse(content);
      if (!value || typeof value !== "object" || !/^\d+$/.test(String(value.fileId ?? ""))) {
        return { ok: false, error: "A valid project file is required for this attachment." };
      }
      return { ok: true, fileId: String(value.fileId) };
    } catch {
      return { ok: false, error: "Invalid file attachment metadata." };
    }
  }
  if (type === "audio" || type === "voice") {
    const match = content.length <= MAX_LEGACY_AUDIO_DATA_URL_CHARS ? content.match(AUDIO_DATA_URL) : null;
    if (!match) return { ok: false, error: "Voice attachments must be valid audio under 1 MB. Please record a shorter clip or choose a smaller file." };
    const base64 = match[1], padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
    const decodedBytes = Math.floor(base64.length * 3 / 4) - padding;
    if (decodedBytes < 1 || decodedBytes > MAX_LEGACY_AUDIO_BYTES) {
      return { ok: false, error: "Voice attachments must be valid audio under 1 MB. Please record a shorter clip or choose a smaller file." };
    }
  }
  return { ok: true };
}

export function canonicalFileMessage(file) {
  return JSON.stringify({ fileId: String(file.id), filename: file.filename, mime: file.mime, size: Number(file.size) });
}

export function isChatAttachmentAvailable(file, projectId) {
  return Boolean(file && String(file.project_id) === String(projectId) && file.visible_to_client === true);
}
