import sharp from 'sharp';
import type { Format } from '../../../packages/contracts/image';

export const maxUpload = 4 * 1024 * 1024;
export const dimensions = {
  '1:1': [768,768], '16:9': [1024,576], '9:16': [576,1024]
} as const;

// Nunca servir o arquivo recebido diretamente. Conferir cabeçalho, decodificar
// a imagem inteira e recodificar apenas pixels, sem texto e metadados do agente.
export async function normalize(png: Buffer, format: Format) {
  if (!png.length || png.length > maxUpload || !png.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))) {
    throw Error('PNG inválido.');
  }
  const [width, height] = dimensions[format];
  const image = sharp(png, { limitInputPixels: width * height, failOn: 'warning' });
  const meta = await image.metadata();
  if (meta.format !== 'png' || meta.width !== width || meta.height !== height ||
      (meta.pages ?? 1) !== 1 || meta.depth !== 'uchar' || meta.hasAlpha) throw Error('Formato inválido.');
  const safe = await image.toColourspace('srgb').png().toBuffer();
  if (safe.length > maxUpload) throw Error('Imagem grande demais.');
  return safe;
}
