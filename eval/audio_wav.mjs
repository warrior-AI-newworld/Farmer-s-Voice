import assert from "node:assert/strict";
import { toPcmWav16k } from "../public/js/audio.js";

function fakeDecodedAudio(channels, sampleRate) {
  return {
    sampleRate,
    length: channels[0].length,
    numberOfChannels: channels.length,
    getChannelData: (index) => channels[index]
  };
}

async function convert(decoded) {
  const context = {
    decodeAudioData: async (bytes) => {
      assert.ok(bytes instanceof ArrayBuffer);
      return decoded;
    }
  };
  return toPcmWav16k(new Blob([new Uint8Array([1, 2, 3])]), context);
}

const mono = new Float32Array(48000).fill(0.5);
const wav = await convert(fakeDecodedAudio([mono], 48000));
assert.equal(wav.type, "audio/wav");
assert.equal(wav.size, 44 + 16000 * 2);

const data = new DataView(await wav.arrayBuffer());
const ascii = (offset, length) => String.fromCharCode(...new Uint8Array(data.buffer, offset, length));
assert.equal(ascii(0, 4), "RIFF");
assert.equal(ascii(8, 4), "WAVE");
assert.equal(data.getUint16(20, true), 1);
assert.equal(data.getUint16(22, true), 1);
assert.equal(data.getUint32(24, true), 16000);
assert.equal(data.getUint16(34, true), 16);
assert.equal(data.getInt16(44, true), 16383);

const stereo = await convert(fakeDecodedAudio([
  new Float32Array(48000).fill(0.5),
  new Float32Array(48000).fill(-0.5)
], 48000));
assert.equal(new DataView(await stereo.arrayBuffer()).getInt16(44, true), 0);

console.log("WAV conversion checks passed (16 kHz, mono, PCM16, downmix).");
