export type OverviewPreviewsPayload = {
  pokeidle: Record<string, string>;
  games: Record<string, Record<string, string>>;
};

interface ThumbImage {
  isEmpty(): boolean;
  getSize(): { width: number };
  resize(o: { width: number }): ThumbImage;
  toJPEG(quality: number): Buffer;
}

const THUMB_WIDTH = 480;
export const CAPTURE_TIMEOUT_MS = 5_000;

/** Captura uma web view sem exibi-la; devolve um data URL JPEG (≤480 px) ou null se vazia/destruída. */
export async function captureThumbnail(wc: {
  isDestroyed(): boolean;
  capturePage(rect?: undefined, opts?: { stayHidden?: boolean }): Promise<ThumbImage>;
}): Promise<string | null> {
  if (wc.isDestroyed()) return null;
  try {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), CAPTURE_TIMEOUT_MS);
    });
    const image = await Promise.race([wc.capturePage(undefined, { stayHidden: true }), timeout]).finally(() => clearTimeout(timer));
    if (!image || image.isEmpty()) return null;
    const small = image.getSize().width > THUMB_WIDTH ? image.resize({ width: THUMB_WIDTH }) : image;
    return `data:image/jpeg;base64,${small.toJPEG(65).toString("base64")}`;
  } catch {
    return null;
  }
}

/** Captura miniaturas periodicamente, só enquanto a visão geral estiver aberta (watch(true)). */
export class OverviewPreviews {
  private timer: ReturnType<typeof setInterval> | null = null;
  private busy = false;
  private readonly intervalMs: number;

  private readonly opts: {
    capture: () => Promise<OverviewPreviewsPayload>;
    send: (p: OverviewPreviewsPayload) => void;
    intervalMs?: number;
    shouldCapture?: () => boolean;
  };

  constructor(opts: {
    capture: () => Promise<OverviewPreviewsPayload>;
    send: (p: OverviewPreviewsPayload) => void;
    intervalMs?: number;
    shouldCapture?: () => boolean;
  }) {
    this.opts = opts;
    this.intervalMs = opts.intervalMs ?? 10_000;
  }

  watch(on: boolean): void {
    if (!on) return this.stop();
    if (this.timer) return;
    this.timer = setInterval(() => void this.tick(), this.intervalMs);
    void this.tick();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private async tick(): Promise<void> {
    if (this.busy || this.opts.shouldCapture?.() === false) return;
    this.busy = true;
    try {
      const payload = await this.opts.capture();
      if (this.timer) this.opts.send(payload);
    } catch {
      /* próxima rodada tenta de novo */
    } finally {
      this.busy = false;
    }
  }
}
