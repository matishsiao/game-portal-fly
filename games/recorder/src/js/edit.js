// 可復原的音訊編輯緩衝（純邏輯）：所有編輯都是「以新內容取代一段範圍」，復原紀錄只存被取代的部分。

/** 復原紀錄的記憶體上限（位元組）；最近一步一律保留。 */
const UNDO_BYTES = 250e6;
/** 波形縮圖每格的取樣數。 */
export const BLOCK = 256;

/** 編輯緩衝。 */
export class EditBuffer {
  /**
   * @param {Float32Array} data 音訊。
   */
  constructor(data) {
    this.data = data;
    this.undoStack = [];
    this.redoStack = [];
  }

  /**
   * 取代一段範圍並回傳還原用的內容。
   * @param {{start: number, end: number, insert: Float32Array}} patch 取代內容。
   * @returns {{start: number, end: number, insert: Float32Array}} 反向操作。
   */
  swap({ start, end, insert }) {
    const inverse = { start, end: start + insert.length, insert: this.data.slice(start, end) };
    if (insert.length === end - start) this.data.set(insert, start);
    else {
      const next = new Float32Array(this.data.length - (end - start) + insert.length);
      next.set(this.data.subarray(0, start));
      next.set(insert, start);
      next.set(this.data.subarray(end), start + insert.length);
      this.data = next;
    }
    this.mips = null;
    return inverse;
  }

  /**
   * 取代一段範圍，可復原。
   * @param {number} start 起點。
   * @param {number} end 終點（不含）。
   * @param {Float32Array} insert 新內容。
   */
  replace(start, end, insert) {
    this.undoStack.push(this.swap({ start, end, insert }));
    this.redoStack = [];
    let bytes = this.undoStack.reduce((n, p) => n + p.insert.byteLength, 0);
    while (bytes > UNDO_BYTES && this.undoStack.length > 1) bytes -= this.undoStack.shift().insert.byteLength;
  }

  /**
   * 復原一步。
   * @returns {{start: number, end: number} | null} 改變的範圍；沒有可復原時為 null。
   */
  undo() {
    return this.step(this.undoStack, this.redoStack);
  }

  /**
   * 重做一步。
   * @returns {{start: number, end: number} | null} 改變的範圍；沒有可重做時為 null。
   */
  redo() {
    return this.step(this.redoStack, this.undoStack);
  }

  /**
   * 從一個紀錄取出一步執行，反向操作放進另一個紀錄。
   * @param {object[]} from 來源。
   * @param {object[]} to 目的。
   * @returns {{start: number, end: number} | null} 改變的範圍。
   */
  step(from, to) {
    const patch = from.pop();
    if (!patch) return null;
    const inverse = this.swap(patch);
    to.push(inverse);
    return { start: inverse.start, end: inverse.end };
  }

  /**
   * 取得一段範圍的最小與最大值；範圍大時使用縮圖。
   * @param {number} start 起點。
   * @param {number} end 終點（不含）。
   * @returns {[number, number]} 最小與最大值。
   */
  extent(start, end) {
    let min = Infinity;
    let max = -Infinity;
    if (end - start < BLOCK * 4) {
      for (let i = start; i < Math.min(end, this.data.length); i++) {
        min = Math.min(min, this.data[i]);
        max = Math.max(max, this.data[i]);
      }
    } else {
      const { lo, hi } = this.blocks();
      for (let i = Math.floor(start / BLOCK); i < Math.min(lo.length, Math.ceil(end / BLOCK)); i++) {
        min = Math.min(min, lo[i]);
        max = Math.max(max, hi[i]);
      }
    }
    return min > max ? [0, 0] : [min, max];
  }

  /**
   * 建立（或取得）波形縮圖。
   * @returns {{lo: Float32Array, hi: Float32Array}} 每格的最小與最大值。
   */
  blocks() {
    if (!this.mips) {
      const n = Math.ceil(this.data.length / BLOCK);
      this.mips = { lo: new Float32Array(n), hi: new Float32Array(n) };
      for (let b = 0; b < n; b++) {
        let min = Infinity;
        let max = -Infinity;
        for (let i = b * BLOCK; i < Math.min(this.data.length, (b + 1) * BLOCK); i++) {
          const v = this.data[i];
          if (v < min) min = v;
          if (v > max) max = v;
        }
        this.mips.lo[b] = min;
        this.mips.hi[b] = max;
      }
    }
    return this.mips;
  }
}
