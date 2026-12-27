/** Cadrages proposés à la publication. Le format voyage dans le dossier du fichier : aucune colonne à ajouter. */
export type PostFormat = "4x5" | "1x1" | "4x2.5";

export const POST_FORMATS: { id: PostFormat; label: string; ratio: string; value: number }[] = [
  { id: "4x5", label: "Portrait 4:5", ratio: "4 / 5", value: 4 / 5 },
  { id: "1x1", label: "Carré", ratio: "1", value: 1 },
  { id: "4x2.5", label: "Paysage 4:2,5", ratio: "4 / 2.5", value: 4 / 2.5 },
];

export const formatFolder = (folder: string, format: PostFormat) => `${folder}-${format}`;

/** Format d’affichage d’une série : celui choisi à l’envoi, sinon carré pour plusieurs photos et libre pour une seule. */
export function postRatio(urls: string[]): string | null {
  const format = POST_FORMATS.find(item => urls[0]?.includes(`/posts-${item.id}/`));
  if (format) return format.ratio;
  return urls.length > 1 ? "1" : null;
}

/** Recadre au centre, côté téléphone, avant l’envoi. */
export async function cropToFormat(file: File, format: PostFormat, longSide = 1350): Promise<File> {
  if (file.type === "image/gif") return file;
  const target = POST_FORMATS.find(item => item.id === format)!.value;
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
  if (!bitmap) return file;
  const wide = bitmap.width / bitmap.height > target;
  const width = wide ? bitmap.height * target : bitmap.width;
  const height = wide ? bitmap.height : bitmap.width / target;
  const scale = Math.min(1, longSide / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, (bitmap.width - width) / 2, (bitmap.height - height) / 2, width, height, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", 0.86));
  canvas.width = canvas.height = 0;
  return blob ? new File([blob], "photo.jpg", { type: "image/jpeg" }) : file;
}
