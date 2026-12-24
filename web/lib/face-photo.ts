// Prepara a foto do rosto para o faceograma: corte central 3:4 (mesma proporção do viewBox 300x400),
// para as marcações caírem sempre no mesmo lugar, e JPEG reduzido.
const W = 900, H = 1200;

export async function prepareFacePhoto(file: File, name: string): Promise<File> {
  const unreadable = "Não foi possível abrir essa imagem. Tente uma foto em JPG ou PNG.";
  const img = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => { throw new Error(unreadable); });
  const scale = Math.max(W / img.width, H / img.height);
  const sw = W / scale, sh = H / scale;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error(unreadable);
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 0, 0, W, H);
  img.close();
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.85));
  if (!blob) throw new Error(unreadable);
  return new File([blob], name, { type: "image/jpeg" });
}
