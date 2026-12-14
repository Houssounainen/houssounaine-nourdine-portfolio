"use client";

/**
 * Décode une photo en mémoire réduite. Une photo de téléphone de 12 à 50 mégapixels
 * décodée en entier peut saturer la mémoire d’un téléphone modeste et faire
 * redémarrer l’application : on demande au navigateur de la réduire dès le décodage.
 */
async function decodeSmall(file: Blob, longSide = 1280): Promise<ImageBitmap | null> {
  const probe = file.size > 1_500_000 ? await createImageBitmap(file, { resizeWidth: 64, resizeQuality: "low" } as ImageBitmapOptions).catch(() => null) : null;
  if (probe) {
    const landscape = probe.width >= probe.height;
    probe.close();
    const options = (landscape ? { resizeWidth: longSide } : { resizeHeight: longSide }) as ImageBitmapOptions;
    const bitmap = await createImageBitmap(file, { ...options, resizeQuality: "high", imageOrientation: "from-image" } as ImageBitmapOptions).catch(() => null);
    if (bitmap) return bitmap;
  }
  return createImageBitmap(file).catch(() => null);
}

/** Recadre une image en carré centré (photos de profil et de carte). */
export async function cropSquare(file: Blob, size = 720): Promise<File> {
  const bitmap = await decodeSmall(file, Math.max(size, 1080));
  if (!bitmap) return file instanceof File ? file : new File([file], "photo.jpg", { type: file.type || "image/jpeg" });
  const side = Math.min(bitmap.width, bitmap.height);
  const target = Math.min(side, size);
  const canvas = document.createElement("canvas");
  canvas.width = target; canvas.height = target;
  canvas.getContext("2d")!.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, target, target);
  bitmap.close();
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", 0.86));
  canvas.width = canvas.height = 0; // libère la mémoire du canevas tout de suite
  return blob ? new File([blob], "photo.jpg", { type: "image/jpeg" }) : new File([file], "photo.jpg", { type: file.type || "image/jpeg" });
}

/** Envoie la photo de profil publique (visible par les membres) et l’enregistre sur le compte. */
export async function uploadAvatar(file: Blob) {
  const [{ uploadImage }, { createClient }] = await Promise.all([import("@/lib/media"), import("@/lib/supabase/client")]);
  const square = await cropSquare(file, 512);
  const { publicUrl } = await uploadImage(square, { folder: "avatars", maxSize: 512 });
  const { error } = await createClient().rpc("set_my_avatar", { p_url: publicUrl });
  if (error) throw new Error("La photo de profil n’a pas pu être enregistrée.");
  return publicUrl;
}
