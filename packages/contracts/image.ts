export const formats = ['1:1', '16:9', '9:16'] as const;
export const maxPrompt = 1200;
export type Format = typeof formats[number];
export type ImageRequest = { prompt: string; format: Format };
export type Preview = {
  id: string;
  expired?: boolean;
  mode: 'sample' | 'image';
  format: Format;
  status: 'queued' | 'processing' | 'completed' | 'failed';
};

export function parseRequest(value: unknown): ImageRequest | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { prompt, format } = value as Partial<ImageRequest>;
  if (Object.keys(value).length !== 2 || typeof prompt !== 'string' ||
      !prompt.trim() || /[\u0000\ud800-\udfff]/u.test(prompt) || prompt.length > maxPrompt || !format || !formats.includes(format)) return null;
  return { prompt: prompt.trim(), format };
}

export type AccountSummary = {
  alias: string;
  available: number;
  reserved: number;
  recent: (Preview & { createdAt: string; cost: number })[];
};
