export async function toPcmWav16k(blob, audioContext) {
  const input = await blob.arrayBuffer();
  const decoded = await audioContext.decodeAudioData(input.slice(0));
  const targetRate = 16000;
  const outputLength = Math.ceil(decoded.length * targetRate / decoded.sampleRate);
  const bytes = new ArrayBuffer(44 + outputLength * 2);
  const view = new DataView(bytes);
  const write = (offset, text) => [...text].forEach((character, index) => view.setUint8(offset + index, character.charCodeAt(0)));
  write(0, "RIFF");
  view.setUint32(4, 36 + outputLength * 2, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, outputLength * 2, true);

  const channels = Array.from({ length:decoded.numberOfChannels }, (_, index) => decoded.getChannelData(index));
  for (let index = 0; index < outputLength; index++) {
    const sourceIndex = index * decoded.sampleRate / targetRate;
    const left = Math.floor(sourceIndex);
    const right = Math.min(left + 1, decoded.length - 1);
    const weight = sourceIndex - left;
    let sample = 0;
    for (const channel of channels) sample += channel[left] * (1 - weight) + channel[right] * weight;
    sample /= channels.length;
    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(44 + index * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }
  return new Blob([bytes], { type:"audio/wav" });
}
