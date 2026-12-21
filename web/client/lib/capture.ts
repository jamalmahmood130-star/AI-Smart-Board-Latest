export const maximumRecordingBytes = 120 * 1024 * 1024;

export function canCapture() {
  return typeof navigator.mediaDevices?.getDisplayMedia === "function" &&
    typeof navigator.mediaDevices?.getUserMedia === "function" && typeof window.MediaRecorder === "function";
}

export async function captureLecture() {
  const screen = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 24, max: 30 } }, audio: false });
  let microphone: MediaStream | undefined;
  try {
    microphone = await navigator.mediaDevices.getUserMedia({ audio: true });
    const video = screen.getVideoTracks()[0];
    if (video.readyState === "ended") throw new Error("Screen sharing ended");
    const stream = new MediaStream([video, ...microphone.getAudioTracks()]);
    const mimeType = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"]
      .find((format) => MediaRecorder.isTypeSupported(format));
    const recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), videoBitsPerSecond: 1_300_000 });
    return { recorder, video, release: () => stream.getTracks().forEach((track) => track.stop()) };
  } catch (error) {
    screen.getTracks().forEach((track) => track.stop());
    microphone?.getTracks().forEach((track) => track.stop());
    throw error;
  }
}
