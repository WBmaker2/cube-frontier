/** Round-robin pool; each request carries an id and resolves with the worker's reply. */
export class WorkerPool<Req extends object, Res> {
  private workers: Worker[] = [];
  private next = 0; private id = 0;
  private waiting = new Map<number, (r: Res) => void>();
  constructor(make: () => Worker, size: number) {
    for (let i = 0; i < size; i++) {
      const w = make();
      w.onmessage = (e: MessageEvent) => {
        const cb = this.waiting.get(e.data.id);
        if (cb) { this.waiting.delete(e.data.id); cb(e.data as Res); }
      };
      this.workers.push(w);
    }
  }
  run(req: Req, transfer: Transferable[] = []): Promise<Res> {
    const id = ++this.id;
    return new Promise((resolve) => {
      this.waiting.set(id, resolve);
      this.workers[this.next++ % this.workers.length].postMessage({ ...req, id }, transfer);
    });
  }
}
