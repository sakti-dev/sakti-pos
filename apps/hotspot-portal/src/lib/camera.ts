import jsQR from "jsqr";

/** Decode a QR from a live video frame. Returns null when no code found. */
export const scanVideoFrame = (
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement
): string | null => {
  if (video.readyState !== video.HAVE_ENOUGH_DATA) {
    return null;
  }
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) {
    return null;
  }
  context.drawImage(video, 0, 0);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const code = jsQR(image.data, image.width, image.height);
  return code?.data ?? null;
};

/** Decode a QR from a picked image file. Returns null when none found. */
export const scanImageFile = async (file: File): Promise<string | null> => {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext("2d");
  if (!context) {
    return null;
  }
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const code = jsQR(image.data, image.width, image.height);
  return code?.data ?? null;
};

/** Rear-camera stream, stopped via the returned cleanup. */
export const openRearCamera = async (
  video: HTMLVideoElement
): Promise<() => void> => {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: "environment" },
  });
  video.srcObject = stream;
  await video.play();
  return () => {
    for (const track of stream.getTracks()) {
      track.stop();
    }
  };
};
