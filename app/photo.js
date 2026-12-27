// Makes a photo small enough to send, and drops hidden details such as where it was taken.

const LONGEST = 1800;
const MOST_BYTES = 950000;

export async function photograph(file) {
  let picture;
  try {
    picture = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("I can't open that file. Choose a photo.");
  }
  const canvas = document.createElement("canvas");
  let scale = Math.min(1, LONGEST / Math.max(picture.width, picture.height));
  let blob;
  do {
    canvas.width = Math.round(picture.width * scale);
    canvas.height = Math.round(picture.height * scale);
    canvas.getContext("2d").drawImage(picture, 0, 0, canvas.width, canvas.height);
    blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    scale *= 0.8;
  } while (blob.size > MOST_BYTES);
  return { blob, url: canvas.toDataURL("image/jpeg", 0.6) };
}
