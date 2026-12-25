// 音訊擷取 AudioWorklet：把麥克風聲音混成單聲道，每 1024 個取樣送回主程式一次。

/** 每次送出的取樣數（48 kHz 時約 21 毫秒）。 */
const CHUNK = 1024;

/** 擷取處理器：訊息 pause／resume 控制是否擷取，stop 送出剩餘取樣後結束。 */
class Capture extends AudioWorkletProcessor {
  /** 建立緩衝並監聽控制訊息。 */
  constructor() {
    super();
    this.buffer = new Float32Array(CHUNK);
    this.length = 0;
    this.active = true;
    this.stopped = false;
    /**
     * 接收控制訊息。
     * @param {MessageEvent} e 訊息事件。
     */
    this.port.onmessage = (e) => {
      if (e.data === 'stop') {
        this.port.postMessage(this.buffer.slice(0, this.length));
        this.port.postMessage('done');
        this.stopped = true;
      } else this.active = e.data === 'resume';
    };
  }

  /**
   * 處理一段音訊。
   * @param {Float32Array[][]} inputs 輸入聲道。
   * @returns {boolean} 是否繼續處理。
   */
  process([channels]) {
    if (this.stopped) return false;
    if (!this.active || !channels.length) return true;
    for (let i = 0; i < channels[0].length; i++) {
      let sum = 0;
      for (const channel of channels) sum += channel[i];
      this.buffer[this.length++] = sum / channels.length;
      if (this.length === CHUNK) {
        this.port.postMessage(this.buffer.slice());
        this.length = 0;
      }
    }
    return true;
  }
}

registerProcessor('capture', Capture);
