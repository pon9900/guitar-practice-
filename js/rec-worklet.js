// Copies the microphone input exactly as the app receives it (for "record what the app hears").
class GpRec extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch && ch.length) this.port.postMessage(ch.slice(0));
    return true;
  }
}
registerProcessor('gp-rec', GpRec);
