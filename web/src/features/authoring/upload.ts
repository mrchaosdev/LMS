import { t } from "@/shared/i18n";

export const LIMITS = {
  image: { mb: 10, accept: ".png,.jpg,.jpeg,.webp,.gif" },
  video: { mb: 1024, accept: ".mp4,.webm" },
  document: { mb: 50, accept: ".pdf,.docx,.xlsx,.pptx" },
  captions: { mb: 1, accept: ".vtt" },
  scorm: { mb: 500, accept: ".zip" },
} as const;

export type UploadKind = keyof typeof LIMITS;

/** Chặn sớm tệp sai đuôi hoặc quá lớn, khỏi đợi tải xong mới báo. */
export function refuse(file: File, kind: UploadKind) {
  const { mb, accept } = LIMITS[kind];
  const extension = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
  if (!accept.split(",").includes(extension)) return t("upload.wrongType", { name: file.name, types: accept.replaceAll(",", ", ") });
  if (file.size > mb * 1024 * 1024) return t("upload.tooBig", { name: file.name, mb });
  return "";
}

export { sendFile, uploadError } from "@/shared/lib/upload";
